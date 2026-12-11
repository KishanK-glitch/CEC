import { demoBackend } from '../mocks/demoEvents';

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || '/api'
).replace(/\/+$/, '');

const DEMO_MODE =
  String(
    import.meta.env.VITE_DEMO_MODE ?? 'true'
  ).toLowerCase() === 'true';

const ENDPOINTS = {
  snapshot: '/snapshot',
  requests: '/requests',
  events: '/events',

  approve: (id) =>
    `/requests/${encodeURIComponent(id)}/approve`,

  forward: (id) =>
    `/requests/${encodeURIComponent(id)}/forward`,

  reject: (id) =>
    `/requests/${encodeURIComponent(id)}/reject`,
};

export const API_CONFIG = Object.freeze({
  baseUrl: API_BASE_URL,
  demoMode: DEMO_MODE,
  timeout: 30000,
  reconnectDelay: 1000,
  maxReconnectDelay: 30000,
});

export class ApiError extends Error {
  constructor(
    message,
    status = 0,
    details = null
  ) {
    super(message);

    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

async function httpRequest(
  endpoint,
  {
    method = 'GET',
    body,
    headers = {},
    timeout = API_CONFIG.timeout,
  } = {}
) {
  const controller = new AbortController();

  const timeoutId = setTimeout(
    () => controller.abort(),
    timeout
  );

  try {
    const response = await fetch(
      `${API_BASE_URL}${endpoint}`,
      {
        method,

        headers: {
          Accept: 'application/json',

          ...(body !== undefined
            ? {
                'Content-Type':
                  'application/json',
              }
            : {}),

          ...headers,
        },

        body:
          body !== undefined
            ? JSON.stringify(body)
            : undefined,

        signal: controller.signal,
      }
    );

    const contentType =
      response.headers.get(
        'content-type'
      ) || '';

    let data = null;

    if (response.status !== 204) {
      data = contentType.includes(
        'application/json'
      )
        ? await response.json()
        : await response.text();
    }

    if (!response.ok) {
      const detail =
        data?.detail || data?.message;

      let message;

      if (typeof detail === 'string') {
        message = detail;

      } else if (Array.isArray(detail)) {
        message = detail
          .map(
            (item) =>
              item.msg ||
              item.message ||
              'Validation error'
          )
          .join(', ');

      } else if (
        typeof data === 'string' &&
        data
      ) {
        message = data;

      } else {
        message =
          `Request failed with status ${response.status}.`;
      }

      throw new ApiError(
        message,
        response.status,
        data
      );
    }

    return data;

  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }

    if (error.name === 'AbortError') {
      throw new ApiError(
        'Request timed out. Check the workflow status before retrying.',
        408
      );
    }

    throw new ApiError(
      'Unable to communicate with the backend.',
      0,
      error.message
    );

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

  return httpRequest(
    ENDPOINTS.snapshot
  );
}

export async function submitRequest(
  payload
) {
  if (
    typeof payload?.request !== 'string' ||
    !payload.request.trim()
  ) {
    throw new ApiError(
      'Please enter a valid request.',
      400
    );
  }

  if (DEMO_MODE) {
    return demoBackend.submitRequest(
      payload
    );
  }

  return httpRequest(
    ENDPOINTS.requests,
    {
      method: 'POST',
      body: payload,
    }
  );
}

function validateDecisionPayload(
  decision
) {
  if (
    !decision?.id ||
    !decision?.plan_hash
  ) {
    throw new ApiError(
      'Request ID and plan hash are required.',
      400
    );
  }
}

export async function approveRequest(
  decision
) {
  validateDecisionPayload(
    decision
  );

  if (DEMO_MODE) {
    return demoBackend.approveRequest(
      decision
    );
  }

  return httpRequest(
    ENDPOINTS.approve(decision.id),
    {
      method: 'POST',
      body: decision,
    }
  );
}

export async function forwardRequest(
  decision
) {
  validateDecisionPayload(
    decision
  );

  if (DEMO_MODE) {
    return demoBackend.forwardRequest(
      decision
    );
  }

  return httpRequest(
    ENDPOINTS.forward(decision.id),
    {
      method: 'POST',
      body: decision,
    }
  );
}

export async function rejectRequest(
  decision
) {
  validateDecisionPayload(
    decision
  );

  if (
    typeof decision.reason !== 'string' ||
    !decision.reason.trim()
  ) {
    throw new ApiError(
      'Please provide a rejection reason.',
      400
    );
  }

  if (DEMO_MODE) {
    return demoBackend.rejectRequest(
      decision
    );
  }

  return httpRequest(
    ENDPOINTS.reject(decision.id),
    {
      method: 'POST',
      body: decision,
    }
  );
}

export async function resetDemo() {
  if (!DEMO_MODE) {
    throw new ApiError(
      'Reset is only available in demo mode.',
      403
    );
  }

  return demoBackend.reset();
}

let demoSubscriberCount = 0;

export function subscribeToEvents({
  onEvent,
  onStatusChange = () => {},
  onError = () => {},
  onSyncRequired = () => {},
} = {}) {
  if (typeof onEvent !== 'function') {
    throw new TypeError(
      'An event callback is required.'
    );
  }

  if (DEMO_MODE) {
    let closed = false;

    const handleDemoEvent = (event) => {
      if (closed) return;

      try {
        if (
          !event ||
          typeof event !== 'object' ||
          !event.type
        ) {
          throw new Error(
            'Invalid demo event payload.'
          );
        }

        onEvent(event);

        if (
          event.type === 'system.reset'
        ) {
          onSyncRequired();
        }

      } catch (error) {
        onError(
          new ApiError(
            'Unable to process demo event.',
            0,
            error.message
          )
        );

        onSyncRequired();
      }
    };

    const unsubscribe =
      demoBackend.subscribe(
        handleDemoEvent
      );

    demoSubscriberCount += 1;

    demoBackend.startHeartbeat(
      15000
    );

    onStatusChange('demo');

    return () => {
      if (closed) return;

      closed = true;

      unsubscribe();

      demoSubscriberCount = Math.max(
        0,
        demoSubscriberCount - 1
      );

      if (demoSubscriberCount === 0) {
        demoBackend.stopHeartbeat();
      }
    };
  }

  let eventSource = null;

  let closed = false;

  let connectedBefore = false;

  let reconnectTimer = null;

  let reconnectAttempts = 0;

  let lastEventId = null;

  const receivedIds = new Set();

  const eventTypes = [
    'workflow.created',
    'workflow.updated',
    'workflow.completed',
    'workflow.failed',

    'node.updated',

    'policy.violation',
    'resource.conflict',

    'replan.started',
    'replan.completed',

    'approval.required',
    'approval.approved',
    'approval.forwarded',
    'approval.rejected',

    'booking.created',
    'budget.updated',
    'transaction.created',

    'audit.created',

    'system.reset',
    'heartbeat',
  ];

  const clearReconnectTimer = () => {
    if (reconnectTimer !== null) {
      clearTimeout(
        reconnectTimer
      );

      reconnectTimer = null;
    }
  };

  const processEvent = (message) => {
    if (closed) return;

    try {
      const event = JSON.parse(
        message.data
      );

      if (
        !event ||
        typeof event !== 'object' ||
        Array.isArray(event)
      ) {
        throw new Error(
          'Invalid event payload.'
        );
      }

      const type =
        event.type ||
        (
          message.type !== 'message'
            ? message.type
            : null
        );

      if (!type) {
        throw new Error(
          'Event type is missing.'
        );
      }

      const eventId =
        event.id ||
        message.lastEventId ||
        null;

      if (
        eventId &&
        receivedIds.has(eventId)
      ) {
        return;
      }

      onEvent({
        ...event,
        id: eventId,
        type,
      });

      if (eventId) {
        receivedIds.add(
          eventId
        );

        lastEventId = eventId;

        if (receivedIds.size > 2000) {
          const oldestId =
            receivedIds.values().next().value;

          receivedIds.delete(
            oldestId
          );
        }
      }

      if (type === 'system.reset') {
        receivedIds.clear();

        lastEventId = null;

        onSyncRequired();
      }

    } catch (error) {
      onError(
        new ApiError(
          'Unable to process backend event.',
          0,
          error.message
        )
      );

      onSyncRequired();
    }
  };

  const closeEventSource = () => {
    if (!eventSource) return;

    eventTypes.forEach((type) => {
      eventSource.removeEventListener(
        type,
        processEvent
      );
    });

    eventSource.onopen = null;
    eventSource.onmessage = null;
    eventSource.onerror = null;

    eventSource.close();

    eventSource = null;
  };

  const scheduleReconnect = () => {
    if (
      closed ||
      reconnectTimer !== null
    ) {
      return;
    }

    const reconnectDelay = Math.min(
      API_CONFIG.reconnectDelay *
        Math.pow(
          2,
          reconnectAttempts
        ),

      API_CONFIG.maxReconnectDelay
    );

    reconnectAttempts += 1;

    onStatusChange(
      'reconnecting'
    );

    reconnectTimer = setTimeout(
      () => {
        reconnectTimer = null;

        if (!closed) {
          connect();
        }
      },
      reconnectDelay
    );
  };

  const connect = () => {
    if (closed) return;

    clearReconnectTimer();

    closeEventSource();

    onStatusChange(
      connectedBefore ||
      reconnectAttempts > 0
        ? 'reconnecting'
        : 'connecting'
    );

    try {
      const eventsUrl =
        `${API_BASE_URL}${ENDPOINTS.events}`;

      const source = new EventSource(
        eventsUrl
      );

      eventSource = source;

      source.onopen = () => {
        if (
          closed ||
          eventSource !== source
        ) {
          return;
        }

        const shouldSynchronize =
          connectedBefore ||
          reconnectAttempts > 0;

        reconnectAttempts = 0;

        clearReconnectTimer();

        onStatusChange(
          'connected'
        );

        connectedBefore = true;

        if (shouldSynchronize) {
          receivedIds.clear();

          lastEventId = null;

          onSyncRequired();
        }
      };

      source.onmessage =
        processEvent;

      eventTypes.forEach((type) => {
        source.addEventListener(
          type,
          processEvent
        );
      });

      source.onerror = () => {
        if (
          closed ||
          eventSource !== source
        ) {
          return;
        }

        const permanentlyClosed =
          source.readyState ===
          EventSource.CLOSED;

        if (permanentlyClosed) {
          closeEventSource();

          onStatusChange(
            'disconnected'
          );

          onError(
            new ApiError(
              'Event stream connection closed. Attempting to reconnect.'
            )
          );

          scheduleReconnect();

          return;
        }

        onStatusChange(
          'reconnecting'
        );

        onError(
          new ApiError(
            'Event stream interrupted. Reconnecting...'
          )
        );
      };

    } catch (error) {
      closeEventSource();

      onStatusChange(
        'disconnected'
      );

      onError(
        new ApiError(
          'Unable to initialize event stream.',
          0,
          error.message
        )
      );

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

    lastEventId = null;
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