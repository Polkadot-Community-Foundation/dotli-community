// Copyright 2026 Parity Technologies (UK) Ltd.
// SPDX-License-Identifier: AGPL-3.0-only

// The invitation in a build that starts visitors on trusted providers. Its own file, since the flag is read once, as
// the config loads.

import { flush } from 'solid-js';
import { render } from '@solidjs/web';
import { expect, it, onTestFinished, vi } from 'vitest';
import { resetAllStoresForTests } from '@dotli/shared/testing';
import { pageSettingsActions, settingsState } from '../../../settings/index.js';
import { LandingInviteIsland } from '../../LandingInviteIsland.js';

vi.hoisted(() => vi.stubEnv('VITE_RPC_BY_DEFAULT', 'true'));

it('As a visitor starting on trusted providers, I press the invitation and switch to the light client', () => {
  // Given
  const switchBackend = vi.spyOn(pageSettingsActions, 'switchBackend').mockResolvedValue();
  const page = document.createElement('div');
  document.body.append(page);
  const unmount = render(() => <LandingInviteIsland />, page);
  onTestFinished(() => {
    unmount();
    page.remove();
    switchBackend.mockRestore();
    resetAllStoresForTests();
  });
  settingsState.init();
  flush();

  // When
  page.querySelector<HTMLButtonElement>('[data-testid="light-client-invite"] button')?.click();

  // Then
  expect(switchBackend).toHaveBeenCalledExactlyOnceWith('smoldot-direct');
});
