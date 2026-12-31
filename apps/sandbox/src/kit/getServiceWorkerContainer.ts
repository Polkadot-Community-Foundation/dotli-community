// Copyright 2026 Parity Technologies (UK) Ltd.
// SPDX-License-Identifier: AGPL-3.0-only

type Page = {
  navigator: object;
  /** The browser's own interface, absent in a browser without service workers. */
  ServiceWorkerContainer?: typeof ServiceWorkerContainer;
};

/**
 * The page's service worker container, or `null` in a browser without service workers. The presence of
 * `navigator.serviceWorker` proves nothing, since an app can define one in the pages its web view shows. Only a
 * container of the browser's own interface can register a worker.
 */
export function getServiceWorkerContainer({
  navigator,
  ServiceWorkerContainer: NativeContainer,
}: Page): ServiceWorkerContainer | null {
  if (NativeContainer === undefined || !('serviceWorker' in navigator)) {
    return null;
  }
  return navigator.serviceWorker instanceof NativeContainer ? navigator.serviceWorker : null;
}
