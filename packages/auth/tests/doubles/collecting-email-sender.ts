import type { EmailMessage, EmailSender } from '../../src/ports/email-sender.js';

export class CollectingEmailSender implements EmailSender {
  readonly sent: EmailMessage[] = [];

  async send(message: EmailMessage): Promise<void> {
    this.sent.push({ ...message });
  }

  lastTo(address: string): EmailMessage | undefined {
    for (let i = this.sent.length - 1; i >= 0; i -= 1) {
      const msg = this.sent[i];
      if (msg && msg.to === address) return msg;
    }
    return undefined;
  }

  clear(): void {
    this.sent.length = 0;
  }
}
