import { describe, expect, it, vi } from 'vitest';
import { ConsoleEmailSender } from '../../src/email/console-email-sender.js';

describe('ConsoleEmailSender', () => {
  it('writes the email to the configured logger', async () => {
    const lines: string[] = [];
    const logger = { log: (line: string) => lines.push(line) };
    const sender = new ConsoleEmailSender(logger);

    await sender.send({
      to: 'miguel@example.com',
      subject: 'Hello',
      html: '<p>Hello</p>',
      text: 'Hello',
    });

    const all = lines.join('\n');
    expect(all).toContain('miguel@example.com');
    expect(all).toContain('Hello');
  });

  it('falls back to console.log if no logger is provided', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const sender = new ConsoleEmailSender();
      await sender.send({
        to: 'a@b.com',
        subject: 'subj',
        html: '<p>html</p>',
        text: 'text',
      });
      expect(spy).toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});
