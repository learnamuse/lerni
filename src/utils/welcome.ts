import { STORAGE_KEYS } from './storage';

export function hasSeenWelcome(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEYS.WELCOME_SEEN) === '1';
  } catch {
    return false;
  }
}

export function markWelcomeSeen(): void {
  try {
    localStorage.setItem(STORAGE_KEYS.WELCOME_SEEN, '1');
  } catch {
    // Storage unavailable: the welcome stays dismissed for this session only.
  }
}
