import type { Page } from '@playwright/test';

export interface RegisterData {
  name: string;
  email: string;
  password: string;
}

export class RegisterPage {
  constructor(private readonly page: Page) {}

  async goto(): Promise<void> {
    await this.page.goto('/register');
  }

  async fillName(name: string): Promise<void> {
    await this.page.getByLabel('Nombre').fill(name);
  }

  async fillEmail(email: string): Promise<void> {
    await this.page.getByLabel('Email').fill(email);
  }

  async fillPassword(password: string): Promise<void> {
    await this.page.getByLabel('Contraseña').fill(password);
  }

  async submit(): Promise<void> {
    await this.page.getByRole('button', { name: 'Crear cuenta' }).click();
  }

  async register(data: RegisterData): Promise<void> {
    await this.fillName(data.name);
    await this.fillEmail(data.email);
    await this.fillPassword(data.password);
    await this.submit();
  }
}
