import { expect } from '@playwright/test';
import { test } from '../fixtures/auth.fixture.js';
import { SettingsApiKeysPage } from '../pages/settings-api-keys.page.js';

test.describe('Settings — API Keys', () => {
  test('can create an API key and reveals plain key', async ({
    authenticatedPage,
  }) => {
    const apiKeys = new SettingsApiKeysPage(authenticatedPage);
    await apiKeys.goto();

    const keyName = `TestKey-${Date.now()}`;
    const plainKey = await apiKeys.createKey(keyName, 'organization:read');

    // Plain key should be non-empty and have some minimum length
    expect(plainKey.length).toBeGreaterThan(20);

    // Close the reveal dialog
    await apiKeys.closeKeyDialog();

    // Key should appear in the active keys list
    await expect(apiKeys.keyItem(keyName)).toBeVisible();
  });

  test('can revoke an API key', async ({ authenticatedPage }) => {
    const apiKeys = new SettingsApiKeysPage(authenticatedPage);
    await apiKeys.goto();

    const keyName = `RevokeKey-${Date.now()}`;
    await apiKeys.createKey(keyName);
    await apiKeys.closeKeyDialog();

    // Verify it appears in the list
    await expect(apiKeys.keyItem(keyName)).toBeVisible();

    // Revoke it
    await apiKeys.revokeKey(keyName);

    // Should disappear from the list
    await expect(apiKeys.keyItem(keyName)).not.toBeVisible();
  });

  test('plain key has expected format', async ({ authenticatedPage }) => {
    const apiKeys = new SettingsApiKeysPage(authenticatedPage);
    await apiKeys.goto();

    const keyName = `FormatKey-${Date.now()}`;
    const plainKey = await apiKeys.createKey(keyName);

    // API key should start with a recognizable prefix or have length > 30
    expect(plainKey).toMatch(/^[a-zA-Z0-9_.-]{20,}$/);

    await apiKeys.closeKeyDialog();
  });
});
