import { APP_VERSION, Habit, BujoEntry, FocusSession, UserPreferences, BrainDumpItem, EnergyLevel, DEFAULT_NAV_ORDER, NavSection, DayPlan, Chronotype, TimeTask, TimeLog, ActiveTimeTrackerState, ActiveFocusTimerState, FocusTab, DEFAULT_FOCUS_TAB_ORDER, DEFAULT_JOURNAL_CARD_FIELDS, DEFAULT_HABIT_CARD_FIELDS, DEFAULT_PLANNER_CARD_FIELDS, DEFAULT_OPENROUTER_MODEL, SpaceItem, SpaceIconId, SensoryTier, SensoryState, AmbientSoundType, FocusTimerPreset, DEFAULT_FOCUS_PRESETS, SchedulingConstraint, isSafeAiEndpointUrl } from '../types';
import { isValidSpaceIconId, DEFAULT_SPACE_COLOR } from '../components/Spaces/spaceIcons';
import { sanitizeHexColor, DEFAULT_ACCENT_COLOR } from './themeColors';
import { DEFAULT_LOCALE, isSupportedLocale } from '../locales';

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const VALID_SCHEDULING_CONSTRAINTS = new Set<SchedulingConstraint>([
  'all_priority',
  'all_tasks',
  'balanced',
]);

export interface PlannerConfig {
  dayStartTime: string;
  dayEndTime: string;
  includeBacklog: boolean;
  includeStarterSteps: boolean;
  schedulingConstraint: SchedulingConstraint;
  oneTimeInstructions: string;
}

const DEFAULT_PLANNER_CONFIG: PlannerConfig = {
  dayStartTime: '09:00',
  dayEndTime: '18:00',
  includeBacklog: true,
  includeStarterSteps: false,
  schedulingConstraint: 'all_priority',
  oneTimeInstructions: '',
};

function sanitizePlannerConfig(raw: unknown): PlannerConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_PLANNER_CONFIG };
  }
  const obj = raw as Record<string, unknown>;
  const dayStartTime =
    typeof obj.dayStartTime === 'string' && TIME_HHMM_REGEX.test(obj.dayStartTime)
      ? obj.dayStartTime
      : DEFAULT_PLANNER_CONFIG.dayStartTime;
  const dayEndTime =
    typeof obj.dayEndTime === 'string' && TIME_HHMM_REGEX.test(obj.dayEndTime)
      ? obj.dayEndTime
      : DEFAULT_PLANNER_CONFIG.dayEndTime;
  const includeBacklog =
    typeof obj.includeBacklog === 'boolean'
      ? obj.includeBacklog
      : DEFAULT_PLANNER_CONFIG.includeBacklog;
  const includeStarterSteps =
    typeof obj.includeStarterSteps === 'boolean'
      ? obj.includeStarterSteps
      : DEFAULT_PLANNER_CONFIG.includeStarterSteps;
  const schedulingConstraint =
    typeof obj.schedulingConstraint === 'string' &&
    VALID_SCHEDULING_CONSTRAINTS.has(obj.schedulingConstraint as SchedulingConstraint)
      ? (obj.schedulingConstraint as SchedulingConstraint)
      : DEFAULT_PLANNER_CONFIG.schedulingConstraint;

  const oneTimeInstructions =
    typeof obj.oneTimeInstructions === 'string'
      ? obj.oneTimeInstructions
      : DEFAULT_PLANNER_CONFIG.oneTimeInstructions;

  return {
    dayStartTime,
    dayEndTime,
    includeBacklog,
    includeStarterSteps,
    schedulingConstraint,
    oneTimeInstructions,
  };
}

function stripDangerousKeys<T>(input: T): T {
  if (Array.isArray(input)) {
    return input.map((item) => stripDangerousKeys(item)) as unknown as T;
  }
  if (input !== null && typeof input === 'object') {
    const cleanObj: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      if (DANGEROUS_KEYS.has(key)) continue;
      cleanObj[key] = stripDangerousKeys(value);
    }
    return cleanObj as T;
  }
  return input;
}

function isValidDateKey(val: unknown): val is string {
  return typeof val === 'string' && DATE_KEY_REGEX.test(val.trim());
}

