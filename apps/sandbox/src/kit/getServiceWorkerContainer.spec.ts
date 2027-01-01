// Copyright 2026 Parity Technologies (UK) Ltd.
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest';
import { getServiceWorkerContainer } from './getServiceWorkerContainer.js';

class NativeContainer extends EventTarget {}
const ServiceWorkerContainer = NativeContainer as unknown as typeof globalThis.ServiceWorkerContainer;

describe('getServiceWorkerContainer', () => {
  it("As a visitor in a browser with service workers, I get the browser's container", () => {
    // Given
    const serviceWorker = new NativeContainer();

    // When
    const container = getServiceWorkerContainer({ navigator: { serviceWorker }, ServiceWorkerContainer });

    // Then
    expect(container).toBe(serviceWorker);
  });

  it.each([
    ['has no service workers', { navigator: {} }],
    ['has the interface and no container', { navigator: {}, ServiceWorkerContainer }],
    ['defines an empty container', { navigator: { serviceWorker: undefined } }],
    [
      'defines an empty container next to the interface',
      { navigator: { serviceWorker: null }, ServiceWorkerContainer },
    ],
    ['defines a container of its own', { navigator: { serviceWorker: { controller: null } } }],
    [
      'defines a container of its own next to the interface',
      { navigator: { serviceWorker: { controller: null } }, ServiceWorkerContainer },
    ],
  ])('As a visitor in a browser that %s, I get none', (_label, page) => {
    // When
    const container = getServiceWorkerContainer(page);

    // Then
    expect(container).toBeNull();
  });

  it('As a visitor in a browser whose container throws when read, I still get an answer', () => {
    // Given
    const navigator = {
      get serviceWorker(): never {
        throw new Error('blocked');
      },
    };

    // When
    const container = getServiceWorkerContainer({ navigator, ServiceWorkerContainer });

    // Then
    expect(container).toBeNull();
  });
});
