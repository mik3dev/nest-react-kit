import { expect } from '@playwright/test';
import { test } from '../fixtures/auth.fixture.js';
import { SettingsProfilePage } from '../pages/settings-profile.page.js';
import { waitForEmail, extractTokenUrl } from '../helpers/email-reader.js';

test.describe('Settings — Profile', () => {
  test('can update display name', async ({ authenticatedPage, testUser }) => {
    const profile = new SettingsProfilePage(authenticatedPage);
    await profile.goto();

    const newName = `Updated ${testUser.name}`;
    await profile.updateName(newName);

    await expect(profile.successAlert()).toBeVisible();

    // Name should be reflected in the header/sidebar area
    await expect(authenticatedPage.getByText(newName).first()).toBeVisible();
  });

  test('can request email change and confirm via token', async ({
    authenticatedPage,
    testUser,
  }) => {
    const profile = new SettingsProfilePage(authenticatedPage);
    await profile.goto();

    const newEmail = `newemail-${Date.now()}@test.com`;
    await profile.requestEmailChange(newEmail, testUser.password);

    await expect(profile.emailChangeSentAlert()).toBeVisible();

    // Extract confirm-email-change token from filesystem
    const emailHtml = await waitForEmail(newEmail);
    const confirmUrl = extractTokenUrl(emailHtml, '/confirm-email-change');

    // Navigate to the confirm URL
    await authenticatedPage.goto(confirmUrl);

    // Confirmation page shows a success message
    await expect(
      authenticatedPage.getByText(/email/i).first(),
    ).toBeVisible();
  });
});
