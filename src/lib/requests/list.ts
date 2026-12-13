import type { PhoneStore } from "@/lib/device/types";
import { openRequest, type RequestView } from "./open";
import type { RequestRelay } from "./relay";

export interface MachineFailure {
  machineUid: string;
  machineName: string;
  message: string;
}

export interface RequestList {
  /** Unanswered requests across every machine this phone paired, newest first; failures included, as failures. */
  requests: RequestView[];
  /** Machines whose requests could not be read at all. */
  failures: MachineFailure[];
}

export interface ListDeps {
  store: Pick<PhoneStore, "listMachines">;
  relay: Pick<RequestRelay, "listRequests">;
  now(): Date;
}

/** Lists the open (unanswered) requests of every machine paired on this phone, opening and validating each. */
export async function listOpenRequests(deps: ListDeps): Promise<RequestList> {
  const machines = await deps.store.listMachines();
  const now = deps.now();
  const requests: RequestView[] = [];
  const failures: MachineFailure[] = [];
  await Promise.all(
    machines.map(async (machine) => {
      try {
        const docs = await deps.relay.listRequests(machine.machineUid);
        for (const doc of docs) {
          if (!doc.answered) requests.push(await openRequest(machine, doc, now));
        }
      } catch {
        failures.push({
          machineUid: machine.machineUid,
          machineName: machine.name,
          message: "Couldn't read this machine's requests. It may have been unpaired from another phone.",
        });
      }
    }),
  );
  requests.sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
  failures.sort((a, b) => a.machineName.localeCompare(b.machineName));
  return { requests, failures };
}

/** The request a detail link points at: `/request/?m=<machineUid>&r=<requestId>`. */
export interface RequestLink {
  machineUid: string;
  requestId: string;
}

const ID = /^[A-Za-z0-9_-]{1,128}$/;

/** Validates the detail link's search parameters; null for anything hand-edited into an impossible id. */
export function parseRequestLink(params: Pick<URLSearchParams, "getAll">): RequestLink | null {
  const m = params.getAll("m");
  const r = params.getAll("r");
  if (m.length !== 1 || r.length !== 1 || !ID.test(m[0]) || !ID.test(r[0])) return null;
  return { machineUid: m[0], requestId: r[0] };
}

export function requestHref(link: RequestLink): string {
  return `/request/?${new URLSearchParams({ m: link.machineUid, r: link.requestId })}`;
}
