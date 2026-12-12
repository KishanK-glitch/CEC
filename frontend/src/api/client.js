import { demoBackend } from '../mocks/demoEvents';

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || '/api'
).replace(/\/+$/, '');

const DEMO_MODE =
  String(
    import.meta.env.VITE_DEMO_MODE ?? 'false'
  ).toLowerCase() === 'true';

const API_CONFIG = Object.freeze({
  timeout: 15000,
  reconnectDelay: 1000,
  maxReconnectDelay: 16000,
});

export class ApiError extends Error {
  constructor(message, status = 0, data = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

const ENDPOINTS = {
  state: '/state',
  requests: '/requests',
  events: '/events',
  reset: '/demo/reset',
  approve: (id) => `/requests/${encodeURIComponent(id)}/approve`,
  reject: (id) => `/requests/${encodeURIComponent(id)}/reject`,
};

const ROLE_MAP = {
  Student: 'Student',
  TG: 'TG',
  CA: 'CA',
  HOD: 'HOD',
  Dean: 'Dean',
  Principal: 'Principal',
  Admin: 'Principal',
};

function mapToBackendRole(role, fallback = 'Student') {
  if (!role || typeof role !== 'string') return fallback;
  return ROLE_MAP[role.trim()] || fallback;
}

function parseFreeTextToRequestBody(payload) {
  const rawText = payload.request.trim();
  const lower = rawText.toLowerCase();

  // Extract venue_id (must match seeded Postgres venues)
  let venueId = payload.venue_id || 'SEM_HALL_A';
  if (lower.includes('main auditorium') || lower.includes('auditorium')) {
    venueId = 'MAIN_AUDITORIUM';
  } else if (lower.includes('conf') || lower.includes('conference')) {
    venueId = 'CONF_ROOM_1';
  } else if (lower.includes('sem_hall_b') || lower.includes('seminar hall b')) {
    venueId = 'SEM_HALL_B';
  } else if (lower.includes('seminar hall a') || lower.includes('sem_hall_a')) {
    venueId = 'SEM_HALL_A';
  }

  // Extract YYYY-MM-DD date (defaults to 2026-12-28 if omitted)
  const dateMatch = rawText.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  const eventDate = payload.event_date || (dateMatch ? dateMatch[1] : '2026-12-28');

  // Extract time_slot
  const slotMatch = rawText.match(/\b(\d{2}:\d{2}\s*-\s*\d{2}:\d{2})\b/);
  let timeSlot = payload.time_slot || '09:00-13:00';
  if (slotMatch) {
    timeSlot = slotMatch[1].replace(/\s+/g, '');
  } else if (lower.includes('afternoon') || lower.includes('evening')) {
    timeSlot = '14:00-17:00';
  }

  // Extract budget_amount
  const hasExplicitBudget =
    payload.budget_amount !== undefined &&
    payload.budget_amount !== null &&
    payload.budget_amount !== '';
  let budgetAmount = hasExplicitBudget ? Number(payload.budget_amount) : NaN;
  if (Number.isNaN(budgetAmount)) {
    const budgetMatch =
      rawText.match(/(?:budget|rs\.?|inr|₹)\s*[:=-]?\s*([\d,]+)/i) ||
      rawText.match(/([\d,]+)\s*(?:budget|rs\.?|inr|rupees)/i);
    budgetAmount = budgetMatch
      ? Number(budgetMatch[1].replace(/,/g, ''))
      : 4000;
  }

  // Extract headcount
  const hasExplicitCount =
    payload.headcount !== undefined &&
    payload.headcount !== null &&
    payload.headcount !== '';
  let headcount = hasExplicitCount ? Number(payload.headcount) : NaN;
  if (Number.isNaN(headcount) || headcount <= 0) {
    const countMatch =
      rawText.match(/(\d+)\s*(?:students|participants|people|attendees|seats)/i) ||
      rawText.match(/headcount\s*[:=-]?\s*(\d+)/i);
    headcount = countMatch ? Math.max(1, Number(countMatch[1])) : 80;
  }

  // Extract department (must match seeded Postgres department_budgets: CSE, ECE, CULTURAL)
  let department = payload.department || 'CSE';
  if (lower.includes('ece')) {
    department = 'ECE';
  } else if (lower.includes('cultural') || lower.includes('fest') || lower.includes('music')) {
    department = 'CULTURAL';
  }

  const eventTitle =
    payload.event_title ||
    rawText.split(/[.!?\n]/)[0].slice(0, 80) ||
    'Institutional Event Request';

  const requesterRole = mapToBackendRole(payload.role || payload.requester_role, 'Student');

  return {
    requester_role: requesterRole,
    department,
    event_title: eventTitle,
    raw_text: rawText,
    venue_id: venueId,
    event_date: eventDate,
    time_slot: timeSlot,
    headcount,
    budget_amount: budgetAmount,
  };
}

// ---------------------------------------------------------------------------
// Backend state -> frontend approval records
// ---------------------------------------------------------------------------

function parseCitation(citation, index) {
  if (citation && typeof citation === 'object') return citation;
  const text = String(citation);
  const match = text.match(/^\[([^\]]+)\]\s*([\s\S]*)$/);
  return match
    ? { title: match[1], description: match[2] || match[1] }
    : { title: `Policy reference ${index + 1}`, description: text };
}

function getRowMeta(row) {
  const meta = row?.metadata ?? row?.detail ?? {};
  if (typeof meta === 'string') {
    try {
      return JSON.parse(meta);
    } catch {
      return {};
    }
  }
  return meta || {};
}

function getRowTime(row) {
  const value = new Date(row?.created_at || row?.timestamp || 0).getTime();
  return Number.isFinite(value) ? value : 0;
}

function getRowEvent(row) {
  return row?.message || row?.event;
}

function toApproval(item, extra = {}) {
  const req = item.request || {};
  const requiredRole = item.required_approver || 'HOD';
  const clauses = Array.isArray(item.cited_clauses) ? item.cited_clauses : [];
  const id = item.thread_id || req.request_id;

  return {
    ...item,
    id,
    request_id: id,
    thread_id: id,
    request: req.raw_text || req.event_title || 'Institutional Request',
    requestDetails: req,
    plan: item.plan,
    plan_canonical: item.plan_canonical,
    plan_hash: item.plan_hash,
    status: 'pending',
    requiredRole,
    required_approver: requiredRole,
    currentApprover: requiredRole,
    approvalPolicy: {
      policyName: 'Policy-gated approval',
      minimumAuthority: requiredRole,
      initialAuthority: requiredRole,
    },
    requesterId: req.requester_id || 'DEMO001',
    requesterRole: req.requester_role || 'Student',
    approvalHistory: [],
    title: req.event_title || 'Institutional Request',
    description: req.raw_text || req.event_title || '',
    department: req.department || 'CSE',
    venue: req.venue_id || '',
    eventDate: req.event_date || '',
    timeSlot: req.time_slot || '',
    headcount: req.headcount || 0,
    budget: req.budget_amount || 0,
    reason: clauses.length > 0 ? String(clauses[0]) : 'Escalated for HITL authorization',
    citedClauses: clauses,
    citations: clauses.map(parseCitation),
    createdAt: item.created_at || new Date().toISOString(),
    updatedAt: item.plan_hash || id,
    ...extra,
  };
}

// Rebuild finished (approved / rejected) approvals + history from audit logs.
function buildDecidedApprovals(auditLogs, pendingIds) {
  const byRequest = new Map();

  for (const row of auditLogs) {
    if (!row?.request_id) continue;
    if (!byRequest.has(row.request_id)) byRequest.set(row.request_id, []);
    byRequest.get(row.request_id).push(row);
  }

  const decided = [];

  for (const [id, rows] of byRequest) {
    if (pendingIds.has(id)) continue;

    const sorted = rows.slice().sort((a, b) => getRowTime(a) - getRowTime(b));
    const hitlRow = sorted.find((r) => getRowEvent(r) === 'hitl_required');
    if (!hitlRow) continue;

    const decisionRow = sorted
      .slice()
      .reverse()
      .find(
        (r) =>
          getRowEvent(r) === 'workflow_committed' ||
          (getRowEvent(r) === 'saga_rollback_completed' &&
            getRowMeta(r).reason === 'hitl_rejected')
      );
    if (!decisionRow) continue;

    const meta = getRowMeta(decisionRow);
    const approved = getRowEvent(decisionRow) === 'workflow_committed';
    const decidedAt = new Date(getRowTime(decisionRow) || Date.now()).toISOString();
    const actor = meta.actor || 'Unknown';

    decided.push(
      toApproval(
        {
          ...getRowMeta(hitlRow),
          thread_id: id,
          created_at: new Date(getRowTime(hitlRow) || Date.now()).toISOString(),
        },
        {
          status: approved ? 'approved' : 'rejected',
          reviewedBy: actor,
          reviewerId: actor,
          reviewedAt: decidedAt,
          reason: meta.comment || '',
          updatedAt: decidedAt,
          approvalHistory: [
            {
              role: actor,
              reviewerId: actor,
              action: approved ? 'approved' : 'rejected',
              reason: meta.comment || '',
              timestamp: decidedAt,
            },
          ],
        }
      )
    );
  }

  return decided;
}

function adaptBackendState(state) {
  const pendingHitl = Array.isArray(state?.pending_hitl) ? state.pending_hitl : [];
  const bookings = Array.isArray(state?.bookings) ? state.bookings : [];
  const budgets = Array.isArray(state?.budgets) ? state.budgets : [];
  const auditLogs = Array.isArray(state?.audit_logs) ? state.audit_logs : [];
  const venues = Array.isArray(state?.venues) ? state.venues : [];

  if (Array.isArray(state?.pending_errors) && state.pending_errors.length > 0) {
    console.error('Backend failed to load some approvals:', state.pending_errors);
  }

  const pending = pendingHitl.map((item) => toApproval(item));
  const decided = buildDecidedApprovals(
    auditLogs,
    new Set(pending.map((p) => p.id))
  );
  const approvals = [...pending, ...decided];

  const uniqueRequests = new Set([
    ...bookings.map((b) => b.request_id),
    ...approvals.map((a) => a.id),
  ]).size;

  return {
    workflow: {
      totalRequests: uniqueRequests,
      status: pending.length > 0 ? 'pending' : 'idle',
    },
    venues,
    bookings,
    budgets,
    pending_hitl: pendingHitl,
    audit_logs: auditLogs,
    approvals,
    auditLogs,
    workflows: approvals,
    transactions: bookings,
  };
}

function adaptBackendEvent(raw) {
  const status = String(raw.status || '').toUpperCase();
  const eventName = String(raw.event || '').toLowerCase();
  const detail = raw.detail && typeof raw.detail === 'object' ? raw.detail : {};
  const req = detail.request && typeof detail.request === 'object' ? detail.request : {};

  let type = 'workflow.updated';
  if (status === 'HITL_REQUIRED' || eventName.includes('hitl') || eventName.includes('interrupt')) {
    type = 'approval.required';
  } else if (status === 'COMPLETED' || status === 'APPROVED_AND_COMMITTED') {
    type = 'workflow.completed';
  } else if (status === 'FAILED' || status === 'ROLLED_BACK') {
    type = 'workflow.failed';
  } else if (raw.node) {
    type = 'node.updated';
  }

  const requiredRole = detail.required_approver || detail.requiredRole || 'HOD';
  const id = raw.thread_id || req.request_id;
  const clauses = Array.isArray(detail.cited_clauses) ? detail.cited_clauses : [];

  const normalizedData = {
    ...detail,
    id,
    request_id: id,
    thread_id: id,
    request:
      typeof detail.request === 'string'
        ? detail.request
        : req.raw_text || req.event_title || detail.title || 'Institutional Request',
    requestDetails: req,
    node: raw.node,
    event: raw.event,
    status: type === 'approval.required' ? 'pending' : status.toLowerCase(),
    plan: detail.plan,
    plan_canonical: detail.plan_canonical,
    plan_hash: detail.plan_hash,
    requiredRole,
    required_approver: requiredRole,
    currentApprover: requiredRole,
    approvalPolicy: {
      policyName: 'Policy-gated approval',
      minimumAuthority: requiredRole,
      initialAuthority: requiredRole,
    },
    citedClauses: clauses,
    citations: clauses.map(parseCitation),
    requesterId: req.requester_id || detail.requesterId || 'DEMO001',
    requesterRole: req.requester_role || detail.requesterRole || 'Student',
    approvalHistory: Array.isArray(detail.approvalHistory) ? detail.approvalHistory : [],
    title: req.event_title || detail.title || 'Institutional Request',
    description: req.raw_text || detail.description || '',
    updatedAt: detail.plan_hash || id,
    timestamp: raw.timestamp,
  };

  return {
    ...raw,
    id: raw.id || `${id || 'sys'}-${raw.node || 'step'}-${raw.timestamp || Date.now()}`,
    type,
    workflowId: id,
    data: normalizedData,
  };
}

async function httpRequest(
  endpoint,
  { method = 'GET', body, headers = {}, timeout = API_CONFIG.timeout } = {}
) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    const contentType = response.headers.get('content-type') || '';
    let data = null;

