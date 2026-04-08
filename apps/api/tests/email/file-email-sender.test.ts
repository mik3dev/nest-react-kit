import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FileEmailSender } from '../../src/email/file-email-sender.js';

describe('FileEmailSender', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'nrk-emails-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('writes the email to a file in the directory', async () => {
    const sender = new FileEmailSender(dir);
    await sender.send({
      to: 'miguel@example.com',
      subject: 'Hello',
      html: '<p>Hello, Miguel</p>',
      text: 'Hello, Miguel',
    });

    const files = readdirSync(dir);
    expect(files).toHaveLength(1);
    const file = files[0]!;
    expect(file).toContain('miguel');
    expect(file.endsWith('.html')).toBe(true);
    const contents = readFileSync(join(dir, file), 'utf8');
    expect(contents).toContain('Hello, Miguel');
  });

  it('writes one file per send call', async () => {
    const sender = new FileEmailSender(dir);
    await sender.send({
      to: 'a@example.com',
      subject: 's',
      html: '<p>1</p>',
      text: '1',
    });
    await sender.send({
      to: 'b@example.com',
      subject: 's',
      html: '<p>2</p>',
      text: '2',
    });
    expect(readdirSync(dir)).toHaveLength(2);
  });

  it('creates the directory if it does not exist', async () => {
    const subdir = join(dir, 'nested', 'further');
    const sender = new FileEmailSender(subdir);
    await sender.send({
      to: 'a@example.com',
      subject: 's',
      html: '<p>x</p>',
      text: 'x',
    });
    expect(readdirSync(subdir).length).toBe(1);
  });
});
