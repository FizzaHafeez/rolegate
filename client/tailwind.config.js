/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#101521',
        slate2: '#4A5568',
        paper: '#F1F4F9',
        card: '#FFFFFF',
        line: '#DCE1EA',
        clearance: {
          admin: '#6D3BE4',
          editor: '#0F766E',
          viewer: '#5C6B84',
        },
        danger: '#B42318',
        ok: '#067647',
      },
      fontFamily: {
        display: ['"Space Grotesk"', 'system-ui', 'sans-serif'],
        sans: ['"IBM Plex Sans"', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
      fontSize: {
        micro: ['0.6875rem', { lineHeight: '1rem', letterSpacing: '0.09em' }],
      },
      boxShadow: {
        panel: '0 1px 2px rgba(16,21,33,0.04), 0 12px 32px -18px rgba(16,21,33,0.28)',
        lift: '0 24px 60px -28px rgba(16,21,33,0.45)',
      },
      keyframes: {
        gatein: { '0%': { opacity: 0, transform: 'translateY(6px)' }, '100%': { opacity: 1, transform: 'none' } },
        sweep: { '0%': { transform: 'scaleX(0)' }, '100%': { transform: 'scaleX(1)' } },
      },
      animation: {
        gatein: 'gatein .28s ease-out both',
        sweep: 'sweep .5s cubic-bezier(.22,1,.36,1) both',
      },
    },
  },
  plugins: [],
};
