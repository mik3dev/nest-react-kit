import { Text } from '@react-email/components';

import { Button } from '../components/button.js';
import { Layout } from '../components/layout.js';

export interface InvitationEmailProps {
  appName: string;
  organizationName: string;
  inviterName: string;
  role: string;
  link: string;
  ttlDays: number;
}

export function InvitationEmail({
  appName,
  organizationName,
  inviterName,
  role,
  link,
  ttlDays,
}: InvitationEmailProps) {
  return (
    <Layout
      appName={appName}
      preview={`${inviterName} invited you to ${organizationName}`}
      heading={`Join ${organizationName}`}
    >
      <Text style={{ marginTop: 0 }}>Hi,</Text>
      <Text>
        <strong>{inviterName}</strong> invited you to join{' '}
        <strong>{organizationName}</strong> on {appName} as{' '}
        <strong>{role}</strong>. Accept the invitation below to get started.
        This invitation expires in {ttlDays} days.
      </Text>
      <Text style={{ textAlign: 'center', margin: '32px 0' }}>
        <Button href={link}>Accept invitation</Button>
      </Text>
      <Text>Or copy this URL into your browser:</Text>
      <Text style={{ wordBreak: 'break-all', fontSize: '14px' }}>{link}</Text>
    </Layout>
  );
}

export default InvitationEmail;
