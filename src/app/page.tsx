import SignInPanel from "./sign-in-panel";

export default function Home() {
  return (
    <main className="mx-auto max-w-md p-6">
      <h1 className="text-2xl font-semibold">esc-ai-bridge</h1>
      <p className="mt-2 text-sm">Approve escape-ai runs from your phone.</p>
      <SignInPanel />
    </main>
  );
}
