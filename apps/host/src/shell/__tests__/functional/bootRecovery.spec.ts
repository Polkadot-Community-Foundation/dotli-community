// Copyright 2026 Parity Technologies (UK) Ltd.
// SPDX-License-Identifier: AGPL-3.0-only

// A page whose own scripts are missing, as while a release goes live and a server does not hold them yet.

import { expect, type Page } from '@playwright/test';
import { PORT } from '../../../../tests/env.js';
import { test } from '../../../../tests/functional/helpers/sharedModeReset.js';

const PRODUCT_URL = `http://host-playground.localhost:${PORT}/`;
/** The page's entry, which starts the shell. */
const ENTRY = /<script type="module" src="([^"]+)"/;
const LOADING_SCREEN = /component-url="([^"]+LoadingScreenIsland[^"]+)"/;

/**
 * Answers 404 for the script `pattern` finds in the page's HTML, as many times as `misses`. Returns how often it was
 * asked for.
 */
async function loseScript(page: Page, pattern: RegExp, misses: number): Promise<() => number> {
  // 127.0.0.1 because Node on Linux does not resolve *.localhost.
  const response = await page.request.get(`http://127.0.0.1:${PORT}/`, {
    headers: { host: new URL(PRODUCT_URL).host },
  });
  const script = pattern.exec(await response.text())?.[1];
  if (script === undefined) {
    throw new Error(`The page names no script for ${String(pattern)}`);
  }
  let asked = 0;
  // With any query, since Astro asks for a missing island again under one.
  await page.route(`**${script}*`, async route => {
    asked += 1;
    await (asked <= misses ? route.fulfill({ status: 404 }) : route.continue());
  });
  return () => asked;
}

test.describe('Boot recovery', () => {
  for (const { part, pattern } of [
    { part: 'the shell', pattern: ENTRY },
    { part: 'the loading screen', pattern: LOADING_SCREEN },
  ]) {
    test(`As a visitor during a release, I open an app while a script of ${part} is missing and the page starts by itself`, async ({
      page,
    }) => {
      // Given
      const getAsked = await loseScript(page, pattern, 2);

      // When
      await page.goto(PRODUCT_URL);

      // Then
      await expect.poll(getAsked, { timeout: 30_000 }).toBeGreaterThan(2);
      await page.waitForFunction(
        () =>
          performance.getEntriesByName('dotli:main:start').length > 0 &&
          document.querySelector('astro-island[component-export="LoadingScreenIsland"][ssr]') === null,
      );
    });

    test(`As a visitor whose page never gets a script of ${part}, I am told to reload instead of waiting at 0%`, async ({
      page,
    }) => {
      // Given
      await loseScript(page, pattern, Infinity);

      // When
      await page.goto(PRODUCT_URL);

      // Then
      await expect(page.getByText("This page couldn't load.")).toBeVisible({ timeout: 60_000 });
    });
  }
});
