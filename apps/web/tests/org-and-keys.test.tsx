import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';

import { AppLayout } from '../src/routes/app-layout.js';
import { DashboardPage } from '../src/routes/dashboard-page.js';
import { SettingsOrganizationPage } from '../src/routes/settings-organization-page.js';
import { SettingsApiKeysPage } from '../src/routes/settings-api-keys-page.js';
import { createTestQueryClient } from '../src/test/test-query-client.js';
import { ApiError } from '../src/lib/api-error.js';
import * as authApi from '../src/features/auth/api.js';

const FAKE_ME: authApi.MeResponse = {
  user: {
    id: 'u1',
    email: 'owner@example.com',
    name: 'Owner',
    emailVerifiedAt: null,
  },
  currentOrganizationId: 'org1',
  memberships: [{ id: 'm1', organizationId: 'org1', role: 'owner' }],
  organizations: [{ id: 'org1', name: 'Test Org', slug: 'test-org', isPersonal: false }],
};

const FAKE_ORG_RESPONSE: authApi.OrganizationResponse = {
  organization: { id: 'org1', name: 'Test Org', slug: 'test-org', isPersonal: false },
  membership: {
    id: 'm1',
    userId: 'u1',
    email: 'owner@example.com',
    name: 'Owner',
    role: 'owner' as const,
    createdAt: '2026-04-01T00:00:00.000Z',
  },
};

const FAKE_MEMBERS: authApi.MembersResponse = {
  members: [
    {
      id: 'm1',
      userId: 'u1',
      email: 'owner@example.com',
      name: 'Owner',
      role: 'owner',
      createdAt: '2026-04-01T00:00:00.000Z',
    },
    {
      id: 'm2',
      userId: 'u2',
      email: 'bob@example.com',
      name: 'Bob',
      role: 'member',
      createdAt: '2026-04-02T00:00:00.000Z',
    },
  ],
};

const FAKE_INVITATIONS: authApi.PendingInvitationsResponse = {
  invitations: [
    {
      id: 'inv1',
      email: 'alice@invited.com',
      role: 'admin',
      inviterUserId: 'u1',
      expiresAt: new Date(Date.now() + 6 * 86_400_000).toISOString(),
      createdAt: new Date().toISOString(),
    },
    {
      id: 'inv2',
      email: 'bob@invited.com',
      role: 'member',
      inviterUserId: 'u1',
      expiresAt: new Date(Date.now() + 3 * 86_400_000).toISOString(),
      createdAt: new Date().toISOString(),
    },
  ],
};

const FAKE_API_KEYS: authApi.ApiKeysResponse = {
  apiKeys: [
    {
      id: 'k1',
      name: 'Producción',
      prefix: 'prod_abc',
      scopes: ['api_keys:read'],
      ipAllowlist: [],
      expiresAt: null,
      lastUsedAt: null,
      revokedAt: null,
      createdAt: '2026-04-01T00:00:00.000Z',
    },
    {
      id: 'k2',
      name: 'Revocada',
      prefix: 'rev_xyz',
      scopes: [],
      ipAllowlist: [],
      expiresAt: null,
      lastUsedAt: null,
      revokedAt: '2026-04-02T00:00:00.000Z',
      createdAt: '2026-04-01T00:00:00.000Z',
    },
  ],
};

