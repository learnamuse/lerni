import { useCallback, useEffect, useState } from 'react';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  getCurrentUser,
  onAuthUserChange,
  signInWithEmail,
  signOut as signOutService,
  signUpWithEmail,
} from '../services/auth';
import type { AuthController, AuthUser } from '../types/sync';

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

export function useAuth(): AuthController {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<'confirm_email' | null>(null);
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
          if (nextUser) setNotice(null);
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

  const clearFeedback = useCallback(() => {
    setError(null);
    setNotice(null);
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await signInWithEmail(email, password);
    } catch (err) {
      setError(errorMessage(err, 'Sign-in failed'));
    } finally {
      setBusy(false);
    }
  }, []);

  const signUp = useCallback(async (email: string, password: string) => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const needsConfirmation = await signUpWithEmail(email, password);
      if (needsConfirmation) setNotice('confirm_email');
    } catch (err) {
      setError(errorMessage(err, 'Sign-up failed'));
    } finally {
      setBusy(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await signOutService();
      setUser(null);
    } catch (err) {
      setError(errorMessage(err, 'Sign-out failed'));
    } finally {
      setBusy(false);
    }
  }, []);

  return {
    configured: isSupabaseConfigured,
    loading,
    busy,
    notice,
    user,
    error,
    signIn,
    signUp,
    signOut,
    clearFeedback,
  };
}
