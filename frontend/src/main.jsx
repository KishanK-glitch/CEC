import React from 'react';
import ReactDOM from 'react-dom/client';

import App from './App.jsx';
import AuthPortal from './AuthPortal.jsx';

import {
  AuthProvider,
  useAuth,
} from './auth/AuthContext.jsx';

import './index.css';

function Application() {
  const {
    user,
    isAuthenticated,
    login,
  } = useAuth();

  if (!isAuthenticated || !user) {
    return (
      <AuthPortal
        onAuthenticated={login}
      />
    );
  }

  return <App key={user.id} />;
}

ReactDOM.createRoot(
  document.getElementById('root')
).render(
  <React.StrictMode>
    <AuthProvider>
      <Application />
    </AuthProvider>
  </React.StrictMode>
);