
import {
  useState,
  useRef,
} from 'react';

import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  UserRound,
  ChevronDown,
  Loader2,
  AlertCircle,
  Info,
  KeyRound,
  CheckCircle2,
} from 'lucide-react';

import {
  FACULTY_ROLES,
  getDemoCredentials,
  loginDemo,
} from '../auth/demoAuth';

export default function LoginForm({
  portal,
  title,
  description,
  identifierLabel,
  identifierPlaceholder,
  icon: Icon,
  onBack,
  onSuccess,
}) {
  const [identifier, setIdentifier] =
    useState('');

  const [password, setPassword] =
    useState('');

  const [role, setRole] =
    useState('');

  const [showPassword, setShowPassword] =
    useState(false);

  const [loading, setLoading] =
    useState(false);

  const [error, setError] =
    useState('');

  const [success, setSuccess] =
    useState(false);

  const submitting = useRef(false);

  const isFaculty =
    portal === 'faculty';

  const isDemo =
    import.meta.env.VITE_DEMO_MODE ===
    'true';

  const credentials =
    getDemoCredentials(
      portal,
      role
    );

  const selectedRole =
    FACULTY_ROLES.find(
      (item) => item.value === role
    );

  const handleFillDemo = () => {
    if (!isDemo) {
      return;
    }

    if (isFaculty && !role) {
      setError(
        'Select your faculty designation first.'
      );

      return;
    }

    if (!credentials) {
      return;
    }

    setIdentifier(
      credentials.identifier
    );

    setPassword(
      credentials.password
    );

    setError('');
  };

  const handleRoleChange = (
    event
  ) => {
    setRole(event.target.value);
    setIdentifier('');
    setPassword('');
    setError('');
  };

  const handleSubmit = async (
    event
  ) => {
    event.preventDefault();

    if (
      submitting.current ||
      success
    ) {
      return;
    }

    setError('');

    if (
      isFaculty &&
      !role
    ) {
      setError(
        'Select your faculty designation.'
      );

      return;
    }

    if (
      !identifier.trim() ||
      !password
    ) {
      setError(
        'Complete all required fields.'
      );

      return;
    }

    submitting.current = true;

    setLoading(true);

    try {
      const user = await loginDemo({
        portal,
        identifier,
        password,
        role,
      });

      setSuccess(true);

      setPassword('');

      onSuccess(user);
    } catch (error) {
      setError(
        error.message ||
          'Unable to sign in.'
      );
    } finally {
      submitting.current = false;

      setLoading(false);
    }
  };

  return (
    <div className="auth-login">
      <button
        type="button"
        onClick={onBack}
        disabled={loading || success}
        className="auth-back-button"
      >
        <ArrowLeft size={16} />

        Back to portals
      </button>

      <div className="auth-login-heading">
        <div className="auth-login-icon">
          <Icon
            size={27}
            strokeWidth={1.7}
          />
        </div>

        <h2>{title}</h2>

        <p>{description}</p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="auth-form"
      >
        {isFaculty && (
          <div className="auth-field">
            <label htmlFor="faculty-role">
              Faculty designation
            </label>

            <div className="auth-input-wrapper">
              <UserRound
                size={17}
                className="auth-input-icon"
              />

              <select
                id="faculty-role"
                value={role}
                onChange={handleRoleChange}
                disabled={
                  loading || success
                }
                required
                className="auth-input auth-select"
              >
                <option value="">
                  Select designation
                </option>

                {FACULTY_ROLES.map(
                  (item) => (
                    <option
                      key={item.value}
                      value={item.value}
                    >
                      {item.value === item.label
                        ? item.label
                        : `${item.value} — ${item.label}`}
                    </option>
                  )
                )}
              </select>

              <ChevronDown
                size={16}
                className="auth-select-arrow"
              />
            </div>

            {selectedRole && (
              <p className="auth-field-hint">
                {selectedRole.description}
              </p>
            )}
          </div>
        )}

        <div className="auth-field">
          <label htmlFor="login-identifier">
            {identifierLabel}
          </label>

          <div className="auth-input-wrapper">
            <UserRound
              size={17}
              className="auth-input-icon"
            />

            <input
              id="login-identifier"
              type="text"
              value={identifier}
              onChange={(event) => {
                setIdentifier(
                  event.target.value
                );

                setError('');
              }}
              placeholder={
                identifierPlaceholder
              }
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              disabled={
                loading || success
              }
              maxLength={150}
              required
              className="auth-input"
            />
          </div>
        </div>

        <div className="auth-field">
          <label htmlFor="login-password">
            Password
          </label>

          <div className="auth-input-wrapper">
            <Lock
              size={17}
              className="auth-input-icon"
            />

            <input
              id="login-password"
              type={
                showPassword
                  ? 'text'
                  : 'password'
              }
              value={password}
              onChange={(event) => {
                setPassword(
                  event.target.value
                );

                setError('');
              }}
              placeholder="Enter your password"
              autoComplete="current-password"
              disabled={
                loading || success
              }
              maxLength={128}
              required
              className="auth-input auth-password-input"
            />

            <button
              type="button"
              onClick={() =>
                setShowPassword(
                  (previous) =>
                    !previous
                )
              }
              aria-label={
                showPassword
                  ? 'Hide password'
                  : 'Show password'
              }
              className="auth-password-toggle"
            >
              {showPassword ? (
                <EyeOff size={17} />
              ) : (
                <Eye size={17} />
              )}
            </button>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="auth-error"
          >
            <AlertCircle size={17} />

            <p>{error}</p>
          </div>
        )}

        {success && (
          <div
            role="status"
            className="auth-success"
          >
            <CheckCircle2 size={17} />

            <p>
              Demo authentication
              successful.
            </p>
          </div>
        )}

        <button
          type="submit"
          disabled={
            loading ||
            success ||
            !isDemo
          }
          className="auth-submit"
        >
          {loading ? (
            <>
              <Loader2
                size={18}
                className="auth-spinner"
              />

              Signing in...
            </>
          ) : success ? (
            <>
              <CheckCircle2 size={18} />

              Signed in
            </>
          ) : (
            <>
              <span>
                {isFaculty && role
                  ? `Sign in as ${role}`
                  : 'Sign in'}
              </span>

              <ArrowRight size={18} />
            </>
          )}
        </button>
      </form>

      {isDemo && (
        <div className="auth-demo-box">
          <div className="auth-demo-heading">
            <KeyRound size={17} />

            <strong>
              Demo credentials
            </strong>
          </div>

          {isFaculty && !role ? (
            <p className="auth-demo-description">
              Select a faculty
              designation to view its
              demo account.
            </p>
          ) : credentials ? (
            <>
              <div className="auth-credential-row">
                <span>
                  {portal === 'student'
                    ? 'USN'
                    : 'Account ID'}
                </span>

                <code>
                  {credentials.identifier}
                </code>
              </div>

              {credentials.email && (
                <div className="auth-credential-row">
                  <span>Email</span>

                  <code>
                    {credentials.email}
                  </code>
                </div>
              )}

              <div className="auth-credential-row">
                <span>Password</span>

                <code>
                  {credentials.password}
                </code>
              </div>

              <button
                type="button"
                onClick={handleFillDemo}
                disabled={
                  loading || success
                }
                className="auth-demo-button"
              >
                Use demo credentials
              </button>
            </>
          ) : null}
        </div>
      )}

      <div className="auth-login-footer">
        <Info size={14} />

        <span>
          {isDemo
            ? 'Demo accounts only. Do not use real institutional credentials.'
            : 'Real authentication is not connected yet.'}
        </span>
      </div>
    </div>
  );
}
