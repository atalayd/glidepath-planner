"use client";

import {
  GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User,
} from "firebase/auth";
import { useEffect, useState } from "react";
import { demoMode, firebaseConfigured, getAppAuth } from "@/lib/firebase";

export type AppUser = Pick<User, "uid" | "displayName" | "email" | "photoURL">;

const demoProfile: AppUser = { uid: "demo", displayName: "Demo", email: null, photoURL: null };

export function useAuth(): { user: AppUser | null; loading: boolean } {
  const [user, setUser] = useState<AppUser | null>(demoMode ? demoProfile : null);
  const [loading, setLoading] = useState(!demoMode && firebaseConfigured);

  useEffect(() => {
    if (demoMode || !firebaseConfigured) return;
    return onAuthStateChanged(getAppAuth(), (next) => {
      setUser(next);
      setLoading(false);
    });
  }, []);

  return { user, loading };
}

export async function signInWithGoogle(): Promise<unknown> {
  return signInWithPopup(getAppAuth(), new GoogleAuthProvider());
}

export async function signOutUser(): Promise<void> {
  return signOut(getAppAuth());
}
