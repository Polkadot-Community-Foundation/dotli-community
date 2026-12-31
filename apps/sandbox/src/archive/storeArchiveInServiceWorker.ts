// Copyright 2026 Parity Technologies (UK) Ltd.
// SPDX-License-Identifier: AGPL-3.0-only

import { packArchive, type ArchiveFiles } from '@dotli/content';

import { handOverArchive, type ArchiveWorker } from './handOverArchive.js';
import { InAppBrowserError, SANDBOX_ERRORS } from '../kit/errors.js';

type Params = {
  /**
   * The page's service worker container, `null` in a browser without service workers. Its controller takes the
   * handoff.
   */
  container: { controller: ArchiveWorker | null } | null;
  /** Whether the page runs inside another app, where the visitor still has a full browser to go to. */
  inAppBrowser: boolean;
  /** The archive's files, by path. */
  files: ArchiveFiles;
  /** The path the page is written at. */
  pagePath: string;
};

/**
 * Hands `files` to the worker that controls the page. Before document.write(), or sub-resource requests fall through
 * to nginx's HTML fallback. Rejects when no worker controls the page, since the page written without one cannot load its
 * files: with an `InAppBrowserError` in an in-app browser without service workers, and with `SW_NOT_CONTROLLING`
 * otherwise. Rejects with the handoff's own error when the worker refuses or never acknowledges the archive.
 */
export async function storeArchiveInServiceWorker({ container, inAppBrowser, files, pagePath }: Params): Promise<void> {
  const worker = container?.controller ?? null;
  if (!worker) {
    if (container === null && inAppBrowser) {
      throw new InAppBrowserError();
    }
    throw new Error(SANDBOX_ERRORS.SW_NOT_CONTROLLING);
  }

  await handOverArchive({ worker, archive: packArchive(files), pagePath });
}
