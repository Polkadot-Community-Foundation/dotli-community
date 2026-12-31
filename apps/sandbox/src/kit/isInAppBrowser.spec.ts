// Copyright 2026 Parity Technologies (UK) Ltd.
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest';
import { isInAppBrowser } from './isInAppBrowser.js';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)';

describe('isInAppBrowser', () => {
  it.each([
    ["an app's web view on an iPhone", `${IPHONE} Mobile/15E148`, 5],
    ['a web view that adds the name of its app', `${IPHONE} Mobile/15E148 SomeApp/10.1`, 5],
    ["an app's web view on an iPad, which reports a Mac", MAC, 5],
  ])('As a visitor in %s, I am told apart as inside another app', (_label, userAgent, maxTouchPoints) => {
    // When
    const inApp = isInAppBrowser({ userAgent, maxTouchPoints });

    // Then
    expect(inApp).toBe(true);
  });

  it.each([
    ['Safari on an iPhone', `${IPHONE} Version/26.0 Mobile/15E148 Safari/604.1`, 5],
    ['Safari on an iPad', `${MAC} Version/26.0 Safari/605.1.15`, 5],
    ['Chrome on an iPhone', `${IPHONE} CriOS/143.0.0.0 Mobile/15E148 Safari/604.1`, 5],
    ['Firefox on an iPhone', `${IPHONE} FxiOS/145.0 Mobile/15E148 Safari/605.1.15`, 5],
    ['Edge on an iPhone', `${IPHONE} Version/18.0 EdgiOS/143.0.0.0 Mobile/15E148 Safari/604.1`, 5],
    ['Safari on a Mac', `${MAC} Version/26.0 Safari/605.1.15`, 0],
    ['Firefox on a Mac', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:145.0) Gecko/20100101 Firefox/145.0', 0],
    ['Firefox on Android', 'Mozilla/5.0 (Android 15; Mobile; rv:145.0) Gecko/145.0 Firefox/145.0', 5],
    ['a browser that sends no user agent', '', 5],
  ])('As a visitor in %s, I am never taken to be inside another app', (_label, userAgent, maxTouchPoints) => {
    // When
    const inApp = isInAppBrowser({ userAgent, maxTouchPoints });

    // Then
    expect(inApp).toBe(false);
  });
});
