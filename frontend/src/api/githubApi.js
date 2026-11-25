const API_BASE_URL = 'http://localhost:8000';

/**
 * 선택된 노드들을 GitHub Issues로 일괄 등록
 */
export async function exportIssuesToGitHub({ githubToken, repoOwner, repoName, nodes }) {
  const payload = {
    github_token: githubToken.trim(),
    repo_owner: repoOwner.trim(),
    repo_name: repoName.trim(),
    nodes: nodes.map((node, idx) => ({
      id: String(node.id || `node-${idx + 1}`),
      title: node.data?.label || node.title || '새 작업',
      week: Number(node.data?.startWeek ?? node.data?.week ?? node.week ?? 1),
      category: String(node.data?.category || node.data?.stage || node.category || 'common').toLowerCase(),
      description: node.data?.description || node.description || '',
      tools: Array.isArray(node.data?.tools) ? node.data.tools : (node.tools || []),
      checklist: Array.isArray(node.data?.checklist) ? node.data.checklist : (node.checklist || []),
    })),
  };

  const response = await fetch(`${API_BASE_URL}/api/github/export`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    let errMsg = 'GitHub 이슈 등록에 실패했습니다. 토큰 및 레포 경로를 확인하세요.';
    if (typeof errorData.detail === 'string') {
      errMsg = errorData.detail;
    } else if (Array.isArray(errorData.detail)) {
      errMsg = errorData.detail
        .map((d) => `${d.loc?.slice(-1)[0] || '필드'}: ${d.msg}`)
        .join(', ');
    }
    throw new Error(errMsg);
  }

  return await response.json();
}