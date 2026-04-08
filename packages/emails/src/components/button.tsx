import { Button as RButton } from '@react-email/components';
import { COLORS, RADIUS, SPACING, TYPOGRAPHY } from '@repo/design-tokens';

interface ButtonProps {
  href: string;
  children: React.ReactNode;
}

export function Button({ href, children }: ButtonProps) {
  return (
    <RButton
      href={href}
      style={{
        backgroundColor: COLORS.brand[600],
        color: COLORS.neutral[0],
        padding: `${SPACING[3]} ${SPACING[6]}`,
        borderRadius: RADIUS.md,
        fontFamily: TYPOGRAPHY.fontFamily.sans,
        fontWeight: TYPOGRAPHY.fontWeight.semibold,
        fontSize: TYPOGRAPHY.fontSize.base,
        textDecoration: 'none',
        display: 'inline-block',
      }}
    >
      {children}
    </RButton>
  );
}
