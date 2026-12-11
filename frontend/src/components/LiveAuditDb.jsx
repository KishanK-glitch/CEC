
import {
  useState,
  useMemo,
  useEffect,
  useRef,
} from 'react';

import {
  Database,
  CalendarDays,
  CalendarCheck,
  Wallet,
  ArrowLeftRight,
  Activity,
  Search,
  Download,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  XCircle,
  Clock,
  Circle,
  AlertTriangle,
  RotateCcw,
  Lock,
  Info,
  Inbox,
  FileJson,
  FileSpreadsheet,
  Copy,
  Check,
  X,
  Radio,
  WifiOff,
  ListChecks,
  ArrowUpRight,
  Hash,
  Layers,
} from 'lucide-react';

const STATUS_CONFIG = {
  confirmed: {
    label: 'Confirmed',
    icon: CheckCircle2,
    color: 'text-success',
    background: 'bg-success/10',
    border: 'border-success/20',
  },

  completed: {
    label: 'Completed',
    icon: CheckCircle2,
    color: 'text-success',
    background: 'bg-success/10',
    border: 'border-success/20',
  },

  success: {
    label: 'Success',
    icon: CheckCircle2,
    color: 'text-success',
    background: 'bg-success/10',
    border: 'border-success/20',
  },

  approved: {
    label: 'Approved',
    icon: CheckCircle2,
    color: 'text-success',
    background: 'bg-success/10',
    border: 'border-success/20',
  },

  utilized: {
    label: 'Utilized',
    icon: CheckCircle2,
    color: 'text-success',
    background: 'bg-success/10',
    border: 'border-success/20',
  },

  allocated: {
    label: 'Allocated',
    icon: Wallet,
    color: 'text-success',
    background: 'bg-success/10',
    border: 'border-success/20',
  },

  pending: {
    label: 'Pending',
    icon: Clock,
    color: 'text-warning',
    background: 'bg-warning/10',
    border: 'border-warning/20',
  },

  reserved: {
    label: 'Reserved',
    icon: Clock,
    color: 'text-warning',
    background: 'bg-warning/10',
    border: 'border-warning/20',
  },

  frozen: {
    label: 'Frozen',
    icon: Lock,
    color: 'text-warning',
    background: 'bg-warning/10',
    border: 'border-warning/20',
  },

  running: {
    label: 'Running',
    icon: Activity,
    color: 'text-blue-600 dark:text-blue-400',
    background: 'bg-blue-500/10',
    border: 'border-blue-500/20',
  },

  info: {
    label: 'Information',
    icon: Info,
    color: 'text-muted',
    background: 'bg-subtle',
    border: 'border-line',
  },

  failed: {
    label: 'Failed',
    icon: XCircle,
    color: 'text-danger',
    background: 'bg-danger/10',
    border: 'border-danger/20',
  },

  rejected: {
    label: 'Rejected',
    icon: XCircle,
    color: 'text-danger',
    background: 'bg-danger/10',
    border: 'border-danger/20',
  },

  conflict: {
    label: 'Conflict',
    icon: AlertTriangle,
    color: 'text-danger',
    background: 'bg-danger/10',
    border: 'border-danger/20',
  },

  rolled_back: {
    label: 'Rolled back',
    icon: RotateCcw,
    color: 'text-violet-600 dark:text-violet-400',
    background: 'bg-violet-500/10',
    border: 'border-violet-500/20',
  },

  released: {
    label: 'Released',
    icon: Circle,
    color: 'text-muted',
    background: 'bg-subtle',
    border: 'border-line',
  },

  cancelled: {
    label: 'Cancelled',
    icon: XCircle,
    color: 'text-muted',
    background: 'bg-subtle',
    border: 'border-line',
  },
};

const TABS = [
  {
    id: 'bookings',
    label: 'Bookings',
    icon: CalendarDays,
    description:
      'Resource reservations and institutional bookings.',
  },

  {
    id: 'budgets',
    label: 'Budgets',
    icon: Wallet,
    description:
      'Allocated, frozen and utilized financial resources.',
  },

  {
    id: 'transactions',
    label: 'Transactions',
    icon: ArrowLeftRight,
    description:
      'Recorded operations, financial changes and rollbacks.',
  },

  {
    id: 'audit',
    label: 'Audit trail',
    icon: ListChecks,
    description:
      'Recorded agent actions and authorization events.',
  },
];

const TABLE_COLUMNS = {
  bookings: [
    'Resource',
    'Request ID',
    'Start time',
    'End time',
    'Status',
  ],

  budgets: [
    'Department',
    'Allocated',
    'Frozen',
    'Utilized',
    'Available',
    'Status',
  ],

  transactions: [
    'Operation',
    'Request ID',
    'Amount',
    'Timestamp',
    'Status',
  ],

  audit: [
    'Actor',
    'Action',
    'Message',
    'Timestamp',
    'Status',
  ],
};

const PAGE_SIZES = [10, 25, 50];

const CURRENCY_FORMATTER =
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  });

function safeArray(value) {
  return Array.isArray(value)
    ? value.filter(
        (item) =>
          item &&
          typeof item === 'object'
      )
    : [];
}

function toNumber(value) {
  if (
    value === null ||
    value === undefined ||
    value === ''
  ) {
    return 0;
  }

  const number = Number(value);

  return Number.isFinite(number)
    ? number
    : 0;
}

function formatCurrency(value) {
  return CURRENCY_FORMATTER.format(
    toNumber(value)
  );
}

function formatOptionalCurrency(value) {
  if (
    value === null ||
    value === undefined ||
    value === '' ||
    !Number.isFinite(Number(value))
  ) {
    return '—';
  }

  return formatCurrency(value);
}

