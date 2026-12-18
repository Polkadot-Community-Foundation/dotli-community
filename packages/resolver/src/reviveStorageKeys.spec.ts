// Copyright 2026 Parity Technologies (UK) Ltd.
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest';
import { getAccountInfoKeys } from './reviveStorageKeys.js';

const ACCOUNT_INFO_OF_PREFIX = '0x735f040a5d490f1107ad9c56f5ca00d2ae37ff0591fdbbcd9c2406df7147a9dc';

describe('getAccountInfoKeys', () => {
  it('As the resolver, I get the keys live Asset Hubs hold dotNS content resolvers under, hashed first', () => {
    // Given two resolvers, one a Blake2_128Concat runtime holds (Polkadot) and one an Identity runtime holds (PCF devnet)
    const polkadotResolver = '0xF460c6406217E62A0d2717cD45D6385fe5832001';
    const devnetResolver = '0x7e75491ecfb04900EB05ee63CABA2B33900aABB5';

    // When
    const [polkadotHashedKey] = getAccountInfoKeys(polkadotResolver);
    const [, devnetIdentityKey] = getAccountInfoKeys(devnetResolver);

    // Then
    expect(polkadotHashedKey).toBe(
      `${ACCOUNT_INFO_OF_PREFIX}a62364f8c12f3a381a65be328077abf7f460c6406217e62a0d2717cd45d6385fe5832001`,
    );
    expect(devnetIdentityKey).toBe(`${ACCOUNT_INFO_OF_PREFIX}7e75491ecfb04900eb05ee63caba2b33900aabb5`);
  });
});
