# backend/app/core/validator.py
from collections import defaultdict
from typing import List, Dict, Any

def validate_wbs_graph(nodes: List[Dict[str, Any]], edges: List[Dict[str, Any]]) -> Dict[str, Any]:
    """
    WBS 노드와 연결선(Edges)을 분석하여 순서 오류 및 순환 루프 노드 목록을 반환합니다.
    - error_type: 'CYCLE_ERROR' | 'ORDER_INVERSION'
    """
    node_map = {n["id"]: n for n in nodes}
    adj = defaultdict(list)
    for edge in edges:
        adj[edge["source"]].append(edge["target"])

    errors: Dict[str, Dict[str, str]] = {}

    # 1. 순환 루프(Cycle) 탐지 (DFS)
    visited = set()
    rec_stack = set()

    def detect_cycle(node_id: str):
        visited.add(node_id)
        rec_stack.add(node_id)
        for neighbor in adj[node_id]:
            if neighbor not in visited:
                detect_cycle(neighbor)
            elif neighbor in rec_stack:
                errors[neighbor] = {
                    "node_id": neighbor,
                    "error_type": "CYCLE_ERROR",
                    "message": "작업 연결선에 순환 루프가 발생했습니다."
                }
        rec_stack.remove(node_id)

    for n_id in node_map:
        if n_id not in visited:
            detect_cycle(n_id)

    # 2. 선후 관계 주차 역전(Order Inversion) 탐지
    for edge in edges:
        src = node_map.get(edge["source"])
        tgt = node_map.get(edge["target"])
        if not src or not tgt:
            continue

        src_end = src.get("data", {}).get("end_week", 1)
        tgt_start = tgt.get("data", {}).get("start_week", 1)

        if src_end > tgt_start:
            errors[tgt["id"]] = {
                "node_id": tgt["id"],
                "error_type": "ORDER_INVERSION",
                "message": f"선행 작업 종료({src_end}주차)보다 후행 작업 시작({tgt_start}주차)이 빠릅니다."
            }

    return {
        "is_valid": len(errors) == 0,
        "error_node_ids": list(errors.keys()),
        "error_details": list(errors.values())
    }