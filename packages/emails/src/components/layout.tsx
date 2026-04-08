import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Section,
  Text,
} from '@react-email/components';
import { COLORS, SPACING, TYPOGRAPHY } from '@repo/design-tokens';

interface LayoutProps {
  appName: string;
  preview: string;
  heading: string;
  children: React.ReactNode;
}

export function Layout({ appName, preview, heading, children }: LayoutProps) {
  return (
    <Html>
      <Head />
      <Preview>{preview}</Preview>
      <Body
        style={{
          backgroundColor: COLORS.neutral[50],
          fontFamily: TYPOGRAPHY.fontFamily.sans,
          margin: 0,
          padding: 0,
        }}
      >
        <Container
          style={{
            backgroundColor: COLORS.neutral[0],
            maxWidth: '560px',
            margin: '0 auto',
            padding: SPACING[8],
            borderRadius: '8px',
            marginTop: SPACING[8],
            marginBottom: SPACING[8],
          }}
        >
          <Section>
            <Text
              style={{
                color: COLORS.brand[600],
                fontSize: TYPOGRAPHY.fontSize.sm,
                fontWeight: TYPOGRAPHY.fontWeight.semibold,
                letterSpacing: '0.05em',
                textTransform: 'uppercase',
                marginTop: 0,
                marginBottom: SPACING[4],
              }}
            >
              {appName}
            </Text>
            <Heading
              as="h1"
              style={{
                color: COLORS.neutral[900],
                fontSize: TYPOGRAPHY.fontSize['2xl'],
                fontWeight: TYPOGRAPHY.fontWeight.bold,
                lineHeight: TYPOGRAPHY.lineHeight.tight,
                marginTop: 0,
                marginBottom: SPACING[6],
              }}
            >
              {heading}
            </Heading>
          </Section>
          <Section style={{ color: COLORS.neutral[700], fontSize: TYPOGRAPHY.fontSize.base, lineHeight: TYPOGRAPHY.lineHeight.relaxed }}>
            {children}
          </Section>
          <Hr style={{ borderColor: COLORS.neutral[200], marginTop: SPACING[8], marginBottom: SPACING[4] }} />
          <Text
            style={{
              color: COLORS.neutral[500],
              fontSize: TYPOGRAPHY.fontSize.xs,
              lineHeight: TYPOGRAPHY.lineHeight.normal,
              marginTop: 0,
            }}
          >
            You received this email because an action was requested on your {appName} account. If you did not expect this, you can safely ignore it.
          </Text>
        </Container>
      </Body>
    </Html>
  );
}
