(() => {
  const storageKey = 'chy.studio.theme';
  const root = document.documentElement;
  const stylesheet = new URL('studio-theme.css', document.currentScript.src);

  function readTheme() {
    try {
      return localStorage.getItem(storageKey) === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  }

  let theme = readTheme();
  root.dataset.chyTheme = theme;

  document.addEventListener('DOMContentLoaded', () => {
    const toggle = document.getElementById('chyThemeToggle');
    // Studio-owned editors use srcdoc. External services and the shopping app use URLs.
    const frames = Array.from(document.querySelectorAll('iframe.toolframe[srcdoc]'));

    function updateEditor(frame) {
      const page = frame.contentDocument;
      if (!page?.head || page.URL !== 'about:srcdoc') return;
      if (!page.getElementById('chySharedTheme')) {
        const link = page.createElement('link');
        link.id = 'chySharedTheme';
        link.rel = 'stylesheet';
        link.href = stylesheet.href;
        page.head.append(link);
      }
      page.documentElement.dataset.chyTheme = theme;
    }

    function applyTheme() {
      root.dataset.chyTheme = theme;
      toggle.textContent = theme === 'light' ? '🌙 다크' : '☀️ 라이트';
      toggle.setAttribute('aria-pressed', String(theme === 'light'));
      frames.forEach(updateEditor);
    }

    for (const frame of frames) frame.addEventListener('load', () => updateEditor(frame));
    toggle.addEventListener('click', () => {
      theme = theme === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(storageKey, theme);
      } catch {
        // A browser can block persistent storage while allowing theme changes in this tab.
      }
      applyTheme();
    });
    window.addEventListener('storage', event => {
      if (event.key !== storageKey) return;
      theme = readTheme();
      applyTheme();
    });
    applyTheme();
  }, {once: true});
})();
