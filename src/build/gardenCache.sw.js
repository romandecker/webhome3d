// Part of the service worker, see gardenCachePlugin.ts. It keeps the files of
// Garden view for offline use. They are not in the precache of the app, so a
// device loads them only after the first opening of Garden view.
// `self.__GARDEN_FILES` lists the files of this build.
(() => {
  const CACHE = "webhome3d-garden";
  const files = self.__GARDEN_FILES.map((file) => new URL(file, self.registration.scope).href);
  const cached = async (url) => (await caches.open(CACHE)).match(url, { ignoreVary: true });

  const addMissing = async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(
      files.map(async (url) => {
        if (await cached(url)) return;
        const response = await fetch(url);
        // A host can answer a missing file with its start page.
        if (!response.ok || response.headers.get("content-type")?.includes("text/html")) {
          throw new Error(`Cannot load the Garden view file ${url}`);
        }
        await cache.put(url, response);
      }),
    );
  };

  // The app asks for this when the user opens Garden view.
  self.addEventListener("message", (event) => {
    if (event.data?.type === "webhome3d.cacheGarden") event.waitUntil(addMissing());
  });

  // An update loads the new files at once, if the device used Garden view. If
  // that fails, the old app stays, so Garden view still works offline.
  self.addEventListener("install", (event) => {
    event.waitUntil(caches.has(CACHE).then((used) => (used ? addMissing() : undefined)));
  });

  self.addEventListener("activate", (event) => {
    event.waitUntil(
      (async () => {
        if (!(await caches.has(CACHE))) return;
        const cache = await caches.open(CACHE);
        const old = (await cache.keys()).filter((request) => !files.includes(request.url));
        await Promise.all(old.map((request) => cache.delete(request)));
      })(),
    );
  });

  self.addEventListener("fetch", (event) => {
    const { url } = event.request;
    if (!files.includes(url)) return;
    event.respondWith(cached(url).then((response) => response ?? fetch(event.request)));
  });
})();
