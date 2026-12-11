import { useState, useRef } from 'react';

import {
  FilePlus,
  UploadCloud,
  FileText,
  Image,
  X,
  Send,
  Loader2,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
  Lock,
  Paperclip,
  UserRound,
} from 'lucide-react';

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_FILES = 5;

const ALLOWED_ROLES = [
  'Student',
  'TG',
  'CA',
  'HOD',
  'Dean',
];

const ALLOWED_EXTENSIONS = [
  'pdf',
  'doc',
  'docx',
  'png',
  'jpg',
  'jpeg',
  'webp',
];

const ROLE_LABELS = {
  Student: 'Student',
  TG: 'Teacher Guardian',
  CA: 'Class Advisor',
  HOD: 'Head of Department',
  Dean: 'Dean',
  Principal: 'Principal',
  Admin: 'Administrator',
};

const ROLE_PLACEHOLDERS = {
  Student:
    'Describe your event, purpose, requirements, estimated budget and other relevant information...',

  TG:
    'Describe your mentoring activity, student-related work, required resources and permission requirements...',

  CA:
    'Describe your class activity, academic requirements, industrial visit or other official work requiring permission...',

  HOD:
    'Describe your departmental activity, equipment requirements, budget allocation or other official work requiring authorization...',

  Dean:
    'Describe your academic initiative, institutional activity, proposed expenditure or official work requiring authorization...',
};

