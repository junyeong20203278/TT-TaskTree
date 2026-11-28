const API_BASE_URL = 'http://localhost:8000';

/**
 * 1. 프로젝트 WBS 전체 뼈대 생성 (Gemini 기반 1회 호출)
 */
export async function generateWbs({ idea, teamSize = 4, durationWeeks = 8 }) {
  const response = await fetch(`${API_BASE_URL}/api/generate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      idea: idea.trim(),
      team_size: Number(teamSize),
      duration_weeks: Number(durationWeeks),
    }),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.detail || 'WBS 생성에 실패했습니다.');
  }

  return await response.json();
}

/**
 * 2. 관문 노드 3지선다 분기 옵션 조회
 */
export async function fetchBranchOptions({
  idea,
  parentStepId,
  parentTitle,
  currentWeek = 1,
  teamSize = 4,
  selectedHistory = [],
}) {
  const response = await fetch(`${API_BASE_URL}/api/branch/options`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      idea: idea.trim(),
      parent_step_id: parentStepId,
      parent_title: parentTitle,
      current_week: Number(currentWeek),
      team_size: Number(teamSize),
      selected_history: selectedHistory,
    }),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.detail || '3지선다 옵션 생성에 실패했습니다.');
  }

  return await response.json();
}

/**
 * 3. WBS 프로젝트 로컬 파일 저장소에 저장 (StorageService 연동)
 */
export async function saveProjectWbs(projectId, wbsData) {
  const response = await fetch(`${API_BASE_URL}/api/storage/save`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      project_id: projectId,
      wbs_data: wbsData,
    }),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.detail || '프로젝트 저장에 실패했습니다.');
  }

  return await response.json();
}

/**
 * 4. WBS 프로젝트 로컬 파일 저장소에서 불러오기
 */
export async function loadProjectWbs(projectId) {
  const response = await fetch(`${API_BASE_URL}/api/storage/project/${projectId}`);

  if (response.status === 404) {
    return null; // 저장된 데이터 없음
  }

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.detail || '프로젝트 불러오기에 실패했습니다.');
  }

  return await response.json();
}

/**
 * 5. 실무 가이드 템플릿 로드 (SidePanel 연동)
 */
export async function loadGuideTemplate(topic) {
  const response = await fetch(`${API_BASE_URL}/api/storage/guide/${topic}`);
  if (!response.ok) return null;
  return await response.json();
}

/**
 * 6. 백엔드 WBS 작업순서·순환루프 검증 API 호출
 */
export async function validateWbsGraphApi(nodes, edges) {
  const response = await fetch(`${API_BASE_URL}/api/wbs/validate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nodes, edges }),
  });

  if (!response.ok) {
    throw new Error('WBS 검증 API 호출 실패');
  }
  return await response.json(); // { is_valid, error_node_ids, error_details }
}

/**
 * 검증 결과를 바탕으로 노드 데이터에 오류 플래그 주입
 */
export function injectErrorFlagsToNodes(nodes, validationResult) {
  const errorMap = new Map(
    (validationResult.error_details || []).map((err) => [err.node_id, err])
  );

  return nodes.map((node) => {
    const errorInfo = errorMap.get(node.id);
    const hasError = Boolean(errorInfo);

    return {
      ...node,
      data: {
        ...node.data,
        hasError,
        errorType: hasError ? errorInfo.error_type : null,
        errorMessage: hasError ? errorInfo.message : null,
      },
      style: hasError
        ? { ...node.style, border: '2px solid #EF4444', backgroundColor: '#FEF2F2' }
        : { ...node.style, border: '1px solid #CBD5E1', backgroundColor: '#FFFFFF' },
    };
  });
}

/**
 * 7. AI 기반 신규·수정 노드 일정 및 개발 단계 적합성 판별 API 호출
 */
