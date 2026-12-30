export const APP_VERSION = '0.2.2';

export type EnergyLevel = 'low' | 'medium' | 'high'; // low = 🤏, medium = 👍, high = 💪

export const ENERGY_LEVELS: { id: EnergyLevel; label: string; icon: string; name: string }[] = [
  { id: 'low', label: 'Low', icon: '🤏', name: 'Low Energy' },
  { id: 'medium', label: 'Medium', icon: '👍', name: 'Medium Energy' },
  { id: 'high', label: 'High', icon: '💪', name: 'High Energy' },
];

export type TimeBucket = 'morning' | 'midday' | 'evening' | 'anytime';

export interface Habit {
  id: string;
  title: string;
  timeBucket: TimeBucket;
  time?: string; // Optional HH:mm preferred anchor time (e.g. "08:00")
  durationMinutes?: number; // Optional duration in minutes (e.g. 5, 15, 30)
  activeDays?: number[]; // Optional days of week [0..6] where 0=Sun..6=Sat. Undefined or length 7 means every day.
  energyCost: EnergyLevel;
  iconName?: string;
  color?: string;
  createdAt: string;
  // History is keyed by ISO date YYYY-MM-DD
  completedDates: string[];
  totalCompletions: number;
  unstickTip?: string; // Low barrier fallback prompt
  linkedItemId?: string; // Links habit to a SpaceItem
  isArchived?: boolean;
}

export function isHabitActiveOnDate(habit: Habit, dateStr: string): boolean {
  if (!habit.activeDays || habit.activeDays.length === 0 || habit.activeDays.length === 7) {
    return true;
  }
  const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));
  if (isNaN(y) || isNaN(m) || isNaN(d)) return true;
  const dateObj = new Date(y, m - 1, d);
  return habit.activeDays.includes(dateObj.getDay());
}

export type BujoType = 'task' | 'note' | 'event';
export type BujoStatus = 'open' | 'completed' | 'migrated';

export interface MicroStep {
  id: string;
  title: string;
  completed: boolean;
  durationMinutes: number;
  energyCost: EnergyLevel;
  tip?: string;
}

export type SpaceIconId =
  | 'Briefcase'
  | 'GraduationCap'
  | 'BookOpen'
  | 'Code'
  | 'Palette'
  | 'Heart'
  | 'Home'
  | 'Sprout'
  | 'Globe'
  | 'Lightbulb'
  | 'Wrench'
  | 'Music'
  | 'DollarSign'
  | 'Dumbbell'
  | 'Users'
  | 'Compass';

export interface SpaceItem {
  id: string;
  title: string;
  icon: SpaceIconId;
  color: string;
  createdAt: number;
}

export interface BujoEntry {
  id: string;
  date: string; // YYYY-MM-DD
  time?: string; // Optional HH:mm (e.g., "14:30")
  durationMinutes?: number; // Optional duration in minutes (e.g., 25, 45, 60)
  type: BujoType;
  status: BujoStatus;
  content: string;
  energyCost: EnergyLevel;
  isPriority?: boolean;
  microSteps?: MicroStep[];
  linkedItemId?: string; // Links entry to a SpaceItem
  createdAt: number;
  completedAt?: number;
}

export type FocusTimerMode = 'sprint_5' | 'burst_15' | 'pomodoro_25' | 'deep_45' | 'flowmodoro' | 'custom' | (string & {});

export type AmbientSoundType = 'off' | 'brown' | 'pink' | 'binaural_40hz' | 'rain_hum';

export interface TimeTask {
  id: string;
  spaceId?: string; // Links task to a SpaceItem (optional; undefined = general / no space)
  title: string;
  isCompleted?: boolean;
  createdAt: number;
  estimatedMinutes?: number;
}

export interface TimeTrackerLaunchRequest {
  requestId: number;
  spaceId?: string;
  taskId?: string;
  autoStart?: boolean;
}

export interface TimeLog {
  id: string;
  spaceId?: string; // Links log to a SpaceItem (optional; undefined = general / no space)
  taskId?: string;
  taskTitle?: string;
  description?: string;
  startTime: number; // timestamp in ms
  endTime: number; // timestamp in ms
  durationSeconds: number;
  date: string; // YYYY-MM-DD
  createdAt: number;
}

export interface ActiveTimeTrackerState {
  spaceId?: string;
  taskId?: string;
  taskTitle?: string;
  description?: string;
  startTime: number;
  isRunning: boolean;
}

