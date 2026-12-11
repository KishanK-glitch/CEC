
import {
  GraduationCap,
  Users,
  ShieldCheck,
  ArrowRight,
  Info,
} from 'lucide-react';

const PORTALS = [
  {
    id: 'student',
    title: 'Student portal',
    description:
      'Submit requests, track approvals and monitor workflow progress.',
    icon: GraduationCap,
  },
  {
    id: 'faculty',
    title: 'Faculty portal',
    description:
      'Review requests, authorize plans and manage approvals.',
    icon: Users,
  },
  {
    id: 'admin',
    title: 'Admin portal',
    description:
      'Manage institutional operations, policies and system records.',
    icon: ShieldCheck,
  },
];

export default function LoginSelection({
  onSelect,
}) {
  return (
    <div className="auth-selection">
      <div className="auth-page-heading">
        <span className="auth-eyebrow">
          Get started
        </span>

        <h2>
          Welcome to Autonomous
        </h2>

        <p>
          Select your institutional
          portal to continue.
        </p>
      </div>

      <div className="auth-portal-list">
        {PORTALS.map((portal) => {
          const Icon = portal.icon;

          return (
            <button
              key={portal.id}
              type="button"
              className="auth-portal-card"
              onClick={() =>
                onSelect(portal.id)
              }
            >
              <div className="auth-portal-icon">
                <Icon
                  size={24}
                  strokeWidth={1.7}
                />
              </div>

              <div className="auth-portal-text">
                <h3>
                  {portal.title}
                </h3>

                <p>
                  {portal.description}
                </p>
              </div>

              <ArrowRight
                size={19}
                className="auth-portal-arrow"
              />
            </button>
          );
        })}
      </div>

      <div className="auth-notice">
        <Info size={17} />

        <div>
          <strong>
            Demonstration environment
          </strong>

          <p>
            Use the provided demo
            credentials to explore
            institutional workflows.
            Do not enter real passwords.
          </p>
        </div>
      </div>
    </div>
  );
}

