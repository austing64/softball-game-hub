/** @type {import('tailwindcss').Config} */
export default {
  content: ['./src/renderer/index.html', './src/renderer/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        field: {
          950: '#0b1410',
          900: '#0f1a15',
          800: '#16261f',
          700: '#1f382c',
          600: '#2c5040'
        },
        chalk: '#f4f1e8',
        clay: '#b4653a',
        // The scorebook: cream stock, navy printing, graphite pencil, red for outs.
        paper: { DEFAULT: '#fbf6e4', dark: '#f1e8cc', rule: '#c9d6e3' },
        ink: '#22345a',
        graphite: '#33302b',
        redink: '#b3322b',
        star: '#e8b931',
        // Potential stars: promoted prospects who develop at double speed.
        potential: '#6cc4e8',
        // Standings zones: the minors' top places go up, the majors' bottom places go down.
        promo: '#34d399',
        releg: '#f43f5e'
      },
      fontFamily: {
        score: ['"Courier New"', 'ui-monospace', 'monospace'],
        // Handwriting, for the marks a scorer makes on the card.
        pencil: ['"Segoe Print"', '"Bradley Hand"', '"Comic Sans MS"', 'cursive'],
        // The printed form itself.
        print: ['"Arial Narrow"', '"Roboto Condensed"', 'Arial', 'sans-serif']
      },
      keyframes: {
        // The user's own row in a table breathes, so it's the first thing the eye finds.
        'glow-pulse': {
          '0%, 100%': { boxShadow: '0 0 0 0 rgb(var(--glow, 232 185 49) / 0)' },
          '50%': { boxShadow: '0 0 18px 2px rgb(var(--glow, 232 185 49) / 0.35)' }
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' }
        },
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-6px)' }
        }
      },
      animation: {
        'glow-pulse': 'glow-pulse 2.4s ease-in-out infinite',
        shimmer: 'shimmer 3s linear infinite',
        float: 'float 4s ease-in-out infinite'
      }
    }
  },
  plugins: []
}
