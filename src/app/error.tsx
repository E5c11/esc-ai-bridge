"use client";

/** Shown when a page throws while rendering; `retry` re-renders the segment. */
export default function Error({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="mx-auto w-full max-w-md space-y-3 p-6 text-sm">
      <p className="text-red-700">Something went wrong on this page.</p>
      <button className="rounded border px-4 py-2" onClick={() => retry()}>
        Try again
      </button>
    </main>
  );
}
