/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"IBM Plex Sans"', 'system-ui', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
      },
      colors: {
        canvas: 'var(--bg)',
        surface: 'var(--surface)',
        sidebar: 'var(--sidebar)',
        subtle: 'var(--subtle)',
        border: {
          DEFAULT: 'var(--border)',
          strong: 'var(--border-strong)',
          grid: 'var(--gridline)',
        },
        ink: {
          1: 'var(--text-1)',
          2: 'var(--text-2)',
          3: 'var(--text-3)',
          muted: 'var(--text-3)',
        },
        accent: {
          DEFAULT: 'var(--accent)',
          hover: 'var(--accent-hover)',
          tint: 'var(--accent-tint)',
        },
        semantic: {
          critical: 'var(--critical)',
          'critical-bg': 'var(--critical-bg)',
          'critical-border': 'var(--critical)',
          warning: 'var(--warning)',
          'warning-bg': 'var(--warning-bg)',
          'warning-border': 'var(--warning)',
          ok: 'var(--ok)',
          'ok-bg': 'var(--ok-bg)',
          'ok-border': 'var(--ok)',
          info: 'var(--info)',
          'info-bg': 'var(--info-bg)',
          'info-border': 'var(--info)',
        },
      },
      boxShadow: {
        popover: 'var(--popover-shadow)',
      },
      borderRadius: {
        card: '8px',
      },
    },
  },
  plugins: [],
};
