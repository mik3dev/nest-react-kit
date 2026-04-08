import { Text } from '@react-email/components';

import { Button } from '../components/button.js';
import { Layout } from '../components/layout.js';

export interface VerifyEmailEmailProps {
  appName: string;
  userName: string;
  link: string;
  ttlHours: number;
}

export function VerifyEmailEmail({
  appName,
  userName,
  link,
  ttlHours,
}: VerifyEmailEmailProps) {
  return (
    <Layout
      appName={appName}
      preview={`Verify your email for ${appName}`}
      heading="Confirm your email address"
    >
      <Text style={{ marginTop: 0 }}>Hi {userName},</Text>
      <Text>
        Welcome to {appName}. Please confirm your email address so you can
        unlock the full features of your account. This link expires in{' '}
        {ttlHours} hours.
      </Text>
      <Text style={{ textAlign: 'center', margin: '32px 0' }}>
        <Button href={link}>Verify my email</Button>
      </Text>
      <Text>Or copy this URL into your browser:</Text>
      <Text style={{ wordBreak: 'break-all', fontSize: '14px' }}>{link}</Text>
    </Layout>
  );
}

export default VerifyEmailEmail;
