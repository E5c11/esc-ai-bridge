import { indexedDbPhoneStore } from "@/lib/device/idb-store";
import type { PhoneStore } from "@/lib/device/types";
import { firestoreRequestRelay, firestoreUnpairRelay } from "@/lib/firebase/relay";
import type { UnpairRelay } from "@/lib/machines/unpair";
import type { RequestRelay } from "@/lib/requests/relay";

/** The browser implementations the request and machine screens use; created on first use, never at prerender. */
export interface BrowserServices {
  store: PhoneStore;
  requests: RequestRelay;
  unpair: UnpairRelay;
  credentials: Pick<CredentialsContainer, "get">;
}

let services: BrowserServices | null = null;

export function browserServices(): BrowserServices {
  services ??= {
    store: indexedDbPhoneStore(),
    requests: firestoreRequestRelay(),
    unpair: firestoreUnpairRelay(),
    credentials: navigator.credentials,
  };
  return services;
}

export function startupMessage(error: unknown): string {
  return error instanceof Error ? error.message : "This app could not start.";
}
