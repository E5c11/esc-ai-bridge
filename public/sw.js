// esc-ai-bridge service worker (PROTOCOL.md "Requests").
//
// escape-ai sends Web Push messages WITHOUT a payload, so nothing about a request passes through the push
// service. This worker therefore shows one fixed, generic notification for every push and ignores any payload
// that might arrive anyway. A click focuses an open window on the request list, or opens one.
//
// It deliberately has no fetch handler and caches nothing: every page and script is always loaded fresh from
// Firebase Hosting under its Content-Security-Policy.

const NOTIFICATION_TITLE = "escape-ai is waiting for your approval";
const NOTIFICATION_TAG = "escape-ai-approval";
const REQUEST_LIST_PATH = "/";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  event.waitUntil(
    self.registration.showNotification(NOTIFICATION_TITLE, {
      body: "Open esc-ai-bridge to review it.",
      tag: NOTIFICATION_TAG,
      renotify: true,
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(openRequestList());
});

async function openRequestList() {
  const origin = self.location.origin;
  const listUrl = new URL(REQUEST_LIST_PATH, origin).href;
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const ours = windows.filter((client) => new URL(client.url).origin === origin);

  const onList = ours.find((client) => client.url === listUrl);
  if (onList) return onList.focus();

  for (const client of ours) {
    try {
      const focused = await client.focus();
      // navigate() resolves to null if the page can't be navigated (for example, it isn't controlled yet).
      const navigated = await focused.navigate(listUrl);
      if (navigated) return navigated;
    } catch {
      // Try the next window, then fall back to opening a new one.
    }
  }
  return self.clients.openWindow(listUrl);
}
