'use strict';

(() => {
  const key = 'bastidores-theme';
  const system = window.matchMedia('(prefers-color-scheme: dark)');

  function readPreference() {
    try {
      const saved = localStorage.getItem(key);
      return saved === 'light' || saved === 'dark' ? saved : 'system';
    } catch {
      return 'system';
    }
  }

  let preference = readPreference();

  function apply() {
    document.documentElement.dataset.theme = preference === 'system'
      ? (system.matches ? 'dark' : 'light')
      : preference;
  }

  apply();
  system.addEventListener('change', () => {
    if (preference === 'system') apply();
  });

  document.addEventListener('DOMContentLoaded', () => {
    const selectors = document.querySelectorAll('[data-theme-select]');
    function refresh() {
      apply();
      for (const selector of selectors) selector.value = preference;
    }
    refresh();
    for (const selector of selectors) {
      selector.addEventListener('change', () => {
        preference = selector.value;
        try {
          if (preference === 'system') localStorage.removeItem(key);
          else localStorage.setItem(key, preference);
        } catch {
          // Keep the selection for the current page if storage is unavailable.
        }
        refresh();
      });
    }
    window.addEventListener('storage', event => {
      if (event.key !== null && event.key !== key) return;
      preference = readPreference();
      refresh();
    });
  });
})();
