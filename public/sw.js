const CACHE_NAME = "studytracker-shell-v5";

const SHELL_ASSETS = [
  "/",
  "/dashboard",
  "/timer",
  "/history",
  "/friends",
  "/manifest.webmanifest",
  "/icon.svg",
  "/apple-touch-icon.png",
  "/icons/icon-192x192.png",
  "/icons/icon-512x512.png",
  "/icons/icon-512x512-maskable.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          SHELL_ASSETS.map((url) =>
            cache.add(new Request(url, { cache: "reload" })).catch(() => null)
          )
        )
      )
      .catch(() => null)
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("studytracker-shell-") && k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

function shouldBypass(url, req) {
  const path = url.pathname;
  if (
    path.startsWith("/api/") ||
    path === "/app-version.json" ||
    path === "/StudyTracker.apk" ||
    path === "/StudyTracker-Extension.zip" ||
    path === "/StudyTracker-PC-Guard.zip" ||
    path === "/sw.js" ||
    url.searchParams.has("_rsc") ||
    req.headers.get("RSC") === "1"
  ) {
    return true;
  }
  return false;
}

function isStaticAsset(url) {
  const path = url.pathname;
  return (
    path.startsWith("/_next/static/") ||
    path.startsWith("/icons/") ||
    path === "/icon.svg" ||
    path === "/apple-touch-icon.png" ||
    path === "/apple-icon.png" ||
    path === "/playstore-icon-512.png" ||
    path === "/og-image.png" ||
    path === "/manifest.webmanifest" ||
    /\.(?:woff2?|png|svg|webp|ico)$/i.test(path)
  );
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (shouldBypass(url, req)) return;

  // Stale-While-Revalidate for immutable static bundles & icons
  if (isStaticAsset(url)) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(req);
        const networkPromise = fetch(req)
          .then((res) => {
            if (res && res.status === 200) {
              void cache.put(req, res.clone());
            }
            return res;
          })
          .catch(() => null);

        if (cached) {
          void networkPromise;
          return cached;
        }
        const net = await networkPromise;
        return net || new Response("", { status: 504 });
      })
    );
    return;
  }

  // Network-First with offline cache fallback for HTML navigations
  if (req.mode === "navigate") {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 4500);
        try {
          const networkRes = await fetch(req, { signal: controller.signal });
          clearTimeout(timeoutId);
          if (networkRes && networkRes.status === 200) {
            void cache.put(req, networkRes.clone());
          }
          return networkRes;
        } catch {
          clearTimeout(timeoutId);
          const exact = await cache.match(req);
          if (exact) return exact;
          const fallbackTimer = await cache.match("/timer");
          if (fallbackTimer) return fallbackTimer;
          const fallbackRoot = await cache.match("/");
          if (fallbackRoot) return fallbackRoot;
          return new Response(
            "<!doctype html><html><body style='background:#09090b;color:#fff;font-family:system-ui;padding:24px;text-align:center'><h2>Offline</h2><p>Reconnect to sync your StudyTracker workspace.</p></body></html>",
            { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
          );
        }
      })
    );
  }
});

// Web Push Notifications (including iOS 16.4+ standalone Home Screen PWAs)
self.addEventListener("push", (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = { body: event.data.text() };
    }
  }

  const title =
    typeof payload.title === "string" && payload.title.trim()
      ? payload.title.trim()
      : "StudyTracker";
  const body =
    typeof payload.body === "string" ? payload.body : "";
  const url =
    typeof payload.url === "string" && payload.url.startsWith("/")
      ? payload.url
      : "/dashboard";

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icons/icon-192x192.png",
      badge: "/icons/icon-192x192.png",
      data: { url },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl =
    event.notification.data && typeof event.notification.data.url === "string"
      ? event.notification.data.url
      : "/dashboard";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if (client.url.startsWith(self.location.origin) && "focus" in client) {
            if ("navigate" in client) {
              void client.navigate(targetUrl);
            }
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
