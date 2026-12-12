"use client";

import { useEffect, useState } from "react";
import { firebaseAuthGateway, type AuthGateway, type Operator } from "@/lib/firebase/auth";

/** Google sign-in status with sign-in and sign-out actions. */
export default function SignInPanel() {
  const [auth, setAuth] = useState<AuthGateway | null>(null);
  const [operator, setOperator] = useState<Operator | null>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let unwatch = () => {};
    let gateway: AuthGateway;
    void Promise.resolve().then(() => {
      try {
        gateway = firebaseAuthGateway();
      } catch (e) {
        setError(e instanceof Error ? e.message : "This app could not start.");
        return;
      }
      setAuth(gateway);
      unwatch = gateway.watch(setOperator);
    });
    return () => unwatch();
  }, []);

  if (error) return <p className="mt-4 text-sm text-red-700">{error}</p>;
  if (!auth || operator === undefined) return <p className="mt-4 text-sm">Loading…</p>;
  if (operator === null) {
    return (
      <button
        className="mt-4 rounded bg-black px-4 py-2 text-white"
        onClick={() => auth.signInWithGoogle().catch(() => setError("Google sign-in did not complete."))}
      >
        Sign in with Google
      </button>
    );
  }
  return (
    <div className="mt-4 space-y-2 text-sm">
      <p>Signed in as {operator.email ?? operator.displayName ?? "your Google account"}.</p>
      <p>To pair a machine, run <code>escape-ai bridge pair</code> on it and scan the QR code.</p>
      <button className="rounded border px-4 py-2" onClick={() => void auth.signOut()}>
        Sign out
      </button>
    </div>
  );
}
