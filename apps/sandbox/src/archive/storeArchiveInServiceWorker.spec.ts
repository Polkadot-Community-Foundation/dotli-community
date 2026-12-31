// Copyright 2026 Parity Technologies (UK) Ltd.
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest';

import { SANDBOX_ERRORS, InAppBrowserError } from '../kit/errors.js';
import { storeArchiveInServiceWorker } from './storeArchiveInServiceWorker.js';

describe('storeArchiveInServiceWorker', () => {
  it('As a visitor whose service worker could not start, I open the product and the load fails instead of writing a page with no files', async () => {
    // Given a page no service worker controls
    const container = { controller: null };
    const files = { 'index.html': new Uint8Array([60]), 'app.js': new Uint8Array([59]) };

    // When
    const stored = storeArchiveInServiceWorker({ container, inAppBrowser: true, files, pagePath: '/' });

    // Then
    await expect(stored).rejects.toThrow(SANDBOX_ERRORS.SW_NOT_CONTROLLING);
  });

  it('As a visitor in an in-app browser without service workers, I open a multi-file product and the load says it needs a full browser', async () => {
    // Given
    const files = { 'index.html': new Uint8Array([60]), 'app.js': new Uint8Array([59]) };

    // When
    const stored = storeArchiveInServiceWorker({ container: null, inAppBrowser: true, files, pagePath: '/' });

    // Then
    await expect(stored).rejects.toBeInstanceOf(InAppBrowserError);
  });

  it('As a visitor whose full browser hides service workers, I open a multi-file product and am not told to go to another browser', async () => {
    // Given
    const files = { 'index.html': new Uint8Array([60]), 'app.js': new Uint8Array([59]) };

    // When
    const stored = storeArchiveInServiceWorker({ container: null, inAppBrowser: false, files, pagePath: '/' });

    // Then
    await expect(stored).rejects.toThrow(SANDBOX_ERRORS.SW_NOT_CONTROLLING);
  });
});