function renderAt(path: string) {
  const client = createTestQueryClient();
  const router = createMemoryRouter(
    [
      {
        element: <AppLayout />,
        children: [
          { path: '/', element: <DashboardPage /> },
          { path: '/settings/organization', element: <SettingsOrganizationPage /> },
          { path: '/settings/api-keys', element: <SettingsApiKeysPage /> },
        ],
      },
      { path: '/login', element: <div>Login placeholder</div> },
    ],
    { initialEntries: [path] },
  );
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('SettingsOrganizationPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(authApi, 'fetchMe').mockResolvedValue(FAKE_ME);
    vi.spyOn(authApi, 'fetchOrganization').mockResolvedValue(FAKE_ORG_RESPONSE);
    vi.spyOn(authApi, 'listMembers').mockResolvedValue(FAKE_MEMBERS);
    vi.spyOn(authApi, 'listPendingInvitations').mockResolvedValue(FAKE_INVITATIONS);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('renders org name in editable form and current user role', async () => {
    renderAt('/settings/organization');
    // Owner + non-personal org: name appears in an input field
    await waitFor(() =>
      expect(screen.getByDisplayValue('Test Org')).toBeInTheDocument(),
    );
    // The membership.role is shown in the org info section
    expect(screen.getAllByText('owner').length).toBeGreaterThan(0);
  });

  it('lists 2 members with email and name', async () => {
    renderAt('/settings/organization');
    await waitFor(() =>
      expect(screen.getByText('owner@example.com')).toBeInTheDocument(),
    );
    expect(screen.getByText('bob@example.com')).toBeInTheDocument();
    expect(screen.getByText('Bob')).toBeInTheDocument();
  });

  it('invites a new member and calls inviteMember with email and role', async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, 'inviteMember').mockResolvedValue({ ok: true });

    renderAt('/settings/organization');
    await waitFor(() =>
      expect(screen.getByLabelText(/email/i)).toBeInTheDocument(),
    );

    await user.type(screen.getByLabelText(/email/i), 'new@example.com');
    await user.click(screen.getByRole('button', { name: /invitar/i }));

    await waitFor(() => {
      const calls = vi.mocked(authApi.inviteMember).mock.calls;
      expect(calls.length).toBeGreaterThan(0);
      expect(calls[0]![0]).toBe('org1');
      expect(calls[0]![1]).toMatchObject({ email: 'new@example.com', role: 'member' });
    });

    await waitFor(() =>
      expect(screen.getByText(/invitación enviada/i)).toBeInTheDocument(),
    );
  });

  it('owner renames org — calls updateOrganization and clears dirty state', async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, 'updateOrganization').mockResolvedValue({
      organization: { id: 'org1', name: 'New Name', slug: 'test-org', isPersonal: false },
    });

    renderAt('/settings/organization');
    const input = await screen.findByDisplayValue('Test Org');

    await user.clear(input);
    await user.type(input, 'New Name');
    await user.click(screen.getByRole('button', { name: /guardar/i }));

    await waitFor(() => {
      const calls = vi.mocked(authApi.updateOrganization).mock.calls;
      expect(calls.length).toBeGreaterThan(0);
      expect(calls[0]![0]).toBe('org1');
      expect(calls[0]![1]).toMatchObject({ name: 'New Name' });
    });

    await waitFor(() =>
      expect(screen.getByText(/organización actualizada/i)).toBeInTheDocument(),
    );
  });

  it('personal org renders read-only (no rename form)', async () => {
    const personalOrgResponse: authApi.OrganizationResponse = {
      ...FAKE_ORG_RESPONSE,
      organization: { ...FAKE_ORG_RESPONSE.organization, isPersonal: true },
    };
    vi.spyOn(authApi, 'fetchOrganization').mockResolvedValue(personalOrgResponse);

    renderAt('/settings/organization');
    await waitFor(() =>
      expect(screen.getByText('Test Org')).toBeInTheDocument(),
    );
    // Should not have an editable input for the org name
    expect(screen.queryByDisplayValue('Test Org')).not.toBeInTheDocument();
    // Should not have a save button
    expect(screen.queryByRole('button', { name: /guardar/i })).not.toBeInTheDocument();
  });

  it('admin role renders org card as read-only (no rename form)', async () => {
    const adminMe: authApi.MeResponse = {
      ...FAKE_ME,
      memberships: [{ id: 'm2', organizationId: 'org1', role: 'admin' }],
    };
    const adminOrgResponse: authApi.OrganizationResponse = {
      ...FAKE_ORG_RESPONSE,
      membership: { ...FAKE_ORG_RESPONSE.membership, id: 'm2', role: 'admin' },
    };
    vi.spyOn(authApi, 'fetchMe').mockResolvedValue(adminMe);
    vi.spyOn(authApi, 'fetchOrganization').mockResolvedValue(adminOrgResponse);

    renderAt('/settings/organization');
    await waitFor(() =>
      expect(screen.getByText('Test Org')).toBeInTheDocument(),
    );
    // Admin should see read-only, no input, no save button
    expect(screen.queryByDisplayValue('Test Org')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /guardar/i })).not.toBeInTheDocument();
  });

  it('renders pending invitations list with email and role', async () => {
    renderAt('/settings/organization');
    await waitFor(() =>
      expect(screen.getByText('alice@invited.com')).toBeInTheDocument(),
    );
    expect(screen.getByText('bob@invited.com')).toBeInTheDocument();
    // role labels
    expect(screen.getAllByText('admin').length).toBeGreaterThan(0);
    expect(screen.getAllByText('member').length).toBeGreaterThan(0);
  });

  it('shows empty state when no pending invitations', async () => {
    vi.spyOn(authApi, 'listPendingInvitations').mockResolvedValue({ invitations: [] });
    renderAt('/settings/organization');
    await waitFor(() =>
      expect(screen.getByText(/no hay invitaciones pendientes/i)).toBeInTheDocument(),
    );
  });

  it('revoking invitation opens ConfirmDialog, confirm calls revokeInvitation', async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, 'revokeInvitation').mockResolvedValue({ ok: true });

    renderAt('/settings/organization');
    await waitFor(() =>
      expect(screen.getByText('alice@invited.com')).toBeInTheDocument(),
    );

    // Click the first Revocar button (for alice)
    const revocarButtons = screen.getAllByRole('button', { name: /revocar/i });
    await user.click(revocarButtons[0]!);

    // Dialog should appear
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toBeInTheDocument();

    // Confirm
    const confirmBtn = dialog.querySelector('button[class*="danger"]') ??
      screen.getAllByRole('button', { name: /revocar/i }).find(
        (btn) => btn.closest('[role="alertdialog"]'),
      );
    if (!confirmBtn) throw new Error('confirm button not found in dialog');
    await user.click(confirmBtn);

    await waitFor(() => {
      const calls = vi.mocked(authApi.revokeInvitation).mock.calls;
      expect(calls.length).toBeGreaterThan(0);
      expect(calls[0]![0]).toBe('org1');
      expect(calls[0]![1]).toBe('inv1');
    });
  });

  it('inviteMember success invalidates INVITATIONS_QUERY_KEY (listPendingInvitations called again)', async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, 'inviteMember').mockResolvedValue({ ok: true });
    const listSpy = vi.spyOn(authApi, 'listPendingInvitations').mockResolvedValue(FAKE_INVITATIONS);

    renderAt('/settings/organization');
    await waitFor(() =>
      expect(screen.getByLabelText(/email/i)).toBeInTheDocument(),
    );

    const callsBefore = listSpy.mock.calls.length;

    await user.type(screen.getByLabelText(/email/i), 'new@example.com');
    await user.click(screen.getByRole('button', { name: /invitar/i }));

    await waitFor(() => {
      // After invite success, INVITATIONS_QUERY_KEY is invalidated → refetch
      expect(listSpy.mock.calls.length).toBeGreaterThan(callsBefore);
    });
  });

  it('transfer button appears next to non-owner members and calls transferOwnership on confirm', async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, 'transferOwnership').mockResolvedValue({ ok: true });
    const listMembersSpy = vi.spyOn(authApi, 'listMembers').mockResolvedValue(FAKE_MEMBERS);

    renderAt('/settings/organization');
    await waitFor(() =>
      expect(screen.getByText('bob@example.com')).toBeInTheDocument(),
    );

    // "Transferir" icon button should appear for Bob (non-owner, non-current-user)
    const transferBtn = screen.getByRole('button', { name: /transferir ownership a bob@example.com/i });
    expect(transferBtn).toBeInTheDocument();

    await user.click(transferBtn);

    // ConfirmDialog should appear
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toBeInTheDocument();

    // Click confirm (danger button inside dialog)
    const confirmBtn = dialog.querySelector('button[class*="danger"]');
    if (!confirmBtn) throw new Error('confirm button not found in dialog');
    await user.click(confirmBtn);

    await waitFor(() => {
      const calls = vi.mocked(authApi.transferOwnership).mock.calls;
      expect(calls.length).toBeGreaterThan(0);
      expect(calls[0]![0]).toBe('org1');
      expect(calls[0]![1]).toMatchObject({ membershipId: 'm2' });
    });

    // After success, members list should be refetched
    await waitFor(() => {
      expect(listMembersSpy.mock.calls.length).toBeGreaterThan(1);
    });
  });

  it('transfer button does NOT appear for owner members', async () => {
    renderAt('/settings/organization');
    await waitFor(() =>
      expect(screen.getByText('owner@example.com')).toBeInTheDocument(),
    );

    // "Transferir" should not appear next to the owner (themselves)
    expect(
      screen.queryByRole('button', { name: /transferir ownership a owner@example.com/i }),
    ).not.toBeInTheDocument();
  });

  it('shows error when removeMember fails with last_owner', async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, 'removeMember').mockRejectedValue(
      new ApiError(409, { error: 'cannot_remove_last_owner' }),
    );

    renderAt('/settings/organization');
    await waitFor(() =>
      expect(screen.getByText('bob@example.com')).toBeInTheDocument(),
    );

    // Click "Remover" button to open the ConfirmDialog
    const removerButtons = screen.getAllByRole('button', { name: /remover/i });
    await user.click(removerButtons[0]!);

    // Confirm inside the alertdialog
    const dialog = await screen.findByRole('alertdialog');
    const confirmBtn = dialog.querySelector('button[class*="danger"]') ??
      screen.getAllByRole('button', { name: /remover/i }).find(
        (btn) => btn.closest('[role="alertdialog"]'),
      );
    if (!confirmBtn) throw new Error('confirm button not found in dialog');
    await user.click(confirmBtn);

    await waitFor(() =>
      expect(
        screen.getByText(/no puedes quitar al último owner/i),
      ).toBeInTheDocument(),
    );
  });
});

