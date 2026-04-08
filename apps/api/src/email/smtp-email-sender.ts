import { Injectable } from '@nestjs/common';
import type { EmailMessage, EmailSender } from '@repo/auth';

export interface SmtpTransporter {
  sendMail(input: {
    from: string;
    to: string;
    subject: string;
    html: string;
    text: string;
  }): Promise<unknown>;
}

@Injectable()
export class SmtpEmailSender implements EmailSender {
  constructor(
    private readonly transporter: SmtpTransporter,
    private readonly from: string,
  ) {}

  async send(message: EmailMessage): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
    });
  }
}
