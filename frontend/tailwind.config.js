/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'Manrope', 'ui-sans-serif', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif']
      },
      colors: {
        nexus: {
          sidebar: '#0B1220',
          'sidebar-hover': '#141E33',
          'sidebar-active': '#1E293B',
          primary: '#2563EB',
          'primary-hover': '#1D4ED8',
          intelligence: '#0D9488',
          canvas: '#F8FAFC',
          surface: '#FFFFFF',
          text: '#0F172A',
          muted: '#64748B',
          border: '#E2E8F0',
          success: '#16A34A',
          warning: '#D97706',
          danger: '#DC2626',
          navy: '#0B1220',
          'navy-light': '#1E293B',
          saffron: '#D97706',
          emerald: '#16A34A',
          slate: '#64748B'
        }
      },
      boxShadow: {
        card: '0 1px 2px 0 rgba(15, 23, 42, 0.04), 0 1px 3px 0 rgba(15, 23, 42, 0.03)',
        'card-hover': '0 4px 12px -2px rgba(15, 23, 42, 0.07), 0 2px 4px -2px rgba(15, 23, 42, 0.04)'
      }
    }
  },
  plugins: []
};
