import React, { useEffect, useMemo, useState } from 'react';

export default function SidePanel({ node, isOpen, onClose, onUpdateChecklist }) {
  const [newItemText, setNewItemText] = useState('');
  const [copied, setCopied] = useState(false);
  const [branchCopied, setBranchCopied] = useState(false);

  const nodeId = node?.id;

  useEffect(() => {
    setNewItemText('');
    setCopied(false);
    setBranchCopied(false);
  }, [nodeId]);

  const {
    label = '태스크 상세 정보',
    startWeek = 1,
    endWeek = startWeek,
    stage = '공통',
    assignee = '미정',
    status = '대기',
    description = '상세 설명이 등록되지 않았습니다.',
    tools = [],
    checklist = [],
    checklistChecked = [],
    isMilestone = false,
    githubIssueNumber = null,
    githubIssueUrl = null,
    githubBranchName = null,
  } = node?.data || {};

  const normalizedChecklist = useMemo(
    () => (Array.isArray(checklist) ? checklist : []),
    [checklist]
  );

  const normalizedChecked = useMemo(() => {
    return normalizedChecklist.map((_, idx) => Boolean(checklistChecked?.[idx]));
  }, [normalizedChecklist, checklistChecked]);

  // "[1단계: ...] ... [2단계: ...] ..." 형태의 설명을 단계별 배열로 자동 파싱
  const executionSteps = useMemo(() => {
    if (!description) return [];
    const regex = /\[(\d+단계[^\]]*)\]\s*([^\[]+)/g;
    const matches = [];
    let match;
    while ((match = regex.exec(description)) !== null) {
      matches.push({
        stepTitle: match[1].trim(),
        stepBody: match[2].trim(),
      });
    }
    return matches;
  }, [description]);

  const completedCount = useMemo(
    () => normalizedChecked.filter(Boolean).length,
    [normalizedChecked]
  );

  const progressPercent =
    normalizedChecklist.length > 0
      ? Math.round((completedCount / normalizedChecklist.length) * 100)
      : 0;

  if (!isOpen || !node) return null;

  const commitChecklist = (nextChecklist, nextChecked) => {
    if (onUpdateChecklist) {
      onUpdateChecklist(node.id, nextChecklist, nextChecked);
    }
  };

  const toggleCheck = (idx) => {
    const nextChecked = normalizedChecklist.map((_, i) =>
      i === idx ? !normalizedChecked[i] : normalizedChecked[i]
    );
    commitChecklist(normalizedChecklist, nextChecked);
  };

  const handleAddChecklist = (e) => {
    e.preventDefault();
    const trimmed = newItemText.trim();
    if (!trimmed) return;
    const nextChecklist = [...normalizedChecklist, trimmed];
    const nextChecked = [...normalizedChecked, false];
    commitChecklist(nextChecklist, nextChecked);
    setNewItemText('');
  };

  const resolvedBranchName =
    githubBranchName ||
    `feat/issue-${githubIssueNumber || node.id.replace(/[^a-zA-Z0-9]/g, '')}-task`;
  const gitCheckoutCommand = `git checkout -b ${resolvedBranchName}`;

  const handleCopyBranch = async () => {
    try {
      await navigator.clipboard.writeText(gitCheckoutCommand);
      setBranchCopied(true);
      setTimeout(() => setBranchCopied(false), 2000);
    } catch {
      setBranchCopied(false);
    }
  };

  const markdownTemplate = `## [${startWeek}주차] ${label}
- **담당 파트**: ${String(stage).toUpperCase()} (담당자: ${assignee})
- **추천 기술 스택**: ${tools.length > 0 ? tools.join(', ') : '프로젝트 표준 스택'}

### 실행 가이드
${description}

### 완료 기준 (Definition of Done)
${normalizedChecklist
  .map((item, idx) => `- [${normalizedChecked[idx] ? 'x' : ' '}] ${item}`)
  .join('\n')}
`;

  const handleCopyTemplate = async () => {
    try {
      await navigator.clipboard.writeText(markdownTemplate);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <aside
      style={{
        position: 'fixed',
        top: 0,
        right: 0,
        width: '430px',
        height: '100vh',
        backgroundColor: '#ffffff',
        boxShadow: '-6px 0 28px rgba(15, 23, 42, 0.14)',
        zIndex: 100,
        display: 'flex',
        flexDirection: 'column',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        borderLeft: '1px solid #e2e8f0',
      }}
    >
      {/* 1. 상단 헤더 */}
      <div
        style={{
          padding: '16px 20px',
          borderBottom: '1px solid #e2e8f0',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          backgroundColor: '#f8fafc',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span
            style={{
              fontSize: '11px',
              fontWeight: 700,
              padding: '3px 8px',
              borderRadius: '6px',
              backgroundColor: isMilestone ? '#fef3c7' : '#e0e7ff',
              color: isMilestone ? '#92400e' : '#3730a3',
            }}
          >
            {startWeek === endWeek ? `${startWeek}주차` : `${startWeek}~${endWeek}주차`} · {String(stage).toUpperCase()}
          </span>
          <span
            style={{
              fontSize: '11px',
              fontWeight: 600,
              padding: '3px 8px',
              borderRadius: '6px',
              backgroundColor: status === '완료' ? '#dcfce7' : '#f1f5f9',
              color: status === '완료' ? '#15803d' : '#475569',
            }}
          >
            담당: {assignee} · {status}
          </span>
        </div>
        <button
          onClick={onClose}
          style={{
            background: 'none',
            border: 'none',
            fontSize: '18px',
            color: '#64748b',
            cursor: 'pointer',
            padding: '4px 8px',
            borderRadius: '4px',
          }}
          title="닫기"
        >
          ✕
        </button>
      </div>

      {/* 2. 본문 영역 */}
      <div style={{ padding: '22px 20px', overflowY: 'auto', flex: 1 }}>
        <h2 style={{ fontSize: '18px', fontWeight: 800, color: '#0f172a', margin: '0 0 14px 0', lineHeight: 1.4 }}>
          {label}
        </h2>

        {/* GitHub 이슈 & 추천 브랜치 바인딩 카드 */}
        <section
          style={{
            marginBottom: '20px',
            padding: '12px 14px',
            borderRadius: '10px',
            backgroundColor: '#0f172a',
            color: '#f8fafc',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '11px', fontWeight: 700, color: '#94a3b8' }}>
              {githubIssueNumber ? `GITHUB ISSUE #${githubIssueNumber}` : 'GIT WORKFLOW BRANCH'}
            </span>
            {githubIssueUrl && (
              <a
                href={githubIssueUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  color: '#38bdf8',
                  textDecoration: 'none',
                }}
              >
                GitHub 이슈 열기 ↗
              </a>
            )}
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
              backgroundColor: '#1e293b',
              padding: '7px 10px',
              borderRadius: '6px',
            }}
          >
            <code style={{ fontSize: '11px', color: '#e2e8f0', overflowX: 'auto', whiteSpace: 'nowrap' }}>
              {gitCheckoutCommand}
            </code>
            <button
              type="button"
              onClick={handleCopyBranch}
              style={{
                flexShrink: 0,
                fontSize: '11px',
                fontWeight: 700,
                padding: '4px 8px',
                borderRadius: '5px',
                border: 'none',
                backgroundColor: branchCopied ? '#16a34a' : '#334155',
                color: '#ffffff',
                cursor: 'pointer',
              }}
            >
              {branchCopied ? '복사됨' : '복사'}
            </button>
          </div>
        </section>

        {/* 섹션 A: 단계별 첫 실행 가이드 */}
        <section style={{ marginBottom: '22px' }}>
          <h3 style={{ fontSize: '13px', fontWeight: 700, color: '#334155', marginBottom: '10px' }}>
            🚀 지금 당장 시작할 실행 순서
          </h3>

          {executionSteps.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {executionSteps.map((step, idx) => (
                <div
                  key={idx}
                  style={{
                    backgroundColor: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderLeft: '3px solid #3b82f6',
                    borderRadius: '8px',
                    padding: '10px 12px',
                  }}
                >
                  <div style={{ fontSize: '12px', fontWeight: 700, color: '#1d4ed8', marginBottom: '4px' }}>
                    {step.stepTitle}
                  </div>
                  <div style={{ fontSize: '13px', color: '#334155', lineHeight: 1.55 }}>
                    {step.stepBody}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p
              style={{
                fontSize: '13px',
                lineHeight: 1.6,
                color: '#334155',
                backgroundColor: '#f1f5f9',
                padding: '12px 14px',
                borderRadius: '8px',
                margin: 0,
              }}
            >
              {description}
            </p>
          )}
        </section>

        {/* 섹션 B: 추천 도구 및 라이브러리 */}
        <section style={{ marginBottom: '22px' }}>
          <h3 style={{ fontSize: '13px', fontWeight: 700, color: '#334155', marginBottom: '8px' }}>
            🛠️ 추천 도구 및 핵심 패키지
          </h3>
          {tools && tools.length > 0 ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {tools.map((tool, idx) => (
                <span
                  key={idx}
                  style={{
                    fontSize: '12px',
                    fontWeight: 600,
                    color: '#0369a1',
                    backgroundColor: '#e0f2fe',
                    padding: '4px 10px',
                    borderRadius: '6px',
                    border: '1px solid #bae6fd',
                  }}
                >
                  {tool}
                </span>
              ))}
            </div>
          ) : (
            <p style={{ fontSize: '12px', color: '#94a3b8', margin: 0 }}>추천 도구 정보가 없습니다.</p>
          )}
        </section>

        {/* 섹션 C: 완료 체크리스트 (진행률 바 + 사용자 항목 추가 + GitHub 동기화) */}
        <section style={{ marginBottom: '22px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <h3 style={{ fontSize: '13px', fontWeight: 700, color: '#334155', margin: 0 }}>
              ✅ 완료 체크리스트 (DoD)
            </h3>
            <span style={{ fontSize: '12px', fontWeight: 700, color: progressPercent === 100 ? '#16a34a' : '#2563eb' }}>
              {completedCount}/{normalizedChecklist.length} ({progressPercent}%)
            </span>
          </div>

          <div
            style={{
              width: '100%',
              height: '6px',
              backgroundColor: '#e2e8f0',
              borderRadius: '999px',
              overflow: 'hidden',
              marginBottom: '12px',
            }}
          >
            <div
              style={{
                width: `${progressPercent}%`,
                height: '100%',
                backgroundColor: progressPercent === 100 ? '#16a34a' : '#2563eb',
                transition: 'width 0.2s ease',
              }}
            />
          </div>

          {normalizedChecklist.length > 0 ? (
            <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 10px 0' }}>
              {normalizedChecklist.map((item, idx) => {
                const isDone = Boolean(normalizedChecked[idx]);
                return (
                  <li
                    key={idx}
                    style={{
                      fontSize: '13px',
                      color: isDone ? '#94a3b8' : '#1e293b',
                      textDecoration: isDone ? 'line-through' : 'none',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '8px',
                      marginBottom: '8px',
                      lineHeight: 1.45,
                      padding: '6px 8px',
                      borderRadius: '6px',
                      backgroundColor: isDone ? '#f8fafc' : '#ffffff',
                      border: '1px solid #f1f5f9',
                    }}
                  >
                    <input
                      type="checkbox"
                      id={`side-chk-${nodeId}-${idx}`}
                      checked={isDone}
                      onChange={() => toggleCheck(idx)}
                      style={{ marginTop: '3px', cursor: 'pointer' }}
                    />
                    <label htmlFor={`side-chk-${nodeId}-${idx}`} style={{ cursor: 'pointer', flex: 1 }}>
                      {item}
                    </label>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p style={{ fontSize: '12px', color: '#94a3b8', margin: '0 0 10px 0' }}>등록된 체크리스트가 없습니다.</p>
          )}

          <form onSubmit={handleAddChecklist} style={{ display: 'flex', gap: '6px' }}>
            <input
              type="text"
              value={newItemText}
              onChange={(e) => setNewItemText(e.target.value)}
              placeholder="직접 할 일 추가 (예: API 명세서 노션 업로드)"
              style={{
                flex: 1,
                fontSize: '12px',
                padding: '7px 10px',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
              }}
            />
            <button
              type="submit"
              style={{
                fontSize: '12px',
                fontWeight: 600,
                padding: '7px 12px',
                borderRadius: '6px',
                border: 'none',
                backgroundColor: '#e2e8f0',
                color: '#1e293b',
                cursor: 'pointer',
              }}
            >
              + 추가
            </button>
          </form>
        </section>

        {/* 섹션 D: GitHub Issue / Notion용 마크다운 템플릿 원클릭 복사 */}
        <section>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <h3 style={{ fontSize: '13px', fontWeight: 700, color: '#334155', margin: 0 }}>
              📄 팀 공유용 이슈/문서 템플릿
            </h3>
            <button
              type="button"
              onClick={handleCopyTemplate}
              style={{
                fontSize: '11px',
                fontWeight: 700,
                padding: '4px 10px',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                backgroundColor: copied ? '#dcfce7' : '#ffffff',
                color: copied ? '#15803d' : '#334155',
                cursor: 'pointer',
              }}
            >
              {copied ? '✓ 복사 완료!' : '마크다운 복사'}
            </button>
          </div>
          <pre
            style={{
              fontSize: '11px',
              lineHeight: 1.5,
              color: '#475569',
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              padding: '10px 12px',
              margin: 0,
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
            }}
          >
            {markdownTemplate}
          </pre>
        </section>
      </div>

      {/* 3. 하단 닫기 버튼 */}
      <div style={{ padding: '14px 20px', borderTop: '1px solid #e2e8f0', backgroundColor: '#f8fafc' }}>
        <button
          onClick={onClose}
          style={{
            width: '100%',
            padding: '10px 0',
            backgroundColor: '#0f172a',
            color: '#ffffff',
            border: 'none',
            borderRadius: '6px',
            fontSize: '13px',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          확인 완료 (닫기)
        </button>
      </div>
    </aside>
  );
}