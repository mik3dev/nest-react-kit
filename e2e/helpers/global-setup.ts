import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const MONOREPO_ROOT = join(import.meta.dirname, '..', '..');
const EMAIL_DIR = join(MONOREPO_ROOT, 'apps', 'api', 'tmp', 'emails');

export default function globalSetup() {
  // Clean email directory so tests don't pick up stale emails.
  if (existsSync(EMAIL_DIR)) {
    const files = readdirSync(EMAIL_DIR);
    for (const file of files) {
      rmSync(join(EMAIL_DIR, file));
    }
  } else {
    mkdirSync(EMAIL_DIR, { recursive: true });
  }
}
