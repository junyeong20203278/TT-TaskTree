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

// frontend/src/api/wbsApi.js 에 추가


/**
 * 백엔드 WBS 작업순서·순환루프 검증 API 호출
 */
export async function validateWbsGraphApi(nodes, edges) {
  const response = await fetch(`${API_BASE_URL}/api/wbs/validate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nodes, edges }),
  });

  if (!response.ok) {
    throw new Error("WBS 검증 API 호출 실패");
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
        ? { ...node.style, border: "2px solid #EF4444", backgroundColor: "#FEF2F2" }
        : { ...node.style, border: "1px solid #CBD5E1", backgroundColor: "#FFFFFF" },
    };
  });
}