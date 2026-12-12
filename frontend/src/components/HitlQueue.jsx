import {
  useState,
  useMemo,
  useEffect,
  useRef,
} from 'react';

import {
  ShieldCheck,
  ShieldAlert,
  Clock,
  CheckCircle2,
  XCircle,
  Search,
  ChevronDown,
  ChevronUp,
  Fingerprint,
  Copy,
  Check,
  Lock,
  FileText,
  BookOpen,
  User,
  CalendarDays,
  AlertTriangle,
  Loader2,
  Inbox,
  History,
  X,
  Info,
  Workflow,
  ArrowRight,
  ListChecks,
  Forward,
  Paperclip,
} from 'lucide-react';

import { useAuth } from '../auth/AuthContext';

import {
  canReviewRequests,
  canReviewApproval,
  getApprovalPermissions,
  filterVisibleApprovals,
  getRoleLabel,
} from '../auth/permissions';

const STATUS_CONFIG = {
  pending: {
    label: 'Awaiting approval',
    icon: Clock,
    text: 'text-warning',
    background: 'bg-warning/10',
    border: 'border-warning/20',
  },

  approved: {
    label: 'Approved',
    icon: CheckCircle2,
    text: 'text-success',
    background: 'bg-success/10',
    border: 'border-success/20',
  },

  rejected: {
    label: 'Rejected',
    icon: XCircle,
    text: 'text-danger',
    background: 'bg-danger/10',
    border: 'border-danger/20',
  },

  unknown: {
    label: 'Unknown status',
    icon: Info,
    text: 'text-muted',
    background: 'bg-subtle',
    border: 'border-line',
  },
};