export interface ActiveFocusTimerState {
  mode: FocusTimerMode;
  customMinutes: number;
  durationSeconds: number;
  secondsRemaining: number;
  secondsElapsed: number;
  isRunning: boolean;
  /** End timestamp for countdown modes; segment start timestamp for flowmodoro. */
  runAnchor?: number;
  taskName: string;
}

export interface FocusSession {
  id: string;
  timestamp: number;
  date: string; // YYYY-MM-DD
  durationSeconds: number;
  mode: FocusTimerMode;
  taskTitle?: string;
  category?: string;
  moodRating?: number; // 1-5
  notes?: string;
}

export type SensoryState = 'balanced' | 'overwhelmed' | 'brain_fog' | 'hyperfocus' | 'low_energy';

export interface BrainDumpItem {
  id: string;
  content: string;
  createdAt: number;
  isProcessed?: boolean;
  isPinned?: boolean;
}

export type NavSection = 'planner' | 'journal' | 'habits' | 'focus' | 'spaces' | 'braindump';
export type ActiveSection = NavSection | 'settings';
export type Language = string;

export const DEFAULT_NAV_ORDER: NavSection[] = [
  'planner',
  'journal',
  'habits',
  'focus',
  'spaces',
  'braindump'
];

export type FocusTab = 'focus' | 'tracker';

export const DEFAULT_FOCUS_TAB_ORDER: FocusTab[] = [
  'focus',
  'tracker',
];

export type AiProvider = 'openrouter' | 'custom';

export const DEFAULT_OPENROUTER_MODEL = 'nvidia/nemotron-3.5-super-vl:free';
export const DEFAULT_CUSTOM_OPENAI_BASE_URL = 'http://localhost:11434/v1';
export const DEFAULT_CUSTOM_OPENAI_MODEL = 'llama3.2';

export interface AiModelPreset {
  id: string;
  name: string;
}

export const OPENROUTER_MODEL_PRESETS: AiModelPreset[] = [
  { id: 'nvidia/nemotron-3.5-super-vl:free', name: 'Nemotron 3.5 Super VL' },
  { id: 'nvidia/nemotron-3.5-lightning:free', name: 'Nemotron 3.5 Lightning' },
  { id: 'google/gemma-4-26b-a4b-it:free', name: 'Gemma 4 26B' },
];

export interface JournalCardFields {
  energy: boolean;
  time: boolean;
  priority: boolean;
  steps: boolean;
  linkedItem: boolean;
}

export interface HabitCardFields {
  energy: boolean;
  time: boolean;
  schedule: boolean;
  stats: boolean;
  linkedItem?: boolean;
}

export interface PlannerCardFields {
  time: boolean;
  duration: boolean;
  energy: boolean;
  blockType: boolean;
}

export const DEFAULT_JOURNAL_CARD_FIELDS: JournalCardFields = {
  energy: true,
  time: true,
  priority: true,
  steps: true,
  linkedItem: true,
};

export const DEFAULT_HABIT_CARD_FIELDS: HabitCardFields = {
  energy: true,
  time: true,
  schedule: true,
  stats: false,
  linkedItem: true,
};

export const DEFAULT_PLANNER_CARD_FIELDS: PlannerCardFields = {
  time: true,
  duration: true,
  energy: true,
  blockType: true,
};

export type SensoryTier = 'calm' | 'playful' | 'minimal';

export interface UserPreferences {
  userName: string;
  language?: Language; // Locale code matching src/locales/index.ts (e.g. 'en', 'fa')
  currentEnergy: EnergyLevel; // 'low' (🤏) | 'medium' (👍) | 'high' (💪)
  sensoryState: SensoryState;
  reduceMotion?: boolean; // Direct in-app Reduce Motion toggle
  hideExtraInfo?: boolean; // Hide helper descriptions, onboarding tips, and guides
  sensoryTier?: SensoryTier; // 'calm' (default) | 'playful' | 'minimal'
  chronotype?: Chronotype; // 'morning' | 'balanced' | 'afternoon' | 'evening'
  ambientSound: AmbientSoundType;
  ambientVolume: number;
  soundAlerts: boolean;
  soundEffectsEnabled: boolean; // Master toggle for all UI audio effects & clicks
  journalCardFields?: JournalCardFields; // Which fields appear collapsed on Journal cards
  habitCardFields?: HabitCardFields; // Which fields appear collapsed on Habit cards
  plannerCardFields?: PlannerCardFields; // Which fields appear collapsed on Planner cards
  navOrder?: NavSection[]; // Custom ordered list of navigation sections
  focusTabOrder?: FocusTab[]; // Custom ordered list of Timer tabs ('focus' and 'tracker')
  theme: 'light' | 'dark';
  accentColor: string; // e.g. '#80D141'
  aiProvider?: AiProvider; // 'openrouter' | 'custom'
  openRouterApiKey?: string; // Custom user-entered OpenRouter API key
  openRouterModel?: string; // Selected OpenRouter model ID
  customOpenAiBaseUrl?: string; // Custom OpenAI-compatible Base URL
  customOpenAiApiKey?: string; // Custom user-entered API key (optional for local)
  customOpenAiModel?: string; // Selected Model ID
  customOpenAiApiVersion?: string; // Optional API version (e.g. for Azure)
  plannerCustomInstructions?: string; // Persistent custom instructions for smart planner
  customFocusPresets?: FocusTimerPreset[]; // User custom focus timer presets
}

