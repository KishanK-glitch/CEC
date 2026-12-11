import {
  Workflow,
  Sun,
  Moon,
} from 'lucide-react';

export default function AuthLayout({
  theme,
  onToggleTheme,
  children,
}) {
  return (
    <div className="auth-shell">

      <header className="auth-header">

        <div className="auth-brand">

          <div className="auth-brand-icon">
            <Workflow
              size={22}
              strokeWidth={1.8}
            />
          </div>

          <div>
            <p className="auth-brand-name">
              Autonomous
            </p>

            <p className="auth-brand-caption">
              Institutional workflows
            </p>
          </div>

        </div>

        <button
          type="button"
          className="auth-icon-button"
          onClick={onToggleTheme}
          aria-label={
            theme === 'dark'
              ? 'Switch to light mode'
              : 'Switch to dark mode'
          }
        >
          {theme === 'dark' ? (
            <Sun size={19} />
          ) : (
            <Moon size={19} />
          )}
        </button>

      </header>

      <main
        className="flex min-w-0 flex-1 items-center justify-center bg-background px-4 py-8 sm:px-8"
      >

        <section className="w-full max-w-[480px]">

          {children}

        </section>

      </main>

      <footer className="auth-footer">

        <span>
          Autonomous Workflow Engine
        </span>

        <span>
          HST01 · Demo environment
        </span>

      </footer>

    </div>
  );
}