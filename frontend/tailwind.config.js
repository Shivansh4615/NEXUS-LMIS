/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        nexus: {
          navy: '#0F2744',
          'navy-light': '#1B3B63',
          saffron: '#D97706',
          emerald: '#047857',
          slate: '#475569'
        }
      }
    }
  },
  plugins: []
};
