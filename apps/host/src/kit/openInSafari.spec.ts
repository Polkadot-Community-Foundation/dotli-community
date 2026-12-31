// Copyright 2026 Parity Technologies (UK) Ltd.
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest';
import { openInSafari } from './openInSafari.js';

const HREF = 'https://myapp.dot.li/some/page?tab=1#part';

function open(userActivation: { isActive: boolean } | undefined): string[] {
  const opened: string[] = [];
  openInSafari({
    location: {
      href: HREF,
      assign: url => {
        opened.push(String(url));
      },
    },
    userActivation,
  });
  return opened;
}

describe('openInSafari', () => {
  it('As a visitor in an in-app browser, I tap to leave it and Safari is asked for the very page I was on', () => {
    // When
    const opened = open({ isActive: true });

    // Then
    expect(opened).toEqual([`x-safari-${HREF}`]);
  });

  it('As a visitor who tapped nothing, I stay where I am when a product asks for Safari', () => {
    // When
    const opened = open({ isActive: false });

    // Then
    expect(opened).toEqual([]);
  });

  it('As a visitor whose browser does not report taps, I stay where I am and nothing breaks', () => {
    // When
    const opened = open(undefined);

    // Then
    expect(opened).toEqual([]);
  });
});
