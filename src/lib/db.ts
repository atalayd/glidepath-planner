import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  setDoc,
  updateDoc,
  writeBatch,
  type DocumentData,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import type { Checkin, Debt, Expense, Household, Income } from "@/lib/schemas";

export type CollectionName =
  | "debts"
  | "incomes"
  | "expenses"
  | "tags"
  | "planned"
  | "accounts";

type New<T> = Omit<T, "id" | "createdAt">;

const col = (hid: string, name: CollectionName | "snapshots" | "checkins") =>
  collection(db, "households", hid, name);

export function addItem(
  hid: string,
  name: CollectionName,
  data: DocumentData,
): Promise<unknown> {
  return addDoc(col(hid, name), { ...data, createdAt: Date.now() });
}

export function updateItem(
  hid: string,
  name: CollectionName,
  id: string,
  data: DocumentData,
): Promise<void> {
  return updateDoc(doc(col(hid, name), id), data);
}

export function deleteItem(hid: string, name: CollectionName, id: string): Promise<void> {
  return deleteDoc(doc(col(hid, name), id));
}

export function updateHousehold(
  hid: string,
  data: Partial<Omit<Household, "id" | "createdAt" | "memberUids">>,
): Promise<void> {
  return updateDoc(doc(db, "households", hid), data);
}

/** Upsert today's net-worth snapshot (doc id = "YYYY-MM-DD", local date). */
export function writeSnapshot(
  hid: string,
  dayId: string,
  data: { assetsCents: number; liabilitiesCents: number },
): Promise<void> {
  return setDoc(doc(col(hid, "snapshots"), dayId), { ...data, createdAt: Date.now() });
}

/** Replace a month's check-in report (doc id = its "YYYY-MM"). */
export function writeCheckin(
  hid: string,
  checkin: Omit<Checkin, "id" | "createdAt">,
): Promise<void> {
  return setDoc(doc(col(hid, "checkins"), checkin.month), { ...checkin, createdAt: Date.now() });
}

/** Bulk import used by the seed flow; one atomic batch. */
export async function importSeed(
  hid: string,
  seed: {
    incomes: New<Income>[];
    expenses: New<Expense>[];
    debts: New<Debt>[];
  },
): Promise<void> {
  const batch = writeBatch(db);
  const now = Date.now();
  for (const income of seed.incomes) batch.set(doc(col(hid, "incomes")), { ...income, createdAt: now });
  for (const expense of seed.expenses) batch.set(doc(col(hid, "expenses")), { ...expense, createdAt: now });
  for (const debt of seed.debts) batch.set(doc(col(hid, "debts")), { ...debt, createdAt: now });
  await batch.commit();
}
