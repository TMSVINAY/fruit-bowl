import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './lib/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        forest: {
          50: '#F1F7F3',
          100: '#E2EFE7',
          200: '#C5DFCF',
          300: '#9BC8AD',
          400: '#68AA84',
          500: '#3F8B61',
          600: '#2B704C',
          700: '#22593D',
          800: '#1B4632',
          900: '#123526',
          950: '#0A2117',
        },
        gold: {
          50: '#FBF7EC',
          100: '#F5ECD2',
          200: '#EBD8A5',
          300: '#DFC074',
          400: '#D3A94B',
          500: '#C09135',
          600: '#A1742A',
          700: '#7D5824',
        },
        cream: '#FBFAF5',
        ink: '#14251C',
        muted: '#66766D',
        line: '#E4EAE5',
      },
      fontFamily: {
        sans: ['"Manrope Variable"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"Fraunces Variable"', 'Georgia', 'serif'],
      },
      boxShadow: {
        soft: '0 18px 50px -24px rgba(18, 53, 38, 0.28)',
        card: '0 1px 2px rgba(18, 53, 38, 0.04), 0 12px 32px -20px rgba(18, 53, 38, 0.24)',
      },
      borderRadius: {
        '4xl': '2rem',
      },
    },
  },
  plugins: [],
};

export default config;
