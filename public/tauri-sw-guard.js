if (
  typeof self !== 'undefined' &&
  self.location &&
  (self.location.hostname === 'tauri.localhost' ||
    self.location.protocol === 'tauri:')
) {
  self.addEventListener('install', function (event) {
    event.waitUntil(self.skipWaiting());
  });

  self.addEventListener('activate', function (event) {
    event.waitUntil(
      (async function () {
        try {
          const keys = await caches.keys();
          await Promise.all(
            keys
              .filter(function (k) {
                return k.startsWith('workbox-precache');
              })
              .map(function (k) {
                return caches.delete(k);
              })
          );
          await self.registration.unregister();
          const clients = await self.clients.matchAll({ type: 'window' });
          for (const client of clients) {
            client.navigate(client.url);
          }
        } catch {
          // Ignore cleanup errors during legacy SW teardown
        }
      })()
    );
  });
}
