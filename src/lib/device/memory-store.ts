import type { PairedMachine, PhoneIdentity, PhoneStore } from "./types";

/** An in-memory {@link PhoneStore}, for tests. */
export function memoryPhoneStore(): PhoneStore & { identity: PhoneIdentity | null; machines: Map<string, PairedMachine> } {
  const state = {
    identity: null as PhoneIdentity | null,
    machines: new Map<string, PairedMachine>(),
  };
  return Object.assign(state, {
    getIdentity: async () => state.identity,
    putIdentity: async (identity: PhoneIdentity) => {
      state.identity = identity;
    },
    getMachine: async (machineUid: string) => state.machines.get(machineUid) ?? null,
    listMachines: async () => [...state.machines.values()],
    putMachine: async (machine: PairedMachine) => {
      if (machine.key.extractable) throw new Error("refusing to store an extractable pairing key");
      state.machines.set(machine.machineUid, machine);
    },
    deleteMachine: async (machineUid: string) => {
      state.machines.delete(machineUid);
    },
  });
}
