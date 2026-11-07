<<<<<<< HEAD
import { useCallback, useEffect, useRef, useState } from 'react';
import { ReactFlow, ReactFlowProvider, Background, BackgroundVariant, MiniMap, addEdge, reconnectEdge, useReactFlow, useViewport, useNodesState, useEdgesState } from '@xyflow/react';
=======
import { useCallback, useRef, useState } from 'react';
import { 
  ReactFlow, 
  ReactFlowProvider, 
  Background, 
  BackgroundVariant, 
  MiniMap, 
  addEdge, 
  useReactFlow, 
  useViewport, 
  useNodesState, 
  useEdgesState 
} from '@xyflow/react';
>>>>>>> 2be431d (feat: json  3지선다)
import '@xyflow/react/dist/style.css';
import './Canvas.css';

import ProjectInitModal from './ProjectInitModal';
import TaskNode from './TaskNode';
import GateNode from './GateNode';
<<<<<<< HEAD
import { makeInitialWbs, readWbs, validateWbs, WBS_STORAGE_KEY, DEFAULT_VIEWPORT } from './wbsData';

=======
import SidePanel from '../SidePanel';
import BranchModal from '../BranchModal'; // 💡 3지선다 모달 임포트

import { makeInitialWbs, readWbs, validateWbs, WBS_STORAGE_KEY, DEFAULT_VIEWPORT } from './wbsData';

// API 및 변환기 임포트
import { generateWbs, fetchBranchOptions } from '../../api/wbsApi'; 
import { transformWbsToGraph } from '../../utils/parser';

>>>>>>> 2be431d (feat: json  3지선다)
const nodeTypes = { task: TaskNode, gate: GateNode };
const nodeOrigin = [0.5, 0.5];
const snapGrid = [20, 20];

function nodeSize(node) {
  const fallback = node.type === 'gate' ? { width: 210, height: 210 } : { width: 220, height: 170 };
  return {
    width: node.measured?.width || node.width || fallback.width,
    height: node.measured?.height || node.height || fallback.height,
  };
}

