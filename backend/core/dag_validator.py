from collections import deque
from core.schemas import DAGNode, ProposedDAG, TaskType, WorkflowRequest


class DAGValidationError(Exception):
    pass


def _inject_mandatory_tasks(
    node_map: dict[TaskType, set[TaskType]], req: WorkflowRequest
) -> None:
    """Deterministically enforce institutional invariants regardless of LLM output."""
    mandatory_checks: list[TaskType] = [
        TaskType.CHECK_VENUE,
        TaskType.VERIFY_ACADEMIC_CALENDAR,
    ]

    if req.budget_amount > 0:
        mandatory_checks.append(TaskType.CHECK_BUDGET)

    if req.headcount > 200:
        mandatory_checks.append(TaskType.FIRE_SAFETY_CHECK)

    for task in mandatory_checks:
        node_map.setdefault(task, set())

    # POLICY_GATE must always run after all checks
    policy_deps = node_map.setdefault(TaskType.POLICY_GATE, set())
    for task in mandatory_checks:
        policy_deps.add(task)

    # EXECUTE_BOOKING must always depend on POLICY_GATE
    exec_deps = node_map.setdefault(TaskType.EXECUTE_BOOKING, set())
    exec_deps.add(TaskType.POLICY_GATE)


def validate_and_harden_dag(
    proposed: ProposedDAG, req: WorkflowRequest
) -> list[TaskType]:
    """
    Validates an LLM-proposed DAG and returns a safe topological execution order.
    Raises DAGValidationError on duplicates, self-loops, or circular dependencies.
    """
    if not proposed.nodes:
        raise DAGValidationError("Planner returned an empty DAG.")

    seen: set[TaskType] = set()
    node_map: dict[TaskType, set[TaskType]] = {}

    for node in proposed.nodes:
        if node.task in seen:
            raise DAGValidationError(f"Duplicate task in DAG: {node.task.value}")
        if node.task in node.depends_on:
            raise DAGValidationError(f"Self-dependency detected on {node.task.value}")
        seen.add(node.task)
        node_map[node.task] = set(node.depends_on)

    # Ensure every referenced dependency actually exists as a node
    for task, deps in list(node_map.items()):
        for dep in deps:
            if dep not in node_map:
                raise DAGValidationError(
                    f"Task {task.value} depends on missing node {dep.value}"
                )

    # Inject mandatory institutional checks
    _inject_mandatory_tasks(node_map, req)

    # Kahn's Algorithm for topological sort & cycle detection
    in_degree: dict[TaskType, int] = {t: 0 for t in node_map}
    adj: dict[TaskType, list[TaskType]] = {t: [] for t in node_map}

    for task, deps in node_map.items():
        for dep in deps:
            adj[dep].append(task)
            in_degree[task] += 1

    queue = deque(sorted([t for t, deg in in_degree.items() if deg == 0], key=lambda x: x.value))
    order: list[TaskType] = []

    while queue:
        current = queue.popleft()
        order.append(current)
        for nxt in sorted(adj[current], key=lambda x: x.value):
            in_degree[nxt] -= 1
            if in_degree[nxt] == 0:
                queue.append(nxt)

    if len(order) != len(node_map):
        raise DAGValidationError("Circular dependency (cycle) detected in proposed DAG.")

    return order