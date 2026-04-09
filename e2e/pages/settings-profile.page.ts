import type { Page } from '@playwright/test';

export class SettingsProfilePage {
  constructor(private readonly page: Page) {}

  async goto(): Promise<void> {
    await this.page.goto('/settings/profile');
  }

  /** Updates the display name and waits for success */
  async updateName(newName: string): Promise<void> {
    const nameInput = this.page.getByLabel('Nombre');
    await nameInput.clear();
    await nameInput.fill(newName);
    await this.page
      .getByRole('button', { name: /Guardar cambios/i })
      .click();
    await this.page
      .getByText('Perfil actualizado')
      .waitFor({ state: 'visible', timeout: 8_000 });
  }

  /** Requests an email change and waits for success message */
  async requestEmailChange(newEmail: string, currentPassword: string): Promise<void> {
    await this.page.getByLabel('Nuevo email').fill(newEmail);
    await this.page.getByLabel('Contraseña actual').fill(currentPassword);
    await this.page
      .getByRole('button', { name: /Solicitar cambio de email/i })
      .click();
    await this.page
      .getByText(/Revisa tu bandeja/i)
      .waitFor({ state: 'visible', timeout: 8_000 });
  }

  /** Success message text after profile save */
  successAlert() {
    return this.page.getByText('Perfil actualizado');
  }

  /** Success message text after email change request */
  emailChangeSentAlert() {
    return this.page.getByText(/Revisa tu bandeja/i);
  }
}
