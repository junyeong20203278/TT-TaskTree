import React, { useEffect, useMemo, useState } from 'react';

const CATEGORY_SORT_RANK = {
  common: 0,
  frontend: 1,
  backend: 2,
  devops: 3,
};

function sortNodesForGitHubExport(nodes = []) {
  if (!Array.isArray(nodes)) return [];
  return [...nodes].sort((a, b) => {
    const startA = Number(a.data?.startWeek ?? a.data?.start_week ?? a.data?.week ?? 1);
    const startB = Number(b.data?.startWeek ?? b.data?.start_week ?? b.data?.week ?? 1);
    if (startA !== startB) return startA - startB;

    const endA = Number(a.data?.endWeek ?? a.data?.end_week ?? startA);
    const endB = Number(b.data?.endWeek ?? b.data?.end_week ?? startB);
    if (endA !== endB) return endA - endB;

    const catA = String(a.data?.category || a.data?.stage || '').toLowerCase();
    const catB = String(b.data?.category || b.data?.stage || '').toLowerCase();
    const rankA = CATEGORY_SORT_RANK[catA] ?? 9;
    const rankB = CATEGORY_SORT_RANK[catB] ?? 9;
    if (rankA !== rankB) return rankA - rankB;

    return String(a.data?.label || '').localeCompare(String(b.data?.label || ''), 'ko');
  });
}

export default function GitHubExportModal({ isOpen, onClose, nodes, onSuccess }) {
  const [repoUrl, setRepoUrl] = useState(() => localStorage.getItem('tt_gh_repo') || '');
  const [token, setToken] = useState(() => localStorage.getItem('tt_gh_token') || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const sortedNodes = useMemo(() => sortNodesForGitHubExport(nodes), [nodes]);

  useEffect(() => {
    if (isOpen) {
      const savedRepo = localStorage.getItem('tt_gh_repo');
      const savedToken = localStorage.getItem('tt_gh_token');
      if (savedRepo && !repoUrl) setRepoUrl(savedRepo);
      if (savedToken && !token) setToken(savedToken);
    }
  }, [isOpen, repoUrl, token]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setResult(null);

    if (!repoUrl.trim() || !token.trim()) {
      setError('GitHub 저장소 주소와 Personal Access Token을 모두 입력해 주세요.');
      return;
    }

    // "https://github.com/owner/repo" 또는 "owner/repo" 형태 분리
    const cleaned = repoUrl.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '');
    const parts = cleaned.split('/').filter(Boolean);
    if (parts.length < 2) {
      setError('저장소 형식이 올바르지 않습니다. 예: owner/repo 또는 https://github.com/owner/repo');
      return;
    }

    const normalizedRepo = `${parts[0]}/${parts[1]}`;
    const cleanToken = token.trim();

    const payload = {
      github_token: cleanToken,
      repo_owner: parts[0],
      repo_name: parts[1],
      nodes: sortedNodes.map((n, idx) => ({
        id: String(n.id || `node-${idx + 1}`),
        title: String(n.data?.label || '새 작업'),
        week: Number(n.data?.startWeek ?? n.data?.start_week ?? n.data?.week ?? 1),
        category: String(n.data?.category || n.data?.stage || 'common').toLowerCase(),
        description: String(n.data?.description || ''),
        tools: Array.isArray(n.data?.tools) ? n.data.tools : [],
        checklist: Array.isArray(n.data?.checklist) ? n.data.checklist : [],
      })),
    };

    setLoading(true);
    try {
      const response = await fetch('http://localhost:8000/api/github/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        let errMsg = 'GitHub 이슈 발행에 실패했습니다.';
        if (typeof data.detail === 'string') {
          errMsg = data.detail;
        } else if (Array.isArray(data.detail)) {
          errMsg = data.detail
            .map((d) => `${d.loc?.slice(-1)[0] || '필드'}: ${d.msg}`)
            .join(', ');
        }
        throw new Error(errMsg);
      }

      // 발행 성공 시 토큰과 저장소 경로를 브라우저에 저장해 동기화 버튼과 자동 공유
      localStorage.setItem('tt_gh_token', cleanToken);
      localStorage.setItem('tt_gh_repo', normalizedRepo);

      setResult(data);
      if (onSuccess) onSuccess(data, { token: cleanToken, repo: normalizedRepo });
    } catch (err) {
      setError(err.message || '이슈 발행 중 오류가 발생했습니다.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.55)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 200,
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: '460px',
          maxWidth: '92vw',
          backgroundColor: '#ffffff',
          borderRadius: '14px',
          padding: '24px',
          boxShadow: '0 20px 40px rgba(0, 0, 0, 0.2)',
          fontFamily: 'system-ui, -apple-system, sans-serif',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
          <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#0f172a' }}>
            GitHub Issues 일괄 발행
          </h2>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'none', border: 'none', fontSize: '18px', color: '#64748b', cursor: 'pointer' }}
          >
            ✕
          </button>
        </div>

        <p style={{ fontSize: '13px', color: '#475569', margin: '0 0 18px 0', lineHeight: 1.5 }}>
          현재 캔버스의 <strong>총 {sortedNodes.length}개 작업 노드</strong>를 주차순·역할별 라벨과 체크리스트가 포함된 GitHub Issue로 한 번에 등록합니다.
        </p>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
              대상 GitHub 저장소 (owner/repo 또는 URL)
            </label>
            <input
              type="text"
              value={repoUrl}
              onChange={(e) => setRepoUrl(e.target.value)}
              placeholder="예: my-team/project-repo"
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '9px 12px',
                borderRadius: '8px',
                border: '1px solid #cbd5e1',
                fontSize: '13px',
              }}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
              GitHub Personal Access Token (repo 권한 필요)
            </label>
            <input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="ghp_xxxxxxxxxxxxxxxxxxxx"
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '9px 12px',
                borderRadius: '8px',
                border: '1px solid #cbd5e1',
                fontSize: '13px',
              }}
            />
          </div>

          {error && (
            <div style={{ fontSize: '12px', color: '#dc2626', backgroundColor: '#fef2f2', padding: '10px 12px', borderRadius: '8px' }}>
              ⚠️ {error}
            </div>
          )}

          {result && (
            <div style={{ fontSize: '13px', color: '#15803d', backgroundColor: '#f0fdf4', padding: '12px', borderRadius: '8px', border: '1px solid #bbf7d0' }}>
              <strong>✅ 총 {result.total_created}개의 이슈가 발행되었습니다!</strong>
              {result.created_issue_urls?.[0] && (
                <div style={{ marginTop: '6px' }}>
                  <a
                    href={result.created_issue_urls[0].replace(/\/\d+$/, '')}
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: '#1d4ed8', fontWeight: 700, textDecoration: 'underline', fontSize: '12px' }}
                  >
                    GitHub 저장소 Issues 탭 바로가기 →
                  </a>
                </div>
              )}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '9px 16px',
                borderRadius: '8px',
                border: '1px solid #cbd5e1',
                backgroundColor: '#ffffff',
                color: '#334155',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              닫기
            </button>
            <button
              type="submit"
              disabled={loading}
              style={{
                padding: '9px 18px',
                borderRadius: '8px',
                border: 'none',
                backgroundColor: loading ? '#94a3b8' : '#0f172a',
                color: '#ffffff',
                fontSize: '13px',
                fontWeight: 700,
                cursor: loading ? 'not-allowed' : 'pointer',
              }}
            >
              {loading ? '이슈 발행 중...' : `${sortedNodes.length}개 이슈 일괄 발행`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}