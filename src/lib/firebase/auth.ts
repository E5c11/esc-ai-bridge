import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import { firebaseApp } from "./app";

/** The signed-in operator, as far as the rest of the app needs to know. */
export interface Operator {
  uid: string;
  email: string | null;
  displayName: string | null;
}

/** Google sign-in, behind a small interface so pages can be tested with a fake. */
export interface AuthGateway {
  /** Calls `listener` with the current operator (or null) now and on every change; returns an unsubscribe. */
  watch(listener: (operator: Operator | null) => void): () => void;
  signInWithGoogle(): Promise<void>;
  signOut(): Promise<void>;
}

const GOOGLE = "google.com";

/** Only a Google session counts as the phone: firestore.rules require `sign_in_provider == 'google.com'`. */
function toOperator(user: User | null): Operator | null {
  if (!user || !user.providerData.some((p) => p.providerId === GOOGLE)) return null;
  return { uid: user.uid, email: user.email, displayName: user.displayName };
}

export function firebaseAuthGateway(): AuthGateway {
  const auth = getAuth(firebaseApp());
  return {
    watch: (listener) => onAuthStateChanged(auth, (user) => listener(toOperator(user))),
    // A popup keeps this page, and with it the pairing fragment, in place; a redirect would navigate away.
    signInWithGoogle: async () => {
      await signInWithPopup(auth, new GoogleAuthProvider());
    },
    signOut: () => signOut(auth),
  };
}
