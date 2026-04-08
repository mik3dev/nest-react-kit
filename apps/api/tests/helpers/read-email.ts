import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export interface CapturedEmail {
  filename: string;
  html: string;
  subject: string;
  to: string;
}

/**
 * Polls the given directory until a file matching the predicate appears,
 * then returns the latest matching email. Throws if the timeout elapses.
 */
export async function waitForEmail(
  dir: string,
  predicate: (email: CapturedEmail) => boolean,
  timeoutMs = 5000,
): Promise<CapturedEmail> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const matches = listEmails(dir).filter(predicate);
    if (matches.length > 0) {
      return matches[matches.length - 1]!;
    }
    await sleep(50);
  }
  throw new Error(
    `waitForEmail: no matching email in ${dir} within ${timeoutMs}ms`,
  );
}

export function listEmails(dir: string): CapturedEmail[] {
  let files: string[];
  try {
    files = readdirSync(dir);
  } catch {
    return [];
  }
  return files
    .filter((f) => f.endsWith('.html'))
    .sort() // ISO timestamp prefix → chronological
    .map((filename) => {
      const html = readFileSync(join(dir, filename), 'utf8');
      const subject = extractLine(html, /<strong>Subject:<\/strong>\s*([^<]+)</);
      const to = extractLine(html, /<strong>To:<\/strong>\s*([^<]+)</);
      return { filename, html, subject, to };
    });
}

/**
 * Extract a token from a link of the form ?token=<value> in the email HTML.
 */
export function extractTokenFromEmail(html: string): string {
  const match = /\?token=([^"&<\s]+)/.exec(html);
  if (!match) {
    throw new Error('extractTokenFromEmail: no token found in email html');
  }
  return match[1]!;
}

function extractLine(html: string, pattern: RegExp): string {
  const match = pattern.exec(html);
  return match ? decodeEntities(match[1]!.trim()) : '';
}

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
