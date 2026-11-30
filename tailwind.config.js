/** @type {import('tailwindcss').Config} */
// Palette and type taken from primelongevitywellness.com (Breakdance global-settings.css).
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: { DEFAULT: '#EDE6D6', card: '#F5F1E6', sand: '#E2D9C4' },
        forest: { DEFAULT: '#2E3D33', deep: '#1F2C24' },
        ink: { DEFAULT: '#1A1916', muted: '#5C564A' },
        terracotta: '#B5552A',
        copper: '#C98345',
        teal: { DEFAULT: '#2C6B63', light: '#36847A' },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        serif: ['"DM Serif Display"', 'Georgia', 'serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      borderRadius: { btn: '3px', card: '6px' },
    },
  },
  plugins: [],
}
