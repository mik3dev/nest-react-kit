import { Text } from '@react-email/components';

import { Button } from '../components/button.js';
import { Layout } from '../components/layout.js';

export interface ResetPasswordEmailProps {
  appName: string;
  userName: string;
  link: string;
  ttlMinutes: number;
}

export function ResetPasswordEmail({
  appName,
  userName,
  link,
  ttlMinutes,
}: ResetPasswordEmailProps) {
  return (
    <Layout
      appName={appName}
      preview={`Reset your ${appName} password`}
      heading="Reset your password"
    >
      <Text style={{ marginTop: 0 }}>Hi {userName},</Text>
      <Text>
        Someone requested a password reset for your {appName} account. If it
        was you, click the button below to set a new password. This link
        expires in {ttlMinutes} minutes.
      </Text>
      <Text style={{ textAlign: 'center', margin: '32px 0' }}>
        <Button href={link}>Reset password</Button>
      </Text>
      <Text>If you did not request this, you can safely ignore this email.</Text>
      <Text>Or copy this URL into your browser:</Text>
      <Text style={{ wordBreak: 'break-all', fontSize: '14px' }}>{link}</Text>
    </Layout>
  );
}

export default ResetPasswordEmail;
