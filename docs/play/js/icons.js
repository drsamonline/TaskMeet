/*
 * TaskMeet — interface icons.
 *
 * The shell used Unicode marks (◷ ✓ ▤ ✳ ⌕ ⚙ ✎) as icons. They render as empty
 * boxes on a machine whose symbol fonts lack them, and they are announced by a
 * screen reader as whatever the font happens to call them. These are 16px inline
 * SVGs that inherit the current text colour, carry no text, and never depend on a
 * font.
 *
 * Public surface: window.TaskMeetIcons
 *   .get(name, size) -> an SVG string, aria-hidden, focusable="false"
 */
(() => {
  'use strict';

  const PATHS = {
    today: '<circle cx="8" cy="8" r="6"/><path d="M8 4.5V8l2.5 1.6"/>',
    ledger: '<path d="M3 4.5h10M3 8h10M3 11.5h6"/>',
    inbox: '<path d="M2.5 9.5V12a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1V9.5"/><path d="M2.5 9.5 4 4a1 1 0 0 1 1-.7h6a1 1 0 0 1 1 .7l1.5 5.5"/><path d="M5.5 9.5h5"/>',
    story: '<path d="M8 2.5v11M2.5 8h11M4.2 4.2l7.6 7.6M11.8 4.2 4.2 11.8"/>',
    search: '<circle cx="7" cy="7" r="4.2"/><path d="m10.2 10.2 3 3"/>',
    settings: '<circle cx="8" cy="8" r="2.2"/><path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M12.4 3.6l-1.1 1.1M4.7 11.3l-1.1 1.1"/>',
    capture: '<path d="m3 13 1-3 6.5-6.5a1.4 1.4 0 0 1 2 2L6 12l-3 1Z"/><path d="m9.5 4.5 2 2"/>',
    bell: '<path d="M4 7a4 4 0 0 1 8 0c0 3 1 4 1 4H3s1-1 1-4Z"/><path d="M6.5 13a1.6 1.6 0 0 0 3 0"/>',
    command: '<path d="M5 3.5A1.5 1.5 0 1 1 6.5 5v6A1.5 1.5 0 1 1 5 12.5h6A1.5 1.5 0 1 1 12.5 11V5A1.5 1.5 0 1 1 11 3.5Z"/>',
    plan: '<rect x="2.5" y="3.5" width="11" height="10" rx="1.5"/><path d="M2.5 6.5h11M5.5 2.5v2M10.5 2.5v2"/>',
    check: '<path d="m3.5 8.5 3 3 6-7"/>',
    review: '<path d="M8 2.5 14 13H2L8 2.5Z"/><path d="M8 6.5v3.5M8 11.5v.5"/>',
    status: '<path d="M8 2.5 13.5 8 8 13.5 2.5 8Z"/>'
  };

  function get(name, size = 16) {
    const path = PATHS[name];
    if (!path) return '';
    return `<svg viewBox="0 0 16 16" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${path}</svg>`;
  }

  window.TaskMeetIcons = { get, names: Object.keys(PATHS) };
})();