    if (response.status !== 204) {
      data = contentType.includes('application/json')
        ? await response.json()
        : await response.text();
    }

    if (!response.ok) {
      const detail = data?.detail || data?.message;
      let message;

      if (typeof detail === 'string') {
        message = detail;
      } else if (Array.isArray(detail)) {
        message = detail
          .map((item) => item.msg || item.message || 'Validation error')
          .join(', ');
      } else if (typeof data === 'string' && data) {
        message = data;
      } else {
        message = `Request failed with status ${response.status}.`;
      }

      throw new ApiError(message, response.status, data);
    }

    return data;
  } catch (error) {
    if (error instanceof ApiError) throw error;

    if (error.name === 'AbortError') {
      throw new ApiError(
        'Request timed out. Check the workflow status before retrying.',
        408
      );
    }

    throw new ApiError('Unable to communicate with the backend.', 0, error.message);
  } finally {
    clearTimeout(timeoutId);
  }
}

export function isDemoMode() {
  return DEMO_MODE;
}

export async function getSnapshot() {
  if (DEMO_MODE) {
    return demoBackend.getSnapshot();
  }
  const state = await httpRequest(ENDPOINTS.state);
  return adaptBackendState(state);
}

export async function submitRequest(payload) {
  if (typeof payload?.request !== 'string' || !payload.request.trim()) {
    throw new ApiError('Please enter a valid request.', 400);
  }

  if (DEMO_MODE) {
    return demoBackend.submitRequest(payload);
  }

  const body = parseFreeTextToRequestBody(payload);
  return httpRequest(ENDPOINTS.requests, {
    method: 'POST',
    headers: { 'X-Demo-Role': body.requester_role },
    body,
  });
}

