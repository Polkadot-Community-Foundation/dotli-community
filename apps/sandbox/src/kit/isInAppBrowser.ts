// Copyright 2026 Parity Technologies (UK) Ltd.
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Whether the page runs inside another app on an iPhone or iPad. Every full browser there, and a private window of one,
 * names `Safari/` in its user agent, and an app's own web view leaves it out. An app that copies a full browser's user
 * agent reads as one, so a full browser is never taken for an in-app one.
 */
export function isInAppBrowser({
  userAgent,
  maxTouchPoints,
}: Pick<Navigator, 'userAgent' | 'maxTouchPoints'>): boolean {
  // An iPad reports a Mac's user agent, and no Mac has a touch screen.
  const appleMobile = /iPhone|iPad|iPod/.test(userAgent) || (userAgent.includes('Macintosh') && maxTouchPoints > 1);
  return appleMobile && userAgent.includes('AppleWebKit/') && !userAgent.includes('Safari/');
}
