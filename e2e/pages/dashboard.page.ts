import type { Page } from '@playwright/test';

export class DashboardPage {
  constructor(private readonly page: Page) {}

  async goto(): Promise<void> {
    await this.page.goto('/');
  }

  /** Returns the greeting heading text */
  heading() {
    return this.page.getByRole('heading', { level: 1 });
  }

  /** Checks if a given org name appears in the organizations list */
  orgListItem(orgName: string) {
    return this.page.getByRole('listitem').filter({ hasText: orgName });
  }

  /** Clicks the "Nueva organización" button to open the create org dialog */
  async clickNewOrganization(): Promise<void> {
    await this.page
      .getByRole('button', { name: 'Nueva organización' })
      .click();
  }

  /** Fills the org name in the create dialog and submits */
  async createOrganization(name: string): Promise<void> {
    await this.clickNewOrganization();
    const dialog = this.page.getByRole('dialog');
    await dialog.getByLabel(/nombre/i).fill(name);
    await dialog.getByRole('button', { name: /crear/i }).click();
    // Wait for dialog to close
    await dialog.waitFor({ state: 'detached', timeout: 10_000 });
  }

  /** Logout via the header button */
  async logout(): Promise<void> {
    await this.page.getByRole('button', { name: /Cerrar sesión/i }).click();
    await this.page.waitForURL('**/login');
  }
}
