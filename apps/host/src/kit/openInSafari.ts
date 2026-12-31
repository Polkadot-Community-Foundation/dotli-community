// Copyright 2026 Parity Technologies (UK) Ltd.
// SPDX-License-Identifier: AGPL-3.0-only

type Params = {
  location: Pick<Location, 'href' | 'assign'>;
  /** `undefined` in a browser that does not report it. */
  userActivation: Pick<UserActivation, 'isActive'> | undefined;
};

/**
 * Asks iOS to open this page's own address in Safari, for a visitor in an in-app browser. That browser decides whether
 * to pass the address on, and the page cannot tell when it did not. Does nothing without a recent tap, so a product
 * cannot send the visitor away on its own.
 */
export function openInSafari({ location, userActivation }: Params): void {
  if (userActivation?.isActive !== true) {
    return;
  }
  // iOS opens `x-safari-https:` in Safari with the prefix dropped, and has no such scheme for `http:`.
  location.assign(`x-safari-${location.href}`);
}
