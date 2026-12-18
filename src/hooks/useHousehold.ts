"use client";

import type { User } from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  setDoc,
} from "firebase/firestore";
import { useEffect, useState } from "react";
import { db } from "@/lib/firebase";
import { householdConverter, userProfileSchema, type Household } from "@/lib/schemas";

async function ensureHousehold(user: User): Promise<string> {
  const userRef = doc(db, "users", user.uid);
  const snapshot = await getDoc(userRef);
  if (snapshot.exists()) {
    const profile = userProfileSchema.parse(snapshot.data());
    if (profile.defaultHouseholdId) return profile.defaultHouseholdId;
  }

  const householdRef = doc(collection(db, "households"));
  await setDoc(householdRef, {
    name: "My household",
    memberUids: [user.uid],
    currency: "USD",
    strategy: "deadline-first",
    manualPriority: [],
    extraMonthlyCents: 0,
    createdAt: Date.now(),
  });
  await setDoc(userRef, {
    displayName: user.displayName ?? "",
    defaultHouseholdId: householdRef.id,
  });
  return householdRef.id;
}

export function useHousehold(user: User | null): {
  household: Household | null;
  loading: boolean;
} {
  const [household, setHousehold] = useState<Household | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) {
      setHousehold(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    let unsubscribe: (() => void) | undefined;
    let cancelled = false;

    void ensureHousehold(user).then((householdId) => {
      if (cancelled) return;
      unsubscribe = onSnapshot(
        doc(db, "households", householdId).withConverter(householdConverter),
        (snapshot) => {
          setHousehold(snapshot.data() ?? null);
          setLoading(false);
        },
      );
    });

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [user]);

  return { household, loading };
}
