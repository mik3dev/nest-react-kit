import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '@repo/design-tokens';

interface CodeProps {
  children: React.ReactNode;
}

export function Code({ children }: CodeProps) {
  return (
    <span
      style={{
        backgroundColor: COLORS.neutral[100],
        color: COLORS.neutral[900],
        padding: `${SPACING[1]} ${SPACING[2]}`,
        borderRadius: RADIUS.sm,
        fontFamily: TYPOGRAPHY.fontFamily.mono,
        fontSize: TYPOGRAPHY.fontSize.sm,
      }}
    >
      {children}
    </span>
  );
}
