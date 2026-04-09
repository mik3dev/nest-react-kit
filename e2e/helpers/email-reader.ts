import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const MONOREPO_ROOT = join(import.meta.dirname, '..', '..');
const DEFAULT_EMAIL_DIR = join(MONOREPO_ROOT, 'apps', 'api', 'tmp', 'emails');

/**
 * Finds the most recent email HTML file sent to a recipient.
 * FileEmailSender writes files as: `{ISO-timestamp-safe}-{safe-recipient}.html`
 * where safe-recipient replaces non-alphanumeric chars (except ._-) with `_`.
 */
export function findLatestEmailForRecipient(
  recipientEmail: string,
  emailDir = DEFAULT_EMAIL_DIR,
): string {
  const safeRecipient = recipientEmail.replace(/[^a-z0-9._-]+/gi, '_');
  const files = readdirSync(emailDir)
    .filter((f) => f.includes(safeRecipient) && f.endsWith('.html'))
    .sort()
    .reverse();

  if (files.length === 0) {
    throw new Error(
      `No email found for recipient "${recipientEmail}" (safe: "${safeRecipient}") in ${emailDir}`,
    );
  }

  return readFileSync(join(emailDir, files[0]!), 'utf8');
}

/**
 * Extracts the first URL containing pathPrefix from email HTML.
 * Looks for href attributes containing the path.
 */
export function extractTokenUrl(emailHtml: string, pathPrefix: string): string {
  const regex = new RegExp(`https?://[^"\\s<>]+${pathPrefix}[^"\\s<>]*`, 'g');
  const matches = emailHtml.match(regex);
  if (!matches || matches.length === 0) {
    throw new Error(`No URL found with path prefix "${pathPrefix}" in email HTML`);
  }
  return matches[0]!;
}

/**
 * Waits (polling) until an email appears for the given recipient,
 * up to maxWaitMs milliseconds with pollIntervalMs polling interval.
 */
export async function waitForEmail(
  recipientEmail: string,
  maxWaitMs = 10_000,
  pollIntervalMs = 500,
  emailDir = DEFAULT_EMAIL_DIR,
): Promise<string> {
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    try {
      return findLatestEmailForRecipient(recipientEmail, emailDir);
    } catch {
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    }
  }
  throw new Error(`Timed out waiting for email to ${recipientEmail} after ${maxWaitMs}ms`);
}