const FILTERS = [
  { value: 'all', label: 'All requests' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
];

const DECISIONS = {
  approve: {
    title: 'Confirm final approval',
    label: 'Approve request',
    icon: CheckCircle2,
    description:
      'This action grants final authorization and allows the workflow to proceed to execution.',
  },

  forward: {
    title: 'Approve and forward request',
    label: 'Approve & Forward',
    icon: Forward,
    description:
      'This action endorses the request at your level and forwards it to the next higher authority.',
  },

  reject: {
    title: 'Reject request',
    label: 'Reject request',
    icon: XCircle,
    description:
      'This action terminates the approval process and prevents workflow execution.',
  },
};

function getStatus(status) {
  return STATUS_CONFIG[status] ||
    STATUS_CONFIG.unknown;
}

function formatDate(value) {
  if (!value) return 'Unavailable';

  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) {
    return 'Unavailable';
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

function getTimestamp(value) {
  const timestamp = new Date(value || 0)
    .getTime();

  return Number.isFinite(timestamp)
    ? timestamp
    : 0;
}

function stringifyValue(value) {
  if (value === null || value === undefined) {
    return 'Unavailable';
  }

  if (typeof value === 'object') {
    return JSON.stringify(value, null, 2);
  }

  return String(value);
}

function formatFileSize(value) {
  const bytes = Number(value);

  if (!Number.isFinite(bytes) || bytes < 0) {
    return 'Unknown size';
  }

  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(
    bytes / (1024 * 1024)
  ).toFixed(2)} MB`;
}

// Hashes the backend's canonical plan string verbatim (no re-serialization),
// so Python and JS can never disagree on key order / spacing / float format.
async function verifyPlanHash(plan, expectedHash, canonical) {
  if ((!plan && !canonical) || !expectedHash) {
    throw new Error('Execution plan or plan hash is missing.');
  }

  if (!globalThis.crypto?.subtle) {
    throw new Error('Plan verification requires localhost or HTTPS.');
  }

  const encoded = new TextEncoder().encode(
    canonical ?? JSON.stringify(plan)
  );

  const buffer = await crypto.subtle.digest('SHA-256', encoded);

  const calculatedHash = Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');

  if (calculatedHash !== expectedHash) {
    throw new Error(
      'Plan integrity verification failed. Review the latest execution plan.'
    );
  }

  return true;
}

function StatusBadge({ status }) {
  const config = getStatus(status);
  const Icon = config.icon;

  return (
    <span
      className={`
        inline-flex shrink-0 items-center
        gap-1.5 rounded-md border px-2.5 py-1.5
        text-[11px] font-medium
        ${config.text}
        ${config.background}
        ${config.border}
      `}
    >
      <Icon size={13} />
      {config.label}
    </span>
  );
}

function StatCard({
  label,
  value,
  description,
  icon: Icon,
  color,
}) {
  return (
    <div className="rounded-lg border border-line bg-background p-4">

      <div className="flex items-center justify-between gap-3">

        <span className="text-xs font-medium text-muted">
          {label}
        </span>

        <Icon
          size={17}
          strokeWidth={1.7}
          className={color}
        />

      </div>

      <p className="mt-3 text-2xl font-semibold tracking-tight tabular-nums">
        {value}
      </p>

      <p className="mt-1 text-[11px] leading-relaxed text-muted">
        {description}
      </p>

    </div>
  );
}

function DetailField({
  label,
  value,
  icon: Icon,
}) {
  return (
    <div className="min-w-0">

      <div className="flex items-center gap-1.5 text-muted">

        {Icon && (
          <Icon size={13} strokeWidth={1.7} />
        )}

        <span className="text-[11px]">
          {label}
        </span>

      </div>

      <p className="mt-1.5 break-words text-xs font-medium leading-relaxed text-foreground">
        {value || 'Unavailable'}
      </p>

    </div>
  );
}

function CollapsibleSection({
  title,
  description,
  icon: Icon,
  defaultOpen = false,
  children,
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="overflow-hidden rounded-lg border border-line">

      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((previous) => !previous)}
        className="flex w-full items-center gap-3 bg-background p-3.5 text-left transition-colors hover:bg-subtle"
      >

        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-surface text-muted">

          <Icon size={16} strokeWidth={1.7} />

        </div>

        <div className="min-w-0 flex-1">

          <p className="text-xs font-medium">
            {title}
          </p>

          {description && (
            <p className="mt-1 text-[11px] leading-relaxed text-muted">
              {description}
            </p>
          )}

        </div>

        {open ? (
          <ChevronUp size={16} className="text-muted" />
        ) : (
          <ChevronDown size={16} className="text-muted" />
        )}

      </button>

      {open && (
        <div className="border-t border-line bg-surface p-4">
          {children}
        </div>
      )}

    </div>
  );
}

function PlanStep({
  step,
  index,
  isLast,
}) {
  const isObject =
    step !== null &&
    typeof step === 'object' &&
    !Array.isArray(step);

  const title = isObject
    ? step.title ||
      step.name ||
      step.action ||
      step.task ||
      step.type ||
      step.id ||
      `Step ${index + 1}`
    : stringifyValue(step);

  const description = isObject
    ? step.description ||
      step.message ||
      step.details
    : null;

  return (
    <div className="relative flex gap-3">

      {!isLast && (
        <div className="absolute bottom-0 left-[14px] top-8 w-px bg-line" />
      )}

      <div className="relative z-10 flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg border border-line bg-subtle font-mono text-[11px] text-muted">

        {String(index + 1).padStart(2, '0')}

      </div>

      <div className="min-w-0 flex-1 pb-4">

        <p className="break-words text-xs font-medium">
          {stringifyValue(title)}
        </p>

        {description && (
          <p className="mt-1 whitespace-pre-wrap break-words text-[11px] leading-relaxed text-muted">
            {stringifyValue(description)}
          </p>
        )}

        {isObject && step.id && (
          <p className="mt-1 break-all font-mono text-[10px] text-muted">
            ID: {stringifyValue(step.id)}
          </p>
        )}

        {isObject && (
          <details className="mt-2">

            <summary className="cursor-pointer text-[11px] text-muted">
              Step data
            </summary>

            <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap break-all rounded-md border border-line bg-background p-3 font-mono text-[10px] text-muted">
              {JSON.stringify(step, null, 2)}
            </pre>

          </details>
        )}

      </div>

    </div>
  );
}

function ExecutionPlan({ plan }) {
  if (!plan) {
    return (
      <p className="text-xs text-muted">
        No execution plan was supplied.
      </p>
    );
  }

  const steps = Array.isArray(plan)
    ? plan
    : [
        plan.steps,
        plan.nodes,
        plan.tasks,
        plan.actions,
      ].find(Array.isArray) || [];

  return (
    <div className="space-y-3">

      {steps.length > 0 && (
        <>

          <div className="flex items-center justify-between">

            <p className="text-xs font-medium">
              Plan steps
            </p>

            <span className="rounded-md border border-line bg-subtle px-2 py-1 text-[10px] text-muted">
              {steps.length} steps
            </span>

          </div>

          <div className="pt-2">

            {steps.map((step, index) => (
              <PlanStep
                key={index}
                step={step}
                index={index}
                isLast={index === steps.length - 1}
              />
            ))}

          </div>

        </>
      )}

      <details
        open={steps.length === 0}
        className="rounded-lg border border-line bg-background p-3"
      >

        <summary className="cursor-pointer text-xs font-medium">
          Complete plan data
        </summary>

        <pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-muted">
          {stringifyValue(plan)}
        </pre>

      </details>

    </div>
  );
}

function PolicyCitations({ citations }) {
  const records = Array.isArray(citations)
    ? citations
    : citations
      ? [citations]
      : [];

  if (records.length === 0) {
    return (
      <p className="text-xs text-muted">
        No policy citations were supplied.
      </p>
    );
  }

  return (
    <div className="space-y-3">

      {records.map((citation, index) => {
        const isObject =
          citation !== null &&
          typeof citation === 'object';

        const title = isObject
          ? citation.title ||
            citation.rule ||
            citation.policy ||
            citation.id ||
            `Policy reference ${index + 1}`
          : `Policy reference ${index + 1}`;

        const description = isObject
          ? citation.description ||
            citation.text ||
            citation.content ||
            citation.excerpt ||
            citation.message
          : citation;

        return (
          <div
            key={index}
            className="rounded-lg border border-line bg-background p-3"
          >

            <div className="flex items-start gap-2">

              <BookOpen
                size={15}
                className="mt-0.5 shrink-0 text-muted"
              />

              <div className="min-w-0 flex-1">

                <p className="break-words text-xs font-medium">
                  {stringifyValue(title)}
                </p>

                {description && (
                  <p className="mt-2 whitespace-pre-wrap break-words text-[11px] leading-relaxed text-muted">
                    {stringifyValue(description)}
                  </p>
                )}

                {isObject && citation.source && (
                  <p className="mt-2 break-all text-[10px] text-muted">
                    Source: {stringifyValue(citation.source)}
                  </p>
                )}

                {isObject && (
                  <details className="mt-2">

                    <summary className="cursor-pointer text-[11px] text-muted">
                      Citation data
                    </summary>

                    <pre className="mt-2 max-h-52 overflow-auto whitespace-pre-wrap break-all font-mono text-[10px] text-muted">
                      {JSON.stringify(citation, null, 2)}
                    </pre>

                  </details>
                )}

              </div>

            </div>

          </div>
        );
      })}

    </div>
  );
}

function PlanIntegrity({
  plan,
  planHash,
  canonical,
}) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState('');
  const [verification, setVerification] =
    useState('idle');

  const timerRef = useRef(null);

  useEffect(() => {
    let cancelled = false;

    setVerification('checking');

    verifyPlanHash(plan, planHash, canonical)
      .then(() => {
        if (!cancelled) {
          setVerification('verified');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setVerification('failed');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [plan, planHash, canonical]);

  useEffect(() => {
    return () => clearTimeout(timerRef.current);
  }, []);

  const copyHash = async () => {
    if (!planHash) return;

    setCopyError('');

    try {
      await navigator.clipboard.writeText(
        String(planHash)
      );

      setCopied(true);

      clearTimeout(timerRef.current);

      timerRef.current = setTimeout(
        () => setCopied(false),
        2000
      );

    } catch {
      setCopyError(
        'Unable to copy automatically. Select and copy the hash manually.'
      );
    }
  };

  return (
    <div className="rounded-lg border border-line bg-background p-4">

      <div className="flex flex-wrap items-center justify-between gap-3">

        <div className="flex items-center gap-2">

          <Fingerprint
            size={17}
            className="text-muted"
          />

          <span className="text-xs font-medium">
            Plan integrity
          </span>

        </div>

        <span
          className={`text-[10px] ${
            verification === 'verified'
              ? 'text-success'
              : verification === 'failed'
                ? 'text-danger'
                : 'text-muted'
          }`}
        >

          {verification === 'verified'
            ? 'SHA-256 verified'
            : verification === 'failed'
              ? 'Verification failed'
              : 'Verifying plan...'}

        </span>

      </div>

      <p className="mt-2 text-[11px] leading-relaxed text-muted">
        Authorization is associated with the supplied execution plan hash.
      </p>

      <div className="mt-3 flex items-center gap-2">

        <code className="min-w-0 flex-1 select-all break-all rounded-md border border-line bg-surface p-2.5 font-mono text-[10px] text-muted">
          {planHash || 'No plan hash available'}
        </code>

        <button
          type="button"
          disabled={!planHash}
          onClick={copyHash}
          aria-label="Copy plan hash"
          className="btn-icon shrink-0 disabled:opacity-40"
        >

          {copied ? (
            <Check size={15} className="text-success" />
          ) : (
            <Copy size={15} />
          )}

        </button>

      </div>

      {copyError && (
        <p className="mt-2 text-[11px] text-danger">
          {copyError}
        </p>
      )}

    </div>
  );
}

function SupportingDocuments({ attachments }) {
  const files = Array.isArray(attachments)
    ? attachments
    : [];

  if (files.length === 0) {
    return (
      <p className="text-xs text-muted">
        No supporting documents attached.
      </p>
    );
  }

  return (
    <div className="space-y-3">

      {files.map((file, index) => (
        <div
          key={`${file.name}-${index}`}
          className="flex min-w-0 items-center gap-3 rounded-lg border border-line bg-background p-3"
        >

          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-subtle text-muted">

            <FileText size={19} />

          </div>

          <div className="min-w-0 flex-1">

            <p className="break-all text-xs font-medium">
              {file.name || 'Unnamed document'}
            </p>

            <p className="mt-1 text-[11px] text-muted">
              {formatFileSize(file.size)}
              {' · '}
              {file.type || 'Document'}
            </p>

          </div>

          <span className="shrink-0 rounded-md border border-line px-2 py-1 text-[10px] text-muted">
            Metadata
          </span>

        </div>
      ))}

      <div className="flex items-start gap-2 rounded-lg border border-line bg-subtle p-3">

        <Info
          size={15}
          className="mt-0.5 shrink-0 text-muted"
        />

        <p className="text-[11px] leading-relaxed text-muted">
          Document metadata is available. File preview and download require backend document storage integration.
        </p>

      </div>

    </div>
  );
}

function ApprovalHistory({ item }) {
  const history = Array.isArray(item.approvalHistory)
    ? item.approvalHistory
    : [];

  return (
    <div className="space-y-4">

      <div className="flex gap-3">

        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-subtle">

          <FileText size={15} />

        </div>

        <div className="min-w-0 flex-1">

          <p className="text-xs font-medium">
            Request submitted
          </p>

          <p className="mt-1 text-[11px] text-muted">
            {item.requesterRole || item.requestedBy}
            {' · '}
            {item.requesterId || 'Unknown account'}
          </p>

          <p className="mt-1 text-[10px] text-muted">
            {formatDate(item.createdAt)}
          </p>

        </div>

      </div>

      {history.map((record, index) => {
        const rejected = record.action === 'rejected';
        const forwarded = record.action === 'forwarded';

        const Icon = rejected
          ? XCircle
          : forwarded
            ? Forward
            : CheckCircle2;

        return (
          <div
            key={`${record.timestamp}-${index}`}
            className="flex gap-3"
          >

            <div
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border ${
                rejected
                  ? 'border-danger/20 bg-danger/10 text-danger'
                  : 'border-success/20 bg-success/10 text-success'
              }`}
            >

              <Icon size={15} />

            </div>

            <div className="min-w-0 flex-1">

              <p className="text-xs font-medium">

                {rejected
                  ? 'Request rejected'
                  : forwarded
                    ? 'Approved and forwarded'
                    : 'Final approval granted'}

              </p>

              <p className="mt-1 text-[11px] text-muted">
                {getRoleLabel(record.role)}
                {' · '}
                {record.reviewerId}
              </p>

              {forwarded && record.nextAuthority && (
                <p className="mt-2 flex items-center gap-2 text-xs font-medium">

                  {record.role}

                  <ArrowRight size={13} />

                  {record.nextAuthority}

                </p>
              )}

              {record.reason && (
                <p className="mt-2 whitespace-pre-wrap break-words rounded-md border border-line bg-background p-2.5 text-[11px]">
                  {record.reason}
                </p>
              )}

              <p className="mt-2 text-[10px] text-muted">
                {formatDate(record.timestamp)}
              </p>

            </div>

          </div>
        );
      })}

      {item.status === 'pending' && (
        <div className="flex gap-3">

          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-warning/20 bg-warning/10 text-warning">

            <Clock size={15} />

          </div>

          <div className="min-w-0 flex-1">

            <p className="text-xs font-medium">
              Awaiting {item.requiredRole} authorization
            </p>

            <p className="mt-1 text-[11px] text-muted">
              Current approval stage
            </p>

          </div>

        </div>
      )}

    </div>
  );
}

