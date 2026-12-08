// Copyright 2026 Parity Technologies (UK) Ltd.
// SPDX-License-Identifier: AGPL-3.0-only

import type { LoadedImage } from '../readChatImage.js';

// String.fromCharCode takes one argument per byte, so a fetched image is encoded in slices under the engines'
// argument limits.
const BASE64_SLICE_BYTES = 0x8000;

/**
 * The URL a product's image is drawn from. An SVG gets a `data:` URL, whose document has an opaque origin: an object
 * URL belongs to the host's origin, so an SVG opened from one on its own, as in a new tab, would run its script as the
 * host page. The other types carry no script and keep an object URL.
 */
export function createImageUrl(image: LoadedImage): string {
  if (image.type === 'image/svg+xml') {
    return `data:image/svg+xml;base64,${toBase64(image.bytes)}`;
  }
  return URL.createObjectURL(new Blob([image.bytes.slice()], { type: image.type }));
}

/** Releases what `createImageUrl` holds for `url`. */
export function revokeImageUrl(url: string): void {
  if (url.startsWith('blob:')) {
    URL.revokeObjectURL(url);
  }
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let start = 0; start < bytes.length; start += BASE64_SLICE_BYTES) {
    binary += String.fromCharCode(...bytes.subarray(start, start + BASE64_SLICE_BYTES));
  }
  return btoa(binary);
}