describe('SettingsApiKeysPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(authApi, 'fetchMe').mockResolvedValue(FAKE_ME);
    vi.spyOn(authApi, 'listApiKeys').mockResolvedValue(FAKE_API_KEYS);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('lists active api keys and filters revoked ones', async () => {
    renderAt('/settings/api-keys');
    await waitFor(() =>
      expect(screen.getByText('Producción')).toBeInTheDocument(),
    );
    expect(screen.queryByText('Revocada')).not.toBeInTheDocument();
  });

  it('creates a key and shows the plain key modal', async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, 'createApiKey').mockResolvedValue({
      apiKey: {
        id: 'k3',
        name: 'Nueva',
        prefix: 'new_abc',
        scopes: [],
        ipAllowlist: [],
        expiresAt: null,
        createdAt: '2026-04-08T00:00:00.000Z',
      },
      plainKey: 'secret-plain-key-value',
    });

    renderAt('/settings/api-keys');
    await waitFor(() =>
      expect(screen.getByLabelText(/nombre/i)).toBeInTheDocument(),
    );

    await user.type(screen.getByLabelText(/nombre/i), 'Nueva');
    await user.click(screen.getByRole('button', { name: /crear api key/i }));

    // Dialog should show the plain key in a readonly input
    await waitFor(() =>
      expect(screen.getByRole('dialog')).toBeInTheDocument(),
    );
    expect(screen.getByDisplayValue('secret-plain-key-value')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /entendido/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /entendido/i }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
  });

  it('revokes a key and calls revokeApiKey with orgId and keyId', async () => {
    const user = userEvent.setup();
    vi.spyOn(authApi, 'revokeApiKey').mockResolvedValue({ ok: true });

    renderAt('/settings/api-keys');
    await waitFor(() =>
      expect(screen.getByText('Producción')).toBeInTheDocument(),
    );

    // Click the "Revocar" button next to the key to open the ConfirmDialog
    await user.click(screen.getByRole('button', { name: /revocar/i }));

    // Confirm inside the alertdialog — find the "Revocar" button within the dialog
    const dialog = await screen.findByRole('alertdialog');
    const confirmBtn = Array.from(dialog.querySelectorAll('button')).find(
      (btn) => /revocar/i.test(btn.textContent ?? ''),
    );
    if (!confirmBtn) throw new Error('confirm button not found in dialog');
    await user.click(confirmBtn);

    await waitFor(() => {
      const calls = vi.mocked(authApi.revokeApiKey).mock.calls;
      expect(calls.length).toBeGreaterThan(0);
      expect(calls[0]![0]).toBe('org1');
      expect(calls[0]![1]).toBe('k1');
    });
  });
});
