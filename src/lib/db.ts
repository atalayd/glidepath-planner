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
import { appendDemo, editDemoHousehold, editDemoItem } from "@/lib/demo";
import { demoMode, getDatabase } from "@/lib/firebase";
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
  collection(getDatabase(), "households", hid, name);

export async function addItem(
  hid: string,
  name: CollectionName,
  data: DocumentData,
): Promise<unknown> {
  if (demoMode) return appendDemo({ [name]: [data] });
  return addDoc(col(hid, name), { ...data, createdAt: Date.now() });
}

export async function updateItem(
  hid: string,
  name: CollectionName,
  id: string,
  data: DocumentData,
): Promise<void> {
  if (demoMode) return editDemoItem(name, id, data);
  return updateDoc(doc(col(hid, name), id), data);
}

export async function deleteItem(hid: string, name: CollectionName, id: string): Promise<void> {
  if (demoMode) return editDemoItem(name, id, null);
  return deleteDoc(doc(col(hid, name), id));
}

export async function updateHousehold(
  hid: string,
  data: Partial<Omit<Household, "id" | "createdAt" | "memberUids">>,
): Promise<void> {
  if (demoMode) return editDemoHousehold(data);
  return updateDoc(doc(getDatabase(), "households", hid), data);
}

/** Upsert today's net-worth snapshot (doc id = "YYYY-MM-DD", local date). */
export async function writeSnapshot(
  hid: string,
  dayId: string,
  data: { assetsCents: number; liabilitiesCents: number },
): Promise<void> {
  const snapshot = { ...data, createdAt: Date.now() };
  if (demoMode) return editDemoItem("snapshots", dayId, snapshot);
  return setDoc(doc(col(hid, "snapshots"), dayId), snapshot);
}

/** Replace a month's check-in report (doc id = its "YYYY-MM"). */
export async function writeCheckin(
  hid: string,
  checkin: Omit<Checkin, "id" | "createdAt">,
): Promise<void> {
  const report = { ...checkin, createdAt: Date.now() };
  if (demoMode) return editDemoItem("checkins", checkin.month, report);
  return setDoc(doc(col(hid, "checkins"), checkin.month), report);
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
  if (demoMode) return appendDemo(seed);
  const batch = writeBatch(getDatabase());
  const now = Date.now();
  for (const income of seed.incomes) batch.set(doc(col(hid, "incomes")), { ...income, createdAt: now });
  for (const expense of seed.expenses) batch.set(doc(col(hid, "expenses")), { ...expense, createdAt: now });
  for (const debt of seed.debts) batch.set(doc(col(hid, "debts")), { ...debt, createdAt: now });
  await batch.commit();
}
