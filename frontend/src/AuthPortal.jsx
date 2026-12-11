
import { useState } from 'react';

import useTheme from './hooks/useTheme';

import AuthLayout from './layouts/AuthLayout';

import LoginSelection from './pages/LoginSelection';

import StudentLogin from './pages/StudentLogin';

import FacultyLogin from './pages/FacultyLogin';

import AdminLogin from './pages/AdminLogin';

import './auth.css';

const VALID_PORTALS = [
  'student',
  'faculty',
  'admin',
];

export default function AuthPortal({
  onAuthenticated,
}) {
  const {
    theme,
    toggleTheme,
  } = useTheme();

  const [portal, setPortal] =
    useState('selection');

  const handleSelect = (selectedPortal) => {
    if (
      VALID_PORTALS.includes(
        selectedPortal
      )
    ) {
      setPortal(selectedPortal);

      window.scrollTo(0, 0);
    }
  };

  const handleBack = () => {
    setPortal('selection');

    window.scrollTo(0, 0);
  };

  const handleSuccess = (
    authenticatedUser
  ) => {
    if (
      typeof onAuthenticated !==
      'function'
    ) {
      throw new Error(
        'Authentication provider is not connected.'
      );
    }

    onAuthenticated(authenticatedUser);
  };

  const renderPage = () => {
    switch (portal) {
      case 'student':
        return (
          <StudentLogin
            onBack={handleBack}
            onSuccess={handleSuccess}
          />
        );

      case 'faculty':
        return (
          <FacultyLogin
            onBack={handleBack}
            onSuccess={handleSuccess}
          />
        );

      case 'admin':
        return (
          <AdminLogin
            onBack={handleBack}
            onSuccess={handleSuccess}
          />
        );

      default:
        return (
          <LoginSelection
            onSelect={handleSelect}
          />
        );
    }
  };

  return (
    <AuthLayout
      theme={theme}
      onToggleTheme={toggleTheme}
    >
      {renderPage()}
    </AuthLayout>
  );
}
