import type { Config } from 'tailwindcss';
import { COLORS, SPACING, TYPOGRAPHY, RADIUS } from '@repo/design-tokens';

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: COLORS.brand,
        neutral: COLORS.neutral,
        danger: COLORS.danger,
        success: COLORS.success,
      },
      fontFamily: {
        sans: TYPOGRAPHY.fontFamily.sans.split(',').map((s) => s.trim()),
        mono: TYPOGRAPHY.fontFamily.mono.split(',').map((s) => s.trim()),
      },
      fontSize: TYPOGRAPHY.fontSize,
      lineHeight: TYPOGRAPHY.lineHeight,
      fontWeight: TYPOGRAPHY.fontWeight,
      spacing: SPACING,
      borderRadius: RADIUS,
    },
  },
  plugins: [],
};

export default config;
