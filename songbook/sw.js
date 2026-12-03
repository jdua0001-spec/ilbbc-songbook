
// ILBBC Songbook — Offline Service Worker

var CACHE_NAME = "ilbbc-shell-v34";

// Essential application files
var APP_FILES = ["./", "./index.html", "./css/style.css", "./js/app.js", "./manifest.json", "./assets/imelda-labason-bbc-logo-icon-v2.png"];

// Install and cache the application shell
self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(APP_FILES);
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

// Activate the new service worker
self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (names) {
      return Promise.all(
        names
          .filter(function (name) {
            return name !== CACHE_NAME;
          })
          .map(function (name) {
            return caches.delete(name);
          })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

// Handle application resource requests
self.addEventListener("fetch", function (event) {
  var request = event.request;
  var url = new URL(request.url);

  // Only handle GET requests
  if (request.method !== "GET") return;

  // Do not intercept Supabase requests
  if (url.hostname.indexOf("supabase.co") !== -1) return;

  // Do not intercept external resources
  if (url.origin !== self.location.origin) return;

  var isAppShell = request.mode === "navigate" ||
    /\/index\.html$/.test(url.pathname) ||
    /\/css\/style\.css$/.test(url.pathname) ||
    /\/js\/app\.js$/.test(url.pathname);

  event.respondWith(
    isAppShell
      ? fetch(request, { cache: "no-store" }).then(function (response) {
          if (response && response.ok) {
            caches.open(CACHE_NAME).then(function (cache) { cache.put(request, response.clone()); });
          }
          return response;
        }).catch(function () {
          return caches.match(request).then(function (cachedResponse) {
            if (cachedResponse) return cachedResponse;
            if (request.mode === "navigate") return caches.match("./index.html");
            return new Response("You are offline and this file is not cached.", {
              status: 503,
              headers: { "Content-Type": "text/plain" }
            });
          });
        })
      :
    caches.match(request).then(function (cachedResponse) {
      if (cachedResponse) {
        return cachedResponse;
      }

      return fetch(request).then(function (response) {
        if (response && response.ok) {
          var copy = response.clone();

          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(request, copy);
          });
        }

        return response;
      }).catch(function () {
        // A navigation can use the cached app shell even when the host
        // URL itself was not previously stored as a cache key.
        if (request.mode === "navigate") {
          return caches.match("./index.html");
        }
        return new Response("You are offline and this file is not cached.", {
          status: 503,
          headers: {
            "Content-Type": "text/plain"
          }
        });
      });
    })
  );
});
