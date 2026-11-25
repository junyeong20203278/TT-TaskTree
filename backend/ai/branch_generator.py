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
FAST_MODEL = "gemini-2.5-flash"


async def generate_branch_options(
    idea: str = "프로젝트",
    parent_title: str = "핵심 관문",
    parent_step_id: str = "gate-1",
    current_week: int = 1,
    team_size: int = 4,
    selected_history: Optional[List[str]] = None,
) -> BranchResponse:
    """프로젝트 주제와 관문에 딱 맞는 실제 라이브러리/구현 방식 3지선다 생성"""
    if not GEMINI_API_KEY:
        return get_fast_domain_options(idea, parent_title)

    prompt = f"""
당신은 실무 테크 리드입니다. 초보 개발팀({team_size}명)이 아래 관문을 돌파할 수 있도록 실제 사용할 구체적인 기술/라이브러리 대안 3가지를 제안하세요.

[프로젝트 정보]
- 프로젝트 주제: "{idea}"
- 현재 관문 단계: "{parent_title}" ({current_week}주차)

[필수 규칙]
1. "표준 라이브러리" 같은 추상적 명칭 절대 금지. 실제 설치해서 쓸 구체적인 패키지, 프레임워크, 오픈소스, 클라우드 API 명칭 3종을 제시하세요.
2. description은 2~3문장으로 ① 어떤 상황에서 이 방식을 선택해야 하는지 ② 채택 후 가장 먼저 세팅할 작업이 무엇인지 구체적으로 작성하세요.
3. recommended_tools에는 실제 패키지명/도구명 2~3개를 넣으세요.
4. 마크다운 기호 없이 순수 JSON만 출력하세요.

[출력 JSON 규격]
{{
  "stage_name": "{parent_title} - 기술 대안 선택",
  "options": [
    {{
      "option_id": "A",
      "title": "[구체적 기술/도구명] 기반 구현",
      "description": "선택 기준 및 채택 직후 첫 번째로 수행할 구체적 작업 안내",
      "pros": "핵심 장점 한 줄",
      "cons": "주의할 단점 한 줄",
      "recommended_tools": ["도구1", "도구2"]
    }},
    {{
      "option_id": "B",
      "title": "[구체적 기술/도구명] 기반 구현",
      "description": "선택 기준 및 채택 직후 첫 번째로 수행할 구체적 작업 안내",
      "pros": "핵심 장점 한 줄",
      "cons": "주의할 단점 한 줄",
      "recommended_tools": ["도구1", "도구2"]
    }},
    {{
      "option_id": "C",
      "title": "[구체적 기술/도구명] 기반 구현",
      "description": "선택 기준 및 채택 직후 첫 번째로 수행할 구체적 작업 안내",
      "pros": "핵심 장점 한 줄",
      "cons": "주의할 단점 한 줄",
      "recommended_tools": ["도구1", "도구2"]
    }}
  ]
}}
"""

    client = genai.Client(api_key=GEMINI_API_KEY)

    try:
        async def _call_gemini():
            response = await client.aio.models.generate_content(
                model=FAST_MODEL,
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    temperature=0.25,
                    max_output_tokens=2048,
                    thinking_config=types.ThinkingConfig(thinking_budget=0),
                ),
            )
            raw = response.text.strip()
            raw = re.sub(r"^```json\s*", "", raw)
            raw = re.sub(r"^```\s*", "", raw)
            raw = re.sub(r"\s*```$", "", raw)
            return json.loads(raw)

        parsed = await asyncio.wait_for(_call_gemini(), timeout=12.0)

        if "options" in parsed and len(parsed["options"]) >= 3:
            return BranchResponse.model_validate(parsed)

    except Exception as e:
        print(f"[AI Branch Fallback] 지연 또는 오류로 대체 템플릿 사용: {e}")

    return get_fast_domain_options(idea, parent_title)


