import type { Page } from '@playwright/test';

export class LoginPage {
  constructor(private readonly page: Page) {}

  async goto(): Promise<void> {
    await this.page.goto('/login');
  }

  async fillEmail(email: string): Promise<void> {
    await this.page.getByLabel('Email').fill(email);
  }

  async fillPassword(password: string): Promise<void> {
    await this.page.getByLabel('Contraseña').fill(password);
  }

  async submit(): Promise<void> {
    await this.page.getByRole('button', { name: 'Entrar' }).click();
  }

  async loginAs(email: string, password: string): Promise<void> {
    await this.fillEmail(email);
    await this.fillPassword(password);
    await this.submit();
    await this.page.waitForURL('/', { timeout: 15_000 });
  }

  async requestMagicLink(email: string): Promise<void> {
    await this.fillEmail(email);
    await this.page.getByRole('button', { name: /enlace mágico/i }).click();
  }

  async waitForMagicLinkSuccess(): Promise<void> {
    await this.page
      .getByText(/Si el email existe/i)
      .waitFor({ state: 'visible' });
  }
}
