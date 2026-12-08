// Copyright 2026 Parity Technologies (UK) Ltd.
// SPDX-License-Identifier: AGPL-3.0-only

// The signature is checked where the copy is made (`trinity-stack add|update`) and by the core at boot; this checks
// that the table the host resolves names with says what the signed descriptor says.

import { describe, expect, it } from 'vitest';
import { loadStack } from './loadStack.js';
import { NETWORK_NAMES, type Network } from './networkNames.js';
import { BUILTIN_NETWORK_SERVICES } from './networkServices.js';

type StackPayload = {
  tld: string;
  chains: { role: string; genesisHash: string; rpc: string[] }[];
  dotns?: Record<string, string>;
};

const ROLE_BY_STACK_ROLE: Readonly<Record<string, string>> = {
  Relay: 'relay',
  AssetHub: 'assethub',
  People: 'people',
  Bulletin: 'bulletin',
};

// The networks whose stacks PCF signs list the same endpoints in the table as in the stack. Upstream's networks keep
// endpoint lists of their own.
const ENDPOINTS_FROM_STACK: ReadonlySet<Network> = new Set<Network>(['pcf-devnet', 'polkadot']);

function readPayload(descriptor: Uint8Array): StackPayload {
  const { payload } = JSON.parse(new TextDecoder().decode(descriptor)) as { payload: string };
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(payload), c => c.charCodeAt(0)))) as StackPayload;
}

describe('network stacks', () => {
  it.each(NETWORK_NAMES)(
    'As a user on %s, the host resolves names against the chains, TLD and dotNS contracts the core boots from',
    async network => {
      // Given the network's table entry and its bundled stack
      const services = BUILTIN_NETWORK_SERVICES[network];
      const stack = readPayload((await loadStack(network)).descriptor);

      // When the stack's chains are read by role
      const byRole = stack.chains.flatMap(chain => {
        const role = ROLE_BY_STACK_ROLE[chain.role];
        return role === undefined ? [] : [{ role, chain }];
      });
      const genesisByRole = Object.fromEntries(byRole.map(({ role, chain }) => [role, chain.genesisHash]));
      const rpcsByRole = Object.fromEntries(byRole.map(({ role, chain }) => [role, chain.rpc]));

      // Then the table names the same chains, TLD and dotNS contracts as the stack, and PCF's the same endpoints
      expect(genesisByRole).toEqual({
        relay: services.relay.genesis,
        assethub: services.assethub.genesis,
        people: services.people.genesis,
        bulletin: services.bulletin.genesis,
      });
      if (ENDPOINTS_FROM_STACK.has(network)) {
        expect(rpcsByRole).toEqual({
          relay: services.relay.rpcs,
          assethub: services.assethub.rpcs,
          people: services.people.rpcs,
          bulletin: services.bulletin.rpcs,
        });
      }
      expect(stack.tld).toBe(services.dotns.TLD);
      expect(
        [stack.dotns?.['registry'], stack.dotns?.['contentResolver'], stack.dotns?.['storeFactory']].map(address =>
          address?.toLowerCase(),
        ),
      ).toEqual(
        [services.dotns.DOTNS_REGISTRY, services.dotns.DOTNS_CONTENT_RESOLVER, services.dotns.STORE_FACTORY].map(
          address => address.toLowerCase(),
        ),
      );
    },
  );
});
