// Service worker registration + update flow.
//
// - Only registers in production builds (dev uses Vite's server; a SW there just serves stale code).
// - sw.js is resolved relative to the deploy base, and fetched with updateViaCache: 'none' so the
//   browser HTTP cache (GitHub Pages: max-age=600) never delays detecting a new version.
// - A new worker waits until we tell it to activate. We activate it right away if the page was just
//   opened, otherwise the next time the tab is hidden, so users don't lose in-progress input.
// - After the new worker takes control, reload exactly once (guarded against loops).

const UPDATE_INTERVAL_MS = 60 * 60 * 1000;
const FRESH_LOAD_WINDOW_MS = 10_000;
export const SW_UPDATE_EVENT = 'lerni:sw-update-available';

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return;

  if (!import.meta.env.PROD) {
    // Remove any worker left over from a production build served on this origin.
    navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => r.unregister())).catch(() => {});
    return;
  }

  const startedAt = performance.now();
  // Reload only when replacing an existing controller (not on first install via clients.claim()).
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    window.location.reload();
  });

  const activate = (worker: ServiceWorker) => worker.postMessage({ type: 'SKIP_WAITING' });

  const onWaiting = (worker: ServiceWorker) => {
    if (!hadController) {
      activate(worker);
      return;
    }
    window.dispatchEvent(new CustomEvent(SW_UPDATE_EVENT, { detail: { activate: () => activate(worker) } }));
    if (performance.now() - startedAt < FRESH_LOAD_WINDOW_MS || document.visibilityState === 'hidden') {
      activate(worker);
      return;
    }
    const onHidden = () => {
      if (document.visibilityState !== 'hidden') return;
      document.removeEventListener('visibilitychange', onHidden);
      activate(worker);
    };
    document.addEventListener('visibilitychange', onHidden);
  };

  const register = async () => {
    try {
      const swUrl = new URL(`${import.meta.env.BASE_URL}sw.js`, document.baseURI);
      const registration = await navigator.serviceWorker.register(swUrl.href, { updateViaCache: 'none' });

      if (registration.waiting) onWaiting(registration.waiting);
      registration.addEventListener('updatefound', () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && registration.waiting) onWaiting(registration.waiting);
        });
      });

      const checkForUpdate = () => {
        if (navigator.onLine === false) return;
        registration.update().catch(() => {});
      };
      setInterval(checkForUpdate, UPDATE_INTERVAL_MS);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') checkForUpdate();
      });
    } catch (err) {
      console.warn('Lerni Service Worker registration failed:', err);
    }
  };

  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}
