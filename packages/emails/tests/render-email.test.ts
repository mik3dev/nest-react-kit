import { describe, expect, it } from 'vitest';
import { renderEmail } from '../src/index.js';

const APP = 'nest-react-kit';

describe('renderEmail', () => {
  it('renders the magic-link template', async () => {
    const result = await renderEmail('magic-link', {
      appName: APP,
      userName: 'Miguel',
      link: 'https://app.test/magic-link?token=abc',
      ttlMinutes: 15,
    });
    expect(result.html).toContain('https://app.test/magic-link?token=abc');
    expect(result.html).toContain('Miguel');
    expect(result.text).toContain('https://app.test/magic-link?token=abc');
    expect(result.subject).toContain(APP);
    expect(result.subject.toLowerCase()).toContain('sign-in');
  });

  it('renders the verify-email template', async () => {
    const result = await renderEmail('verify-email', {
      appName: APP,
      userName: 'Miguel',
      link: 'https://app.test/verify-email?token=abc',
      ttlHours: 24,
    });
    expect(result.html).toContain('https://app.test/verify-email?token=abc');
    expect(result.text).toContain('https://app.test/verify-email?token=abc');
    expect(result.subject.toLowerCase()).toContain('verify');
    expect(result.subject).toContain(APP);
  });

  it('renders the reset-password template', async () => {
    const result = await renderEmail('reset-password', {
      appName: APP,
      userName: 'Miguel',
      link: 'https://app.test/reset-password?token=abc',
      ttlMinutes: 30,
    });
    expect(result.html).toContain('https://app.test/reset-password?token=abc');
    expect(result.text).toContain('https://app.test/reset-password?token=abc');
    expect(result.subject.toLowerCase()).toContain('reset');
    expect(result.subject).toContain(APP);
  });

  it('renders the invitation template', async () => {
    const result = await renderEmail('invitation', {
      appName: APP,
      organizationName: 'Acme',
      inviterName: 'Alice',
      role: 'admin',
      link: 'https://app.test/accept-invitation?token=abc',
      ttlDays: 7,
    });
    expect(result.html).toContain('Acme');
    expect(result.html).toContain('Alice');
    expect(result.html).toContain('admin');
    expect(result.html).toContain('https://app.test/accept-invitation?token=abc');
    expect(result.text).toContain('Acme');
    expect(result.subject).toContain('Acme');
  });

  it('renders the welcome template', async () => {
    const result = await renderEmail('welcome', {
      appName: APP,
      userName: 'Miguel',
      appUrl: 'https://app.test',
    });
    expect(result.html).toContain('Miguel');
    expect(result.html).toContain('https://app.test');
    expect(result.text).toContain('Miguel');
    expect(result.subject.toLowerCase()).toContain('welcome');
    expect(result.subject).toContain(APP);
  });
});
