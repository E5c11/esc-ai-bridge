import Link from "next/link";

// Replaces Next.js's built-in 404 page, whose inline styles the Content-Security-Policy (style-src 'self') blocks.
export default function NotFound() {
  return (
    <main className="mx-auto w-full max-w-md p-6">
      <h1 className="text-2xl font-semibold">Not found</h1>
      <p className="mt-2 text-sm">
        This page doesn&apos;t exist.{" "}
        <Link className="underline" href="/">
          Go to your requests
        </Link>
        .
      </p>
    </main>
  );
}
