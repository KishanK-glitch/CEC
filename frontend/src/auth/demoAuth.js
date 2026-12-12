export const FACULTY_ROLES = [
  {
    value: 'TG',
    label: 'Teacher Guardian',
    description: 'Student-level review',
  },
  {
    value: 'CA',
    label: 'Class Advisor',
    description: 'Class-level review',
  },
  {
    value: 'HOD',
    label: 'Head of Department',
    description: 'Department authorization',
  },
  {
    value: 'Dean',
    label: 'Dean',
    description: 'Academic authorization',
  },
  {
    value: 'Principal',
    label: 'Principal',
    description: 'Institutional authorization',
  },
];

const DEMO_ACCOUNTS = [
  {
    id: 'STU001',
    usn: 'DEMO001',
    email: 'student@college.example',
    password: 'Student@123',
    name: 'Demo Student',
    portal: 'student',
    role: 'Student',
    department: 'AI & ML',
  },
  {
    id: 'TG001',
    password: 'Faculty@123',
    name: 'Demo Teacher Guardian',
    portal: 'faculty',
    role: 'TG',
    department: 'AI & ML',
  },
  {
    id: 'CA001',
    password: 'Faculty@123',
    name: 'Demo Class Advisor',
    portal: 'faculty',
    role: 'CA',
    department: 'AI & ML',
  },
  {
    id: 'HOD001',
    password: 'Faculty@123',
    name: 'Demo HOD',
    portal: 'faculty',
    role: 'HOD',
    department: 'AI & ML',
  },
  {
    id: 'DEAN001',
    password: 'Faculty@123',
    name: 'Demo Dean',
    portal: 'faculty',
    role: 'Dean',
    department: 'Academics',
  },
  {
    id: 'PRINCIPAL001',
    password: 'Faculty@123',
    name: 'Demo Principal',
    portal: 'faculty',
    role: 'Principal',
    department: 'Administration',
  },
  {
    id: 'ADMIN001',
    password: 'Admin@123',
    name: 'Demo Administrator',
    portal: 'admin',
    role: 'Admin',
    department: 'Administration',
  },
];

const normalize = (value) =>
  String(value || '').trim().toLowerCase();

export function getDemoCredentials(
  portal,
  role
) {
  const account = DEMO_ACCOUNTS.find(
    (item) =>
      item.portal === portal &&
      (
        portal !== 'faculty' ||
        item.role === role
      )
  );

  if (!account) {
    return null;
  }

  return {
    identifier:
      portal === 'student'
        ? account.usn
        : account.id,

    email: account.email || null,

    password: account.password,
  };
}

export async function loginDemo({
  portal,
  identifier,
  password,
  role,
}) {
  if (
    import.meta.env.VITE_DEMO_AUTH !== 'true'
  ) {
    throw new Error(
      'Demo authentication is disabled.'
    );
  }

  if (
    !['student', 'faculty', 'admin']
      .includes(portal)
  ) {
    throw new Error(
      'Invalid login portal.'
    );
  }

  if (!identifier?.trim() || !password) {
    throw new Error(
      'Enter your identifier and password.'
    );
  }

  if (
    portal === 'faculty' &&
    !FACULTY_ROLES.some(
      (item) => item.value === role
    )
  ) {
    throw new Error(
      'Select a valid faculty designation.'
    );
  }

  await new Promise((resolve) =>
    setTimeout(resolve, 500)
  );

  const normalizedIdentifier =
    normalize(identifier);

  const account = DEMO_ACCOUNTS.find(
    (item) => {
      if (item.portal !== portal) {
        return false;
      }

      if (portal === 'student') {
        return (
          normalize(item.usn) ===
            normalizedIdentifier ||
          normalize(item.email) ===
            normalizedIdentifier
        );
      }

      return (
        normalize(item.id) ===
        normalizedIdentifier
      );
    }
  );

  if (
    !account ||
    account.password !== password
  ) {
    throw new Error(
      'Invalid login credentials.'
    );
  }

  if (
    portal === 'faculty' &&
    account.role !== role
  ) {
    throw new Error(
      'This account is not assigned to the selected faculty designation.'
    );
  }

  const {
    password: ignoredPassword,
    ...user
  } = account;

  return {
    ...user,
    isDemo: true,
    authenticatedAt:
      new Date().toISOString(),
  };
}

export function restoreDemoUser(session) {
  if (
    import.meta.env.VITE_DEMO_AUTH !== 'true'
  ) {
    return null;
  }

  if (
    !session ||
    typeof session !== 'object'
  ) {
    return null;
  }

  const authenticatedAt = Date.parse(
    session.authenticatedAt
  );

  const sessionDuration =
    8 * 60 * 60 * 1000;

  if (
    !Number.isFinite(authenticatedAt) ||
    authenticatedAt > Date.now() ||
    Date.now() - authenticatedAt >=
      sessionDuration
  ) {
    return null;
  }

  const account = DEMO_ACCOUNTS.find(
    (item) =>
      item.id === session.id &&
      item.role === session.role &&
      item.portal === session.portal
  );

  if (!account) {
    return null;
  }

  const {
    password: ignoredPassword,
    ...user
  } = account;

  return {
    ...user,
    isDemo: true,
    authenticatedAt:
      session.authenticatedAt,
  };
}
