import type { Page } from '@playwright/test';

export class SettingsSecurityPage {
  constructor(private readonly page: Page) {}

  async goto(): Promise<void> {
    await this.page.goto('/settings/security');
  }

  /** Changes password and waits for the redirect to /login */
  async changePassword(
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    await this.page.getByLabel('Contraseña actual').fill(currentPassword);
    await this.page.getByLabel('Nueva contraseña').fill(newPassword);
    await this.page
      .getByRole('button', { name: /Cambiar contraseña/i })
      .click();
    // Backend invalidates all sessions; app redirects to /login after ~1200ms
    await this.page.waitForURL('**/login', { timeout: 10_000 });
  }

  /** Clicks "Cerrar todas las sesiones" and waits for redirect */
  async logoutAll(): Promise<void> {
    await this.page
      .getByRole('button', { name: /Cerrar todas las sesiones/i })
      .click();
    await this.page.waitForURL('**/login', { timeout: 10_000 });
  }

  /** Returns the active sessions list */
  sessionsList() {
    return this.page.getByRole('listitem').filter({ hasText: /Actual/i });
  }

  /** Returns all session list items */
  allSessions() {
    return this.page.locator('ul').filter({ hasText: /Actual/ }).getByRole('listitem');
  }
}
