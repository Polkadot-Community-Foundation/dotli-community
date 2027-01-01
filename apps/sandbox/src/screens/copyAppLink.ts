// Copyright 2026 Parity Technologies (UK) Ltd.
// SPDX-License-Identifier: AGPL-3.0-only

// Copies the product's address, for a visitor whose browser cannot run it and who has to open it in another one.

import { createReporter } from '@dotli/metrics';
import { APP_LOG_TAG } from '../kit/appLogTag.js';
import { appRunMetric } from '../kit/appRunMetric.js';

const report = createReporter({ flow: 'content' });

type Params = {
  /** The product's address on the host, as the visitor opened it. */
  url: string;
  /** `undefined` in a browser, or on an origin, without clipboard access. */
  clipboard: Pick<Clipboard, 'writeText'> | undefined;
  /** Tells the visitor how the copy went. */
  notify: (notice: { label: string; text: string; dismissMs?: number }) => void;
};

/**
 * Copies `url` and says so. Never rejects: a browser that refuses is counted, and the visitor is shown the address to
 * copy by hand.
 */
export async function copyAppLink({ url, clipboard, notify }: Params): Promise<void> {
  try {
    if (clipboard === undefined) {
      throw new Error('No clipboard on this origin');
    }
    await clipboard.writeText(url);
  } catch (error) {
    report.expected(error, {
      step: 'failure_action',
      metric: appRunMetric,
      reason: 'copy_refused',
      message: `${APP_LOG_TAG} The browser refused to copy the app's link`,
    });
    // Kept until closed, since the visitor reads the address off it.
    notify({ label: "Couldn't copy the link", text: url, dismissMs: 0 });
    return;
  }
  notify({ label: 'Link copied', text: url });
}
