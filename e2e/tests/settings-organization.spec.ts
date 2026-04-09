import { expect } from '@playwright/test';
import { test } from '../fixtures/auth.fixture.js';
import { SettingsOrganizationPage } from '../pages/settings-organization.page.js';
import { DashboardPage } from '../pages/dashboard.page.js';

test.describe('Settings — Organization', () => {
  test('shows current organization details and member role', async ({
    authenticatedPage,
  }) => {
    const org = new SettingsOrganizationPage(authenticatedPage);
    await org.goto();

    // Should show "Tu organización" section
    await expect(
      authenticatedPage.getByRole('heading', { name: /Organización/i }).first(),
    ).toBeVisible();

    // Should show role (owner for personal org)
    await expect(authenticatedPage.getByText(/owner/i).first()).toBeVisible();
  });

  test('can rename org (non-personal org)', async ({ authenticatedPage }) => {
    // First create a new non-personal org via dashboard
    const dashboard = new DashboardPage(authenticatedPage);
    await dashboard.goto();

    const orgName = `MyOrg-${Date.now()}`;
    await dashboard.createOrganization(orgName);

    // Switch to the new org via the Radix Select org switcher in header
    const switcher = authenticatedPage.getByRole('combobox');
    await switcher.click();
    await authenticatedPage
      .getByRole('option', { name: orgName })
      .click();

    // Now navigate to org settings
    const org = new SettingsOrganizationPage(authenticatedPage);
    await org.goto();
    await authenticatedPage.waitForLoadState('networkidle');

    const newName = `${orgName}-renamed`;
    await org.renameOrg(newName);

    await expect(
      authenticatedPage.getByText('Organización actualizada'),
    ).toBeVisible();
  });

  test('can invite and revoke member invitation', async ({ authenticatedPage }) => {
    const org = new SettingsOrganizationPage(authenticatedPage);
    await org.goto();

    const inviteEmail = `invited-${Date.now()}@test.com`;
    await org.inviteMember(inviteEmail);

    // Invitation should appear in pending list
    await expect(
      authenticatedPage.getByText(inviteEmail),
    ).toBeVisible();

    // Revoke the invitation
    await org.revokeInvitation(inviteEmail);

    // After revocation, the invitation email should disappear
    await expect(
      authenticatedPage.getByText(inviteEmail),
    ).not.toBeVisible();
  });
});
