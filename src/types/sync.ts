export const SYNC_TABLES = [
  'habits',
  'journal_entries',
  'focus_sessions',
  'space_items',
  'time_tasks',
  'time_logs',
  'day_plans',
  'brain_dump_items',
  'user_settings',
] as const;

export type SyncTable = (typeof SYNC_TABLES)[number];

/** A row snapshot keyed by entity id (user_settings uses id "default"). */
export type SyncSnapshot = Record<string, unknown>;

export interface SyncRow {
  user_id: string;
  id: string;
  data: unknown;
  updated_at: string;
  deleted_at: string | null;
  date?: string | null;
  type?: string | null;
  status?: string | null;
  is_priority?: boolean;
  content?: string | null;
}

export interface SyncMeta {
  /** Last snapshot known to match the server, per table. Missing = never synced. */
  lastSynced: Partial<Record<SyncTable, SyncSnapshot>>;
  /** Highest updated_at seen from the server. */
  cursor: string | null;
  lastSyncedAt: string | null;
}

export interface AuthUser {
  id: string;
  email: string | null;
}

export interface AuthState {
  configured: boolean;
  loading: boolean;
  busy: boolean;
  notice: 'confirm_email' | null;
  user: AuthUser | null;
  error: string | null;
}

export interface AuthController extends AuthState {
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  clearFeedback: () => void;
}

export type SyncPhase = 'disabled' | 'signed_out' | 'idle' | 'syncing' | 'offline' | 'error';

export interface SyncState {
  phase: SyncPhase;
  pending: boolean;
  lastSyncedAt: string | null;
  error: string | null;
  remoteVersion: number;
}

export interface SyncController extends SyncState {
  syncNow: () => Promise<void>;
}
