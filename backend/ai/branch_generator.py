import os
import re
import json
import asyncio
from typing import List, Optional
from dotenv import load_dotenv
from google import genai
from google.genai import types

from ai.schemas import BranchResponse, BranchOptionItem

load_dotenv()

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")

# 단일 최속 모델만 지정하여 지연 방지
FAST_MODEL = "gemini-2.5-flash"


async def generate_branch_options(
    idea: str = "프로젝트",
    parent_title: str = "핵심 관문",
    parent_step_id: str = "gate-1",
    current_week: int = 1,
    team_size: int = 4,
    selected_history: Optional[List[str]] = None,
) -> BranchResponse:
    """
    3.5초 내로 즉각 응답하는 초고속 실시간 도구 3지선다 생성기
    """
    if not GEMINI_API_KEY:
        return get_fast_domain_options(idea, parent_title)

    # 응답 길이를 극도로 줄여 생성 속도 3배 가속
    prompt = f"""
당신은 테크 리드입니다. 초보 팀을 위해 프로젝트 주제와 관문에 딱 맞는 '실제 사용할 라이브러리/도구 3가지'를 추천하세요.

[정보]
- 프로젝트: "{idea}"
- 관문: "{parent_title}"

[규칙]
1. 추상적 설명 금지. 실제 설치 가능한 도구/라이브러리/API 명칭 3종 제시.
2. description은 1~2문장으로 "어떤 상황에서 이 도구를 쓰면 좋은지"만 간결히 서술.
3. 마크다운 기호 없이 오직 JSON만 출력.

[규격]
{{
  "stage_name": "{parent_title} - 추천 도구 선택",
  "options": [
    {{
      "option_id": "A",
      "title": "[도구명] 핵심 용도",
      "description": "이 도구를 써야 하는 이유 및 권장 상황",
      "pros": "장점 한 줄",
      "cons": "단점 한 줄",
      "recommended_tools": ["도구명"]
    }},
    {{
      "option_id": "B",
      "title": "[도구명] 핵심 용도",
      "description": "이 도구를 써야 하는 이유 및 권장 상황",
      "pros": "장점 한 줄",
      "cons": "단점 한 줄",
      "recommended_tools": ["도구명"]
    }},
    {{
      "option_id": "C",
      "title": "[도구명] 핵심 용도",
      "description": "이 도구를 써야 하는 이유 및 권장 상황",
      "pros": "장점 한 줄",
      "cons": "단점 한 줄",
      "recommended_tools": ["도구명"]
    }}
  ]
}}
"""

    client = genai.Client(api_key=GEMINI_API_KEY)

    try:
        # 💡 최대 3.5초까지만 기다리고, 넘어가면 즉시 스마트 Fallback 반환 (화면 멈춤 방지)
        async def _call_gemini():
            response = await client.aio.models.generate_content(
                model=FAST_MODEL,
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    temperature=0.2,
                    max_output_tokens=1000, # 토큰 수 제한으로 생성 속도 대폭 단축
                ),
            )
            raw = response.text.strip()
            raw = re.sub(r"^```json\s*", "", raw)
            raw = re.sub(r"^```\s*", "", raw)
            raw = re.sub(r"\s*```$", "", raw)
            return json.loads(raw)

        parsed = await asyncio.wait_for(_call_gemini(), timeout=3.5)

        if "options" in parsed and len(parsed["options"]) >= 3:
            return BranchResponse.model_validate(parsed)

    except Exception as e:
        print(f"[AI Branch Fast-Fallback] 지연 또는 오류로 초고속 대체 모드 가동: {e}")

    # AI 지연 또는 장애 시 0.01초 만에 주제 기반 맞춤 대안 반환
    return get_fast_domain_options(idea, parent_title)


def get_fast_domain_options(idea: str, title: str) -> BranchResponse:
    """대기 시간 0초 즉시 반환용 스마트 동적 템플릿"""
    t = title.lower()

    if any(k in t for k in ["통신", "소켓", "프로토콜", "socket"]):
        opts = [
            ("FastAPI WebSockets", "실시간 양방향 데이터 스트림을 가장 짧은 레이턴시로 전송할 때 최적", "최저 지연 시간", "연결 관리 코드 필요", ["WebSockets"]),
            ("Socket.io", "네트워크 끊김 시 자동 재연결과 룸(Room) 세션을 편하게 관리할 때 추천", "자동 재연결 내장", "약간의 오버헤드", ["Socket.io"]),
            ("Server-Sent Events (SSE)", "서버에서 클라이언트로 실시간 결과만 단방향 스트리밍할 때 가장 단순함", "구현 난이도 최하", "단방향만 지원", ["SSE"]),
        ]
    elif any(k in t for k in ["상태", "ui", "스트리밍", "프론트"]):
        opts = [
            ("Zustand", "실시간으로 쏟아지는 텍스트/데이터를 리렌더링 부담 없이 가볍게 관리할 때 최적", "가장 가볍고 쉬움", "대규모 설계 시 컨벤션 필요", ["Zustand"]),
            ("TanStack Query", "서버 데이터 캐싱과 자동 동기화, 로딩 상태를 완벽 자동화할 때 추천", "강력한 서버 캐싱", "소켓 결합 시 추가 세팅", ["React Query"]),
            ("Redux Toolkit", "팀원 간 엄격한 상태 규격과 DevTools 시간여행 디버깅이 필요할 때 사용", "표준 정합성 보장", "초기 세팅 공수", ["Redux"]),
        ]
    elif any(k in t for k in ["배포", "인프라", "클라우드", "ci", "cd"]):
        opts = [
            ("Docker Compose", "로컬 환경과 배포 환경을 100% 동일하게 맞춰 원클릭으로 띄울 때 필수", "환경 충돌 제로", "서버 관리 공수", ["Docker"]),
            ("Vercel + Render", "서버 설정 없이 깃허브 푸시만으로 5분 만에 무료 배포할 때 가장 추천", "초고속 배포 완료", "무료 플랜 슬립 모드", ["Vercel", "Render"]),
            ("AWS ECS Fargate", "트래픽에 맞춰 자동으로 컨테이너가 스케일아웃되는 실무 인프라 구축 시 채택", "오토스케일링 지원", "비용 및 설정 복잡", ["AWS ECS"]),
        ]
    else:
        opts = [
            (f"{title} 표준 오픈소스 라이브러리", f"'{idea}'에 필요한 표준 패키지를 사용해 가장 정석적으로 구현", "안정성 및 문서 풍부", "학습 공수", ["표준 도구"]),
            (f"{title} 클라우드 전용 매니지드 API", f"복잡한 로직을 직접 짜지 않고 외부 API를 붙여 1~2일 내에 완성", "개발 기간 대폭 단축", "호출 비용 고려", ["클라우드 API"]),
            (f"{title} 경량 단일 모듈 직접 구현", f"외부 의존성 없이 순수 코드로 최소 기능 MVP를 빠르게 완성", "추가 비용 0원", "기능 확장 시 공수", ["내장 모듈"]),
        ]

    items = [
        BranchOptionItem(
            option_id=chr(65 + i),
            title=f"[{name}] 대안",
            description=desc,
            pros=pros,
            cons=cons,
            recommended_tools=tools,
        )
        for i, (name, desc, pros, cons, tools) in enumerate(opts)
    ]

    return BranchResponse(stage_name=f"{title} - 추천 도구 선택", options=items)