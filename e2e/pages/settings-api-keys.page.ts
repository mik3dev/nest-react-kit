import type { Page } from '@playwright/test';

export class SettingsApiKeysPage {
  constructor(private readonly page: Page) {}

  async goto(): Promise<void> {
    await this.page.goto('/settings/api-keys');
  }

  /**
   * Creates a new API key and returns the plain key shown in the reveal dialog.
   */
  async createKey(name: string, scopes?: string): Promise<string> {
    await this.page.getByLabel('Nombre').fill(name);
    if (scopes) {
      await this.page.getByLabel(/Scopes/i).fill(scopes);
    }
    await this.page.getByRole('button', { name: /Crear API key/i }).click();

    // Wait for the reveal dialog
    const dialog = this.page.getByRole('dialog');
    await dialog.waitFor({ state: 'visible', timeout: 8_000 });

    const plainKey = await dialog.getByRole('textbox').inputValue();
    return plainKey;
  }

  /** Closes the plain key dialog by clicking "Entendido" */
  async closeKeyDialog(): Promise<void> {
    const dialog = this.page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Entendido' }).click();
    await dialog.waitFor({ state: 'detached', timeout: 8_000 });
  }

  /** Revokes a key by name */
  async revokeKey(name: string): Promise<void> {
    const keyRow = this.page.getByRole('listitem').filter({ hasText: name });
    await keyRow.getByRole('button', { name: /Revocar/i }).click();

    // ConfirmDialog uses role="alertdialog"
    const dialog = this.page.getByRole('alertdialog');
    await dialog.waitFor({ state: 'visible', timeout: 5_000 });
    // Click the confirm "Revocar" button inside the dialog
    await dialog.getByRole('button', { name: 'Revocar' }).click();
    // Wait for the key to disappear from the list (confirm the action succeeded)
    await keyRow.waitFor({ state: 'detached', timeout: 10_000 });
  }

  /** Returns the active keys card content */
  activeKeysList() {
    return this.page.getByText('Keys activas').locator('..').locator('..');
  }

  /** Returns a specific key list item by name */
  keyItem(name: string) {
    return this.page.getByRole('listitem').filter({ hasText: name });
  }
}
