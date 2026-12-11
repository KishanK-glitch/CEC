
import {
  useState,
  useMemo,
  useEffect,
} from 'react';

import {
  Activity,
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  Circle,
  Loader2,
  ShieldCheck,
  BrainCircuit,
  Network,
  Database,
  UserCheck,
  FilePlus,
  RotateCcw,
  AlertTriangle,
  Pause,
  Play,
  Download,
  ChevronDown,
  ChevronUp,
  ArrowUpRight,
  Inbox,
  Radio,
  WifiOff,
  Info,
} from 'lucide-react';

const STATUS_CONFIG = {
  success: {
    label: 'Successful',
    category: 'success',
    icon: CheckCircle2,
    text: 'text-success',
    background: 'bg-success/10',
    border: 'border-success/20',
  },

  completed: {
    label: 'Completed',
    category: 'success',
    icon: CheckCircle2,
    text: 'text-success',
    background: 'bg-success/10',
    border: 'border-success/20',
  },

  approved: {
    label: 'Approved',
    category: 'success',
    icon: ShieldCheck,
    text: 'text-success',
    background: 'bg-success/10',
    border: 'border-success/20',
  },

  confirmed: {
    label: 'Confirmed',
    category: 'success',
    icon: CheckCircle2,
    text: 'text-success',
    background: 'bg-success/10',
    border: 'border-success/20',
  },

  pending: {
    label: 'Pending',
    category: 'pending',
    icon: Clock,
    text: 'text-warning',
    background: 'bg-warning/10',
    border: 'border-warning/20',
  },

  running: {
    label: 'Processing',
    category: 'running',
    icon: Loader2,
    text: 'text-foreground',
    background: 'bg-subtle',
    border: 'border-line',
  },

  failed: {
    label: 'Failed',
    category: 'issues',
    icon: XCircle,
    text: 'text-danger',
    background: 'bg-danger/10',
    border: 'border-danger/20',
  },

  rejected: {
    label: 'Rejected',
    category: 'issues',
    icon: XCircle,
    text: 'text-danger',
    background: 'bg-danger/10',
    border: 'border-danger/20',
  },

  conflict: {
    label: 'Conflict',
    category: 'issues',
    icon: AlertTriangle,
    text: 'text-warning',
    background: 'bg-warning/10',
    border: 'border-warning/20',
  },

  rolled_back: {
    label: 'Rolled back',
    category: 'issues',
    icon: RotateCcw,
    text: 'text-warning',
    background: 'bg-warning/10',
    border: 'border-warning/20',
  },

  info: {
    label: 'Information',
    category: 'info',
    icon: Info,
    text: 'text-muted',
    background: 'bg-subtle',
    border: 'border-line',
  },

  idle: {
    label: 'Idle',
    category: 'info',
    icon: Circle,
    text: 'text-muted',
    background: 'bg-subtle',
    border: 'border-line',
  },
};

const FILTERS = [
  { value: 'all', label: 'All events' },
  { value: 'success', label: 'Successful' },
  { value: 'pending', label: 'Pending' },
  { value: 'running', label: 'Processing' },
  { value: 'issues', label: 'Issues' },
  { value: 'info', label: 'Information' },
];

function getStatusConfig(status) {
  return (
    STATUS_CONFIG[
      String(status || 'info').toLowerCase()
    ] || STATUS_CONFIG.info
  );
}

function getActorIcon(actor) {
  const name = String(actor || '')
    .toLowerCase();

  if (name.includes('planner')) {
    return BrainCircuit;
  }

  if (name.includes('validator')) {
    return Network;
  }

  if (name.includes('policy')) {
    return ShieldCheck;
  }

  if (
    name.includes('approval') ||
    name.includes('hod') ||
    name.includes('dean')
  ) {
    return UserCheck;
  }

  if (
    name.includes('execution') ||
    name.includes('database') ||
    name.includes('transaction')
  ) {
    return Database;
  }

  if (name.includes('student')) {
    return FilePlus;
  }

  return Activity;
}

function getTimestamp(event) {
  const timestamp =
    event.timestamp ||
    event.createdAt ||
    null;

  if (!timestamp) return 0;

  const value = new Date(timestamp).getTime();

  return Number.isFinite(value)
    ? value
    : 0;
}

