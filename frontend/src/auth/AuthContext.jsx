
import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
} from 'react';

import {
  restoreDemoUser,
} from './demoAuth';

const AuthContext = createContext(null);

const SESSION_KEY =
  'autonomous-demo-session';

const SESSION_DURATION =
  8 * 60 * 60 * 1000;

function readSession() {
  try {
    const storedSession =
      sessionStorage.getItem(SESSION_KEY);

    if (!storedSession) {
      return null;
    }

    return restoreDemoUser(
      JSON.parse(storedSession)
    );
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(
    readSession
  );

  const login = useCallback(
    (authenticatedUser) => {
      const verifiedUser =
        restoreDemoUser(authenticatedUser);

      if (!verifiedUser) {
        throw new Error(
          'Invalid authentication session.'
        );
      }

      const session = {
        id: verifiedUser.id,
        role: verifiedUser.role,
        portal: verifiedUser.portal,
        authenticatedAt:
          verifiedUser.authenticatedAt,
      };

      sessionStorage.setItem(
        SESSION_KEY,
        JSON.stringify(session)
      );

      setUser(verifiedUser);

      window.scrollTo(0, 0);

      return verifiedUser;
    },
    []
  );

  const logout = useCallback(() => {
    try {
      sessionStorage.removeItem(
        SESSION_KEY
      );
    } finally {
      setUser(null);

      window.scrollTo(0, 0);
    }
  }, []);

  useEffect(() => {
    if (!user) {
      return;
    }

    const expiresAt =
      Date.parse(user.authenticatedAt) +
      SESSION_DURATION;

    const remainingTime =
      expiresAt - Date.now();

    if (remainingTime <= 0) {
      logout();

      return;
    }

    const timeout = window.setTimeout(
      logout,
      remainingTime
    );

    return () => {
      window.clearTimeout(timeout);
    };
  }, [user, logout]);

  const value = useMemo(
    () => ({
      user,
      role: user?.role || null,
      isAuthenticated: Boolean(user),
      isDemo: user?.isDemo === true,
      login,
      logout,
    }),
    [user, login, logout]
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error(
      'useAuth must be used inside AuthProvider.'
    );
  }

  return context;
}

export default AuthContext;
