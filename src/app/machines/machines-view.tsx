"use client";

import { useCallback, useEffect, useState } from "react";
import type { PairedMachine } from "@/lib/device/types";
import { unpairMachine, UnpairError } from "@/lib/machines/unpair";
import { browserServices, startupMessage } from "../browser-services";
import { useOperator } from "../operator-gate";

type State = { kind: "loading" } | { kind: "error"; message: string } | { kind: "loaded"; machines: PairedMachine[] };

/** The machines paired on this phone, each of which can be unpaired. */
export default function MachinesView() {
  const operator = useOperator();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string>();

  const load = useCallback(async () => {
    try {
      const machines = await browserServices().store.listMachines();
      machines.sort((a, b) => a.name.localeCompare(b.name));
      setState({ kind: "loaded", machines });
    } catch (error) {
      setState({ kind: "error", message: startupMessage(error) });
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const unpair = useCallback(
    async (machineUid: string) => {
      setBusy(machineUid);
      setFailure(undefined);
      try {
        const { unpair: relay, store } = browserServices();
        await unpairMachine({ relay, store }, machineUid, operator.uid);
      } catch (error) {
        setFailure(error instanceof UnpairError ? error.message : "Unpairing failed. Check your connection and try again.");
      }
      setBusy(null);
      setConfirming(null);
      await load();
    },
    [operator.uid, load],
  );

  if (state.kind === "loading") return <p className="mt-6 text-sm">Loading…</p>;
  if (state.kind === "error") return <p className="mt-6 text-sm text-red-700">{state.message}</p>;
  return (
    <section className="mt-6 space-y-4 text-sm">
      {state.machines.length === 0 && (
        <p>
          No machines are paired on this phone. Run <code>escape-ai bridge pair</code> on a machine and scan its QR code.
        </p>
      )}
      {failure && <p className="text-red-700">{failure}</p>}
      <ul className="space-y-2">
        {state.machines.map((m) => (
          <li key={m.machineUid} className="rounded border p-3">
            <p className="font-medium">{m.name}</p>
            <p className="text-xs text-gray-600">Paired {m.pairedAt}</p>
            {confirming === m.machineUid ? (
              <div className="mt-2 space-y-2">
                <p>
                  Unpairing deletes this machine&apos;s pending requests, every phone&apos;s record for it and the
                  machine itself from the relay, and its key from this phone. Pair again to undo.
                </p>
                <div className="flex gap-3">
                  <button
                    className="rounded bg-red-700 px-3 py-1 text-white disabled:opacity-50"
                    disabled={busy !== null}
                    onClick={() => void unpair(m.machineUid)}
                  >
                    {busy === m.machineUid ? "Unpairing…" : "Unpair"}
                  </button>
                  <button className="rounded border px-3 py-1" disabled={busy !== null} onClick={() => setConfirming(null)}>
                    Keep
                  </button>
                </div>
              </div>
            ) : (
              <button className="mt-2 rounded border px-3 py-1" onClick={() => setConfirming(m.machineUid)}>
                Unpair…
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
