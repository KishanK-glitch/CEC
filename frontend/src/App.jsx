import { useState, useEffect, useRef } from 'react';
import {
  canSubmitRequest,
  canViewAudit,
  canReviewRequests,
  canReviewApproval,
  getApprovalPermissions,
  filterVisibleApprovals,
  getPendingApprovalCount,
  canResetDemo,
} from './auth/permissions';
import RequestForm from './components/RequestForm';
import HitlQueue from './components/HitlQueue';
import LiveAuditDb from './components/LiveAuditDb';
import LiveActivity from './components/LiveActivity';
import ThemeToggle from './components/ThemeToggle';
import UserMenu from './components/UserMenu';

import { useAuth } from './auth/AuthContext';
import useTheme from './hooks/useTheme';
import apiClient from './api/client';

import {
  Workflow,
  LayoutDashboard,
  FilePlus,
  ShieldCheck,
  Database,
  Layers,
  Clock,
  CheckCircle2,
  XCircle,
  ChevronRight,
  Menu,
  X,
  RefreshCw,
  WifiOff,
  ArrowUpRight,
  RotateCcw,
  Activity,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';

const REQUEST_ROLES = [
  'Student',
  'TG',
  'CA',
  'HOD',
  'Dean',
];

const AUDIT_ROLES = [
  'TG',
  'CA',
  'HOD',
  'Dean',
  'Principal',
  'Admin',
];

const navigation = [
  {
    id: 'overview',
    label: 'Overview',
    icon: LayoutDashboard,
  },
  {
    id: 'request',
    label: 'New Request',
    icon: FilePlus,
  },
  {
    id: 'approvals',
    label: 'Approvals',
    icon: ShieldCheck,
  },
  {
    id: 'activity',
    label: 'Live Activity',
    icon: Activity,
  },
  {
    id: 'audit',
    label: 'Audit Logs',
    icon: Database,
  },
];

const pageDetails = {
  overview: {
    title: 'Overview',
    description:
      'Monitor and manage institutional workflows from a single workspace.',
  },
  request: {
    title: 'New Request',
    description:
      'Submit an institutional request with supporting documents for review and authorization.',
  },
  approvals: {
    title: 'Approvals',
    description:
      'Review institutional requests and manage human authorization.',
  },
  activity: {
    title: 'Live Activity',
    description:
      'Monitor workflow events, decisions and system activity in real time.',
  },
  audit: {
    title: 'Audit Logs',
    description:
      'Inspect resource bookings, financial transactions and system activity.',
  },
};

const stats = [
  {
    label: 'Total requests',
    icon: Layers,
    description: 'All submitted workflows',
    color: 'text-muted',
  },
  {
    label: 'Pending approvals',
    icon: Clock,
    description: 'Awaiting authorization',
    color: 'text-warning',
  },
  {
    label: 'Completed',
    icon: CheckCircle2,
    description: 'Successfully executed',
    color: 'text-success',
  },
  {
    label: 'Failed / Rejected',
    icon: XCircle,
    description: 'Blocked or rejected',
    color: 'text-danger',
  },
];

const demoMode = apiClient.isDemoMode();

const initialSnapshot = {
  isDemo: demoMode,
  isConnected: false,
  isExecuting: false,

  workflow: {
    requestId: null,
    status: 'idle',
    message: demoMode
      ? 'Demo mode — no real transactions'
      : 'Connecting to backend...',
    nodeStatuses: {},
    isReplanning: false,
    totalRequests: 0,
    completedRequests: 0,
    failedRequests: 0,
  },

  approvals: [],
  bookings: [],
  budgets: [],
  transactions: [],
  auditLogs: [],
};

const connectionConfig = {
  demo: {
    label: 'Demo mode',
    dot: 'bg-warning',
    text: 'text-warning',
  },
  connected: {
    label: 'Connected',
    dot: 'bg-success',
    text: 'text-success',
  },
  connecting: {
    label: 'Connecting',
    dot: 'bg-muted',
    text: 'text-muted',
  },
  reconnecting: {
    label: 'Reconnecting',
    dot: 'bg-warning',
    text: 'text-warning',
  },
  disconnected: {
    label: 'Disconnected',
    dot: 'bg-danger',
    text: 'text-danger',
  },
};

function normalizeSnapshot(data) {
  if (!data || typeof data !== 'object') {
    throw new Error('Invalid backend snapshot.');
  }

  return {
    ...initialSnapshot,
    ...data,

    workflow: {
      ...initialSnapshot.workflow,
      ...data.workflow,
    },

    approvals: Array.isArray(data.approvals)
      ? data.approvals
      : [],

    bookings: Array.isArray(data.bookings)
      ? data.bookings
      : [],

    budgets: Array.isArray(data.budgets)
      ? data.budgets
      : [],

    transactions: Array.isArray(data.transactions)
      ? data.transactions
      : [],

    auditLogs: Array.isArray(data.auditLogs)
      ? data.auditLogs
      : [],
  };
}

function upsertRecord(records, record) {
  if (!record?.id) return records;

  const exists = records.some(
    (item) => item.id === record.id
  );

  if (exists) {
    return records.map((item) =>
      item.id === record.id
        ? { ...item, ...record }
        : item
    );
  }

  return [record, ...records];
}

function applyEvent(previous, event) {
  const data = event.data || {};

  switch (event.type) {
    case 'system.reset':
      return normalizeSnapshot(data);

    case 'workflow.created':
      return {
        ...previous,
        workflow: {
          ...previous.workflow,
          requestId: data.id || event.requestId,
        },
      };

    case 'workflow.updated': {
      const { isExecuting, ...changes } = data;

      return {
        ...previous,
        isExecuting:
          isExecuting ?? previous.isExecuting,
        workflow: {
          ...previous.workflow,
          ...changes,
        },
      };
    }

    case 'node.updated':
      return {
        ...previous,
        workflow: {
          ...previous.workflow,
          nodeStatuses: {
            ...previous.workflow.nodeStatuses,
            [data.nodeId]: data.status,
          },
        },
      };

    case 'replan.started':
      return {
        ...previous,
        workflow: {
          ...previous.workflow,
          isReplanning: true,
        },
      };

    case 'replan.completed':
      return {
        ...previous,
        workflow: {
          ...previous.workflow,
          isReplanning: false,
        },
      };

    case 'approval.required':
    case 'approval.approved':
    case 'approval.forwarded':
    case 'approval.rejected':
      return {
        ...previous,
        approvals: upsertRecord(
          previous.approvals,
          data
        ),
      };

    case 'booking.created':
      return {
        ...previous,
        bookings: upsertRecord(
          previous.bookings,
          data
        ),
      };

    case 'budget.updated':
      return {
        ...previous,
        budgets: upsertRecord(
          previous.budgets,
          data
        ),
      };

    case 'transaction.created':
      return {
        ...previous,
        transactions: upsertRecord(
          previous.transactions,
          data
        ),
      };

    case 'audit.created':
      return {
        ...previous,
        auditLogs: upsertRecord(
          previous.auditLogs,
          data
        ),
      };

    default:
      return previous;
  }
}

function StatCard({
  label,
  value,
  icon: Icon,
  description,
  color,
}) {
  return (
    <div className="panel p-5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-muted">
          {label}
        </span>

        <Icon
          size={17}
          strokeWidth={1.7}
          className={color}
        />
      </div>

      <div className="mt-4 text-3xl font-semibold tracking-tight tabular-nums">
        {value}
      </div>

      <p className="mt-2 text-xs text-muted">
        {description}
      </p>
    </div>
  );
}

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const { user, role } = useAuth();

  const [activePage, setActivePage] =
    useState('overview');

  const [sidebarOpen, setSidebarOpen] =
    useState(false);

  const [sidebarCollapsed, setSidebarCollapsed] =
    useState(false);

  const [snapshot, setSnapshot] =
    useState(initialSnapshot);

  const [connectionStatus, setConnectionStatus] =
    useState(demoMode ? 'demo' : 'connecting');

  const [connectionError, setConnectionError] =
    useState('');

  const [lastEventTime, setLastEventTime] =
    useState(null);

  const [isSyncing, setIsSyncing] =
    useState(true);

  const [actionBusy, setActionBusy] =
    useState(false);

  const mounted = useRef(false);
  const actionLock = useRef(false);
  const syncHandler = useRef(null);

  useEffect(() => {
    mounted.current = true;

    let disposed = false;
    let syncing = false;
    let syncAgain = false;
    let bufferedEvents = [];

    const synchronize = async () => {
      if (disposed) return;

      if (syncing) {
        syncAgain = true;
        return;
      }

      syncing = true;
      setIsSyncing(true);

      try {
        do {
          syncAgain = false;
          bufferedEvents = [];

          const data =
            await apiClient.getSnapshot();

          if (disposed) return;

          let nextSnapshot =
            normalizeSnapshot(data);

          bufferedEvents.forEach((event) => {
            nextSnapshot = applyEvent(
              nextSnapshot,
              event
            );
          });

          bufferedEvents = [];

          setSnapshot(nextSnapshot);
          setConnectionError('');

        } while (syncAgain && !disposed);

      } catch (error) {
        if (!disposed) {
          setConnectionError(
            error.message ||
              'Unable to synchronize backend.'
          );
        }
      } finally {
        if (!disposed) {
          const remainingEvents =
            bufferedEvents.slice();

          bufferedEvents = [];

          if (remainingEvents.length > 0) {
            setSnapshot((previous) =>
              remainingEvents.reduce(
                applyEvent,
                previous
              )
            );
          }

          syncing = false;
          setIsSyncing(false);
        }
      }
    };

    syncHandler.current = synchronize;

    const unsubscribe =
      apiClient.subscribeToEvents({
        onEvent: (event) => {
          if (disposed) return;

          setLastEventTime(
            event.timestamp ||
              new Date().toISOString()
          );

          if (event.type === 'heartbeat') {
            return;
          }

          if (syncing) {
            bufferedEvents.push(event);
            return;
          }

          setSnapshot((previous) =>
            applyEvent(previous, event)
          );
        },

        onStatusChange: (status) => {
          if (disposed) return;

          setConnectionStatus(status);

          if (
            status === 'connected' ||
            status === 'demo'
          ) {
            setConnectionError('');
            synchronize();
          }
        },

        onError: (error) => {
          if (!disposed) {
            setConnectionError(
              error.message ||
                'Backend connection interrupted.'
            );
          }
        },

        onSyncRequired: () => {
          synchronize();
        },
      });

    synchronize();

    return () => {
      disposed = true;
      mounted.current = false;
      syncHandler.current = null;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!sidebarOpen) return;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setSidebarOpen(false);
      }
    };

    window.addEventListener(
      'keydown',
      handleKeyDown
    );

    return () => {
      window.removeEventListener(
        'keydown',
        handleKeyDown
      );
    };
  }, [sidebarOpen]);

  const workflow = snapshot.workflow;
  const approvals = snapshot.approvals;
  const bookings = snapshot.bookings;
  const budgets = snapshot.budgets;
  const transactions = snapshot.transactions;
  const auditLogs = snapshot.auditLogs;

  const nodeStatuses =
    workflow.nodeStatuses || {};

  const isExecuting =
    snapshot.isExecuting || actionBusy;

  const isStudent = role === 'Student';

  const canSubmitRequest =
    REQUEST_ROLES.includes(role);

  const canViewAudit =
    AUDIT_ROLES.includes(role);

  const visibleNavigation = navigation.filter(
    (item) => {
      if (item.id === 'request') {
        return canSubmitRequest;
      }

      if (item.id === 'audit') {
        return canViewAudit;
      }

      return true;
    }
  );

  const pendingCount = approvals.filter(
    (item) => item.status === 'pending'
  ).length;

  const statValues = [
    workflow.totalRequests || 0,
    pendingCount,
    workflow.completedRequests || 0,
    workflow.failedRequests || 0,
  ];

  const currentPage =
    pageDetails[activePage] ||
    pageDetails.overview;

  const connection =
    connectionConfig[connectionStatus] ||
    connectionConfig.disconnected;

  const isConnected =
    connectionStatus === 'connected';

  const canCommunicate =
    demoMode || isConnected;

  const userInitials =
    user?.name
      ?.split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((word) =>
        word[0].toUpperCase()
      )
      .join('') || 'U';

  const navigateTo = (page) => {
    const allowed = visibleNavigation.some(
      (item) => item.id === page
    );

    if (!allowed) {
      setActivePage('overview');
      setSidebarOpen(false);
      return;
    }

    setActivePage(page);
    setSidebarOpen(false);

    window.scrollTo({
      top: 0,
      behavior: 'auto',
    });
  };

  const runAction = async (action) => {
    if (actionLock.current) {
      throw new Error(
        'Another operation is already running.'
      );
    }

    if (!canCommunicate) {
      throw new Error(
        'Backend is not connected.'
      );
    }

    if (isSyncing) {
      throw new Error(
        'Please wait for synchronization.'
      );
    }

    actionLock.current = true;
    setActionBusy(true);

    try {
      const result = await action();

      if (mounted.current) {
        await syncHandler.current?.();
      }

      return result;

    } catch (error) {
      if (mounted.current) {
        await syncHandler.current?.();
      }

      throw error;

    } finally {
      actionLock.current = false;

      if (mounted.current) {
        setActionBusy(false);
      }
    }
  };

  const handleRequestSubmit = async (payload) => {
    if (!canSubmitRequest) {
      throw new Error(
        'Your institutional role cannot submit requests.'
      );
    }

    if (!payload.request?.trim()) {
      throw new Error(
        'Please enter a valid request description.'
      );
    }

    if (snapshot.isExecuting) {
      throw new Error(
        'A workflow is already running.'
      );
    }

    if (pendingCount > 0) {
      throw new Error(
        'A workflow is awaiting human approval.'
      );
    }

    const attachments = Array.isArray(
      payload.attachments
    )
      ? payload.attachments
      : [];

    if (attachments.length > 0 && !demoMode) {
      throw new Error(
        'Document upload is not connected to the backend yet.'
      );
    }

    return runAction(() =>
      apiClient.submitRequest({
      ...payload,
      request: payload.request.trim(),
      scenario: null,
      role: user.role,
      requesterId: user.id,
      attachments,
      })
    );
  };

 const validateDecision = (decision, action) => {
  if (
    !user?.id ||
    decision.role !== user.role ||
    decision.reviewerId !== user.id
  ) {
    throw new Error('Reviewer identity mismatch.');
  }

  const item = approvals.find(
    (approval) => approval.id === decision.id
  );

  if (!item || item.status !== 'pending') {
    throw new Error(
      'This approval request is no longer pending.'
    );
  }

  if (item.plan_hash !== decision.plan_hash) {
    throw new Error('Plan hash mismatch.');
  }

  const permissions = getApprovalPermissions(
    role,
    item,
    user.id
  );

  if (!permissions[action]) {
    throw new Error(
      'You are not authorized to perform this action.'
    );
  }
};

