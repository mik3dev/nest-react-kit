import { resolve } from 'node:path';
import { Global, Module, type Provider } from '@nestjs/common';
import nodemailer from 'nodemailer';

import { EnvService } from '../config/env.service.js';
import { ConsoleEmailSender } from './console-email-sender.js';
import { EMAIL_SENDER } from './email.tokens.js';
import { FileEmailSender } from './file-email-sender.js';
import { SmtpEmailSender } from './smtp-email-sender.js';

const provider: Provider = {
  provide: EMAIL_SENDER,
  inject: [EnvService],
  useFactory: (env: EnvService) => {
    const driver = env.get('EMAIL_DRIVER');
    if (driver === 'smtp') {
      const host = env.get('SMTP_HOST');
      if (!host) throw new Error('SMTP_HOST required when EMAIL_DRIVER=smtp');
      const transporter = nodemailer.createTransport({
        host,
        port: env.get('SMTP_PORT') ?? 587,
        secure: env.get('SMTP_SECURE') ?? false,
        auth:
          env.get('SMTP_USER') && env.get('SMTP_PASS')
            ? { user: env.get('SMTP_USER')!, pass: env.get('SMTP_PASS')! }
            : undefined,
      });
      return new SmtpEmailSender(transporter, env.get('EMAIL_FROM'));
    }
    if (driver === 'file') {
      const override = env.get('EMAIL_FILE_DIR');
      const dir = override ?? resolve(process.cwd(), 'tmp/emails');
      return new FileEmailSender(dir);
    }
    return new ConsoleEmailSender();
  },
};

@Global()
@Module({
  providers: [provider],
  exports: [EMAIL_SENDER],
})
export class EmailModule {}
