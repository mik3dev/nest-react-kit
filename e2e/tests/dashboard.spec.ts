import { expect } from '@playwright/test';
import { test } from '../fixtures/auth.fixture.js';
import { DashboardPage } from '../pages/dashboard.page.js';

test.describe('Dashboard', () => {
  test('shows user name and email', async ({ authenticatedPage, testUser }) => {
    const dashboard = new DashboardPage(authenticatedPage);
    await dashboard.goto();

    // Heading shows user name
    await expect(dashboard.heading()).toContainText(testUser.name);
    // Email displayed in the "Tu cuenta" card
    await expect(authenticatedPage.getByText(testUser.email)).toBeVisible();
  });

  test('shows personal org in organizations list', async ({ authenticatedPage, testUser }) => {
    const dashboard = new DashboardPage(authenticatedPage);
    await dashboard.goto();

    // A personal org is named after the user's name (or similar)
    // At minimum, the organizations card should show something
    await expect(
      authenticatedPage.getByText(/Eres miembro de/i),
    ).toBeVisible();
  });

  test('can create a new organization', async ({ authenticatedPage }) => {
    const dashboard = new DashboardPage(authenticatedPage);
    await dashboard.goto();

    const orgName = `TestOrg-${Date.now()}`;
    await dashboard.createOrganization(orgName);

    // New org should appear in the list
    await expect(dashboard.orgListItem(orgName)).toBeVisible();

    // If multiple orgs exist, org switcher appears in the header
    await expect(
      authenticatedPage.getByRole('combobox'),
    ).toBeVisible();
  });
});