function formatDate(value) {
  if (!value) return '—';

  const date = new Date(value);

  if (
    !Number.isFinite(date.getTime())
  ) {
    return '—';
  }

  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function getTimestamp(record) {
  const value =
    record.timestamp ||
    record.createdAt ||
    record.startTime;

  if (!value) return 0;

  const timestamp =
    new Date(value).getTime();

  return Number.isFinite(timestamp)
    ? timestamp
    : 0;
}

function displayValue(value) {
  if (
    value === null ||
    value === undefined ||
    value === ''
  ) {
    return '—';
  }

  if (typeof value === 'object') {
    return JSON.stringify(
      value,
      null,
      2
    );
  }

  return String(value);
}

function normalizeStatus(status) {
  return String(
    status || 'unknown'
  ).toLowerCase();
}

function getStatus(status) {
  const normalized =
    normalizeStatus(status);

  return (
    STATUS_CONFIG[normalized] || {
      label: normalized
        .replace(/_/g, ' ')
        .replace(
          /\b\w/g,
          (character) =>
            character.toUpperCase()
        ),

      icon: Circle,
      color: 'text-muted',
      background: 'bg-subtle',
      border: 'border-line',
    }
  );
}

function calculateAvailable(record) {
  return (
    toNumber(record.allocated) -
    toNumber(record.frozen) -
    toNumber(record.utilized)
  );
}

function downloadFile(
  content,
  filename,
  mimeType
) {
  const blob = new Blob(
    [content],
    { type: mimeType }
  );

  const url =
    URL.createObjectURL(blob);

  const anchor =
    document.createElement('a');

  anchor.href = url;
  anchor.download = filename;

  document.body.appendChild(anchor);

  anchor.click();
  anchor.remove();

  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

function escapeCsv(value) {
  let text =
    value === null ||
    value === undefined
      ? ''
      : typeof value === 'object'
        ? JSON.stringify(value)
        : String(value);

  if (
    typeof value !== 'number' &&
    /^[\s]*[=+\-@]|^[\t\r\n]/.test(
      text
    )
  ) {
    text = "'" + text;
  }

  return (
    '"' +
    text.replace(/"/g, '""') +
    '"'
  );
}

function recordsToCsv(records) {
  if (records.length === 0) {
    return '';
  }

  const columns = [
    ...new Set(
      records.flatMap(
        (record) =>
          Object.keys(record)
      )
    ),
  ];

  const header = columns
    .map(escapeCsv)
    .join(',');

  const rows = records.map(
    (record) =>
      columns
        .map((column) =>
          escapeCsv(record[column])
        )
        .join(',')
  );

  return [
    header,
    ...rows,
  ].join('\r\n');
}

function StatusBadge({ status }) {
  const config = getStatus(status);
  const Icon = config.icon;

  return (
    <span
      className={`
        inline-flex shrink-0
        items-center gap-1.5
        whitespace-nowrap
        rounded-md border
        px-2 py-1.5
        text-[10px] font-medium
        ${config.color}
        ${config.background}
        ${config.border}
      `}
    >
      <Icon size={12} />

      {config.label}
    </span>
  );
}

function SummaryCard({
  label,
  value,
  description,
  icon: Icon,
  color = 'text-muted',
}) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-background p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium leading-relaxed text-muted">
          {label}
        </p>

        <Icon
          size={18}
          strokeWidth={1.7}
          className={`shrink-0 ${color}`}
        />
      </div>

      <p className="mt-3 break-words text-xl font-semibold tracking-tight tabular-nums sm:text-2xl">
        {value}
      </p>

      <p className="mt-2 text-[11px] leading-relaxed text-muted">
        {description}
      </p>
    </div>
  );
}

function BudgetDistribution({
  allocated,
  frozen,
  utilized,
  invalidCount = 0,
}) {
  const available =
    allocated - frozen - utilized;

  const isValid =
    allocated >= 0 &&
    frozen >= 0 &&
    utilized >= 0 &&
    available >= -0.000001 &&
    invalidCount === 0;

  const denominator =
    allocated > 0 ? allocated : 1;

  const utilizedPercent =
    isValid
      ? Math.min(
          100,
          (utilized / denominator) *
            100
        )
      : 0;

  const frozenPercent =
    isValid
      ? Math.min(
          100 - utilizedPercent,
          (frozen / denominator) *
            100
        )
      : 0;

  const availablePercent =
    allocated > 0 && isValid
      ? Math.max(
          0,
          100 -
            utilizedPercent -
            frozenPercent
        )
      : 0;

  const segments = [
    {
      label: 'Utilized',
      amount: utilized,
      percentage: utilizedPercent,
      color: 'bg-success',
      text: 'text-success',
    },

    {
      label: 'Frozen',
      amount: frozen,
      percentage: frozenPercent,
      color: 'bg-warning',
      text: 'text-warning',
    },

    {
      label: 'Available',
      amount: available,
      percentage: availablePercent,
      color: 'bg-muted/40',
      text: 'text-muted',
    },
  ];

  return (
    <div className="rounded-lg border border-line bg-background p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Wallet
            size={17}
            strokeWidth={1.7}
            className="text-muted"
          />

          <div>
            <p className="text-xs font-semibold">
              Budget distribution
            </p>

            <p className="mt-1 text-[11px] text-muted">
              Across recorded budget
              allocations
            </p>
          </div>
        </div>

        <div className="text-right">
          <p className="text-sm font-semibold tabular-nums">
            {formatCurrency(allocated)}
          </p>

          <p className="mt-1 text-[10px] text-muted">
            Total allocated
          </p>
        </div>
      </div>

      {isValid ? (
        <>
          <div
            role="img"
            aria-label={`Budget distribution: ${utilizedPercent.toFixed(
              1
            )}% utilized, ${frozenPercent.toFixed(
              1
            )}% frozen, ${availablePercent.toFixed(
              1
            )}% available`}
            className="mt-5 flex h-2.5 overflow-hidden rounded-full bg-subtle"
          >
            {segments.map(
              (segment) => (
                <div
                  key={segment.label}
                  title={`${segment.label}: ${formatCurrency(
                    segment.amount
                  )}`}
                  className={`
                    h-full
                    transition-[width]
                    duration-300
                    ${segment.color}
                  `}
                  style={{
                    width: `${segment.percentage}%`,
                  }}
                />
              )
            )}
          </div>

          <div className="mt-2 flex justify-between text-[10px] text-muted">
            <span>0%</span>

            <span>100%</span>
          </div>
        </>
      ) : (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-danger/20 bg-danger/5 p-3">
          <AlertTriangle
            size={16}
            className="shrink-0 text-danger"
          />

          <p className="text-[11px] leading-relaxed text-danger">
            Budget records contain
            inconsistent balances.
            Distribution percentages
            are unavailable until the
            records are corrected.
          </p>
        </div>
      )}

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {segments.map(
          (segment) => (
            <div
              key={segment.label}
              className="min-w-0 rounded-md border border-line bg-surface p-3"
            >
              <div className="flex items-center gap-2">
                <span
                  className={`
                    h-2 w-2 shrink-0
                    rounded-sm
                    ${segment.color}
                  `}
                />

                <span className="text-[11px] text-muted">
                  {segment.label}
                </span>
              </div>

              <p
                className={`
                  mt-2 break-words
                  text-sm font-semibold
                  tabular-nums
                  ${
                    segment.amount < 0
                      ? 'text-danger'
                      : segment.text
                  }
                `}
              >
                {formatCurrency(
                  segment.amount
                )}
              </p>

              <p className="mt-1 text-[10px] text-muted">
                {isValid &&
                allocated > 0
                  ? `${segment.percentage.toFixed(
                      1
                    )}% of allocated`
                  : '—'}
              </p>
            </div>
          )
        )}
      </div>
    </div>
  );
}

function CopyButton({
  value,
  label = 'Copy',
}) {
  const [copied, setCopied] =
    useState(false);

  const [error, setError] =
    useState(false);

  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(
          timerRef.current
        );
      }
    };
  }, []);

  const handleCopy = async () => {
    setError(false);

    try {
      if (!navigator.clipboard) {
        throw new Error(
          'Clipboard unavailable'
        );
      }

      await navigator.clipboard.writeText(
        typeof value === 'string'
          ? value
          : JSON.stringify(
              value,
              null,
              2
            )
      );

      setCopied(true);

      if (timerRef.current) {
        clearTimeout(
          timerRef.current
        );
      }

      timerRef.current = setTimeout(
        () => setCopied(false),
        2000
      );
    } catch {
      setError(true);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={handleCopy}
        className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1.5 text-[10px] font-medium text-muted hover:bg-subtle hover:text-foreground"
      >
        {copied ? (
          <Check
            size={12}
            className="text-success"
          />
        ) : (
          <Copy size={12} />
        )}

        {copied ? 'Copied' : label}
      </button>

      {error && (
        <span
          role="alert"
          className="text-[10px] text-danger"
        >
          Copy unavailable
        </span>
      )}
    </div>
  );
}

