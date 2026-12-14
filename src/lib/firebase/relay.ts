import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  type DocumentSnapshot,
  type FieldValue,
} from "firebase/firestore";
import type { UnpairRelay } from "@/lib/machines/unpair";
import type { PairingRelay } from "@/lib/pairing/relay";
import type { AnswerFields, RequestDoc, RequestRelay } from "@/lib/requests/relay";
import { firebaseApp } from "./app";

/**
 * True for Firestore's permission-denied error. Tested by `code`, never `instanceof FirestoreError`: the base
 * FirebaseError constructor resets the prototype of every instance to its own, so a real Firestore error is never an
 * `instanceof FirestoreError`.
 */
export function isPermissionDenied(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "permission-denied";
}

async function readMachineOwner(machineUid: string): Promise<string | null> {
  try {
    const snapshot = await getDoc(doc(getFirestore(firebaseApp()), "machines", machineUid));
    const owner: unknown = snapshot.exists() ? snapshot.get("owner") : null;
    return typeof owner === "string" ? owner : null;
  } catch (error) {
    // The rules deny reading a machine document that doesn't exist or belongs to someone else.
    if (isPermissionDenied(error)) return null;
    throw error;
  }
}

/** PROTOCOL.md "Pairing" step 4 on Firestore: `machines/{m}` and `machines/{m}/phones/{p}`. */
export function firestorePairingRelay(): PairingRelay {
  const db = getFirestore(firebaseApp());
  return {
    machineOwner: readMachineOwner,
    async createMachine(machineUid, owner, name) {
      await setDoc(doc(db, "machines", machineUid), { owner, name, pairedAt: serverTimestamp() });
    },
    async putPhoneRecord(machineUid, phoneId, sealed) {
      await setDoc(doc(db, "machines", machineUid, "phones", phoneId), { sealed, updatedAt: serverTimestamp() });
    },
  };
}

function toDate(value: unknown): Date | null {
  return value instanceof Timestamp ? value.toDate() : null;
}

/** Reads a request document's fields without trusting their types. */
export function toRequestDoc(snapshot: Pick<DocumentSnapshot, "id" | "get">): RequestDoc {
  const sealed: unknown = snapshot.get("sealed");
  return {
    requestId: snapshot.id,
    sealed: typeof sealed === "string" ? sealed : null,
    createdAt: toDate(snapshot.get("createdAt")),
    expiresAt: toDate(snapshot.get("expiresAt")),
    answered: snapshot.get("answer") !== undefined,
  };
}

/**
 * The update PROTOCOL.md "Answers" allows: only the field `answer`, with exactly `decision, phone, authenticatorData,
 * clientDataJSON, signature, answeredAt`, and `answeredAt` the server time.
 */
export function answerUpdate<T>(answer: AnswerFields, serverTime: T) {
  return {
    answer: {
      decision: answer.decision,
      phone: answer.phone,
      authenticatorData: answer.authenticatorData,
      clientDataJSON: answer.clientDataJSON,
      signature: answer.signature,
      answeredAt: serverTime,
    },
  };
}

/** PROTOCOL.md "Requests" and "Answers" on Firestore: `machines/{m}/requests/{r}`. */
export function firestoreRequestRelay(): RequestRelay {
  const db = getFirestore(firebaseApp());
  return {
    async listRequests(machineUid) {
      const snapshot = await getDocs(collection(db, "machines", machineUid, "requests"));
      return snapshot.docs.map(toRequestDoc);
    },
    async getRequest(machineUid, requestId) {
      const snapshot = await getDoc(doc(db, "machines", machineUid, "requests", requestId));
      return snapshot.exists() ? toRequestDoc(snapshot) : null;
    },
    async writeAnswer(machineUid, requestId, answer) {
      await updateDoc(
        doc(db, "machines", machineUid, "requests", requestId),
        answerUpdate<FieldValue>(answer, serverTimestamp()),
      );
    },
  };
}

/** Unpairing on Firestore: deletes `machines/{m}/requests/*`, `machines/{m}/phones/*` and `machines/{m}`. */
export function firestoreUnpairRelay(): UnpairRelay {
  const db = getFirestore(firebaseApp());
  const ids = async (machineUid: string, sub: "requests" | "phones") =>
    (await getDocs(collection(db, "machines", machineUid, sub))).docs.map((d) => d.id);
  return {
    machineOwner: readMachineOwner,
    listRequestIds: (machineUid) => ids(machineUid, "requests"),
    deleteRequest: (machineUid, requestId) => deleteDoc(doc(db, "machines", machineUid, "requests", requestId)),
    listPhoneIds: (machineUid) => ids(machineUid, "phones"),
    deletePhone: (machineUid, phoneId) => deleteDoc(doc(db, "machines", machineUid, "phones", phoneId)),
    deleteMachine: (machineUid) => deleteDoc(doc(db, "machines", machineUid)),
  };
}
