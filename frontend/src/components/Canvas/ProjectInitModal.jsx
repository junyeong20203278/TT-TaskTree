import React, { useEffect, useState } from 'react';

const API_BASE_URL = 'http://localhost:8000';

export default function ProjectInitModal({ onComplete, onLoadSavedProject }) {
  const [idea, setIdea] = useState('');
  const [team, setTeam] = useState('TripleS');
  const [teamSize, setTeamSize] = useState(4);
  const [durationWeeks, setDurationWeeks] = useState(8);

  const [savedProjects, setSavedProjects] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingId, setLoadingId] = useState(null);

  const fetchSavedProjects = async () => {
    setLoadingList(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/storage/projects`);
      if (!res.ok) return;
      const data = await res.json();
      const rawList = data.projects || [];

      const detailed = await Promise.all(
        rawList.map(async (item) => {
          const projectId = typeof item === 'string' ? item : item.project_id;
          try {
            const detailRes = await fetch(`${API_BASE_URL}/api/storage/project/${projectId}`);
            if (detailRes.ok) {
              const wbsData = await detailRes.json();
              const meta = wbsData.projectMeta || {};
              return {
                project_id: projectId,
                idea: meta.idea || projectId,
                team: meta.team || 'TripleS',
                teamSize: meta.teamSize || 4,
                durationWeeks: meta.durationWeeks || 8,
                nodeCount: Array.isArray(wbsData.nodes) ? wbsData.nodes.length : 0,
              };
            }
          } catch {
            // 개별 조회 실패 시 기본값 폴백
          }
          return {
            project_id: projectId,
            idea: projectId,
            team: 'TripleS',
            teamSize: 4,
            durationWeeks: 8,
            nodeCount: 0,
          };
        })
      );

      setSavedProjects(detailed);
    } catch (err) {
      console.warn('저장된 프로젝트 목록 조회 실패:', err);
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    fetchSavedProjects();
  }, []);

  const handleCreateSubmit = (e) => {
    e.preventDefault();
    if (!idea.trim()) return;

    const slug = idea.trim().slice(0, 15).replace(/[^a-zA-Z0-9가-힣]/g, '_');
    const projectId = `${slug}_${Date.now().toString().slice(-5)}`;

    onComplete({
      id: projectId,
      idea: idea.trim(),
      team: team.trim() || 'TripleS',
      teamSize: Number(teamSize),
      durationWeeks: Number(durationWeeks),
    });
  };

  const handleSelectSaved = async (proj) => {
    setLoadingId(proj.project_id);
    try {
      const res = await fetch(`${API_BASE_URL}/api/storage/project/${proj.project_id}`);
      if (!res.ok) throw new Error('프로젝트 데이터를 불러올 수 없습니다.');
      const wbsData = await res.json();

      onLoadSavedProject(
        {
          id: proj.project_id,
          idea: proj.idea,
          team: proj.team,
          teamSize: proj.teamSize,
          durationWeeks: proj.durationWeeks,
        },
        wbsData
      );
    } catch (err) {
      alert(err.message);
    } finally {
      setLoadingId(null);
    }
  };

  const handleDeleteSaved = async (e, projectId) => {
    e.stopPropagation();
    if (!window.confirm('이 저장된 프로젝트를 삭제할까요?')) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/storage/project/${projectId}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setSavedProjects((prev) => prev.filter((p) => p.project_id !== projectId));
      }
    } catch (err) {
      alert('삭제 중 오류가 발생했습니다.');
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #0f172a 100%)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        fontFamily: 'system-ui, -apple-system, sans-serif',
      }}
    >
      <div
        style={{
          width: '980px',
          maxWidth: '100%',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(390px, 1fr))',
          gap: '28px',
          backgroundColor: '#ffffff',
          borderRadius: '20px',
          padding: '32px',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.45)',
        }}
      >
        {/* 좌측: 새 프로젝트 AI 생성 */}
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <div
              style={{
                display: 'inline-block',
                padding: '4px 10px',
                borderRadius: '999px',
                backgroundColor: '#eff6ff',
                color: '#2563eb',
                fontSize: '12px',
                fontWeight: 700,
                marginBottom: '12px',
              }}
            >
              TaskTree · WBS & GitHub Workspace
            </div>
            <h1 style={{ margin: '0 0 8px 0', fontSize: '24px', fontWeight: 800, color: '#0f172a' }}>
              새 프로젝트 WBS 생성
            </h1>
            <p style={{ margin: '0 0 24px 0', fontSize: '13px', color: '#64748b', lineHeight: 1.5 }}>
              프로젝트 주제와 기간을 입력하면 AI가 주차별 작업 뼈대와 의사결정 관문을 자동 설계합니다.
            </p>

            <form onSubmit={handleCreateSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                  프로젝트 주제 / 아이디어 *
                </label>
                <input
                  type="text"
                  required
                  value={idea}
                  onChange={(e) => setIdea(e.target.value)}
                  placeholder="예: AI 기반 실시간 수어 통역 모바일 앱"
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '11px 14px',
                    borderRadius: '10px',
                    border: '1px solid #cbd5e1',
                    fontSize: '14px',
                  }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                    개발 기간 (주)
                  </label>
                  <input
                    type="number"
                    min="2"
                    max="24"
                    value={durationWeeks}
                    onChange={(e) => setDurationWeeks(e.target.value)}
                    style={{
                      width: '100%',
                      boxSizing: 'border-box',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      border: '1px solid #cbd5e1',
                      fontSize: '14px',
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                    팀 인원 (명)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="15"
                    value={teamSize}
                    onChange={(e) => setTeamSize(e.target.value)}
                    style={{
                      width: '100%',
                      boxSizing: 'border-box',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      border: '1px solid #cbd5e1',
                      fontSize: '14px',
                    }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#334155', marginBottom: '6px' }}>
                  팀 이름
                </label>
                <input
                  type="text"
                  value={team}
                  onChange={(e) => setTeam(e.target.value)}
                  placeholder="예: TripleS"
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    padding: '10px 12px',
                    borderRadius: '10px',
                    border: '1px solid #cbd5e1',
                    fontSize: '14px',
                  }}
                />
              </div>

              <button
                type="submit"
                style={{
                  marginTop: '8px',
                  padding: '13px',
                  borderRadius: '10px',
                  border: 'none',
                  backgroundColor: '#2563eb',
                  color: '#ffffff',
                  fontSize: '14px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                AI로 WBS 캔버스 생성하기 →
              </button>
            </form>
          </div>
        </div>

        {/* 우측: 저장된 프로젝트 불러오기 */}
        <div
          style={{
            backgroundColor: '#f8fafc',
            borderRadius: '14px',
            padding: '22px',
            border: '1px solid #e2e8f0',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
            <h2 style={{ margin: 0, fontSize: '16px', fontWeight: 800, color: '#0f172a' }}>
              저장된 프로젝트 불러오기
            </h2>
            <span style={{ fontSize: '12px', color: '#64748b', fontWeight: 600 }}>
              총 {savedProjects.length}개
            </span>
          </div>

          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              maxHeight: '350px',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
            }}
          >
            {loadingList ? (
              <p style={{ fontSize: '13px', color: '#64748b', textAlign: 'center', marginTop: '48px' }}>
                저장된 프로젝트 목록을 불러오는 중...
              </p>
            ) : savedProjects.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '52px 16px', color: '#94a3b8', fontSize: '13px', lineHeight: 1.6 }}>
                아직 저장된 프로젝트가 없습니다.<br />
                캔버스 상단 <strong>[저장]</strong> 버튼을 누르면 이곳에 등록됩니다.
              </div>
            ) : (
              savedProjects.map((proj) => (
                <div
                  key={proj.project_id}
                  onClick={() => handleSelectSaved(proj)}
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1px solid #cbd5e1',
                    borderRadius: '10px',
                    padding: '14px',
                    cursor: 'pointer',
                    transition: 'border-color 0.15s ease',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', gap: '8px' }}>
                    <strong style={{ fontSize: '14px', color: '#0f172a', wordBreak: 'keep-all' }}>
                      {proj.idea}
                    </strong>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                      <span
                        style={{
                          fontSize: '11px',
                          padding: '2px 8px',
                          borderRadius: '6px',
                          backgroundColor: '#e0e7ff',
                          color: '#3730a3',
                          fontWeight: 700,
                        }}
                      >
                        {proj.durationWeeks}주
                      </span>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteSaved(e, proj.project_id)}
                        title="프로젝트 삭제"
                        style={{
                          border: 'none',
                          background: 'transparent',
                          color: '#94a3b8',
                          fontSize: '13px',
                          cursor: 'pointer',
                          padding: '2px 4px',
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: '#64748b' }}>
                    <span>
                      팀: {proj.team} · 작업 {proj.nodeCount}개
                    </span>
                    <span style={{ color: '#2563eb', fontWeight: 600 }}>
                      {loadingId === proj.project_id ? '불러오는 중...' : '열기 →'}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}