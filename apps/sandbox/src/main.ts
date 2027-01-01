// Copyright 2026 Parity Technologies (UK) Ltd.
// SPDX-License-Identifier: AGPL-3.0-only

// The sandbox's entry. It loads the content for the CID the host passes over the authenticated contract handshake and
// wires each step to the page's real browser APIs. No name resolution happens here.

// Must stay the first import: it starts Sentry before any other module evaluates.
import './boot/boot.js';
import '@dotli/ui/styles.css';
import { BASE_DOMAIN, getActiveServicesConfig, hasLightClient, setActiveNetwork } from '@dotli/config';
import { decryptContent, isEncrypted, parseIpfsResponse, readArchive } from '@dotli/content';
import { m, setResolutionId } from '@dotli/metrics';
import { getEndpointHost } from '@dotli/shared';

import { createDecryptIfNeeded } from './archive/createDecryptIfNeeded.js';
import { getServiceWorkerContainer } from './kit/getServiceWorkerContainer.js';
import { isInAppBrowser } from './kit/isInAppBrowser.js';
import { SANDBOX_TIMEOUTS } from './kit/timeouts.js';
import { createReloadOffer, listenForChunkFailures, showNotification, toasts } from '@dotli/ui';
import { loadPageUi, loadSandboxChecker } from './boot/lazy.js';
import { copyAppLink } from './screens/copyAppLink.js';
import { createFallbackScreen } from './screens/createFallbackScreen.js';
import { createSandboxUi } from './screens/createSandboxUi.js';
import { showPasswordPrompt } from './screens/showPasswordPrompt.js';
import { createHostMessages } from './hostLink/createHostMessages.js';
import { getHostUrls } from './hostLink/getHostUrls.js';
import { createBitswapBridge, createHostOriginRule, type BitswapBridge } from './hostLink/createBitswapBridge.js';
import { loadProduct, type SandboxParams } from './boot/loadProduct.js';
import { purgeSandboxOriginState } from './boot/purgeSandboxOriginState.js';
import { runSandbox } from './boot/runSandbox.js';
import { waitForContract } from './hostLink/waitForContract.js';
import { listenForArchiveFailures } from './archive/listenForArchiveFailures.js';
import { offerReloadNotice } from './screens/offerReloadNotice.js';
import { registerAppServiceWorker, type AppServiceWorker } from './archive/registerAppServiceWorker.js';
import { storeArchiveInServiceWorker } from './archive/storeArchiveInServiceWorker.js';

listenForChunkFailures({
  target: window,
  offerReload: createReloadOffer({ notify: showNotification, reload: reloadPage }),
});

const hostMessages = createHostMessages({ parent: window.parent });

const isHostOrigin = createHostOriginRule(BASE_DOMAIN);

const fallbackScreen = createFallbackScreen({ page: document, reload: reloadPage });

const ui = createSandboxUi({
  load: loadPageUi,
  toasts: toasts.store,
  fallback: fallbackScreen,
});

const STARTED_AT = performance.now();

const appWorker: AppServiceWorker = {
  container: getServiceWorkerContainer(window),
  version: import.meta.env.VITE_COMMIT_SHA,
  offerReload: offerReloadNotice,
};

const decryptIfNeeded = createDecryptIfNeeded({
  prompt: async options => showPasswordPrompt((await ui.loadUi()).createPasswordPromptView(options)),
  dismissHostLoading: hostMessages.dismissLoading,
  isEncrypted,
  decryptContent,
  parseIpfsResponse,
});

function reloadPage(): void {
  window.location.reload();
}

function measureSinceStart(): number {
  return Math.round(performance.now() - STARTED_AT);
}

/** Replaces this document with the product's page. */
function writeProductPage(html: string): void {
  ui.dispose();
  document.open();
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- intentional: document.write replaces the page with dApp content to eliminate triple iframe nesting
  document.write(html);
  document.close();
}

