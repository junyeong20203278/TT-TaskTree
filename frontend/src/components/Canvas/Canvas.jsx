import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { 
  ReactFlow, 
  ReactFlowProvider, 
  Background, 
  BackgroundVariant, 
  MiniMap, 
  addEdge, 
  reconnectEdge,
  useReactFlow, 
  useViewport, 
  useNodesState, 
  useEdgesState 
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import './Canvas.css';

import ProjectInitModal from './ProjectInitModal';
import TaskNode from './TaskNode';
import GateNode from './GateNode';
import SidePanel from './SidePanel';
import BranchModal from '../BranchModal';
import GitHubExportModal from './GitHubExportModal';

import { makeInitialWbs, readWbs, validateWbs, WBS_STORAGE_KEY, DEFAULT_VIEWPORT } from './wbsData';
import {
  generateWbs,
  fetchBranchOptions,
  validateWbsGraphApi,
  injectErrorFlagsToNodes,
  checkNodeScheduleWithAi,
  applyAiNodeCheckResult,
  fetchNodeGuideWithAi,
} from '../../api/wbsApi';
import { transformWbsToGraph } from '../../utils/parser';

const PROJECT_META_KEY = 'tt_wbs_project_meta_v2';
const nodeTypes = { task: TaskNode, gate: GateNode };
const nodeOrigin = [0.5, 0.5];
const snapGrid = [20, 20];
const WEEK_COLUMN_WIDTH = 300;
const WEEK_COLUMN_START_X = -150;
const DEFAULT_NODE_LABELS = new Set(['새 작업', '새 검토 지점']);

function getWeekColumnCenterX(week) {
  const safeWeek = Math.max(1, Number(week) || 1);
  return WEEK_COLUMN_START_X + (safeWeek - 1) * WEEK_COLUMN_WIDTH + WEEK_COLUMN_WIDTH / 2;
}

function hasMeaningfulNodeData(node) {
  if (!node?.data) return false;
  if (node.data.isDraft) return false;
  const label = String(node.data.label || '').trim();
  if (!label || DEFAULT_NODE_LABELS.has(label)) return false;
  return true;
}

function nodeSize(node) {
  const fallback = node.type === 'gate' ? { width: 210, height: 210 } : { width: 220, height: 170 };
  return {
    width: node.measured?.width || node.width || fallback.width,
    height: node.measured?.height || node.height || fallback.height,
  };
}

function placeNewNode(node, existing) {
  const size = nodeSize(node);
  const gap = 60;
  const x = node.position.x;
  let y = node.position.y;
  const obstacles = existing.map(other => {
    const otherSize = nodeSize(other);
    return { x: other.position.x, y: other.position.y, ...otherSize };
  }).filter(other => Math.abs(x - other.x) < (size.width + other.width) / 2 + gap)
    .sort((a, b) => a.y - a.height / 2 - (b.y - b.height / 2));
  for (const other of obstacles) {
    const distance = (size.height + other.height) / 2 + gap;
    if (Math.abs(y - other.y) < distance) y = other.y + distance;
  }
  return { ...node, position: { x, y } };
}

function tidyPositions(nodes, ids) {
  const chosen = nodes.filter(n => ids.has(n.id));
  if (chosen.length < 2) return nodes;
  function alignAxis(axis, dimension) {
    const ordered = [...chosen].sort((a, b) => a.position[axis] - b.position[axis] || a.id.localeCompare(b.id));
    const groups = [];
    for (const node of ordered) {
      let group = groups[groups.length - 1];
      if (!group || node.position[axis] - group.first > 45) {
        group = { first: node.position[axis], items: [] };
        groups.push(group);
      }
      group.items.push(node);
    }
    const positions = new Map();
    let previous = null;
    for (const group of groups) {
      const values = group.items.map(n => n.position[axis]).sort((a,b) => a-b);
      const mid = Math.floor(values.length / 2);
      const originalCenter = values.length % 2 ? values[mid] : (values[mid-1] + values[mid]) / 2;
      const extent = Math.max(...group.items.map(n => nodeSize(n)[dimension]));
      const center = previous ? Math.max(originalCenter, previous.center + (previous.extent + extent) / 2 + 50) : originalCenter;
      group.items.forEach(n => positions.set(n.id, center));
      previous = { center, extent };
    }
    return positions;
  }
  const xs = alignAxis('x', 'width');
  const ys = alignAxis('y', 'height');
  return nodes.map(n => ids.has(n.id) ? { ...n, position: { x: xs.get(n.id), y: ys.get(n.id) } } : n);
}

function arrangeByWeekColumns(nodes) {
  if (!Array.isArray(nodes) || nodes.length === 0) return nodes;
  const byWeek = new Map();
  for (const n of nodes) {
    const w = Math.max(1, Number(n.data?.startWeek ?? n.data?.start_week ?? 1));
    if (!byWeek.has(w)) byWeek.set(w, []);
    byWeek.get(w).push(n);
  }

  const nextMap = new Map();
  for (const [week, group] of byWeek.entries()) {
    const colCenterX = getWeekColumnCenterX(week);
    const sorted = [...group].sort((a, b) => (a.position?.y ?? 0) - (b.position?.y ?? 0) || a.id.localeCompare(b.id));
    let currentY = 60;
    sorted.forEach((n, idx) => {
      const h = nodeSize(n).height;
      const y = idx === 0 ? currentY : currentY + h / 2 + 48;
      nextMap.set(n.id, {
        ...n,
        position: {
          x: colCenterX,
          y,
        },
      });
      currentY = y + h / 2;
    });
  }

  return nodes.map((n) => nextMap.get(n.id) || n);
}

function WeekSwimlanes({ totalWeeks }) {
  const { x, y, zoom } = useViewport();
  const weeks = Array.from({ length: Math.max(1, totalWeeks) }, (_, idx) => idx + 1);

  return (
    <div
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
        zIndex: 0,
      }}
    >
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          transform: `translate(${x}px, ${y}px) scale(${zoom})`,
          transformOrigin: '0 0',
        }}
      >
        {weeks.map((week, idx) => {
          const left = WEEK_COLUMN_START_X + idx * WEEK_COLUMN_WIDTH;
          const isEven = idx % 2 === 1;
          return (
            <div
              key={week}
              style={{
                position: 'absolute',
                left,
                top: -2000,
                width: WEEK_COLUMN_WIDTH,
                height: 5000,
                backgroundColor: isEven ? 'rgba(226, 232, 240, 0.35)' : 'rgba(248, 250, 252, 0.25)',
                borderRight: '1px dashed #cbd5e1',
                boxSizing: 'border-box',
              }}
            >
              <div
                style={{
                  position: 'sticky',
                  top: 2080,
                  display: 'inline-block',
                  marginLeft: 12,
                  padding: '3px 10px',
                  borderRadius: 999,
                  backgroundColor: '#e2e8f0',
                  color: '#334155',
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                {week}주차
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function CanvasToolbar() {
  const { zoomIn, zoomOut, fitView, getViewport, setViewport } = useReactFlow();
  const { zoom } = useViewport();
  return (
    <div className="canvas-toolbar" role="group" aria-label="뷰포트 도구">
      <button type="button" aria-label="축소" onClick={() => zoomOut({ duration: 200 })}>−</button>
      <span className="canvas-toolbar__zoom">{Math.round(zoom * 100)}%</span>
      <button type="button" aria-label="확대" onClick={() => zoomIn({ duration: 200 })}>+</button>
      <span className="canvas-toolbar__divider" />
      <button type="button" className="canvas-toolbar__text-button" onClick={() => fitView({ padding: 0.2, maxZoom: 1, duration: 300 })}>전체 보기</button>
      <button type="button" className="canvas-toolbar__text-button" onClick={() => setViewport({ ...getViewport(), zoom: 1 }, { duration: 200 })}>100%</button>
    </div>
  );
}

function NodeEditor({ node, maxWeek, onApply, onClose }) {
  const [draft, setDraft] = useState({
    ...node.data,
    startWeek: node.data?.startWeek ?? node.data?.start_week ?? 1,
    endWeek: node.data?.endWeek ?? node.data?.end_week ?? node.data?.startWeek ?? 1,
  });
  const [error, setError] = useState('');
  const update = (key, value) => setDraft((d) => ({ ...d, [key]: value }));
  const submit = (event) => {
    event.preventDefault();
    const startWeek = Number(draft.startWeek);
    const endWeek = Number(draft.endWeek);
    const data = { 
      ...draft, 
      label: draft.label.trim(), 
      stage: draft.stage.trim(), 
      assignee: draft.assignee.trim(), 
      startWeek, 
      endWeek,
      start_week: startWeek,
      end_week: endWeek,
      isDraft: false,
    };
    if (!data.label || !data.stage || !data.assignee || !Number.isInteger(data.startWeek) || !Number.isInteger(data.endWeek) || data.startWeek < 1 || data.endWeek < data.startWeek || data.endWeek > maxWeek) {
      setError(`필수 정보를 입력하고 기간을 1~${maxWeek}주 범위로 지정해 주세요.`); 
      return;
    }
    onApply(node.id, data);
  };
  return (
    <aside className="node-editor" aria-label="WBS 정보 편집">
      <div className="node-editor-header">
        <strong>{node.type === 'gate' ? 'Gate' : '작업'} 정보 수정</strong>
        <button type="button" aria-label="편집 닫기" onClick={onClose}>×</button>
      </div>
      <small className="node-editor-id">ID: {node.id}</small>
      <form onSubmit={submit}>
        <label>작업명<input autoFocus value={draft.label} maxLength={80} required onChange={(e) => update('label', e.target.value)} /></label>
        <label>단계<input value={draft.stage} maxLength={40} required onChange={(e) => update('stage', e.target.value)} /></label>
        <label>담당자<input value={draft.assignee} maxLength={60} required onChange={(e) => update('assignee', e.target.value)} /></label>
        <div className="node-editor-weeks">
          <label>시작 주차<input type="number" min="1" max={maxWeek} value={draft.startWeek} required onChange={(e) => update('startWeek', e.target.value)} /></label>
          <label>종료 주차<input type="number" min="1" max={maxWeek} value={draft.endWeek} required onChange={(e) => update('endWeek', e.target.value)} /></label>
        </div>
        <label>상태
          <select value={draft.status} onChange={(e) => update('status', e.target.value)}>
            <option>대기</option>
            <option>진행</option>
            <option>완료</option>
          </select>
        </label>
        {error && <p className="node-editor-error" role="alert">{error}</p>}
        <button className="canvas-add-button" type="submit">정보 적용</button>
      </form>
    </aside>
  );
}

function CanvasContent({ project, onGoHome }) {
  const [initialGraph] = useState(() => {
    if (project._initialGraph?.nodes?.length > 0) {
      return project._initialGraph;
    }
    try {
      const raw = localStorage.getItem(WBS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.nodes) && parsed.nodes.length > 0) {
          return parsed;
        }
      }
    } catch {
      // 파싱 실패 시 기본 템플릿 폴백
    }
    return null;
  });

  const [sample] = useState(() => makeInitialWbs(project.durationWeeks));
  const [nodes, setNodes, onNodesChange] = useNodesState(initialGraph ? initialGraph.nodes : sample.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialGraph ? initialGraph.edges || [] : sample.edges);
  const [viewport, setViewport] = useState(initialGraph?.viewport || DEFAULT_VIEWPORT);

  const [status, setStatus] = useState(
    initialGraph
      ? `[${project.idea}] 캔버스를 불러왔습니다.`
      : `[${project.idea}] 주제로 AI WBS 뼈대를 생성하는 중입니다...`
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('전체');
  const [weekFilter, setWeekFilter] = useState('전체');

  const [editingId, setEditingId] = useState(null);
  const [selectedSideNodeId, setSelectedSideNodeId] = useState(null);
  const [isSidePanelOpen, setIsSidePanelOpen] = useState(false);

  const [isBranchModalOpen, setIsBranchModalOpen] = useState(false);
  const [selectedGateNode, setSelectedGateNode] = useState(null);
  const [branchData, setBranchData] = useState(null);
  const [decisionHistory, setDecisionHistory] = useState([]);

  const [isExportModalOpen, setIsExportModalOpen] = useState(false);

  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  const [ghToken, setGhToken] = useState(() => localStorage.getItem('tt_gh_token') || '');
  const [ghRepoFull, setGhRepoFull] = useState(() => localStorage.getItem('tt_gh_repo') || '');
  const [isSyncing, setIsSyncing] = useState(false);

  const [connectSuggestion, setConnectSuggestion] = useState(null);

  const canvasRef = useRef(null);
  const deletingRef = useRef(false);
  const layoutUndoRef = useRef(null);
  const isRestoredRef = useRef(Boolean(initialGraph));
  const clickTimerRef = useRef(null);
  const { screenToFlowPosition, getNodes, getEdges, getViewport, deleteElements, fitView } = useReactFlow();
  const fitTimerRef = useRef(null);
  useEffect(() => {
    return () => {
      clearTimeout(fitTimerRef.current);
      clearTimeout(clickTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!status) return;
    if (connectSuggestion || status.startsWith('⚠️') || status.includes('노드 검증중')) return;

    const timer = setTimeout(() => {
      setStatus('');
    }, 3500);
    return () => clearTimeout(timer);
  }, [status, connectSuggestion]);

  const selectedSideNode = nodes.find((n) => n.id === selectedSideNodeId) || null;
  const maxWeek = Math.max(project.durationWeeks, ...nodes.map((n) => n.data?.endWeek || 1));

  const hasActiveFilter = Boolean(
    searchQuery.trim() || statusFilter !== '전체' || weekFilter !== '전체'
  );

  const matchedNodeIds = useMemo(() => {
    if (!hasActiveFilter) return null;
    const q = searchQuery.trim().toLowerCase();
    const targetWeek = weekFilter === '전체' ? null : Number(weekFilter);

    const ids = new Set();
    for (const n of nodes) {
      const label = String(n.data?.label || '').toLowerCase();
      const stage = String(n.data?.stage || '').toLowerCase();
      const assignee = String(n.data?.assignee || '').toLowerCase();
      const nodeStatus = n.data?.status || '대기';
      const startW = Number(n.data?.startWeek ?? 1);
      const endW = Number(n.data?.endWeek ?? startW);

      const matchQuery = !q || label.includes(q) || stage.includes(q) || assignee.includes(q);
      const matchStatus = statusFilter === '전체' || nodeStatus === statusFilter;
      const matchWeek = targetWeek === null || (targetWeek >= startW && targetWeek <= endW);

      if (matchQuery && matchStatus && matchWeek) {
        ids.add(n.id);
      }
    }
    return ids;
  }, [nodes, searchQuery, statusFilter, weekFilter, hasActiveFilter]);

  const displayNodes = useMemo(() => {
    if (!matchedNodeIds) return nodes;
    return nodes.map((n) => {
      const isMatch = matchedNodeIds.has(n.id);
      return {
        ...n,
        style: {
          ...n.style,
          opacity: isMatch ? 1 : 0.2,
          pointerEvents: isMatch ? 'auto' : 'none',
          transition: 'opacity 0.18s ease',
        },
      };
    });
  }, [nodes, matchedNodeIds]);

  const displayEdges = useMemo(() => {
    if (!matchedNodeIds) return edges;
    return edges.map((e) => {
      const bothMatch = matchedNodeIds.has(e.source) && matchedNodeIds.has(e.target);
      return {
        ...e,
        style: {
          ...e.style,
          opacity: bothMatch ? 1 : 0.12,
          transition: 'opacity 0.18s ease',
        },
      };
    });
  }, [edges, matchedNodeIds]);

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('전체');
    setWeekFilter('전체');
  };

  const fitAfterLayout = useCallback(() => {
    clearTimeout(fitTimerRef.current);
    fitTimerRef.current = setTimeout(() => fitView({ padding: 0.22, maxZoom: 1, duration: 300 }), 100);
  }, [fitView]);

  const findBestPredecessor = useCallback((targetNode, allNodes, allEdges, preferredStartWeek = null) => {
    const candidates = allNodes.filter((n) => n.id !== targetNode.id);
    if (candidates.length === 0) return null;

    const targetStart = Number(
      preferredStartWeek ?? targetNode.data?.startWeek ?? targetNode.data?.start_week ?? 1
    );
    const label = String(targetNode.data?.label || '').toLowerCase();

    const isLateTask = ['보고', '배포', '출시', '테스트', '검증', '정리', '발표'].some((k) =>
      label.includes(k)
    );

    const unconnected = candidates.filter(
      (n) => !allEdges.some((e) => e.source === n.id && e.target === targetNode.id)
    );
    const pool = unconnected.length > 0 ? unconnected : candidates;

    const sorted = [...pool].sort((a, b) => {
      const aEnd = Number(a.data?.endWeek ?? a.data?.end_week ?? 1);
      const bEnd = Number(b.data?.endWeek ?? b.data?.end_week ?? 1);
      if (isLateTask) {
        return bEnd - aEnd;
      }
      const aDiff = Math.abs(aEnd - targetStart);
      const bDiff = Math.abs(bEnd - targetStart);
      return aDiff - bDiff || aEnd - bEnd;
    });

    return sorted[0] || null;
  }, []);

  const runWbsValidation = useCallback(async (currentNodes, currentEdges, { updateStatusMessage = true } = {}) => {
    try {
      const normalizedNodes = currentNodes.map((n) => ({
        ...n,
        data: {
          ...n.data,
          start_week: n.data?.startWeek ?? n.data?.start_week ?? 1,
          end_week: n.data?.endWeek ?? n.data?.end_week ?? 1,
        },
      }));

      const result = await validateWbsGraphApi(normalizedNodes, currentEdges);
      const flaggedNodes = injectErrorFlagsToNodes(currentNodes, result);
      setNodes(flaggedNodes);

      if (updateStatusMessage) {
        if (!result.is_valid) {
          const firstErr = result.error_details?.[0] || {};
          const firstMsg = firstErr.message || '작업 순서 또는 순환 오류가 감지되었습니다.';
          setStatus(`⚠️ 오류 감지: ${firstMsg}`);
        } else {
          setStatus('✅ WBS 작업 순서 및 의존성 검증 완료 (이상 없음)');
        }
      }

      return { result, flaggedNodes };
    } catch (err) {
      console.error('검증 엔진 호출 실패:', err);
      return null;
    }
  }, [setNodes]);

  const handleQuickConnect = useCallback(async () => {
    if (!connectSuggestion) return;
    const {
      targetNodeId,
      targetLabel,
      sourceNodeId,
      sourceLabel,
      recommendedStartWeek,
      recommendedEndWeek,
    } = connectSuggestion;

    const nextNodes = nodes.map((n) => {
      if (n.id !== targetNodeId) return n;
      const nextStart = recommendedStartWeek ?? Number(n.data?.startWeek ?? 1);
      const nextEnd = Math.max(nextStart, recommendedEndWeek ?? Number(n.data?.endWeek ?? nextStart));
      const colCenterX = getWeekColumnCenterX(nextStart);

      return {
        ...n,
        position: recommendedStartWeek
          ? { ...n.position, x: colCenterX }
          : n.position,
        data: {
          ...n.data,
          startWeek: nextStart,
          endWeek: nextEnd,
          start_week: nextStart,
          end_week: nextEnd,
          hasError: false,
          errorType: null,
          errorMessage: null,
        },
        style: {
          ...n.style,
          border: '1px solid #CBD5E1',
          backgroundColor: '#FFFFFF',
        },
      };
    });

    let nextEdges = edges;
    if (sourceNodeId) {
      const alreadyExists = edges.some(
        (e) => e.source === sourceNodeId && e.target === targetNodeId
      );
      if (!alreadyExists) {
        nextEdges = addEdge(
          {
            id: `e-quick-${sourceNodeId}-${targetNodeId}-${Date.now()}`,
            source: sourceNodeId,
            target: targetNodeId,
            type: 'smoothstep',
          },
          edges
        );
      }
    }

    setNodes(nextNodes);
    setEdges(nextEdges);
    setConnectSuggestion(null);
    setStatus('노드 검증중...');
    await runWbsValidation(nextNodes, nextEdges, { updateStatusMessage: false });

    const parts = [];
    if (sourceNodeId && sourceLabel) parts.push(`[${sourceLabel}]와 연결`);
    if (recommendedStartWeek) {
      const weekLabel =
        recommendedStartWeek === recommendedEndWeek
          ? `${recommendedStartWeek}주차`
          : `${recommendedStartWeek}~${recommendedEndWeek}주차`;
      parts.push(`${weekLabel}로 일정 반영`);
    }
    setStatus(`✅ [${targetLabel}] ${parts.join(' 및 ')} 완료했습니다.`);
  }, [connectSuggestion, edges, nodes, setNodes, setEdges, runWbsValidation]);

  useEffect(() => {
    let isMounted = true;

    async function initOrRestoreGraph() {
      if (initialGraph) {
        isRestoredRef.current = true;
        setStatus(`[${project.idea}] 캔버스를 불러왔습니다 (${initialGraph.nodes.length}개 노드).`);
        await runWbsValidation(initialGraph.nodes, initialGraph.edges || []);
        return;
      }

      try {
        const res = await generateWbs({
          idea: project.idea,
          durationWeeks: project.durationWeeks,
          teamSize: project.teamSize || 4,
        });

        if (!isMounted) return;

        const graph = transformWbsToGraph(res);
        if (graph?.nodes?.length > 0) {
          setNodes(graph.nodes);
          setEdges(graph.edges || []);
          isRestoredRef.current = true;
          setStatus(`AI로 [${project.idea}] 1~${project.durationWeeks}주차 거시적 WBS 뼈대를 생성했습니다.`);
          fitAfterLayout();
          await runWbsValidation(graph.nodes, graph.edges || []);
          return;
        }
      } catch (err) {
        console.warn('AI WBS 자동 생성 실패, 기본 템플릿 사용:', err);
      }

      if (isMounted) {
        isRestoredRef.current = true;
        setStatus('기본 WBS 템플릿이 로드되었습니다. 기존 저장본을 보려면 [불러오기]를 눌러주세요.');
      }
    }

    initOrRestoreGraph();
    return () => { isMounted = false; };
  }, [initialGraph, project, setNodes, setEdges, fitAfterLayout, runWbsValidation]);

  useEffect(() => {
    if (!isRestoredRef.current || !nodes || nodes.length === 0) return;
    try {
      const payload = { version: 2, projectMeta: project, nodes, edges, viewport };
      localStorage.setItem(WBS_STORAGE_KEY, JSON.stringify(payload));
    } catch (err) {
      console.warn('자동 캐시 백업 실패:', err);
    }
  }, [nodes, edges, viewport, project]);

  const arrange = () => {
    const ids = new Set(nodes.filter(node => node.selected).map(node => node.id));
    if (ids.size < 2) {
      setStatus('선택 배치는 노드를 2개 이상 선택해야 합니다. Shift를 누르고 노드들을 클릭해 주세요.');
      return;
    }
    try {
      const result = tidyPositions(nodes, ids);
      layoutUndoRef.current = new Map(nodes.map(n => [n.id, { ...n.position }]));
      const moved = result.filter((node, index) => node.position.x !== nodes[index].position.x || node.position.y !== nodes[index].position.y).length;
      setNodes(result);
      setStatus(moved ? `선택한 ${ids.size}개 중 ${moved}개 노드의 위치를 정렬했습니다. 나머지 노드는 유지합니다.` : '선택한 노드들이 이미 같은 정렬 위치에 있습니다.');
    } catch { setStatus('선택 배치에 실패했습니다. 오류 확인이 필요합니다.'); }
  };

  const arrangeAll = () => {
    const current = getNodes();
    if (current.length < 2) { setStatus('정돈할 노드가 2개 이상 필요합니다.'); return; }
    layoutUndoRef.current = new Map(current.map(n => [n.id, { ...n.position }]));
    const result = arrangeByWeekColumns(current);
    setNodes(result);
    fitAfterLayout();
    setStatus('각 노드의 시작 주차(startWeek)를 기준으로 주차별 세로 열에 정돈했습니다.');
  };

  const undoLayout = () => {
    const previous = layoutUndoRef.current;
    if (!previous) { setStatus('되돌릴 배치가 없습니다.'); return; }
    setNodes(list => list.map(n => previous.has(n.id) ? { ...n, position: previous.get(n.id) } : n));
    layoutUndoRef.current = null;
    fitAfterLayout();
    setStatus('정돈 직전 위치로 되돌렸습니다.');
  };

  const editingNode = nodes.find((n) => n.id === editingId);

  const openNodeBySingleClick = useCallback(async (node) => {
    if (node.type === 'gate' || node.data?.isMilestone) {
      setSelectedGateNode(node);
      setStatus(`[${node.data?.label}] 관문 노드의 3지선다 대안을 AI로 탐색 중입니다...`);
      try {
        const data = await fetchBranchOptions({
          idea: project?.idea || '프로젝트',
          parentStepId: node.id,
          parentTitle: node.data?.label || '핵심 관문',
          currentWeek: node.data?.startWeek || 1,
          teamSize: project?.teamSize || 4,
          selectedHistory: decisionHistory,
        });
        setBranchData(data);
        setIsBranchModalOpen(true);
        setStatus('3지선다 대안을 확인하고 원하는 구현 방식을 선택해 주세요.');
      } catch (err) {
        console.error('3지선다 조회 실패:', err);
        setBranchData({
          stage_name: node.data?.label,
          options: [
            { option_id: 'A', title: '표준 RDBMS 정규화 모델링', description: '트랜잭션과 데이터 정합성을 철저히 보장하는 전통적 설계', pros: '데이터 무결성 극대화', cons: '초기 설계 공수 증가' },
            { option_id: 'B', title: 'Prisma ORM 기반 고속 개발', description: '자동 마이그레이션과 TypeScript 타입 안정성을 갖춘 빠른 구축', pros: '높은 생산성과 개발 속도', cons: '복잡한 쿼리 튜닝 한계' },
            { option_id: 'C', title: 'Supabase BaaS 클라우드 스키마', description: '별도 DB 서버 구축 없이 GUI와 실시간 API를 즉시 활용', pros: '인프라 관리 제로화', cons: '클라우드 플랫폼 종속성' }
          ]
        });
        setIsBranchModalOpen(true);
      }
      return;
    }

    setSelectedSideNodeId(node.id);
    setIsSidePanelOpen(true);
  }, [project, decisionHistory]);

  const handleNodeClick = useCallback((event, node) => {
    clearTimeout(clickTimerRef.current);
    clickTimerRef.current = setTimeout(() => {
      openNodeBySingleClick(node);
    }, 180);
  }, [openNodeBySingleClick]);

  const handleNodeDoubleClick = useCallback((_, node) => {
    clearTimeout(clickTimerRef.current);
    setIsSidePanelOpen(false);
    setEditingId(node.id);
  }, []);

  const handleSelectOption = useCallback(async (chosenOption) => {
    if (!selectedGateNode) return;

    const parentPos = selectedGateNode.position || { x: 100, y: 100 };
    const newNodeId = `branch-${Date.now()}`;
    const nextWeek = (selectedGateNode.data?.startWeek || 1) + 1;

    const newNode = {
      id: newNodeId,
      type: 'task',
      position: {
        x: getWeekColumnCenterX(nextWeek),
        y: parentPos.y + 40,
      },
      data: {
        id: newNodeId,
        label: chosenOption.title,
        description: chosenOption.description,
        tools: chosenOption.tools || chosenOption.recommended_tools || [chosenOption.title.split(' ')[0]],
        checklist: [`${chosenOption.title} 환경 설정 및 스키마 검증`],
        checklistChecked: [false],
        startWeek: nextWeek,
        endWeek: nextWeek,
        stage: selectedGateNode.data?.stage || '개발',
        assignee: '담당자 미정',
        status: '대기',
        isMilestone: false,
        isDraft: false,
      },
    };

    const newEdge = {
      id: `e-${selectedGateNode.id}-${newNodeId}`,
      source: selectedGateNode.id,
      target: newNodeId,
      type: 'smoothstep',
      animated: true,
      style: { stroke: '#4f46e5', strokeWidth: 2 },
    };

    const updatedNodes = [...nodes, newNode];
    const updatedEdges = [...edges, newEdge];

    setNodes(updatedNodes);
    setEdges(updatedEdges);
    setDecisionHistory((prev) => [...prev, chosenOption.title]);

    setIsBranchModalOpen(false);
    setSelectedGateNode(null);
    setStatus(`[${chosenOption.title}] 방식을 채택하여 하위 작업이 캔버스에 확장되었습니다.`);

    await runWbsValidation(updatedNodes, updatedEdges);
  }, [selectedGateNode, nodes, edges, setNodes, setEdges, runWbsValidation]);

  const addNode = useCallback((type) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const position = screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }, { snapToGrid: false });
    const id = `wbs-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
    const defaultLabel = type === 'gate' ? '새 검토 지점' : '새 작업';
    
    const node = placeNewNode({ 
      id, 
      type, 
      position, 
      selected: true, 
      data: { 
        id,
        label: defaultLabel, 
        stage: '미정', 
        assignee: '미정', 
        startWeek: 1, 
        endWeek: 1, 
        status: '대기',
        isMilestone: type === 'gate',
        isDraft: true,
        description: '사용자가 직접 추가한 작업입니다.',
        tools: [],
        checklist: [],
        checklistChecked: []
      } 
    }, getNodes());

    const nextNodes = [...getNodes().map((n) => ({ ...n, selected: false })), node];

    setNodes(nextNodes);
    setEdges((list) => list.map((e) => ({ ...e, selected: false })));
    setEditingId(null);
    setConnectSuggestion(null);
    setStatus('새 작업 초안이 추가되었습니다. 더블클릭해 작업명과 주차를 입력한 뒤 [정보 적용]을 눌러주세요.');
  }, [screenToFlowPosition, getNodes, setNodes, setEdges]);

  const connect = useCallback(async (connection) => {
    if (!connection.source || !connection.target || connection.source === connection.target) return;
    const updatedEdges = addEdge({ ...connection, type: 'smoothstep' }, edges);
    setEdges(updatedEdges);
    setConnectSuggestion(null);
    setStatus('선후 관계 연결을 처리하고 작업 순서를 검증했습니다.');
    await runWbsValidation(nodes, updatedEdges);
  }, [nodes, edges, setEdges, runWbsValidation]);

  const reconnect = useCallback((oldEdge, connection) => {
    if (!connection.source || !connection.target || connection.source === connection.target) {
      setStatus('같은 노드로는 연결할 수 없습니다. 기존 연결을 유지합니다.');
      return;
    }
    setEdges(list => {
      const duplicate = list.some(edge => edge.id !== oldEdge.id &&
        edge.source === connection.source && edge.target === connection.target &&
        (edge.sourceHandle ?? null) === (connection.sourceHandle ?? null) &&
        (edge.targetHandle ?? null) === (connection.targetHandle ?? null));
      return duplicate ? list : reconnectEdge(oldEdge, connection, list);
    });
    setStatus('연결 변경을 처리했습니다. 동일한 연결이 있으면 기존 연결을 유지합니다.');
  }, [setEdges]);

  const removeSelectedEdges = async () => {
    if (deletingRef.current) return;
    const selected = getEdges().filter(edge => edge.selected);
    if (!selected.length) {
      setStatus('삭제할 연결선을 클릭해 선택해 주세요. Shift+클릭으로 여러 선을 선택할 수 있습니다.');
      return;
    }
    deletingRef.current = true;
    try {
      const result = await deleteElements({ edges: selected.map(edge => ({ id: edge.id })) });
      setStatus(`연결선 ${result.deletedEdges.length}개를 삭제했습니다. 노드는 유지합니다.`);
      await runWbsValidation(getNodes(), getEdges());
    } catch { setStatus('연결선 삭제에 실패했습니다.'); }
    finally { deletingRef.current = false; }
  };

  const removeSelected = async () => {
    if (deletingRef.current) return;
    const selectedNodes = getNodes().filter((n) => n.selected);
    const selectedEdges = getEdges().filter((e) => e.selected);
    if (!selectedNodes.length && !selectedEdges.length) { setStatus('삭제할 항목을 선택해 주세요.'); return; }
    deletingRef.current = true;
    try {
      const result = await deleteElements({ nodes: selectedNodes.map((n) => ({ id: n.id })), edges: selectedEdges.map((e) => ({ id: e.id })) });
      setStatus(`노드 ${result.deletedNodes.length}개, 연결선 ${result.deletedEdges.length}개를 삭제했습니다.`);
      await runWbsValidation(getNodes(), getEdges());
    } catch { setStatus('삭제에 실패했습니다.'); }
    finally { deletingRef.current = false; }
  };

  const save = async () => {
    try {
      const payload = {
        version: 2,
        projectMeta: project,
        nodes: getNodes(),
        edges: getEdges(),
        viewport: getViewport(),
      };
      
      const clean = validateWbs(payload);
      localStorage.setItem(WBS_STORAGE_KEY, JSON.stringify({ version: 2, projectMeta: project, ...clean }));

      const targetProjectId = project?.id || 'my_wbs_project';
      const response = await fetch('http://localhost:8000/api/storage/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project_id: targetProjectId,
          wbs_data: payload,
        }),
      });

      if (!response.ok) throw new Error('백엔드 저장소 파일 쓰기 실패');
      setStatus(`백엔드 파일(data/projects/${targetProjectId}.json)에 안전하게 저장했습니다.`);
    } catch (err) {
      console.warn('백엔드 저장 실패, 로컬스토리지 보존으로 전환:', err);
      setStatus('브라우저에 저장했습니다. (백엔드 서버 구동 여부를 확인해 주세요)');
    }
  };

  const load = async () => {
    try {
      const targetProjectId = project?.id || 'my_wbs_project';
      const response = await fetch(`http://localhost:8000/api/storage/project/${targetProjectId}`);
      
      if (response.ok) {
        const loadedData = await response.json();
        if (loadedData.nodes && Array.isArray(loadedData.nodes)) {
          setNodes(loadedData.nodes);
          setEdges(loadedData.edges || []);
          if (loadedData.viewport) setViewport(loadedData.viewport);
          setEditingId(null);
          setIsSidePanelOpen(false);
          setStatus(`백엔드 파일(${targetProjectId}.json)에서 WBS를 성공적으로 복원했습니다.`);
          await runWbsValidation(loadedData.nodes, loadedData.edges || []);
          return;
        }
      }
      
      const result = readWbs();
      if (result.kind !== 'success') {
        setStatus(result.kind === 'missing' ? '저장된 WBS가 없습니다.' : '저장 데이터 오류입니다.');
        return;
      }
      setNodes(result.data.nodes);
      setEdges(result.data.edges);
      setViewport(result.data.viewport);
      setEditingId(null);
      setIsSidePanelOpen(false);
      setStatus('브라우저 캐시에서 WBS를 복원했습니다.');
      await runWbsValidation(result.data.nodes, result.data.edges);
    } catch (err) {
      console.error('불러오기 에러:', err);
      setStatus('불러오기에 실패했습니다: ' + err.message);
    }
  };

  const syncGitHubStatus = async (e, overrideToken, overrideRepo) => {
    if (e) e.preventDefault();
    const cleanToken = (overrideToken ?? ghToken).trim();
    const cleanRepo = (overrideRepo ?? ghRepoFull)
      .trim()
      .replace('https://github.com/', '')
      .replace(/\.git$/, '');

    if (!cleanToken || !cleanRepo.includes('/')) {
      setIsSyncModalOpen(true);
      setStatus('GitHub 토큰과 저장소(owner/repo)를 정확히 입력해 주세요.');
      return;
    }

    const [owner, repo] = cleanRepo.split('/').filter(Boolean);
    localStorage.setItem('tt_gh_token', cleanToken);
    localStorage.setItem('tt_gh_repo', `${owner}/${repo}`);
    setGhToken(cleanToken);
    setGhRepoFull(`${owner}/${repo}`);

    setIsSyncing(true);
    setStatus('GitHub 저장소에서 이슈 상태 및 체크리스트를 동기화하는 중입니다...');
    try {
      const res = await fetch('http://localhost:8000/api/github/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: cleanToken, owner, repo }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.detail || 'GitHub 동기화 요청 실패');
      }
      const data = await res.json();
      const issueList = data.issues || [];

      let updatedCount = 0;
      setNodes((prev) =>
        prev.map((n) => {
          const matched = issueList.find(
            (iss) =>
              (n.data?.githubIssueNumber && iss.issue_number === n.data.githubIssueNumber) ||
              iss.title.includes(n.data?.label)
          );
          if (!matched) return n;

          const nextStatus =
            matched.state === 'closed'
              ? '완료'
              : matched.assignee
              ? '진행'
              : n.data?.status || '대기';

          const ghItems = Array.isArray(matched.checklist_items) ? matched.checklist_items : [];
          const existingChecklist = Array.isArray(n.data?.checklist) ? n.data.checklist : [];
          const existingChecked = Array.isArray(n.data?.checklistChecked) ? n.data.checklistChecked : [];

          let nextChecklist = existingChecklist;
          let nextChecklistChecked = existingChecked;

          if (ghItems.length > 0) {
            const ghMap = new Map(ghItems.map((c) => [c.text.trim(), Boolean(c.completed)]));
            const mergedTexts = [...ghItems.map((c) => c.text.trim())];

            existingChecklist.forEach((txt) => {
              const cleanTxt = String(txt || '').trim();
              if (cleanTxt && !ghMap.has(cleanTxt)) {
                mergedTexts.push(cleanTxt);
              }
            });

            nextChecklist = mergedTexts;
            nextChecklistChecked = mergedTexts.map((txt, i) =>
              ghMap.has(txt) ? ghMap.get(txt) : Boolean(existingChecked[i])
            );
          } else if (matched.state === 'closed' && existingChecklist.length > 0) {
            nextChecklistChecked = existingChecklist.map(() => true);
          }

          updatedCount += 1;
          return {
            ...n,
            data: {
              ...n.data,
              status: nextStatus,
              assignee: matched.assignee || n.data?.assignee || '미정',
              githubIssueNumber: matched.issue_number,
              githubIssueUrl: matched.html_url,
              checklist: nextChecklist,
              checklistChecked: nextChecklistChecked,
            },
          };
        })
      );
      setIsSyncModalOpen(false);
      setStatus(`GitHub 동기화 완료! 총 ${updatedCount}개 작업의 상태 및 체크리스트를 반영했습니다.`);
    } catch (err) {
      console.error(err);
      setStatus(`GitHub 상태 동기화 실패: ${err.message}`);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleClickSync = () => {
    const savedToken = localStorage.getItem('tt_gh_token') || ghToken;
    const savedRepo = localStorage.getItem('tt_gh_repo') || ghRepoFull;
    if (savedToken.trim() && savedRepo.includes('/')) {
      syncGitHubStatus(null, savedToken, savedRepo);
    } else {
      setIsSyncModalOpen(true);
    }
  };

  const quickButtonLabel = useMemo(() => {
    if (!connectSuggestion) return '';
    const { sourceLabel, recommendedStartWeek, recommendedEndWeek } = connectSuggestion;
    const weekText = recommendedStartWeek
      ? recommendedStartWeek === recommendedEndWeek
        ? `${recommendedStartWeek}주차`
        : `${recommendedStartWeek}~${recommendedEndWeek}주차`
      : '';

    if (sourceLabel && weekText) return `🔗 [${sourceLabel}] 연결 + ${weekText} 적용`;
    if (sourceLabel) return `🔗 [${sourceLabel}]와 바로 연결`;
    if (weekText) return `📅 ${weekText}로 바로 변경`;
    return '';
  }, [connectSuggestion]);

  return (
    <main ref={canvasRef} className="canvas-shell" aria-label="WBS 편집 캔버스">
      <WeekSwimlanes totalWeeks={maxWeek} />

      <ReactFlow 
        style={{ position: 'relative', zIndex: 2, background: 'transparent' }}
        nodes={displayNodes} 
        edges={displayEdges} 
        nodeTypes={nodeTypes} 
        nodeOrigin={nodeOrigin} 
        viewport={viewport} 
        onViewportChange={setViewport} 
        onNodesChange={onNodesChange} 
        onEdgesChange={onEdgesChange} 
        onConnect={connect} 
        onReconnect={reconnect}
        isValidConnection={(c) => Boolean(c.source && c.target && c.source !== c.target)} 
        onNodeClick={handleNodeClick}
        onNodeDoubleClick={handleNodeDoubleClick}
        fitView={true} 
        fitViewOptions={{ padding: 0.2, maxZoom: 1 }} 
        minZoom={0.1} 
        maxZoom={3} 
        defaultEdgeOptions={{ type: 'smoothstep' }} 
        deleteKeyCode={['Backspace', 'Delete']} 
        multiSelectionKeyCode="Shift" 
        snapToGrid 
        snapGrid={snapGrid} 
        panOnDrag 
        zoomOnScroll 
        zoomOnPinch 
        zoomOnDoubleClick={false}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="#cbd5e1" />
        <MiniMap position="bottom-right" pannable zoomable nodeColor={(n) => n.type === 'gate' ? '#f59e0b' : '#60a5fa'} />
      </ReactFlow>

      <div className="canvas-heading">
        <strong>WBS Canvas · {project.durationWeeks}주</strong>
        <span title={project.idea}>{project.idea}</span>
        <small title={project.team}>팀: {project.team || 'TripleS'}</small>
      </div>
      
      <div className="canvas-actions" role="group" aria-label="WBS 편집 도구">
        <button type="button" className="canvas-action-button" onClick={onGoHome}>← 목록</button>
        <button type="button" className="canvas-add-button" onClick={() => addNode('task')}>+ 작업</button>
        <button type="button" className="canvas-action-button" onClick={arrange}>선택 정렬</button>
        <button type="button" className="canvas-action-button" onClick={arrangeAll}>전체 정돈</button>
        <button type="button" className="canvas-action-button" onClick={undoLayout}>배치 되돌리기</button>
        <button type="button" className="canvas-action-button canvas-action-button--danger" onClick={removeSelectedEdges}>연결선 삭제</button>
        <button type="button" className="canvas-action-button canvas-action-button--danger" onClick={removeSelected}>선택 삭제</button>
        <button type="button" className="canvas-action-button" onClick={save}>저장</button>
        <button type="button" className="canvas-action-button" onClick={load}>불러오기</button>
        <button type="button" className="canvas-action-button" onClick={handleClickSync} disabled={isSyncing}>
          {isSyncing ? '동기화 중...' : 'GitHub 동기화'}
        </button>
        <button type="button" className="canvas-add-button" onClick={() => setIsExportModalOpen(true)}>GitHub 이슈 발행</button>
      </div>

      {/* 필터·검색 바 */}
      <div
        role="region"
        aria-label="WBS 필터 및 검색"
        style={{
          position: 'fixed',
          top: 62,
          right: 20,
          zIndex: 25,
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '6px 10px',
          borderRadius: 10,
          backgroundColor: 'rgba(255, 255, 255, 0.94)',
          boxShadow: '0 4px 14px rgba(15, 23, 42, 0.08)',
          border: '1px solid #e2e8f0',
          fontSize: 12,
        }}
      >
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="작업·단계·담당자 검색"
          aria-label="작업 검색"
          style={{
            width: 150,
            padding: '4px 8px',
            borderRadius: 6,
            border: '1px solid #cbd5e1',
            fontSize: 12,
          }}
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="상태 필터"
          style={{
            padding: '4px 6px',
            borderRadius: 6,
            border: '1px solid #cbd5e1',
            fontSize: 12,
            backgroundColor: '#ffffff',
          }}
        >
          <option value="전체">상태: 전체</option>
          <option value="대기">대기</option>
          <option value="진행">진행</option>
          <option value="완료">완료</option>
        </select>
        <select
          value={weekFilter}
          onChange={(e) => setWeekFilter(e.target.value)}
          aria-label="주차 필터"
          style={{
            padding: '4px 6px',
            borderRadius: 6,
            border: '1px solid #cbd5e1',
            fontSize: 12,
            backgroundColor: '#ffffff',
          }}
        >
          <option value="전체">주차: 전체</option>
          {Array.from({ length: maxWeek }, (_, idx) => idx + 1).map((w) => (
            <option key={w} value={w}>{w}주차</option>
          ))}
        </select>
        {hasActiveFilter && (
          <>
            <span style={{ color: '#2563eb', fontWeight: 700, padding: '0 2px' }}>
              {matchedNodeIds?.size ?? 0}개 일치
            </span>
            <button
              type="button"
              onClick={resetFilters}
              style={{
                padding: '4px 8px',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                backgroundColor: '#f8fafc',
                color: '#334155',
                fontSize: 11,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              초기화
            </button>
          </>
        )}
      </div>

      {status && (
        <div
          className="canvas-status"
          role="status"
          aria-live="polite"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            pointerEvents: 'auto',
            zIndex: 30,
          }}
        >
          <span>{status}</span>
          {connectSuggestion && quickButtonLabel && (
            <button
              type="button"
              onClick={handleQuickConnect}
              style={{
                padding: '5px 11px',
                borderRadius: 6,
                border: 'none',
                backgroundColor: '#2563eb',
                color: '#ffffff',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {quickButtonLabel}
            </button>
          )}
        </div>
      )}
      <div className="canvas-help">관문 클릭: 3지선다 확장 · 일반 클릭: 가이드 패널 · 더블클릭: 정보 수정 · Delete: 삭제</div>
      
      <CanvasToolbar />

      {editingNode && (
        <NodeEditor 
          key={editingNode.id} 
          node={editingNode} 
          maxWeek={maxWeek} 
          onClose={() => setEditingId(null)} 
          onApply={async (id, data) => { 
            const baseNodes = nodes.map((n) =>
              n.id === id
                ? {
                    ...n,
                    position: {
                      ...n.position,
                      x: getWeekColumnCenterX(data.startWeek),
                    },
                    data: {
                      ...data,
                      hasError: false,
                      errorType: null,
                      errorMessage: null,
                    },
                    style: {
                      ...n.style,
                      border: '1px solid #CBD5E1',
                      backgroundColor: '#FFFFFF',
                    },
                  }
                : n
            );
            setNodes(baseNodes);
            setEditingId(null);

            const editedNode = baseNodes.find((n) => n.id === id);
            if (!editedNode || !hasMeaningfulNodeData(editedNode)) {
              setConnectSuggestion(null);
              setStatus('WBS 정보를 적용했습니다.');
              return;
            }

            setConnectSuggestion(null);
            setStatus('노드 검증중...');
            const ruleResult = await runWbsValidation(baseNodes, edges, { updateStatusMessage: false });
            const nodesAfterRule = ruleResult?.flaggedNodes || baseNodes;
            const ruleInvalid = ruleResult?.result && ruleResult.result.is_valid === false;
            const ruleMsg =
              ruleResult?.result?.error_details?.[0]?.message ||
              '작업 순서 또는 순환 오류가 감지되었습니다.';

            let aiInvalid = false;
            let aiMsg = '';
            let recStartWeek = null;
            let recEndWeek = null;

            try {
              const aiRes = await checkNodeScheduleWithAi({
                projectIdea: project.idea,
                totalWeeks: maxWeek,
                targetNode: editedNode,
                existingNodes: nodesAfterRule,
                edges,
              });

              const parsedStart = Number(aiRes.recommended_start_week);
              const parsedEnd = Number(aiRes.recommended_end_week ?? parsedStart);
              if (
                Number.isInteger(parsedStart) &&
                parsedStart >= 1 &&
                parsedStart <= maxWeek &&
                (parsedStart !== data.startWeek || parsedEnd !== data.endWeek)
              ) {
                recStartWeek = parsedStart;
                recEndWeek = Math.min(maxWeek, Math.max(parsedStart, parsedEnd));
              }

              if (!aiRes.is_fit) {
                aiInvalid = true;
                aiMsg = aiRes.message;
                setNodes((prev) => applyAiNodeCheckResult(prev, id, aiRes));
              }
            } catch (err) {
              console.error('AI 노드 검토 실패:', err);
            }

            try {
              const guideRes = await fetchNodeGuideWithAi({
                projectIdea: project.idea,
                totalWeeks: maxWeek,
                targetNode: editedNode,
                existingNodes: nodesAfterRule,
              });

              setNodes((prev) =>
                prev.map((n) => {
                  if (n.id !== id) return n;
                  const nextChecklist =
                    Array.isArray(guideRes.checklist) && guideRes.checklist.length > 0
                      ? guideRes.checklist
                      : n.data?.checklist || [];
                  return {
                    ...n,
                    data: {
                      ...n.data,
                      description: guideRes.description || n.data?.description || '',
                      tools: Array.isArray(guideRes.tools) && guideRes.tools.length > 0
                        ? guideRes.tools
                        : n.data?.tools || [],
                      checklist: nextChecklist,
                      checklistChecked: nextChecklist.map((_, idx) => Boolean(n.data?.checklistChecked?.[idx])),
                    },
                  };
                })
              );
            } catch (err) {
              console.error('사이드패널 가이드 생성 실패:', err);
            }

     const hasIncomingEdge = edges.some((e) => e.target === id);
            const prevNode = !hasIncomingEdge
              ? findBestPredecessor(editedNode, nodesAfterRule, edges, recStartWeek)
              : null;

            const canShowSuggestion =
              !ruleInvalid &&
              (!aiInvalid || Boolean(recStartWeek)) &&
              (prevNode || recStartWeek);

            if (canShowSuggestion) {
              setConnectSuggestion({
                targetNodeId: id,
                targetLabel: editedNode.data?.label || id,
                sourceNodeId: prevNode?.id || null,
                sourceLabel: prevNode?.data?.label || null,
                recommendedStartWeek: recStartWeek,
                recommendedEndWeek: recEndWeek,
              });
            } else {
              setConnectSuggestion(null);
            }

            if (aiInvalid) {
              setStatus(`⚠️ AI 검증 경고: ${aiMsg}`);
            } else if (ruleInvalid) {
              setStatus(`⚠️ 오류 감지: ${ruleMsg}`);
            } else {
              setStatus('✅ 노드 검증 및 사이드패널 가이드 생성이 완료되었습니다.');
            }
          }}
        />
      )}

      <SidePanel
  node={selectedSideNode}
  isOpen={isSidePanelOpen}
  onClose={() => setIsSidePanelOpen(false)}
  onUpdateChecklist={async (targetNodeId, nextChecklist, nextChecked) => {
    let targetGithubIssueNumber = null;

    setNodes((prev) =>
      prev.map((n) => {
        if (n.id !== targetNodeId) return n;
        targetGithubIssueNumber = n.data?.githubIssueNumber || null;
        return {
          ...n,
          data: {
            ...n.data,
            checklist: nextChecklist,
            checklistChecked: nextChecked,
          },
        };
      })
    );

    const savedToken = (localStorage.getItem('tt_gh_token') || ghToken || '').trim();
    const savedRepo = (localStorage.getItem('tt_gh_repo') || ghRepoFull || '')
      .trim()
      .replace('https://github.com/', '')
      .replace(/\.git$/, '');

    if (targetGithubIssueNumber && savedToken && savedRepo.includes('/')) {
      const [owner, repo] = savedRepo.split('/').filter(Boolean);
      try {
        await fetch('http://localhost:8000/api/github/sync-checklist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            token: savedToken,
            owner,
            repo,
            issue_number: Number(targetGithubIssueNumber),
            checklist: nextChecklist,
            checklist_checked: nextChecked,
          }),
        });
      } catch (err) {
        console.warn('GitHub 이슈 체크리스트 역동기화 실패:', err);
      }
    }
  }}
/>

      <BranchModal
        isOpen={isBranchModalOpen}
        onClose={() => setIsBranchModalOpen(false)}
        branchData={branchData}
        onAccept={handleSelectOption}
      />

      <GitHubExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        nodes={nodes}
        onSuccess={(res, authInfo) => {
          if (authInfo?.token) setGhToken(authInfo.token);
          if (authInfo?.repo) setGhRepoFull(authInfo.repo);

          if (Array.isArray(res.created_items) && res.created_items.length > 0) {
            setNodes((prev) =>
              prev.map((n) => {
                const found = res.created_items.find(
                  (item) => item.node_id === n.id || item.title === n.data?.label
                );
                if (!found) return n;
                return {
                  ...n,
                  data: {
                    ...n.data,
                    githubIssueNumber: found.issue_number,
                    githubIssueUrl: found.issue_url,
                    githubBranchName: found.branch_name,
                  },
                };
              })
            );
          }
          setStatus(`GitHub에 총 ${res.total_created}개의 이슈가 발행되었습니다!`);
        }}
      />

      {isSyncModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 120,
          }}
        >
          <form
            onSubmit={syncGitHubStatus}
            style={{
              width: 380,
              backgroundColor: '#ffffff',
              borderRadius: 12,
              padding: '20px 22px',
              boxShadow: '0 12px 32px rgba(15, 23, 42, 0.2)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              fontFamily: 'system-ui, -apple-system, sans-serif',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 16, color: '#0f172a' }}>GitHub 이슈 상태 동기화</strong>
              <button
                type="button"
                onClick={() => setIsSyncModalOpen(false)}
                style={{ background: 'none', border: 'none', fontSize: 18, cursor: 'pointer', color: '#64748b' }}
              >
                ×
              </button>
            </div>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: '#334155' }}>
              Personal Access Token (PAT)
              <input
                type="password"
                required
                value={ghToken}
                onChange={(e) => setGhToken(e.target.value)}
                placeholder="ghp_xxxxxxxxxxxx"
                style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, fontWeight: 600, color: '#334155' }}>
              대상 저장소 (owner/repo)
              <input
                type="text"
                required
                value={ghRepoFull}
                onChange={(e) => setGhRepoFull(e.target.value)}
                placeholder="예: TripleS-Team/TaskTree"
                style={{ padding: '8px 10px', borderRadius: 6, border: '1px solid #cbd5e1', fontSize: 13 }}
              />
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
              <button
                type="button"
                className="canvas-action-button"
                onClick={() => setIsSyncModalOpen(false)}
              >
                취소
              </button>
              <button
                type="submit"
                className="canvas-add-button"
                disabled={isSyncing}
              >
                {isSyncing ? '동기화 중...' : '상태 불러오기'}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}

export default function Canvas() {
  const [project, setProject] = useState(() => {
    try {
      const raw = localStorage.getItem(PROJECT_META_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const handleCreateNewProject = (newProject) => {
    localStorage.removeItem(WBS_STORAGE_KEY);
    localStorage.setItem(PROJECT_META_KEY, JSON.stringify(newProject));
    setProject(newProject);
  };

  const handleLoadSavedProject = (loadedProjectMeta, wbsData) => {
    const projectWithData = { ...loadedProjectMeta, _initialGraph: wbsData };
    localStorage.setItem(PROJECT_META_KEY, JSON.stringify(loadedProjectMeta));
    localStorage.setItem(WBS_STORAGE_KEY, JSON.stringify(wbsData));
    setProject(projectWithData);
  };

  const handleGoHome = () => {
    localStorage.removeItem(PROJECT_META_KEY);
    localStorage.removeItem(WBS_STORAGE_KEY);
    setProject(null);
  };

  if (!project) {
    return (
      <ProjectInitModal
        onComplete={handleCreateNewProject}
        onLoadSavedProject={handleLoadSavedProject}
      />
    );
  }

  return (
    <ReactFlowProvider>
      <CanvasContent project={project} onGoHome={handleGoHome} />
    </ReactFlowProvider>
  );
}