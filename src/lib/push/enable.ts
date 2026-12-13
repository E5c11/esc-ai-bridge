import { b64uDecode } from "@/lib/protocol";
import type { PhoneIdentity, PhoneStore, PushSubscriptionRecord } from "@/lib/device/types";
import { sealPhoneRecord } from "@/lib/pairing/phone-record";
import type { PairingRelay } from "@/lib/pairing/relay";

/** This browser's Web Push, behind a small interface so enabling notifications is testable without a browser. */
export interface PushGateway {
  /**
   * Subscribes this browser with `applicationServerKey` (the raw P-256 VAPID public key), asking for notification
   * permission first and replacing a subscription made with another key. Throws {@link PushError} with a message
   * for the operator when the browser can't or may not receive notifications.
   */
  subscribe(applicationServerKey: Uint8Array<ArrayBuffer>): Promise<PushSubscriptionRecord>;
  /** This browser's current subscription, or null when it has none or Web Push is unavailable. */
  current(): Promise<PushSubscriptionRecord | null>;
}

export class PushError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PushError";
  }
}

export interface EnableNotificationsDeps {
  store: Pick<PhoneStore, "putIdentity" | "listMachines">;
  relay: Pick<PairingRelay, "putPhoneRecord">;
  push: PushGateway;
}

export interface EnableNotificationsResult {
  /** Names of the machines whose phone record now carries the subscription. */
  updated: string[];
  /** Machines whose phone record could not be rewritten; enabling again retries them. */
  failed: { machineUid: string; name: string }[];
}

/**
 * PROTOCOL.md "Pairing" step 4: enabling notifications subscribes with this phone's VAPID public key and rewrites
 * every paired machine's sealed phone record with the subscription. The identity is stored first, so machines
 * paired later carry the subscription too. `identity` is loaded before the operator taps, so the permission prompt
 * is the first thing that happens after the tap (browsers require it to follow a user gesture).
 */
export async function enableNotifications(
  deps: EnableNotificationsDeps,
  identity: PhoneIdentity,
): Promise<{ identity: PhoneIdentity; result: EnableNotificationsResult }> {
  const subscription = await deps.push.subscribe(b64uDecode(identity.vapid.publicKey));
  const updatedIdentity: PhoneIdentity = { ...identity, subscription };
  await deps.store.putIdentity(updatedIdentity);

  const result: EnableNotificationsResult = { updated: [], failed: [] };
  for (const machine of await deps.store.listMachines()) {
    try {
      const sealed = await sealPhoneRecord(machine.key, machine.machineUid, updatedIdentity);
      await deps.relay.putPhoneRecord(machine.machineUid, updatedIdentity.phoneId, sealed);
      result.updated.push(machine.name);
    } catch {
      result.failed.push({ machineUid: machine.machineUid, name: machine.name });
    }
  }
  return { identity: updatedIdentity, result };
}

export type NotificationStatus =
  /** The browser can't do Web Push here (on iPhone: until the site is added to the Home Screen). */
  | "unsupported"
  /** This phone has no identity yet: pair a machine first. */
  | "not-paired"
  /** The operator blocked notifications for this site. */
  | "blocked"
  /** Notifications are off, or the browser's subscription no longer matches the one the machines hold. */
  | "off"
  | "on";

export interface NotificationFacts {
  supported: boolean;
  permission: NotificationPermission;
  identity: PhoneIdentity | null;
  current: PushSubscriptionRecord | null;
}

/** Whether machines can reach this phone: the subscription they hold must be this browser's current one. */
export function notificationStatus(facts: NotificationFacts): NotificationStatus {
  if (!facts.supported) return "unsupported";
  if (!facts.identity) return "not-paired";
  if (facts.permission === "denied") return "blocked";
  const stored = facts.identity.subscription;
  if (facts.permission === "granted" && stored && facts.current && stored.endpoint === facts.current.endpoint) {
    return "on";
  }
  return "off";
}

/** Reads a browser `PushSubscription.toJSON()` into the phone record's shape (b64u, no padding). */
export function toSubscriptionRecord(json: PushSubscriptionJSON): PushSubscriptionRecord {
  const { endpoint } = json;
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;
  if (typeof endpoint !== "string" || !endpoint.startsWith("https://") || !p256dh || !auth) {
    throw new PushError("The browser returned an unusable push subscription. Try again.");
  }
  const b64u = (value: string) => value.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return { endpoint, keys: { p256dh: b64u(p256dh), auth: b64u(auth) } };
}