export interface FocusTimerPreset {
  id: string;
  label: string;
  minutes: number;
  icon: string;
  desc?: string;
}

export const DEFAULT_FOCUS_PRESETS: FocusTimerPreset[] = [
  { id: 'sprint_5', label: 'Dopamine Sprint', minutes: 5, icon: '⚡', desc: '5 min burst' },
  { id: 'burst_15', label: 'Focus Burst', minutes: 15, icon: '🎯', desc: '15 min micro-task' },
  { id: 'pomodoro_25', label: 'Pomodoro', minutes: 25, icon: '🍅', desc: '25 min focus' },
  { id: 'deep_45', label: 'Deep Immersion', minutes: 45, icon: '🌊', desc: '45 min sustained flow' },
  { id: 'flowmodoro', label: 'Flowmodoro', minutes: 0, icon: '🚀', desc: 'Open hyperfocus count-up' },
  { id: 'custom', label: 'Custom', minutes: 20, icon: '⏱️', desc: 'Set custom duration' },
];

function isPrivateOrLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return false;
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.localhost')
  ) {
    return true;
  }
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1).map(Number);
    if (octets.some((n) => n < 0 || n > 255)) return false;
    const [a, b] = octets;
    if (a === 127 || a === 10) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }
  return false;
}

export function isLocalEndpoint(url?: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return isPrivateOrLocalHostname(parsed.hostname);
  } catch {
    return false;
  }
}

export function isSafeAiEndpointUrl(url?: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) return false;
    if (parsed.protocol === 'https:') return Boolean(parsed.hostname);
    if (parsed.protocol === 'http:') return isPrivateOrLocalHostname(parsed.hostname);
    return false;
  } catch {
    return false;
  }
}

export function hasActiveAiKey(prefs: UserPreferences): boolean {
  const provider: AiProvider = prefs.aiProvider === 'custom' ? 'custom' : 'openrouter';
  if (provider === 'custom') {
    const baseUrl = prefs.customOpenAiBaseUrl?.trim() || (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_OPENAI_COMPATIBLE_BASE_URL : '') || '';
    const key = prefs.customOpenAiApiKey?.trim() || (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_OPENAI_COMPATIBLE_API_KEY : '') || '';
    if (!isSafeAiEndpointUrl(baseUrl)) {
      return false;
    }
    if (isLocalEndpoint(baseUrl)) {
      // Local endpoints like Ollama or LM Studio don't require API keys
      return true;
    }
    return Boolean(key);
  }
  return Boolean(prefs.openRouterApiKey && prefs.openRouterApiKey.trim() !== '');
}

export type Chronotype = 'morning' | 'afternoon' | 'evening' | 'balanced';
export type PlanningPace = 'gentle' | 'balanced' | 'intensive';
export type SchedulingConstraint = 'all_priority' | 'all_tasks' | 'balanced';

export interface ScheduleBlock {
  id: string;
  startTime: string; // HH:mm format, e.g. "09:00"
  endTime: string; // HH:mm format, e.g. "09:45"
  title: string;
  type: 'task' | 'event' | 'break' | 'habit' | 'micro_reset';
  energyDemand: EnergyLevel;
  durationMinutes: number;
  bujoEntryId?: string;
  executiveRationale: string;
  microStarterSteps: string[];
  isBreak?: boolean;
  completed?: boolean;
}

export interface DayPlan {
  date: string; // YYYY-MM-DD
  summary: string;
  predictedEnergyRhythm: {
    morning: EnergyLevel;
    afternoon: EnergyLevel;
    evening: EnergyLevel;
    rhythmNote: string;
  };
  scheduleBlocks: ScheduleBlock[];
  pacingAdvice: string[];
  totalFocusMinutes: number;
  totalBreakMinutes: number;
  createdAt: number;
}
