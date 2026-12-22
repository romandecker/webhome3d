/**
 * Asks the service worker to keep the files of Garden view for offline use
 * (see src/build/gardenCachePlugin.ts). The dev server has no service worker.
 */
export function cacheGardenFiles(): void {
  // On a first visit, the worker can still install. `ready` waits for it.
  void navigator.serviceWorker?.ready.then((registration) =>
    registration.active?.postMessage({ type: "webhome3d.cacheGarden" }),
  );
}
