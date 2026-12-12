import type { Metadata } from "next";
import PairView from "./pair-view";

export const metadata: Metadata = {
  title: "Pair a machine · esc-ai-bridge",
  // The pairing link carries a secret in its fragment; keep this page out of indexes and referrers.
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function PairPage() {
  return (
    <main className="mx-auto w-full max-w-md p-6">
      <h1 className="text-2xl font-semibold">Pair a machine</h1>
      <PairView />
    </main>
  );
}
