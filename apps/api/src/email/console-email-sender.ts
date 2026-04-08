import { Injectable } from '@nestjs/common';
import type { EmailMessage, EmailSender } from '@repo/auth';

interface Logger {
  log(line: string): void;
}

@Injectable()
export class ConsoleEmailSender implements EmailSender {
  constructor(private readonly logger: Logger = console) {}

  async send(message: EmailMessage): Promise<void> {
    const banner = '─'.repeat(60);
    this.logger.log(banner);
    this.logger.log(`[email] To:      ${message.to}`);
    this.logger.log(`[email] Subject: ${message.subject}`);
    this.logger.log(banner);
    this.logger.log(message.text);
    this.logger.log(banner);
  }
}
