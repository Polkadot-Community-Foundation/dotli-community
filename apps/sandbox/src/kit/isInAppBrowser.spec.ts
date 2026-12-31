// Copyright 2026 Parity Technologies (UK) Ltd.
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest';
import { isInAppBrowser } from './isInAppBrowser.js';

/** What a page in an app's web view reports. */
const WEB_VIEW = {
  vendor: 'Apple Computer, Inc.',
  maxTouchPoints: 5,
  secureContext: true,
  hasServiceWorkers: false,
  hasFileReader: true,
};

describe('isInAppBrowser', () => {
  it("As a visitor in an app's web view on an iPhone or iPad, I am told apart as inside another app", () => {
    // When
    const inApp = isInAppBrowser(WEB_VIEW);

    // Then
    expect(inApp).toBe(true);
  });

  it.each([
    ['a full browser on an iPhone or iPad', { hasServiceWorkers: true }],
    ['Safari in Lockdown Mode', { hasFileReader: false }],
    ['Safari on a page served without https', { secureContext: false }],
    ['Safari on a Mac', { maxTouchPoints: 0 }],
    ['Firefox on Android', { vendor: '' }],
    ['Chrome on Android', { vendor: 'Google Inc.' }],
  ])('As a visitor in %s, I am never taken to be inside another app', (_label, page) => {
    // When
    const inApp = isInAppBrowser({ ...WEB_VIEW, ...page });

    // Then
    expect(inApp).toBe(false);
  });
});
