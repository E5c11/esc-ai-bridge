"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { PhoneIdentity } from "@/lib/device/types";
import type { Decision } from "@/lib/protocol";
import { answerFailureMessage, answerRequest } from "@/lib/requests/answer";
import { visibleText } from "@/lib/requests/display";
import { parseRequestLink } from "@/lib/requests/list";
import { openRequest, type OpenedRequest, type RequestView as View } from "@/lib/requests/open";
import { browserServices, startupMessage } from "../browser-services";

/** How long the "sent" message stays before the page returns to the requests. */
const RETURN_AFTER_MS = 1500;

type State =
  | { kind: "loading" }
  | { kind: "message"; message: string }
  | { kind: "loaded"; view: View; identity: PhoneIdentity | null };

type Progress =
  | { kind: "idle" }
  | { kind: "signing"; decision: Decision }
  | { kind: "sent"; decision: Decision }
  | { kind: "failed"; message: string };

/** One request: opened and validated, shown as plain text, approved or denied with this phone's passkey. */
export default function RequestView() {
  const params = useSearchParams();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [progress, setProgress] = useState<Progress>({ kind: "idle" });
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const link = parseRequestLink(params);
    void (async () => {
      if (!link) {
        if (!cancelled) setState({ kind: "message", message: "This request link is damaged." });
        return;
      }
      try {
        const { store, requests } = browserServices();
        const machine = await store.getMachine(link.machineUid);
        if (!machine) {
          if (!cancelled) setState({ kind: "message", message: "This request is for a machine not paired on this phone." });
          return;
        }
        const doc = await requests.getRequest(link.machineUid, link.requestId);
        if (!doc) {
          if (!cancelled) setState({ kind: "message", message: "This request no longer exists. The machine may have acted on it." });
          return;
        }
        const [view, identity] = await Promise.all([openRequest(machine, doc, new Date()), store.getIdentity()]);
        if (!cancelled) setState({ kind: "loaded", view, identity });
      } catch (error) {
        if (!cancelled) setState({ kind: "message", message: startupMessage(error) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [params]);

  // Once an answer is sent there is nothing left to do here: show that it went, then return to the requests.
  const router = useRouter();
  useEffect(() => {
    if (progress.kind !== "sent") return;
    const timer = setTimeout(() => router.replace("/"), RETURN_AFTER_MS);
    return () => clearTimeout(timer);
  }, [progress.kind, router]);

  // A clock for the expiry check on screen; answerRequest checks again when signing.
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 15_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);

  const answer = useCallback(
    async (request: OpenedRequest, identity: PhoneIdentity, decision: Decision) => {
      setProgress({ kind: "signing", decision });
      try {
        const { credentials, requests } = browserServices();
        await answerRequest({ credentials, relay: requests, now: () => new Date() }, identity, request, decision);
        setProgress({ kind: "sent", decision });
      } catch (error) {
        setProgress({ kind: "failed", message: answerFailureMessage(error) });
      }
    },
    [],
  );

  if (state.kind === "loading") return <p className="mt-6 text-sm">Loading…</p>;
  if (state.kind === "message") return <p className="mt-6 text-sm">{state.message}</p>;
  const { view, identity } = state;
  if (!view.ok) {
    return (
      <section className="mt-6 space-y-2 text-sm">
        <p className="text-xs text-gray-600">{view.machineName}</p>
        <p className="text-red-700">{view.message}</p>
      </section>
    );
  }

  const { payload } = view;
  const expired = now !== null && now >= Date.parse(payload.expires);
  const busy = progress.kind === "signing" || progress.kind === "sent";
  const canAnswer = identity !== null && !view.answered && !expired && !busy && now !== null;

  return (
    <section className="mt-6 space-y-4 text-sm">
      <dl className="space-y-3">
        <div>
          <dt className="text-xs uppercase text-gray-600">Machine</dt>
          <dd>{view.machineName}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase text-gray-600">Title</dt>
          <dd className="font-mono whitespace-pre-wrap break-words">{visibleText(payload.title)}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase text-gray-600">Repository</dt>
          <dd className="font-mono whitespace-pre-wrap break-words">{visibleText(payload.repository)}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase text-gray-600">State</dt>
          <dd className="font-mono whitespace-pre-wrap break-words">{visibleText(payload.state)}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase text-gray-600">Changes</dt>
          <dd>
            <ol className="mt-1 space-y-1 rounded border p-2 font-mono text-xs">
              {payload.lines.map((line, i) => (
                <li key={i} className="whitespace-pre-wrap break-all">
                  {visibleText(line)}
                </li>
              ))}
            </ol>
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase text-gray-600">Expires</dt>
          <dd className="font-mono">{payload.expires}</dd>
        </div>
      </dl>

      {view.answered && <p>This request has already been answered.</p>}
      {expired && <p className="text-red-700">This request has expired and can&apos;t be answered.</p>}
      {identity === null && <p className="text-red-700">This phone has no passkey. Pair it with the machine first.</p>}
      {progress.kind === "signing" && <p>Confirm with your passkey to {progress.decision}…</p>}
      {progress.kind === "sent" && (
        <p>
          {progress.decision === "approve" ? "Approval" : "Denial"} sent. Your machine checks the signature and acts on
          it. Returning to{" "}
          <Link className="underline" href="/" replace>
            your requests
          </Link>
          …
        </p>
      )}
      {progress.kind === "failed" && <p className="text-red-700">{progress.message}</p>}

      <div className="flex gap-3">
        <button
          className="rounded bg-black px-4 py-2 text-white disabled:opacity-50"
          disabled={!canAnswer}
          onClick={() => identity && void answer(view, identity, "approve")}
        >
          Approve
        </button>
        <button
          className="rounded border px-4 py-2 disabled:opacity-50"
          disabled={!canAnswer}
          onClick={() => identity && void answer(view, identity, "deny")}
        >
          Deny
        </button>
      </div>
    </section>
  );
}
