import type { Metadata } from "next";
import { Suspense } from "react";
import OperatorGate from "../operator-gate";
import RequestView from "./request-view";

export const metadata: Metadata = {
  title: "Request · esc-ai-bridge",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function RequestPage() {
  return (
    <main className="mx-auto w-full max-w-md p-6">
      <h1 className="text-2xl font-semibold">Request</h1>
      <OperatorGate>
        <Suspense fallback={<p className="mt-6 text-sm">Loading…</p>}>
          <RequestView />
        </Suspense>
      </OperatorGate>
    </main>
  );
}
