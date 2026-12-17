/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        workbench: {
          bg: '#0d1117',
          panel: '#161b22',
          elevated: '#1f2630',
          border: '#30363d',
          accent: '#3b82f6',
        },
      },
    },
  },
  plugins: [],
};
