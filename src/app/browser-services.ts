import { indexedDbPhoneStore } from "@/lib/device/idb-store";
import type { PhoneStore } from "@/lib/device/types";
import { firestorePairingRelay, firestoreRequestRelay, firestoreUnpairRelay } from "@/lib/firebase/relay";
import type { UnpairRelay } from "@/lib/machines/unpair";
import type { PairingRelay } from "@/lib/pairing/relay";
import { browserPushGateway } from "@/lib/push/browser-push";
import type { PushGateway } from "@/lib/push/enable";
import type { RequestRelay } from "@/lib/requests/relay";

/** The browser implementations the request, machine and notification screens use; created on first use, never at prerender. */
export interface BrowserServices {
  store: PhoneStore;
  requests: RequestRelay;
  unpair: UnpairRelay;
  phoneRecords: Pick<PairingRelay, "putPhoneRecord">;
  push: PushGateway;
  credentials: Pick<CredentialsContainer, "get">;
}

let services: BrowserServices | null = null;

export function browserServices(): BrowserServices {
  services ??= {
    store: indexedDbPhoneStore(),
    requests: firestoreRequestRelay(),
    unpair: firestoreUnpairRelay(),
    phoneRecords: firestorePairingRelay(),
    push: browserPushGateway(),
    credentials: navigator.credentials,
  };
  return services;
}

export function startupMessage(error: unknown): string {
  return error instanceof Error ? error.message : "This app could not start.";
}
