// Copyright 2026 Parity Technologies (UK) Ltd.
// SPDX-License-Identifier: AGPL-3.0-only

// A build that starts visitors on trusted providers. Its own file, since the flag is read once, as the config loads.

import { describe, expect, it, vi } from 'vitest';
import { createMemoryStorage } from '@dotli/shared/testing';
import { BACKEND_KEY } from './backend.js';
import { resolveSettings } from './resolveSettings.js';
import { getSettings } from './settings.js';
import { writeSettingsToSearch } from './urlSettings.js';

vi.hoisted(() => vi.stubEnv('VITE_RPC_BY_DEFAULT', 'true'));

describe('a build with VITE_RPC_BY_DEFAULT', () => {
  it.each(['smoldot-direct', 'smoldot-shared-worker'])(
    'As a returning visitor whose earlier visit stored %s, I start on trusted providers',
    stored => {
      // Given
      const local = createMemoryStorage({ entries: { 'dotli:chain-backend': stored } });

      // When
      const { settings } = resolveSettings({ local, shared: null, sharedWorkerAvailable: true });

      // Then
      expect(settings.backend).toBe('rpc-gateway');
    },
  );

  it('As a visitor who chose the light client on this build, I keep it', () => {
    // Given
    const local = createMemoryStorage({ entries: { [BACKEND_KEY]: 'smoldot-direct' } });

    // When
    const { settings } = resolveSettings({ local, shared: null, sharedWorkerAvailable: true });

    // Then
    expect(settings.backend).toBe('smoldot-direct');
  });

  it('As a visitor sharing a link, I carry the light client in it and leave the default out', () => {
    // Given
    const search = new URLSearchParams('chainBackend=rpc-gateway');
    const settings = getSettings();

    // When
    writeSettingsToSearch(settings, search);
    const onDefault = search.toString();
    writeSettingsToSearch({ ...settings, backend: 'smoldot-direct' }, search);

    // Then
    expect([onDefault, search.toString()]).toEqual(['', 'chainBackend=smoldot-direct']);
  });
});