function RecordDetails({
  record,
  type,
}) {
  const entries =
    Object.entries(record);

  return (
    <div className="space-y-4 rounded-lg border border-line bg-background p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Hash
            size={15}
            className="text-muted"
          />

          <p className="text-xs font-medium">
            Record details
          </p>
        </div>

        <CopyButton
          value={record}
          label="Copy JSON"
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {entries.map(
          ([key, value]) => (
            <div
              key={key}
              className="min-w-0 rounded-md border border-line bg-surface p-3"
            >
              <p className="break-all font-mono text-[10px] text-muted">
                {key}
              </p>

              <p className="mt-1.5 whitespace-pre-wrap break-all text-xs leading-relaxed">
                {displayValue(value)}
              </p>
            </div>
          )
        )}

        {type === 'budgets' && (
          <div className="rounded-md border border-line bg-surface p-3">
            <p className="font-mono text-[10px] text-muted">
              calculated_available
            </p>

            <p className="mt-1.5 text-xs font-medium tabular-nums">
              {formatCurrency(
                calculateAvailable(
                  record
                )
              )}
            </p>
          </div>
        )}
      </div>

      <details>
        <summary className="cursor-pointer text-[11px] font-medium text-muted hover:text-foreground">
          View raw JSON
        </summary>

        <pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-lg border border-line bg-surface p-3 font-mono text-[11px] leading-relaxed text-muted">
          {JSON.stringify(
            record,
            null,
            2
          )}
        </pre>
      </details>
    </div>
  );
}

function PrimaryCell({
  icon: Icon,
  title,
  subtitle,
}) {
  return (
    <div className="flex min-w-[150px] items-center gap-3">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-subtle text-muted">
        <Icon
          size={15}
          strokeWidth={1.7}
        />
      </div>

      <div className="min-w-0">
        <p className="max-w-[250px] break-words text-xs font-medium leading-relaxed">
          {displayValue(title)}
        </p>

        {subtitle && (
          <p className="mt-1 max-w-[220px] break-all font-mono text-[10px] text-muted">
            {displayValue(subtitle)}
          </p>
        )}
      </div>
    </div>
  );
}

