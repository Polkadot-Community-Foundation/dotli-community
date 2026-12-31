// Copyright 2026 Parity Technologies (UK) Ltd.
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest';
import { isInAppBrowser } from './isInAppBrowser.js';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const IPHONE_SAFARI = `${IPHONE} Version/27.2 Mobile/15E148 Safari/604.1`;
const IPAD_SAFARI = `${MAC} Version/27.2 Safari/605.1.15`;

/** What a page in an app's web view reports. */
const WEB_VIEW = {
  userAgent: `${IPHONE} Mobile/15E148`,
  maxTouchPoints: 5,
  secureContext: true,
  hasServiceWorkers: false,
  hasFileReader: true,
};

describe('isInAppBrowser', () => {
  it.each([
    ["an app's web view on an iPhone", {}],
    ["an iPhone app's web view that sends Safari's user agent", { userAgent: IPHONE_SAFARI }],
    ["an iPad app's web view that sends Safari's user agent", { userAgent: IPAD_SAFARI }],
  ])('As a visitor in %s, I am told apart as inside another app', (_label, page) => {
    // When
    const inApp = isInAppBrowser({ ...WEB_VIEW, ...page });

    // Then
    expect(inApp).toBe(true);
  });

  it.each([
    ['Safari on an iPhone', { userAgent: IPHONE_SAFARI, hasServiceWorkers: true }],
    ['Safari on an iPad', { userAgent: IPAD_SAFARI, hasServiceWorkers: true }],
    [
      'Chrome on an iPhone',
      { userAgent: `${IPHONE} CriOS/143.0.0.0 Mobile/15E148 Safari/604.1`, hasServiceWorkers: true },
    ],
    ['Safari in Lockdown Mode', { userAgent: IPHONE_SAFARI, hasFileReader: false }],
    ['Safari on a page served without https', { userAgent: IPHONE_SAFARI, secureContext: false }],
    ['Safari on a Mac', { userAgent: IPAD_SAFARI, maxTouchPoints: 0 }],
    ['Firefox on Android', { userAgent: 'Mozilla/5.0 (Android 15; Mobile; rv:145.0) Gecko/145.0 Firefox/145.0' }],
    ['a browser that sends no user agent', { userAgent: '' }],
  ])('As a visitor in %s, I am never taken to be inside another app', (_label, page) => {
    // When
    const inApp = isInAppBrowser({ ...WEB_VIEW, ...page });

    // Then
    expect(inApp).toBe(false);
  });
});