function formatTime(event) {
  const timestamp = getTimestamp(event);

  if (!timestamp) return 'Unknown time';

  return new Date(timestamp)
    .toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
}

function formatDate(event) {
  const timestamp = getTimestamp(event);

  if (!timestamp) return 'Unknown date';

  return new Date(timestamp)
    .toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
}

function getDateKey(event) {
  const timestamp = getTimestamp(event);

  if (!timestamp) return 'unknown';

  const date = new Date(timestamp);

  return [
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  ].join('-');
}

function getDateLabel(event) {
  const timestamp = getTimestamp(event);

  if (!timestamp) return 'Unknown date';

  const date = new Date(timestamp);
  const today = new Date();

  const yesterday = new Date();
  yesterday.setDate(
    yesterday.getDate() - 1
  );

  if (
    date.toDateString() ===
    today.toDateString()
  ) {
    return 'Today';
  }

  if (
    date.toDateString() ===
    yesterday.toDateString()
  ) {
    return 'Yesterday';
  }

  return formatDate(event);
}

function EventItem({
  event,
  isLast,
  compact,
}) {
  const [expanded, setExpanded] =
    useState(false);

  const status = getStatusConfig(
    event.status
  );

  const StatusIcon = status.icon;

  const ActorIcon = getActorIcon(
    event.actor
  );

  return (
    <div className="relative flex gap-3">
      {!isLast && (
        <div className="absolute bottom-0 left-[17px] top-9 w-px bg-line" />
      )}

      <div
        className={`
          relative z-10 flex h-9 w-9
          shrink-0 items-center
          justify-center rounded-full
          border
          ${status.background}
          ${status.border}
          ${status.text}
        `}
      >
        <ActorIcon
          size={16}
          strokeWidth={1.7}
        />
      </div>

      <div className="min-w-0 flex-1 pb-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="min-w-0 break-words text-sm font-medium leading-relaxed text-foreground">
            {event.action || 'System event'}
          </h3>

          <span className="shrink-0 font-mono text-[10px] tabular-nums text-muted">
            {formatTime(event)}
          </span>
        </div>

        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted">
          <span>
            {event.actor || 'System'}
          </span>

          {event.requestId && (
            <>
              <span>·</span>

              <span className="break-all font-mono">
                {event.requestId}
              </span>
            </>
          )}
        </div>

        {event.message && (
          <p
            className={`
              mt-2 break-words text-xs
              leading-relaxed text-muted
              ${
                compact && !expanded
                  ? 'line-clamp-2'
                  : ''
              }
            `}
          >
            {event.message}
          </p>
        )}

        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <span
            className={`
              inline-flex items-center gap-1
              rounded-md border px-2 py-1
              text-[10px] font-medium
              ${status.background}
              ${status.border}
              ${status.text}
            `}
          >
            <StatusIcon
              size={11}
              className={
                event.status === 'running'
                  ? 'animate-spin'
                  : ''
              }
            />

            {status.label}
          </span>

          <button
            type="button"
            onClick={() =>
              setExpanded(
                (previous) => !previous
              )
            }
            aria-expanded={expanded}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] text-muted transition-colors hover:bg-subtle hover:text-foreground"
          >
            {expanded
              ? 'Hide details'
              : 'Details'}

            {expanded ? (
              <ChevronUp size={12} />
            ) : (
              <ChevronDown size={12} />
            )}
          </button>
        </div>

        {expanded && (
          <div className="mt-3 rounded-lg border border-line bg-background p-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted">
                  Event ID
                </p>

                <p className="mt-1 break-all font-mono text-[11px]">
                  {event.id || 'Unavailable'}
                </p>
              </div>

              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted">
                  Request ID
                </p>

                <p className="mt-1 break-all font-mono text-[11px]">
                  {event.requestId || 'Unavailable'}
                </p>
              </div>

              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted">
                  Actor
                </p>

                <p className="mt-1 text-xs">
                  {event.actor || 'System'}
                </p>
              </div>

              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted">
                  Timestamp
                </p>

                <p className="mt-1 text-xs">
                  {formatDate(event)}{' '}
                  {formatTime(event)}
                </p>
              </div>
            </div>

            <div className="mt-3 border-t border-line pt-3">
              <p className="mb-2 text-[10px] uppercase tracking-wider text-muted">
                Raw event data
              </p>

              <pre className="max-h-52 overflow-auto whitespace-pre-wrap break-all rounded-md border border-line bg-surface p-3 font-mono text-[10px] leading-relaxed text-muted">
                {JSON.stringify(event, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function EmptyState({
  hasEvents,
  onClear,
}) {
  return (
    <div className="flex min-h-[240px] flex-col items-center justify-center px-5 py-8 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-line bg-subtle text-muted">
        {hasEvents ? (
          <Search size={22} strokeWidth={1.6} />
        ) : (
          <Inbox size={22} strokeWidth={1.6} />
        )}
      </div>

      <h3 className="mt-4 text-sm font-semibold">
        {hasEvents
          ? 'No matching events'
          : 'No activity yet'}
      </h3>

      <p className="mt-2 max-w-xs text-xs leading-relaxed text-muted">
        {hasEvents
          ? 'Try a different search term or change your selected filters.'
          : 'Workflow activity will appear here when a request is submitted or processed.'}
      </p>

      {hasEvents && (
        <button
          type="button"
          onClick={onClear}
          className="btn-secondary mt-4"
        >
          Clear filters
        </button>
      )}
    </div>
  );
}

export default function LiveActivity({
  auditLogs = [],
  isDemo = true,
  isConnected = false,
  compact = false,
  onViewAll,
}) {
  const [search, setSearch] =
    useState('');

  const [filter, setFilter] =
    useState('all');

  const [requestFilter, setRequestFilter] =
    useState('all');

  const [isPaused, setIsPaused] =
    useState(false);

  const [pausedEvents, setPausedEvents] =
    useState([]);

  const [visibleCount, setVisibleCount] =
    useState(25);

  const sortedEvents = useMemo(() => {
    if (!Array.isArray(auditLogs)) {
      return [];
    }

    return [...auditLogs].sort(
      (a, b) =>
        getTimestamp(b) -
        getTimestamp(a)
    );
  }, [auditLogs]);

  const activeEvents = isPaused
    ? pausedEvents
    : sortedEvents;

  const newEventCount = useMemo(() => {
    if (!isPaused) return 0;

    const existingIds = new Set(
      pausedEvents.map(
        (event) => event.id
      )
    );

    return sortedEvents.filter(
      (event) =>
        !existingIds.has(event.id)
    ).length;
  }, [
    isPaused,
    pausedEvents,
    sortedEvents,
  ]);

  useEffect(() => {
    setVisibleCount(25);
  }, [
    search,
    filter,
    requestFilter,
  ]);

  useEffect(() => {
    if (sortedEvents.length === 0) {
      setIsPaused(false);
      setPausedEvents([]);
    }
  }, [sortedEvents.length]);

  const requestIds = useMemo(() => {
    return [
      ...new Set(
        activeEvents
          .map((event) => event.requestId)
          .filter(Boolean)
      ),
    ];
  }, [activeEvents]);

  useEffect(() => {
    if (
      requestFilter !== 'all' &&
      !requestIds.includes(requestFilter)
    ) {
      setRequestFilter('all');
    }
  }, [requestIds, requestFilter]);

  const stats = useMemo(() => {
    const result = {
      total: activeEvents.length,
      success: 0,
      pending: 0,
      running: 0,
      issues: 0,
      info: 0,
    };

    activeEvents.forEach((event) => {
      const category =
        getStatusConfig(
          event.status
        ).category;

      result[category] += 1;
    });

    return result;
  }, [activeEvents]);

  const filteredEvents = useMemo(() => {
    const query =
      search.trim().toLowerCase();

    return activeEvents.filter(
      (event) => {
        const category =
          getStatusConfig(
            event.status
          ).category;

        const matchesStatus =
          filter === 'all' ||
          category === filter;

        const matchesRequest =
          requestFilter === 'all' ||
          event.requestId === requestFilter;

        const searchableText = [
          event.id,
          event.requestId,
          event.actor,
          event.action,
          event.message,
          event.status,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        const matchesSearch =
          !query ||
          searchableText.includes(query);

        return (
          matchesStatus &&
          matchesRequest &&
          matchesSearch
        );
      }
    );
  }, [
    activeEvents,
    filter,
    requestFilter,
    search,
  ]);

  const displayedEvents = compact
    ? filteredEvents.slice(0, 6)
    : filteredEvents.slice(
        0,
        visibleCount
      );

  const groupedEvents = useMemo(() => {
    const groups = [];

    displayedEvents.forEach(
      (event) => {
        const key = getDateKey(event);

        const lastGroup =
          groups[groups.length - 1];

        if (
          lastGroup &&
          lastGroup.key === key
        ) {
          lastGroup.events.push(event);
        } else {
          groups.push({
            key,
            label: getDateLabel(event),
            events: [event],
          });
        }
      }
    );

    return groups;
  }, [displayedEvents]);

  const togglePause = () => {
    if (isPaused) {
      setIsPaused(false);
      setPausedEvents([]);
    } else {
      setPausedEvents(
        sortedEvents.map(
          (event) => ({ ...event })
        )
      );

      setIsPaused(true);
    }
  };

  const clearFilters = () => {
    setSearch('');
    setFilter('all');
    setRequestFilter('all');
    setVisibleCount(25);
  };

  const exportEvents = () => {
    const content = JSON.stringify(
      {
        exportedAt:
          new Date().toISOString(),

        mode: isDemo
          ? 'demo'
          : 'connected',

        filters: {
          search,
          status: filter,
          requestId: requestFilter,
        },

        totalEvents:
          filteredEvents.length,

        events: filteredEvents,
      },
      null,
      2
    );

    const blob = new Blob(
      [content],
      {
        type: 'application/json',
      }
    );

    const url =
      URL.createObjectURL(blob);

    const link =
      document.createElement('a');

    link.href = url;

    link.download =
      `workflow-activity-${Date.now()}.json`;

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
  };

  const connectionLabel = isPaused
    ? 'Paused'
    : isDemo
      ? 'Demo stream'
      : isConnected
        ? 'Live stream'
        : 'Disconnected';

  const connectionColor = isPaused
    ? 'text-muted'
    : isDemo
      ? 'text-warning'
      : isConnected
        ? 'text-success'
        : 'text-danger';

  const ConnectionIcon = isPaused
    ? Pause
    : isDemo || isConnected
      ? Radio
      : WifiOff;

  const statItems = [
    {
      label: 'Total events',
      value: stats.total,
      icon: Activity,
      color: 'text-muted',
    },
    {
      label: 'Successful',
      value: stats.success,
      icon: CheckCircle2,
      color: 'text-success',
    },
    {
      label: 'Pending',
      value: stats.pending,
      icon: Clock,
      color: 'text-warning',
    },
    {
      label: 'Issues',
      value: stats.issues,
      icon: AlertTriangle,
      color: 'text-danger',
    },
  ];

  return (
    <section className="panel min-w-0 overflow-hidden">
      <div className="border-b border-line p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-line bg-subtle">
              <Activity
                size={21}
                strokeWidth={1.7}
              />
            </div>

            <div>
              <h2 className="text-base font-semibold tracking-tight">
                Live activity
              </h2>

              <p className="mt-1 text-xs text-muted">
                Workflow events and system decisions
              </p>
            </div>
          </div>

          <div
            className={`
              inline-flex items-center gap-1.5
              rounded-md border border-line
              px-2.5 py-1.5 text-[11px]
              font-medium
              ${connectionColor}
            `}
          >
            <ConnectionIcon size={13} />

            {connectionLabel}
          </div>
        </div>

        <div
          className={`
            mt-5 grid gap-3
            ${
              compact
                ? 'grid-cols-2'
                : 'grid-cols-2 lg:grid-cols-4'
            }
          `}
        >
          {statItems.map((item) => {
            const Icon = item.icon;

            return (
              <div
                key={item.label}
                className="rounded-lg border border-line bg-background p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-muted">
                    {item.label}
                  </span>

                  <Icon
                    size={14}
                    strokeWidth={1.7}
                    className={item.color}
                  />
                </div>

                <p className="mt-2 text-xl font-semibold tabular-nums tracking-tight">
                  {item.value}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {!compact && (
        <div className="space-y-3 border-b border-line p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[180px] flex-1">
              <Search
                size={16}
                className="pointer-events-none absolute left-3 top-3 text-muted"
              />

              <input
                type="search"
                value={search}
                onChange={(event) =>
                  setSearch(
                    event.target.value
                  )
                }
                placeholder="Search activity..."
                aria-label="Search activity"
                className="input-field pl-9"
              />
            </div>

            <button
              type="button"
              onClick={togglePause}
              aria-pressed={isPaused}
              className="btn-secondary"
            >
              {isPaused ? (
                <Play size={15} />
              ) : (
                <Pause size={15} />
              )}

              {isPaused
                ? 'Resume'
                : 'Pause'}
            </button>

            <button
              type="button"
              onClick={exportEvents}
              disabled={
                filteredEvents.length === 0
              }
              className="btn-secondary"
            >
              <Download size={15} />

              Export
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {FILTERS.map((item) => (
                <button
                  type="button"
                  key={item.value}
                  aria-pressed={
                    filter === item.value
                  }
                  onClick={() =>
                    setFilter(item.value)
                  }
                  className={`
                    rounded-md border
                    px-3 py-1.5 text-[11px]
                    transition-colors

                    ${
                      filter === item.value
                        ? 'border-line bg-subtle font-medium text-foreground'
                        : 'border-transparent text-muted hover:bg-subtle hover:text-foreground'
                    }
                  `}
                >
                  {item.label}

                  <span className="ml-1.5 tabular-nums text-muted">
                    {item.value === 'all'
                      ? stats.total
                      : stats[item.value]}
                  </span>
                </button>
              ))}
            </div>

            <select
              value={requestFilter}
              onChange={(event) =>
                setRequestFilter(
                  event.target.value
                )
              }
              aria-label="Filter by request"
              className="max-w-full rounded-lg border border-line bg-surface px-3 py-2 text-xs text-foreground outline-none"
            >
              <option value="all">
                All requests
              </option>

              {requestIds.map((id) => (
                <option
                  key={id}
                  value={id}
                >
                  {id}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {isPaused && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-subtle px-5 py-3">
          <div className="flex items-center gap-2">
            <Pause
              size={15}
              className="text-muted"
            />

            <span className="text-xs text-muted">
              Timeline paused.

              {newEventCount > 0 &&
                ` ${newEventCount} new ${
                  newEventCount === 1
                    ? 'event'
                    : 'events'
                } available.`}
            </span>
          </div>

          <button
            type="button"
            onClick={togglePause}
            className="text-xs font-medium text-foreground hover:underline"
          >
            Resume updates
          </button>
        </div>
      )}

      <div
        className={`
          overflow-y-auto p-5
          ${
            compact
              ? 'max-h-[500px]'
              : 'max-h-[720px]'
          }
        `}
      >
        {displayedEvents.length === 0 ? (
          <EmptyState
            hasEvents={
              activeEvents.length > 0
            }
            onClear={clearFilters}
          />
        ) : (
          <div className="space-y-4">
            {groupedEvents.map(
              (group) => (
                <div key={group.key}>
                  <div className="mb-4 flex items-center gap-3">
                    <span className="shrink-0 text-[11px] font-medium text-muted">
                      {group.label}
                    </span>

                    <div className="h-px flex-1 bg-line" />
                  </div>

                  {group.events.map(
                    (event, index) => (
                      <EventItem
                        key={
                          event.id ||
                          `${group.key}-${index}`
                        }
                        event={event}
                        compact={compact}
                        isLast={
                          index ===
                          group.events.length - 1
                        }
                      />
                    )
                  )}
                </div>
              )
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4">
        <span className="text-[11px] text-muted">
          Showing {displayedEvents.length}{' '}
          of {filteredEvents.length} events
        </span>

        {compact && onViewAll && (
          <button
            type="button"
            onClick={onViewAll}
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium hover:bg-subtle"
          >
            View all activity

            <ArrowUpRight size={14} />
          </button>
        )}

        {!compact &&
          visibleCount <
            filteredEvents.length && (
            <button
              type="button"
              onClick={() =>
                setVisibleCount(
                  (previous) =>
                    previous + 25
                )
              }
              className="btn-secondary"
            >
              Load more

              <ChevronDown size={14} />
            </button>
          )}
      </div>
    </section>
  );
}