function RecordCells({
  record,
  type,
}) {
  const cellClass =
    'px-4 py-3.5 align-middle text-xs';

  const mutedCellClass =
    `${cellClass} text-muted`;

  switch (type) {
    case 'bookings':
      return (
        <>
          <td className={cellClass}>
            <PrimaryCell
              icon={CalendarDays}
              title={record.resource}
              subtitle={record.id}
            />
          </td>

          <td className={mutedCellClass}>
            <span className="break-all font-mono text-[11px]">
              {displayValue(
                record.requestId
              )}
            </span>
          </td>

          <td className={`${mutedCellClass} whitespace-nowrap`}>
            {formatDate(
              record.startTime
            )}
          </td>

          <td className={`${mutedCellClass} whitespace-nowrap`}>
            {formatDate(
              record.endTime
            )}
          </td>

          <td className={cellClass}>
            <StatusBadge
              status={record.status}
            />
          </td>
        </>
      );

    case 'budgets': {
      const available =
        calculateAvailable(record);

      return (
        <>
          <td className={cellClass}>
            <PrimaryCell
              icon={Wallet}
              title={record.department}
              subtitle={record.id}
            />
          </td>

          <td className={`${cellClass} whitespace-nowrap font-medium tabular-nums`}>
            {formatOptionalCurrency(
              record.allocated
            )}
          </td>

          <td className={`${cellClass} whitespace-nowrap tabular-nums text-warning`}>
            {formatOptionalCurrency(
              record.frozen
            )}
          </td>

          <td className={`${cellClass} whitespace-nowrap tabular-nums text-success`}>
            {formatOptionalCurrency(
              record.utilized
            )}
          </td>

          <td
            className={`
              ${cellClass}
              whitespace-nowrap
              tabular-nums
              ${
                available < 0
                  ? 'text-danger'
                  : 'text-muted'
              }
            `}
          >
            {formatCurrency(available)}
          </td>

          <td className={cellClass}>
            <StatusBadge
              status={record.status}
            />
          </td>
        </>
      );
    }

    case 'transactions':
      return (
        <>
          <td className={cellClass}>
            <PrimaryCell
              icon={ArrowLeftRight}
              title={record.action}
              subtitle={record.id}
            />
          </td>

          <td className={mutedCellClass}>
            <span className="break-all font-mono text-[11px]">
              {displayValue(
                record.requestId
              )}
            </span>
          </td>

          <td className={`${cellClass} whitespace-nowrap font-medium tabular-nums`}>
            {formatOptionalCurrency(
              record.amount
            )}
          </td>

          <td className={`${mutedCellClass} whitespace-nowrap`}>
            {formatDate(
              record.timestamp ||
                record.createdAt
            )}
          </td>

          <td className={cellClass}>
            <StatusBadge
              status={record.status}
            />
          </td>
        </>
      );

    case 'audit':
      return (
        <>
          <td className={cellClass}>
            <PrimaryCell
              icon={Activity}
              title={record.actor}
              subtitle={record.requestId}
            />
          </td>

          <td className={cellClass}>
            <p className="min-w-[120px] max-w-[220px] break-words font-medium">
              {displayValue(
                record.action
              )}
            </p>
          </td>

          <td className={mutedCellClass}>
            <p
              title={displayValue(
                record.message
              )}
              className="line-clamp-2 min-w-[180px] max-w-[340px] break-words leading-relaxed"
            >
              {displayValue(
                record.message
              )}
            </p>
          </td>

          <td className={`${mutedCellClass} whitespace-nowrap`}>
            {formatDate(
              record.timestamp ||
                record.createdAt
            )}
          </td>

          <td className={cellClass}>
            <StatusBadge
              status={record.status}
            />
          </td>
        </>
      );

    default:
      return null;
  }
}

function RecordRow({
  record,
  type,
  columnCount,
}) {
  const [expanded, setExpanded] =
    useState(false);

  return (
    <>
      <tr className="border-b border-line transition-colors hover:bg-subtle/50">
        <RecordCells
          record={record}
          type={type}
        />

        <td className="px-3 py-3.5 text-right">
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={
              expanded
                ? 'Hide record details'
                : 'View record details'
            }
            title={
              expanded
                ? 'Hide details'
                : 'View details'
            }
            onClick={() =>
              setExpanded(
                (previous) =>
                  !previous
              )
            }
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-line text-muted transition-colors hover:bg-subtle hover:text-foreground"
          >
            {expanded ? (
              <ChevronUp size={15} />
            ) : (
              <ChevronDown size={15} />
            )}
          </button>
        </td>
      </tr>

      {expanded && (
        <tr className="border-b border-line">
          <td
            colSpan={columnCount + 1}
            className="bg-subtle/30 p-4"
          >
            <RecordDetails
              record={record}
              type={type}
            />
          </td>
        </tr>
      )}
    </>
  );
}