export async function checkNodeScheduleWithAi({
  projectIdea,
  totalWeeks,
  targetNode,
  existingNodes,
  edges,
}) {
  const response = await fetch(`${API_BASE_URL}/api/wbs/ai-check-node`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      project_idea: projectIdea || '소프트웨어 개발 프로젝트',
      total_weeks: Number(totalWeeks || 8),
      target_node: {
        id: targetNode.id,
        label: targetNode.data?.label || '',
        stage: targetNode.data?.stage || '개발',
        start_week: Number(targetNode.data?.startWeek ?? 1),
        end_week: Number(targetNode.data?.endWeek ?? 1),
      },
      existing_nodes: existingNodes.map((n) => ({
        id: n.id,
        label: n.data?.label || '',
        stage: n.data?.stage || '개발',
        start_week: Number(n.data?.startWeek ?? 1),
        end_week: Number(n.data?.endWeek ?? 1),
      })),
      edges: edges.map((e) => ({
        source: e.source,
        target: e.target,
      })),
    }),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.detail || 'AI 일정 적합성 검증 API 호출 실패');
  }

  return await response.json(); // { is_fit, message, recommended_start_week, recommended_end_week }
}

/**
 * 8. AI 일정 적합성 판별 결과를 대상 노드의 오류 플래그(hasError)에 반영
 */
export function applyAiNodeCheckResult(nodes, targetNodeId, aiResult) {
  if (aiResult.is_fit) return nodes;

  const fullMessage = `${aiResult.message} (권장: ${aiResult.recommended_start_week}~${aiResult.recommended_end_week}주차)`;

  return nodes.map((node) => {
    if (node.id !== targetNodeId) return node;

    return {
      ...node,
      data: {
        ...node.data,
        hasError: true,
        errorType: 'AI_SCHEDULE_MISMATCH',
        errorMessage: fullMessage,
      },
      style: {
        ...node.style,
        border: '2px solid #EF4444',
        backgroundColor: '#FEF2F2',
      },
    };
  });
}

/**
 * 9. 신규·수정 노드용 사이드패널 가이드(description, tools, checklist) AI 생성
 */
export async function fetchNodeGuideWithAi({
  projectIdea,
  totalWeeks,
  targetNode,
  existingNodes = [],
}) {
  const response = await fetch(`${API_BASE_URL}/api/node/guide`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      project_idea: projectIdea || '소프트웨어 개발 프로젝트',
      total_weeks: Number(totalWeeks || 8),
      target_node: {
        id: targetNode.id,
        label: targetNode.data?.label || '',
        stage: targetNode.data?.stage || '개발',
        start_week: Number(targetNode.data?.startWeek ?? 1),
        end_week: Number(targetNode.data?.endWeek ?? 1),
      },
      existing_nodes: existingNodes.map((n) => ({
        id: n.id,
        label: n.data?.label || '',
        stage: n.data?.stage || '개발',
        start_week: Number(n.data?.startWeek ?? 1),
        end_week: Number(n.data?.endWeek ?? 1),
      })),
    }),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.detail || '사이드패널 가이드 생성에 실패했습니다.');
  }

  return await response.json(); // { description, tools, checklist }
}

/**
 * 10. 확정된 WBS 노드를 GitHub Issues로 일괄 발행
 */
export async function exportWbsToGitHub({ token, owner, repo, nodes }) {
  const formattedNodes = nodes.map((n) => ({
    title: n.data?.label || '새 작업',
    week: Number(n.data?.startWeek ?? 1),
    category: String(n.data?.category || n.data?.stage || 'common').toLowerCase(),
    description: n.data?.description || '',
    tools: Array.isArray(n.data?.tools) ? n.data.tools : [],
    checklist: Array.isArray(n.data?.checklist) ? n.data.checklist : [],
  }));

  const response = await fetch(`${API_BASE_URL}/api/github/export`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      token: token.trim(),
      owner: owner.trim(),
      repo: repo.trim(),
      nodes: formattedNodes,
    }),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.detail || 'GitHub 이슈 발행에 실패했습니다.');
  }

  return await response.json(); // { success, total_created, created_issue_urls }
}