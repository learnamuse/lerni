import { getSupabase, isSupabaseConfigured } from '../lib/supabase';
import type { AuthUser } from '../types/sync';

export function getAuthRedirectUrl(): string {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  return url.href;
}

function mapUser(user: { id: string; email?: string | null } | null): AuthUser | null {
  if (!user) return null;
  return { id: user.id, email: user.email ?? null };
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  if (!isSupabaseConfigured) return null;
  const supabase = await getSupabase();
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return mapUser(data.session?.user ?? null);
}

export async function signInWithEmail(email: string, password: string): Promise<void> {
  const supabase = await getSupabase();
  const { error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) throw error;
}

/** Returns true when Supabase requires email confirmation before a session exists. */
export async function signUpWithEmail(email: string, password: string): Promise<boolean> {
  const supabase = await getSupabase();
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: { emailRedirectTo: getAuthRedirectUrl() },
  });
  if (error) throw error;
  return !data.session;
}

export async function signOut(): Promise<void> {
  const supabase = await getSupabase();
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export async function onAuthUserChange(
  listener: (user: AuthUser | null) => void
): Promise<() => void> {
  const supabase = await getSupabase();
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    listener(mapUser(session?.user ?? null));
  });
  return () => data.subscription.unsubscribe();
}
