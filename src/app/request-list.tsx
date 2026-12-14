"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { visibleText } from "@/lib/requests/display";
import { listOpenRequests, requestHref, type RequestList as Requests } from "@/lib/requests/list";
import { browserServices, startupMessage } from "./browser-services";
import EnableNotifications from "./machines/enable-notifications";

type State = { kind: "loading" } | { kind: "error"; message: string } | { kind: "loaded"; list: Requests; machines: number };

/** The open requests of every machine paired on this phone. */
export default function RequestList() {
  const [state, setState] = useState<State>({ kind: "loading" });

  const load = useCallback(async () => {
    try {
      const { store, requests } = browserServices();
      const [list, machines] = await Promise.all([
        listOpenRequests({ store, relay: requests, now: () => new Date() }),
        store.listMachines(),
      ]);
      setState({ kind: "loaded", list, machines: machines.length });
    } catch (error) {
      setState({ kind: "error", message: startupMessage(error) });
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
    // A notification click brings this list back to the front: show what is waiting now.
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  if (state.kind === "loading") return <p className="mt-6 text-sm">Loading requests…</p>;
  if (state.kind === "error") return <p className="mt-6 text-sm text-red-700">{state.message}</p>;
  const { list, machines } = state;
  return (
    <section className="mt-6 space-y-4">
      <EnableNotifications quietWhenOn />
      <div className="flex items-center">
        <h2 className="text-lg font-semibold">Requests</h2>
        <button className="ml-auto rounded border px-3 py-1 text-sm" onClick={() => void load()}>
          Refresh
        </button>
      </div>
      {machines === 0 && (
        <p className="text-sm">
          No machines are paired on this phone. Run <code>esc-exec bridge pair</code> on a machine and scan its QR code.
        </p>
      )}
      {machines > 0 && list.requests.length === 0 && list.failures.length === 0 && (
        <p className="text-sm">Nothing is waiting for you.</p>
      )}
      {list.failures.map((f) => (
        <p key={f.machineUid} className="text-sm text-red-700">
          {f.machineName}: {f.message}
        </p>
      ))}
      <ul className="space-y-2">
        {list.requests.map((r) => (
          <li key={`${r.machineUid}/${r.requestId}`} className="rounded border p-3 text-sm">
            <p className="text-xs text-gray-600">{r.machineName}</p>
            {r.ok ? (
              <Link className="font-mono underline break-words" href={requestHref(r)}>
                {visibleText(r.payload.title)}
              </Link>
            ) : (
              <p className="text-red-700">{r.message}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
