"""Google Gemini 비동기 클라이언트 (404 모델 제거, 가용 모델 캐싱 및 속도 최적화)."""

import asyncio
import json
import logging
import os
import uuid
from typing import Any, List, Optional, Type, TypeVar

from google import genai
from google.genai import types
from google.genai.errors import ClientError, ServerError
from pydantic import BaseModel, ValidationError

from ai.exceptions import AIGenerationFailedError, BedrockAPIError

logging.getLogger("google.genai").setLevel(logging.ERROR)

T = TypeVar("T", bound=BaseModel)

# 응답 속도가 빠른 최신 별칭 위주 후보 목록
RECOMMENDED_CANDIDATES = [
    "gemini-flash-latest",
    "gemini-pro-latest",
]

# 텍스트/JSON 생성에 부적합한 모델 키워드
EXCLUDED_MODEL_KEYWORDS = (
    "tts",
    "audio",
    "image",
    "imagen",
    "veo",
    "embedding",
    "live",
    "aqa",
)


def _is_text_generation_model(model_name: str) -> bool:
    lower = model_name.lower()
    if any(k in lower for k in EXCLUDED_MODEL_KEYWORDS):
        return False
    return "flash" in lower or "pro" in lower


def _rank_models(candidates: List[str]) -> List[str]:
    """빠른 응답을 위해 flash 계열을 앞에 배치."""
    flashes = [m for m in candidates if "flash" in m.lower()]
    pros = [m for m in candidates if "pro" in m.lower() and m not in flashes]
    others = [m for m in candidates if m not in flashes and m not in pros]
    return flashes + pros + others


class LLMClient:
    """Google Gemini 비동기 클라이언트 + 고속 폴백 래퍼."""

    def __init__(
        self,
        gemini_client: Optional[genai.Client] = None,
        model_id: Optional[str] = None,
        model_list: Optional[List[str]] = None,
        max_tokens: int = 8192,
        temperature: float = 0.2,
    ) -> None:
        if gemini_client is not None:
            self.client = gemini_client
        else:
            api_key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
            self.client = genai.Client(api_key=api_key) if api_key else genai.Client()

        if model_id:
            self.model_list = [model_id] + [m for m in RECOMMENDED_CANDIDATES if m != model_id]
        elif model_list:
            self.model_list = [m for m in model_list if _is_text_generation_model(m)] or model_list
        else:
            self.model_list = RECOMMENDED_CANDIDATES

        self.max_tokens = max_tokens
        self.temperature = temperature
        self._available_models: Optional[List[str]] = None

    def _get_supported_models(self) -> List[str]:
        """현재 API 키와 SDK에서 사용 가능한 텍스트 generateContent 모델 목록(캐시 적용)."""
        if self._available_models is not None:
            return self._available_models

        try:
            server_models = [
                m.name.replace("models/", "")
                for m in self.client.models.list()
                if "generateContent" in getattr(m, "supported_generation_methods", ["generateContent"])
                and _is_text_generation_model(m.name.replace("models/", ""))
            ]
            ranked_server = _rank_models(server_models)
            matched = [m for m in self.model_list if m in ranked_server]
            others = [m for m in ranked_server if m not in matched]

            final_list = matched + others
            self._available_models = final_list if final_list else _rank_models(self.model_list)
            print(f"[LLM] 실제 가용 모델 확인 완료: {self._available_models[:5]}")
        except Exception as e:
            print(f"[LLM] 모델 목록 자동 조회 생략 (기본 리스트 사용): {e}")
            filtered = [m for m in self.model_list if _is_text_generation_model(m)] or self.model_list
            self._available_models = _rank_models(filtered)

        return self._available_models

    def _build_config(
        self,
        model_id: str,
        expected_schema: Type[T],
        effective_max_tokens: int,
        system_instruction: Optional[str],
        disable_thinking: bool = True,
    ) -> types.GenerateContentConfig:
        config_kwargs: dict[str, Any] = {
            "response_mime_type": "application/json",
            "response_schema": expected_schema,
            "temperature": self.temperature,
            "max_output_tokens": effective_max_tokens,
            "system_instruction": system_instruction,
            "automatic_function_calling": types.AutomaticFunctionCallingConfig(disable=True),
        }
        if disable_thinking and ("3." in model_id or "2.5" in model_id):
            config_kwargs["thinking_config"] = types.ThinkingConfig(thinking_budget=0)
        return types.GenerateContentConfig(**config_kwargs)

    async def invoke(
        self,
        prompt: str,
        expected_schema: Type[T],
        system_instruction: Optional[str] = None,
        max_retries: int = 1,
        max_tokens: Optional[int] = None,
    ) -> T:
        correlation_id = str(uuid.uuid4())
        effective_max_tokens = max_tokens or self.max_tokens

        target_models = self._get_supported_models()
        last_exception = None

        for model_id in target_models:
            print(f"[LLM] 호출 시도: {model_id} (req: {correlation_id[:8]})")
            disable_thinking = True

            for attempt in range(max_retries + 1):
                config = self._build_config(
                    model_id=model_id,
                    expected_schema=expected_schema,
                    effective_max_tokens=effective_max_tokens,
                    system_instruction=system_instruction,
                    disable_thinking=disable_thinking,
                )
                try:
                    response = await self.client.aio.models.generate_content(
                        model=model_id,
                        contents=prompt,
                        config=config,
                    )

                    if hasattr(response, "parsed") and response.parsed is not None:
                        print(f"[LLM 성공] {model_id} 모델로 생성 완료 (Parsed)")
                        return response.parsed

                    raw_text = response.text
                    if not raw_text:
                        raise AIGenerationFailedError("빈 응답 수신")

                    parsed_json = json.loads(raw_text)
                    validated_data = expected_schema.model_validate(parsed_json)
                    print(f"[LLM 성공] {model_id} 모델로 생성 완료")
                    return validated_data

                except (ClientError, ServerError) as e:
                    error_msg = str(e)
                    if "Thinking is not enabled" in error_msg and disable_thinking:
                        disable_thinking = False
                        last_exception = e
                        continue

                    if any(err in error_msg for err in ["429", "RESOURCE_EXHAUSTED", "404", "NOT_FOUND"]):
                        print(
                            f"[LLM 전환] {model_id} 사용 불가 "
                            f"({'429' if '429' in error_msg or 'RESOURCE_EXHAUSTED' in error_msg else '404'}). "
                            "다음 모델로 전환합니다."
                        )
                        last_exception = e
                        break

                    print(f"[LLM 재시도] {model_id} (시도 {attempt + 1}/{max_retries + 1}): {e}")
                    last_exception = e
                    if attempt < max_retries:
                        await asyncio.sleep(0.3)

                except (ValidationError, json.JSONDecodeError) as e:
                    print(f"[LLM 스키마/잘림 에러] {model_id}: {e}")
                    last_exception = e
                    break

        raise BedrockAPIError(f"모든 후보 모델 호출 실패: {last_exception}")