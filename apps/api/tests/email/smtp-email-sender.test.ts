import { describe, expect, it, vi } from 'vitest';
import { SmtpEmailSender } from '../../src/email/smtp-email-sender.js';

describe('SmtpEmailSender', () => {
  it('forwards the message to the underlying transporter', async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: 'msg-1' });
    const transporter = { sendMail };
    const sender = new SmtpEmailSender(transporter, 'noreply@app.test');

    await sender.send({
      to: 'miguel@example.com',
      subject: 'Hello',
      html: '<p>Hello</p>',
      text: 'Hello',
    });

    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(sendMail).toHaveBeenCalledWith({
      from: 'noreply@app.test',
      to: 'miguel@example.com',
      subject: 'Hello',
      html: '<p>Hello</p>',
      text: 'Hello',
    });
  });

  it('propagates transporter errors', async () => {
    const sendMail = vi.fn().mockRejectedValue(new Error('SMTP down'));
    const sender = new SmtpEmailSender({ sendMail }, 'a@b.com');
    await expect(
      sender.send({ to: 't', subject: 's', html: 'h', text: 't' }),
    ).rejects.toThrow('SMTP down');
  });
});
