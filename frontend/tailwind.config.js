/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
  './index.html',
  './src/**/*.{js,ts,jsx,tsx}'
],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
      },
      colors: {
        background: 'var(--color-background)',
        surface: 'var(--color-surface)',
        primary: {
          DEFAULT: 'var(--color-primary, #4F46E5)',
          hover: 'var(--color-primary-hover, #4338CA)',
          light: 'var(--color-primary-light, #EEF2FF)',
        },
        textMain: 'var(--color-text-main)',
        textMuted: 'var(--color-text-muted)',
        success: {
          DEFAULT: '#10B981',
          bg: '#D1FAE5',
        },
        danger: {
          DEFAULT: '#EF4444',
          bg: '#FEE2E2',
        },
        warning: {
          DEFAULT: '#F59E0B',
        }
      },
      boxShadow: {
        card: '0 4px 20px -2px rgba(0, 0, 0, 0.05)',
        glass: '0 8px 32px 0 rgba(31, 38, 135, 0.07)',
        drawer: '-10px 0 40px rgba(0, 0, 0, 0.1)',
      }
    },
  },
  plugins: [
    require('@tailwindcss/typography'),
  ],
}
