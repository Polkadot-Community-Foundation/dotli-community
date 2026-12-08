// Copyright 2026 Parity Technologies (UK) Ltd.
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest';
import { createImageUrl, revokeImageUrl } from './imageUrl.js';

const PNG = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13);
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

function decodeDataUrl(url: string): Uint8Array {
  const [, payload = ''] = url.split(',');
  return Uint8Array.from(atob(payload), char => char.charCodeAt(0));
}

describe('createImageUrl', () => {
  it('As a user, I see a product SVG drawn from a data URL, so opening it alone gives it no host origin', () => {
    // When
    const url = createImageUrl({ bytes: SVG, type: 'image/svg+xml' });

    // Then
    expect(url.startsWith('data:image/svg+xml;base64,')).toBe(true);
    expect(decodeDataUrl(url)).toEqual(SVG);
  });

  it('As a user, I see a product SVG of a full Bulletin blob drawn byte for byte', () => {
    // Given an SVG at the fetched-image cap, past any one-call argument limit.
    const large = new Uint8Array(2 * 1024 * 1024).map((_, index) => index % 251);

    // When
    const url = createImageUrl({ bytes: large, type: 'image/svg+xml' });

    // Then
    expect(decodeDataUrl(url)).toEqual(large);
  });

  it('As a user, I see a raster image drawn from an object URL that is released after', async () => {
    // When
    const url = createImageUrl({ bytes: PNG, type: 'image/png' });

    // Then
    expect(url.startsWith('blob:')).toBe(true);
    revokeImageUrl(url);
    await expect(fetch(url)).rejects.toThrow();
  });
});
