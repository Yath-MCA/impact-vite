import { useEffect, useState } from 'react';

function checkIsDarkMode() {
  if (typeof document === 'undefined') {
    return false;
  }
  const docEl = document.documentElement;
  const body = document.body;

  if (docEl && docEl.classList && docEl.classList.contains('dark')) {
    return true;
  }
  if (body && body.classList && body.classList.contains('dark')) {
    return true;
  }
  if (docEl) {
    const bsTheme = docEl.getAttribute('data-bs-theme');
    const dataTheme = docEl.getAttribute('data-theme');
    if (bsTheme === 'dark' || dataTheme === 'dark') {
      return true;
    }
    if (bsTheme === 'light' || dataTheme === 'light') {
      return false;
    }
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return false;
}

/**
 * Tracks the active light/dark theme across class/attribute toggles and OS preference.
 */
export function useDarkMode() {
  const [isDark, setIsDark] = useState(checkIsDarkMode);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return undefined;
    }

    const update = () => {
      setIsDark(checkIsDarkMode());
    };

    const mediaQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;

    if (mediaQuery && typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', update);
    }

    const observer =
      typeof MutationObserver === 'function'
        ? new MutationObserver(update)
        : null;

    if (observer && document.documentElement) {
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class', 'data-bs-theme', 'data-theme'],
      });
    }

    return () => {
      if (mediaQuery && typeof mediaQuery.removeEventListener === 'function') {
        mediaQuery.removeEventListener('change', update);
      }
      if (observer) {
        observer.disconnect();
      }
    };
  }, []);

  return isDark;
}
