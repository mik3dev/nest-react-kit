import { expect } from '@playwright/test';
import { test } from '../fixtures/auth.fixture.js';
import { SettingsSecurityPage } from '../pages/settings-security.page.js';
import { LoginPage } from '../pages/login.page.js';

test.describe('Settings — Security', () => {
  test('shows active sessions list', async ({ authenticatedPage }) => {
    const security = new SettingsSecurityPage(authenticatedPage);
    await security.goto();

    // At least the current session should appear
    await expect(
      authenticatedPage.getByText('Sesión actual'),
    ).toBeVisible();
  });

  test('can change password → redirects to login → login with new password', async ({
    authenticatedPage,
    testUser,
  }) => {
    const security = new SettingsSecurityPage(authenticatedPage);
    await security.goto();

    const newPassword = 'NewPass5678!@';
    // changePassword waits for redirect to /login
    await security.changePassword(testUser.password, newPassword);

    await expect(authenticatedPage).toHaveURL(/\/login/);

    // Login with the new password
    const loginPage = new LoginPage(authenticatedPage);
    await loginPage.goto();
    await loginPage.loginAs(testUser.email, newPassword);

    await expect(authenticatedPage).toHaveURL('/');
  });

  test('can logout all sessions', async ({ authenticatedPage }) => {
    const security = new SettingsSecurityPage(authenticatedPage);
    await security.goto();

    await security.logoutAll();
    await expect(authenticatedPage).toHaveURL(/\/login/);
  });
});
