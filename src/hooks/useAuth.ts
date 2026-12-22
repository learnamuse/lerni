import { useCallback, useEffect, useState } from 'react';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  getCurrentUser,
  onAuthUserChange,
  signInWithGoogle,
  signOut as signOutService,
} from '../services/auth';
import type { AuthController, AuthUser } from '../types/sync';

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

export function useAuth(): AuthController {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;

    void (async () => {
      try {
        let receivedEvent = false;
        unsubscribe = await onAuthUserChange((nextUser) => {
          receivedEvent = true;
          if (cancelled) return;
          setUser(nextUser);
          setLoading(false);
          setError(null);
        });
        if (cancelled) {
          unsubscribe();
          return;
        }
        const current = await getCurrentUser();
        if (!cancelled && !receivedEvent) {
          setUser(current);
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setError(errorMessage(err, 'Auth failed to initialize'));
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  const signIn = useCallback(async () => {
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(errorMessage(err, 'Google sign-in failed'));
    }
  }, []);

  const signOut = useCallback(async () => {
    setError(null);
    try {
      await signOutService();
      setUser(null);
    } catch (err) {
      setError(errorMessage(err, 'Sign-out failed'));
    }
  }, []);

  return {
    configured: isSupabaseConfigured,
    loading,
    user,
    error,
    signIn,
    signOut,
  };
}
