import { getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getFunctions, httpsCallable, type HttpsCallableOptions } from "firebase/functions";

// Firebase web config is a public identifier set, not a secret — access to
// data is enforced by Firestore security rules, not by hiding these values.
const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? "",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? "",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "",
};

const firebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId && firebaseConfig.appId,
);

// A fresh clone has no Firebase project, so it opens the sample household.
export const demoMode = process.env.NEXT_PUBLIC_DEMO === "true" || !firebaseConfigured;

// Keep Firebase out of static prerendering and the local demo, even if keys are set.
function firebaseApp() {
  if (demoMode) throw new Error("Firebase is unavailable in this build.");
  return getApps()[0] ?? initializeApp(firebaseConfig);
}

export const getAppAuth = () => getAuth(firebaseApp());
export const getDatabase = () => getFirestore(firebaseApp());

export function callable<Request, Response>(name: string, options?: HttpsCallableOptions) {
  return async (request: Request) => {
    const functions = getFunctions(firebaseApp(), "us-central1");
    return httpsCallable<Request, Response>(functions, name, options)(request);
  };
}
