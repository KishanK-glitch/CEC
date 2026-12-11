
import {
  useState,
  useEffect,
  useRef,
} from 'react';

import {
  ChevronDown,
  LogOut,
  ShieldCheck,
  Building2,
  UserRound,
  Clock,
} from 'lucide-react';

import { useAuth } from '../auth/AuthContext';

import {
  getRoleLabel,
} from '../auth/permissions';

export default function UserMenu() {
  const { user, logout } = useAuth();

  const [isOpen, setIsOpen] =
    useState(false);

  const menuRef = useRef(null);

  const triggerRef = useRef(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleOutsideClick = (event) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(
          event.target
        )
      ) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsOpen(false);

        triggerRef.current?.focus();
      }
    };

    document.addEventListener(
      'pointerdown',
      handleOutsideClick
    );

    document.addEventListener(
      'keydown',
      handleKeyDown
    );

    return () => {
      document.removeEventListener(
        'pointerdown',
        handleOutsideClick
      );

      document.removeEventListener(
        'keydown',
        handleKeyDown
      );
    };
  }, [isOpen]);

  if (!user) {
    return null;
  }

  const initials = user.name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((word) =>
      word[0].toUpperCase()
    )
    .join('');

  const handleLogout = () => {
    setIsOpen(false);

    logout();
  };

  return (
    <div
      ref={menuRef}
      className="relative shrink-0"
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={() =>
          setIsOpen((previous) => !previous)
        }
        aria-expanded={isOpen}
        aria-controls="account-menu"
        aria-label="Account options"
        className="flex h-9 items-center gap-2 rounded-lg border border-line bg-surface px-2.5 text-foreground transition-colors hover:bg-subtle"
      >
        <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line bg-subtle text-[10px] font-semibold">
          {initials}
        </div>

        <span className="hidden text-xs font-medium sm:inline">
          {user.role}
        </span>

        <ChevronDown
          size={13}
          className={`text-muted transition-transform ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div
          id="account-menu"
          className="absolute right-0 top-full z-[100] mt-2 w-72 max-w-[calc(100vw-32px)] overflow-hidden rounded-xl border border-line bg-surface shadow-xl"
        >
          <div className="flex items-center gap-3 p-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-subtle text-sm font-semibold">
              {initials}
            </div>

            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">
                {user.name}
              </p>

              <p className="mt-1 text-xs text-muted">
                {getRoleLabel(user.role)}
              </p>
            </div>
          </div>

          <div className="space-y-3 border-y border-line p-4">
            <div className="flex items-center gap-2.5">
              <UserRound
                size={15}
                className="shrink-0 text-muted"
              />

              <div className="min-w-0 flex-1">
                <p className="text-[10px] text-muted">
                  Account ID
                </p>

                <p className="break-all text-xs font-medium">
                  {user.usn || user.id}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <Building2
                size={15}
                className="shrink-0 text-muted"
              />

              <div className="min-w-0 flex-1">
                <p className="text-[10px] text-muted">
                  Department
                </p>

                <p className="text-xs font-medium">
                  {user.department}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <ShieldCheck
                size={15}
                className="shrink-0 text-muted"
              />

              <div className="min-w-0 flex-1">
                <p className="text-[10px] text-muted">
                  Assigned role
                </p>

                <p className="text-xs font-medium">
                  {user.role}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <Clock
                size={15}
                className="shrink-0 text-muted"
              />

              <div className="min-w-0 flex-1">
                <p className="text-[10px] text-muted">
                  Signed in
                </p>

                <p className="text-xs font-medium">
                  {new Date(
                    user.authenticatedAt
                  ).toLocaleString('en-IN')}
                </p>
              </div>
            </div>
          </div>

          {user.isDemo && (
            <div className="flex items-center gap-2 px-4 pt-3 text-[11px] text-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-warning" />

              Demo account
            </div>
          )}

          <div className="p-2">
            <button
              type="button"
              onClick={handleLogout}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-medium text-danger transition-colors hover:bg-danger/10"
            >
              <LogOut size={16} />

              Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
