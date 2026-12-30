/*! Geeth Theme | @copyright 2026 Geeth LLC. All rights reserved. */
// Shows the look that a visitor chose before the page is painted. Put it in the <head>, before the stylesheet, as a plain
// script: <script src="…/js/head.js"></script>. A first visit gets the data-theme, data-mode and data-icons of <html>.
(() => {
  try {
    const saved = (name) => localStorage.getItem(`geeth-${name}`), root = document.documentElement, first = root.dataset;
    const device = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light', mode = saved('mode') || first.mode || 'auto';
    first.theme = saved('theme') || first.theme || 'geeth';
    first.mode = mode === 'auto' ? device : mode;
    first.icons = saved('icons') || first.icons || 'line';
    if (saved('faces')) document.head.append(Object.assign(document.createElement('style'), { textContent: saved('faces') }));
    const style = JSON.parse(saved('style') || '{}')[first.mode];
    if (style) root.style.cssText = style;
  } catch {
    // Storage can be blocked, or hold something else. The page then starts with its default look.
  }
})();
