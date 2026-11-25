from typing import List, Optional
from pydantic import BaseModel, Field


# ==========================================
# 1. 3지선다 브랜치(Option A, B, C) 항목 스키마
# ==========================================
class OptionItem(BaseModel):
    option_id: str = Field(..., description="선택지 식별자 (A, B, C)")
    title: str = Field(..., description="대안 기술 또는 설계 명칭")
    description: str = Field(..., description="세부 구현 내용 및 What/Why 설명")
    pros: str = Field(..., description="해당 방식 채택 시 핵심 장점")
    cons: str = Field(..., description="해당 방식 채택 시 고려해야 할 단점이나 리스크")
    recommended_tools: List[str] = Field(default_factory=list, description="추천 라이브러리 및 도구")


# 별칭(Alias) 유지: branch_generator.py 호환용
BranchOptionItem = OptionItem


# ==========================================
# 2. 3지선다 분기 요청 및 응답 스키마
# ==========================================
class BranchOptionRequest(BaseModel):
    idea: str = Field(default="스마트 캠핑카 대여 시스템", description="프로젝트 주제")
    parent_step_id: str = Field(default="gate-1", description="기준 관문 노드 ID")
    parent_title: str = Field(default="DB 스키마 및 아키텍처 확정", description="관문 작업 명칭")
    current_week: Optional[int] = Field(default=1, description="현재 진행 주차")
    team_size: Optional[int] = Field(default=4, description="팀원 규모")
    selected_history: Optional[List[str]] = Field(default_factory=list, description="이전 선택 이력")


class BranchResponse(BaseModel):
    parent_step_id: Optional[str] = Field(default=None, description="기준 관문 노드 ID")
    stage_name: str = Field(..., description="현재 진행 단계 및 관문 작업 명칭")
    options: List[OptionItem] = Field(..., description="실무 대안 3종")


# ==========================================
# 3. 개별 작업 노드 스키마
# ==========================================
class HybridTaskNode(BaseModel):
    id: str = Field(..., description="작업 고유 ID")
    title: str = Field(..., description="작업 제목")
    week: int = Field(..., description="진행 주차")
    category: str = Field(default="common", description="frontend, backend, devops, common")
    is_milestone: bool = Field(default=False, description="핵심 의사결정 관문 여부")
    dependencies: List[str] = Field(default_factory=list, description="선행 노드 ID 목록")
    description: Optional[str] = Field(default="", description="작업 상세 설명")
    tools: Optional[List[str]] = Field(default_factory=list, description="사용 도구")
    checklist: Optional[List[str]] = Field(default_factory=list, description="체크리스트")
    branch_options: Optional[List[OptionItem]] = Field(default_factory=list, description="관문용 3지선다")


# ==========================================
# 4. 전체 WBS 응답 스키마
# ==========================================
class HybridWbsResponse(BaseModel):
    project_title: str = Field(..., description="사용자 입력 프로젝트 주제")
    nodes: List[HybridTaskNode] = Field(..., description="생성된 노드 목록")


# ==========================================
# 5. GitHub 이슈 내보내기 스키마
# ==========================================
class GitHubExportItem(BaseModel):
    id: str = Field(..., description="노드 고유 ID")
    title: str = Field(..., description="이슈 제목")
    week: int = Field(..., description="진행 주차")
    category: str = Field(..., description="작업 카테고리 (frontend, backend, devops, common)")
    description: Optional[str] = Field(default="", description="작업 상세 설명")
    tools: Optional[List[str]] = Field(default_factory=list, description="추천 도구 목록")
    checklist: Optional[List[str]] = Field(default_factory=list, description="완료 체크리스트")


class GitHubExportRequest(BaseModel):
    github_token: str = Field(..., description="GitHub Personal Access Token")
    repo_owner: str = Field(..., description="GitHub 계정명 또는 조직명")
    repo_name: str = Field(..., description="저장소 이름")
    nodes: List[GitHubExportItem] = Field(..., description="이슈로 등록할 노드 목록")


class GitHubExportResponse(BaseModel):
    success: bool
    total_created: int
    created_issue_urls: List[str]