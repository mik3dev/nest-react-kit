import { Text } from '@react-email/components';

import { Button } from '../components/button.js';
import { Layout } from '../components/layout.js';

export interface WelcomeEmailProps {
  appName: string;
  userName: string;
  appUrl: string;
}

export function WelcomeEmail({
  appName,
  userName,
  appUrl,
}: WelcomeEmailProps) {
  return (
    <Layout
      appName={appName}
      preview={`Welcome to ${appName}`}
      heading={`Welcome to ${appName}`}
    >
      <Text style={{ marginTop: 0 }}>Hi {userName},</Text>
      <Text>
        Your email has been verified and your account is ready to go. You can
        sign in to {appName} using the button below.
      </Text>
      <Text style={{ textAlign: 'center', margin: '32px 0' }}>
        <Button href={appUrl}>Open {appName}</Button>
      </Text>
      <Text>Thanks for joining us — we&apos;re glad you&apos;re here.</Text>
    </Layout>
  );
}

export default WelcomeEmail;
