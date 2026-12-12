import { doc, getDoc, getFirestore, serverTimestamp, setDoc, FirestoreError } from "firebase/firestore";
import type { PairingRelay } from "@/lib/pairing/relay";
import { firebaseApp } from "./app";

/** PROTOCOL.md "Pairing" step 4 on Firestore: `machines/{m}` and `machines/{m}/phones/{p}`. */
export function firestorePairingRelay(): PairingRelay {
  const db = getFirestore(firebaseApp());
  return {
    async machineOwner(machineUid) {
      try {
        const snapshot = await getDoc(doc(db, "machines", machineUid));
        const owner: unknown = snapshot.exists() ? snapshot.get("owner") : null;
        return typeof owner === "string" ? owner : null;
      } catch (error) {
        // The rules deny reading a machine document that doesn't exist or belongs to someone else.
        if (error instanceof FirestoreError && error.code === "permission-denied") return null;
        throw error;
      }
    },
    async createMachine(machineUid, owner, name) {
      await setDoc(doc(db, "machines", machineUid), { owner, name, pairedAt: serverTimestamp() });
    },
    async putPhoneRecord(machineUid, phoneId, sealed) {
      await setDoc(doc(db, "machines", machineUid, "phones", phoneId), { sealed, updatedAt: serverTimestamp() });
    },
  };
}
