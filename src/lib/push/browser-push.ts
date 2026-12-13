import { PushError, toSubscriptionRecord, type PushGateway } from "./enable";

/** The service worker in public/sw.js, served from the site root so its scope covers every page. */
export const SERVICE_WORKER_URL = "/sw.js";

/** Whether this browser can receive Web Push here. iOS offers it only to a site added to the Home Screen. */
export function webPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

/** Registers (or updates) the service worker; `updateViaCache: "none"` always fetches sw.js from the network. */
export function registerServiceWorker(): Promise<ServiceWorkerRegistration> {
  return navigator.serviceWorker.register(SERVICE_WORKER_URL, { scope: "/", updateViaCache: "none" });
}

function sameKey(a: ArrayBuffer | null, b: Uint8Array): boolean {
  if (!a || a.byteLength !== b.length) return false;
  const view = new Uint8Array(a);
  return view.every((byte, i) => byte === b[i]);
}

const UNSUPPORTED =
  "This browser can't receive notifications here. On iPhone, add this site to your Home Screen (Share → Add to " +
  "Home Screen) and open it from there.";
const BLOCKED = "Notifications are blocked for this site. Allow them in your browser's site settings, then try again.";

export function browserPushGateway(): PushGateway {
  return {
    async subscribe(applicationServerKey) {
      if (!webPushSupported()) throw new PushError(UNSUPPORTED);
      // Asked first, while the operator's tap still counts as a user gesture.
      const permission = await Notification.requestPermission();
      if (permission !== "granted") throw new PushError(BLOCKED);
      await registerServiceWorker();
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      if (existing && sameKey(existing.options.applicationServerKey, applicationServerKey)) {
        return toSubscriptionRecord(existing.toJSON());
      }
      // A push service binds a subscription to one VAPID key: replace one made with another key.
      await existing?.unsubscribe();
      const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
      return toSubscriptionRecord(subscription.toJSON());
    },
    async current() {
      if (!webPushSupported()) return null;
      const registration = await navigator.serviceWorker.getRegistration("/");
      const subscription = await registration?.pushManager.getSubscription();
      return subscription ? toSubscriptionRecord(subscription.toJSON()) : null;
    },
  };
}