// Positions are centers because nodeOrigin is [0.5, 0.5].
function placeNewNode(node, existing) {
  const size = nodeSize(node);
  const gap = 60;
  const x = node.position.x;
  let y = node.position.y;
  // Only the NEW node moves. Move below any conflicting occupied interval.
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

// Layout only eligible NEW nodes. Existing nodes are never repositioned.
// Preserve the user's spatial structure. No edge-based re-ranking.
function tidyPositions(nodes, ids) {
  const chosen = nodes.filter(n => ids.has(n.id));
  if (chosen.length < 2) return nodes;
  function alignAxis(axis, dimension) {
    const ordered = [...chosen].sort((a, b) => a.position[axis] - b.position[axis] || a.id.localeCompare(b.id));
    const groups = [];
    for (const node of ordered) {
      let group = groups[groups.length - 1];
      // Small visual offsets only; a bounded group prevents chain-merging rows.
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
      // Keep intentional large spaces; only expand cramped ones.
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
  const [draft, setDraft] = useState({ ...node.data });
  const [error, setError] = useState('');
  const update = (key, value) => setDraft((d) => ({ ...d, [key]: value }));
  const submit = (event) => {
    event.preventDefault();
    const data = { 
      ...draft, 
      label: draft.label.trim(), 
      stage: draft.stage.trim(), 
      assignee: draft.assignee.trim(), 
      startWeek: Number(draft.startWeek), 
      endWeek: Number(draft.endWeek) 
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

function CanvasContent({ project }) {
  const [startup] = useState(readWbs);
  const [sample] = useState(() => makeInitialWbs(project.durationWeeks));
  const [nodes, setNodes, onNodesChange] = useNodesState(startup.kind === 'success' ? startup.data.nodes : sample.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(startup.kind === 'success' ? startup.data.edges : sample.edges);
  const [viewport, setViewport] = useState(startup.kind === 'success' ? startup.data.viewport : DEFAULT_VIEWPORT);
<<<<<<< HEAD
  const [status, setStatus] = useState(startup.kind === 'success' ? '기존 WBS 저장 데이터를 복원했습니다. 프로젝트별 저장은 아직 지원하지 않습니다.' : startup.kind === 'error' ? '저장 데이터 오류로 예시 WBS를 표시합니다.' : '예시 WBS입니다. 노드를 더블클릭하면 정보를 수정할 수 있습니다.');
  const [editingId, setEditingId] = useState(null);
=======
  
  const [status, setStatus] = useState(
    initialGraph?.nodes?.length 
      ? 'Gemini AI로 1~8주차 거시적 WBS 뼈대를 성공적으로 생성했습니다.' 
      : startup.kind === 'success' 
      ? '기존 WBS 저장 데이터를 복원했습니다.' 
      : '예시 WBS입니다. 관문 노드는 3지선다 확장이 가능하며, 일반 노드는 가이드 패널이 열립니다.'
  );

  // 기존 NodeEditor 제어 상태
  const [editingId, setEditingId] = useState(null);

  // SidePanel(실무 가이드 패널) 제어 상태
  const [selectedSideNode, setSelectedSideNode] = useState(null);
  const [isSidePanelOpen, setIsSidePanelOpen] = useState(false);

  // 💡 3지선다 브랜치 모달 제어 상태
  const [isBranchModalOpen, setIsBranchModalOpen] = useState(false);
  const [selectedGateNode, setSelectedGateNode] = useState(null);
  const [branchData, setBranchData] = useState(null);
  const [decisionHistory, setDecisionHistory] = useState([]);

>>>>>>> 2be431d (feat: json  3지선다)
  const canvasRef = useRef(null);
  const deletingRef = useRef(false);
  const layoutUndoRef = useRef(null);
  const { screenToFlowPosition, getNodes, getEdges, getViewport, deleteElements, fitView } = useReactFlow();
  const fitTimerRef = useRef(null);
  useEffect(() => () => clearTimeout(fitTimerRef.current), []);
  const fitAfterLayout = useCallback(() => {
    clearTimeout(fitTimerRef.current);
    fitTimerRef.current = setTimeout(() => fitView({ padding: 0.22, maxZoom: 1, duration: 300 }), 100);
  }, [fitView]);
  const arrange = () => {
    // Use controlled state, including the latest selected flags.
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
  const exportLayoutData = () => {
    const payload = {
      nodes: getNodes().map(node => ({ id: node.id, type: node.type, position: node.position, measured: node.measured, width: node.width, height: node.height, data: node.data })),
      edges: getEdges().map(edge => ({ id: edge.id, source: edge.source, target: edge.target, sourceHandle: edge.sourceHandle, targetHandle: edge.targetHandle })),
      viewport: getViewport(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'canvas-layout.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus('현재 노드와 연결 데이터를 내보냈습니다. 배치는 변경하지 않았습니다.');
  };

  const arrangeAll = () => {
    const current = getNodes();
    if (current.length < 2) { setStatus('정돈할 노드가 2개 이상 필요합니다.'); return; }
    layoutUndoRef.current = new Map(current.map(n => [n.id, { ...n.position }]));
    const ids = new Set(current.map(n => n.id));
    const result = tidyPositions(current, ids);
    setNodes(result);
    fitAfterLayout();
    setStatus('현재 배치의 좌우·상하 순서를 기준으로 줄과 간격을 정돈했습니다. 배치 되돌리기로 취소할 수 있습니다.');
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
<<<<<<< HEAD
  const maxWeek = Math.max(project.durationWeeks, ...nodes.map((n) => n.data.endWeek));
=======
  const maxWeek = Math.max(project.durationWeeks, ...nodes.map((n) => n.data.endWeek || 1));

  // 💡 1. 캔버스 노드 단일 클릭 이벤트: 관문 노드는 3지선다 모달 호출, 일반 노드는 사이드패널 오픈
  const handleNodeClick = useCallback(async (event, node) => {
    // A. 관문 노드(Gate)인 경우: 백엔드 3지선다 옵션 API 호출 후 모달 오픈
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
        // Fallback: 기본 템플릿 모달 띄우기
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

    // B. 일반 노드인 경우: 우측 실무 가이드 사이드패널 열기
    setSelectedSideNode(node);
    setIsSidePanelOpen(true);
  }, [project, decisionHistory]);

  // 💡 2. 3지선다 옵션 채택(Accept) 시 신규 하위 노드와 엣지를 동적으로 확장하는 상태 전이 핸들러
  const handleSelectOption = useCallback((chosenOption) => {
    if (!selectedGateNode) return;

    const parentPos = selectedGateNode.position || { x: 100, y: 100 };
    const newNodeId = `branch-${Date.now()}`;
    const nextWeek = (selectedGateNode.data?.startWeek || 1) + 1;

    // 부모 관문 노드 우측(+260px), 약간 아래(+40px)에 새 작업 노드 배치
    const newNode = {
      id: newNodeId,
      type: 'task',
      position: {
        x: parentPos.x + 260,
        y: parentPos.y + 40,
      },
      data: {
        id: newNodeId,
        label: chosenOption.title,
        description: chosenOption.description,
        tools: chosenOption.tools || [chosenOption.title.split(' ')[0]],
        checklist: [`${chosenOption.title} 환경 설정 및 스키마 검증`],
        startWeek: nextWeek,
        endWeek: nextWeek,
        stage: selectedGateNode.data?.stage || '개발',
        assignee: '담당자 미정',
        status: '대기',
        isMilestone: false,
      },
    };

    // 부모 관문 노드와 새 작업 노드를 연결하는 Smoothstep 엣지 생성
    const newEdge = {
      id: `e-${selectedGateNode.id}-${newNodeId}`,
      source: selectedGateNode.id,
      target: newNodeId,
      type: 'smoothstep',
      animated: true,
      style: { stroke: '#4f46e5', strokeWidth: 2 },
    };

    // 캔버스 상태 갱신
    setNodes((prev) => [...prev, newNode]);
    setEdges((prev) => [...prev, newEdge]);
    setDecisionHistory((prev) => [...prev, chosenOption.title]);

    setIsBranchModalOpen(false);
    setSelectedGateNode(null);
    setStatus(`[${chosenOption.title}] 방식을 채택하여 하위 작업이 캔버스에 확장되었습니다.`);
  }, [selectedGateNode, setNodes, setEdges]);

  // 노드 더블클릭 이벤트: 기존 NodeEditor 열기
  const handleNodeDoubleClick = useCallback((_, node) => {
    setEditingId(node.id);
  }, []);
>>>>>>> 2be431d (feat: json  3지선다)

  const addNode = useCallback((type) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const position = screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }, { snapToGrid: false });
    const id = `wbs-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
<<<<<<< HEAD
    const node = { id, type, position, selected: true, data: { label: type === 'gate' ? '새 검토 지점' : '새 작업', stage: '미정', assignee: '미정', startWeek: 1, endWeek: 1, status: '대기' } };
    setNodes((list) => {
      const added = placeNewNode(node, list);
      return [...list.map((n) => ({ ...n, selected: false })), added];
    });
=======
    
    const node = { 
      id, 
      type, 
      position, 
      selected: true, 
      data: { 
        id,
        label: type === 'gate' ? '새 검토 지점' : '새 작업', 
        stage: '미정', 
        assignee: '미정', 
        startWeek: 1, 
        endWeek: 1, 
        status: '대기',
        isMilestone: type === 'gate',
        description: '사용자가 직접 추가한 작업입니다.',
        tools: [],
        checklist: []
      } 
    };

    setNodes((list) => [...list.map((n) => ({ ...n, selected: false })), node]);
>>>>>>> 2be431d (feat: json  3지선다)
    setEdges((list) => list.map((e) => ({ ...e, selected: false })));
    setEditingId(null);
    setStatus('새 노드를 빈자리에 추가했습니다. 정돈할 노드를 선택하고 선택 노드 정렬을 누르세요.');
  }, [screenToFlowPosition, setNodes, setEdges]);

  const connect = useCallback((connection) => {
    if (!connection.source || !connection.target || connection.source === connection.target) return;
    setEdges((list) => addEdge({ ...connection, type: 'smoothstep' }, list));
    setStatus('선후 관계 연결 요청을 처리했습니다.');
  }, [setEdges]);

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
    } catch { setStatus('삭제에 실패했습니다.'); }
    finally { deletingRef.current = false; }
  };

  // 💡 3. 백엔드 경량 로컬 JSON 파일로 WBS 저장 (/api/storage/save)
  const save = async () => {
    try {
<<<<<<< HEAD
      const payload = { version: 2, nodes: getNodes(), edges: getEdges().map(edge => ({ ...edge, type: 'smoothstep' })), viewport: getViewport() };
=======
      const payload = {
        version: 2,
        nodes: getNodes(),
        edges: getEdges(),
        viewport: getViewport(),
      };
      
      // 로컬 스토리지 캐싱 유지
>>>>>>> 2be431d (feat: json  3지선다)
      const clean = validateWbs(payload);
      localStorage.setItem(WBS_STORAGE_KEY, JSON.stringify({ version: 2, ...clean }));

      // 백엔드 StorageService로 영구 보존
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

<<<<<<< HEAD
  const load = () => {
    const result = readWbs();
    if (result.kind !== 'success') { setStatus(result.kind === 'missing' ? '저장된 WBS가 없습니다.' : '저장 데이터 오류입니다. 현재 화면을 유지합니다.'); return; }
    setNodes(result.data.nodes); setEdges(result.data.edges); setViewport(result.data.viewport); setEditingId(null);
    setStatus('저장된 WBS를 복원했습니다.');
  };

  return <main ref={canvasRef} className="canvas-shell" aria-label="WBS 편집 캔버스">
    <style>{`
      .canvas-shell .react-flow__edge.selected .react-flow__edge-path {
        stroke: #2563eb !important;
        stroke-width: 4 !important;
      }
      .canvas-shell .react-flow__edge-interaction { cursor: pointer; }
    `}</style>
    <ReactFlow nodes={nodes} edges={edges.map(edge => ({ ...edge, type: 'smoothstep', pathOptions: { offset: 24, borderRadius: 10, stepPosition: 0.5 } }))} onEdgeClick={(_, edge) => { const source = nodes.find(n => n.id === edge.source); const target = nodes.find(n => n.id === edge.target); setStatus(`연결: ${source?.data.label || edge.source} [${edge.source.slice(-6)}] → ${target?.data.label || edge.target} [${edge.target.slice(-6)}]. 이 두 노드만 연결되어 있습니다.`); }} nodeTypes={nodeTypes} nodeOrigin={nodeOrigin} viewport={viewport} onViewportChange={setViewport} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={connect} onReconnect={reconnect} edgesReconnectable reconnectRadius={24} isValidConnection={(c) => Boolean(c.source && c.target && c.source !== c.target)} onNodeDoubleClick={(_, node) => setEditingId(node.id)} fitView={startup.kind !== 'success'} fitViewOptions={{ padding: 0.2, maxZoom: 1 }} minZoom={0.1} maxZoom={3} defaultEdgeOptions={{ type: 'smoothstep', pathOptions: { offset: 24, borderRadius: 10, stepPosition: 0.5 }, interactionWidth: 28, style: { stroke: '#64748b', strokeWidth: 2 }, reconnectable: true }} deleteKeyCode={['Backspace', 'Delete']} multiSelectionKeyCode="Shift" snapToGrid snapGrid={snapGrid} panOnDrag zoomOnScroll zoomOnPinch zoomOnDoubleClick={false}>
      <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="#cbd5e1" />
      <MiniMap position="bottom-right" pannable zoomable nodeColor={(n) => n.type === 'gate' ? '#f59e0b' : '#60a5fa'} />
    </ReactFlow>
    <div className="canvas-heading"><strong>WBS Canvas · {project.durationWeeks}주</strong><span title={project.idea}>{project.idea}</span><small title={project.team}>팀: {project.team}</small></div>
    <div className="canvas-actions" role="group" aria-label="WBS 편집 도구">
      <button type="button" className="canvas-add-button" onClick={() => addNode('task')}>+ 작업</button>
      <button type="button" className="canvas-action-button canvas-action-button--gate" onClick={() => addNode('gate')}>+ Gate</button>
      <button type="button" className="canvas-action-button canvas-action-button--danger" onClick={removeSelected}>선택 삭제</button>
      <button type="button" className="canvas-action-button canvas-action-button--danger" onClick={removeSelectedEdges}>연결선만 삭제</button>
      <button type="button" className="canvas-action-button" onMouseDown={event => event.preventDefault()} onClick={arrange}>선택 위치 정돈</button>
      <button type="button" className="canvas-action-button" onClick={arrangeAll}>전체 위치 정돈</button>
      <button type="button" className="canvas-action-button" onClick={undoLayout}>배치 되돌리기</button>
      <button type="button" className="canvas-action-button" onClick={exportLayoutData}>배치 데이터 내보내기</button>

      <button type="button" className="canvas-action-button" onClick={save}>저장</button>
      <button type="button" className="canvas-action-button" onClick={load}>불러오기</button>
    </div>
    <div className="canvas-status" role="status" aria-live="polite">{status}</div>
    <div className="canvas-help">오른쪽 점 → 왼쪽 점: 연결 · 선 클릭: 선택 · 선택한 선 끝점 드래그: 연결 변경 · 연결선만 삭제: 노드 유지 · Shift+클릭: 다중 선택</div>
    <CanvasToolbar />
    {editingNode && <NodeEditor key={editingNode.id} node={editingNode} maxWeek={maxWeek} onClose={() => setEditingId(null)} onApply={(id, data) => { setNodes((list) => list.map((n) => n.id === id ? { ...n, data } : n)); setEditingId(null); setStatus('WBS 정보를 적용했습니다. 저장 버튼을 눌러 보관해 주세요.'); }} />}
  </main>;
=======
  // 💡 4. 백엔드 경량 로컬 JSON 파일에서 WBS 복원 (/api/storage/project/{id})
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
          return;
        }
      }
      
      // 백엔드 파일이 없거나 404인 경우 로컬스토리지 복원 시도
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
    } catch (err) {
      console.error('불러오기 에러:', err);
      setStatus('불러오기에 실패했습니다: ' + err.message);
    }
  };

  return (
    <main ref={canvasRef} className="canvas-shell" aria-label="WBS 편집 캔버스">
      <ReactFlow 
        nodes={nodes} 
        edges={edges} 
        nodeTypes={nodeTypes} 
        nodeOrigin={nodeOrigin} 
        viewport={viewport} 
        onViewportChange={setViewport} 
        onNodesChange={onNodesChange} 
        onEdgesChange={onEdgesChange} 
        onConnect={connect} 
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
        <button type="button" className="canvas-add-button" onClick={() => addNode('task')}>+ 작업</button>
        <button type="button" className="canvas-action-button canvas-action-button--gate" onClick={() => addNode('gate')}>+ Gate</button>
        <button type="button" className="canvas-action-button canvas-action-button--danger" onClick={removeSelected}>선택 삭제</button>
        <button type="button" className="canvas-action-button" onClick={save}>저장</button>
        <button type="button" className="canvas-action-button" onClick={load}>불러오기</button>
      </div>

      <div className="canvas-status" role="status" aria-live="polite">{status}</div>
      <div className="canvas-help">관문 클릭: 3지선다 확장 · 일반 클릭: 가이드 패널 · 더블클릭: 정보 수정 · Delete: 삭제</div>
      
      <CanvasToolbar />

      {/* 1. 노드 더블클릭 시 열리는 NodeEditor */}
      {editingNode && (
        <NodeEditor 
          key={editingNode.id} 
          node={editingNode} 
          maxWeek={maxWeek} 
          onClose={() => setEditingId(null)} 
          onApply={(id, data) => { 
            setNodes((list) => list.map((n) => n.id === id ? { ...n, data } : n)); 
            if (selectedSideNode?.id === id) {
              setSelectedSideNode(prev => ({ ...prev, data }));
            }
            setEditingId(null); 
            setStatus('WBS 정보를 적용했습니다. 저장 버튼을 눌러 보관해 주세요.'); 
          }} 
        />
      )}

      {/* 2. 일반 노드 클릭 시 열리는 실무 가이드 SidePanel */}
      <SidePanel
        node={selectedSideNode}
        isOpen={isSidePanelOpen}
        onClose={() => setIsSidePanelOpen(false)}
      />

      {/* 3. 관문 노드 클릭 시 열리는 3지선다 BranchModal */}
      <BranchModal
        isOpen={isBranchModalOpen}
        onClose={() => setIsBranchModalOpen(false)}
        branchData={branchData}
        onAccept={handleSelectOption}
      />
    </main>
  );
>>>>>>> 2be431d (feat: json  3지선다)
}

export default function Canvas() {
  const [project, setProject] = useState(null);
  if (!project) return <ProjectInitModal onComplete={setProject} />;
  return <ReactFlowProvider><CanvasContent project={project} /></ReactFlowProvider>;
}
