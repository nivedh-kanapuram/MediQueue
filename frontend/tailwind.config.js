/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ivory: '#F8FAF7',
        forest: {
          DEFAULT: '#174D3A',
          deep: '#0F3629',
          light: '#1E614A',
        },
        emerald: {
          brand: '#27875D',
          fresh: '#43A879',
          glow: '#5BC291',
        },
        sage: {
          DEFAULT: '#DCEBDF',
          muted: '#C8DEC9',
          border: '#E1EAE3',
        },
        mint: {
          DEFAULT: '#EDF5EF',
          soft: '#F2F7F3',
        },
        charcoal: {
          DEFAULT: '#202923',
          secondary: '#526057',
          muted: '#77847B',
        },
      },
      fontFamily: {
        display: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        sans: ['"DM Sans"', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(23, 77, 58, 0.04), 0 8px 24px -12px rgba(23, 77, 58, 0.08)',
        elevated: '0 4px 16px -4px rgba(23, 77, 58, 0.12), 0 12px 32px -12px rgba(23, 77, 58, 0.14)',
        glow: '0 10px 28px -8px rgba(39, 135, 93, 0.42)',
      },
      backgroundImage: {
        'gradient-forest': 'linear-gradient(135deg, #0F3629 0%, #174D3A 52%, #27875D 100%)',
        'gradient-emerald': 'linear-gradient(135deg, #174D3A 0%, #27875D 65%, #43A879 100%)',
        'gradient-sage': 'linear-gradient(135deg, #EDF5EF 0%, #DCEBDF 100%)',
        'gradient-atmosphere': 'radial-gradient(ellipse at top right, rgba(67,168,121,0.12), transparent 55%), radial-gradient(ellipse at bottom left, rgba(23,77,58,0.06), transparent 60%)',
      },
      borderRadius: {
        xl: '0.875rem',
        '2xl': '1.125rem',
        '3xl': '1.5rem',
      },
    },
  },
  plugins: [],
};
