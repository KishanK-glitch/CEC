
import { useEffect, useState } from 'react';

const STORAGE_KEY = 'autonomous-ui-theme';

function getInitialTheme() {
  try {
    const savedTheme =
      localStorage.getItem(STORAGE_KEY);

    if (
      savedTheme === 'light' ||
      savedTheme === 'dark'
    ) {
      return savedTheme;
    }
  } catch {
    // Use system preference if storage is unavailable.
  }

  return window.matchMedia(
    '(prefers-color-scheme: dark)'
  ).matches
    ? 'dark'
    : 'light';
}

export default function useTheme() {
  const [theme, setTheme] =
    useState(getInitialTheme);

  useEffect(() => {
    const root = document.documentElement;

    root.classList.toggle(
      'dark',
      theme === 'dark'
    );

    root.dataset.theme = theme;

    root.style.colorScheme = theme;

    try {
      localStorage.setItem(
        STORAGE_KEY,
        theme
      );
    } catch {
      // Theme switching still works without storage.
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((previous) =>
      previous === 'dark'
        ? 'light'
        : 'dark'
    );
  };

  return {
    theme,
    setTheme,
    toggleTheme,
    isDark: theme === 'dark',
  };
}
