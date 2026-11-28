/** TaskMeet — Tailwind build config.
 *
 *  The app used to load cdn.tailwindcss.com, a runtime JIT compiler that weighs
 *  about 400 KB and needs the network on every cold visit. This config compiles
 *  the same utilities once, into docs/play/css/tailwind.css, so the app renders
 *  identically with no network at all.
 *
 *  Rebuild after changing classes in docs/play/index.html or docs/play/js/*.js:
 *      npm run build:css
 *  CI fails if the committed stylesheet is stale.
 */
export default {
  content: ['docs/play/index.html', 'docs/play/js/*.js'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['DM Sans', 'Segoe UI Symbol', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        heading: ['Manrope', 'Segoe UI Symbol', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['DM Mono', 'ui-monospace', 'monospace']
      }
    }
  },
  corePlugins: { preflight: true }
};