function DecisionDialog({
  item,
  action,
  role,
  reviewerId,
  permissions,
  processing,
  error,
  onConfirm,
  onClose,
}) {
  const [reason, setReason] = useState('');
  const [acknowledged, setAcknowledged] =
    useState(false);

  const dialogRef = useRef(null);
  const closeRef = useRef(null);

  const config = DECISIONS[action];
  const Icon = config.icon;

  const isReject = action === 'reject';
  const isForward = action === 'forward';

  useEffect(() => {
    const previousFocus = document.activeElement;

    closeRef.current?.focus();

    return () => previousFocus?.focus?.();
  }, []);

  useEffect(() => {
    const previousOverflow =
      document.body.style.overflow;

    document.body.style.overflow = 'hidden';

    const handleKey = (event) => {
      if (event.key === 'Escape' && !processing) {
        onClose();
      }

      if (event.key !== 'Tab') return;

      const elements = Array.from(
        dialogRef.current?.querySelectorAll(
          'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), [tabindex="0"]'
        ) || []
      );

      const first = elements[0];
      const last = elements[elements.length - 1];

      if (!first || !last) return;

      if (
        event.shiftKey &&
        document.activeElement === first
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        document.activeElement === last
      ) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleKey);

    return () => {
      document.body.style.overflow =
        previousOverflow;

      window.removeEventListener(
        'keydown',
        handleKey
      );
    };
  }, [processing, onClose]);

  const canConfirm =
    !processing &&
    acknowledged &&
    Boolean(permissions[action]) &&
    (!isReject || Boolean(reason.trim()));

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm"
      onClick={(event) => {
        if (
          event.target === event.currentTarget &&
          !processing
        ) {
          onClose();
        }
      }}
    >

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="approval-dialog-title"
        className="w-full max-w-lg overflow-hidden rounded-xl border border-line bg-surface shadow-xl"
      >

        <div className="flex items-start gap-3 border-b border-line p-5">

          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border ${
              isReject
                ? 'border-danger/20 bg-danger/10 text-danger'
                : 'border-line bg-subtle'
            }`}
          >

            <Icon size={22} />

          </div>

          <div className="min-w-0 flex-1">

            <h3
              id="approval-dialog-title"
              className="text-base font-semibold"
            >
              {config.title}
            </h3>

            <p className="mt-1 text-xs leading-relaxed text-muted">
              {config.description}
            </p>

          </div>

          <button
            ref={closeRef}
            type="button"
            disabled={processing}
            onClick={onClose}
            aria-label="Close dialog"
            className="btn-icon"
          >

            <X size={18} />

          </button>

        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();

            if (canConfirm) {
              onConfirm(reason.trim());
            }
          }}
        >

          <div className="max-h-[65vh] space-y-4 overflow-y-auto p-5">

            <div className="space-y-4 rounded-lg border border-line bg-background p-4">

              <DetailField
                label="Request ID"
                value={item.id}
                icon={FileText}
              />

              <p className="whitespace-pre-wrap break-words text-xs leading-relaxed">
                {item.request}
              </p>

              <div className="grid grid-cols-2 gap-4">

                <DetailField
                  label="Reviewing authority"
                  value={getRoleLabel(role)}
                  icon={ShieldCheck}
                />

                <DetailField
                  label="Reviewer account"
                  value={reviewerId}
                  icon={User}
                />

              </div>

              {isForward && (
                <div className="flex items-center gap-3 rounded-lg border border-line bg-subtle p-3">

                  <Forward size={17} />

                  <div>

                    <p className="text-[11px] text-muted">
                      Forward to
                    </p>

                    <p className="mt-1 text-xs font-semibold">
                      {getRoleLabel(
                        permissions.nextAuthority
                      )}
                    </p>

                  </div>

                </div>
              )}

            </div>

            <PlanIntegrity
              plan={item.plan}
              planHash={item.plan_hash}
              canonical={item.plan_canonical}
            />

            <div>

              <label
                htmlFor="approval-reason"
                className="text-xs font-medium"
              >

                {isReject
                  ? 'Rejection reason *'
                  : 'Reviewer remarks (optional)'}

              </label>

              <textarea
                id="approval-reason"
                value={reason}
                onChange={(event) =>
                  setReason(event.target.value)
                }
                disabled={processing}
                required={isReject}
                maxLength={1000}
                rows={3}
                placeholder={
                  isReject
                    ? 'Explain why the request is rejected...'
                    : 'Add remarks for the approval record...'
                }
                className="mt-2 w-full resize-y rounded-lg border border-line bg-background p-3 text-xs outline-none focus:border-primary"
              />

            </div>

            <label className="flex items-start gap-3 rounded-lg border border-line bg-background p-3">

              <input
                type="checkbox"
                checked={acknowledged}
                disabled={processing}
                onChange={(event) =>
                  setAcknowledged(event.target.checked)
                }
                className="mt-0.5 h-4 w-4 accent-zinc-600"
              />

              <span className="text-xs leading-relaxed">
                I have reviewed the request, execution plan and applicable policy information, and confirm this decision.
              </span>

            </label>

            {item.isDemo && (
              <p className="text-[11px] leading-relaxed text-muted">
                Demo authorization only. No real institutional permission or financial transaction is created.
              </p>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-danger/20 bg-danger/5 p-3 text-xs text-danger"
              >

                <AlertTriangle
                  size={16}
                  className="shrink-0"
                />

                {error}

              </div>
            )}

          </div>

          <div className="flex flex-wrap justify-end gap-2 border-t border-line p-4">

            <button
              type="button"
              disabled={processing}
              onClick={onClose}
              className="btn-secondary"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={!canConfirm}
              className={`btn-primary disabled:cursor-not-allowed disabled:opacity-50 ${
                isReject
                  ? '!bg-danger !text-white'
                  : ''
              }`}
            >

              {processing ? (
                <Loader2
                  size={15}
                  className="animate-spin"
                />
              ) : (
                <Icon size={15} />
              )}

              {processing
                ? 'Processing...'
                : config.label}

            </button>

          </div>

        </form>

      </div>

    </div>
  );
}

function ApprovalCard({
  item,
  role,
  reviewerId,
  processing,
  onDecision,
  canForward,
}) {
  const isPending = item.status === 'pending';
  const isApproved = item.status === 'approved';
  const isRejected = item.status === 'rejected';

  const permissions = getApprovalPermissions(
    role,
    item,
    reviewerId
  );

  const assigned = canReviewApproval(
    role,
    item,
    reviewerId
  );

  const hasPlan = Boolean(
    item.plan && item.plan_hash
  );

  const attachments = Array.isArray(item.attachments)
    ? item.attachments
    : [];

  const citationCount = Array.isArray(item.citations)
    ? item.citations.length
    : item.citations
      ? 1
      : 0;

  const minimumAuthority =
    item.approvalPolicy?.minimumAuthority ||
    item.minimumAuthority ||
    'Unavailable';

  let restrictionMessage =
    'Only the assigned reviewing authority can make a decision.';

  if (item.requesterId === reviewerId) {
    restrictionMessage =
      'You cannot authorize your own request.';
  } else if (!hasPlan) {
    restrictionMessage =
      'Authorization is blocked because the execution plan or hash is missing.';
  } else if (!canReviewRequests(role)) {
    restrictionMessage =
      'Your account has read-only access to this request.';
  }

  return (
    <article className="overflow-hidden rounded-xl border border-line bg-surface">

      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-4 sm:p-5">

        <div className="min-w-0 flex-1">

          <div className="flex flex-wrap items-center gap-2">

            <span className="font-mono text-[11px] font-medium text-muted">
              {item.id}
            </span>

            {item.isDemo && (
              <span className="rounded-md border border-line bg-subtle px-2 py-1 text-[10px] text-muted">
                Demo
              </span>
            )}

          </div>

          <h3 className="mt-3 whitespace-pre-wrap break-words text-sm font-semibold leading-relaxed">
            {item.request || 'Institutional request'}
          </h3>

        </div>

        <StatusBadge status={item.status} />

      </div>

      <div className="space-y-4 p-4 sm:p-5">

        <div className="grid grid-cols-2 gap-4 rounded-lg border border-line bg-background p-4">

          <DetailField
            label="Requested by"
            value={getRoleLabel(
              item.requesterRole || item.requestedBy
            )}
            icon={User}
          />

          <DetailField
            label="Requester account"
            value={item.requesterId}
            icon={User}
          />

          <DetailField
            label="Assigned authority"
            value={item.requiredRole}
            icon={ShieldCheck}
          />

          <DetailField
            label="Submitted at"
            value={formatDate(item.createdAt)}
            icon={CalendarDays}
          />

        </div>

        <div className="rounded-lg border border-line bg-background p-4">

          <div className="flex items-center gap-2">

            <ShieldCheck
              size={16}
              className="text-muted"
            />

            <p className="text-xs font-medium">
              Approval policy
            </p>

          </div>

          <p className="mt-2 text-xs leading-relaxed">
            {item.approvalPolicy?.policyName ||
              'Institutional authorization'}
          </p>

          <div className="mt-4 grid grid-cols-2 gap-4">

            <DetailField
              label="Minimum final authority"
              value={minimumAuthority}
            />

            <DetailField
              label="Current authority"
              value={item.requiredRole}
            />

          </div>

          {isPending && assigned && !permissions.approve && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-warning/20 bg-warning/5 p-3">

              <AlertTriangle
                size={15}
                className="mt-0.5 shrink-0 text-warning"
              />

              <p className="text-[11px] leading-relaxed text-muted">
                Final approval is not permitted at your authority level. Endorse and forward this request or reject it.
              </p>

            </div>
          )}

        </div>

        <CollapsibleSection
          title="Supporting documents"
          description={`${attachments.length} attached documents`}
          icon={Paperclip}
        >

          <SupportingDocuments
            attachments={attachments}
          />

        </CollapsibleSection>

        <CollapsibleSection
          title="Execution plan"
          description="Review the proposed workflow operations"
          icon={ListChecks}
        >

          <ExecutionPlan plan={item.plan} />

        </CollapsibleSection>

        <CollapsibleSection
          title="Policy citations"
          description={`${citationCount} policy references supplied`}
          icon={BookOpen}
        >

          <PolicyCitations
            citations={item.citations}
          />

        </CollapsibleSection>

        <CollapsibleSection
          title="Approval history"
          description="Review endorsements and authorization decisions"
          icon={History}
          defaultOpen
        >

          <ApprovalHistory item={item} />

        </CollapsibleSection>

        <PlanIntegrity
          plan={item.plan}
          planHash={item.plan_hash}
          canonical={item.plan_canonical}
        />

        {(isApproved || isRejected) && (
          <div className="rounded-lg border border-line bg-background p-4">

            <div className="flex items-center gap-2">

              {isApproved ? (
                <CheckCircle2
                  size={16}
                  className="text-success"
                />
              ) : (
                <XCircle
                  size={16}
                  className="text-danger"
                />
              )}

              <p className="text-xs font-medium">
                Final decision record
              </p>

            </div>

            <div className="mt-4 grid grid-cols-2 gap-4">

              <DetailField
                label="Reviewed by"
                value={stringifyValue(item.reviewedBy)}
                icon={User}
              />

              <DetailField
                label="Reviewer account"
                value={item.reviewerId}
                icon={User}
              />

              <DetailField
                label="Reviewed at"
                value={formatDate(item.reviewedAt)}
                icon={CalendarDays}
              />

            </div>

            {item.reason && (
              <div className="mt-4 border-t border-line pt-3">

                <p className="text-[11px] text-muted">
                  Decision remarks
                </p>

                <p className="mt-2 whitespace-pre-wrap break-words text-xs leading-relaxed">
                  {item.reason}
                </p>

              </div>
            )}

          </div>
        )}

      </div>

      {isPending && (
        <div className="border-t border-line bg-background p-4">

          {assigned && hasPlan ? (
            <div className="space-y-4">

              <div className="flex items-center gap-2 text-[11px] text-muted">

                <ShieldCheck
                  size={15}
                  className="text-success"
                />

                Assigned reviewer: {role} · {reviewerId}

              </div>

              <div className="flex flex-wrap justify-end gap-2">

                <button
                  type="button"
                  disabled={
                    processing ||
                    !permissions.reject
                  }
                  onClick={() =>
                    onDecision(item, 'reject')
                  }
                  className="btn-secondary disabled:opacity-40"
                >

                  <XCircle size={15} />

                  Reject

                </button>

                {permissions.forward && (
                  <button
                    type="button"
                    disabled={
                      processing ||
                      !canForward
                    }
                    title={`Forward to ${permissions.nextAuthority}`}
                    onClick={() =>
                      onDecision(item, 'forward')
                    }
                    className="btn-secondary disabled:opacity-40"
                  >

                    <Forward size={15} />

                    Approve & Forward

                    <ArrowRight size={13} />

                    {permissions.nextAuthority}

                  </button>
                )}

                <button
                  type="button"
                  disabled={
                    processing ||
                    !permissions.approve
                  }
                  title={
                    permissions.approve
                      ? 'Grant final authorization'
                      : `Requires ${minimumAuthority} authorization`
                  }
                  onClick={() =>
                    onDecision(item, 'approve')
                  }
                  className="btn-primary disabled:cursor-not-allowed disabled:opacity-40"
                >

                  <CheckCircle2 size={15} />

                  Approve

                </button>

              </div>

              {permissions.forward && !canForward && (
                <p className="text-[11px] text-muted">
                  Forwarding will be enabled after the dashboard integration is completed.
                </p>
              )}

            </div>
          ) : (
            <div className="flex items-start gap-2.5">

              <Lock
                size={16}
                className="mt-0.5 shrink-0 text-muted"
              />

              <p className="text-xs leading-relaxed text-muted">
                {restrictionMessage}
              </p>

            </div>
          )}

        </div>
      )}

    </article>
  );
}

function EmptyState({
  hasRequests,
  onClear,
}) {
  const Icon = hasRequests
    ? Search
    : Inbox;

  return (
    <div className="flex min-h-[280px] flex-col items-center justify-center rounded-xl border border-dashed border-line px-5 py-10 text-center">

      <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-line bg-subtle text-muted">

        <Icon size={24} strokeWidth={1.6} />

      </div>

      <h3 className="mt-4 text-sm font-semibold">

        {hasRequests
          ? 'No matching requests'
          : 'No approval requests'}

      </h3>

      <p className="mt-2 max-w-sm text-xs leading-relaxed text-muted">

        {hasRequests
          ? 'Change your search or selected filters to find a request.'
          : 'Requests assigned to your authority will appear here when they require your authorization.'}

      </p>

      {hasRequests && (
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

export default function HitlQueue({
  role: suppliedRole,
  approvals = [],
  onApprove,
  onForward,
  onReject,
}) {
  const { user } = useAuth();

  const role = user?.role || suppliedRole || 'Student';
  const reviewerId = user?.id || null;

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');

  const [assignedOnly, setAssignedOnly] =
    useState(false);

  const [dialog, setDialog] = useState(null);

  const [processing, setProcessing] =
    useState(false);

  const [decisionError, setDecisionError] =
    useState('');

  const [notification, setNotification] =
    useState(null);

  const processingLock = useRef(false);
  const notificationTimer = useRef(null);
  const mountedRef = useRef(false);
  const latestApprovals = useRef(approvals);

  const isReviewer = canReviewRequests(role);

  useEffect(() => {
    latestApprovals.current = approvals;
  }, [approvals]);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      clearTimeout(notificationTimer.current);
    };
  }, []);

  const records = useMemo(() => {
    return filterVisibleApprovals(
      approvals,
      role,
      reviewerId
    )
      .slice()
      .sort((first, second) => {
        if (
          first.status === 'pending' &&
          second.status !== 'pending'
        ) {
          return -1;
        }

        if (
          first.status !== 'pending' &&
          second.status === 'pending'
        ) {
          return 1;
        }

        return (
          getTimestamp(
            second.updatedAt || second.createdAt
          ) -
          getTimestamp(
            first.updatedAt || first.createdAt
          )
        );
      });
  }, [approvals, role, reviewerId]);

  const stats = useMemo(() => {
    return {
      total: records.length,

      pending: records.filter(
        (item) => item.status === 'pending'
      ).length,

      approved: records.filter(
        (item) => item.status === 'approved'
      ).length,

      rejected: records.filter(
        (item) => item.status === 'rejected'
      ).length,

      assigned: records.filter(
        (item) =>
          canReviewApproval(
            role,
            item,
            reviewerId
          )
      ).length,
    };
  }, [records, role, reviewerId]);

  const filteredRecords = useMemo(() => {
    const query = search.trim().toLowerCase();

    return records.filter((item) => {
      if (
        filter !== 'all' &&
        item.status !== filter
      ) {
        return false;
      }

      if (
        assignedOnly &&
        !canReviewApproval(
          role,
          item,
          reviewerId
        )
      ) {
        return false;
      }

      if (!query) return true;

      return JSON.stringify(item)
        .toLowerCase()
        .includes(query);
    });
  }, [
    records,
    filter,
    search,
    assignedOnly,
    role,
    reviewerId,
  ]);

  const pendingRecords = filteredRecords.filter(
    (item) => item.status === 'pending'
  );

  const historyRecords = filteredRecords.filter(
    (item) => item.status !== 'pending'
  );

  const hasDemoRecords = records.some(
    (item) => item.isDemo
  );

  const statItems = [
    {
      label: 'Total requests',
      value: stats.total,
      description: 'Visible authorization records',
      icon: Inbox,
      color: 'text-muted',
    },

    {
      label: 'Pending',
      value: stats.pending,
      description: `${stats.assigned} assigned to you`,
      icon: Clock,
      color: 'text-warning',
    },

    {
      label: 'Approved',
      value: stats.approved,
      description: 'Final authorization granted',
      icon: CheckCircle2,
      color: 'text-success',
    },

    {
      label: 'Rejected',
      value: stats.rejected,
      description: 'Authorization declined',
      icon: XCircle,
      color: 'text-danger',
    },
  ];

  const showNotification = (type, message) => {
    clearTimeout(notificationTimer.current);

    setNotification({
      type,
      message,
    });

    notificationTimer.current = setTimeout(
      () => {
        if (mountedRef.current) {
          setNotification(null);
        }
      },
      6000
    );
  };

  const clearFilters = () => {
    setSearch('');
    setFilter('all');
    setAssignedOnly(false);
  };

  const openDecision = (item, action) => {
    if (
      processingLock.current ||
      !DECISIONS[action]
    ) {
      return;
    }

    const permissions = getApprovalPermissions(
      role,
      item,
      reviewerId
    );

    if (!permissions[action]) {
      showNotification(
        'error',
        'You are not authorized to perform this action.'
      );

      return;
    }

    if (!item.plan || !item.plan_hash) {
      showNotification(
        'error',
        'Execution plan integrity information is missing.'
      );

      return;
    }

    setDecisionError('');

    setDialog({
      item: structuredClone(item),
      action,
    });
  };

  const closeDecision = () => {
    if (processingLock.current) return;

    setDialog(null);
    setDecisionError('');
  };

  useEffect(() => {
    if (!dialog || processing) return;

    const current = approvals.find(
      (item) => item.id === dialog.item.id
    );

    const unchanged =
      current &&
      current.status === 'pending' &&
      current.requiredRole === dialog.item.requiredRole &&
      current.plan_hash === dialog.item.plan_hash &&
      current.updatedAt === dialog.item.updatedAt;

    if (!unchanged) {
      setDialog(null);
      setDecisionError('');

      setNotification({
        type: 'error',
        message:
          'This request changed in another session. Review its latest state before making a decision.',
      });
    }
  }, [approvals, dialog, processing]);

  const confirmDecision = async (reason) => {
    if (!dialog || processingLock.current) {
      return;
    }

    const action = dialog.action;

    const current = latestApprovals.current.find(
      (item) => item.id === dialog.item.id
    );

    if (
      !current ||
      current.status !== 'pending' ||
      current.requiredRole !== dialog.item.requiredRole ||
      current.plan_hash !== dialog.item.plan_hash ||
      current.updatedAt !== dialog.item.updatedAt
    ) {
      setDecisionError(
        'The request has changed. Close this dialog and review the latest request.'
      );

      return;
    }

    const permissions = getApprovalPermissions(
      role,
      current,
      reviewerId
    );

    if (!permissions[action]) {
      setDecisionError(
        'This action is no longer authorized.'
      );

      return;
    }

    if (action === 'reject' && !reason.trim()) {
      setDecisionError(
        'A rejection reason is required.'
      );

      return;
    }

    const callback =
      action === 'approve'
        ? onApprove
        : action === 'forward'
          ? onForward
          : onReject;

    if (typeof callback !== 'function') {
      setDecisionError(
        'This action is not connected to the dashboard yet.'
      );

      return;
    }

    processingLock.current = true;
    setProcessing(true);
    setDecisionError('');

    try {
      await verifyPlanHash(
        current.plan,
        current.plan_hash,
        current.plan_canonical
      );

      const latest = latestApprovals.current.find(
        (item) => item.id === current.id
      );

      if (
        !latest ||
        latest.status !== 'pending' ||
        latest.requiredRole !== current.requiredRole ||
        latest.plan_hash !== current.plan_hash ||
        latest.updatedAt !== current.updatedAt
      ) {
        throw new Error(
          'The request changed during verification.'
        );
      }

      await callback({
        id: current.id,
        plan_hash: current.plan_hash,
        role,
        reviewerId,
        reason: reason.trim(),
      });

      if (!mountedRef.current) return;

      setDialog(null);

      showNotification(
        'success',

        action === 'forward'
          ? `Request approved and forwarded to ${permissions.nextAuthority}.`
          : action === 'approve'
            ? 'Final approval granted successfully.'
            : 'Request rejected successfully.'
      );

    } catch (error) {
      if (mountedRef.current) {
        setDecisionError(
          error.message ||
            'Unable to process the decision.'
        );
      }

    } finally {
      processingLock.current = false;

      if (mountedRef.current) {
        setProcessing(false);
      }
    }
  };

  const dialogPermissions = dialog
    ? getApprovalPermissions(
        role,
        dialog.item,
        reviewerId
      )
    : null;

  return (
    <section className="panel min-w-0 overflow-hidden">

      <div className="border-b border-line p-4 sm:p-5">

        <div className="flex flex-wrap items-start justify-between gap-4">

          <div className="flex min-w-0 items-center gap-3">

            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-subtle">

              <ShieldCheck
                size={22}
                strokeWidth={1.7}
              />

            </div>

            <div className="min-w-0">

              <h2 className="text-base font-semibold tracking-tight">
                Human approval queue
              </h2>

              <p className="mt-1 text-xs leading-relaxed text-muted">
                Review institutional requests and authorization decisions.
              </p>

            </div>

          </div>

          <div className="rounded-lg border border-line bg-background px-3 py-2">

            <p className="text-[10px] text-muted">
              Signed in as
            </p>

            <p className="mt-1 text-xs font-medium">
              {getRoleLabel(role)}
            </p>

            <p className="mt-1 font-mono text-[10px] text-muted">
              {reviewerId || 'Unavailable'}
            </p>

          </div>

        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 xl:grid-cols-4">

          {statItems.map((item) => (
            <StatCard
              key={item.label}
              {...item}
            />
          ))}

        </div>

        <div className="mt-4 rounded-lg border border-line bg-background p-3.5">

          <div className="flex items-start gap-3">

            {isReviewer ? (
              <ShieldCheck
                size={18}
                className="mt-0.5 shrink-0 text-muted"
              />
            ) : (
              <Lock
                size={17}
                className="mt-0.5 shrink-0 text-muted"
              />
            )}

            <div className="min-w-0 flex-1">

              <p className="text-xs font-medium">

                {isReviewer
                  ? 'Reviewer workspace'
                  : 'Read-only workspace'}

              </p>

              <p className="mt-1 text-[11px] leading-relaxed text-muted">

                {isReviewer
                  ? `You have ${stats.assigned} pending requests assigned to your authority. Final approval is controlled by institutional policy.`
                  : 'You can view permitted request records and authorization history.'}

              </p>

            </div>

            {isReviewer && stats.assigned > 0 && (
              <button
                type="button"
                onClick={() => {
                  setFilter('pending');
                  setAssignedOnly(true);
                }}
                className="shrink-0 rounded-md border border-line bg-surface px-3 py-2 text-[11px] font-medium hover:bg-subtle"
              >
                Review mine
              </button>
            )}

          </div>

        </div>

        {hasDemoRecords && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-warning/20 bg-warning/5 p-3">

            <Info
              size={15}
              className="mt-0.5 shrink-0 text-warning"
            />

            <p className="text-[11px] leading-relaxed text-muted">
              Demo records are simulated. Authorization does not create real institutional bookings or financial transactions.
            </p>

          </div>
        )}

      </div>

      <div className="space-y-3 border-b border-line p-4 sm:p-5">

        <div className="flex flex-wrap items-center gap-3">

          <div className="relative min-w-[180px] flex-1">

            <Search
              size={16}
              className="pointer-events-none absolute left-3 top-3 text-muted"
            />

            <input
              type="search"
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
              placeholder="Search requests..."
              aria-label="Search approval requests"
              className="input-field pl-9"
            />

          </div>

          {isReviewer && (
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-background px-3 py-2.5">

              <input
                type="checkbox"
                checked={assignedOnly}
                onChange={(event) =>
                  setAssignedOnly(event.target.checked)
                }
                className="h-3.5 w-3.5 accent-zinc-600"
              />

              <span className="text-[11px] text-muted">
                Assigned to me
              </span>

            </label>
          )}

        </div>

        <div className="flex flex-wrap items-center gap-1.5">

          {FILTERS.map((item) => (
            <button
              key={item.value}
              type="button"
              aria-pressed={filter === item.value}
              onClick={() => setFilter(item.value)}
              className={`rounded-md border px-3 py-2 text-[11px] transition-colors ${
                filter === item.value
                  ? 'border-line bg-subtle font-medium text-foreground'
                  : 'border-transparent text-muted hover:bg-subtle hover:text-foreground'
              }`}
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

      </div>

      {notification && (
        <div
          role={
            notification.type === 'error'
              ? 'alert'
              : 'status'
          }
          className={`mx-5 mt-5 flex items-start gap-3 rounded-lg border p-3 ${
            notification.type === 'success'
              ? 'border-success/20 bg-success/5'
              : 'border-danger/20 bg-danger/5'
          }`}
        >

          {notification.type === 'success' ? (
            <CheckCircle2
              size={17}
              className="shrink-0 text-success"
            />
          ) : (
            <AlertTriangle
              size={17}
              className="shrink-0 text-danger"
            />
          )}

          <p className="min-w-0 flex-1 text-xs leading-relaxed">
            {notification.message}
          </p>

          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setNotification(null)}
            className="text-muted hover:text-foreground"
          >

            <X size={15} />

          </button>

        </div>
      )}

      <div className="space-y-7 p-4 sm:p-5">

        {filteredRecords.length === 0 ? (
          <EmptyState
            hasRequests={records.length > 0}
            onClear={clearFilters}
          />
        ) : (
          <>

            {pendingRecords.length > 0 && (
              <div className="space-y-4">

                <div className="flex items-center gap-2.5">

                  <Clock
                    size={17}
                    className="text-warning"
                  />

                  <h3 className="text-sm font-semibold">
                    Approval queue
                  </h3>

                  <span className="rounded-md border border-line bg-subtle px-2 py-1 text-[10px] text-muted">
                    {pendingRecords.length}
                  </span>

                </div>

                {pendingRecords.map((item) => (
                  <ApprovalCard
                    key={item.id}
                    item={item}
                    role={role}
                    reviewerId={reviewerId}
                    processing={processing}
                    onDecision={openDecision}
                    canForward={
                      typeof onForward === 'function'
                    }
                  />
                ))}

              </div>
            )}

            {historyRecords.length > 0 && (
              <div className="space-y-4">

                <div className="flex items-center gap-2.5">

                  <History
                    size={17}
                    className="text-muted"
                  />

                  <h3 className="text-sm font-semibold">
                    Decision history
                  </h3>

                  <span className="rounded-md border border-line bg-subtle px-2 py-1 text-[10px] text-muted">
                    {historyRecords.length}
                  </span>

                </div>

                {historyRecords.map((item) => (
                  <ApprovalCard
                    key={item.id}
                    item={item}
                    role={role}
                    reviewerId={reviewerId}
                    processing={processing}
                    onDecision={openDecision}
                    canForward={
                      typeof onForward === 'function'
                    }
                  />
                ))}

              </div>
            )}

          </>
        )}

      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4">

        <span className="text-[11px] text-muted">
          Showing {filteredRecords.length} of {records.length} requests
        </span>

        <div className="flex items-center gap-1.5 text-[11px] text-muted">

          <Lock size={12} />

          Human-in-the-loop authorization

        </div>

      </div>

      {dialog && (
        <DecisionDialog
          key={`${dialog.item.id}-${dialog.action}`}
          item={dialog.item}
          action={dialog.action}
          role={role}
          reviewerId={reviewerId}
          permissions={dialogPermissions}
          processing={processing}
          error={decisionError}
          onConfirm={confirmDecision}
          onClose={closeDecision}
        />
      )}

    </section>
  );
}