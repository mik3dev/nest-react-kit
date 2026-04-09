import type { Page } from '@playwright/test';

export class SettingsOrganizationPage {
  constructor(private readonly page: Page) {}

  async goto(): Promise<void> {
    await this.page.goto('/settings/organization');
  }

  /** Renames the current organization (only visible if owner of non-personal org) */
  async renameOrg(newName: string): Promise<void> {
    const nameInput = this.page.getByLabel('Nombre');
    await nameInput.clear();
    await nameInput.fill(newName);
    await this.page.getByRole('button', { name: /Guardar/i }).click();
    await this.page
      .getByText('Organización actualizada')
      .waitFor({ state: 'visible', timeout: 8_000 });
  }

  /** Invites a member by email (with default role 'member') */
  async inviteMember(email: string): Promise<void> {
    // The invite form has label "Email" for invite-email
    await this.page.getByLabel('Email').last().fill(email);
    await this.page.getByRole('button', { name: /Invitar/i }).click();
    await this.page
      .getByText('Invitación enviada')
      .waitFor({ state: 'visible', timeout: 8_000 });
  }

  /** Revokes the first pending invitation by email */
  async revokeInvitation(email: string): Promise<void> {
    const inviteRow = this.page.getByRole('listitem').filter({ hasText: email });
    await inviteRow.getByRole('button', { name: /Revocar/i }).click();

    // ConfirmDialog uses role="alertdialog"
    const dialog = this.page.getByRole('alertdialog');
    await dialog.waitFor({ state: 'visible' });
    await dialog.getByRole('button', { name: /Revocar/i }).click();
    await dialog.waitFor({ state: 'detached', timeout: 8_000 });
  }

  /** Returns pending invitation list items */
  pendingInvitations() {
    return this.page.getByText(/expira/i);
  }

  /** Returns the role text for the current user's membership */
  currentUserRole() {
    return this.page.getByText(/Tu rol/i).locator('..').getByRole('definition');
  }
}
