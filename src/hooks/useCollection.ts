"use client";

import type { FirestoreDataConverter } from "firebase/firestore";
import { collection, onSnapshot, query } from "firebase/firestore";
import { useEffect, useState } from "react";
import { db } from "@/lib/firebase";

/** Live-subscribes to households/{hid}/{name}; docs validated by the converter. */
export function useCollection<T extends { id: string }>(
  householdId: string | null,
  name: | "debts"
    | "incomes"
    | "expenses"
    | "tags"
    | "planned"
    | "accounts"
    | "snapshots"
    | "checkins",
  dataConverter: FirestoreDataConverter<T>,
): { data: T[]; loading: boolean } {
  const [data, setData] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!householdId) {
      setData([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const ref = collection(db, "households", householdId, name).withConverter(dataConverter);
    return onSnapshot(query(ref), (snapshot) => {
      setData(snapshot.docs.map((d) => d.data()));
      setLoading(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- converters are module singletons
  }, [householdId, name]);

  return { data, loading };
}
