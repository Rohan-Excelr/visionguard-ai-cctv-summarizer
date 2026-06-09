export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'Segoe UI', 'system-ui', 'sans-serif']
      },
      colors: {
        ink: '#08111c',
        panel: '#101b28',
        cyanline: '#49d4ff',
        mintline: '#6df7c1',
        amberline: '#f7c96d'
      },
      boxShadow: {
        control: '0 24px 80px rgba(0, 0, 0, 0.28)'
      }
    }
  },
  plugins: []
};
