import React from 'react';

export default function WarningBadge({ hasError, errorType, errorMessage }) {
  if (!hasError) return null;

  const badgeLabel =
    errorType === 'AI_SCHEDULE_MISMATCH'
      ? 'AI 일정 경고'
      : errorType === 'CYCLE_ERROR'
      ? '순환 루프 오류'
      : '주차 역전 오류';

  return (
    <div
      title={errorMessage || '작업 순서 또는 일정에 오류가 있습니다.'}
      style={{
        position: 'absolute',
        top: '-13px',
        right: '8px',
        backgroundColor: '#EF4444',
        color: '#FFFFFF',
        fontSize: '11px',
        fontWeight: '700',
        padding: '2px 8px',
        borderRadius: '9999px',
        boxShadow: '0 2px 6px rgba(239, 68, 68, 0.45)',
        display: 'flex',
        alignItems: 'center',
        gap: '4px',
        zIndex: 30,
        whiteSpace: 'nowrap',
        cursor: 'help',
      }}
    >
      <span>⚠️ {badgeLabel}</span>
    </div>
  );
}