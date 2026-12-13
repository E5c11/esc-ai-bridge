"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { firebaseAuthGateway, type AuthGateway, type Operator } from "@/lib/firebase/auth";

const OperatorContext = createContext<Operator | null>(null);

/** The signed-in operator; only usable below {@link OperatorGate}, which renders its children only when signed in. */
export function useOperator(): Operator {
  const operator = useContext(OperatorContext);
  if (!operator) throw new Error("useOperator outside OperatorGate");
  return operator;
}

/** Google sign-in: asks for it when signed out, otherwise shows the app's navigation and its children. */
export default function OperatorGate({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<AuthGateway | null>(null);
  const [operator, setOperator] = useState<Operator | null>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let unwatch = () => {};
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      let gateway: AuthGateway;
      try {
        gateway = firebaseAuthGateway();
      } catch (e) {
        setError(e instanceof Error ? e.message : "This app could not start.");
        return;
      }
      setAuth(gateway);
      unwatch = gateway.watch(setOperator);
    });
    return () => {
      cancelled = true;
      unwatch();
    };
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
    <OperatorContext.Provider value={operator}>
      <nav className="mt-2 flex gap-4 text-sm">
        <Link className="underline" href="/">
          Requests
        </Link>
        <Link className="underline" href="/machines/">
          Machines
        </Link>
        <button className="ml-auto underline" onClick={() => void auth.signOut()}>
          Sign out
        </button>
      </nav>
      {children}
      <p className="mt-8 text-xs text-gray-600">
        Signed in as {operator.email ?? operator.displayName ?? "your Google account"}.
      </p>
    </OperatorContext.Provider>
  );
}