function validateDecisionPayload(decision) {
  const id = decision?.id || decision?.request_id || decision?.thread_id;
  if (!id || !decision?.plan_hash) {
    throw new ApiError('Request ID and plan hash are required.', 400);
  }
  return id;
}

export async function approveRequest(decision) {
  const id = validateDecisionPayload(decision);

  if (DEMO_MODE) {
    return demoBackend.approveRequest(decision);
  }

  const actor = mapToBackendRole(
    decision.actor || decision.role || decision.approverRole || decision.reviewerRole,
    'Dean'
  );

  return httpRequest(ENDPOINTS.approve(id), {
    method: 'POST',
    headers: { 'X-Demo-Role': actor },
    body: {
      plan_hash: decision.plan_hash,
      approved: true,
      comment: decision.comment || decision.reason || 'Approved via Faculty HITL portal',
      actor,
    },
  });
}

export async function forwardRequest(decision) {
  validateDecisionPayload(decision);

  if (DEMO_MODE) {
    return demoBackend.forwardRequest(decision);
  }

  throw new ApiError(
    'Manual forwarding is disabled in autonomous mode. Approve or reject this escalation directly.',
    400
  );
}

export async function rejectRequest(decision) {
  const id = validateDecisionPayload(decision);

  const reason = (decision.reason || decision.comment || '').trim();
  if (!reason) {
    throw new ApiError('Please provide a rejection reason.', 400);
  }

  if (DEMO_MODE) {
    return demoBackend.rejectRequest(decision);
  }

  const actor = mapToBackendRole(
    decision.actor || decision.role || decision.approverRole || decision.reviewerRole,
    'Dean'
  );

  return httpRequest(ENDPOINTS.reject(id), {
    method: 'POST',
    headers: { 'X-Demo-Role': actor },
    body: {
      plan_hash: decision.plan_hash,
      approved: false,
      comment: reason,
      actor,
    },
  });
}

