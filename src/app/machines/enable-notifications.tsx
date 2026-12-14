"use client";

import { useCallback, useEffect, useState } from "react";
import type { PhoneIdentity } from "@/lib/device/types";
import { webPushSupported } from "@/lib/push/browser-push";
import {
  enableNotifications,
  notificationStatus,
  PushError,
  type EnableNotificationsResult,
  type NotificationStatus,
} from "@/lib/push/enable";
import { browserServices, startupMessage } from "../browser-services";

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "loaded"; identity: PhoneIdentity | null; status: NotificationStatus };

const EXPLAIN: Record<NotificationStatus, string> = {
  unsupported:
    "This browser can't receive notifications here. On iPhone, add this site to your Home Screen (Share → Add to " +
    "Home Screen) and open it from there.",
  "not-paired": "Pair a machine first; then you can turn on notifications for it.",
  blocked: "Notifications are blocked for this site. Allow them in your browser's site settings, then reload.",
  off: "Turn on notifications to hear about requests as soon as a machine sends them.",
  on: "Notifications are on. They never contain what a machine is asking: open this app to read it.",
};

/**
 * The "Enable notifications" action (PROTOCOL.md "Pairing" step 4 and "Requests"). Shown on Machines, right after
 * pairing and, while notifications are off, above the requests. `quietWhenOn` renders nothing once they are on.
 */
export default function EnableNotifications({ quietWhenOn = false }: { quietWhenOn?: boolean } = {}) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<{ result?: EnableNotificationsResult; message?: string }>();

  const load = useCallback(async () => {
    try {
      const { store, push } = browserServices();
      const [identity, current] = await Promise.all([store.getIdentity(), push.current()]);
      const supported = webPushSupported();
      const status = notificationStatus({
        supported,
        permission: supported ? Notification.permission : "default",
        identity,
        current,
      });
      setState({ kind: "loaded", identity, status });
    } catch (error) {
      setState({ kind: "error", message: startupMessage(error) });
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const enable = useCallback(async (identity: PhoneIdentity) => {
    setBusy(true);
    setOutcome(undefined);
    try {
      const { store, phoneRecords, push } = browserServices();
      const { result } = await enableNotifications({ store, relay: phoneRecords, push }, identity);
      setOutcome({ result });
    } catch (error) {
      setOutcome({
        message: error instanceof PushError ? error.message : "Notifications could not be turned on. Try again.",
      });
    }
    setBusy(false);
    await load();
  }, [load]);

  if (state.kind === "loading") return null;
  if (state.kind === "error") return <p className="text-sm text-red-700">{state.message}</p>;
  const { identity, status } = state;
  const failed = outcome?.result?.failed ?? [];
  if (quietWhenOn && (status === "on" || status === "not-paired") && failed.length === 0 && !outcome?.message) {
    return null;
  }
  return (
    <section className="space-y-2 rounded border p-3 text-sm">
      <h2 className="font-semibold">Notifications</h2>
      <p>{EXPLAIN[status]}</p>
      {identity && (status === "off" || (status === "on" && failed.length > 0)) && (
        <button
          className="rounded bg-black px-3 py-1 text-white disabled:opacity-50"
          disabled={busy}
          onClick={() => void enable(identity)}
        >
          {busy ? "Enabling…" : status === "on" ? "Retry" : "Enable notifications"}
        </button>
      )}
      {outcome?.message && <p className="text-red-700">{outcome.message}</p>}
      {failed.length > 0 && (
        <p className="text-red-700">
          Could not update {failed.map((f) => f.name).join(", ")}. Check your connection and retry; until then those
          machines can&apos;t notify this phone.
        </p>
      )}
    </section>
  );
}
