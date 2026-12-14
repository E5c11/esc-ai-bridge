import { FirestoreError } from "firebase/firestore";
import { describe, expect, it } from "vitest";
import { isPermissionDenied } from "./relay";

// The SDK's own error class, built the way the SDK builds it (its constructor is private in the typings).
const firestoreError = (code: string, message: string): Error =>
  new (FirestoreError as unknown as new (code: string, message: string) => Error)(code, message);

describe("isPermissionDenied", () => {
  it("recognises the error the Firestore SDK really throws", () => {
    // The SDK's base FirebaseError resets each instance's prototype, so this is not `instanceof FirestoreError`:
    // the reason readMachineOwner must not test the class (a new machine then failed to pair).
    const error = firestoreError("permission-denied", "Missing or insufficient permissions.");
    expect(error instanceof FirestoreError).toBe(false);
    expect(isPermissionDenied(error)).toBe(true);
  });

  it("rejects every other error", () => {
    expect(isPermissionDenied(firestoreError("unavailable", "offline"))).toBe(false);
    expect(isPermissionDenied(new Error("permission-denied"))).toBe(false);
    expect(isPermissionDenied("permission-denied")).toBe(false);
    expect(isPermissionDenied(null)).toBe(false);
  });
});