export const getTodayDateString = (): string => {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const getPastDateString = (daysAgo: number): string => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const normalizeEnergy = (val: any): EnergyLevel => {
  if (val === 'low' || val === 'medium' || val === 'high') return val;
  if (val === 1 || val === '1') return 'low';
  if (val === 2 || val === '2') return 'medium';
  if (val === 3 || val === '3') return 'high';
  return 'medium';
};

const stripLegacyHabitFields = (habit: Habit & { streakCount?: unknown }): Habit => {
  const { streakCount: _legacyStreak, ...rest } = habit;
  return rest;
};

const DEFAULT_HABITS: Habit[] = [
  {
    id: 'habit-1',
    title: 'Morning Water & Gentle Sip',
    timeBucket: 'morning',
    time: '08:00',
    durationMinutes: 5,
    energyCost: 'low',
    iconName: 'Droplets',
    color: '#80D141', // Lerni Green
    createdAt: getPastDateString(10),
    completedDates: [getPastDateString(3), getPastDateString(2), getPastDateString(1)],
    totalCompletions: 8,
    unstickTip: 'Just take 1 single sip. You do not have to finish the whole glass.'
  },
  {
    id: 'habit-2',
    title: '30-Second Sun & Sky Gaze',
    timeBucket: 'morning',
    time: '08:15',
    durationMinutes: 5,
    energyCost: 'low',
    iconName: 'Sun',
    color: '#fbbf24', // Amber
    createdAt: getPastDateString(7),
    completedDates: [getPastDateString(2), getPastDateString(1)],
    totalCompletions: 5,
    unstickTip: 'Look out any window for just 3 breaths.'
  },
  {
    id: 'habit-3',
    title: 'Midday Shoulder & Jaw Un-clench',
    timeBucket: 'midday',
    time: '12:30',
    durationMinutes: 5,
    energyCost: 'low',
    iconName: 'Smile',
    color: '#4ade80', // Emerald
    createdAt: getPastDateString(5),
    completedDates: [getPastDateString(1)],
    totalCompletions: 4,
    unstickTip: 'Drop shoulders down away from your ears, take 1 deep exhale.'
  },
  {
    id: 'habit-4',
    title: '2-Minute Surface Rescue',
    timeBucket: 'evening',
    time: '21:00',
    durationMinutes: 10,
    energyCost: 'low',
    iconName: 'Sparkles',
    color: '#80D141', // Lerni Green
    createdAt: getPastDateString(6),
    completedDates: [getPastDateString(2), getPastDateString(1)],
    totalCompletions: 6,
    unstickTip: 'Pick up only 1 trash wrapper or 1 mug. Stop right after.'
  }
];

const DEFAULT_BUJO: BujoEntry[] = [
  {
    id: 'bujo-1',
    date: getTodayDateString(),
    type: 'task',
    status: 'open',
    content: 'Send reply to schedule dental cleaning',
    energyCost: 'low',
    isPriority: true,
    createdAt: Date.now() - 3600000 * 4,
    microSteps: [
      { id: 'ms-1', title: 'Open email app or tab', completed: true, durationMinutes: 1, energyCost: 'low', tip: 'Just open it, do not read other emails.' },
      { id: 'ms-2', title: 'Find dentist email and click Reply', completed: false, durationMinutes: 2, energyCost: 'low', tip: 'Use a 1-sentence template: "Tuesday at 10am works for me, thank you!"' },
      { id: 'ms-3', title: 'Hit Send and close the tab', completed: false, durationMinutes: 1, energyCost: 'low', tip: 'Dopamine win unlocked.' }
    ]
  },
  {
    id: 'bujo-2',
    date: getTodayDateString(),
    time: '15:00',
    durationMinutes: 45,
    type: 'event',
    status: 'open',
    content: 'Focus sprint with body double',
    energyCost: 'low',
    linkedItemId: 'space-work-1',
    createdAt: Date.now() - 3600000 * 3
  },
  {
    id: 'bujo-3',
    date: getTodayDateString(),
    type: 'note',
    status: 'open',
    content: 'Brown noise in Focus Tracker made writing feel 50% easier today!',
    energyCost: 'low',
    createdAt: Date.now() - 3600000 * 2
  },
  {
    id: 'bujo-4',
    date: getTodayDateString(),
    type: 'task',
    status: 'open',
    content: 'Put clean laundry from dryer into basket',
    energyCost: 'medium',
    isPriority: false,
    createdAt: Date.now() - 3600000 * 1
  }
];

const DEFAULT_BRAIN_DUMP: BrainDumpItem[] = [
  {
    id: 'bd-1',
    content: 'Need to research noise-canceling foam tips for earplugs',
    createdAt: Date.now() - 7200000,
    isProcessed: false,
    isPinned: true
  },
  {
    id: 'bd-2',
    content: 'Did I remember to turn off the oven before leaving earlier? (Yes, verified!)',
    createdAt: Date.now() - 5400000,
    isProcessed: true,
  },
  {
    id: 'bd-3',
    content: 'Book recommendation from friend: "How to Keep House While Drowning"',
    createdAt: Date.now() - 3600000,
    isProcessed: false,
  },
  {
    id: 'bd-4',
    content: 'Check tire pressure next time at gas station',
    createdAt: Date.now() - 1800000,
    isProcessed: false,
  }
];

const DEFAULT_FOCUS_SESSIONS: FocusSession[] = [
  {
    id: 'fs-1',
    timestamp: Date.now() - 86400000,
    date: getPastDateString(1),
    durationSeconds: 1500, // 25 min
    mode: 'pomodoro_25',
    taskTitle: 'Organize study notes',
    category: 'Study',
    moodRating: 4,
    notes: 'Used brown noise, got into the groove nicely.'
  },
  {
    id: 'fs-2',
    timestamp: Date.now() - 86400000 * 2,
    date: getPastDateString(2),
    durationSeconds: 900, // 15 min
    mode: 'burst_15',
    taskTitle: 'Email inbox triage',
    category: 'Admin',
    moodRating: 3
  }
];

const DEFAULT_TIME_TASKS: TimeTask[] = [
  {
    id: 'ttask-1',
    spaceId: 'space-work-1',
    title: 'Core App Development & Logic',
    isCompleted: false,
    estimatedMinutes: 60,
    createdAt: Date.now() - 86400000 * 5,
  },
  {
    id: 'ttask-2',
    spaceId: 'space-work-1',
    title: 'Writing Documentation & Architecture',
    isCompleted: false,
    estimatedMinutes: 30,
    createdAt: Date.now() - 86400000 * 4,
  },
  {
    id: 'ttask-3',
    spaceId: 'space-study-1',
    title: 'Read ADHD executive function paper',
    isCompleted: false,
    estimatedMinutes: 25,
    createdAt: Date.now() - 86400000 * 3,
  },
  {
    id: 'ttask-4',
    spaceId: 'space-work-2',
    title: 'Visual UI Mockups & Color System',
    isCompleted: false,
    estimatedMinutes: 45,
    createdAt: Date.now() - 86400000 * 2,
  },
  {
    id: 'ttask-5',
    spaceId: 'space-study-2',
    title: 'Practice graph traversal problems',
    isCompleted: false,
    estimatedMinutes: 30,
    createdAt: Date.now() - 86400000 * 1,
  },
];

const DEFAULT_TIME_LOGS: TimeLog[] = [
  {
    id: 'tlog-1',
    spaceId: 'space-work-1',
    taskId: 'ttask-1',
    taskTitle: 'Core App Development & Logic',
    description: 'Refined time tracking components and storage',
    startTime: Date.now() - 3600000 * 3,
    endTime: Date.now() - 3600000 * 2.25,
    durationSeconds: 45 * 60,
    date: getTodayDateString(),
    createdAt: Date.now() - 3600000 * 2.25,
  },
  {
    id: 'tlog-2',
    spaceId: 'space-study-1',
    taskId: 'ttask-3',
    taskTitle: 'Read ADHD executive function paper',
    description: 'Literature review on cognitive momentum',
    startTime: Date.now() - 3600000 * 5,
    endTime: Date.now() - 3600000 * 4.5,
    durationSeconds: 30 * 60,
    date: getTodayDateString(),
    createdAt: Date.now() - 3600000 * 4.5,
  }
];

const DEFAULT_SPACE_ITEMS: SpaceItem[] = [
  {
    id: 'space-study-1',
    title: 'Cognitive Psychology',
    icon: 'GraduationCap',
    color: '#3B82F6',
    createdAt: Date.now() - 86400000 * 6,
  },
  {
    id: 'space-study-2',
    title: 'Algorithms & Data Structures',
    icon: 'Code',
    color: '#8B5CF6',
    createdAt: Date.now() - 86400000 * 5,
  },
  {
    id: 'space-work-1',
    title: 'Product Engineering',
    icon: 'Briefcase',
    color: '#80D141',
    createdAt: Date.now() - 86400000 * 4,
  },
  {
    id: 'space-work-2',
    title: 'Client Website Refresh',
    icon: 'Palette',
    color: '#F59E0B',
    createdAt: Date.now() - 86400000 * 3,
  },
];

export const normalizeSpaceItem = (raw: any): SpaceItem | null => {
  if (!raw || typeof raw !== 'object' || typeof raw.title !== 'string') {
    return null;
  }
  const cleanTitle = raw.title.trim();
  if (!cleanTitle) return null;

  let icon: SpaceIconId = 'Compass';
  if (isValidSpaceIconId(raw.icon)) {
    icon = raw.icon;
  } else if (raw.space === 'study') {
    icon = 'GraduationCap';
  } else if (raw.space === 'work') {
    icon = 'Briefcase';
  }

  const color =
    typeof raw.color === 'string' && raw.color.trim()
      ? raw.color.trim()
      : raw.space === 'study'
      ? '#3B82F6'
      : DEFAULT_SPACE_COLOR;

  return {
    id:
      typeof raw.id === 'string' && raw.id.trim()
        ? raw.id.trim()
        : `space-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: cleanTitle,
    icon,
    color,
    createdAt: typeof raw.createdAt === 'number' && !Number.isNaN(raw.createdAt) ? raw.createdAt : Date.now(),
  };
};

const mapLegacyProjectIconToSpaceIcon = (iconName?: string): SpaceIconId => {
  if (isValidSpaceIconId(iconName)) return iconName;
  switch (iconName) {
    case 'Zap':
      return 'Lightbulb';
    case 'Heart':
      return 'Heart';
    case 'Coffee':
      return 'Sprout';
    case 'CheckSquare':
    case 'Layers':
    case 'Folder':
      return 'Compass';
    default:
      return 'Briefcase';
  }
};

const LEGACY_PROJECT_DEFAULT_IDS = new Set(['proj-1', 'proj-2', 'proj-3', 'proj-4']);
const LEGACY_TASK_DEFAULT_IDS = new Set(['ptask-1', 'ptask-2', 'ptask-3', 'ptask-4', 'ptask-5']);

const mergeLegacyProjectsIntoSpacesData = ({
  baseSpaces,
  legacyProjects,
  legacyProjectTasks,
  existingTimeTasks,
  rawLogs,
  rawActiveTracker,
}: {
  baseSpaces: SpaceItem[];
  legacyProjects: any[];
  legacyProjectTasks: any[];
  existingTimeTasks?: TimeTask[];
  rawLogs?: any[];
  rawActiveTracker?: any;
}) => {
  const mergedSpaces: SpaceItem[] = [...baseSpaces];
  const spaceById = new Map<string, SpaceItem>();
  const spaceIdByLowerTitle = new Map<string, string>();
  for (const sp of mergedSpaces) {
    spaceById.set(sp.id, sp);
    spaceIdByLowerTitle.set(sp.title.trim().toLowerCase(), sp.id);
  }

  const projectToSpaceId = new Map<string, string>();

  for (const proj of legacyProjects) {
    if (!proj || typeof proj !== 'object' || typeof proj.id !== 'string' || typeof proj.name !== 'string') {
      continue;
    }
    const cleanName = proj.name.trim();
    if (!cleanName) continue;

    if (typeof proj.linkedItemId === 'string' && spaceById.has(proj.linkedItemId.trim())) {
      projectToSpaceId.set(proj.id, proj.linkedItemId.trim());
      continue;
    }

    const titleKey = cleanName.toLowerCase();
    const matchedByTitle = spaceIdByLowerTitle.get(titleKey);
    if (matchedByTitle) {
      projectToSpaceId.set(proj.id, matchedByTitle);
      continue;
    }

    // Map untouched legacy starter projects cleanly to starter Spaces when available
    if (LEGACY_PROJECT_DEFAULT_IDS.has(proj.id)) {
      if (proj.id === 'proj-1' && spaceById.has('space-work-1')) {
        projectToSpaceId.set(proj.id, 'space-work-1');
        continue;
      }
      if (proj.id === 'proj-2' && spaceById.has('space-study-1')) {
        projectToSpaceId.set(proj.id, 'space-study-1');
        continue;
      }
      if (proj.id === 'proj-3' && spaceById.has('space-work-2')) {
        projectToSpaceId.set(proj.id, 'space-work-2');
        continue;
      }
      if (proj.id === 'proj-4' && spaceById.has('space-study-2')) {
        projectToSpaceId.set(proj.id, 'space-study-2');
        continue;
      }
    }

    const candidateId = spaceById.has(proj.id) ? `space-${proj.id}` : proj.id;
    const newSpace: SpaceItem = {
      id: candidateId,
      title: cleanName,
      icon: mapLegacyProjectIconToSpaceIcon(proj.iconName),
      color: sanitizeHexColor(proj.color, DEFAULT_SPACE_COLOR),
      createdAt:
        typeof proj.createdAt === 'number' && !Number.isNaN(proj.createdAt)
          ? proj.createdAt
          : Date.now(),
    };
    mergedSpaces.push(newSpace);
    spaceById.set(newSpace.id, newSpace);
    spaceIdByLowerTitle.set(titleKey, newSpace.id);
    projectToSpaceId.set(proj.id, newSpace.id);
  }

  const mergedTasks: TimeTask[] = existingTimeTasks ? [...existingTimeTasks] : [];
  const seenTaskIds = new Set(mergedTasks.map((tk) => tk.id));
  const taskToSpaceId = new Map<string, string>();
  for (const tk of mergedTasks) {
    if (tk.spaceId) taskToSpaceId.set(tk.id, tk.spaceId);
  }

  for (const pt of legacyProjectTasks) {
    if (!pt || typeof pt !== 'object' || typeof pt.id !== 'string' || typeof pt.title !== 'string') {
      continue;
    }
    const cleanTitle = pt.title.trim();
    if (!cleanTitle || seenTaskIds.has(pt.id)) continue;

    let resolvedSpaceId: string | undefined;
    if (typeof pt.linkedItemId === 'string' && spaceById.has(pt.linkedItemId.trim())) {
      resolvedSpaceId = pt.linkedItemId.trim();
    } else if (typeof pt.projectId === 'string' && projectToSpaceId.has(pt.projectId)) {
      resolvedSpaceId = projectToSpaceId.get(pt.projectId);
    } else if (typeof pt.projectId === 'string' && spaceById.has(pt.projectId)) {
      resolvedSpaceId = pt.projectId;
    } else if (LEGACY_TASK_DEFAULT_IDS.has(pt.id)) {
      if ((pt.id === 'ptask-1' || pt.id === 'ptask-2') && spaceById.has('space-work-1')) {
        resolvedSpaceId = 'space-work-1';
      } else if (pt.id === 'ptask-3' && spaceById.has('space-study-1')) {
        resolvedSpaceId = 'space-study-1';
      } else if (pt.id === 'ptask-4' && spaceById.has('space-work-2')) {
        resolvedSpaceId = 'space-work-2';
      } else if (pt.id === 'ptask-5' && spaceById.has('space-study-2')) {
        resolvedSpaceId = 'space-study-2';
      }
    }

    const migratedTask: TimeTask = {
      id: pt.id,
      spaceId: resolvedSpaceId,
      title: cleanTitle,
      isCompleted: typeof pt.isCompleted === 'boolean' ? pt.isCompleted : undefined,
      estimatedMinutes:
        typeof pt.estimatedMinutes === 'number' && Number.isFinite(pt.estimatedMinutes)
          ? pt.estimatedMinutes
          : undefined,
      createdAt:
        typeof pt.createdAt === 'number' && !Number.isNaN(pt.createdAt)
          ? pt.createdAt
          : Date.now(),
    };
    mergedTasks.push(migratedTask);
    seenTaskIds.add(migratedTask.id);
    if (resolvedSpaceId) taskToSpaceId.set(migratedTask.id, resolvedSpaceId);
  }

  const migratedLogs: TimeLog[] | undefined = Array.isArray(rawLogs)
    ? rawLogs
        .filter((l: any) => l && typeof l === 'object' && typeof l.id === 'string' && typeof l.durationSeconds === 'number')
        .map((l: any) => {
          let resolvedSpaceId: string | undefined;
          if (typeof l.spaceId === 'string' && spaceById.has(l.spaceId.trim())) {
            resolvedSpaceId = l.spaceId.trim();
          } else if (typeof l.taskId === 'string' && taskToSpaceId.has(l.taskId)) {
            resolvedSpaceId = taskToSpaceId.get(l.taskId);
          } else if (typeof l.projectId === 'string' && projectToSpaceId.has(l.projectId)) {
            resolvedSpaceId = projectToSpaceId.get(l.projectId);
          } else if (typeof l.projectId === 'string' && spaceById.has(l.projectId)) {
            resolvedSpaceId = l.projectId;
          }
          return {
            id: l.id,
            spaceId: resolvedSpaceId,
            taskId: typeof l.taskId === 'string' ? l.taskId : undefined,
            taskTitle: typeof l.taskTitle === 'string' ? l.taskTitle : undefined,
            description: typeof l.description === 'string' ? l.description : undefined,
            startTime: typeof l.startTime === 'number' ? l.startTime : Date.now(),
            endTime: typeof l.endTime === 'number' ? l.endTime : Date.now(),
            durationSeconds: l.durationSeconds,
            date: typeof l.date === 'string' ? l.date : getTodayDateString(),
            createdAt: typeof l.createdAt === 'number' ? l.createdAt : Date.now(),
          };
        })
    : undefined;

  let migratedActiveTracker: ActiveTimeTrackerState | null | undefined;
  if (rawActiveTracker && typeof rawActiveTracker === 'object' && !Array.isArray(rawActiveTracker)) {
    let resolvedSpaceId: string | undefined;
    if (typeof rawActiveTracker.spaceId === 'string' && spaceById.has(rawActiveTracker.spaceId.trim())) {
      resolvedSpaceId = rawActiveTracker.spaceId.trim();
    } else if (typeof rawActiveTracker.taskId === 'string' && taskToSpaceId.has(rawActiveTracker.taskId)) {
      resolvedSpaceId = taskToSpaceId.get(rawActiveTracker.taskId);
    } else if (typeof rawActiveTracker.projectId === 'string' && projectToSpaceId.has(rawActiveTracker.projectId)) {
      resolvedSpaceId = projectToSpaceId.get(rawActiveTracker.projectId);
    }
    migratedActiveTracker = {
      spaceId: resolvedSpaceId,
      taskId: typeof rawActiveTracker.taskId === 'string' ? rawActiveTracker.taskId : undefined,
      taskTitle: typeof rawActiveTracker.taskTitle === 'string' ? rawActiveTracker.taskTitle : undefined,
      description: typeof rawActiveTracker.description === 'string' ? rawActiveTracker.description : undefined,
      startTime: typeof rawActiveTracker.startTime === 'number' ? rawActiveTracker.startTime : Date.now(),
      isRunning: Boolean(rawActiveTracker.isRunning),
    };
  }

  return {
    spaces: mergedSpaces,
    timeTasks: mergedTasks,
    timeLogs: migratedLogs,
    activeTracker: migratedActiveTracker,
  };
};

const DEFAULT_PREFERENCES: UserPreferences = {
  userName: 'Friend',
  language: 'en',
  currentEnergy: 'medium',
  sensoryState: 'balanced',
  reduceMotion: false,
  hideExtraInfo: false,
  sensoryTier: 'calm',
  chronotype: 'balanced',
  ambientSound: 'off',
  ambientVolume: 0.4,
  soundAlerts: true,
  soundEffectsEnabled: true,
  journalCardFields: DEFAULT_JOURNAL_CARD_FIELDS,
  habitCardFields: DEFAULT_HABIT_CARD_FIELDS,
  plannerCardFields: DEFAULT_PLANNER_CARD_FIELDS,
  navOrder: DEFAULT_NAV_ORDER,
  focusTabOrder: DEFAULT_FOCUS_TAB_ORDER,
  theme: 'dark',
  accentColor: '#80D141',
  aiProvider: 'openrouter',
  openRouterApiKey: '',
  openRouterModel: DEFAULT_OPENROUTER_MODEL,
  customOpenAiBaseUrl: (typeof import.meta !== 'undefined' && import.meta.env?.VITE_OPENAI_COMPATIBLE_BASE_URL) || 'http://localhost:11434/v1',
  customOpenAiApiKey: '',
  customOpenAiModel: (typeof import.meta !== 'undefined' && import.meta.env?.VITE_OPENAI_COMPATIBLE_MODEL) || 'llama3.2',
  customOpenAiApiVersion: (typeof import.meta !== 'undefined' && import.meta.env?.VITE_OPENAI_COMPATIBLE_API_VERSION) || '',
  plannerCustomInstructions: '',
};

function sanitizePreferences(rawInput: unknown): UserPreferences {
  const parsed: Record<string, any> =
    rawInput && typeof rawInput === 'object' && !Array.isArray(rawInput)
      ? (rawInput as Record<string, any>)
      : {};

  const currentEnergy: EnergyLevel = parsed.currentEnergy
    ? normalizeEnergy(parsed.currentEnergy)
    : parsed.currentSpoons
    ? (parsed.currentSpoons <= 2 ? 'low' : parsed.currentSpoons <= 4 ? 'medium' : 'high')
    : DEFAULT_PREFERENCES.currentEnergy;

  const validSensoryStates: SensoryState[] = ['balanced', 'overwhelmed', 'brain_fog', 'hyperfocus', 'low_energy'];
  const sensoryState: SensoryState = validSensoryStates.includes(parsed.sensoryState)
    ? parsed.sensoryState
    : DEFAULT_PREFERENCES.sensoryState;

  const validChronotypes: Chronotype[] = ['morning', 'balanced', 'afternoon', 'evening'];
  const chronotype: Chronotype = validChronotypes.includes(parsed.chronotype)
    ? parsed.chronotype
    : DEFAULT_PREFERENCES.chronotype!;

  const validSensoryTiers: SensoryTier[] = ['calm', 'playful', 'minimal'];
  const sensoryTier: SensoryTier = validSensoryTiers.includes(parsed.sensoryTier)
    ? parsed.sensoryTier
    : DEFAULT_PREFERENCES.sensoryTier!;

  const validAmbientSounds: AmbientSoundType[] = ['off', 'brown', 'pink', 'binaural_40hz', 'rain_hum'];
  const ambientSound: AmbientSoundType = validAmbientSounds.includes(parsed.ambientSound)
    ? parsed.ambientSound
    : DEFAULT_PREFERENCES.ambientSound;

  const ambientVolume =
    typeof parsed.ambientVolume === 'number' && Number.isFinite(parsed.ambientVolume)
      ? Math.max(0, Math.min(1, parsed.ambientVolume))
      : DEFAULT_PREFERENCES.ambientVolume;

  let navOrder: NavSection[] = DEFAULT_NAV_ORDER;
  if (Array.isArray(parsed.navOrder) && parsed.navOrder.length > 0) {
    const mappedItems = parsed.navOrder
      .map((item: any) => (item === 'work' || item === 'study' ? 'spaces' : item))
      .filter((item: any): item is NavSection => DEFAULT_NAV_ORDER.includes(item));
    const uniqueSet = new Set<NavSection>(mappedItems);
    DEFAULT_NAV_ORDER.forEach((def) => uniqueSet.add(def));
    navOrder = Array.from(uniqueSet);
  }

  let focusTabOrder: FocusTab[] = DEFAULT_FOCUS_TAB_ORDER;
  if (Array.isArray(parsed.focusTabOrder) && parsed.focusTabOrder.length > 0) {
    const validTabs = parsed.focusTabOrder.filter((item: any): item is FocusTab =>
      DEFAULT_FOCUS_TAB_ORDER.includes(item)
    );
    const uniqueSet = new Set<FocusTab>(validTabs);
    DEFAULT_FOCUS_TAB_ORDER.forEach((def) => uniqueSet.add(def));
    focusTabOrder = Array.from(uniqueSet);
  }

  const rawJournalFields =
    parsed.journalCardFields && typeof parsed.journalCardFields === 'object' ? parsed.journalCardFields : {};
  const rawHabitFields =
    parsed.habitCardFields && typeof parsed.habitCardFields === 'object' ? parsed.habitCardFields : {};
  const rawPlannerFields =
    parsed.plannerCardFields && typeof parsed.plannerCardFields === 'object' ? parsed.plannerCardFields : {};

  let customFocusPresets: FocusTimerPreset[] | undefined;
  if (Array.isArray(parsed.customFocusPresets)) {
    const sanitizedPresets = parsed.customFocusPresets
      .filter((p: any) => p && typeof p === 'object' && typeof p.id === 'string' && typeof p.label === 'string')
      .slice(0, 30)
      .map((p: any) => ({
        id: String(p.id).slice(0, 64),
        label: String(p.label).slice(0, 80),
        minutes: typeof p.minutes === 'number' && Number.isFinite(p.minutes) ? Math.max(0, Math.min(360, p.minutes)) : 25,
        icon: typeof p.icon === 'string' ? p.icon.slice(0, 16) : '⏱️',
        desc: typeof p.desc === 'string' ? p.desc.slice(0, 120) : undefined,
      }));
    if (sanitizedPresets.length > 0) {
      customFocusPresets = sanitizedPresets;
    } else if (parsed.customFocusPresets.length === 0) {
      customFocusPresets = DEFAULT_FOCUS_PRESETS;
    }
  }

  const rawBaseUrl = typeof parsed.customOpenAiBaseUrl === 'string' ? parsed.customOpenAiBaseUrl.trim() : '';
  const safeBaseUrl =
    rawBaseUrl === ''
      ? ''
      : isSafeAiEndpointUrl(rawBaseUrl)
      ? rawBaseUrl
      : DEFAULT_PREFERENCES.customOpenAiBaseUrl || '';

  return {
    userName:
      typeof parsed.userName === 'string' && parsed.userName.trim()
        ? parsed.userName.trim().slice(0, 80)
        : DEFAULT_PREFERENCES.userName,
    language: isSupportedLocale(parsed.language) ? parsed.language : DEFAULT_LOCALE,
    currentEnergy,
    sensoryState,
    reduceMotion: parsed.reduceMotion === true,
    hideExtraInfo: parsed.hideExtraInfo === true,
    sensoryTier,
    chronotype,
    ambientSound,
    ambientVolume,
    soundAlerts: parsed.soundAlerts !== undefined ? Boolean(parsed.soundAlerts) : DEFAULT_PREFERENCES.soundAlerts,
    soundEffectsEnabled:
      parsed.soundEffectsEnabled !== undefined
        ? Boolean(parsed.soundEffectsEnabled)
        : DEFAULT_PREFERENCES.soundEffectsEnabled,
    journalCardFields: {
      energy: typeof rawJournalFields.energy === 'boolean' ? rawJournalFields.energy : DEFAULT_JOURNAL_CARD_FIELDS.energy,
      time: typeof rawJournalFields.time === 'boolean' ? rawJournalFields.time : DEFAULT_JOURNAL_CARD_FIELDS.time,
      priority: typeof rawJournalFields.priority === 'boolean' ? rawJournalFields.priority : DEFAULT_JOURNAL_CARD_FIELDS.priority,
      steps: typeof rawJournalFields.steps === 'boolean' ? rawJournalFields.steps : DEFAULT_JOURNAL_CARD_FIELDS.steps,
      linkedItem: typeof rawJournalFields.linkedItem === 'boolean' ? rawJournalFields.linkedItem : DEFAULT_JOURNAL_CARD_FIELDS.linkedItem,
    },
    habitCardFields: {
      energy: typeof rawHabitFields.energy === 'boolean' ? rawHabitFields.energy : DEFAULT_HABIT_CARD_FIELDS.energy,
      time: typeof rawHabitFields.time === 'boolean' ? rawHabitFields.time : DEFAULT_HABIT_CARD_FIELDS.time,
      schedule: typeof rawHabitFields.schedule === 'boolean' ? rawHabitFields.schedule : DEFAULT_HABIT_CARD_FIELDS.schedule,
      stats: typeof rawHabitFields.stats === 'boolean' ? rawHabitFields.stats : DEFAULT_HABIT_CARD_FIELDS.stats,
      linkedItem: typeof rawHabitFields.linkedItem === 'boolean' ? rawHabitFields.linkedItem : DEFAULT_HABIT_CARD_FIELDS.linkedItem,
    },
    plannerCardFields: {
      time: typeof rawPlannerFields.time === 'boolean' ? rawPlannerFields.time : DEFAULT_PLANNER_CARD_FIELDS.time,
      duration: typeof rawPlannerFields.duration === 'boolean' ? rawPlannerFields.duration : DEFAULT_PLANNER_CARD_FIELDS.duration,
      energy: typeof rawPlannerFields.energy === 'boolean' ? rawPlannerFields.energy : DEFAULT_PLANNER_CARD_FIELDS.energy,
      blockType: typeof rawPlannerFields.blockType === 'boolean' ? rawPlannerFields.blockType : DEFAULT_PLANNER_CARD_FIELDS.blockType,
    },
    navOrder,
    focusTabOrder,
    theme: parsed.theme === 'light' ? 'light' : 'dark',
    accentColor: sanitizeHexColor(parsed.accentColor, DEFAULT_ACCENT_COLOR),
    aiProvider: parsed.aiProvider === 'custom' ? 'custom' : 'openrouter',
    openRouterApiKey: typeof parsed.openRouterApiKey === 'string' ? parsed.openRouterApiKey.trim().slice(0, 512) : '',
    openRouterModel:
      typeof parsed.openRouterModel === 'string' && parsed.openRouterModel.trim()
        ? parsed.openRouterModel.trim().slice(0, 128)
        : DEFAULT_OPENROUTER_MODEL,
    customOpenAiBaseUrl: safeBaseUrl,
    customOpenAiApiKey: typeof parsed.customOpenAiApiKey === 'string' ? parsed.customOpenAiApiKey.trim().slice(0, 512) : '',
    customOpenAiModel:
      typeof parsed.customOpenAiModel === 'string'
        ? parsed.customOpenAiModel.trim().slice(0, 128)
        : DEFAULT_PREFERENCES.customOpenAiModel,
    customOpenAiApiVersion:
      typeof parsed.customOpenAiApiVersion === 'string'
        ? parsed.customOpenAiApiVersion.trim().slice(0, 64)
        : '',
    plannerCustomInstructions:
      typeof parsed.plannerCustomInstructions === 'string'
        ? parsed.plannerCustomInstructions.slice(0, 4000)
        : '',
    customFocusPresets,
  };
}

export type SyncableStorageCollection =
  | 'habits'
  | 'journal_entries'
  | 'focus_sessions'
  | 'space_items'
  | 'time_tasks'
  | 'time_logs'
  | 'day_plans'
  | 'brain_dump_items'
  | 'user_settings';

const storageChangeListeners = new Set<(collection: SyncableStorageCollection) => void>();
let storageNotificationDepth = 0;

export function subscribeStorageChanges(
  listener: (collection: SyncableStorageCollection) => void
): () => void {
  storageChangeListeners.add(listener);
  return () => storageChangeListeners.delete(listener);
}

/** Used by the sync layer while applying remote rows so it does not echo them back. */
export function runWithoutStorageNotifications<T>(fn: () => T): T {
  storageNotificationDepth += 1;
  try {
    return fn();
  } finally {
    storageNotificationDepth -= 1;
  }
}

function notifyStorageChange(collection: SyncableStorageCollection) {
  if (storageNotificationDepth > 0) return;
  storageChangeListeners.forEach((listener) => {
    try {
      listener(collection);
    } catch (e) {
      console.error('Storage change listener failed:', e);
    }
  });
}

export const STORAGE_KEYS = {
  HABITS: 'lerni_habits_v1',
  BUJO: 'lerni_bujo_v1',
  BRAIN_DUMP: 'lerni_braindump_v1',
  FOCUS: 'lerni_focus_v1',
  PREFS: 'lerni_prefs_v1',
  PLANS: 'lerni_day_plans_v1',
  PROJECTS: 'lerni_projects_v1',
  PROJECT_TASKS: 'lerni_project_tasks_v1',
  TIME_TASKS: 'lerni_time_tasks_v1',
  PROJECTS_MERGED: 'lerni_projects_merged_v1',
  TIME_LOGS: 'lerni_time_logs_v1',
  ACTIVE_TRACKER: 'lerni_active_tracker_v1',
  ACTIVE_FOCUS_TIMER: 'lerni_active_focus_timer_v1',
  PLANNER_CONFIG: 'lerni_planner_config_v1',
  SPACE_ITEMS: 'lerni_space_items_v1',
  WELCOME_SEEN: 'lerni_welcome_seen_v1',
};

let legacyMergeChecked = false;
const ensureLegacyProjectsMerged = () => {
  if (legacyMergeChecked) return;
  legacyMergeChecked = true;
  try {
    if (localStorage.getItem(STORAGE_KEYS.PROJECTS_MERGED) === '1') return;

    const rawProjects = localStorage.getItem(STORAGE_KEYS.PROJECTS);
    const rawProjectTasks = localStorage.getItem(STORAGE_KEYS.PROJECT_TASKS);
    const rawTimeTasks = localStorage.getItem(STORAGE_KEYS.TIME_TASKS);

    if (!rawProjects && !rawProjectTasks) {
      localStorage.setItem(STORAGE_KEYS.PROJECTS_MERGED, '1');
      return;
    }

    const rawSpaces = localStorage.getItem(STORAGE_KEYS.SPACE_ITEMS);
    const baseSpaces: SpaceItem[] = rawSpaces
      ? (JSON.parse(rawSpaces) || []).map(normalizeSpaceItem).filter((s: SpaceItem | null): s is SpaceItem => s !== null)
      : DEFAULT_SPACE_ITEMS;
    const legacyProjects = rawProjects ? JSON.parse(rawProjects) : [];
    const legacyProjectTasks = rawProjectTasks ? JSON.parse(rawProjectTasks) : [];
    const existingTimeTasks: TimeTask[] = rawTimeTasks ? JSON.parse(rawTimeTasks) : [];
    const rawLogsStr = localStorage.getItem(STORAGE_KEYS.TIME_LOGS);
    const rawLogs = rawLogsStr ? JSON.parse(rawLogsStr) : undefined;
    const rawActiveStr = localStorage.getItem(STORAGE_KEYS.ACTIVE_TRACKER);
    const rawActive = rawActiveStr ? JSON.parse(rawActiveStr) : undefined;

    const result = mergeLegacyProjectsIntoSpacesData({
      baseSpaces,
      legacyProjects: Array.isArray(legacyProjects) ? legacyProjects : [],
      legacyProjectTasks: Array.isArray(legacyProjectTasks) ? legacyProjectTasks : [],
      existingTimeTasks: Array.isArray(existingTimeTasks) ? existingTimeTasks : [],
      rawLogs: Array.isArray(rawLogs) ? rawLogs : undefined,
      rawActiveTracker: rawActive,
    });

    localStorage.setItem(STORAGE_KEYS.SPACE_ITEMS, JSON.stringify(result.spaces));
    localStorage.setItem(STORAGE_KEYS.TIME_TASKS, JSON.stringify(result.timeTasks));
    if (result.timeLogs) {
      localStorage.setItem(STORAGE_KEYS.TIME_LOGS, JSON.stringify(result.timeLogs));
    }
    if (result.activeTracker) {
      localStorage.setItem(STORAGE_KEYS.ACTIVE_TRACKER, JSON.stringify(result.activeTracker));
    }
    localStorage.removeItem(STORAGE_KEYS.PROJECTS);
    localStorage.removeItem(STORAGE_KEYS.PROJECT_TASKS);
    localStorage.setItem(STORAGE_KEYS.PROJECTS_MERGED, '1');
  } catch (e) {
    console.error('Failed migrating legacy projects into spaces:', e);
  }
};

export const storage = {
  getHabits: (): Habit[] => {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.HABITS) || localStorage.getItem('kinetic_habits_v1');
      if (!data) return DEFAULT_HABITS;
      const parsed: any[] = JSON.parse(data);
      if (!Array.isArray(parsed)) return DEFAULT_HABITS;
      return parsed
        .filter((h) => h && typeof h === 'object')
        .map((h) => ({
          ...stripLegacyHabitFields(h),
          // Guard fields that UI code dereferences directly (e.g. completedDates.includes)
          completedDates: Array.isArray(h.completedDates) ? h.completedDates : [],
          totalCompletions: typeof h.totalCompletions === 'number' ? h.totalCompletions : 0,
          energyCost: normalizeEnergy(h.energyCost || h.spoonCost),
        }));
    } catch {
      return DEFAULT_HABITS;
    }
  },
  saveHabits: (habits: Habit[]) => {
    try {
      localStorage.setItem(STORAGE_KEYS.HABITS, JSON.stringify(habits.map(stripLegacyHabitFields)));
      notifyStorageChange('habits');
    } catch (e) {
      console.error(e);
    }
  },

  getBujoEntries: (): BujoEntry[] => {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.BUJO) || localStorage.getItem('kinetic_bujo_v1');
      if (!data) return DEFAULT_BUJO;
      const parsed: any[] = JSON.parse(data);
      if (!Array.isArray(parsed)) return DEFAULT_BUJO;
      return parsed.filter((e) => e && typeof e === 'object').map(({ category: _c, tags: _t, ...e }) => ({
        ...e,
        energyCost: normalizeEnergy(e.energyCost || e.spoonCost),
        microSteps: Array.isArray(e.microSteps)
          ? e.microSteps
              .filter((s: any) => s && typeof s === 'object')
              .map((s: any) => ({
                ...s,
                energyCost: normalizeEnergy(s.energyCost || s.spoonCost),
              }))
          : [],
      }));
    } catch {
      return DEFAULT_BUJO;
    }
  },
  saveBujoEntries: (entries: BujoEntry[]) => {
    try {
      localStorage.setItem(STORAGE_KEYS.BUJO, JSON.stringify(entries));
      notifyStorageChange('journal_entries');
    } catch (e) {
      console.error(e);
    }
  },

  getBrainDump: (): BrainDumpItem[] => {
    return storage.getBrainDumpItems();
  },
  getBrainDumpItems: (): BrainDumpItem[] => {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.BRAIN_DUMP);
      if (!data) return DEFAULT_BRAIN_DUMP;
      const parsed: any[] = JSON.parse(data);
      if (!Array.isArray(parsed)) return DEFAULT_BRAIN_DUMP;
      return parsed.filter((item) => item && typeof item === 'object').map((item) => ({
        ...item,
        energyEstimate: item.energyEstimate
          ? normalizeEnergy(item.energyEstimate)
          : item.spoonEstimate
          ? normalizeEnergy(item.spoonEstimate)
          : undefined,
      }));
    } catch {
      return DEFAULT_BRAIN_DUMP;
    }
  },
  saveBrainDump: (items: BrainDumpItem[]) => {
    storage.saveBrainDumpItems(items);
  },
  saveBrainDumpItems: (items: BrainDumpItem[]) => {
    try {
      localStorage.setItem(STORAGE_KEYS.BRAIN_DUMP, JSON.stringify(items));
      notifyStorageChange('brain_dump_items');
    } catch (e) {
      console.error(e);
    }
  },

  getFocusSessions: (): FocusSession[] => {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.FOCUS) || localStorage.getItem('kinetic_focus_v1');
      if (!data) return DEFAULT_FOCUS_SESSIONS;
      const parsed = JSON.parse(data);
      return Array.isArray(parsed) ? parsed.filter((s) => s && typeof s === 'object') : DEFAULT_FOCUS_SESSIONS;
    } catch {
      return DEFAULT_FOCUS_SESSIONS;
    }
  },
  saveFocusSessions: (sessions: FocusSession[]) => {
    try {
      localStorage.setItem(STORAGE_KEYS.FOCUS, JSON.stringify(sessions));
      notifyStorageChange('focus_sessions');
    } catch (e) {
      console.error(e);
    }
  },

  getPreferences: (): UserPreferences => {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.PREFS) || localStorage.getItem('kinetic_prefs_v1');
      if (!data) return DEFAULT_PREFERENCES;
      const parsed = stripDangerousKeys(JSON.parse(data));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return DEFAULT_PREFERENCES;
      }
      return sanitizePreferences(parsed);
    } catch {
      return DEFAULT_PREFERENCES;
    }
  },
  savePreferences: (prefs: UserPreferences) => {
    try {
      const safe = sanitizePreferences(stripDangerousKeys(prefs));
      localStorage.setItem(STORAGE_KEYS.PREFS, JSON.stringify(safe));
      notifyStorageChange('user_settings');
    } catch (e) {
      console.error(e);
    }
  },

  getDayPlans: (): Record<string, DayPlan> => {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.PLANS);
      if (!data) return {};
      const parsed = stripDangerousKeys(JSON.parse(data));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      const safePlans: Record<string, DayPlan> = {};
      for (const [key, val] of Object.entries(parsed)) {
        if (isValidDateKey(key) && val && typeof val === 'object' && !Array.isArray(val)) {
          safePlans[key] = val as DayPlan;
        }
      }
      return safePlans;
    } catch {
      return {};
    }
  },

  getDayPlan: (dateStr: string): DayPlan | null => {
    try {
      if (!isValidDateKey(dateStr)) return null;
      const plans = storage.getDayPlans();
      return Object.prototype.hasOwnProperty.call(plans, dateStr) ? plans[dateStr] : null;
    } catch {
      return null;
    }
  },

  saveDayPlan: (plan: DayPlan) => {
    try {
      if (!plan || !isValidDateKey(plan.date)) return;
      const plans = storage.getDayPlans();
      plans[plan.date] = stripDangerousKeys(plan);
      localStorage.setItem(STORAGE_KEYS.PLANS, JSON.stringify(plans));
      notifyStorageChange('day_plans');
    } catch (e) {
      console.error("Failed to save day plan:", e);
    }
  },

  deleteDayPlan: (dateStr: string) => {
    try {
      if (!isValidDateKey(dateStr)) return;
      const plans = storage.getDayPlans();
      delete plans[dateStr];
      localStorage.setItem(STORAGE_KEYS.PLANS, JSON.stringify(plans));
      notifyStorageChange('day_plans');
    } catch (e) {
      console.error("Failed to delete day plan:", e);
    }
  },

  getTimeTasks: (): TimeTask[] => {
    ensureLegacyProjectsMerged();
    try {
      const data = localStorage.getItem(STORAGE_KEYS.TIME_TASKS);
      if (!data) return DEFAULT_TIME_TASKS;
      const parsed: any[] = JSON.parse(data);
      if (!Array.isArray(parsed)) return DEFAULT_TIME_TASKS;
      return parsed
        .filter((t) => t && typeof t === 'object' && typeof t.id === 'string' && typeof t.title === 'string')
        .map((t) => ({
          id: t.id,
          spaceId: typeof t.spaceId === 'string' && t.spaceId.trim() ? t.spaceId.trim() : undefined,
          title: t.title,
          isCompleted: typeof t.isCompleted === 'boolean' ? t.isCompleted : undefined,
          estimatedMinutes: typeof t.estimatedMinutes === 'number' ? t.estimatedMinutes : undefined,
          createdAt: typeof t.createdAt === 'number' ? t.createdAt : Date.now(),
        }));
    } catch {
      return DEFAULT_TIME_TASKS;
    }
  },

  saveTimeTasks: (tasks: TimeTask[]) => {
    try {
      localStorage.setItem(STORAGE_KEYS.TIME_TASKS, JSON.stringify(tasks));
      notifyStorageChange('time_tasks');
    } catch (e) {
      console.error("Failed to save time tasks:", e);
    }
  },

  getTimeLogs: (): TimeLog[] => {
    ensureLegacyProjectsMerged();
    try {
      const data = localStorage.getItem(STORAGE_KEYS.TIME_LOGS);
      if (!data) return DEFAULT_TIME_LOGS;
      const parsed: any[] = JSON.parse(data);
      if (!Array.isArray(parsed)) return DEFAULT_TIME_LOGS;
      return parsed
        .filter((l) => l && typeof l === 'object' && typeof l.id === 'string' && typeof l.durationSeconds === 'number')
        .map((l) => ({
          id: l.id,
          spaceId: typeof l.spaceId === 'string' && l.spaceId.trim() ? l.spaceId.trim() : undefined,
          taskId: typeof l.taskId === 'string' ? l.taskId : undefined,
          taskTitle: typeof l.taskTitle === 'string' ? l.taskTitle : undefined,
          description: typeof l.description === 'string' ? l.description : undefined,
          startTime: typeof l.startTime === 'number' ? l.startTime : Date.now(),
          endTime: typeof l.endTime === 'number' ? l.endTime : Date.now(),
          durationSeconds: l.durationSeconds,
          date: typeof l.date === 'string' ? l.date : getTodayDateString(),
          createdAt: typeof l.createdAt === 'number' ? l.createdAt : Date.now(),
        }));
    } catch {
      return DEFAULT_TIME_LOGS;
    }
  },

  saveTimeLogs: (logs: TimeLog[]) => {
    try {
      localStorage.setItem(STORAGE_KEYS.TIME_LOGS, JSON.stringify(logs));
      notifyStorageChange('time_logs');
    } catch (e) {
      console.error("Failed to save time logs:", e);
    }
  },

  getActiveTimeTracker: (): ActiveTimeTrackerState | null => {
    ensureLegacyProjectsMerged();
    try {
      const data = localStorage.getItem(STORAGE_KEYS.ACTIVE_TRACKER);
      return data ? JSON.parse(data) : null;
    } catch {
      return null;
    }
  },

  saveActiveTimeTracker: (state: ActiveTimeTrackerState | null) => {
    try {
      if (state) {
        localStorage.setItem(STORAGE_KEYS.ACTIVE_TRACKER, JSON.stringify(state));
      } else {
        localStorage.removeItem(STORAGE_KEYS.ACTIVE_TRACKER);
      }
    } catch (e) {
      console.error("Failed to save active tracker:", e);
    }
  },

  getActiveFocusTimer: (): ActiveFocusTimerState | null => {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.ACTIVE_FOCUS_TIMER);
      if (!data) return null;
      const raw = JSON.parse(data);
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
      if (typeof raw.mode !== 'string' || !raw.mode) return null;
      const toNonNegative = (val: unknown, fallback: number): number =>
        typeof val === 'number' && Number.isFinite(val) ? Math.max(0, val) : fallback;
      const durationSeconds = toNonNegative(raw.durationSeconds, 5 * 60);
      const runAnchor =
        typeof raw.runAnchor === 'number' && Number.isFinite(raw.runAnchor) ? raw.runAnchor : undefined;
      return {
        mode: raw.mode,
        customMinutes: toNonNegative(raw.customMinutes, 20),
        durationSeconds,
        secondsRemaining: Math.min(durationSeconds, toNonNegative(raw.secondsRemaining, durationSeconds)),
        secondsElapsed: toNonNegative(raw.secondsElapsed, 0),
        isRunning: Boolean(raw.isRunning) && runAnchor !== undefined,
        runAnchor,
        taskName: typeof raw.taskName === 'string' ? raw.taskName : '',
      };
    } catch {
      return null;
    }
  },

  saveActiveFocusTimer: (state: ActiveFocusTimerState | null) => {
    try {
      if (state) {
        localStorage.setItem(STORAGE_KEYS.ACTIVE_FOCUS_TIMER, JSON.stringify(state));
      } else {
        localStorage.removeItem(STORAGE_KEYS.ACTIVE_FOCUS_TIMER);
      }
    } catch (e) {
      console.error("Failed to save active focus timer:", e);
    }
  },

  getPlannerConfig: (): PlannerConfig => {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.PLANNER_CONFIG);
      if (!data) return { ...DEFAULT_PLANNER_CONFIG };
      return sanitizePlannerConfig(JSON.parse(data));
    } catch {
      return { ...DEFAULT_PLANNER_CONFIG };
    }
  },

  savePlannerConfig: (config: PlannerConfig) => {
    try {
      const clean = sanitizePlannerConfig(config);
      localStorage.setItem(STORAGE_KEYS.PLANNER_CONFIG, JSON.stringify(clean));
    } catch (e) {
      console.error("Failed to save planner config:", e);
    }
  },

  getSpaceItems: (): SpaceItem[] => {
    ensureLegacyProjectsMerged();
    try {
      const data = localStorage.getItem(STORAGE_KEYS.SPACE_ITEMS);
      if (!data) return DEFAULT_SPACE_ITEMS;
      const parsed: any[] = JSON.parse(data);
      if (!Array.isArray(parsed)) return DEFAULT_SPACE_ITEMS;
      return parsed
        .map(normalizeSpaceItem)
        .filter((item): item is SpaceItem => item !== null);
    } catch {
      return DEFAULT_SPACE_ITEMS;
    }
  },

  saveSpaceItems: (items: SpaceItem[]) => {
    try {
      localStorage.setItem(STORAGE_KEYS.SPACE_ITEMS, JSON.stringify(items));
      notifyStorageChange('space_items');
    } catch (e) {
      console.error("Failed to save space items:", e);
    }
  },

  exportAllData: () => {
    const currentPrefs = storage.getPreferences();
    // Never include sensitive API credentials in exported backups or clipboard dumps
    const redactedPrefs: UserPreferences = {
      ...currentPrefs,
      openRouterApiKey: '',
      customOpenAiApiKey: '',
    };
    return JSON.stringify({
      habits: storage.getHabits(),
      bujo: storage.getBujoEntries(),
      brainDump: storage.getBrainDump(),
      focusSessions: storage.getFocusSessions(),
      timeTasks: storage.getTimeTasks(),
      timeLogs: storage.getTimeLogs(),
      spaceItems: storage.getSpaceItems(),
      dayPlans: storage.getDayPlans(),
      prefs: redactedPrefs,
      appVersion: APP_VERSION,
      exportedAt: new Date().toISOString()
    }, null, 2);
  },

  importAllData: (jsonStr: string): boolean => {
    try {
      if (typeof jsonStr !== 'string' || !jsonStr.trim() || jsonStr.length > MAX_IMPORT_BYTES) {
        return false;
      }
      const parsed = stripDangerousKeys(JSON.parse(jsonStr));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return false;
      }
      const recognizedKeys = [
        'habits',
        'bujo',
        'brainDump',
        'focusSessions',
        'projects',
        'projectTasks',
        'timeTasks',
        'timeLogs',
        'spaceItems',
        'dayPlans',
        'prefs',
      ];
      if (!recognizedKeys.some((k) => Object.prototype.hasOwnProperty.call(parsed, k))) {
        return false;
      }

      if (Array.isArray(parsed.habits)) {
        const cleanHabits = parsed.habits
          .filter((h: any) => h && typeof h === 'object' && typeof h.id === 'string' && typeof h.title === 'string')
          .slice(0, 500)
          .map((h: any) => ({
            ...stripLegacyHabitFields(h),
            completedDates: Array.isArray(h.completedDates) ? h.completedDates : [],
            totalCompletions: typeof h.totalCompletions === 'number' ? h.totalCompletions : 0,
            color: sanitizeHexColor(h.color, DEFAULT_ACCENT_COLOR),
            energyCost: normalizeEnergy(h.energyCost || h.spoonCost),
          }));
        storage.saveHabits(cleanHabits);
      }
      if (Array.isArray(parsed.bujo)) {
        const cleanBujo = parsed.bujo
          .filter((e: any) => e && typeof e === 'object' && typeof e.id === 'string' && typeof e.content === 'string')
          .slice(0, 5000)
          .map((e: any) => ({
            ...e,
            energyCost: normalizeEnergy(e.energyCost || e.spoonCost),
          }));
        storage.saveBujoEntries(cleanBujo);
      }
      if (Array.isArray(parsed.brainDump)) {
        const cleanBrainDump = parsed.brainDump
          .filter((item: any) => item && typeof item === 'object' && typeof item.id === 'string' && typeof item.content === 'string')
          .slice(0, 2000);
        storage.saveBrainDump(cleanBrainDump);
      }
      if (Array.isArray(parsed.focusSessions)) {
        const cleanSessions = parsed.focusSessions
          .filter((s: any) => s && typeof s === 'object' && typeof s.id === 'string' && typeof s.durationSeconds === 'number')
          .slice(0, 5000);
        storage.saveFocusSessions(cleanSessions);
      }

      let importedSpaces: SpaceItem[] = Array.isArray(parsed.spaceItems)
        ? parsed.spaceItems
            .slice(0, 500)
            .map(normalizeSpaceItem)
            .filter((item: SpaceItem | null): item is SpaceItem => item !== null)
            .map((item: SpaceItem) => ({
              ...item,
              color: sanitizeHexColor(item.color, DEFAULT_SPACE_COLOR),
            }))
        : storage.getSpaceItems();

      let importedTimeTasks: TimeTask[] = Array.isArray(parsed.timeTasks)
        ? parsed.timeTasks
            .filter((t: any) => t && typeof t === 'object' && typeof t.id === 'string' && typeof t.title === 'string')
            .slice(0, 2000)
            .map((t: any) => ({
              id: t.id,
              spaceId: typeof t.spaceId === 'string' && t.spaceId.trim() ? t.spaceId.trim() : undefined,
              title: t.title,
              isCompleted: typeof t.isCompleted === 'boolean' ? t.isCompleted : undefined,
              estimatedMinutes: typeof t.estimatedMinutes === 'number' ? t.estimatedMinutes : undefined,
              createdAt: typeof t.createdAt === 'number' ? t.createdAt : Date.now(),
            }))
        : [];

      let importedLogs: any[] | undefined = Array.isArray(parsed.timeLogs)
        ? parsed.timeLogs
            .filter((l: any) => l && typeof l === 'object' && typeof l.id === 'string' && typeof l.durationSeconds === 'number')
            .slice(0, 10000)
        : undefined;

      // Support importing older backups that still have `projects` / `projectTasks`
      if (Array.isArray(parsed.projects) || Array.isArray(parsed.projectTasks)) {
        const merged = mergeLegacyProjectsIntoSpacesData({
          baseSpaces: importedSpaces,
          legacyProjects: Array.isArray(parsed.projects) ? parsed.projects.slice(0, 500) : [],
          legacyProjectTasks: Array.isArray(parsed.projectTasks) ? parsed.projectTasks.slice(0, 2000) : [],
          existingTimeTasks: importedTimeTasks,
          rawLogs: importedLogs,
        });
        importedSpaces = merged.spaces;
        importedTimeTasks = merged.timeTasks;
        importedLogs = merged.timeLogs;
      }

      if (Array.isArray(parsed.spaceItems) || Array.isArray(parsed.projects)) {
        storage.saveSpaceItems(importedSpaces);
      }
      if (Array.isArray(parsed.timeTasks) || Array.isArray(parsed.projects) || Array.isArray(parsed.projectTasks)) {
        storage.saveTimeTasks(importedTimeTasks);
      }
      if (importedLogs) {
        storage.saveTimeLogs(importedLogs);
      }
      if (parsed.prefs && typeof parsed.prefs === 'object' && !Array.isArray(parsed.prefs)) {
        const currentPrefs = storage.getPreferences();
        const sanitizedImported = sanitizePreferences(parsed.prefs);
        // Never allow an imported backup file to overwrite device API keys or redirect AI endpoints
        storage.savePreferences({
          ...sanitizedImported,
          aiProvider: currentPrefs.aiProvider,
          openRouterApiKey: currentPrefs.openRouterApiKey,
          openRouterModel: currentPrefs.openRouterModel,
          customOpenAiBaseUrl: currentPrefs.customOpenAiBaseUrl,
          customOpenAiApiKey: currentPrefs.customOpenAiApiKey,
          customOpenAiModel: currentPrefs.customOpenAiModel,
          customOpenAiApiVersion: currentPrefs.customOpenAiApiVersion,
        });
      }
      if (parsed.dayPlans && typeof parsed.dayPlans === 'object' && !Array.isArray(parsed.dayPlans)) {
        const safePlans: Record<string, DayPlan> = {};
        const entries = Object.entries(parsed.dayPlans as Record<string, unknown>).slice(0, 365);
        for (const [key, val] of entries) {
          if (
            isValidDateKey(key) &&
            val &&
            typeof val === 'object' &&
            !Array.isArray(val) &&
            Array.isArray((val as DayPlan).scheduleBlocks)
          ) {
            const cleanPlan = stripDangerousKeys(val as DayPlan);
            safePlans[key] = { ...cleanPlan, date: key };
          }
        }
        localStorage.setItem(STORAGE_KEYS.PLANS, JSON.stringify(safePlans));
        notifyStorageChange('day_plans');
      }
      localStorage.setItem(STORAGE_KEYS.PROJECTS_MERGED, '1');
      localStorage.removeItem(STORAGE_KEYS.PROJECTS);
      localStorage.removeItem(STORAGE_KEYS.PROJECT_TASKS);
      legacyMergeChecked = true;
      return true;
    } catch (e) {
      console.error("Failed import:", e);
      return false;
    }
  },

  cleanAllPredefinedData: () => {
    storage.saveHabits([]);
    storage.saveBujoEntries([]);
    storage.saveBrainDumpItems([]);
    storage.saveFocusSessions([]);
    storage.saveTimeTasks([]);
    storage.saveTimeLogs([]);
    storage.saveSpaceItems([]);
    storage.saveActiveTimeTracker(null);
    storage.saveActiveFocusTimer(null);
    try {
      localStorage.setItem(STORAGE_KEYS.PLANS, JSON.stringify({}));
      localStorage.setItem(STORAGE_KEYS.PROJECTS_MERGED, '1');
      localStorage.removeItem(STORAGE_KEYS.PROJECTS);
      localStorage.removeItem(STORAGE_KEYS.PROJECT_TASKS);
      localStorage.removeItem(STORAGE_KEYS.PLANNER_CONFIG);
      localStorage.removeItem('kinetic_habits_v1');
      localStorage.removeItem('kinetic_bujo_v1');
      localStorage.removeItem('kinetic_focus_v1');
      localStorage.removeItem('kinetic_prefs_v1');
      notifyStorageChange('day_plans');
    } catch (e) {
      console.error("Failed to clean predefined data:", e);
    }
  },

  resetToDemoData: () => {
    const freshHabits: Habit[] = DEFAULT_HABITS.map((h, i) => ({
      ...h,
      createdAt: getPastDateString(10 - i * 2),
      completedDates: [getPastDateString(2), getPastDateString(1)],
    }));

    const freshBujo: BujoEntry[] = DEFAULT_BUJO.map((b, i) => ({
      ...b,
      date: getTodayDateString(),
      createdAt: Date.now() - 3600000 * (4 - i),
    }));

    const freshBrainDump: BrainDumpItem[] = DEFAULT_BRAIN_DUMP.map((bd, i) => ({
      ...bd,
      createdAt: Date.now() - 1800000 * (4 - i),
    }));

    const freshFocusSessions: FocusSession[] = DEFAULT_FOCUS_SESSIONS.map((fs, i) => ({
      ...fs,
      date: getPastDateString(i + 1),
      timestamp: Date.now() - 86400000 * (i + 1),
    }));

    storage.saveHabits(freshHabits);
    storage.saveBujoEntries(freshBujo);
    storage.saveBrainDumpItems(freshBrainDump);
    storage.saveFocusSessions(freshFocusSessions);
    storage.saveSpaceItems(DEFAULT_SPACE_ITEMS);
    storage.saveTimeTasks(DEFAULT_TIME_TASKS);
    storage.saveTimeLogs(DEFAULT_TIME_LOGS);
    storage.saveActiveTimeTracker(null);
    storage.saveActiveFocusTimer(null);

    try {
      localStorage.setItem(STORAGE_KEYS.PLANS, JSON.stringify({}));
      localStorage.setItem(STORAGE_KEYS.PROJECTS_MERGED, '1');
      localStorage.removeItem(STORAGE_KEYS.PROJECTS);
      localStorage.removeItem(STORAGE_KEYS.PROJECT_TASKS);
      localStorage.removeItem(STORAGE_KEYS.PLANNER_CONFIG);
      localStorage.removeItem('kinetic_habits_v1');
      localStorage.removeItem('kinetic_bujo_v1');
      localStorage.removeItem('kinetic_focus_v1');
      localStorage.removeItem('kinetic_prefs_v1');
      notifyStorageChange('day_plans');
    } catch (e) {
      console.error("Failed to reset demo data:", e);
    }
  }
};

