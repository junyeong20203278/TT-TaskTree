import React from 'react';

const WEEK_WIDTH = 260;
const BASE_OFFSET_X = 120;

export default function TimelineOverlay({ viewport = { x: 0, y: 0, zoom: 1 }, totalWeeks = 8 }) {
  const { x = 0, zoom = 1 } = viewport;
  const weeks = Array.from({ length: totalWeeks }, (_, i) => i + 1);

  return (
    <div
      style={{
        position: 'fixed',
        top: 64,
        left: 0,
        right: 0,
        height: 32,
        pointerEvents: 'none',
        overflow: 'hidden',
        zIndex: 15,
        borderBottom: '1px solid rgba(203, 213, 225, 0.7)',
        backgroundColor: 'rgba(248, 250, 252, 0.85)',
        backdropFilter: 'blur(4px)',
      }}
    >
      {weeks.map((week) => {
        const screenX = x + (BASE_OFFSET_X + (week - 1) * WEEK_WIDTH) * zoom;
        const screenWidth = WEEK_WIDTH * zoom;

        return (
          <div
            key={week}
            style={{
              position: 'absolute',
              left: screenX,
              width: screenWidth,
              height: '100%',
              borderLeft: '1px dashed #94a3b8',
              paddingLeft: 8,
              display: 'flex',
              alignItems: 'center',
              fontSize: 12,
              fontWeight: 700,
              color: '#475569',
              boxSizing: 'border-box',
            }}
          >
            {week}주차
          </div>
        );
      })}
    </div>
  );
}