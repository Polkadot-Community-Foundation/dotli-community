// Copyright 2026 Parity Technologies (UK) Ltd.
// SPDX-License-Identifier: AGPL-3.0-only

import { defineCount } from '@dotli/metrics';

/**
 * A sandbox run that failed outside the load's own handling, or that the visitor or the browser cut short. Tagged
 * `outcome` and `reason` (`load_rejected`, `show_threw`, `action_threw`, `fallback_missing`, `top_level`,
 * `decrypt_cancelled`, `in_app_browser` or `copy_refused`). The last four are expected: a top-level load of the sandbox,
 * a visitor who cancelled the password prompt, an in-app browser without the service workers an archive needs, and a
 * browser that refused to copy the product's link.
 */
export const appRunMetric = defineCount<'error'>('app.run');
