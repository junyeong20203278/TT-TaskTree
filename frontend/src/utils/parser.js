/**
 * 백엔드 WBS 응답(JSON) -> 주차별 컬럼 정렬 React Flow Graph (Nodes & Edges) 변환
 */
export function transformWbsToGraph(wbsData) {
  const sourceNodes = Array.isArray(wbsData?.nodes)
    ? wbsData.nodes
    : Array.isArray(wbsData?.data?.nodes)
    ? wbsData.data.nodes
    : null;

  if (!sourceNodes) {
    return { nodes: [], edges: [] };
  }

  const START_X = 160;
  const LEVEL_GAP_X = 320; // 주차(Week) 간 가로 간격
  const NODE_GAP_Y = 230;  // 같은 주차 내 카드가 절대 겹치지 않는 세로 간격
  const BASE_Y = 160;

  // 역할군(Swimlane) 고정 우선순위: 선이 위아래로 X자 교차하는 현상 방지
  const CATEGORY_ORDER = {
    common: 0,
    frontend: 1,
    backend: 2,
    devops: 3,
  };

  // 주차별로 그룹화한 뒤 역할 순서대로 정렬
  const groupedByWeek = new Map();
  sourceNodes.forEach((task) => {
    const week = Number(task.week || 1);
    if (!groupedByWeek.has(week)) groupedByWeek.set(week, []);
    groupedByWeek.get(week).push(task);
  });

  const nodes = [];
  const sortedWeeks = Array.from(groupedByWeek.keys()).sort((a, b) => a - b);

  sortedWeeks.forEach((week) => {
    const tasksInWeek = groupedByWeek.get(week).sort((a, b) => {
      const orderA = CATEGORY_ORDER[a.category] ?? 9;
      const orderB = CATEGORY_ORDER[b.category] ?? 9;
      return orderA - orderB;
    });

    tasksInWeek.forEach((task, yIndex) => {
      nodes.push({
        id: task.id,
        type: task.is_milestone ? 'gate' : 'task',
        position: {
          x: START_X + (week - 1) * LEVEL_GAP_X,
          y: BASE_Y + yIndex * NODE_GAP_Y,
        },
        data: {
          id: task.id,
          label: task.title,
          stage: task.category || '개발',
          assignee: '미정',
          startWeek: week,
          endWeek: week,
          status: '대기',
          category: task.category || 'common',
          isMilestone: Boolean(task.is_milestone),
          description: task.description || '',
          tools: task.tools || [],
          checklist: task.checklist || [],
          branch_options: task.branch_options || [],
        },
      });
    });
  });

  // 2. React Flow 엣지 생성 (연하고 깔끔한 베지어 곡선)
  const edges = [];
  sourceNodes.forEach((task) => {
    if (task.dependencies && Array.isArray(task.dependencies)) {
      task.dependencies.forEach((depId) => {
        edges.push({
          id: `edge-${depId}-${task.id}`,
          source: depId,
          target: task.id,
          type: 'default',
          animated: false,
          style: { stroke: '#cbd5e1', strokeWidth: 1.5 },
        });
      });
    }
  });

  return { nodes, edges };
}