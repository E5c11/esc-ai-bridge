"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { createPasskey, passkeyCreationOptions } from "@/lib/device/passkey";
import { indexedDbPhoneStore } from "@/lib/device/idb-store";
import type { PhoneIdentity } from "@/lib/device/types";
import { generateVapidKeyPair } from "@/lib/device/vapid";
import { firebaseAuthGateway, type AuthGateway, type Operator } from "@/lib/firebase/auth";
import { firestorePairingRelay } from "@/lib/firebase/relay";
import EnableNotifications from "../machines/enable-notifications";
import {
  LABEL_MAX,
  pairingFailureMessage,
  pairMachine,
  pairScreen,
  readPairingLink,
  type LinkState,
  type PairingDeps,
  type PairProgress,
} from "@/lib/pairing/pair";

interface Services {
  auth: AuthGateway;
  deps: PairingDeps;
}

function startServices(): Services {
  const rpId = window.location.hostname;
  return {
    auth: firebaseAuthGateway(),
    deps: {
      store: indexedDbPhoneStore(),
      relay: firestorePairingRelay(),
      createPasskey: (user) =>
        createPasskey(
          navigator.credentials,
          passkeyCreationOptions(rpId, user, crypto.getRandomValues(new Uint8Array(32))),
        ),
      generateVapid: generateVapidKeyPair,
      random: (length) => crypto.getRandomValues(new Uint8Array(length)),
      now: () => new Date(),
    },
  };
}

/** Removes the pairing fragment (which holds `K`) from the address bar and this history entry. */
function forgetFragment() {
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
}

export default function PairView() {
  const [services, setServices] = useState<Services | null>(null);
  const [setupError, setSetupError] = useState<string>();
  const [link, setLink] = useState<LinkState>();
  const [operator, setOperator] = useState<Operator | null>();
  const [identity, setIdentity] = useState<PhoneIdentity | null>();
  const [progress, setProgress] = useState<PairProgress>({ kind: "idle" });
  const [label, setLabel] = useState("");
  const [signInError, setSignInError] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    let unwatch = () => {};
    void (async () => {
      // The fragment never reaches a server; read it here, in the browser.
      const linkState = await readPairingLink(window.location.hash);
      if (cancelled) return;
      setLink(linkState);
      if (!linkState.ok) return;
      let started: Services;
      try {
        started = startServices();
      } catch (error) {
        setSetupError(error instanceof Error ? error.message : "This app could not start.");
        return;
      }
      setServices(started);
      unwatch = started.auth.watch((op) => setOperator(op));
      try {
        const existing = await started.deps.store.getIdentity();
        if (!cancelled) setIdentity(existing);
      } catch {
        if (!cancelled) setSetupError("This browser's local storage is unavailable (private browsing?).");
      }
    })();
    return () => {
      cancelled = true;
      unwatch();
    };
  }, []);

  const signIn = useCallback(async () => {
    if (!services) return;
    setSignInError(undefined);
    try {
      await services.auth.signInWithGoogle();
    } catch {
      setSignInError("Google sign-in did not complete. Allow the pop-up and try again.");
    }
  }, [services]);

  const confirm = useCallback(async () => {
    if (!services || !operator || !link?.ok || identity === undefined) return;
    setProgress({ kind: "pairing" });
    try {
      const machine = await pairMachine(services.deps, {
        operator,
        link: link.link,
        site: { rpId: window.location.hostname, origin: window.location.origin },
        identity,
        label,
      });
      forgetFragment();
      setProgress({ kind: "paired", machineName: machine.name });
    } catch (error) {
      // A passkey may have been created before the failure: reload so a retry reuses it.
      setIdentity(await services.deps.store.getIdentity().catch(() => identity));
      setProgress({ kind: "failed", message: pairingFailureMessage(error) });
    }
  }, [services, operator, link, identity, label]);

  const cancel = useCallback(() => {
    forgetFragment();
    setProgress({ kind: "cancelled" });
  }, []);

  const screen = pairScreen({ link, operator, identity, progress, setupError });

  switch (screen.kind) {
    case "loading":
      return <p className="mt-4 text-sm">Loading…</p>;
    case "invalid-link":
      return <p className="mt-4 text-sm">{screen.message}</p>;
    case "sign-in":
      return (
        <section className="mt-4 space-y-4">
          <p className="text-sm">
            Sign in with Google to pair <strong>{screen.machineName}</strong>. You stay on this page.
          </p>
          <button className="rounded bg-black px-4 py-2 text-white" onClick={signIn}>
            Sign in with Google
          </button>
          {signInError && <p className="text-sm text-red-700">{signInError}</p>}
        </section>
      );
    case "confirm":
      return (
        <section className="mt-4 space-y-4">
          <p className="text-sm">Compare both with what your terminal shows. Continue only if both match.</p>
          <dl className="space-y-2">
            <div>
              <dt className="text-xs uppercase text-gray-600">Machine</dt>
              <dd className="text-lg">{screen.machineName}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase text-gray-600">Check code</dt>
              <dd className="font-mono text-3xl tracking-widest">{screen.checkCode}</dd>
            </div>
          </dl>
          {screen.needsLabel && (
            <label className="block text-sm">
              Name this phone (your machines will see it)
              <input
                className="mt-1 block w-full rounded border px-2 py-1"
                value={label}
                maxLength={LABEL_MAX}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="e.g. My phone"
              />
            </label>
          )}
          <p className="text-xs text-gray-600">
            Signed in as {screen.operator.email ?? screen.operator.displayName ?? "your Google account"}.
            {screen.needsLabel && " Pairing creates this phone's passkey."}
          </p>
          <div className="flex gap-3">
            <button
              className="rounded bg-black px-4 py-2 text-white disabled:opacity-50"
              onClick={confirm}
              disabled={screen.needsLabel && label.trim().length === 0}
            >
              Both match: pair
            </button>
            <button className="rounded border px-4 py-2" onClick={cancel}>
              They don&apos;t match
            </button>
          </div>
        </section>
      );
    case "pairing":
      return <p className="mt-4 text-sm">Pairing {screen.machineName}…</p>;
    case "paired":
      return (
        <section className="mt-4 space-y-2 text-sm">
          <p>
            Paired <strong>{screen.machineName}</strong>. Your terminal will confirm in a moment.
          </p>
          <EnableNotifications />
          <Link className="underline" href="/">
            Done
          </Link>
        </section>
      );
    case "cancelled":
      return (
        <p className="mt-4 text-sm">
          Not paired. If the name or code didn&apos;t match, someone else&apos;s link may have reached you: run{" "}
          <code>esc-exec bridge pair</code> again on your machine.
        </p>
      );
    case "error":
      return (
        <section className="mt-4 space-y-3 text-sm">
          <p className="text-red-700">{screen.message}</p>
          {screen.canRetry && (
            <button className="rounded border px-4 py-2" onClick={() => setProgress({ kind: "idle" })}>
              Back
            </button>
          )}
        </section>
      );
  }
}
