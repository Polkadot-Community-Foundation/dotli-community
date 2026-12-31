// Copyright 2026 Parity Technologies (UK) Ltd.
// SPDX-License-Identifier: AGPL-3.0-only

type Params = Pick<Navigator, 'vendor' | 'maxTouchPoints'> & {
  /** Whether the page is a secure context. No browser has service workers outside one. */
  secureContext: boolean;
  /** Whether the browser has service workers of its own. */
  hasServiceWorkers: boolean;
  /** Whether the page has `FileReader`. */
  hasFileReader: boolean;
};

/**
 * Whether the page runs in another app's browser on an iPhone or iPad. WebKit gives every full browser there service
 * workers and leaves them out of an app's own web view. The user agent is not read, since an app can send any. Lockdown
 * Mode takes service workers from full browsers too, and `FileReader` with them, so a page without either is not taken
 * for an in-app one.
 */
export function isInAppBrowser({
  vendor,
  maxTouchPoints,
  secureContext,
  hasServiceWorkers,
  hasFileReader,
}: Params): boolean {
  // WebKit names Apple on a Mac too, and no Mac has a touch screen.
  const appleMobile = vendor.startsWith('Apple') && maxTouchPoints > 1;
  return appleMobile && secureContext && !hasServiceWorkers && hasFileReader;
}
