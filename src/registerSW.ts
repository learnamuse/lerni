// Service worker registration + user-controlled update flow.
//
// - Only registers in production builds (dev uses Vite's server; a SW there just serves stale code).
// - sw.js is resolved relative to the deploy base, and fetched with updateViaCache: 'none' so the
//   browser HTTP cache (GitHub Pages: max-age=600) never delays detecting a new version.
// - A new worker waits in the background until the user chooses to update (via applySwUpdate()),
//   so we never unexpectedly reload while someone is editing or running a timer.
// - After the new worker takes control, reload exactly once (guarded against loops).

const UPDATE_INTERVAL_MS = 60 * 60 * 1000;
export const SW_UPDATE_EVENT = 'lerni:sw-update-available';

export interface SwUpdateState {
  updateAvailable: boolean;
  isChecking: boolean;
  isApplying: boolean;
}

export type SwCheckResult =
  | 'update-available'
  | 'up-to-date'
  | 'offline'
  | 'dev'
  | 'unsupported'
  | 'error';

type Listener = (state: SwUpdateState) => void;

const listeners = new Set<Listener>();
let state: SwUpdateState = {
  updateAvailable: false,
  isChecking: false,
  isApplying: false,
};
let waitingWorker: ServiceWorker | null = null;
let activeRegistration: ServiceWorkerRegistration | null = null;
let initialized = false;

const emit = () => {
  const snapshot: SwUpdateState = { ...state };
  listeners.forEach((listener) => listener(snapshot));
};

const setState = (patch: Partial<SwUpdateState>) => {
  state = { ...state, ...patch };
  emit();
};

export function getSwUpdateState(): SwUpdateState {
  return { ...state };
}

export function subscribeSwUpdate(listener: Listener): () => void {
  listeners.add(listener);
  listener(getSwUpdateState());
  return () => {
    listeners.delete(listener);
  };
}

export function applySwUpdate(): void {
  if (state.isApplying) return;
  const worker = waitingWorker || activeRegistration?.waiting || null;
  if (worker) {
    setState({ isApplying: true });
    worker.postMessage({ type: 'SKIP_WAITING' });
    return;
  }
  if (state.updateAvailable && typeof window !== 'undefined') {
    setState({ isApplying: true });
    window.location.reload();
  }
}

const waitForInstallingWorker = (worker: ServiceWorker): Promise<void> =>
  new Promise((resolve) => {
    if (worker.state === 'installed' || worker.state === 'redundant' || worker.state === 'activated') {
      resolve();
      return;
    }
    const timer = window.setTimeout(() => {
      worker.removeEventListener('statechange', onChange);
      resolve();
    }, 15_000);
    const onChange = () => {
      if (worker.state === 'installed' || worker.state === 'redundant' || worker.state === 'activated') {
        window.clearTimeout(timer);
        worker.removeEventListener('statechange', onChange);
        resolve();
      }
    };
    worker.addEventListener('statechange', onChange);
  });

export async function checkForSwUpdate(): Promise<SwCheckResult> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return 'unsupported';
  }
  if (!import.meta.env.PROD) {
    return 'dev';
  }
  if (navigator.onLine === false) {
    return 'offline';
  }
  if (state.updateAvailable || waitingWorker || activeRegistration?.waiting) {
    if (!state.updateAvailable) {
      waitingWorker = waitingWorker || activeRegistration?.waiting || null;
      setState({ updateAvailable: true });
    }
    return 'update-available';
  }

  setState({ isChecking: true });
  try {
    const registration = activeRegistration || (await navigator.serviceWorker.getRegistration()) || null;
    if (!registration) {
      return 'up-to-date';
    }
    activeRegistration = registration;
    await registration.update();

    if (registration.installing) {
      await waitForInstallingWorker(registration.installing);
    }

    if (registration.waiting) {
      waitingWorker = registration.waiting;
      setState({ updateAvailable: true });
      return 'update-available';
    }
    return state.updateAvailable ? 'update-available' : 'up-to-date';
  } catch {
    return 'error';
  } finally {
    setState({ isChecking: false });
  }
}

export function registerServiceWorker(): void {
  if (initialized || typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  initialized = true;

  if (!import.meta.env.PROD) {
    // Remove any worker left over from a production build served on this origin.
    navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => r.unregister())).catch(() => {});
    return;
  }

  // Reload only when replacing an existing controller (not on first install via clients.claim()).
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    window.location.reload();
  });

  const onWaiting = (worker: ServiceWorker) => {
    if (!hadController) {
      worker.postMessage({ type: 'SKIP_WAITING' });
      return;
    }
    waitingWorker = worker;
    setState({ updateAvailable: true });
    window.dispatchEvent(new CustomEvent(SW_UPDATE_EVENT, { detail: { activate: applySwUpdate } }));
  };

  const register = async () => {
    try {
      const swUrl = new URL(`${import.meta.env.BASE_URL}sw.js`, document.baseURI);
      const registration = await navigator.serviceWorker.register(swUrl.href, { updateViaCache: 'none' });
      activeRegistration = registration;

      if (registration.waiting) onWaiting(registration.waiting);
      registration.addEventListener('updatefound', () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && registration.waiting) onWaiting(registration.waiting);
        });
      });

      const silentCheck = () => {
        if (navigator.onLine === false) return;
        registration.update().catch(() => {});
      };
      setInterval(silentCheck, UPDATE_INTERVAL_MS);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') silentCheck();
      });
    } catch (err) {
      console.warn('Lerni Service Worker registration failed:', err);
    }
  };

  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}
