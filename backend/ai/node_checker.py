import json
import os
from pathlib import Path
from typing import List, Dict, Any

from dotenv import load_dotenv
from google import genai
from pydantic import BaseModel, Field

from ai.llm_client import LLMClient

# backend/.env 파일을 명시적으로 로드
load_dotenv(dotenv_path=Path(__file__).resolve().parents[1] / ".env", override=False)


class AiNodeCheckOutput(BaseModel):
    is_fit: bool = Field(description="일정 및 개발 단계 적합 여부")
    message: str = Field(description="판단 사유 또는 안내 메시지")
    recommended_start_week: int = Field(description="권장 시작 주차")
    recommended_end_week: int = Field(description="권장 종료 주차")


api_key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
if not api_key:
    raise RuntimeError("GEMINI_API_KEY 또는 GOOGLE_API_KEY가 환경변수에 설정되지 않았습니다.")

gemini_client = genai.Client(api_key=api_key)
llm_client = LLMClient(
    gemini_client=gemini_client,
    temperature=0.2,
)


async def check_node_schedule_fit(
    project_idea: str,
    total_weeks: int,
    target_node: Dict[str, Any],
    existing_nodes: List[Dict[str, Any]],
    edges: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """신규/수정 노드의 일정·단계 적합성 및 더미/테스트성 입력 여부를 Gemini AI로 판별"""
    prompt = f"""
당신은 소프트웨어 프로젝트 관리(WBS) 전문가입니다.
- 프로젝트 주제: {project_idea} (총 {total_weeks}주)
- 기존 WBS 작업 목록: {json.dumps(existing_nodes, ensure_ascii=False)}
- 작업 간 선후 연결(edges): {json.dumps(edges, ensure_ascii=False)}
- 검토 대상 신규/수정 노드: {json.dumps(target_node, ensure_ascii=False)}

다음 두 가지를 기준으로 검토 대상 노드의 작업명(label)과 주차(start_week ~ end_week)를 판별하세요:
1. 작업명에 '더미', '테스트', '임시', 'asdf', '123' 등 실제 개발 작업이 아닌 더미/임시 데이터가 들어갔는지 확인합니다.
2. 전체 개발 단계(기획 -> 설계 -> 개발 -> 테스트 -> 배포) 및 선후 관계·주차에 논리적으로 맞는지 확인합니다. (예: 8주 프로젝트의 1주차에 '최종 배포'나 '출시'가 있으면 반드시 is_fit=false)
"""
    try:
        res: AiNodeCheckOutput = await llm_client.invoke(
            prompt=prompt,
            expected_schema=AiNodeCheckOutput,
            max_retries=1,
        )
        return {
            "is_fit": res.is_fit,
            "message": res.message,
            "recommended_start_week": max(1, min(total_weeks, res.recommended_start_week)),
            "recommended_end_week": max(1, min(total_weeks, res.recommended_end_week)),
        }
    except Exception as e:
        print(f"[AI Node Check Error]: {e}")
        label = str(target_node.get("label", ""))
        start_w = int(target_node.get("start_week", 1))
        if any(k in label for k in ["배포", "출시", "릴리즈", "런칭", "테스트"]) and start_w <= max(2, total_weeks // 2):
            return {
                "is_fit": False,
                "message": f"개발 및 검증 단계가 완료되기 전인 {start_w}주차에 '{label}' 작업이 배치되었습니다.",
                "recommended_start_week": max(1, total_weeks - 1),
                "recommended_end_week": total_weeks,
            }
        return {
            "is_fit": True,
            "message": "기존 WBS 일정 흐름에 적합합니다.",
            "recommended_start_week": start_w,
            "recommended_end_week": int(target_node.get("end_week", start_w)),
        }