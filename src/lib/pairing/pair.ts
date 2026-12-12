import { b64uEncode, checkCode, importPairingKey, parsePairingFragment, type PairingFragment } from "@/lib/protocol";
import type { PairedMachine, PhoneIdentity, PhonePasskey, PhoneStore, VapidKeyPair } from "@/lib/device/types";
import type { Operator } from "@/lib/firebase/auth";
import { sealPhoneRecord } from "./phone-record";
import type { PairingRelay } from "./relay";

/** A pairing link that parsed, with the check code the operator compares against the terminal. */
export interface PairingLink {
  fragment: PairingFragment;
  checkCode: string;
}

export type LinkState = { ok: true; link: PairingLink } | { ok: false; message: string };

/** Reads the pairing fragment (PROTOCOL.md "Pairing" step 1) and computes its check code. */
export async function readPairingLink(hash: string): Promise<LinkState> {
  if (hash.replace(/^#/, "") === "") {
    return { ok: false, message: "This page needs the link from `escape-ai bridge pair`. Scan its QR code." };
  }
  try {
    const fragment = parsePairingFragment(hash);
    return { ok: true, link: { fragment, checkCode: await checkCode(fragment.key) } };
  } catch {
    return { ok: false, message: "This pairing link is damaged. Run `escape-ai bridge pair` again and rescan." };
  }
}

/** The site the passkey and phone record are bound to. */
export interface Site {
  rpId: string;
  origin: string;
}

export interface PairingDeps {
  store: PhoneStore;
  relay: PairingRelay;
  /** Creates this phone's passkey (only called when the phone has none). */
  createPasskey(user: { id: Uint8Array<ArrayBuffer>; name: string }): Promise<PhonePasskey>;
  generateVapid(): Promise<VapidKeyPair>;
  random(length: number): Uint8Array<ArrayBuffer>;
  now(): Date;
}

export interface PairInput {
  operator: Operator;
  link: PairingLink;
  site: Site;
  /** This phone's identity as loaded before the operator confirmed, or null if it has none yet. */
  identity: PhoneIdentity | null;
  /** The operator-chosen name for this phone; only used when the phone has no identity yet. */
  label: string;
}

export class PairingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PairingError";
  }
}

export const LABEL_MAX = 64;

/**
 * Returns the phone's identity, creating it on first use: passkey first (so it runs as close to the operator's tap
 * as possible), then the VAPID key pair and phoneId, stored at once so a later failure never creates a second one.
 */
export async function ensurePhoneIdentity(
  deps: PairingDeps,
  existing: PhoneIdentity | null,
  operator: Operator,
  site: Site,
  label: string,
): Promise<PhoneIdentity> {
  if (existing) return existing;
  const trimmed = label.trim();
  if (trimmed.length === 0 || trimmed.length > LABEL_MAX) {
    throw new PairingError(`Give this phone a name of 1 to ${LABEL_MAX} characters.`);
  }
  const passkey = await deps.createPasskey({ id: deps.random(16), name: operator.email ?? "esc-ai-bridge" });
  const vapid = await deps.generateVapid();
  const identity: PhoneIdentity = {
    phoneId: b64uEncode(deps.random(16)),
    label: trimmed,
    rpId: site.rpId,
    origin: site.origin,
    passkey,
    vapid,
    subscription: null,
  };
  await deps.store.putIdentity(identity);
  return identity;
}

/**
 * PROTOCOL.md "Pairing" steps 3 and 4: ensure this phone's passkey and VAPID key pair, write `machines/{m}` (unless
 * this operator already owns it), then the sealed phone record, and keep `K` as a non-extractable key.
 */
export async function pairMachine(deps: PairingDeps, input: PairInput): Promise<PairedMachine> {
  const { operator, link, site } = input;
  const { machineUid, machineName } = link.fragment;
  const identity = await ensurePhoneIdentity(deps, input.identity, operator, site, input.label);
  const key = await importPairingKey(link.fragment.key, false);

  const owner = await deps.relay.machineOwner(machineUid);
  if (owner === null) {
    try {
      await deps.relay.createMachine(machineUid, operator.uid, machineName);
    } catch {
      throw new PairingError(
        "The relay refused this machine. It may already be paired to another account: run `escape-ai bridge pair` again.",
      );
    }
  } else if (owner !== operator.uid) {
    throw new PairingError("This machine is paired to another account.");
  }

  await deps.relay.putPhoneRecord(machineUid, identity.phoneId, await sealPhoneRecord(key, machineUid, identity));

  const machine: PairedMachine = { machineUid, name: machineName, key, pairedAt: deps.now().toISOString() };
  await deps.store.putMachine(machine);
  return machine;
}

/** What the /pair page shows. */
export type PairScreen =
  | { kind: "loading" }
  | { kind: "invalid-link"; message: string }
  | { kind: "sign-in"; machineName: string }
  | { kind: "confirm"; machineName: string; checkCode: string; operator: Operator; needsLabel: boolean }
  | { kind: "pairing"; machineName: string }
  | { kind: "paired"; machineName: string }
  | { kind: "cancelled" }
  | { kind: "error"; message: string; canRetry: boolean };

export type PairProgress =
  | { kind: "idle" }
  | { kind: "pairing" }
  | { kind: "paired"; machineName: string }
  | { kind: "cancelled" }
  | { kind: "failed"; message: string };

export interface PairView {
  /** Undefined while the fragment is being read. */
  link: LinkState | undefined;
  /** Undefined while the sign-in state is unknown. */
  operator: Operator | null | undefined;
  /** Undefined while local state is loading. */
  identity: PhoneIdentity | null | undefined;
  progress: PairProgress;
  /** Set when Firebase or local storage could not start. */
  setupError?: string;
}

/**
 * The /pair page as a pure function of its inputs. A valid link is checked first, then sign-in is asked for (the
 * fragment stays in the URL, sign-in uses a popup), then the name and check code are shown, and pairing happens
 * only when the operator confirms.
 */
export function pairScreen(view: PairView): PairScreen {
  const { progress } = view;
  if (progress.kind === "paired") return { kind: "paired", machineName: progress.machineName };
  if (progress.kind === "cancelled") return { kind: "cancelled" };
  if (view.setupError) return { kind: "error", message: view.setupError, canRetry: false };
  if (view.link === undefined) return { kind: "loading" };
  if (!view.link.ok) return { kind: "invalid-link", message: view.link.message };
  const { link } = view.link;
  const machineName = link.fragment.machineName;
  if (view.operator === undefined) return { kind: "loading" };
  if (view.operator === null) return { kind: "sign-in", machineName };
  if (view.identity === undefined) return { kind: "loading" };
  if (progress.kind === "pairing") return { kind: "pairing", machineName };
  if (progress.kind === "failed") return { kind: "error", message: progress.message, canRetry: true };
  return {
    kind: "confirm",
    machineName,
    checkCode: link.checkCode,
    operator: view.operator,
    needsLabel: view.identity === null,
  };
}

/** A message for the operator from anything pairing throws. */
export function pairingFailureMessage(error: unknown): string {
  if (error instanceof PairingError) return error.message;
  if (error instanceof DOMException && error.name === "NotAllowedError") {
    return "The passkey was cancelled or timed out. Try again.";
  }
  if (error instanceof Error && error.name === "PasskeyError") return `Passkey problem: ${error.message}.`;
  return "Pairing failed. Check your connection and try again.";
}
