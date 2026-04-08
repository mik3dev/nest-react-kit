import { Text } from '@react-email/components';

import { Button } from '../components/button.js';
import { Layout } from '../components/layout.js';

export interface MagicLinkEmailProps {
  appName: string;
  userName: string;
  link: string;
  ttlMinutes: number;
}

export function MagicLinkEmail({
  appName,
  userName,
  link,
  ttlMinutes,
}: MagicLinkEmailProps) {
  return (
    <Layout
      appName={appName}
      preview={`Your sign-in link for ${appName}`}
      heading="Sign in to your account"
    >
      <Text style={{ marginTop: 0 }}>Hi {userName},</Text>
      <Text>
        Click the button below to sign in to {appName}. This link will expire in{' '}
        {ttlMinutes} minutes and can be used once.
      </Text>
      <Text style={{ textAlign: 'center', margin: '32px 0' }}>
        <Button href={link}>Sign in to {appName}</Button>
      </Text>
      <Text>
        If the button above doesn&apos;t work, copy and paste the following link
        into your browser:
      </Text>
      <Text style={{ wordBreak: 'break-all', fontSize: '14px' }}>{link}</Text>
    </Layout>
  );
}

export default MagicLinkEmail;