const handleApprove = async (decision) => {
  validateDecision(decision, 'approve');

  return runAction(() =>
    apiClient.approveRequest({
      ...decision,
      role: user.role,
      reviewerId: user.id,
    })
  );
};

const handleForward = async (decision) => {
  validateDecision(decision, 'forward');

  return runAction(() =>
    apiClient.forwardRequest({
      id: decision.id,
      plan_hash: decision.plan_hash,
      role: user.role,
      reviewerId: user.id,
      reason: decision.reason || '',
    })
  );
};

const handleReject = async (decision) => {
  validateDecision(decision, 'reject');

  if (!decision.reason?.trim()) {
    throw new Error(
      'Please provide a rejection reason.'
    );
  }

  return runAction(() =>
    apiClient.rejectRequest({
      ...decision,
      role: user.role,
      reviewerId: user.id,
    })
  );
};

  const resetWorkflow = async () => {
if (isExecuting || !demoMode || !canResetDemo(role)) {
  return;
}

    const confirmed = window.confirm(
      'Reset all simulated workflows and audit records?'
    );

    if (!confirmed) return;

    try {
      await runAction(() =>
        apiClient.resetDemo()
      );
    } catch (error) {
      setConnectionError(
        error.message ||
          'Unable to reset demo.'
      );
    }
  };

  const renderAuditDatabase = () => {
    if (!canViewAudit) return null;

    return (
      <LiveAuditDb
        bookings={bookings}
        budgets={budgets}
        transactions={transactions}
        auditLogs={auditLogs}
        isDemo={demoMode}
        isConnected={isConnected}
      />
    );
  };

  const renderRequestForm = () => {
    if (!canSubmitRequest) return null;

    return (
      <RequestForm
        role={role}
        onSubmit={handleRequestSubmit}
      />
    );
  };

  const renderContent = () => {
    switch (activePage) {
      case 'request':
        return renderRequestForm();

      case 'approvals':
        return (
          <HitlQueue
  role={role}
  approvals={approvals}
  onApprove={handleApprove}
  onForward={handleForward}
  onReject={handleReject}
/>
        );

      case 'activity':
        return (
          <LiveActivity
            auditLogs={auditLogs}
            isDemo={demoMode}
            isConnected={isConnected}
          />
        );

      case 'audit':
        return renderAuditDatabase();

      default:
        return (
          <div className="space-y-6">

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {stats.map((stat, index) => (
                <StatCard
                  key={stat.label}
                  {...stat}
                  value={statValues[index]}
                />
              ))}
            </div>

            {pendingCount > 0 && (
              <div className="panel flex flex-wrap items-center justify-between gap-4 p-4">

                <div className="flex items-center gap-3">

                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-warning/10 text-warning">
                    <Clock size={19} />
                  </div>

                  <div>
                    <p className="text-sm font-medium">
                      Authorization required
                    </p>

                    <p className="mt-1 text-xs text-muted">
                      {pendingCount}{' '}
                      {pendingCount === 1
                        ? 'workflow is'
                        : 'workflows are'}{' '}
                      awaiting human approval.
                    </p>
                  </div>

                </div>

                <button
                  type="button"
                  onClick={() =>
                    navigateTo('approvals')
                  }
                  className="btn-secondary"
                >
                  {isStudent
                    ? 'View requests'
                    : 'Review requests'}

                  <ArrowUpRight size={15} />
                </button>

              </div>
            )}

            {canSubmitRequest && (
              <div className="min-w-0">
                {renderRequestForm()}
              </div>
            )}

            <LiveActivity
              auditLogs={auditLogs}
              isDemo={demoMode}
              isConnected={isConnected}
              compact={true}
              onViewAll={() =>
                navigateTo('activity')
              }
            />

            {canViewAudit && renderAuditDatabase()}

          </div>
        );
    }
  };

  const workflowMessageColor =
    isExecuting
      ? 'text-foreground'
      : nodeStatuses.approval === 'pending'
        ? 'text-warning'
        : nodeStatuses.executor === 'completed'
          ? 'text-success'
          : Object.values(nodeStatuses).includes('failed')
            ? 'text-danger'
            : 'text-muted';

  return (
    <div className="min-h-screen bg-background text-foreground">

      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        id="workspace-sidebar"
        className={`
          fixed inset-y-0 left-0 z-40
          flex w-64 flex-col
          border-r border-line bg-surface
          transition-[width,transform]
          duration-200

          ${
            sidebarOpen
              ? 'translate-x-0'
              : '-translate-x-full'
          }

          lg:translate-x-0

          ${
            sidebarCollapsed
              ? 'lg:w-[72px]'
              : 'lg:w-64'
          }
        `}
      >

        <div className="flex h-16 shrink-0 items-center gap-3 border-b border-line px-4">

          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Workflow size={20} strokeWidth={1.8} />
          </div>

          <div
            className={
              sidebarCollapsed
                ? 'min-w-0 lg:hidden'
                : 'min-w-0'
            }
          >
            <h1 className="text-sm font-semibold tracking-tight">
              Autonomous
            </h1>

            <p className="text-[11px] text-muted">
              Institutional workflows
            </p>
          </div>

          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
            className="ml-auto text-muted lg:hidden"
          >
            <X size={20} />
          </button>

        </div>

        <nav className="flex-1 overflow-y-auto p-3">

          <p
            className={`
              px-3 pb-3 pt-4 text-[11px]
              font-medium uppercase tracking-wider
              text-muted
              ${sidebarCollapsed ? 'lg:hidden' : ''}
            `}
          >
            Workspace
          </p>

          <div className="space-y-1">

            {visibleNavigation.map((item) => {
              const Icon = item.icon;
              const isActive = activePage === item.id;

              return (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => navigateTo(item.id)}
                  title={item.label}
                  aria-label={item.label}
                  aria-current={
                    isActive ? 'page' : undefined
                  }
                  className={`
                    relative flex w-full items-center
                    gap-3 rounded-lg px-3 py-2.5
                    text-sm transition-colors

                    ${
                      isActive
                        ? 'bg-subtle font-medium text-foreground'
                        : 'text-muted hover:bg-subtle hover:text-foreground'
                    }

                    ${
                      sidebarCollapsed
                        ? 'lg:justify-center lg:px-0'
                        : ''
                    }
                  `}
                >

                  <Icon
                    size={18}
                    strokeWidth={1.7}
                    className="shrink-0"
                  />

                  <span
                    className={`
                      flex-1 text-left
                      ${sidebarCollapsed ? 'lg:hidden' : ''}
                    `}
                  >
                    {item.label}
                  </span>

                  {item.id === 'approvals' &&
                    pendingCount > 0 && (
                      <span
                        className={`
                          rounded-md bg-warning/10
                          px-1.5 py-0.5 text-[11px]
                          text-warning

                          ${
                            sidebarCollapsed
                              ? 'lg:absolute lg:right-0 lg:top-0'
                              : ''
                          }
                        `}
                      >
                        {pendingCount}
                      </span>
                    )}

                </button>
              );
            })}

          </div>
        </nav>

        <div className="border-t border-line p-3">

          <div
            className={`
              rounded-lg border border-line
              bg-background p-3
              ${sidebarCollapsed ? 'lg:hidden' : ''}
            `}
          >

            <div className="flex items-center gap-2">

              <span
                className={`h-2 w-2 rounded-full ${connection.dot}`}
              />

              <span className="text-xs font-medium">
                {connection.label}
              </span>

            </div>

            <p className="mt-2 text-[11px] text-muted">
              {demoMode
                ? 'Simulated event stream'
                : 'Backend event stream'}
            </p>

            {lastEventTime && (
              <p className="mt-1 text-[11px] text-muted">
                Last event:{' '}
                {new Date(lastEventTime).toLocaleTimeString()}
              </p>
            )}

          </div>

          <div
            className={`
              mt-3 flex items-center gap-2 px-2

              ${
                sidebarCollapsed
                  ? 'lg:justify-center lg:px-0'
                  : ''
              }
            `}
          >

            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-subtle text-xs font-semibold">
              {userInitials}
            </div>

            <div
              className={
                sidebarCollapsed
                  ? 'min-w-0 lg:hidden'
                  : 'min-w-0'
              }
            >
              <p className="truncate text-xs font-medium">
                {user?.name || 'Unknown user'}
              </p>

              <p className="mt-0.5 text-[10px] text-muted">
                {role} · {user?.department || 'Institution'}
              </p>
            </div>

          </div>

          <p
            className={`
              mt-4 text-center text-[10px] text-muted
              ${sidebarCollapsed ? 'lg:hidden' : ''}
            `}
          >
            HST01 · Workflow Engine
          </p>

        </div>
      </aside>

      <div
        className={`
          min-w-0 transition-[margin] duration-200

          ${
            sidebarCollapsed
              ? 'lg:ml-[72px]'
              : 'lg:ml-64'
          }
        `}
      >

        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-line bg-surface px-4 sm:px-6">

          <div className="flex min-w-0 items-center gap-3">

            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open sidebar"
              aria-expanded={sidebarOpen}
              aria-controls="workspace-sidebar"
              className="btn-icon lg:hidden"
            >
              <Menu size={18} />
            </button>

            <button
              type="button"
              onClick={() =>
                setSidebarCollapsed(
                  (previous) => !previous
                )
              }
              aria-label={
                sidebarCollapsed
                  ? 'Expand sidebar'
                  : 'Collapse sidebar'
              }
              className="hidden h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-subtle hover:text-foreground lg:flex"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen
                  size={19}
                  strokeWidth={1.7}
                />
              ) : (
                <PanelLeftClose
                  size={19}
                  strokeWidth={1.7}
                />
              )}
            </button>

            <div className="hidden h-5 w-px bg-line lg:block" />

            <div className="flex min-w-0 items-center gap-2 text-sm">

              <span className="hidden text-muted sm:inline">
                Workspace
              </span>

              <ChevronRight
                size={14}
                className="hidden text-muted sm:block"
              />

              <span className="truncate font-medium">
                {currentPage.title}
              </span>

            </div>

          </div>

          <div className="flex shrink-0 items-center gap-2">

            <div className="hidden items-center gap-2 rounded-full border border-line px-3 py-1.5 sm:flex">

              <span
                className={`h-1.5 w-1.5 rounded-full ${connection.dot}`}
              />

              <span className="text-xs text-muted">
                {connection.label}
              </span>

            </div>

            <ThemeToggle
              theme={theme}
              onToggle={toggleTheme}
            />

            <UserMenu />

          </div>
        </header>

        <main className="mx-auto max-w-[1800px] p-4 sm:p-6 lg:p-8">

          <div className="mb-7 flex flex-wrap items-start justify-between gap-4">

            <div>

              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                {currentPage.title}
              </h1>

              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
                {currentPage.description}
              </p>

            </div>

            {activePage !== 'request' &&
              canSubmitRequest && (
                <button
                  type="button"
                  onClick={() => navigateTo('request')}
                  className="btn-primary"
                >
                  <FilePlus
                    size={16}
                    strokeWidth={1.8}
                  />

                  New request
                </button>
              )}

          </div>

          {connectionError && (
            <div
              role="alert"
              className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-danger/20 bg-danger/5 p-4"
            >

              <div className="flex items-center gap-3">
                <WifiOff
                  size={18}
                  className="text-danger"
                />

                <p className="text-sm text-danger">
                  {connectionError}
                </p>
              </div>

              <button
                type="button"
                disabled={isSyncing}
                onClick={() => syncHandler.current?.()}
                className="btn-secondary"
              >
                Retry sync
              </button>

            </div>
          )}

          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface p-3">

            <div className="flex min-w-0 items-center gap-2.5">

              <Activity
                size={17}
                className={workflowMessageColor}
              />

              <span
                role="status"
                className={`text-xs ${workflowMessageColor}`}
              >
                {workflow.message}
              </span>

            </div>

            <div className="flex flex-wrap items-center gap-2">

              {demoMode && canResetDemo(role) && (
                <button
                  type="button"
                  disabled={isExecuting || isSyncing}
                  onClick={resetWorkflow}
                  className="inline-flex items-center gap-2 rounded-md px-3 py-2 text-xs text-muted hover:bg-subtle hover:text-foreground disabled:opacity-40"
                >
                  <RotateCcw size={14} />

                  Reset demo
                </button>
              )}

              <button
                type="button"
                disabled={isSyncing}
                onClick={() => syncHandler.current?.()}
                className="inline-flex items-center gap-2 rounded-md border border-line px-3 py-2 text-xs font-medium hover:bg-subtle disabled:opacity-40"
              >

                <RefreshCw
                  size={14}
                  className={
                    isSyncing ? 'animate-spin' : ''
                  }
                />

                {isSyncing
                  ? 'Syncing...'
                  : 'Sync data'}

              </button>

            </div>

          </div>

          <div className="legacy-components min-w-0">
            {renderContent()}
          </div>

          <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-line py-5 text-[11px] text-muted">

            <span>
              Autonomous · Institutional Intelligence System
            </span>

            <span>
              {demoMode
                ? 'Simulation environment'
                : 'Connected environment'}
            </span>

          </footer>

        </main>
      </div>
    </div>
  );
}