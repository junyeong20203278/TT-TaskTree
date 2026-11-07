import React, { useState } from 'react';

export default function BranchModal({ isOpen, onClose, branchData, onAccept }) {
  const [selectedId, setSelectedId] = useState(null);

  if (!isOpen) return null;

  // Canvas.jsx에서 넘겨준 branchData가 비어있거나 로딩 실패 시 표시할 기본 안전 템플릿
  const stageName = branchData?.stage_name || '관문 의사결정 (3지선다)';
  const options = branchData?.options || [
    {
      option_id: 'A',
      title: '표준 RDBMS 정규화 모델링',
      description: 'ACID 트랜잭션과 데이터 정합성을 철저히 보장하는 전통적 설계 방식입니다.',
      pros: '데이터 무결성 극대화 및 표준 체계 학습에 최적화',
      cons: '초기 ERD 설계 공수가 크고 마이그레이션이 까다로움'
    },
    {
      option_id: 'B',
      title: 'Prisma ORM 기반 고속 개발',
      description: '자동 마이그레이션과 TypeScript 타입 안정성을 바탕으로 빠른 구축을 추구합니다.',
      pros: '빠른 개발 속도 및 프론트-백엔드 간 타입 일치성 보장',
      cons: '복잡한 조인 및 쿼리 최적화 튜닝 한계'
    },
    {
      option_id: 'C',
      title: 'Supabase BaaS 클라우드 스키마',
      description: '별도 DB 서버 구축 없이 GUI 테이블 생성과 실시간 API를 바로 활용합니다.',
      pros: '서버 인프라 구축 공수 제로화 및 실시간 동기화 지원',
      cons: '특정 클라우드 플랫폼 종속성'
    }
  ];

  const handleConfirm = () => {
    const chosen = options.find((opt) => opt.option_id === selectedId);
    if (!chosen) {
      alert('3개 옵션 중 하나를 선택해 주세요!');
      return;
    }
    onAccept(chosen);
    setSelectedId(null);
  };

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9999,
        fontFamily: 'system-ui, -apple-system, sans-serif',
      }}
    >
      <div
        style={{
          width: '760px',
          maxWidth: '92%',
          backgroundColor: '#FFFFFF',
          borderRadius: '16px',
          padding: '24px 28px',
          boxShadow: '0 20px 40px rgba(0,0,0,0.2)',
          display: 'flex',
          flexDirection: 'column',
          gap: '18px',
        }}
      >
        {/* 상단 헤더 */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <span style={{ fontSize: '12px', fontWeight: 700, color: '#4F46E5', textTransform: 'uppercase' }}>
              관문 의사결정 (3지선다)
            </span>
            <h3 style={{ margin: '4px 0 0 0', fontSize: '18px', color: '#1E1B4B' }}>
              {stageName}
            </h3>
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              fontSize: '22px',
              cursor: 'pointer',
              color: '#6B7280',
            }}
          >
            ✕
          </button>
        </div>

        {/* 3가지 선택지 카드 영역 */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '14px' }}>
          {options.map((opt) => {
            const isSelected = selectedId === opt.option_id;
            return (
              <div
                key={opt.option_id}
                onClick={() => setSelectedId(opt.option_id)}
                style={{
                  border: isSelected ? '2px solid #4F46E5' : '1px solid #E5E7EB',
                  backgroundColor: isSelected ? '#EEF2FF' : '#F9FAFB',
                  borderRadius: '12px',
                  padding: '16px',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease-in-out',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  boxShadow: isSelected ? '0 4px 12px rgba(79, 70, 229, 0.15)' : 'none',
                }}
              >
                <div>
                  <div
                    style={{
                      fontSize: '11px',
                      fontWeight: 800,
                      color: isSelected ? '#4F46E5' : '#6B7280',
                      marginBottom: '6px',
                    }}
                  >
                    옵션 {opt.option_id}
                  </div>
                  <h4 style={{ margin: '0 0 8px 0', fontSize: '14px', color: '#111827', lineHeight: 1.3 }}>
                    {opt.title}
                  </h4>
                  <p style={{ margin: '0 0 12px 0', fontSize: '12px', color: '#4B5563', lineHeight: 1.4 }}>
                    {opt.description}
                  </p>
                </div>

                <div style={{ fontSize: '11px', marginTop: '10px', paddingTop: '8px', borderTop: '1px solid #E5E7EB' }}>
                  <div style={{ color: '#059669', marginBottom: '4px' }}>
                    <strong>장점:</strong> {opt.pros}
                  </div>
                  <div style={{ color: '#DC2626' }}>
                    <strong>단점:</strong> {opt.cons}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* 하단 액션 버튼 */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
          <button
            onClick={onClose}
            style={{
              padding: '10px 18px',
              borderRadius: '8px',
              border: '1px solid #D1D5DB',
              background: '#FFFFFF',
              color: '#374151',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            취소
          </button>
          <button
            onClick={handleConfirm}
            style={{
              padding: '10px 22px',
              borderRadius: '8px',
              border: 'none',
              background: '#4F46E5',
              color: '#FFFFFF',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            이 옵션으로 결정
          </button>
        </div>
      </div>
    </div>
  );
}