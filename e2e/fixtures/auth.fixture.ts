import { test as base, type Page } from '@playwright/test';
import { ApiHelper } from '../helpers/api-helper.js';
import { waitForEmail, extractTokenUrl } from '../helpers/email-reader.js';
import { LoginPage } from '../pages/login.page.js';

export interface TestUser {
  email: string;
  password: string;
  name: string;
}

interface AuthFixtures {
  testUser: TestUser;
  authenticatedPage: Page;
}

export const test = base.extend<AuthFixtures>({
  testUser: async ({}, use) => {
    const suffix = Date.now();
    await use({
      email: `user-${suffix}@test.com`,
      password: 'Test1234!@',
      name: 'Test User',
    });
  },

  authenticatedPage: async ({ page, testUser }, use) => {
    const api = new ApiHelper();

    // Register via API (faster than UI)
    await api.registerUser(testUser);

    // Wait for verify-email file and navigate to the verification URL
    const emailHtml = await waitForEmail(testUser.email);
    const verifyUrl = extractTokenUrl(emailHtml, '/verify-email');
    await page.goto(verifyUrl);

    // Verify-email page redirects to /login after 1500ms success
    await page.waitForURL('**/login', { timeout: 10_000 });

    // Login via UI
    const loginPage = new LoginPage(page);
    await loginPage.loginAs(testUser.email, testUser.password);

    await use(page);
  },
});

export { expect } from '@playwright/test';
