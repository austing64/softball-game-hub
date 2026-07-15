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
        clay: '#b4653a'
      },
      fontFamily: {
        score: ['"Courier New"', 'ui-monospace', 'monospace']
      }
    }
  },
  plugins: []
}
