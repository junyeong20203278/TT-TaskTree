import os
from dotenv import load_dotenv
from ai.llm_client import LLMClient
from ai.schemas import HybridWbsResponse, HybridTaskNode, OptionItem

load_dotenv()

llm_client = LLMClient(model_id="gemini-2.5-flash", temperature=0.25)


async def generate_macro_skeleton(
    idea: str,
    duration_weeks: int = 8,
    team_size: int = 4
) -> HybridWbsResponse:
    prompt = f"""
    당신은 IT 프로젝트 소프트웨어 공학 수석 아키텍트이자 실무 테크 리드입니다.
    초보 개발팀이 WBS만 보고도 "오늘 당장 무엇부터 어떻게 시작해야 하는지" 바로 실행할 수 있도록 총 {duration_weeks}주 일정의 상세 WBS를 설계하세요.

    [사용자 프로젝트 정보]
    - 주제: {idea}
    - 총 개발 기간: {duration_weeks}주
    - 팀원 규모: {team_size}명

    [필수 규칙]
    1. 전체 일정은 반드시 1주차부터 시작하여 정확히 {duration_weeks}주차에 최종 배포·완료되도록 설계하세요.
    2. 노드 개수를 억지로 고정하지 말고, '{idea}' 프로젝트의 기능 복잡도와 {duration_weeks}주 기간에 가장 적합한 수의 작업 노드를 자율적으로 도출하세요.
    3. 모든 노드의 `week` 값은 1 이상 {duration_weeks} 이하의 정수여야 합니다.
    4. 개발 팀원({team_size}명)의 역할 분담을 고려해 frontend, backend, devops, common 작업이 병렬로 적절히 배치되도록 하세요.
    5. **초보 개발자를 위한 상세 실행 가이드 필수 작성**:
       - `description`: 추상적인 한 줄 요약 금지. 반드시 `[1단계: 환경/준비] ... [2단계: 핵심 구현] ... [3단계: 검증/연동] ...` 형식으로 첫날부터 당장 수행할 구체적인 실행 절차를 3~4문장으로 작성하세요.
       - `tools`: "표준 도구" 같은 모호한 단어 금지. '{idea}' 구현에 실제로 설치하고 사용할 구체적인 라이브러리, 프레임워크, 오픈소스 패키지명 2~4개를 적으세요.
       - `checklist`: 해당 작업을 완료(Done)했다고 판단할 수 있는 구체적이고 검증 가능한 실무 체크리스트 4~5개를 작성하세요.
    6. 주요 아키텍처 의사결정이 필요한 관문은 is_milestone을 true로 지정하고, '{idea}' 주제에 맞는 구체적인 실무 대안 3가지(branch_options: A, B, C)를 채우세요.
    7. 일반 작업 노드는 branch_options를 빈 리스트([])로 두세요.
    8. dependencies는 선행 노드의 ID를 참조하여 의존 관계를 명확히 연결하세요.
    """

    try:
        result: HybridWbsResponse = await llm_client.invoke(
            prompt=prompt,
            expected_schema=HybridWbsResponse,
            max_retries=2,
        )
        for node in result.nodes:
            node.week = max(1, min(duration_weeks, node.week))
        return result
    except Exception as e:
        print(f"[AI Skeleton] Gemini 생성 실패로 {duration_weeks}주 동적 템플릿 반환: {e}")
        return get_fallback_hybrid_wbs(idea, duration_weeks, team_size)


