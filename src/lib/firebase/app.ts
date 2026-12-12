import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { assertFirebaseConfigured, firebaseWebConfig } from "./config";

/** The single Firebase app, created on first use in the browser (never during the static prerender). */
export function firebaseApp(): FirebaseApp {
  if (getApps().length > 0) return getApp();
  assertFirebaseConfigured(firebaseWebConfig);
  return initializeApp(firebaseWebConfig);
}