function EmptyState({
  type,
  hasRecords,
  onClear,
}) {
  const tab = TABS.find(
    (item) => item.id === type
  );

  const Icon = hasRecords
    ? Search
    : tab?.icon || Inbox;

  return (
    <div className="flex min-h-[260px] flex-col items-center justify-center px-5 py-10 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-line bg-subtle text-muted">
        <Icon
          size={25}
          strokeWidth={1.6}
        />
      </div>

      <h3 className="mt-4 text-sm font-semibold">
        {hasRecords
          ? 'No matching records'
          : `No ${tab?.label.toLowerCase() || 'records'} yet`}
      </h3>

      <p className="mt-2 max-w-sm text-xs leading-relaxed text-muted">
        {hasRecords
          ? 'Try changing the search query or clearing your selected filters.'
          : 'Records will appear here as the workflow engine processes institutional requests.'}
      </p>

      {hasRecords && (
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

function ExportMenu({
  disabled,
  onExport,
}) {
  const [open, setOpen] =
    useState(false);

  const containerRef =
    useRef(null);

  useEffect(() => {
    if (!open) return;

    const handleOutside = (
      event
    ) => {
      if (
        !containerRef.current?.contains(
          event.target
        )
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (
      event
    ) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener(
      'mousedown',
      handleOutside
    );

    document.addEventListener(
      'keydown',
      handleKeyDown
    );

    return () => {
      document.removeEventListener(
        'mousedown',
        handleOutside
      );

      document.removeEventListener(
        'keydown',
        handleKeyDown
      );
    };
  }, [open]);

  useEffect(() => {
    if (disabled) {
      setOpen(false);
    }
  }, [disabled]);

  const handleExport = (
    format
  ) => {
    setOpen(false);

    onExport(format);
  };

  return (
    <div
      ref={containerRef}
      className="relative"
    >
      <button
        type="button"
        disabled={disabled}
        aria-expanded={open}
        onClick={() =>
          setOpen(
            (previous) => !previous
          )
        }
        className="btn-secondary"
      >
        <Download size={15} />

        Export

        <ChevronDown size={13} />
      </button>

      {open && (
        <div className="absolute right-0 top-full z-30 mt-2 w-52 rounded-lg border border-line bg-surface p-1.5 shadow-panel">
          <p className="px-2.5 py-2 text-[10px] font-medium uppercase tracking-wider text-muted">
            Export filtered records
          </p>

          <button
            type="button"
            onClick={() =>
              handleExport('json')
            }
            className="flex w-full items-center gap-3 rounded-md p-2.5 text-left hover:bg-subtle"
          >
            <FileJson
              size={17}
              className="text-muted"
            />

            <div>
              <p className="text-xs font-medium">
                JSON file
              </p>

              <p className="mt-1 text-[10px] text-muted">
                Complete record data
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              handleExport('csv')
            }
            className="flex w-full items-center gap-3 rounded-md p-2.5 text-left hover:bg-subtle"
          >
            <FileSpreadsheet
              size={17}
              className="text-muted"
            />

            <div>
              <p className="text-xs font-medium">
                CSV spreadsheet
              </p>

              <p className="mt-1 text-[10px] text-muted">
                Tabular record data
              </p>
            </div>
          </button>
        </div>
      )}
    </div>
  );
}

function Pagination({
  page,
  totalPages,
  pageSize,
  totalRecords,
  onPageChange,
  onPageSizeChange,
}) {
  const firstRecord =
    totalRecords === 0
      ? 0
      : (page - 1) * pageSize + 1;

  const lastRecord = Math.min(
    page * pageSize,
    totalRecords
  );

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line px-4 py-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-[11px] text-muted">
          Showing {firstRecord}–
          {lastRecord} of{' '}
          {totalRecords} records
        </p>

        <div className="flex items-center gap-2">
          <span className="text-[10px] text-muted">
            Rows
          </span>

          <select
            value={pageSize}
            onChange={(event) =>
              onPageSizeChange(
                Number(
                  event.target.value
                )
              )
            }
            aria-label="Rows per page"
            className="rounded-md border border-line bg-surface px-2 py-1.5 text-[11px] text-foreground outline-none"
          >
            {PAGE_SIZES.map(
              (size) => (
                <option
                  key={size}
                  value={size}
                >
                  {size}
                </option>
              )
            )}
          </select>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() =>
            onPageChange(page - 1)
          }
          aria-label="Previous page"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-line text-muted hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-30"
        >
          <ChevronLeft size={16} />
        </button>

        <span className="min-w-[75px] text-center text-[11px] tabular-nums text-muted">
          Page {page} of {totalPages}
        </span>

        <button
          type="button"
          disabled={
            page >= totalPages
          }
          onClick={() =>
            onPageChange(page + 1)
          }
          aria-label="Next page"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-line text-muted hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-30"
        >
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}

export default function LiveAuditDb({
  bookings = [],
  budgets = [],
  transactions = [],
  auditLogs = [],
  isDemo = true,
  isConnected = false,
}) {
  const [activeTab, setActiveTab] =
    useState('bookings');

  const [search, setSearch] =
    useState('');

  const [statusFilter, setStatusFilter] =
    useState('all');

  const [requestFilter, setRequestFilter] =
    useState('all');

  const [sortOrder, setSortOrder] =
    useState('newest');

  const [page, setPage] =
    useState(1);

  const [pageSize, setPageSize] =
    useState(10);

  const [exportMessage, setExportMessage] =
    useState(null);

  const exportTimerRef =
    useRef(null);

  useEffect(() => {
    return () => {
      if (exportTimerRef.current) {
        clearTimeout(
          exportTimerRef.current
        );
      }
    };
  }, []);

  const recordsByTab = useMemo(
    () => ({
      bookings: safeArray(bookings),
      budgets: safeArray(budgets),
      transactions:
        safeArray(transactions),
      audit: safeArray(auditLogs),
    }),
    [
      bookings,
      budgets,
      transactions,
      auditLogs,
    ]
  );

  const summary = useMemo(() => {
    const bookingRecords =
      recordsByTab.bookings;

    const budgetRecords =
      recordsByTab.budgets;

    const transactionRecords =
      recordsByTab.transactions;

    const auditRecords =
      recordsByTab.audit;

    const confirmedBookings =
      bookingRecords.filter(
        (record) =>
          normalizeStatus(
            record.status
          ) === 'confirmed'
      ).length;

    const reservedBookings =
      bookingRecords.filter(
        (record) =>
          normalizeStatus(
            record.status
          ) === 'reserved'
      ).length;

    const allocated =
      budgetRecords.reduce(
        (total, record) =>
          total +
          toNumber(record.allocated),
        0
      );

    const frozen =
      budgetRecords.reduce(
        (total, record) =>
          total +
          toNumber(record.frozen),
        0
      );

    const utilized =
      budgetRecords.reduce(
        (total, record) =>
          total +
          toNumber(record.utilized),
        0
      );

    const invalidBudgetCount =
      budgetRecords.filter(
        (record) => {
          const values = [
            record.allocated,
            record.frozen,
            record.utilized,
          ];

          return (
            values.some(
              (value) =>
                value === null ||
                value === undefined ||
                value === '' ||
                !Number.isFinite(
                  Number(value)
                ) ||
                Number(value) < 0
            ) ||
            calculateAvailable(
              record
            ) < -0.000001
          );
        }
      ).length;

    const completedTransactions =
      transactionRecords.filter(
        (record) =>
          normalizeStatus(
            record.status
          ) === 'completed'
      ).length;

    const rolledBackTransactions =
      transactionRecords.filter(
        (record) =>
          normalizeStatus(
            record.status
          ) === 'rolled_back'
      ).length;

    const failedTransactions =
      transactionRecords.filter(
        (record) =>
          normalizeStatus(
            record.status
          ) === 'failed'
      ).length;

    const auditIssues =
      auditRecords.filter(
        (record) =>
          [
            'failed',
            'rejected',
            'conflict',
            'rolled_back',
          ].includes(
            normalizeStatus(
              record.status
            )
          )
      ).length;

    return {
      confirmedBookings,
      reservedBookings,
      allocated,
      frozen,
      utilized,
      invalidBudgetCount,
      completedTransactions,
      rolledBackTransactions,
      failedTransactions,
      auditIssues,

      totalBookings:
        bookingRecords.length,

      totalBudgets:
        budgetRecords.length,

      totalTransactions:
        transactionRecords.length,

      totalAuditEvents:
        auditRecords.length,
    };
  }, [recordsByTab]);

  const activeRecords =
    recordsByTab[activeTab] || [];

  const currentTab =
    TABS.find(
      (item) =>
        item.id === activeTab
    ) || TABS[0];

  const availableStatuses =
    useMemo(() => {
      return [
        ...new Set(
          activeRecords.map(
            (record) =>
              normalizeStatus(
                record.status
              )
          )
        ),
      ].sort();
    }, [activeRecords]);

  const availableRequestIds =
    useMemo(() => {
      return [
        ...new Set(
          activeRecords
            .map(
              (record) =>
                record.requestId
            )
            .filter(
              (value) =>
                value !== null &&
                value !== undefined &&
                value !== ''
            )
            .map(String)
        ),
      ].sort();
    }, [activeRecords]);

  useEffect(() => {
    if (
      statusFilter !== 'all' &&
      !availableStatuses.includes(
        statusFilter
      )
    ) {
      setStatusFilter('all');
    }
  }, [
    availableStatuses,
    statusFilter,
  ]);

  useEffect(() => {
    if (
      requestFilter !== 'all' &&
      !availableRequestIds.includes(
        requestFilter
      )
    ) {
      setRequestFilter('all');
    }
  }, [
    availableRequestIds,
    requestFilter,
  ]);

  const filteredRecords =
    useMemo(() => {
      const query =
        search.trim().toLowerCase();

      const filtered =
        activeRecords.filter(
          (record) => {
            const matchesStatus =
              statusFilter === 'all' ||
              normalizeStatus(
                record.status
              ) === statusFilter;

            const matchesRequest =
              requestFilter === 'all' ||
              String(
                record.requestId
              ) === requestFilter;

            const matchesSearch =
              !query ||
              JSON.stringify(record)
                .toLowerCase()
                .includes(query);

            return (
              matchesStatus &&
              matchesRequest &&
              matchesSearch
            );
          }
        );

      return filtered.sort(
        (a, b) => {
          const difference =
            getTimestamp(b) -
            getTimestamp(a);

          return sortOrder ===
            'newest'
            ? difference
            : -difference;
        }
      );
    }, [
      activeRecords,
      search,
      statusFilter,
      requestFilter,
      sortOrder,
    ]);

  const totalPages = Math.max(
    1,
    Math.ceil(
      filteredRecords.length /
        pageSize
    )
  );

  const currentPage = Math.min(
    Math.max(page, 1),
    totalPages
  );

  useEffect(() => {
    setPage(1);
  }, [
    activeTab,
    search,
    statusFilter,
    requestFilter,
    sortOrder,
    pageSize,
  ]);

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  const visibleRecords =
    useMemo(() => {
      const start =
        (currentPage - 1) *
        pageSize;

      return filteredRecords.slice(
        start,
        start + pageSize
      );
    }, [
      filteredRecords,
      currentPage,
      pageSize,
    ]);

  const hasActiveFilters =
    Boolean(search.trim()) ||
    statusFilter !== 'all' ||
    requestFilter !== 'all';

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setRequestFilter('all');
    setSortOrder('newest');
    setPage(1);
  };

  const changeTab = (tabId) => {
    setActiveTab(tabId);
    clearFilters();
  };

  const showExportMessage = (
    type,
    message
  ) => {
    setExportMessage({
      type,
      message,
    });

    if (exportTimerRef.current) {
      clearTimeout(
        exportTimerRef.current
      );
    }

    exportTimerRef.current =
      setTimeout(() => {
        setExportMessage(null);
      }, 4000);
  };

  const handleExport = (
    format
  ) => {
    if (
      filteredRecords.length === 0
    ) {
      return;
    }

    const date = new Date()
      .toISOString()
      .replace(/[:.]/g, '-');

    const mode = isDemo
      ? 'demo'
      : isConnected
        ? 'connected'
        : 'disconnected';

    const filename =
      `autonomous-${mode}-${activeTab}-${date}`;

    try {
      if (format === 'json') {
        const payload = {
          exportedAt:
            new Date().toISOString(),

          mode,

          dataset: activeTab,

          filters: {
            search,
            status: statusFilter,
            requestId: requestFilter,
            sortOrder,
          },

          totalRecords:
            filteredRecords.length,

          records: filteredRecords,
        };

        downloadFile(
          JSON.stringify(
            payload,
            null,
            2
          ),
          `${filename}.json`,
          'application/json;charset=utf-8'
        );
      } else if (
        format === 'csv'
      ) {
        const csvRecords =
          filteredRecords.map(
            (record) => ({
              ...record,
              _export_mode: mode,
            })
          );

        downloadFile(
          '\uFEFF' +
            recordsToCsv(
              csvRecords
            ),
          `${filename}.csv`,
          'text/csv;charset=utf-8'
        );
      } else {
        throw new Error(
          'Unsupported export format.'
        );
      }

      showExportMessage(
        'success',
        `${filteredRecords.length} records prepared for ${format.toUpperCase()} download.`
      );
    } catch (error) {
      showExportMessage(
        'error',
        error.message ||
          'Unable to export records.'
      );
    }
  };

  const summaryCards = [
    {
      label: 'Confirmed bookings',

      value:
        summary.confirmedBookings,

      description:
        `${summary.reservedBookings} reserved · ${summary.totalBookings} total`,

      icon: CalendarCheck,

      color: 'text-success',
    },

    {
      label: 'Allocated budget',

      value: formatCurrency(
        summary.allocated
      ),

      description:
        `${summary.totalBudgets} budget records`,

      icon: Wallet,

      color: 'text-muted',
    },

    {
      label: 'Completed transactions',

      value:
        summary.completedTransactions,

      description:
        `${summary.rolledBackTransactions} rolled back · ${summary.failedTransactions} failed`,

      icon: ArrowLeftRight,

      color: 'text-success',
    },

    {
      label: 'Audit events',

      value:
        summary.totalAuditEvents,

      description:
        `${summary.auditIssues} recorded issues`,

      icon: Activity,

      color: 'text-muted',
    },
  ];

  const columns =
    TABLE_COLUMNS[activeTab] || [];

  return (
    <section className="panel min-w-0">
      <div className="border-b border-line p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-line bg-subtle">
              <Database
                size={22}
                strokeWidth={1.7}
              />
            </div>

            <div className="min-w-0">
              <h2 className="text-base font-semibold tracking-tight">
                Audit database
              </h2>

              <p className="mt-1 text-xs leading-relaxed text-muted">
                Institutional records
                and transaction monitoring
              </p>
            </div>
          </div>

          <div
            className={`
              inline-flex items-center
              gap-2 rounded-lg border
              px-3 py-2
              text-[11px] font-medium
              ${
                isDemo
                  ? 'border-warning/20 bg-warning/5 text-warning'
                  : isConnected
                    ? 'border-success/20 bg-success/5 text-success'
                    : 'border-danger/20 bg-danger/5 text-danger'
              }
            `}
          >
            {isDemo ? (
              <Radio size={14} />
            ) : isConnected ? (
              <span className="h-2 w-2 rounded-full bg-success" />
            ) : (
              <WifiOff size={14} />
            )}

            {isDemo
              ? 'Demo mode'
              : isConnected
                ? 'Live connection'
                : 'Disconnected'}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {summaryCards.map(
            (item) => (
              <SummaryCard
                key={item.label}
                {...item}
              />
            )
          )}
        </div>

        <div className="mt-4">
          <BudgetDistribution
            allocated={
              summary.allocated
            }
            frozen={
              summary.frozen
            }
            utilized={
              summary.utilized
            }
            invalidCount={
              summary.invalidBudgetCount
            }
          />
        </div>

        {isDemo && (
          <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-warning/20 bg-warning/5 p-3">
            <Info
              size={16}
              className="mt-0.5 shrink-0 text-warning"
            />

            <div>
              <p className="text-xs font-medium text-warning">
                Simulation environment
              </p>

              <p className="mt-1 text-[11px] leading-relaxed text-muted">
                These records are
                simulated. No real
                institutional bookings,
                budget allocations or
                financial transactions
                are created.
              </p>
            </div>
          </div>
        )}

        {!isDemo &&
          !isConnected && (
            <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-danger/20 bg-danger/5 p-3">
              <WifiOff
                size={16}
                className="mt-0.5 shrink-0 text-danger"
              />

              <div>
                <p className="text-xs font-medium text-danger">
                  Connection interrupted
                </p>

                <p className="mt-1 text-[11px] leading-relaxed text-muted">
                  Showing the last
                  available records.
                  Data may be outdated
                  until the backend
                  connection is restored.
                </p>
              </div>
            </div>
          )}
      </div>

      <div className="border-b border-line px-4 sm:px-5">
        <div
          role="group"
          aria-label="Audit database datasets"
          className="flex gap-5 overflow-x-auto"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;

            const isActive =
              activeTab === tab.id;

            const count =
              recordsByTab[tab.id]
                .length;

            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={isActive}
                onClick={() =>
                  changeTab(tab.id)
                }
                className={`
                  relative inline-flex
                  shrink-0 items-center
                  gap-2 whitespace-nowrap
                  border-b-2
                  px-1 py-4 text-xs
                  transition-colors
                  ${
                    isActive
                      ? 'border-primary font-semibold text-foreground'
                      : 'border-transparent text-muted hover:text-foreground'
                  }
                `}
              >
                <Icon
                  size={16}
                  strokeWidth={1.7}
                />

                {tab.label}

                <span
                  className={`
                    rounded-md px-1.5
                    py-0.5 text-[10px]
                    tabular-nums
                    ${
                      isActive
                        ? 'bg-subtle text-foreground'
                        : 'bg-subtle text-muted'
                    }
                  `}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-4 border-b border-line p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">
              {currentTab.label}
            </h3>

            <p className="mt-1 text-[11px] leading-relaxed text-muted">
              {currentTab.description}
            </p>
          </div>

          <ExportMenu
            disabled={
              filteredRecords.length ===
              0
            }
            onExport={handleExport}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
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
              placeholder="Search records..."
              aria-label="Search database records"
              className="input-field pl-9"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(
                event.target.value
              )
            }
            aria-label="Filter by status"
            className="h-10 max-w-full rounded-lg border border-line bg-surface px-3 text-xs text-foreground outline-none"
          >
            <option value="all">
              All statuses
            </option>

            {availableStatuses.map(
              (status) => (
                <option
                  key={status}
                  value={status}
                >
                  {
                    getStatus(status)
                      .label
                  }
                </option>
              )
            )}
          </select>

          <select
            value={requestFilter}
            onChange={(event) =>
              setRequestFilter(
                event.target.value
              )
            }
            aria-label="Filter by request ID"
            className="h-10 max-w-[200px] rounded-lg border border-line bg-surface px-3 text-xs text-foreground outline-none"
          >
            <option value="all">
              All requests
            </option>

            {availableRequestIds.map(
              (requestId) => (
                <option
                  key={requestId}
                  value={requestId}
                >
                  {requestId}
                </option>
              )
            )}
          </select>

          <select
            value={sortOrder}
            onChange={(event) =>
              setSortOrder(
                event.target.value
              )
            }
            aria-label="Sort records"
            className="h-10 rounded-lg border border-line bg-surface px-3 text-xs text-foreground outline-none"
          >
            <option value="newest">
              Newest first
            </option>

            <option value="oldest">
              Oldest first
            </option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-2 text-[11px] text-muted hover:bg-subtle hover:text-foreground"
            >
              <X size={14} />

              Clear
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-muted">
            {filteredRecords.length}{' '}
            of {activeRecords.length}{' '}
            records
          </p>

          <div className="flex items-center gap-1.5 text-[10px] text-muted">
            <Lock size={12} />

            Read-only database view
          </div>
        </div>
      </div>

      {exportMessage && (
        <div
          role={
            exportMessage.type ===
            'error'
              ? 'alert'
              : 'status'
          }
          className={`
            mx-4 mt-4 flex
            items-start gap-2.5
            rounded-lg border p-3
            ${
              exportMessage.type ===
              'success'
                ? 'border-success/20 bg-success/5'
                : 'border-danger/20 bg-danger/5'
            }
          `}
        >
          {exportMessage.type ===
          'success' ? (
            <CheckCircle2
              size={16}
              className="shrink-0 text-success"
            />
          ) : (
            <AlertTriangle
              size={16}
              className="shrink-0 text-danger"
            />
          )}

          <p className="min-w-0 flex-1 text-xs leading-relaxed">
            {exportMessage.message}
          </p>

          <button
            type="button"
            aria-label="Dismiss export message"
            onClick={() =>
              setExportMessage(null)
            }
            className="text-muted hover:text-foreground"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {visibleRecords.length === 0 ? (
        <EmptyState
          type={activeTab}
          hasRecords={
            activeRecords.length > 0
          }
          onClear={clearFilters}
        />
      ) : (
        <div className="min-w-0 overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left">
            <thead className="border-b border-line bg-background">
              <tr>
                {columns.map(
                  (column) => (
                    <th
                      key={column}
                      scope="col"
                      className="whitespace-nowrap px-4 py-3 text-[10px] font-medium uppercase tracking-wider text-muted"
                    >
                      {column}
                    </th>
                  )
                )}

                <th
                  scope="col"
                  className="w-12 px-3 py-3"
                >
                  <span className="sr-only">
                    Record details
                  </span>
                </th>
              </tr>
            </thead>

            <tbody>
              {visibleRecords.map(
                (record, index) => (
                  <RecordRow
                    key={`${activeTab}-${
                      record.id ||
                      `${currentPage}-${index}`
                    }`}
                    record={record}
                    type={activeTab}
                    columnCount={
                      columns.length
                    }
                  />
                )
              )}
            </tbody>
          </table>
        </div>
      )}

      <Pagination
        page={currentPage}
        totalPages={totalPages}
        pageSize={pageSize}
        totalRecords={
          filteredRecords.length
        }
        onPageChange={setPage}
        onPageSizeChange={
          setPageSize
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-b-xl border-t border-line bg-background px-4 py-3">
        <div className="flex items-center gap-2 text-[10px] text-muted">
          <Database size={13} />

          <span>
            {
              recordsByTab.bookings
                .length
            }{' '}
            bookings
          </span>

          <span>·</span>

          <span>
            {
              recordsByTab.budgets
                .length
            }{' '}
            budgets
          </span>

          <span>·</span>

          <span>
            {
              recordsByTab.transactions
                .length
            }{' '}
            transactions
          </span>
        </div>

        <div className="flex items-center gap-1.5 text-[10px] text-muted">
          <Layers size={12} />

          Institutional record store
        </div>
      </div>
    </section>
  );
}
