"use client";

/** Shown when the root layout itself fails; it replaces the layout, so it defines its own html and body. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body>
        <main style={{ maxWidth: "28rem", margin: "0 auto", padding: "1.5rem", fontFamily: "sans-serif" }}>
          <p>esc-ai-bridge could not load.</p>
          <button onClick={() => retry()}>Try again</button>
        </main>
      </body>
    </html>
  );
}