/** Inline, since document.write() replaces the page. */
async function injectCheckerIfEnabled(html: string): Promise<string> {
  if (import.meta.env.VITE_SANDBOX_CHECKER !== 'true') {
    return html;
  }
  const { injectSandboxChecker } = await loadSandboxChecker();
  return injectSandboxChecker(html);
}

// One bridge for the document, so every retry reuses its listeners. Built in `configure`, once the backend is known.
let blockSource: BitswapBridge['requestBlock'] | null = null;

const hostUrls = getHostUrls(window.location, { baseDomain: BASE_DOMAIN });

// The host's own address once its contract is read, since a subname's sandbox origin holds only a hash of the name.
let appLink = hostUrls.app;

function configure(params: SandboxParams): void {
  // Said at once, since the sandbox must not stay silent, and the purge before the next progress can take seconds.
  hostMessages.showStatus('Starting the app');
  // Before the first load, so a failure in it is still attributed to its page load.
  if (params.resolutionId !== null) {
    setResolutionId(params.resolutionId);
  }
  setActiveNetwork(params.network);
  appLink = params.pageUrl ?? hostUrls.app;
  m.setDefaults({ chain_backend: params.backend, network: params.network });
  // The listener lives as long as the sandbox page, so its stop goes unused.
  listenForArchiveFailures(appWorker.container);
  if (hasLightClient(params.backend)) {
    // The bridge lives as long as the sandbox page, so nothing disposes it.
    blockSource = createBitswapBridge({
      window,
      parent: window.parent,
      isHostOrigin,
    }).requestBlock;
  }
}

runSandbox(
  { href: window.location.href, framed: window.self !== window.top },
  {
    configure,
    load: input =>
      loadProduct(input, {
        hostMessages,
        purge: () =>
          purgeSandboxOriginState({
            indexedDB: typeof indexedDB === 'undefined' ? null : indexedDB,
            caches: typeof caches === 'undefined' ? null : caches,
            serviceWorker: appWorker.container,
            getLocalStorage: () => localStorage,
            getSessionStorage: () => sessionStorage,
            document,
            pathname: window.location.pathname,
          }),
        registerWorker: async options => {
          await registerAppServiceWorker(appWorker, options);
          return (appWorker.container?.controller ?? null) !== null;
        },
        readArchive,
        blockSource,
        decrypt: decryptIfNeeded,
        storeArchive: files =>
          storeArchiveInServiceWorker({
            container: appWorker.container,
            inAppBrowser: isInAppBrowser({
              vendor: navigator.vendor,
              maxTouchPoints: navigator.maxTouchPoints,
              secureContext: window.isSecureContext,
              hasServiceWorkers: appWorker.container !== null,
              hasFileReader: 'FileReader' in window,
            }),
            files,
            pagePath: window.location.pathname,
          }),
        prepareHtml: injectCheckerIfEnabled,
        write: writeProductPage,
        measureSinceStart,
      }),
    hostMessages,
    tab: {
      openApp: () => {
        window.location.assign(hostUrls.app);
      },
      openLanding: () => {
        // A page off its app origin was framed by an unknown embedder, so it opens dot.li apart.
        window.open(hostUrls.landing, '_blank', 'noopener');
      },
    },
    copyLink: () => {
      void copyAppLink({
        url: appLink,
        clipboard: 'clipboard' in navigator ? navigator.clipboard : undefined,
        notify: showNotification,
      });
    },
    ui,
    requestContract: () =>
      waitForContract({
        window,
        parent: window.parent,
        isHostOrigin,
        ms: SANDBOX_TIMEOUTS.CONTRACT,
        intervalMs: SANDBOX_TIMEOUTS.CONTRACT_RETRY_INTERVAL,
      }),
    getGatewayHost: () => getEndpointHost(getActiveServicesConfig().bulletin.ipfsGateways.at(0)),
    baseDomain: BASE_DOMAIN,
  },
);