def get_fallback_hybrid_wbs(idea: str, duration_weeks: int, team_size: int) -> HybridWbsResponse:
    w_plan = 1
    w_arch = max(1, round(duration_weeks * 0.2))
    w_dev = max(w_arch, round(duration_weeks * 0.45))
    w_mid = max(w_dev, round(duration_weeks * 0.7))
    w_qa = max(w_mid, round(duration_weeks * 0.85))
    w_release = max(1, duration_weeks)

    return HybridWbsResponse(
        project_title=idea,
        nodes=[
            HybridTaskNode(
                id="task-1",
                title=f"{idea} 요구사항 명세 및 핵심 유저 플로우 확정",
                week=w_plan,
                category="common",
                is_milestone=False,
                dependencies=[],
                description=(
                    f"[1단계: 핵심 범위 확정] '{idea}'에서 반드시 구현할 핵심 기능(Must-Have) 3가지를 추려내고 결제·관리자 등 부가 기능은 과감히 제외합니다. "
                    f"[2단계: 화면 흐름 설계] Figma로 핵심 사용자 시나리오(Happy Path) 와이어프레임 3~4장을 스케치합니다. "
                    f"[3단계: 저장소 세팅] GitHub 레포지토리와 frontend/backend 폴더 구조를 생성하고 팀원 간 API JSON 입출력 규격을 합의합니다."
                ),
                tools=["Figma", "GitHub", "Notion", "Swagger"],
                checklist=[
                    "핵심 기능(Must-Have) 3가지와 제외 범위(Won't-Have) 문서화 완료",
                    "Figma 핵심 화면 와이어프레임 3~4장 초안 작성 완료",
                    "프론트엔드-백엔드 간 핵심 API 요청/응답 JSON 스키마 합의",
                    "GitHub 공동 저장소 생성 및 브랜치/커밋 컨벤션 세팅 완료"
                ]
            ),
            HybridTaskNode(
                id="task-2",
                title="시스템 아키텍처 및 핵심 기술 스택 결정",
                week=w_arch,
                category="common",
                is_milestone=True,
                dependencies=["task-1"],
                description=(
                    f"[1단계: 데이터 흐름 설계] '{idea}'의 클라이언트 요청부터 서버 처리, 외부 API/DB 저장까지의 아키텍처 다이어그램을 작성합니다. "
                    f"[2단계: 핵심 라이브러리 선정] 실시간 통신·AI 모델·DB 등 핵심 기술 스택의 무료 티어 한도와 호환성을 검증합니다. "
                    f"[3단계: 헬로월드 검증] 선택한 스택으로 최소 동작 프로토타입(PoC)을 띄워 통신 지연 시간을 측정합니다."
                ),
                tools=["FastAPI", "React", "PostgreSQL", "Docker"],
                checklist=[
                    "전체 시스템 아키텍처 구성도(입력-처리-출력 흐름) 작성 완료",
                    "핵심 외부 API 및 오픈소스 라이브러리의 로컬 구동 테스트 통과",
                    "주요 DB 테이블 ERD 초안 및 연관관계(1:N, N:M) 검증 완료",
                    "팀원 전원 로컬 개발 환경(.env 및 패키지 설치) 동기화 완료"
                ],
                branch_options=[
                    OptionItem(
                        option_id="opt-A",
                        title="표준 모놀리식 & REST API 구조",
                        description="단일 백엔드 서버에서 모든 비즈니스 로직을 처리하여 초보 팀이 가장 빠르게 개발하고 디버깅할 수 있는 구조입니다.",
                        pros="개발 속도가 빠르고 인프라 관리 복잡도가 매우 낮음",
                        cons="무거운 연산이나 동시 접속 폭증 시 병목 발생 가능",
                        recommended_tools=["FastAPI", "PostgreSQL", "React"]
                    ),
                    OptionItem(
                        option_id="opt-B",
                        title="비동기 워커 분리 & 실시간 스트리밍 구조",
                        description="일반 API와 무거운 연산/스트리밍 처리를 분리하여 응답 지연 없이 매끄러운 사용자 경험을 제공합니다.",
                        pros="실시간 처리 성능과 서버 안정성이 뛰어남",
                        cons="비동기 상태 관리 및 큐 인프라 설정 공수 추가",
                        recommended_tools=["FastAPI", "WebSockets", "Redis"]
                    ),
                    OptionItem(
                        option_id="opt-C",
                        title="BaaS 클라우드 활용 경량 아키텍처",
                        description="인증·DB·스토리지를 클라우드 BaaS로 대체하고 핵심 도메인 로직 구현에만 집중합니다.",
                        pros="백엔드 보일러플레이트 개발 시간을 50% 이상 단축",
                        cons="특정 클라우드 플랫폼 규격에 종속됨",
                        recommended_tools=["Supabase", "React", "FastAPI"]
                    )
                ]
            ),
            HybridTaskNode(
                id="task-3",
                title="UI/UX 컴포넌트 및 핵심 인터랙션 화면 개발",
                week=w_dev,
                category="frontend",
                is_milestone=False,
                dependencies=["task-2"],
                description=(
                    f"[1단계: 라우팅 및 레이아웃] 메인 작업 화면과 상태 표시 영역의 반응형 레이아웃 뼈대를 잡습니다. "
                    f"[2단계: 목업 데이터 연동] 백엔드 API 완성 전 더미 JSON 데이터로 사용자 입력과 결과 렌더링 상태를 먼저 구현합니다. "
                    f"[3단계: 예외 UI 처리] 로딩 스피너, 네트워크 오류 알림, 빈 상태(Empty State) 안내 화면을 추가합니다."
                ),
                tools=["React", "Vite", "TailwindCSS", "Zustand"],
                checklist=[
                    "핵심 메인 화면 및 사용자 입력 컨트롤 컴포넌트 구현 완료",
                    "더미 데이터를 활용한 상태 변화 및 화면 렌더링 동작 확인",
                    "로딩 중 상태(Loading) 및 API 에러 핸들링 UI 반영 완료",
                    "백엔드 API 엔드포인트 연동을 위한 클라이언트 함수 모듈화"
                ]
            ),
            HybridTaskNode(
                id="task-4",
                title="데이터 모델링 및 핵심 비즈니스 로직 API 구현",
                week=w_dev,
                category="backend",
                is_milestone=False,
                dependencies=["task-2"],
                description=(
                    f"[1단계: 스키마 정의] Pydantic과 ORM을 이용해 입출력 데이터 모델과 검증 규칙을 코드로 고정합니다. "
                    f"[2단계: 핵심 파이프라인 구현] '{idea}'의 가장 중요한 핵심 처리 로직과 데이터 저장/조회 엔드포인트를 작성합니다. "
                    f"[3단계: Swagger 단위 테스트] 자동 생성된 `/docs` 문서에서 정상 입력과 잘못된 입력에 대한 응답 코드를 검증합니다."
                ),
                tools=["FastAPI", "Pydantic", "SQLAlchemy", "Pytest"],
                checklist=[
                    "입출력 데이터 검증용 Pydantic 스키마 및 DB 모델 정의 완료",
                    "핵심 비즈니스 로직 처리 엔드포인트 구현 완료",
                    "외부 API 실패 또는 잘못된 파라미터 입력 시 예외 처리(4xx/5xx) 적용",
                    "FastAPI Swagger UI(/docs)를 통한 전 엔드포인트 동작 검증 완료"
                ]
            ),
            HybridTaskNode(
                id="task-5",
                title="프론트-백엔드 E2E 통합 및 중간 점검 마일스톤",
                week=w_mid,
                category="common",
                is_milestone=True,
                dependencies=["task-3", "task-4"],
                description=(
                    "[1단계: 실제 API 결합] 프론트엔드의 더미 데이터를 제거하고 실제 백엔드 서버와 CORS 설정을 맞춰 연동합니다. "
                    "[2단계: 핵심 시나리오 완주] 사용자가 처음 접속해 핵심 결과를 얻기까지의 전체 흐름을 끊김 없이 실행해 봅니다. "
                    "[3단계: 병목 및 결함 기록] 통합 과정에서 발생하는 데이터 불일치나 지연 구간을 이슈로 등록하고 우선순위를 정합니다."
                ),
                tools=["Postman", "Chrome DevTools", "GitHub Issues"],
                checklist=[
                    "프론트엔드-백엔드 간 CORS 및 실제 데이터 송수신 연동 완료",
                    "핵심 유저 시나리오(Happy Path) 처음부터 끝까지 에러 없이 완주",
                    "통합 테스트 중 발견된 크리티컬 버그 리스트업 및 담당자 배정",
                    "남은 주차 일정 대비 미완성 기능 스코프 재조정 합의"
                ],
                branch_options=[
                    OptionItem(
                        option_id="opt-A",
                        title="핵심 기능 안정화 및 예외 처리 집중 보완",
                        description="새로운 기능 추가를 멈추고 현재까지 구현된 핵심 플로우의 버그 제거와 응답 속도 개선에 집중합니다.",
                        pros="최종 시연 시 오류가 나지 않는 높은 완성도 확보",
                        cons="부가적인 편의 기능 확장은 제한됨",
                        recommended_tools=["Pytest", "Sentry"]
                    ),
                    OptionItem(
                        option_id="opt-B",
                        title="사용자 편의 기능 및 시각화 고도화",
                        description="기본 동작 위에 히스토리 저장, 결과 내보내기, 실시간 피드백 UI 등 사용자 경험을 높이는 기능을 추가합니다.",
                        pros="결과물의 시각적 임팩트와 사용성이 크게 향상됨",
                        cons="새 코드 추가로 인한 통합 테스트 부담 증가",
                        recommended_tools=["TailwindCSS", "Recharts"]
                    ),
                    OptionItem(
                        option_id="opt-C",
                        title="Docker 컨테이너화 및 자동 배포 파이프라인 조기 구축",
                        description="운영 환경 배포를 미리 세팅하여 팀원 누구나 변경 사항을 즉시 서버에 반영해 테스트할 수 있게 만듭니다.",
                        pros="배포 직전 환경 차이로 인한 대형 사고 예방",
                        cons="인프라 설정에 개발 시간 일부 할애",
                        recommended_tools=["Docker", "GitHub Actions"]
                    )
                ]
            ),
            HybridTaskNode(
                id="task-6",
                title="통합 QA 테스트 및 예외 케이스 최적화",
                week=w_qa,
                category="common",
                is_milestone=False,
                dependencies=["task-5"],
                description=(
                    "[1단계: 경계값 및 실패 테스트] 빈 값 입력, 네트워크 지연, 대용량 데이터 등 비정상 상황에서도 앱이 죽지 않도록 방어합니다. "
                    "[2단계: 성능 및 UX 다듬기] 불필요한 API 중복 호출을 줄이고 응답 대기 시간을 단축합니다. "
                    "[3단계: 최종 시연 리허설] 실제 발표 환경과 동일한 조건에서 데모 시나리오를 3회 이상 반복 검증합니다."
                ),
                tools=["Pytest", "Lighthouse", "Docker"],
                checklist=[
                    "빈 입력·특수문자·네트워크 단절 등 엣지 케이스 방어 코드 적용",
                    "핵심 API 평균 응답 시간 측정 및 병목 구간 최적화 완료",
                    "실제 사용자 관점의 사용성 테스트 및 UI 오탈자·레이아웃 점검",
                    "최종 데모 시연 시나리오 확정 및 리허설 3회 완료"
                ]
            ),
            HybridTaskNode(
                id="task-7",
                title="프로덕션 배포 및 최종 산출물 문서화",
                week=w_release,
                category="devops",
                is_milestone=True,
                dependencies=["task-6"],
                description=(
                    f"[1단계: 운영 환경 배포] 클라우드 서버에 프론트엔드와 백엔드를 배포하고 외부 접속 URL을 확보합니다. "
                    f"[2단계: 환경변수 및 보안 점검] API 키가 GitHub에 노출되지 않았는지 확인하고 운영용 환경변수를 설정합니다. "
                    f"[3단계: README 및 매뉴얼 작성] 누구나 프로젝트를 재현할 수 있도록 설치·실행 방법과 시스템 구성도를 문서화합니다."
                ),
                tools=["Docker", "AWS / Vercel", "GitHub"],
                checklist=[
                    "외부 네트워크에서 접속 가능한 배포 URL 정상 동작 확인",
                    "API 키 등 민감 정보 보안 점검(.gitignore 및 환경변수 분리) 완료",
                    "GitHub README.md에 실행 가이드 및 아키텍처 구성도 업데이트",
                    "최종 발표 자료 및 시연 백업 영상 준비 완료"
                ]
            )
        ]
    )