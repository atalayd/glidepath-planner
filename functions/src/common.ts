import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { HttpsError, type CallableRequest } from "firebase-functions/https";

initializeApp();
export const db = getFirestore();

export function requireAuth(request: CallableRequest): string {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Sign in required.");
  }
  return request.auth.uid;
}

export function requireString(value: unknown, field: string, maxLength = 10_000): string {
  if (typeof value !== "string" || value.length === 0 || value.length > maxLength) {
    throw new HttpsError("invalid-argument", `${field} is required (max ${maxLength} chars).`);
  }
  return value;
}

export async function assertMember(uid: string, householdId: string): Promise<void> {
  const snap = await db.doc(`households/${householdId}`).get();
  const memberUids = snap.exists ? (snap.get("memberUids") as string[] | undefined) : undefined;
  if (!Array.isArray(memberUids) || !memberUids.includes(uid)) {
    throw new HttpsError("permission-denied", "Not a member of this household.");
  }
}
