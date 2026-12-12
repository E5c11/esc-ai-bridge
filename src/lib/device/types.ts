/** This phone's passkey (PROTOCOL.md "Passkeys"): ES256 only. */
export interface PhonePasskey {
  /** b64u credential id. */
  credentialId: string;
  /** b64u SPKI DER public key, from `response.getPublicKey()`. */
  publicKey: string;
  alg: -7;
}

/** The phone's VAPID key pair (ECDSA P-256), in the encodings of the phone record. */
export interface VapidKeyPair {
  /** b64u raw uncompressed P-256 point (65 bytes). */
  publicKey: string;
  /** b64u 32-byte scalar d. */
  privateKey: string;
}

/** A Web Push subscription as the phone record carries it. */
export interface PushSubscriptionRecord {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/** Everything this phone holds once, whichever machines it pairs (PROTOCOL.md "Parties and identities"). */
export interface PhoneIdentity {
  /** 16 random bytes, b64u, chosen by the phone. */
  phoneId: string;
  /** The operator-chosen name for this phone. */
  label: string;
  /** The site host the passkey is bound to. */
  rpId: string;
  /** `https://<site host>`. */
  origin: string;
  passkey: PhonePasskey;
  vapid: VapidKeyPair;
  /** Null until the operator enables notifications. */
  subscription: PushSubscriptionRecord | null;
}

/** A paired machine, with its pairing key `K` as a non-extractable AES-GCM key. */
export interface PairedMachine {
  machineUid: string;
  name: string;
  key: CryptoKey;
  /** ISO 8601, when this phone paired it. */
  pairedAt: string;
}

/** This phone's local state, behind a small interface so pages can be tested with a fake. */
export interface PhoneStore {
  getIdentity(): Promise<PhoneIdentity | null>;
  putIdentity(identity: PhoneIdentity): Promise<void>;
  getMachine(machineUid: string): Promise<PairedMachine | null>;
  listMachines(): Promise<PairedMachine[]>;
  putMachine(machine: PairedMachine): Promise<void>;
  deleteMachine(machineUid: string): Promise<void>;
}
