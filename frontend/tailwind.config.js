/** @type {import('tailwindcss').Config} */
export default {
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
        canvas: '#F7F6F2',
        surface: '#FFFFFF',
        sidebar: '#FBFAF7',
        subtle: '#F1EFE9',
        border: {
          DEFAULT: '#E4E1D8',
          strong: '#D0CCC0',
          grid: '#ECE9E1',
        },
        ink: {
          1: '#1C1F26',
          2: '#5B6070',
          3: '#686D7C', // WCAG AA >= 4.5:1 on #FFFFFF and #F7F6F2
          muted: '#8A8E9B',
        },
        accent: {
          DEFAULT: '#2B4C7E',
          hover: '#223E69',
          tint: '#EFF4FA',
        },
        semantic: {
          critical: '#B42318',
          'critical-bg': '#FEF3F2',
          'critical-border': '#FECDCA',
          warning: '#B54708',
          'warning-bg': '#FFFAEB',
          'warning-border': '#FEDF89',
          ok: '#067647',
          'ok-bg': '#ECFDF3',
          'ok-border': '#ABEFC6',
          info: '#175CD3',
          'info-bg': '#EFF8FF',
          'info-border': '#B2DDFF',
        },
      },
      boxShadow: {
        popover: '0 8px 24px rgba(20, 20, 20, 0.08)',
      },
      borderRadius: {
        card: '8px',
      },
    },
  },
  plugins: [],
};
