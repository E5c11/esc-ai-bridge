import type { Metadata } from "next";
import OperatorGate from "../operator-gate";
import EnableNotifications from "./enable-notifications";
import MachinesView from "./machines-view";

export const metadata: Metadata = { title: "Machines · esc-ai-bridge" };

export default function MachinesPage() {
  return (
    <main className="mx-auto w-full max-w-md p-6">
      <h1 className="text-2xl font-semibold">Machines</h1>
      <OperatorGate>
        <div className="mt-6">
          <EnableNotifications />
        </div>
        <MachinesView />
      </OperatorGate>
    </main>
  );
}
