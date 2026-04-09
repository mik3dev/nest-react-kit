import { test, expect } from '@playwright/test';
import { ApiHelper } from '../helpers/api-helper.js';
import { waitForEmail, extractTokenUrl } from '../helpers/email-reader.js';
import { LoginPage } from '../pages/login.page.js';
import { RegisterPage } from '../pages/register.page.js';
import { DashboardPage } from '../pages/dashboard.page.js';

const PASSWORD = 'Test1234!@';

test.describe('Auth flow', () => {
  test('register → verify email → login → logout → magic link', async ({ page }) => {
    const suffix = Date.now();
    const email = `authflow-${suffix}@test.com`;
    const name = 'Auth Flow User';

    // --- 1. Register via UI ---
    const registerPage = new RegisterPage(page);
    await registerPage.goto();
    await registerPage.register({ name, email, password: PASSWORD });

    // After register, the page auto-logs in and navigates to /
    await page.waitForURL('/', { timeout: 15_000 });
    await expect(page.getByRole('heading', { level: 1 })).toContainText(name);

    // --- 2. Logout so we can test the verify-email flow ---
    const dashboard = new DashboardPage(page);
    await dashboard.logout();
    await expect(page).toHaveURL(/\/login/);

    // --- 3. Extract verify-email token from filesystem ---
    const emailHtml = await waitForEmail(email);
    const verifyUrl = extractTokenUrl(emailHtml, '/verify-email');

    // Navigate to verify URL
    await page.goto(verifyUrl);

    // Page shows success, then redirects to /login after ~1500ms
    await page.waitForURL('**/login', { timeout: 10_000 });

    // --- 4. Login with credentials ---
    const loginPage = new LoginPage(page);
    await loginPage.loginAs(email, PASSWORD);

    await expect(page).toHaveURL('/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(name);

    // --- 5. Logout ---
    await dashboard.logout();
    await expect(page).toHaveURL(/\/login/);

    // --- 6. Request magic link ---
    await loginPage.goto();
    await loginPage.requestMagicLink(email);
    await loginPage.waitForMagicLinkSuccess();

    // Extract magic link token from filesystem
    const magicEmailHtml = await waitForEmail(email);
    const magicUrl = extractTokenUrl(magicEmailHtml, '/magic-link');

    // Navigate to magic link URL — it auto-redirects to / after ~1200ms
    await page.goto(magicUrl);
    await page.waitForURL('/', { timeout: 10_000 });

    await expect(page.getByRole('heading', { level: 1 })).toContainText(name);
  });
});