export async function resetDemo() {
  if (DEMO_MODE) {
    return demoBackend.reset();
  }
  return httpRequest(ENDPOINTS.reset, { method: 'POST' });
}

let demoSubscriberCount = 0;

export function subscribeToEvents({
  onEvent,
  onStatusChange = () => {},
  onError = () => {},
  onSyncRequired = () => {},
} = {}) {
  if (typeof onEvent !== 'function') {
    throw new TypeError('An event callback is required.');
  }

  if (DEMO_MODE) {
    let closed = false;
    const handleDemoEvent = (event) => {
      if (closed) return;
      try {
        if (!event || typeof event !== 'object' || !event.type) {
          throw new Error('Invalid demo event payload.');
        }
        onEvent(event);
        if (event.type === 'system.reset') onSyncRequired();
      } catch (error) {
        onError(new ApiError('Unable to process demo event.', 0, error.message));
        onSyncRequired();
      }
    };

    const unsubscribe = demoBackend.subscribe(handleDemoEvent);
    demoSubscriberCount += 1;
    demoBackend.startHeartbeat(15000);
    onStatusChange('demo');

    return () => {
      if (closed) return;
      closed = true;
      unsubscribe();
      demoSubscriberCount = Math.max(0, demoSubscriberCount - 1);
      if (demoSubscriberCount === 0) demoBackend.stopHeartbeat();
    };
  }

  let eventSource = null;
  let closed = false;
  let connectedBefore = false;
  let reconnectTimer = null;
  let reconnectAttempts = 0;
  const receivedIds = new Set();

  const clearReconnectTimer = () => {
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const processEvent = (message) => {
    if (closed) return;

    try {
      const raw = JSON.parse(message.data);
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return;
      }

      const adapted = adaptBackendEvent(raw);
      if (receivedIds.has(adapted.id)) return;

      receivedIds.add(adapted.id);
      if (receivedIds.size > 2000) {
        const oldestId = receivedIds.values().next().value;
        receivedIds.delete(oldestId);
      }

      onEvent(adapted);

      // Refresh Postgres snapshot when a workflow pauses for HITL or finishes
      if (
        adapted.type === 'approval.required' ||
        adapted.type === 'workflow.completed' ||
        adapted.type === 'workflow.failed'
      ) {
        onSyncRequired();
      }
    } catch (error) {
      onError(new ApiError('Unable to process backend event.', 0, error.message));
      onSyncRequired();
    }
  };

  const closeEventSource = () => {
    if (!eventSource) return;
    eventSource.removeEventListener('workflow_event', processEvent);
    eventSource.onopen = null;
    eventSource.onmessage = null;
    eventSource.onerror = null;
    eventSource.close();
    eventSource = null;
  };

  const scheduleReconnect = () => {
    if (closed || reconnectTimer !== null) return;
    const delay = Math.min(
      API_CONFIG.reconnectDelay * Math.pow(2, reconnectAttempts),
      API_CONFIG.maxReconnectDelay
    );
    reconnectAttempts += 1;
    onStatusChange('reconnecting');
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      if (!closed) connect();
    }, delay);
  };

  const connect = () => {
    if (closed) return;
    clearReconnectTimer();
    closeEventSource();
    onStatusChange(connectedBefore || reconnectAttempts > 0 ? 'reconnecting' : 'connecting');

    try {
      const source = new EventSource(`${API_BASE_URL}${ENDPOINTS.events}?replay=true`);
      eventSource = source;

      source.onopen = () => {
        if (closed || eventSource !== source) return;
        const shouldSync = connectedBefore || reconnectAttempts > 0;
        reconnectAttempts = 0;
        clearReconnectTimer();
        onStatusChange('connected');
        connectedBefore = true;
        if (shouldSync) {
          receivedIds.clear();
          onSyncRequired();
        }
      };

      // FastAPI emits `event: workflow_event`
      source.addEventListener('workflow_event', processEvent);
      source.onmessage = processEvent;

      source.onerror = () => {
        if (closed || eventSource !== source) return;
        if (source.readyState === EventSource.CLOSED) {
          closeEventSource();
          onStatusChange('disconnected');
          onError(new ApiError('Event stream closed. Reconnecting...'));
          scheduleReconnect();
          return;
        }
        onStatusChange('reconnecting');
      };
    } catch (error) {
      closeEventSource();
      onStatusChange('disconnected');
      onError(new ApiError('Unable to initialize event stream.', 0, error.message));
      scheduleReconnect();
    }
  };

  connect();

  return () => {
    if (closed) return;
    closed = true;
    clearReconnectTimer();
    closeEventSource();
    receivedIds.clear();
  };
}

export const apiClient = Object.freeze({
  isDemoMode,
  getSnapshot,
  submitRequest,
  approveRequest,
  forwardRequest,
  rejectRequest,
  resetDemo,
  subscribeToEvents,
});

export default apiClient;