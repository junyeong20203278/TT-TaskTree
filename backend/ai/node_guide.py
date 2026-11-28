import json
from typing import List, Dict, Any
from pydantic import BaseModel, Field

from ai.llm_client import LLMClient

llm_client = LLMClient(temperature=0.3)


class NodeGuideOutput(BaseModel):
    description: str = Field(description="초보 개발자가 첫날 당장 따라 할 수 있는 단계별 실행 가이드 (3~4문장)")
    tools: List[str] = Field(description="이 작업에 활용할 실제 도구 또는 라이브러리 2~4개")
    checklist: List[str] = Field(description="완료 기준을 검증할 구체적 체크리스트 3~5개")


async def generate_node_guide(
    project_idea: str,
    total_weeks: int,
    target_node: Dict[str, Any],
    existing_nodes: List[Dict[str, Any]],
) -> Dict[str, Any]:
    prompt = f"""
당신은 실무형 소프트웨어 개발 멘토입니다.
- 프로젝트 주제: {project_idea} (총 {total_weeks}주)
- 대상 작업 노드: {json.dumps(target_node, ensure_ascii=False)}
- 주변 WBS 작업 맥락: {json.dumps(existing_nodes[:8], ensure_ascii=False)}

이 작업 노드를 실제로 수행할 때 우측 실무 가이드 사이드패널에 들어갈 내용을 작성하세요:
1. description: 추상적 표현 대신 무엇부터 손대야 하는지 실행 순서를 3~4문장으로 설명
2. tools: 실제 사용할 기술/도구/라이브러리명 2~4개
3. checklist: 작업 완료 여부를 확인할 구체적 할 일 3~5개
"""
    res: NodeGuideOutput = await llm_client.invoke(
        prompt=prompt,
        expected_schema=NodeGuideOutput,
        max_retries=1,
    )
    return {
        "description": res.description.strip(),
        "tools": [t.strip() for t in res.tools if str(t).strip()][:5],
        "checklist": [c.strip() for c in res.checklist if str(c).strip()][:6],
    }