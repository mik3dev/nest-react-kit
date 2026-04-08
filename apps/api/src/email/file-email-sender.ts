import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Injectable } from '@nestjs/common';

import type { EmailMessage, EmailSender } from '@repo/auth';

@Injectable()
export class FileEmailSender implements EmailSender {
  constructor(private readonly directory: string) {}

  async send(message: EmailMessage): Promise<void> {
    mkdirSync(this.directory, { recursive: true });
    const safeRecipient = message.to.replace(/[^a-z0-9._-]+/gi, '_');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `${stamp}-${safeRecipient}.html`;
    const body = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8">
    <title>${escapeHtml(message.subject)}</title>
  </head>
  <body>
    <p><strong>To:</strong> ${escapeHtml(message.to)}</p>
    <p><strong>Subject:</strong> ${escapeHtml(message.subject)}</p>
    <hr>
    ${message.html}
  </body>
</html>
`;
    writeFileSync(join(this.directory, filename), body, 'utf8');
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