function formatFileSize(bytes) {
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

export default function RequestForm({
  role = 'Student',
  onSubmit,
}) {
  const [request, setRequest] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [dragging, setDragging] = useState(false);

  const fileInputRef = useRef(null);
  const submitLock = useRef(false);

  const canSubmit = ALLOWED_ROLES.includes(role);

  const roleLabel = ROLE_LABELS[role] || role;

  const placeholder =
    ROLE_PLACEHOLDERS[role] ||
    'Describe your official work and authorization requirements...';

  const addFiles = (files) => {
    if (loading || !canSubmit) return;

    setError('');
    setSuccess('');

    const incomingFiles = Array.from(files);
    const nextFiles = [...attachments];
    const errors = [];

    for (const file of incomingFiles) {
      const extension = file.name
        .split('.')
        .pop()
        .toLowerCase();

      if (!ALLOWED_EXTENSIONS.includes(extension)) {
        errors.push(
          `${file.name}: Unsupported file format.`
        );

        continue;
      }

      if (file.size > MAX_FILE_SIZE) {
        errors.push(
          `${file.name}: File exceeds 10 MB.`
        );

        continue;
      }

      if (file.size === 0) {
        errors.push(
          `${file.name}: File is empty.`
        );

        continue;
      }

      const duplicate = nextFiles.some(
        (item) =>
          item.name === file.name &&
          item.size === file.size &&
          item.lastModified === file.lastModified
      );

      if (duplicate) {
        errors.push(
          `${file.name}: Already attached.`
        );

        continue;
      }

      if (nextFiles.length >= MAX_FILES) {
        errors.push(
          'Maximum 5 attachments allowed.'
        );

        break;
      }

      nextFiles.push(file);
    }

    setAttachments(nextFiles);

    if (errors.length > 0) {
      setError(errors.join(' '));
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleFileChange = (event) => {
    addFiles(event.target.files);
  };

  const removeFile = (index) => {
    if (loading) return;

    setAttachments((previous) =>
      previous.filter(
        (_, itemIndex) => itemIndex !== index
      )
    );

    setError('');
    setSuccess('');
  };

  const handleDragOver = (event) => {
    event.preventDefault();

    if (!loading && canSubmit) {
      setDragging(true);
    }
  };

  const handleDragLeave = (event) => {
    event.preventDefault();
    setDragging(false);
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setDragging(false);

    if (!loading && canSubmit) {
      addFiles(event.dataTransfer.files);
    }
  };

  const resetForm = () => {
    if (loading) return;

    setRequest('');
    setAttachments([]);
    setError('');
    setSuccess('');
    setDragging(false);

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (submitLock.current) return;

    setError('');
    setSuccess('');

    if (!canSubmit) {
      setError(
        'Your institutional role cannot submit requests.'
      );

      return;
    }

    if (!request.trim()) {
      setError(
        'Please enter a request description.'
      );

      return;
    }

    if (typeof onSubmit !== 'function') {
      setError(
        'Request submission is unavailable.'
      );

      return;
    }

    if (
      attachments.length > 0 &&
      import.meta.env.VITE_DEMO_MODE !== 'true'
    ) {
      setError(
        'Document upload is not connected to the backend yet.'
      );

      return;
    }

    submitLock.current = true;
    setLoading(true);

    try {
      const attachmentMetadata = attachments.map(
        (file) => ({
          name: file.name,
          size: file.size,
          type: file.type,
          lastModified: file.lastModified,
        })
      );

      await onSubmit({
        request: request.trim(),
        scenario: null,
        role,
        attachments: attachmentMetadata,
      });

      setSuccess(
        attachments.length > 0
          ? 'Demo request submitted. Attachment contents were not uploaded.'
          : 'Request submitted successfully for processing.'
      );

      setRequest('');
      setAttachments([]);

      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }

    } catch (err) {
      setError(
        err.message ||
          'Unable to submit the request.'
      );

    } finally {
      submitLock.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="panel min-w-0 overflow-hidden">

      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line p-5 sm:p-6">

        <div className="flex min-w-0 items-center gap-3">

          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-subtle">

            <FilePlus
              size={21}
              strokeWidth={1.7}
            />

          </div>

          <div className="min-w-0">

            <h2 className="text-base font-semibold tracking-tight">
              New institutional request
            </h2>

            <p className="mt-1 text-xs leading-relaxed text-muted">
              Submit a request for review and authorization.
            </p>

          </div>

        </div>

        <div className="flex items-center gap-2 rounded-lg border border-line bg-background px-3 py-2">

          <UserRound
            size={15}
            className="text-muted"
          />

          <span className="text-xs font-medium">
            {roleLabel}
          </span>

        </div>

      </div>

      {!canSubmit ? (

        <div className="p-8 text-center">

          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-subtle text-muted">

            <Lock size={22} />

          </div>

          <h3 className="mt-4 text-sm font-semibold">
            Request submission unavailable
          </h3>

          <p className="mx-auto mt-2 max-w-sm text-xs leading-relaxed text-muted">
            Your current institutional role does not
            have permission to initiate requests.
          </p>

        </div>

      ) : (

        <form
          onSubmit={handleSubmit}
          className="space-y-6 p-5 sm:p-6"
        >

          <div className="rounded-lg border border-line bg-background p-4">

            <div className="flex items-start gap-3">

              <UserRound
                size={18}
                className="mt-0.5 shrink-0 text-muted"
              />

              <div>

                <p className="text-xs font-medium">
                  Requesting as
                </p>

                <p className="mt-1 text-sm font-semibold">
                  {roleLabel}
                </p>

                <p className="mt-1 text-[11px] leading-relaxed text-muted">
                  Your designation is determined by
                  your authenticated account.
                </p>

              </div>

            </div>

          </div>

          <div>

            <div className="mb-2 flex items-center justify-between gap-2">

              <label
                htmlFor="request-description"
                className="text-sm font-medium"
              >
                Request description

                <span className="ml-1 text-danger">
                  *
                </span>

              </label>

              <span className="text-[11px] tabular-nums text-muted">
                {request.length}/2000
              </span>

            </div>

            <textarea
              id="request-description"
              value={request}
              onChange={(event) => {
                setRequest(event.target.value);
                setError('');
                setSuccess('');
              }}
              maxLength={2000}
              disabled={loading}
              rows={7}
              required
              placeholder={placeholder}
              className="w-full resize-y rounded-xl border border-line bg-background p-4 text-sm leading-relaxed text-foreground outline-none transition-colors placeholder:text-muted focus:border-primary disabled:opacity-60"
            />

            <p className="mt-2 text-[11px] leading-relaxed text-muted">
              Include the purpose, required resources,
              estimated expenditure and other relevant
              information for authorization.
            </p>

          </div>

          <div>

            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">

              <div className="flex items-center gap-2">

                <Paperclip
                  size={15}
                  className="text-muted"
                />

                <h3 className="text-sm font-medium">
                  Supporting documents
                </h3>

              </div>

              <span className="text-[11px] text-muted">
                Optional · {attachments.length}/{MAX_FILES}
              </span>

            </div>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp"
              onChange={handleFileChange}
              disabled={loading}
              className="hidden"
            />

            <button
              type="button"
              disabled={
                loading ||
                attachments.length >= MAX_FILES
              }
              onClick={() =>
                fileInputRef.current?.click()
              }
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={`
                flex w-full flex-col items-center
                justify-center rounded-xl border
                border-dashed px-4 py-7
                text-center transition-colors
                disabled:cursor-not-allowed
                disabled:opacity-50

                ${
                  dragging
                    ? 'border-primary bg-subtle'
                    : 'border-line bg-background hover:border-muted hover:bg-subtle'
                }
              `}
            >

              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-surface">

                <UploadCloud
                  size={23}
                  strokeWidth={1.6}
                  className="text-muted"
                />

              </div>

              <p className="text-sm font-medium">
                Click to upload documents
              </p>

              <p className="mt-1 text-xs text-muted">
                or drag and drop your files here
              </p>

              <p className="mt-3 text-[11px] leading-relaxed text-muted">
                PDF, DOC, DOCX, PNG, JPG, WEBP
              </p>

              <p className="mt-1 text-[11px] text-muted">
                Maximum 5 files · 10 MB per file
              </p>

            </button>

            <p className="mt-2 text-[11px] leading-relaxed text-muted">
              Attach permission letters, vouchers,
              posters, quotations, budget estimates,
              proposals or other supporting documents.
            </p>

            {attachments.length > 0 && (

              <div className="mt-4 space-y-2">

                {attachments.map((file, index) => {

                  const isImage =
                    file.type.startsWith('image/');

                  const FileIcon =
                    isImage ? Image : FileText;

                  return (

                    <div
                      key={`${file.name}-${file.lastModified}-${index}`}
                      className="flex min-w-0 items-center gap-3 rounded-lg border border-line bg-background p-3"
                    >

                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-subtle text-muted">

                        <FileIcon size={18} />

                      </div>

                      <div className="min-w-0 flex-1">

                        <p
                          title={file.name}
                          className="truncate text-xs font-medium"
                        >
                          {file.name}
                        </p>

                        <p className="mt-1 text-[11px] text-muted">
                          {formatFileSize(file.size)}
                        </p>

                      </div>

                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => removeFile(index)}
                        aria-label={`Remove ${file.name}`}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-danger/10 hover:text-danger disabled:opacity-50"
                      >

                        <X size={16} />

                      </button>

                    </div>

                  );

                })}

              </div>

            )}

          </div>

          {error && (

            <div
              role="alert"
              className="flex items-start gap-3 rounded-lg border border-danger/20 bg-danger/5 p-3"
            >

              <AlertCircle
                size={17}
                className="mt-0.5 shrink-0 text-danger"
              />

              <p className="text-xs leading-relaxed text-danger">
                {error}
              </p>

            </div>

          )}

          {success && (

            <div
              role="status"
              className="flex items-start gap-3 rounded-lg border border-success/20 bg-success/5 p-3"
            >

              <CheckCircle2
                size={17}
                className="mt-0.5 shrink-0 text-success"
              />

              <p className="text-xs leading-relaxed text-success">
                {success}
              </p>

            </div>

          )}

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-5">

            <button
              type="button"
              disabled={loading}
              onClick={resetForm}
              className="btn-secondary"
            >

              <RotateCcw size={15} />

              Clear form

            </button>

            <button
              type="submit"
              disabled={
                loading || !request.trim()
              }
              className="btn-primary"
            >

              {loading ? (

                <Loader2
                  size={16}
                  className="animate-spin"
                />

              ) : (

                <Send size={16} />

              )}

              {loading
                ? 'Submitting...'
                : 'Submit request'}

            </button>

          </div>

        </form>

      )}

    </div>
  );
}