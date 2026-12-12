import type { FirebaseOptions } from "firebase/app";

/**
 * The public Firebase web config of the relay project (PROTOCOL.md "Parties and identities"). These values are not
 * secrets: they identify the project to Firebase; access is enforced by firestore.rules. Self-hosters replace them
 * with their own project's web config (Firebase console → Project settings → Your apps → Web app).
 *
 * {@link assertFirebaseConfigured} stops the app with a clear message if a self-hoster leaves a value empty.
 */
export const firebaseWebConfig = {
  apiKey: "AIzaSyA0_HLtjyD44dGU6LkZYJw_rsu5g0_DF4s",
  authDomain: "esc-ai-bridge.firebaseapp.com",
  projectId: "esc-ai-bridge",
  appId: "1:474034973410:web:6995b9714b3200785bccbb",
} as const satisfies FirebaseOptions;

export type FirebaseWebConfig = typeof firebaseWebConfig;

export function missingFirebaseConfig(config: FirebaseOptions = firebaseWebConfig): string[] {
  const required = ["apiKey", "authDomain", "projectId", "appId"] as const;
  return required.filter((name) => !config[name]);
}

export function assertFirebaseConfigured(config: FirebaseOptions = firebaseWebConfig): void {
  const missing = missingFirebaseConfig(config);
  if (missing.length > 0) {
    throw new Error(`Firebase web config is incomplete (missing ${missing.join(", ")} in src/lib/firebase/config.ts)`);
  }
}