def get_fast_domain_options(idea: str, title: str) -> BranchResponse:
    t = title.lower()

    if any(k in t for k in ["통신", "소켓", "프로토콜", "socket"]):
        opts = [
            ("FastAPI WebSockets", "실시간 양방향 데이터 스트림을 최저 지연으로 전송할 때 적합합니다. 채택 후 백엔드에 `/ws` 엔드포인트를 열고 연결 세션을 관리하는 매니저 클래스를 먼저 작성하세요.", "최저 지연 시간 및 양방향 통신", "연결 끊김 재접속 로직 직접 구현 필요", ["FastAPI", "WebSockets"]),
            ("Socket.io", "네트워크 재연결과 방(Room) 단위 브로드캐스팅을 안정적으로 다룰 때 추천합니다. `python-socketio`와 `socket.io-client`를 설치해 이벤트 명세부터 정의하세요.", "자동 재연결 및 룸 기능 내장", "순수 WebSocket 대비 약간의 오버헤드", ["Socket.io", "python-socketio"]),
            ("Server-Sent Events (SSE)", "서버에서 클라이언트로 실시간 결과만 단방향 스트리밍할 때 가장 단순합니다. `sse-starlette` 패키지를 설치해 HTTP 스트림 응답 엔드포인트를 구성하세요.", "구현 난이도 최하 및 HTTP 호환성", "클라이언트→서버 실시간 전송 불가", ["sse-starlette", "EventSource"]),
        ]
    elif any(k in t for k in ["배포", "인프라", "클라우드", "ci", "cd"]):
        opts = [
            ("Docker Compose", "로컬 환경과 운영 서버 환경을 100% 동일하게 맞춰 한 번에 띄울 때 필수입니다. `Dockerfile`과 `docker-compose.yml`을 작성해 프론트·백엔드 컨테이너 통신부터 검증하세요.", "환경 충돌 제로 및 원클릭 실행", "초기 이미지 빌드 및 네트워크 설정 공수", ["Docker", "Docker Compose"]),
            ("Vercel + Render", "서버 인프라 설정 없이 GitHub 푸시만으로 5분 만에 무료 배포할 때 추천합니다. 프론트는 Vercel, 백엔드는 Render에 저장소를 연결해 자동 배포를 활성화하세요.", "인프라 관리 불필요 및 초고속 배포", "무료 티어 유휴 시간 슬립 모드 존재", ["Vercel", "Render", "GitHub"]),
            ("AWS EC2 + Nginx", "직접 Linux 서버를 제어하며 커스텀 도메인과 리버스 프록시를 구성할 때 사용합니다. EC2 인스턴스 생성 후 Nginx로 80/443 포트 포워딩부터 세팅하세요.", "완벽한 서버 제어권 및 실무 경험", "보안 그룹·SSL 인증서 등 수동 관리 필요", ["AWS EC2", "Nginx", "Certbot"]),
        ]
    else:
        opts = [
            ("FastAPI + React REST 표준 아키텍처", f"'{idea}'의 기능을 명확한 API 엔드포인트 단위로 분리해 빠르게 구현할 때 적합합니다. Swagger(`/docs`)에서 핵심 요청/응답 JSON 스키마부터 확정하세요.", "학습 곡선이 낮고 디버깅이 매우 직관적", "실시간 양방향 푸시 기능에는 한계", ["FastAPI", "React", "Pydantic"]),
            ("비동기 큐(Redis) + 백그라운드 워커 구조", f"'{idea}'에서 연산량이 크거나 외부 AI 호출 대기 시간이 긴 작업을 안정적으로 처리할 때 추천합니다. Redis 브로커를 띄우고 비동기 작업 상태 조회 API를 먼저 만드세요.", "대용량/장시간 작업 시 서버 응답 지연 방지", "Redis 등 추가 미들웨어 세팅 필요", ["FastAPI", "Redis", "Celery"]),
            ("Supabase BaaS + 경량 백엔드 하이브리드", f"DB·인증·실시간 구독을 Supabase로 해결하고 '{idea}'의 핵심 AI/도메인 로직만 백엔드로 분리할 때 최적입니다. Supabase 테이블 스키마와 RLS 정책부터 생성하세요.", "초기 백엔드 개발 공수 50% 이상 단축", "클라우드 플랫폼 API 규격에 종속", ["Supabase", "React", "FastAPI"]),
        ]

    items = [
        BranchOptionItem(
            option_id=chr(65 + i),
            title=f"[{name}] 기반 구현",
            description=desc,
            pros=pros,
            cons=cons,
            recommended_tools=tools,
        )
        for i, (name, desc, pros, cons, tools) in enumerate(opts)
    ]

    return BranchResponse(stage_name=f"{title} - 기술 대안 선택", options=items)