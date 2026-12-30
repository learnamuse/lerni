import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Download,
  Upload,
  Trash2,
  Moon,
  Sun,
  Volume2,
  VolumeX,
  Plus,
  RotateCcw,
  Check,
  X,
  Pencil,
  Eraser,
  ArrowUp,
  ArrowDown,
  CalendarCheck,
  BookOpenText,
  Sprout,
  Timer,
  Brain,
  Sliders,
  Sparkles,
  CheckCircle2,
  Volume1,
  Key,
  Eye,
  EyeOff,
  ExternalLink,
  AlertCircle,
  Hourglass,
  ShieldCheck,
  Globe,
  Save,
  Clock,
  Copy,
  Terminal,
  Send,
  MessageSquare,
  Zap,
  Server,
  Cpu,
  ChevronRight,
  Smartphone,
  Database,
  Layers,
  Feather,
  Ban,
  Palette,
  Cloud,
  LogOut,
  RefreshCw,
  Loader2,
} from 'lucide-react';
import {
  UserPreferences,
  NavSection,
  DEFAULT_NAV_ORDER,
  Language,
  FocusTab,
  DEFAULT_FOCUS_TAB_ORDER,
  AiProvider,
  DEFAULT_OPENROUTER_MODEL,
  DEFAULT_CUSTOM_OPENAI_BASE_URL,
  DEFAULT_CUSTOM_OPENAI_MODEL,
  isLocalEndpoint,
  isSafeAiEndpointUrl,
  FocusTimerPreset,
  DEFAULT_FOCUS_PRESETS,
  SensoryTier,
  APP_VERSION,
} from '../types';
import { storage } from '../utils/storage';
import type { AuthController, SyncController } from '../types/sync';
import { getSyncDisplayStatus } from '../sync/status';
import { soundEngine } from '../utils/audioSynth';
import { copyTextToClipboard } from '../utils/clipboard';
import { LerniMascot } from './Mascot/LerniMascot';
import {
  useI18n,
  SUPPORTED_LOCALES,
  getLocaleMeta,
  localizeDigits,
  translate,
  type TranslationKey,
  getLocalizedFocusPreset,
} from '../utils/i18n';
import { testAiConnection, testAiPrompt } from '../utils/aiScheduler';
import { usePwaInstall } from '../utils/usePwaInstall';
import type { AppUpdateController } from '../hooks/useAppUpdate';
import type { SwCheckResult } from '../registerSW';
import { FAST_FADE, FADE_TRANSITION, usePrefersReducedMotion, presetProps } from '../utils/motion';
import { FloatingInput, FloatingTextarea, FloatingSelect } from './common/FloatingField';
import { AccountAuthForm } from './common/AccountAuthForm';
import { Switch } from './common/Switch';
import {
  ACCENT_COLOR_PRESETS,
  DEFAULT_ACCENT_COLOR,
  sanitizeHexColor,
  getAccentContrastText,
} from '../utils/themeColors';

interface SettingsSectionProps {
  prefs: UserPreferences;
  onUpdatePrefs: (updated: Partial<UserPreferences>) => void;
  onReloadAllData: () => void;
  onBack: () => void;
  initialCategory?: SettingsCategoryId;
  categoryRequestId?: number;
  auth: AuthController;
  sync: SyncController & { remoteVersion: number };
  onDirtyChange?: (dirty: boolean) => void;
  discardRequestId?: number;
  onCancelDiscard?: () => void;
  appUpdate?: AppUpdateController;
}

export type SettingsCategoryId = 'general' | 'ai' | 'workflow' | 'audio' | 'account' | 'data';
type AiSetupMode = 'basic' | 'advanced';
type BasicAiProviderId =
  | 'openrouter'
  | 'google'
  | 'openai'
  | 'anthropic';

interface BasicAiPreset {
  id: BasicAiProviderId;
  aiProvider: AiProvider;
  nameKey: string;
  defaultName: string;
  hintKey: string;
  defaultHint: string;
  baseUrl?: string;
  defaultModel: string;
  keyPlaceholder: string;
  keyUrl: string;
  keySourceName: string;
}

const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';

const BASIC_AI_PRESETS: BasicAiPreset[] = [
  {
    id: 'openrouter',
    aiProvider: 'openrouter',
    nameKey: 'settings.providerOpenRouter',
    defaultName: 'OpenRouter',
    hintKey: 'settings.basicOpenRouterHint',
    defaultHint: 'nvidia/nemotron-3.5-super-vl:free',
    defaultModel: DEFAULT_OPENROUTER_MODEL,
    keyPlaceholder: 'sk-or-v1-...',
    keyUrl: 'https://openrouter.ai/keys',
    keySourceName: 'OpenRouter.ai',
  },
  {
    id: 'google',
    aiProvider: 'custom',
    nameKey: 'settings.basicGoogle',
    defaultName: 'Google AI Studio (Gemini)',
    hintKey: 'settings.basicGoogleHint',
    defaultHint: 'gemini-helium',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    defaultModel: 'gemini-helium',
    keyPlaceholder: 'AIza...',
    keyUrl: 'https://aistudio.google.com/apikey',
    keySourceName: 'Google AI Studio',
  },
  {
    id: 'openai',
    aiProvider: 'custom',
    nameKey: 'settings.basicOpenAI',
    defaultName: 'OpenAI (ChatGPT)',
    hintKey: 'settings.basicOpenAIHint',
    defaultHint: 'gpt-6-luna',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-6-luna',
    keyPlaceholder: 'sk-...',
    keyUrl: 'https://platform.openai.com/api-keys',
    keySourceName: 'OpenAI',
  },
  {
    id: 'anthropic',
    aiProvider: 'custom',
    nameKey: 'settings.basicAnthropic',
    defaultName: 'Anthropic (Claude)',
    hintKey: 'settings.basicAnthropicHint',
    defaultHint: 'claude-haiku-5-5',
    baseUrl: 'https://api.anthropic.com/v1/',
    defaultModel: 'claude-haiku-5-5',
    keyPlaceholder: 'sk-ant-...',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    keySourceName: 'Anthropic',
  },
];

const matchBasicProviderId = (
  provider: AiProvider,
  baseUrl?: string
): BasicAiProviderId | null => {
  if (provider === 'openrouter') return 'openrouter';
  const normalized = (baseUrl || '').trim().replace(/\/+$/, '').toLowerCase();
  if (!normalized) return null;
  const match = BASIC_AI_PRESETS.find(
    (p) =>
      p.aiProvider === 'custom' &&
      p.baseUrl?.trim().replace(/\/+$/, '').toLowerCase() === normalized
  );
  return match ? match.id : null;
};

const SECTION_ICONS: Record<NavSection, React.ReactNode> = {
  planner: <CalendarCheck className="w-5 h-5" />,
  journal: <BookOpenText className="w-5 h-5" />,
  habits: <Sprout className="w-5 h-5" />,
  focus: <Timer className="w-5 h-5" />,
  spaces: <Layers className="w-5 h-5" />,
  braindump: <Brain className="w-5 h-5" />,
};

export const SettingsSection: React.FC<SettingsSectionProps> = ({
  prefs,
  onUpdatePrefs,
  onReloadAllData,
  onBack,
  initialCategory,
  categoryRequestId,
  auth,
  sync,
  onDirtyChange,
  discardRequestId,
  onCancelDiscard,
  appUpdate,
}) => {
  const { language, setLanguage, isRtl } = useI18n();
  const osPrefersReducedMotion = usePrefersReducedMotion();

  // Active settings category & mobile drill-down view state
  const [activeCategory, setActiveCategory] = useState<SettingsCategoryId>(initialCategory ?? 'general');
  const [mobileShowDetail, setMobileShowDetail] = useState<boolean>(Boolean(initialCategory));

  useEffect(() => {
    if (!initialCategory) return;
    setActiveCategory(initialCategory);
    setMobileShowDetail(true);
    window.scrollTo({ top: 0, behavior: 'auto' });
    if (initialCategory === 'account') {
      const rafId = window.requestAnimationFrame(() => {
        document.getElementById('section-settings-account')?.focus({ preventScroll: true });
      });
      return () => window.cancelAnimationFrame(rafId);
    }
  }, [initialCategory, categoryRequestId]);

  // Local draft state of user preferences (changes are only applied when user clicks Save)
  const [draftPrefs, setDraftPrefs] = useState<UserPreferences>(() => ({ ...prefs }));
  const prevPrefsRef = useRef(prefs);

  // Synchronize draft state if initial prefs prop changes externally (e.g. after a backup restore or reset)
  useEffect(() => {
    if (prevPrefsRef.current !== prefs) {
      const propsChanged =
        prevPrefsRef.current.language !== prefs.language ||
        prevPrefsRef.current.theme !== prefs.theme ||
        prevPrefsRef.current.accentColor !== prefs.accentColor ||
        prevPrefsRef.current.reduceMotion !== prefs.reduceMotion ||
        prevPrefsRef.current.hideExtraInfo !== prefs.hideExtraInfo ||
        prevPrefsRef.current.sensoryTier !== prefs.sensoryTier ||
        prevPrefsRef.current.soundEffectsEnabled !== prefs.soundEffectsEnabled ||
        prevPrefsRef.current.soundAlerts !== prefs.soundAlerts ||
        prevPrefsRef.current.aiProvider !== prefs.aiProvider ||
        prevPrefsRef.current.openRouterApiKey !== prefs.openRouterApiKey ||
        prevPrefsRef.current.openRouterModel !== prefs.openRouterModel ||
        prevPrefsRef.current.customOpenAiBaseUrl !== prefs.customOpenAiBaseUrl ||
        prevPrefsRef.current.customOpenAiApiKey !== prefs.customOpenAiApiKey ||
        prevPrefsRef.current.customOpenAiModel !== prefs.customOpenAiModel ||
        prevPrefsRef.current.customOpenAiApiVersion !== prefs.customOpenAiApiVersion ||
        prevPrefsRef.current.plannerCustomInstructions !== prefs.plannerCustomInstructions ||
        prevPrefsRef.current.navOrder !== prefs.navOrder ||
        prevPrefsRef.current.focusTabOrder !== prefs.focusTabOrder ||
        prevPrefsRef.current.customFocusPresets !== prefs.customFocusPresets;

      if (propsChanged) {
        const nextCustomBaseUrl =
          prefs.customOpenAiBaseUrl ||
          (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_OPENAI_COMPATIBLE_BASE_URL : '') ||
          '';
        const nextProvider: AiProvider = prefs.aiProvider === 'custom' ? 'custom' : 'openrouter';

        setDraftPrefs({ ...prefs });
        setOpenRouterKeyInput(prefs.openRouterApiKey || '');
        setOpenRouterModelInput(prefs.openRouterModel || DEFAULT_OPENROUTER_MODEL);
        setCustomBaseUrlInput(nextCustomBaseUrl);
        setCustomKeyInput(
          prefs.customOpenAiApiKey ||
            (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_OPENAI_COMPATIBLE_API_KEY : '') ||
            ''
        );
        setCustomModelInput(
          prefs.customOpenAiModel ||
            (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_OPENAI_COMPATIBLE_MODEL : '') ||
            ''
        );
        setCustomApiVersionInput(
          prefs.customOpenAiApiVersion ||
            (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_OPENAI_COMPATIBLE_API_VERSION : '') ||
            ''
        );
        setPlannerInstructionsInput(prefs.plannerCustomInstructions || '');
        setAiSetupMode(
          nextProvider === 'custom' &&
            matchBasicProviderId('custom', nextCustomBaseUrl) === null
            ? 'advanced'
            : 'basic'
        );
      }
      prevPrefsRef.current = prefs;
    }
  }, [prefs]);

  const [importStatus, setImportStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [jsonTextValue, setJsonTextValue] = useState('');
  const [jsonCopySuccess, setJsonCopySuccess] = useState(false);
  const [jsonTextStatus, setJsonTextStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [showCleanConfirm, setShowCleanConfirm] = useState(false);
  const [cleanSuccessMessage, setCleanSuccessMessage] = useState<string | null>(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [resetSuccessMessage, setResetSuccessMessage] = useState<string | null>(null);
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);
  const [saveValidationError, setSaveValidationError] = useState<string | null>(null);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const validationErrorRef = useRef<HTMLDivElement | null>(null);
  const discardConfirmRef = useRef<HTMLDivElement | null>(null);
  const feedbackTimersRef = useRef<Record<string, number>>({});
  const lastDiscardRequestIdRef = useRef(discardRequestId ?? 0);

  useEffect(() => {
    if (!saveValidationError) return;
    const rafId = window.requestAnimationFrame(() => {
      validationErrorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      validationErrorRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [saveValidationError]);

  useEffect(() => {
    if (!showDiscardConfirm) return;
    const rafId = window.requestAnimationFrame(() => {
      discardConfirmRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [showDiscardConfirm]);

  const scheduleFeedbackClear = (key: string, fn: () => void, ms: number) => {
    const prev = feedbackTimersRef.current[key];
    if (prev !== undefined) {
      window.clearTimeout(prev);
    }
    feedbackTimersRef.current[key] = window.setTimeout(() => {
      delete feedbackTimersRef.current[key];
      fn();
    }, ms);
  };

  useEffect(() => {
    return () => {
      Object.values(feedbackTimersRef.current).forEach((timerId: number) => {
        window.clearTimeout(timerId);
      });
      feedbackTimersRef.current = {};
    };
  }, []);

  // AI Provider & API Key state
  const [openRouterKeyInput, setOpenRouterKeyInput] = useState(prefs.openRouterApiKey || '');
  const [openRouterModelInput, setOpenRouterModelInput] = useState(prefs.openRouterModel || DEFAULT_OPENROUTER_MODEL);

  // Custom OpenAI-compatible state
  const [customBaseUrlInput, setCustomBaseUrlInput] = useState(
    prefs.customOpenAiBaseUrl ||
      (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_OPENAI_COMPATIBLE_BASE_URL : '') ||
      ''
  );
  const [customKeyInput, setCustomKeyInput] = useState(
    prefs.customOpenAiApiKey ||
      (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_OPENAI_COMPATIBLE_API_KEY : '') ||
      ''
  );
  const [customModelInput, setCustomModelInput] = useState(
    prefs.customOpenAiModel ||
      (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_OPENAI_COMPATIBLE_MODEL : '') ||
      ''
  );
  const [customApiVersionInput, setCustomApiVersionInput] = useState(
    prefs.customOpenAiApiVersion ||
      (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_OPENAI_COMPATIBLE_API_VERSION : '') ||
      ''
  );

  const [aiSetupMode, setAiSetupMode] = useState<AiSetupMode>(() => {
    const initProvider: AiProvider = prefs.aiProvider === 'custom' ? 'custom' : 'openrouter';
    const initCustomBaseUrl =
      prefs.customOpenAiBaseUrl ||
      (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_OPENAI_COMPATIBLE_BASE_URL : '') ||
      '';
    return initProvider === 'custom' &&
      matchBasicProviderId('custom', initCustomBaseUrl) === null
      ? 'advanced'
      : 'basic';
  });

  const [showKey, setShowKey] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [keySavedMessage, setKeySavedMessage] = useState<string | null>(null);

  // Interactive API Key Tester / Playground state
  const [testPromptInput, setTestPromptInput] = useState('');
  const [testingPrompt, setTestingPrompt] = useState(false);
  const [promptTestResult, setPromptTestResult] = useState<{
    success: boolean;
    prompt: string;
    response: string;
    error?: string;
    latencyMs: number;
    model: string;
    provider: AiProvider;
    timestamp: string;
  } | null>(null);
  const [copiedResponse, setCopiedResponse] = useState(false);

  // Active language in current session and draft preview
  const selectedLanguage: Language = draftPrefs.language || language || 'en';
  const selectedLocaleMeta = getLocaleMeta(selectedLanguage);
  const hideExtraInfo = Boolean(draftPrefs.hideExtraInfo);
  const t = (key: TranslationKey | string, fallback?: string): string =>
    translate(selectedLanguage, key, fallback);

  const selectedProvider: AiProvider =
    (draftPrefs.aiProvider || prefs.aiProvider) === 'custom' ? 'custom' : 'openrouter';

  const visibleBasicPresets = BASIC_AI_PRESETS;
  const activeBasicProviderId = matchBasicProviderId(selectedProvider, customBaseUrlInput);
  const activeBasicPreset = activeBasicProviderId
    ? visibleBasicPresets.find((p) => p.id === activeBasicProviderId) || null
    : null;
  const basicKeyValue = activeBasicPreset
    ? activeBasicPreset.aiProvider === 'openrouter'
      ? openRouterKeyInput
      : customKeyInput
    : '';

  // PWA install prompt & standalone detection hook
  const { canInstall, isInstalled, isInstalling, isIos, promptInstall } = usePwaInstall();
  const [updateCheckStatus, setUpdateCheckStatus] = useState<SwCheckResult | null>(null);

  const handleCheckForUpdates = async () => {
    if (!appUpdate || appUpdate.isChecking) return;
    soundEngine.playPop();
    setUpdateCheckStatus(null);
    const result = await appUpdate.checkForUpdate();
    setUpdateCheckStatus(result);
    if (result === 'update-available') {
      soundEngine.playGentleChime();
    }
  };

  // Smart Planner Custom Instructions state
  const [plannerInstructionsInput, setPlannerInstructionsInput] = useState(prefs.plannerCustomInstructions || '');
  const [instructionsSavedMessage, setInstructionsSavedMessage] = useState<string | null>(null);

  const handleSelectCategory = (id: SettingsCategoryId) => {
    soundEngine.playPop();
    setActiveCategory(id);
    setMobileShowDetail(true);
  };

  // Update language in draft preferences only; does not apply until user clicks Save
  const handleLanguageChange = (newLang: Language) => {
    soundEngine.playGentleChime();
    setDraftPrefs((prev) => ({ ...prev, language: newLang }));
  };

  const handleAccentColorChange = (rawColor: string, playSound: boolean = true) => {
    const safeColor = sanitizeHexColor(rawColor, DEFAULT_ACCENT_COLOR);
    if (playSound) soundEngine.playPop();
    // Draft only: applied together with everything else on Save (Cancel discards it)
    setDraftPrefs((prev) => ({ ...prev, accentColor: safeColor }));
  };

  const handleAiSetupModeChange = (mode: AiSetupMode) => {
    if (mode === aiSetupMode) return;
    soundEngine.playPop();
    setTestResult(null);
    setKeySavedMessage(null);
    if (mode === 'advanced' && activeBasicPreset) {
      // Carry the Basic provider/model/key into Advanced so the same connection can be edited there.
      if (activeBasicPreset.aiProvider === 'openrouter') {
        setCustomBaseUrlInput(OPENROUTER_BASE_URL);
        setCustomKeyInput(openRouterKeyInput);
        setCustomModelInput(openRouterModelInput.trim() || activeBasicPreset.defaultModel);
        setCustomApiVersionInput('');
      } else {
        setCustomBaseUrlInput(activeBasicPreset.baseUrl || '');
        setCustomModelInput(activeBasicPreset.defaultModel);
        setCustomApiVersionInput('');
      }
    }
    setAiSetupMode(mode);
  };

  const handleSelectBasicProvider = (preset: BasicAiPreset) => {
    soundEngine.playPop();
    setTestResult(null);
    setKeySavedMessage(null);
    if (preset.aiProvider === 'openrouter') {
      const resolvedModel = openRouterModelInput.trim() || preset.defaultModel;
      setOpenRouterModelInput(resolvedModel);
      setDraftPrefs((prev) => ({
        ...prev,
        aiProvider: 'openrouter',
        openRouterModel: resolvedModel,
      }));
    } else {
      setCustomBaseUrlInput(preset.baseUrl || '');
      setCustomModelInput(preset.defaultModel);
      setCustomApiVersionInput('');
      setDraftPrefs((prev) => ({
        ...prev,
        aiProvider: 'custom',
        customOpenAiBaseUrl: preset.baseUrl || '',
        customOpenAiModel: preset.defaultModel,
        customOpenAiApiVersion: '',
      }));
    }
  };

  const handleSavePlannerInstructions = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    soundEngine.playGentleChime();
    setDraftPrefs((prev) => ({ ...prev, plannerCustomInstructions: plannerInstructionsInput.trim() }));
    setInstructionsSavedMessage(
      t('settings.stagedInstructions', 'Planner custom instructions staged (click Save to apply)!')
    );
    scheduleFeedbackClear('instructions', () => setInstructionsSavedMessage(null), 3500);
  };

  const handleClearPlannerInstructions = () => {
    soundEngine.playPop();
    setPlannerInstructionsInput('');
    setDraftPrefs((prev) => ({ ...prev, plannerCustomInstructions: '' }));
    setInstructionsSavedMessage(t('settings.clearedInstructions', 'Instructions cleared.'));
    scheduleFeedbackClear('instructions', () => setInstructionsSavedMessage(null), 3000);
  };

  const handleSaveCustomKey = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    soundEngine.playGentleChime();
    setTestResult(null);

    const effectiveIsCustom = aiSetupMode === 'advanced' || selectedProvider === 'custom';

    if (effectiveIsCustom) {
      const cleanBaseUrl = customBaseUrlInput.trim();
      const cleanKey = customKeyInput.trim();
      const cleanModel = customModelInput.trim();
      const cleanApiVersion = customApiVersionInput.trim();

      if (cleanBaseUrl && !isSafeAiEndpointUrl(cleanBaseUrl)) {
        soundEngine.playPop();
        setTestResult({
          success: false,
          message: t(
            'settings.invalidEndpointUrl',
            'Invalid or insecure endpoint URL. Cloud endpoints must use HTTPS; HTTP is only allowed for localhost/local network.'
          ),
        });
        return;
      }

      setDraftPrefs((prev) => ({
        ...prev,
        aiProvider: 'custom',
        customOpenAiBaseUrl: cleanBaseUrl,
        customOpenAiApiKey: cleanKey,
        customOpenAiModel: cleanModel,
        customOpenAiApiVersion: cleanApiVersion,
      }));
      setKeySavedMessage(
        t('settings.stagedCustomApi', 'Custom OpenAI-compatible API staged (click Save to apply)!')
      );
    } else {
      const cleanOrKey = openRouterKeyInput.trim();
      const cleanModel = openRouterModelInput.trim() || DEFAULT_OPENROUTER_MODEL;
      setDraftPrefs((prev) => ({
        ...prev,
        aiProvider: 'openrouter',
        openRouterApiKey: cleanOrKey,
        openRouterModel: cleanModel,
      }));
      if (cleanOrKey) {
        setKeySavedMessage(
          t('settings.stagedOpenRouterKey', 'OpenRouter API key staged (click Save to apply)!')
        );
      } else {
        setKeySavedMessage(t('settings.clearedOpenRouterKey', 'OpenRouter key cleared.'));
      }
    }
    scheduleFeedbackClear('key', () => setKeySavedMessage(null), 3500);
  };

  const handleClearKey = () => {
    soundEngine.playPop();
    setTestResult(null);
    const effectiveIsCustom = aiSetupMode === 'advanced' || selectedProvider === 'custom';

    if (effectiveIsCustom) {
      if (aiSetupMode === 'basic') {
        setCustomKeyInput('');
        setDraftPrefs((prev) => ({
          ...prev,
          customOpenAiApiKey: '',
        }));
        setKeySavedMessage(t('settings.clearedApiKey', 'API key cleared.'));
      } else {
        setCustomKeyInput('');
        setCustomBaseUrlInput('');
        setCustomModelInput('');
        setCustomApiVersionInput('');
        setDraftPrefs((prev) => ({
          ...prev,
          aiProvider: 'custom',
          customOpenAiApiKey: '',
          customOpenAiBaseUrl: '',
          customOpenAiModel: '',
          customOpenAiApiVersion: '',
        }));
        setKeySavedMessage(t('settings.clearedCustomApi', 'Custom API settings cleared.'));
      }
    } else {
      setOpenRouterKeyInput('');
      setDraftPrefs((prev) => ({ ...prev, openRouterApiKey: '' }));
      setKeySavedMessage(t('settings.clearedOpenRouterKey', 'OpenRouter key cleared.'));
    }
    scheduleFeedbackClear('key', () => setKeySavedMessage(null), 3000);
  };

  const handleTestConnection = async () => {
    setTestingKey(true);
    setTestResult(null);
    soundEngine.playPop();

    try {
      const isCustom = aiSetupMode === 'advanced' || selectedProvider === 'custom';
      const effectiveProvider: AiProvider = isCustom ? 'custom' : 'openrouter';

      let activeKey = '';
      let activeModel = '';
      let activeBaseUrl: string | undefined = undefined;
      let activeApiVersion: string | undefined = undefined;

      if (isCustom) {
        activeKey =
          customKeyInput.trim() ||
          draftPrefs.customOpenAiApiKey?.trim() ||
          prefs.customOpenAiApiKey?.trim() ||
          '';
        activeModel =
          customModelInput.trim() ||
          draftPrefs.customOpenAiModel ||
          DEFAULT_CUSTOM_OPENAI_MODEL;
        activeBaseUrl =
          customBaseUrlInput.trim() ||
          draftPrefs.customOpenAiBaseUrl ||
          DEFAULT_CUSTOM_OPENAI_BASE_URL;
        activeApiVersion = customApiVersionInput.trim() || undefined;
      } else {
        activeKey =
          openRouterKeyInput.trim() ||
          draftPrefs.openRouterApiKey?.trim() ||
          prefs.openRouterApiKey?.trim() ||
          '';
        activeModel =
          openRouterModelInput.trim() ||
          draftPrefs.openRouterModel ||
          DEFAULT_OPENROUTER_MODEL;
      }

      const data = await testAiConnection({
        provider: effectiveProvider,
        apiKey: activeKey || undefined,
        model: activeModel,
        baseUrl: activeBaseUrl,
        apiVersion: activeApiVersion,
      });

      if (data.valid) {
        soundEngine.playGentleChime();
        setTestResult({
          success: true,
          message:
            data.message ||
            t('settings.connectedSuccess', 'Connected to AI API successfully!'),
        });
      } else {
        soundEngine.playPop();
        setTestResult({
          success: false,
          message:
            data.message ||
            t('settings.connectError', 'Could not connect to AI API.'),
        });
      }
    } catch (err: any) {
      setTestResult({
        success: false,
        message:
          err.message ||
          t('settings.networkTestError', 'Network error while testing connection.'),
      });
    } finally {
      setTestingKey(false);
    }
  };

  const handleSendTestPrompt = async (customPrompt?: string) => {
    const promptToSend = (typeof customPrompt === 'string' ? customPrompt : testPromptInput).trim();
    if (!promptToSend) return;

    const isCustom = aiSetupMode === 'advanced' || selectedProvider === 'custom';
    const effectiveProvider: AiProvider = isCustom ? 'custom' : 'openrouter';

    let activeKey = '';
    let activeModel = '';
    let activeBaseUrl: string | undefined = undefined;
    let activeApiVersion: string | undefined = undefined;

    if (isCustom) {
      activeKey =
        customKeyInput.trim() ||
        draftPrefs.customOpenAiApiKey?.trim() ||
        prefs.customOpenAiApiKey?.trim() ||
        '';
      activeModel =
        customModelInput.trim() ||
        draftPrefs.customOpenAiModel ||
        DEFAULT_CUSTOM_OPENAI_MODEL;
      activeBaseUrl =
        customBaseUrlInput.trim() ||
        draftPrefs.customOpenAiBaseUrl ||
        DEFAULT_CUSTOM_OPENAI_BASE_URL;
      activeApiVersion = customApiVersionInput.trim() || undefined;
    } else {
      activeKey =
        openRouterKeyInput.trim() ||
        draftPrefs.openRouterApiKey?.trim() ||
        prefs.openRouterApiKey?.trim() ||
        '';
      activeModel =
        openRouterModelInput.trim() ||
        draftPrefs.openRouterModel ||
        DEFAULT_OPENROUTER_MODEL;
    }

    if (!activeKey && !(isCustom && isLocalEndpoint(activeBaseUrl))) {
      soundEngine.playPop();
      setPromptTestResult({
        success: false,
        prompt: promptToSend,
        response: '',
        error: t('settings.missingKeyPromptError', 'Please enter an API key above before sending a test query.'),
        latencyMs: 0,
        model: activeModel,
        provider: effectiveProvider,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      });
      return;
    }

    setTestingPrompt(true);
    soundEngine.playPop();

    try {
      const result = await testAiPrompt({
        provider: effectiveProvider,
        apiKey: activeKey || undefined,
        model: activeModel,
        prompt: promptToSend,
        baseUrl: activeBaseUrl,
        apiVersion: activeApiVersion,
      });

      if (result.valid) {
        soundEngine.playGentleChime();
        setPromptTestResult({
          success: true,
          prompt: promptToSend,
          response: result.response || '',
          latencyMs: result.latencyMs,
          model: result.model,
          provider: result.provider,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        });
      } else {
        soundEngine.playPop();
        setPromptTestResult({
          success: false,
          prompt: promptToSend,
          response: '',
          error: result.message,
          latencyMs: result.latencyMs,
          model: result.model,
          provider: result.provider,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        });
      }
    } catch (err: any) {
      soundEngine.playPop();
      setPromptTestResult({
        success: false,
        prompt: promptToSend,
        response: '',
        error: err?.message || 'Error occurred while contacting AI service.',
        latencyMs: 0,
        model: activeModel,
        provider: effectiveProvider,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      });
    } finally {
      setTestingPrompt(false);
    }
  };

  const handleCopyTestResponse = async () => {
    if (!promptTestResult?.response) return;
    const copied = await copyTextToClipboard(promptTestResult.response);
    if (copied) {
      soundEngine.playGentleChime();
      setCopiedResponse(true);
      scheduleFeedbackClear('copyResponse', () => setCopiedResponse(false), 2000);
    } else {
      soundEngine.playPop();
      setCopiedResponse(false);
    }
  };

  const currentNavOrder: NavSection[] =
    draftPrefs.navOrder && draftPrefs.navOrder.length === DEFAULT_NAV_ORDER.length
      ? draftPrefs.navOrder
      : prefs.navOrder && prefs.navOrder.length === DEFAULT_NAV_ORDER.length
      ? prefs.navOrder
      : DEFAULT_NAV_ORDER;

  const currentFocusTabOrder: FocusTab[] =
    draftPrefs.focusTabOrder && draftPrefs.focusTabOrder.length === 2
      ? draftPrefs.focusTabOrder
      : prefs.focusTabOrder && prefs.focusTabOrder.length === 2
      ? prefs.focusTabOrder
      : DEFAULT_FOCUS_TAB_ORDER;

  const currentFocusPresets: FocusTimerPreset[] =
    draftPrefs.customFocusPresets && draftPrefs.customFocusPresets.length > 0
      ? draftPrefs.customFocusPresets
      : prefs.customFocusPresets && prefs.customFocusPresets.length > 0
      ? prefs.customFocusPresets
      : DEFAULT_FOCUS_PRESETS;

  const initialNavOrder =
    prefs.navOrder && prefs.navOrder.length === DEFAULT_NAV_ORDER.length
      ? prefs.navOrder
      : DEFAULT_NAV_ORDER;
  const initialFocusTabOrder =
    prefs.focusTabOrder && prefs.focusTabOrder.length === 2 ? prefs.focusTabOrder : DEFAULT_FOCUS_TAB_ORDER;
  const initialFocusPresets =
    prefs.customFocusPresets && prefs.customFocusPresets.length > 0 ? prefs.customFocusPresets : DEFAULT_FOCUS_PRESETS;

  // Preset Editor Modal state inside Settings
  const [showSettingsPresetModal, setShowSettingsPresetModal] = useState(false);
  const [settingsEditingPreset, setSettingsEditingPreset] = useState<FocusTimerPreset | null>(null);
  const [settingsIsCreatingPreset, setSettingsIsCreatingPreset] = useState(false);
  const [settingsPresetLabel, setSettingsPresetLabel] = useState('');
  const [settingsPresetMinutes, setSettingsPresetMinutes] = useState(25);
  const [settingsPresetIcon, setSettingsPresetIcon] = useState('🎯');
  const [settingsPresetDesc, setSettingsPresetDesc] = useState('');
  const [settingsPresetError, setSettingsPresetError] = useState<string | null>(null);
  const [settingsPresetSuccess, setSettingsPresetSuccess] = useState<string | null>(null);
  const [settingsPresetStep, setSettingsPresetStep] = useState(0);

  const hasChanges =
    (draftPrefs.language && draftPrefs.language !== (prefs.language || 'en')) ||
    draftPrefs.theme !== prefs.theme ||
    sanitizeHexColor(draftPrefs.accentColor, DEFAULT_ACCENT_COLOR) !==
      sanitizeHexColor(prefs.accentColor, DEFAULT_ACCENT_COLOR) ||
    (draftPrefs.reduceMotion ?? false) !== (prefs.reduceMotion ?? false) ||
    (draftPrefs.hideExtraInfo ?? false) !== (prefs.hideExtraInfo ?? false) ||
    (draftPrefs.sensoryTier || 'calm') !== (prefs.sensoryTier || 'calm') ||
    (draftPrefs.soundEffectsEnabled ?? true) !== (prefs.soundEffectsEnabled ?? true) ||
    (draftPrefs.soundAlerts ?? true) !== (prefs.soundAlerts ?? true) ||
    selectedProvider !== (prefs.aiProvider === 'custom' ? 'custom' : 'openrouter') ||
    openRouterKeyInput.trim() !== (prefs.openRouterApiKey || '') ||
    (openRouterModelInput.trim() || DEFAULT_OPENROUTER_MODEL) !== (prefs.openRouterModel || DEFAULT_OPENROUTER_MODEL) ||
    customBaseUrlInput.trim() !== (prefs.customOpenAiBaseUrl || '') ||
    customKeyInput.trim() !== (prefs.customOpenAiApiKey || '') ||
    customModelInput.trim() !== (prefs.customOpenAiModel || '') ||
    customApiVersionInput.trim() !== (prefs.customOpenAiApiVersion || '') ||
    plannerInstructionsInput.trim() !== (prefs.plannerCustomInstructions || '') ||
    JSON.stringify(currentNavOrder) !== JSON.stringify(initialNavOrder) ||
    JSON.stringify(currentFocusTabOrder) !== JSON.stringify(initialFocusTabOrder) ||
    JSON.stringify(currentFocusPresets) !== JSON.stringify(initialFocusPresets);

  useEffect(() => {
    onDirtyChange?.(hasChanges);
    return () => {
      onDirtyChange?.(false);
    };
  }, [hasChanges, onDirtyChange]);

  useEffect(() => {
    const nextId = discardRequestId ?? 0;
    if (nextId > lastDiscardRequestIdRef.current) {
      lastDiscardRequestIdRef.current = nextId;
      if (hasChanges) {
        setShowDiscardConfirm(true);
      }
    }
  }, [discardRequestId, hasChanges]);

  // Apply all draft settings and return
  const handleDone = () => {
    const rawCustomBaseUrl = customBaseUrlInput.trim();
    if (rawCustomBaseUrl && !isSafeAiEndpointUrl(rawCustomBaseUrl)) {
      const invalidMsg = t(
        'settings.invalidEndpointUrl',
        'Invalid or insecure endpoint URL. Cloud endpoints must use HTTPS; HTTP is only allowed for localhost/local network.'
      );
      soundEngine.playPop();
      setActiveCategory('ai');
      setMobileShowDetail(true);
      setTestResult({ success: false, message: invalidMsg });
      setSaveValidationError(invalidMsg);
      return;
    }

    setSaveValidationError(null);
    setShowDiscardConfirm(false);
    soundEngine.playGentleChime();
    const cleanOpenRouterKey = openRouterKeyInput.trim();
    const cleanOpenRouterModel = openRouterModelInput.trim() || DEFAULT_OPENROUTER_MODEL;
    const cleanCustomBaseUrl = rawCustomBaseUrl;
    const cleanCustomKey = customKeyInput.trim();
    const cleanCustomModel = customModelInput.trim();
    const cleanCustomApiVersion = customApiVersionInput.trim();
    const targetLang = draftPrefs.language || prefs.language || 'en';
    const finalPrefs: UserPreferences = {
      ...draftPrefs,
      accentColor: sanitizeHexColor(draftPrefs.accentColor, DEFAULT_ACCENT_COLOR),
      language: targetLang,
      navOrder: currentNavOrder,
      focusTabOrder: currentFocusTabOrder,
      aiProvider: selectedProvider,
      openRouterApiKey: cleanOpenRouterKey,
      openRouterModel: cleanOpenRouterModel,
      customOpenAiBaseUrl: cleanCustomBaseUrl,
      customOpenAiApiKey: cleanCustomKey,
      customOpenAiModel: cleanCustomModel,
      customOpenAiApiVersion: cleanCustomApiVersion,
      plannerCustomInstructions: plannerInstructionsInput.trim(),
      customFocusPresets: currentFocusPresets,
    };
    if (targetLang !== language) {
      setLanguage(targetLang);
    }
    onUpdatePrefs(finalPrefs);
    onBack();
  };

  // Discard all draft changes and return (prompt first if unsaved changes exist)
  const handleBack = () => {
    soundEngine.playPop();
    if (hasChanges) {
      setShowDiscardConfirm(true);
      return;
    }
    onBack();
  };

  // Focus Timer Preset Handlers for Settings View
  const handleOpenSettingsAddPreset = () => {
    soundEngine.playPop();
    setSettingsEditingPreset(null);
    setSettingsIsCreatingPreset(true);
    setSettingsPresetStep(0);
    setSettingsPresetLabel('');
    setSettingsPresetMinutes(25);
    setSettingsPresetIcon('🎯');
    setSettingsPresetDesc('');
    setSettingsPresetError(null);
    setShowSettingsPresetModal(true);
  };

  const handleOpenSettingsEditPreset = (p: FocusTimerPreset) => {
    soundEngine.playPop();
    const localized = getLocalizedFocusPreset(p, selectedLanguage);
    setSettingsEditingPreset(p);
    setSettingsIsCreatingPreset(false);
    setSettingsPresetStep(0);
    setSettingsPresetLabel(localized.label);
    setSettingsPresetMinutes(p.minutes);
    setSettingsPresetIcon(p.icon || '⏱️');
    setSettingsPresetDesc(localized.desc);
    setSettingsPresetError(null);
    setShowSettingsPresetModal(true);
  };

  const handleSaveSettingsPreset = () => {
    const cleanLabel = settingsPresetLabel.trim();
    if (!cleanLabel) {
      setSettingsPresetError(t('focus.presetNameRequired', 'Please enter a preset name.'));
      return;
    }
    const cleanMins = Math.max(0, Math.min(360, Number(settingsPresetMinutes) || 0));
    const cleanIcon = settingsPresetIcon.trim() || '⏱️';
    const cleanDesc = settingsPresetDesc.trim() || undefined;

    let next: FocusTimerPreset[];
    if (settingsIsCreatingPreset) {
      const newPreset: FocusTimerPreset = {
        id: `preset_${Date.now()}`,
        label: cleanLabel,
        minutes: cleanMins,
        icon: cleanIcon,
        desc: cleanDesc,
      };
      next = [...currentFocusPresets, newPreset];
    } else if (settingsEditingPreset) {
      next = currentFocusPresets.map((p) =>
        p.id === settingsEditingPreset.id
          ? {
              ...p,
              label: cleanLabel,
              minutes: cleanMins,
              icon: cleanIcon,
              desc: cleanDesc,
            }
          : p
      );
    } else {
      return;
    }

    soundEngine.playGentleChime();
    setDraftPrefs((prev) => ({ ...prev, customFocusPresets: next }));
    setSettingsPresetSuccess(t('focus.presetSaved', 'Preset saved successfully!'));
    scheduleFeedbackClear('preset', () => setSettingsPresetSuccess(null), 3000);
    setShowSettingsPresetModal(false);
  };

  const handleDeleteSettingsPreset = (presetId: string) => {
    if (currentFocusPresets.length <= 1) {
      setSettingsPresetError(t('focus.presetKeepOneError', 'At least one preset must be kept.'));
      return;
    }
    soundEngine.playPop();
    const next = currentFocusPresets.filter((p) => p.id !== presetId);
    setDraftPrefs((prev) => ({ ...prev, customFocusPresets: next }));
    setSettingsPresetSuccess(t('focus.presetRemoved', 'Preset removed.'));
    scheduleFeedbackClear('preset', () => setSettingsPresetSuccess(null), 3000);
  };

  const handleResetSettingsPresets = () => {
    soundEngine.playPop();
    setDraftPrefs((prev) => ({ ...prev, customFocusPresets: DEFAULT_FOCUS_PRESETS }));
    setSettingsPresetSuccess(t('focus.presetsRestored', 'Presets restored to defaults.'));
    scheduleFeedbackClear('preset', () => setSettingsPresetSuccess(null), 3000);
    setShowSettingsPresetModal(false);
  };

  // Reorder Navigation Section Handlers
  const handleMoveNavSection = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= currentNavOrder.length) return;

    const newOrder = [...currentNavOrder];
    const [moved] = newOrder.splice(index, 1);
    newOrder.splice(targetIndex, 0, moved);

    soundEngine.playPop();
    setDraftPrefs((prev) => ({ ...prev, navOrder: newOrder }));
  };

  const handleResetNavOrder = () => {
    soundEngine.playPop();
    setDraftPrefs((prev) => ({ ...prev, navOrder: DEFAULT_NAV_ORDER }));
  };

  // Reorder Timer Section Tabs Handlers
  const handleMoveTimerTab = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= currentFocusTabOrder.length) return;

    const newOrder = [...currentFocusTabOrder];
    const [moved] = newOrder.splice(index, 1);
    newOrder.splice(targetIndex, 0, moved);

    soundEngine.playPop();
    setDraftPrefs((prev) => ({ ...prev, focusTabOrder: newOrder }));
  };

  const handleResetTimerTabOrder = () => {
    soundEngine.playPop();
    setDraftPrefs((prev) => ({ ...prev, focusTabOrder: DEFAULT_FOCUS_TAB_ORDER }));
  };

  // Backup Handlers
  const handleExport = () => {
    const json = storage.exportAllData();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const now = new Date();
    const datePart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const timePart = `${String(now.getHours()).padStart(2, '0')}-${String(now.getMinutes()).padStart(2, '0')}-${String(now.getSeconds()).padStart(2, '0')}`;
    a.download = `lerni-backup-v${APP_VERSION}-${datePart}_${timePart}.json`;
    a.click();
    // Revoke on the next tick: revoking synchronously can cancel the download in some browsers
    setTimeout(() => URL.revokeObjectURL(url), 0);
    soundEngine.playGentleChime();
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      setImportStatus({
        type: 'error',
        message: t('settings.importError', 'Invalid backup JSON. Please check the content and try again.'),
      });
      e.target.value = '';
      return;
    }

    // Reset so selecting the same file again still fires onChange
    e.target.value = '';

    const reader = new FileReader();
    reader.onload = (evt) => {
      const content = evt.target?.result as string;
      if (content) {
        const success = storage.importAllData(content);
        if (success) {
          setImportStatus({
            type: 'success',
            message: t('settings.importSuccess', 'Data successfully restored!'),
          });
          soundEngine.playGentleChime();
          onReloadAllData();
        } else {
          setImportStatus({
            type: 'error',
            message: t('settings.importError', 'Invalid backup JSON. Please check the content and try again.'),
          });
        }
      }
    };
    reader.readAsText(file);
  };

  const handleCopyBackupJson = async () => {
    const json = storage.exportAllData();
    setJsonTextValue(json);
    const copied = await copyTextToClipboard(json);
    if (copied) {
      soundEngine.playGentleChime();
      setJsonCopySuccess(true);
      setJsonTextStatus({
        type: 'success',
        message: t('settings.copiedJsonBtn', 'JSON Copied!'),
      });
      scheduleFeedbackClear('jsonCopy', () => setJsonCopySuccess(false), 2500);
    } else {
      soundEngine.playPop();
      setJsonCopySuccess(false);
      setJsonTextStatus({
        type: 'error',
        message: t(
          'settings.copyBlockedFallback',
          'Clipboard access was blocked. Copy the JSON manually from the text box below.'
        ),
      });
    }
  };

  const handleLoadBackupJson = () => {
    soundEngine.playPop();
    setJsonTextValue(storage.exportAllData());
    setJsonTextStatus(null);
  };

  const handleRestoreFromJsonText = () => {
    const trimmed = jsonTextValue.trim();
    if (!trimmed) return;
    const success = storage.importAllData(trimmed);
    if (success) {
      soundEngine.playGentleChime();
      setJsonTextStatus({
        type: 'success',
        message: t('settings.importSuccess', 'Data successfully restored!'),
      });
      onReloadAllData();
    } else {
      soundEngine.playPop();
      setJsonTextStatus({
        type: 'error',
        message: t('settings.importError', 'Invalid backup JSON. Please check the content and try again.'),
      });
    }
  };

  const handleCleanPredefinedData = () => {
    soundEngine.playGentleChime();
    storage.cleanAllPredefinedData();
    onReloadAllData();
    setShowCleanConfirm(false);
    setShowResetConfirm(false);
    setCleanSuccessMessage(
      t(
        'settings.cleanSuccess',
        'Workspace cleared. All tasks, habits, spaces, entries, timers, and plans have been removed.'
      )
    );
    scheduleFeedbackClear('clean', () => setCleanSuccessMessage(null), 4500);
  };

  const handleResetDemoData = () => {
    soundEngine.playGentleChime();
    storage.resetToDemoData();
    onReloadAllData();
    setShowResetConfirm(false);
    setShowCleanConfirm(false);
    setResetSuccessMessage(
      t(
        'settings.resetSuccess',
        'Demo data restored! Your previous workspace data has been replaced with sample items.'
      )
    );
    scheduleFeedbackClear('reset', () => setResetSuccessMessage(null), 4500);
  };

  const syncDisplayStatus = getSyncDisplayStatus(sync.phase, sync.pending);
  const syncStatusText =
    syncDisplayStatus === 'syncing'
      ? t('account.statusSyncing', 'Syncing…')
      : syncDisplayStatus === 'offline'
      ? t('account.statusOffline', 'Offline — changes saved locally')
      : syncDisplayStatus === 'error'
      ? t('account.statusError', 'Sync issue')
      : syncDisplayStatus === 'pending'
      ? t('account.statusPending', 'Changes pending')
      : t('account.statusIdle', 'Up to date');
  const accountSummary = auth.user
    ? syncStatusText
    : auth.configured
    ? t('account.signedOutShort', 'Local only')
    : t('account.notConfiguredShort', 'Not configured');

  // Grouped sidebar categories with quiet live summaries
  const categoryGroups: {
    groupLabel: string;
    items: {
      id: SettingsCategoryId;
      label: string;
      desc: string;
      summary: string;
      icon: React.ReactNode;
    }[];
  }[] = [
    {
      groupLabel: t('settings.groupPreferences', 'Preferences'),
      items: [
        {
          id: 'general',
          label: t('settings.catGeneral', 'General & Appearance'),
          desc: t('settings.catGeneralDesc', 'Language, theme, and app installation'),
          summary: appUpdate?.updateAvailable
            ? t('update.availableTitle', 'Update available')
            : `${selectedLocaleMeta.nativeName} · ${
                draftPrefs.theme === 'dark'
                  ? t('settings.themeDark', 'Forest Dark')
                  : t('settings.themeLight', 'Gentle Light')
              }`,
          icon: <Globe className="w-4 h-4" />,
        },
        {
          id: 'audio',
          label: t('settings.catAudio', 'Audio, Motion & Sensory'),
          desc: t('settings.catAudioDesc', 'Reduce motion, sensory tiers, and gentle audio cues'),
          summary: `${
            (draftPrefs.sensoryTier || 'calm') === 'playful'
              ? t('settings.tierPlayfulSummary', 'Playful')
              : (draftPrefs.sensoryTier || 'calm') === 'minimal'
              ? t('settings.tierMinimalSummary', 'Minimal')
              : t('settings.tierCalmSummary', 'Calm')
          } · ${
            draftPrefs.soundEffectsEnabled ?? true
              ? t('settings.soundOnSummary', 'Sound On')
              : t('settings.soundMutedSummary', 'Muted')
          }`,
          icon: (draftPrefs.soundEffectsEnabled ?? true) ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />,
        },
      ],
    },
    {
      groupLabel: t('settings.groupWorkflowAi', 'Workflow & AI'),
      items: [
        {
          id: 'ai',
          label: t('settings.catAi', 'AI & Smart Planner'),
          desc: t('settings.catAiDesc', 'Provider, API keys, test playground, and planner rules'),
          summary: activeBasicPreset
            ? activeBasicPreset.id === 'openrouter' && aiSetupMode === 'advanced'
              ? `OpenRouter · ${openRouterModelInput ? openRouterModelInput.split('/')[1] || openRouterModelInput : 'Default'}`
              : t(activeBasicPreset.nameKey, activeBasicPreset.defaultName)
            : selectedProvider === 'custom'
            ? customModelInput || t('settings.customApiFallback', 'Custom OpenAI')
            : `OpenRouter · ${openRouterModelInput ? openRouterModelInput.split('/')[1] || openRouterModelInput : 'Default'}`,
          icon: <Sparkles className="w-4 h-4" />,
        },
        {
          id: 'workflow',
          label: t('settings.catWorkflow', 'Focus & Navigation'),
          desc: t('settings.catWorkflowDesc', 'Tab order and focus timer presets'),
          summary: t('settings.presetsCountSummary', '{count} presets').replace(
            '{count}',
            localizeDigits(currentFocusPresets.length, selectedLanguage)
          ),
          icon: <Timer className="w-4 h-4" />,
        },
      ],
    },
    {
      groupLabel: t('settings.groupWorkspace', 'Workspace'),
      items: [
        {
          id: 'account',
          label: t('settings.catAccount', 'Account & Sync'),
          desc: t('settings.catAccountDesc', 'Email sign-in and cross-device sync'),
          summary: accountSummary,
          icon: <Cloud className="w-4 h-4" />,
        },
        {
          id: 'data',
          label: t('settings.catData', 'Data & Backup'),
          desc: t('settings.catDataDesc', 'Export, restore, and workspace reset'),
          summary: t('settings.backupSummary', 'JSON export & reset'),
          icon: <Database className="w-4 h-4" />,
        },
      ],
    },
  ];

  const allCategoryItems = categoryGroups.flatMap((g) => g.items);
  const currentCategoryMeta = allCategoryItems.find((item) => item.id === activeCategory) || allCategoryItems[0];

  const lastSyncedText = sync.lastSyncedAt
    ? t('account.lastSynced', 'Last synced: {time}').replace(
        '{time}',
        new Date(sync.lastSyncedAt).toLocaleString(selectedLanguage === 'fa' ? 'fa-IR' : 'en-US')
      )
    : t('account.neverSynced', 'Not synced yet');

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="w-full max-w-6xl mx-auto px-3 sm:px-6 py-2 space-y-5">
      {/* Top Settings Header Bar */}
      <div className="flex flex-col gap-3 pb-4 border-b border-line dark:border-surface-hover">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-accent-tint dark:bg-accent-tint border border-accent/50 flex items-center justify-center p-1.5 shadow-2xs shrink-0">
              <LerniMascot pose="waving" size="xs" interactive={false} />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-2xl font-bold tracking-tight text-ink dark:text-ink truncate">
                {t('settings.title', 'Settings & Preferences')}
              </h2>
              {!hideExtraInfo && (
                <p className="text-xs text-ink-muted dark:text-ink-muted hidden sm:block truncate">
                  {t('settings.subtitle', 'Customize your executive function companion')}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 ms-auto">
            <button
              id="btn-settings-cancel"
              type="button"
              onClick={handleBack}
              className="min-h-[40px] flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface-muted dark:bg-surface-sunk hover:bg-surface-hover dark:hover:bg-surface-hover text-ink dark:text-ink text-xs font-bold border border-line-strong dark:border-line-strong transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title={hasChanges ? t('common.cancel', 'Cancel') : t('common.back', 'Back')}
            >
              {hasChanges ? (
                <X className="w-4 h-4" />
              ) : (
                <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
              )}
              <span>{hasChanges ? t('common.cancel', 'Cancel') : t('common.back', 'Back')}</span>
            </button>

            <button
              id="btn-settings-save"
              type="button"
              onClick={handleDone}
              className="min-h-[40px] px-5 py-2 rounded-xl press bg-accent hover:bg-accent-hover text-xs font-bold text-accent-fg shadow-xs transition-colors duration-150 ease-out flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              title={t('common.save', 'Save')}
            >
              <Check className="w-4 h-4 stroke-[2.5]" />
              <span>{t('common.save', 'Save')}</span>
            </button>
          </div>
        </div>

        {saveValidationError && (
          <div
            ref={validationErrorRef}
            tabIndex={-1}
            id="settings-save-validation-error"
            role="alert"
            className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-danger-soft border border-danger-border text-xs font-semibold text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 text-danger shrink-0" />
              <span>{saveValidationError}</span>
            </div>
            <button
              type="button"
              onClick={() => setSaveValidationError(null)}
              aria-label={t('common.close', 'Close')}
              className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center hover:bg-danger-border/40 text-danger shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {showDiscardConfirm && hasChanges && (
          <div
            ref={discardConfirmRef}
            id="settings-discard-confirm-banner"
            role="alertdialog"
            aria-label={t('settings.discardTitle', 'Discard unsaved changes?')}
            className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3 rounded-xl bg-warning-soft border border-warning-border text-xs text-warning"
          >
            <div className="flex items-center gap-2 min-w-0 font-semibold">
              <AlertCircle className="w-4 h-4 text-warning shrink-0" />
              <span>
                {t('settings.discardConfirmMessage', 'You have unsaved changes. Discard them and leave Settings?')}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0 ms-auto">
              <button
                type="button"
                id="btn-settings-keep-editing"
                onClick={() => {
                  soundEngine.playPop();
                  setShowDiscardConfirm(false);
                  onCancelDiscard?.();
                }}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-surface-raised dark:bg-surface border border-line dark:border-line-strong text-xs font-bold text-ink dark:text-ink hover:bg-surface-muted transition-colors cursor-pointer"
              >
                {t('settings.keepEditing', 'Keep editing')}
              </button>
              <button
                type="button"
                id="btn-settings-confirm-discard"
                onClick={() => {
                  soundEngine.playPop();
                  setShowDiscardConfirm(false);
                  onBack();
                }}
                className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-danger text-white text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer"
              >
                {t('settings.discardChanges', 'Discard')}
              </button>
            </div>
          </div>
        )}

        {hasChanges && !showDiscardConfirm && (
          <div
            id="settings-pending-changes-banner"
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-warning-soft border border-warning-border text-xs font-semibold text-warning"
          >
            <AlertCircle className="w-4 h-4 text-warning shrink-0" />
            <span>
              {t('settings.pendingChangesBanner', 'You have pending changes. Click "Save" to apply.')}
            </span>
          </div>
        )}
      </div>

      {/* Main Split Shell: Side Panel (Desktop) / Category List (Mobile) + Detail Panel */}
      <div className="flex flex-col md:flex-row gap-6 items-start">
        {/* Left Side Panel on Desktop / Settings Index List on Mobile */}
        <aside
          aria-label={t('settings.categoriesAria', 'Settings categories')}
          className={`${mobileShowDetail ? 'hidden md:block' : 'block'} w-full md:w-64 lg:w-72 shrink-0 md:sticky md:top-[84px]`}
        >
          {/* Desktop Sidebar Navigation */}
          <nav className="hidden md:flex flex-col gap-5 rounded-sheet bg-surface-raised dark:bg-surface border border-line dark:border-surface-hover p-3 shadow-xs">
            {categoryGroups.map((group) => (
              <div key={group.groupLabel} className="space-y-1">
                <div className="px-3 py-1 text-xs font-semibold text-ink-muted dark:text-ink-soft">
                  {group.groupLabel}
                </div>
                <div className="space-y-1">
                  {group.items.map((item) => {
                    const isActive = activeCategory === item.id;
                    return (
                      <button
                        key={item.id}
                        id={`settings-sidebar-tab-${item.id}`}
                        type="button"
                        onClick={() => handleSelectCategory(item.id)}
                        className={`w-full min-h-[42px] px-3 py-2 rounded-xl flex items-center gap-3 text-start text-xs transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-accent-tint dark:bg-accent-tint text-ink dark:text-ink font-bold shadow-2xs'
                            : 'text-ink-muted dark:text-ink-muted hover:bg-canvas dark:hover:bg-surface-sunk hover:text-ink dark:hover:text-ink font-medium'
                        }`}
                      >
                        <span
                          className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                            isActive
                              ? 'bg-accent text-accent-fg'
                              : 'bg-surface-muted dark:bg-surface-hover text-ink-muted dark:text-ink-muted'
                          }`}
                        >
                          {item.icon}
                        </span>
                        <span className="truncate flex-1">{item.label}</span>
                        {item.id === 'general' && appUpdate?.updateAvailable && (
                          <>
                            <span
                              aria-hidden="true"
                              className="w-2 h-2 rounded-full bg-accent shrink-0"
                            />
                            <span className="sr-only">
                              {t('update.availableTitle', 'Update available')}
                            </span>
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          {/* Mobile Settings Category List */}
          <div className="md:hidden space-y-4">
            {categoryGroups.map((group) => (
              <div key={group.groupLabel} className="space-y-1.5">
                <div className="px-1.5 text-xs font-semibold text-ink-muted dark:text-ink-soft">
                  {group.groupLabel}
                </div>
                <div className="rounded-2xl bg-surface-raised dark:bg-surface border border-line dark:border-surface-hover divide-y divide-line/75 dark:divide-line overflow-hidden shadow-xs">
                  {group.items.map((item) => (
                    <button
                      key={item.id}
                      id={`settings-mobile-row-${item.id}`}
                      type="button"
                      onClick={() => handleSelectCategory(item.id)}
                      className="w-full min-h-[60px] px-4 py-3 flex items-center justify-between gap-3 text-start hover:bg-canvas-soft dark:hover:bg-surface-sunk active:bg-surface-muted dark:active:bg-surface-hover transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-accent-tint dark:bg-accent-tint border border-accent/40 text-accent-text-strong dark:text-accent flex items-center justify-center shrink-0">
                          {item.icon}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-ink dark:text-ink truncate">
                            {item.label}
                          </div>
                          <div className="text-xs text-ink-muted dark:text-ink-muted truncate mt-0.5">
                            {item.summary}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {item.id === 'general' && appUpdate?.updateAvailable && (
                          <>
                            <span
                              aria-hidden="true"
                              className="w-2 h-2 rounded-full bg-accent shrink-0"
                            />
                            <span className="sr-only">
                              {t('update.availableTitle', 'Update available')}
                            </span>
                          </>
                        )}
                        <ChevronRight className="w-4 h-4 text-ink-muted dark:text-ink-soft shrink-0 rtl:rotate-180" />
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </aside>

        {/* Right Detail Panel (Desktop always visible; Mobile visible when a category is selected) */}
        <section
          aria-live="polite"
          className={`${mobileShowDetail ? 'block' : 'hidden md:block'} flex-1 min-w-0 w-full`}
        >
          {/* Mobile Subheader to return to category list */}
          <div className="md:hidden mb-3 flex items-center justify-between gap-2">
            <button
              id="btn-settings-mobile-back"
              type="button"
              onClick={() => {
                soundEngine.playPop();
                setMobileShowDetail(false);
              }}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-surface-raised dark:bg-surface border border-line-strong dark:border-line-strong hover:bg-surface-hover dark:hover:bg-surface-hover text-xs font-bold text-ink dark:text-ink flex items-center gap-1.5 cursor-pointer shadow-2xs"
            >
              <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
              <span>{t('settings.navAllSettings', 'All Settings')}</span>
            </button>
            <span className="text-xs font-semibold text-ink-muted dark:text-ink-muted truncate">
              {currentCategoryMeta.label}
            </span>
          </div>

          <div className="rounded-sheet sm:rounded-card bg-surface-raised dark:bg-surface border border-line dark:border-surface-hover shadow-sm p-5 sm:p-7 space-y-7">
            {/* Active Category Title Header */}
            <div className="flex items-start gap-3 pb-4 border-b border-line/80 dark:border-line">
              <div className="w-10 h-10 rounded-xl bg-accent-tint dark:bg-accent-tint border border-accent/50 flex items-center justify-center text-accent-text-strong dark:text-accent shrink-0">
                {currentCategoryMeta.icon}
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-base sm:text-lg font-bold text-ink dark:text-ink">
                  {currentCategoryMeta.label}
                </h3>
                {!hideExtraInfo && (
                  <p className="text-xs text-ink-muted dark:text-ink-muted mt-0.5">
                    {currentCategoryMeta.desc}
                  </p>
                )}
              </div>
            </div>

            {/* ==============================================================
                CATEGORY 1: GENERAL & APPEARANCE
               ============================================================== */}
            {activeCategory === 'general' && (
              <div className="space-y-7">
                {/* Language & Direction */}
                <div id="section-settings-language" className="space-y-3">
                  <div>
                    <h4 className="text-sm font-bold text-ink dark:text-ink">
                      {t('settings.languageSection', 'Language & Direction')}
                    </h4>
                    {!hideExtraInfo && (
                      <p className="text-xs text-ink-muted dark:text-ink-muted mt-0.5">
                        {t('settings.languageDesc', 'Select your preferred interface language')}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {SUPPORTED_LOCALES.map((loc) => {
                      const isSelected = selectedLanguage === loc.code;
                      return (
                        <button
                          key={loc.code}
                          id={`btn-lang-${loc.code}`}
                          type="button"
                          onClick={() => handleLanguageChange(loc.code)}
                          className={`p-4 rounded-2xl flex items-center justify-between border transition text-start cursor-pointer min-h-[60px] ${
                            isSelected
                              ? 'bg-accent/15 dark:bg-accent/20 border-accent shadow-xs ring-1 ring-accent'
                              : 'bg-canvas-soft dark:bg-surface-sunk text-ink-muted dark:text-ink-muted border-line dark:border-line-strong hover:bg-accent-tint-hover dark:hover:bg-surface-hover'
                          }`}
                        >
                          <div>
                            <div className="text-xs font-bold text-ink dark:text-ink">{loc.nativeName}</div>
                            <div className="text-xs text-ink-muted dark:text-ink-muted mt-0.5">
                              {loc.directionLabel}
                            </div>
                          </div>
                          {isSelected && (
                            <div className="w-6 h-6 rounded-full bg-accent text-accent-fg flex items-center justify-center shrink-0">
                              <Check className="w-3.5 h-3.5 stroke-[3]" />
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Visual Theme */}
                <div id="section-settings-theme" className="pt-6 border-t border-line/75 dark:border-line space-y-3">
                  <div>
                    <h4 className="text-sm font-bold text-ink dark:text-ink">
                      {t('settings.themeSection', 'Visual Theme')}
                    </h4>
                    {!hideExtraInfo && (
                      <p className="text-xs text-ink-muted dark:text-ink-muted mt-0.5">
                        {t('settings.themeDesc', 'Eye-safe Forest Dark or Gentle Light')}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setDraftPrefs((prev) => ({ ...prev, theme: 'dark' }));
                        soundEngine.playPop();
                      }}
                      className={`min-h-[48px] py-3 px-4 rounded-2xl text-xs font-bold flex items-center justify-center gap-2 border transition cursor-pointer ${
                        draftPrefs.theme === 'dark'
                          ? 'bg-accent text-accent-fg border-accent shadow-xs'
                          : 'bg-canvas-soft dark:bg-surface-sunk text-ink-muted dark:text-ink-muted border-line dark:border-line-strong hover:bg-accent-tint-hover dark:hover:bg-surface-hover'
                      }`}
                    >
                      <Moon className="w-4 h-4" />
                      <span>{t('settings.themeDark', 'Forest Dark')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setDraftPrefs((prev) => ({ ...prev, theme: 'light' }));
                        soundEngine.playPop();
                      }}
                      className={`min-h-[48px] py-3 px-4 rounded-2xl text-xs font-bold flex items-center justify-center gap-2 border transition cursor-pointer ${
                        draftPrefs.theme === 'light'
                          ? 'bg-accent text-accent-fg border-accent shadow-xs'
                          : 'bg-canvas-soft dark:bg-surface-sunk text-ink-muted dark:text-ink-muted border-line dark:border-line-strong hover:bg-accent-tint-hover dark:hover:bg-surface-hover'
                      }`}
                    >
                      <Sun className="w-4 h-4" />
                      <span>{t('settings.themeLight', 'Gentle Light')}</span>
                    </button>
                  </div>
                </div>

                {/* Accent Color */}
                {(() => {
                  const currentAccent = sanitizeHexColor(draftPrefs.accentColor, DEFAULT_ACCENT_COLOR);
                  const isCustomSelected = !ACCENT_COLOR_PRESETS.some(
                    (p) => p.hex.toUpperCase() === currentAccent.toUpperCase()
                  );
                  return (
                    <div id="section-settings-accent" className="pt-6 border-t border-line/75 dark:border-line space-y-3.5">
                      <div className="flex items-start justify-between gap-3 flex-wrap">
                        <div>
                          <h4 className="text-sm font-bold text-ink dark:text-ink flex items-center gap-2">
                            <Palette className="w-4 h-4 text-accent-text dark:text-accent" />
                            <span>{t('settings.accentSection', 'Accent Color')}</span>
                          </h4>
                          {!hideExtraInfo && (
                            <p className="text-xs text-ink-muted dark:text-ink-muted mt-0.5">
                              {t(
                                'settings.accentDesc',
                                'Applies to buttons, active tabs, and highlights in both Light & Dark themes'
                              )}
                            </p>
                          )}
                        </div>

                        {currentAccent !== DEFAULT_ACCENT_COLOR && (
                          <button
                            id="btn-reset-accent-color"
                            type="button"
                            onClick={() => handleAccentColorChange(DEFAULT_ACCENT_COLOR)}
                            className="min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-bold bg-surface-muted dark:bg-surface-hover hover:bg-accent-tint-hover dark:hover:bg-line-strong text-accent-text dark:text-accent border border-line dark:border-line-strong flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>{t('settings.accentReset', 'Reset to Green')}</span>
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                        {ACCENT_COLOR_PRESETS.map((preset) => {
                          const isSelected = currentAccent.toUpperCase() === preset.hex.toUpperCase();
                          const label = t(preset.labelKey, preset.labelEn);
                          return (
                            <button
                              key={preset.id}
                              id={`btn-accent-preset-${preset.id}`}
                              type="button"
                              aria-pressed={isSelected}
                              onClick={() => handleAccentColorChange(preset.hex)}
                              className={`min-h-[46px] px-3 py-2 rounded-2xl border flex items-center gap-2.5 text-start transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                                isSelected
                                  ? 'bg-accent-tint border-accent ring-1 ring-accent shadow-xs'
                                  : 'bg-canvas-soft dark:bg-surface-sunk border-line dark:border-line-strong hover:bg-accent-tint-hover/60 dark:hover:bg-surface-hover'
                              }`}
                            >
                              <span
                                className="w-6 h-6 rounded-full shrink-0 flex items-center justify-center shadow-2xs ring-1 ring-black/10 dark:ring-white/15"
                                style={{ backgroundColor: preset.hex }}
                              >
                                {isSelected && (
                                  <Check
                                    className="w-3.5 h-3.5 stroke-[3]"
                                    style={{ color: getAccentContrastText(preset.hex) }}
                                  />
                                )}
                              </span>
                              <span className="text-xs font-bold text-ink dark:text-ink truncate">
                                {label}
                              </span>
                            </button>
                          );
                        })}

                        {/* Custom Color Picker Tile */}
                        <label
                          id="label-accent-custom-picker"
                          className={`min-h-[46px] px-3 py-2 rounded-2xl border flex items-center gap-2.5 text-start transition cursor-pointer focus-within:ring-2 focus-within:ring-accent ${
                            isCustomSelected
                              ? 'bg-accent-tint border-accent ring-1 ring-accent shadow-xs'
                              : 'bg-canvas-soft dark:bg-surface-sunk border-line dark:border-line-strong hover:bg-accent-tint-hover/60 dark:hover:bg-surface-hover'
                          }`}
                        >
                          <span
                            className="relative w-6 h-6 rounded-full shrink-0 flex items-center justify-center shadow-2xs ring-1 ring-black/15 dark:ring-white/20 overflow-hidden"
                            style={{ backgroundColor: currentAccent }}
                          >
                            <input
                              id="input-accent-custom-color"
                              type="color"
                              aria-label={t('settings.accentCustom', 'Custom')}
                              value={currentAccent}
                              onChange={(e) => handleAccentColorChange(e.target.value, false)}
                              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                            />
                            {isCustomSelected && (
                              <Check
                                className="w-3.5 h-3.5 stroke-[3] pointer-events-none"
                                style={{ color: getAccentContrastText(currentAccent) }}
                              />
                            )}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-ink dark:text-ink truncate">
                              {t('settings.accentCustom', 'Custom')}
                            </div>
                            <div className="text-xs font-mono tabular-nums text-ink-muted dark:text-ink-muted truncate">
                              {currentAccent}
                            </div>
                          </div>
                        </label>
                      </div>
                    </div>
                  );
                })()}

                {/* Compact Interface / Hide Extra Info */}
                <div id="section-settings-interface" className="pt-6 border-t border-line/75 dark:border-line space-y-3">
                  <div className="flex items-center justify-between p-4 rounded-2xl bg-canvas-soft dark:bg-surface-sunk border border-line dark:border-line-strong gap-4">
                    <div className="text-xs min-w-0">
                      <div className="font-bold text-ink dark:text-ink flex items-center gap-2">
                        <EyeOff className="w-4 h-4 text-accent-text dark:text-accent shrink-0" />
                        <span>{t('settings.hideExtraInfo', 'Hide extra tips & descriptions')}</span>
                      </div>
                      {!hideExtraInfo && (
                        <div className="text-ink-muted dark:text-ink-muted text-xs mt-1 leading-relaxed">
                          {t(
                            'settings.hideExtraInfoSub',
                            'Conceal helper subtitles, how-to guides, and onboarding hints once you already know the app'
                          )}
                        </div>
                      )}
                    </div>
                    <Switch
                      aria-label={t('settings.hideExtraInfo', 'Hide extra tips & descriptions')}
                      id="toggle-hide-extra-info"
                      checked={draftPrefs.hideExtraInfo ?? false}
                      onChange={(e) => {
                        const nextVal = e.target.checked;
                        setDraftPrefs((prev) => ({ ...prev, hideExtraInfo: nextVal }));
                        soundEngine.playPop();
                      }}
                    />
                  </div>
                </div>

                {/* Install Application (PWA) */}
                <div id="section-settings-install" className="pt-6 border-t border-line/75 dark:border-line space-y-3">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                      <h4 className="text-sm font-bold text-ink dark:text-ink flex items-center gap-2">
                        <Smartphone className="w-4 h-4 text-accent-text dark:text-accent" />
                        <span>{t('settings.installAppSection', 'Install Application')}</span>
                      </h4>
                      {!hideExtraInfo && (
                        <p className="text-xs text-ink-muted dark:text-ink-muted mt-0.5 leading-relaxed">
                          {t(
                            'settings.installAppDesc',
                            'Install Lerni as a native app on your phone, tablet, or desktop for instant access and distraction-free offline use.'
                          )}
                        </p>
                      )}
                    </div>
                  </div>

                  {isInstalled ? (
                    <div className="p-3.5 rounded-2xl bg-success-soft border border-success-border text-xs font-medium text-success flex items-center gap-3">
                      <CheckCircle2 className="w-5 h-5 text-success shrink-0" />
                      <div>
                        <div className="font-bold text-sm text-success">
                          {t('settings.installedStatusTitle', 'Application Installed & Running')}
                        </div>
                        {!hideExtraInfo && (
                          <div className="text-xs opacity-80 mt-0.5">
                            {t(
                              'settings.appInstalledDesc',
                              'Lerni is running as an installed standalone application on this device.'
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="p-4 rounded-2xl bg-canvas-soft dark:bg-surface-sunk border border-line dark:border-line-strong flex items-center justify-between gap-3 flex-wrap">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-ink dark:text-ink">
                            {t('settings.addToHomeTitle', 'Add to Home Screen & Apps')}
                          </div>
                          {!hideExtraInfo && (
                            <div className="text-xs text-ink-muted dark:text-ink-muted mt-0.5">
                              {t(
                                'settings.installReadyDesc',
                                'Tap the button below to add Lerni to your home screen or desktop application launcher.'
                              )}
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          id="btn-settings-install-app-main"
                          onClick={promptInstall}
                          disabled={isInstalling || (!canInstall && !isIos)}
                          className="min-h-[40px] px-5 py-2.5 rounded-xl press bg-accent hover:bg-accent-hover disabled:opacity-50 text-accent-fg text-xs font-bold shadow-xs flex items-center gap-2 transition-colors duration-150 ease-out cursor-pointer shrink-0"
                        >
                          <Download className="w-4 h-4 stroke-[2.5]" />
                          <span>
                            {isInstalling ? t('settings.installing', 'Installing...') : t('settings.installBtn', 'Install App')}
                          </span>
                        </button>
                      </div>

                      {!hideExtraInfo && (isIos ? (
                        <p className="text-xs text-ink-muted dark:text-ink-muted leading-relaxed">
                          <span className="font-bold text-ink dark:text-ink">
                            {t('settings.iosInstallPrefix', 'Installation on iOS (iPhone / iPad): ')}
                          </span>
                          {t(
                            'settings.installManualIos',
                            'To install on iOS: Tap the Share button in Safari (⎙ / ⎋) and select "Add to Home Screen".'
                          )}
                        </p>
                      ) : !canInstall ? (
                        <p className="text-xs text-ink-muted dark:text-ink-muted leading-relaxed">
                          <span className="font-bold text-ink dark:text-ink">
                            {t('settings.manualInstallPrefix', 'Manual Browser Installation: ')}
                          </span>
                          {t(
                            'settings.installManualGeneral',
                            'To install Lerni: Open your browser menu (⋮ or ⋯) and select "Install Lerni" or "Add to Home screen".'
                          )}
                        </p>
                      ) : null)}
                    </div>
                  )}
                </div>

                {/* App Version Indicator & Updates */}
                <div
                  id="section-settings-version"
                  className="pt-6 border-t border-line/75 dark:border-line space-y-3"
                >
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <h4 className="text-sm font-bold text-ink dark:text-ink">
                        {t('settings.versionSection', 'App Version')}
                      </h4>
                      {!hideExtraInfo && (
                        <p className="text-xs text-ink-muted dark:text-ink-muted mt-0.5">
                          {t('settings.versionDesc', 'Current application release')}
                        </p>
                      )}
                    </div>
                    <span
                      id="settings-app-version"
                      dir="ltr"
                      className="font-mono text-sm font-bold tabular-nums text-ink dark:text-ink shrink-0"
                    >
                      {APP_VERSION}
                    </span>
                  </div>

                  {appUpdate?.updateAvailable ? (
                    <div
                      id="settings-update-available-card"
                      className="p-3.5 rounded-2xl bg-accent-tint border border-accent/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <Download className="w-4 h-4 text-accent-text-strong dark:text-accent shrink-0 mt-0.5" aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-ink dark:text-ink">
                            {t('update.settingsReadyTitle', 'New version ready to install')}
                          </p>
                          <p className="text-xs text-ink-muted dark:text-ink-muted mt-0.5">
                            {t(
                              'update.settingsReadyDesc',
                              'Reload to apply the update. Your local data stays safe.'
                            )}
                          </p>
                        </div>
                      </div>
                      <button
                        id="btn-settings-update-reload"
                        type="button"
                        onClick={appUpdate.applyUpdate}
                        disabled={appUpdate.isApplying}
                        className="min-h-[40px] px-4 py-2 rounded-xl press bg-accent hover:bg-accent-hover disabled:opacity-60 text-accent-fg text-xs font-bold shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer shrink-0 self-start sm:self-auto"
                      >
                        {appUpdate.isApplying ? (
                          <Loader2 className="w-3.5 h-3.5 motion-safe:animate-spin" aria-hidden="true" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>
                          {appUpdate.isApplying
                            ? t('update.updating', 'Updating…')
                            : t('update.updateAndReload', 'Update & reload')}
                        </span>
                      </button>
                    </div>
                  ) : appUpdate ? (
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <button
                        id="btn-settings-check-updates"
                        type="button"
                        onClick={handleCheckForUpdates}
                        disabled={appUpdate.isChecking}
                        className="min-h-[40px] px-3.5 py-2 rounded-xl bg-surface-raised dark:bg-surface-muted hover:bg-surface-hover dark:hover:bg-line-strong border border-line dark:border-line-strong text-ink dark:text-ink text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${appUpdate.isChecking ? 'motion-safe:animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        <span>
                          {appUpdate.isChecking
                            ? t('update.checking', 'Checking…')
                            : t('update.checkBtn', 'Check for updates')}
                        </span>
                      </button>
                      {updateCheckStatus && (
                        <span
                          id="settings-update-check-status"
                          role="status"
                          className="text-xs text-ink-muted dark:text-ink-muted"
                        >
                          {updateCheckStatus === 'up-to-date'
                            ? t('update.upToDate', "You're on the latest version.")
                            : updateCheckStatus === 'offline'
                            ? t('update.offline', "You're offline. Reconnect to check for updates.")
                            : updateCheckStatus === 'dev'
                            ? t('update.devMode', 'Automatic updates run in the published app.')
                            : updateCheckStatus === 'unsupported'
                            ? t('update.unsupported', 'Update checks are not supported in this browser.')
                            : t('update.checkError', 'Could not check for updates right now.')}
                        </span>
                      )}
                    </div>
                  ) : null}
                </div>
              </div>
            )}

            {/* ==============================================================
                CATEGORY 2: AI & SMART PLANNER
               ============================================================== */}
            {activeCategory === 'ai' && (
              <div className="space-y-7">
                {/* Provider & Key Config */}
                <div id="section-settings-ai" className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-ink dark:text-ink">
                        {t('settings.aiProviderSection', 'AI Provider & API Key')}
                      </h4>
                      {!hideExtraInfo && (
                        <p className="text-xs text-ink-muted dark:text-ink-muted mt-0.5">
                          {aiSetupMode === 'basic'
                            ? t('settings.aiBasicDesc', 'Pick a provider, enter your API key, and test the connection')
                            : t(
                                'settings.aiAdvancedDesc',
                                'Connect any custom OpenAI-compatible endpoint, set a model, and test prompts'
                              )}
                        </p>
                      )}
                    </div>

                    {/* Basic vs Advanced Mode Segmented Switch */}
                    <div
                      role="tablist"
                      aria-label={t('settings.aiProviderSection', 'AI Provider & API Key')}
                      className="inline-flex items-center p-1 rounded-xl bg-surface-muted dark:bg-surface-sunk border border-line dark:border-line-strong shrink-0 self-start sm:self-auto"
                    >
                      <button
                        id="btn-ai-mode-basic"
                        type="button"
                        role="tab"
                        aria-selected={aiSetupMode === 'basic'}
                        onClick={() => handleAiSetupModeChange('basic')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors duration-150 ease-out cursor-pointer min-h-[40px] ${
                          aiSetupMode === 'basic'
                            ? 'bg-surface-raised dark:bg-line-strong text-ink dark:text-ink shadow-2xs ring-1 ring-accent/60'
                            : 'text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink'
                        }`}
                      >
                        {t('settings.aiModeBasic', 'Basic')}
                      </button>
                      <button
                        id="btn-ai-mode-advanced"
                        type="button"
                        role="tab"
                        aria-selected={aiSetupMode === 'advanced'}
                        onClick={() => handleAiSetupModeChange('advanced')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors duration-150 ease-out cursor-pointer min-h-[40px] ${
                          aiSetupMode === 'advanced'
                            ? 'bg-surface-raised dark:bg-line-strong text-ink dark:text-ink shadow-2xs ring-1 ring-accent/60'
                            : 'text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink'
                        }`}
                      >
                        {t('settings.aiModeAdvanced', 'Advanced')}
                      </button>
                    </div>
                  </div>

                  <AnimatePresence mode="wait">
                    {aiSetupMode === 'basic' ? (
                      <motion.div
                        key="ai-mode-basic"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={draftPrefs.reduceMotion || osPrefersReducedMotion ? { duration: 0 } : FAST_FADE}
                        className="space-y-4"
                      >
                        {/* Step 1 & 2: Drop-down Provider Selection + API Key & Test */}
                        <div className="p-4 rounded-2xl bg-canvas-soft dark:bg-surface-sunk border border-line dark:border-line-strong space-y-4">
                          <div className="space-y-1.5">
                            <FloatingSelect
                              id="select-basic-ai-provider"
                              label={t('settings.basicStepProvider', '1. Choose AI Provider')}
                              labelBgClassName="bg-canvas-soft dark:bg-surface-sunk"
                              roundedClassName="rounded-xl"
                              value={activeBasicProviderId || ''}
                              onChange={(e) => {
                                const picked = visibleBasicPresets.find((p) => p.id === e.target.value);
                                if (picked) handleSelectBasicProvider(picked);
                              }}
                              selectClassName="text-xs font-bold"
                            >
                              {!activeBasicProviderId && (
                                <option value="" disabled>
                                  {t('settings.selectProviderPlaceholder', 'Select a provider...')}
                                </option>
                              )}
                              {visibleBasicPresets.map((preset) => (
                                <option key={preset.id} value={preset.id}>
                                  {t(preset.nameKey, preset.defaultName)}
                                </option>
                              ))}
                            </FloatingSelect>
                            {activeBasicPreset && !hideExtraInfo && (
                              <p className="text-xs text-ink-muted dark:text-ink-muted">
                                {t(activeBasicPreset.hintKey, activeBasicPreset.defaultHint)}
                              </p>
                            )}
                          </div>

                          {activeBasicPreset ? (
                            <div className="pt-3.5 border-t border-line/75 dark:border-line-strong space-y-3.5">
                              <FloatingInput
                                id="input-basic-api-key"
                                type={showKey ? 'text' : 'password'}
                                dir="ltr"
                                label={`${t('settings.basicStepKey', '2. Enter API Key')} (${t(
                                  activeBasicPreset.nameKey,
                                  activeBasicPreset.defaultName
                                )})`}
                                labelBgClassName="bg-canvas-soft dark:bg-surface-sunk"
                                roundedClassName="rounded-xl"
                                startIcon={<Key className="w-3.5 h-3.5 text-accent" />}
                                value={basicKeyValue}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setTestResult(null);
                                  if (activeBasicPreset.aiProvider === 'openrouter') {
                                    setOpenRouterKeyInput(val);
                                  } else {
                                    setCustomKeyInput(val);
                                  }
                                }}
                                placeholder={activeBasicPreset.keyPlaceholder}
                                inputClassName="text-xs font-mono text-left placeholder:font-sans"
                                endAdornment={
                                  <button
                                    type="button"
                                    onClick={() => setShowKey(!showKey)}
                                    className="p-1.5 rounded-lg text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink transition-colors cursor-pointer"
                                    title={showKey ? 'Hide key' : 'Show key'}
                                  >
                                    {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                  </button>
                                }
                              />

                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <button
                                  id="btn-basic-test-connection"
                                  type="button"
                                  onClick={handleTestConnection}
                                  disabled={testingKey || !basicKeyValue.trim()}
                                  className="min-h-[42px] px-4 py-2.5 rounded-xl press bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg text-xs font-bold shadow-xs transition-colors duration-150 ease-out flex items-center gap-2 cursor-pointer"
                                >
                                  {testingKey ? (
                                    <Hourglass className="w-4 h-4 opacity-80" />
                                  ) : (
                                    <ShieldCheck className="w-4 h-4" />
                                  )}
                                  <span>{t('settings.testKey', 'Test Connection')}</span>
                                </button>

                                {basicKeyValue && (
                                  <button
                                    type="button"
                                    onClick={handleClearKey}
                                    className="min-h-[44px] px-2.5 py-1.5 rounded-xl text-xs text-danger hover:bg-danger-soft font-medium transition-colors cursor-pointer"
                                  >
                                    {t('settings.clearKey', 'Clear key')}
                                  </button>
                                )}
                              </div>

                              <div className="flex items-center justify-between text-xs pt-1 flex-wrap gap-2">
                                {!hideExtraInfo && (
                                  <span className="text-ink-muted dark:text-ink-muted">
                                    {t('settings.storedLocally', 'Stored locally in your browser')}
                                  </span>
                                )}
                                <a
                                  href={activeBasicPreset.keyUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-accent-text dark:text-accent hover:underline font-bold flex items-center gap-1"
                                >
                                  <span>
                                    {t('settings.getApiKeyFrom', 'Get API key from {name}').replace(
                                      '{name}',
                                      activeBasicPreset.keySourceName
                                    )}
                                  </span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </div>
                            </div>
                          ) : (
                            <div className="pt-3.5 border-t border-line/75 dark:border-line-strong flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="flex items-start gap-2.5">
                                <Server className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                                <p className="text-xs text-ink-muted dark:text-ink-muted leading-relaxed">
                                  {t(
                                    'settings.basicCustomActiveNotice',
                                    'A custom endpoint is currently configured. Pick a provider above to switch, or open Advanced mode to edit it.'
                                  )}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleAiSetupModeChange('advanced')}
                                className="min-h-[38px] px-3.5 py-2 rounded-xl bg-surface-raised dark:bg-line hover:bg-surface-hover dark:hover:bg-line-strong text-ink dark:text-ink text-xs font-bold border border-line dark:border-line-strong transition-colors cursor-pointer shrink-0 self-start sm:self-auto"
                              >
                                {t('settings.switchToAdvanced', 'Open Advanced Mode')}
                              </button>
                            </div>
                          )}
                        </div>
                      </motion.div>
                    ) : (
                      <motion.div
                        key="ai-mode-advanced"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={draftPrefs.reduceMotion || osPrefersReducedMotion ? { duration: 0 } : FAST_FADE}
                        className="space-y-4"
                      >
                        {/* Custom OpenAI-Compatible API Configuration */}
                        <div className="p-4 rounded-2xl bg-canvas-soft dark:bg-surface-sunk border border-line dark:border-line-strong space-y-3.5">
                          <div className="flex items-center justify-between">
                            <label className="text-xs font-bold text-ink dark:text-ink flex items-center gap-1.5">
                              <Cpu className="w-3.5 h-3.5 text-accent" />
                              <span>{t('settings.providerCustom', 'Custom OpenAI-Compatible API')}</span>
                            </label>

                            {(draftPrefs.customOpenAiApiKey ||
                              customKeyInput ||
                              customBaseUrlInput ||
                              customModelInput ||
                              customApiVersionInput) && (
                              <button
                                type="button"
                                onClick={handleClearKey}
                                className="text-xs text-danger hover:underline font-medium cursor-pointer"
                              >
                                {t('settings.clearConfig', 'Clear configuration')}
                              </button>
                            )}
                          </div>

                          <form onSubmit={handleSaveCustomKey} className="space-y-3.5 pt-1">
                            <div className="space-y-1.5">
                              <FloatingInput
                                type="text"
                                dir="ltr"
                                label={t('settings.customEndpointLabel', 'API Base URL / Endpoint')}
                                labelBgClassName="bg-canvas-soft dark:bg-surface-sunk"
                                roundedClassName="rounded-xl"
                                startIcon={<Server className="w-3.5 h-3.5 text-accent" />}
                                value={customBaseUrlInput}
                                onChange={(e) => {
                                  setCustomBaseUrlInput(e.target.value);
                                  setDraftPrefs((prev) =>
                                    prev.aiProvider === 'custom' ? prev : { ...prev, aiProvider: 'custom' }
                                  );
                                }}
                                placeholder="https://api.openai.com/v1"
                                inputClassName="text-xs font-mono text-left placeholder:font-sans"
                              />
                              {(customBaseUrlInput || !hideExtraInfo) && (
                                <div className="flex items-center justify-between flex-wrap gap-1.5">
                                  {!hideExtraInfo && (
                                    <p className="text-xs text-ink-muted dark:text-ink-muted">
                                      {t(
                                        'settings.customEndpointHint',
                                        'Works with any OpenAI-compatible /chat/completions endpoint (local or cloud).'
                                      )}
                                    </p>
                                  )}
                                  {customBaseUrlInput && (
                                    <span className="text-xs font-medium text-accent-text dark:text-accent">
                                      {isLocalEndpoint(customBaseUrlInput)
                                        ? t('settings.localServerHint', 'Local server (no key needed)')
                                        : t('settings.cloudEndpointHint', 'Cloud endpoint (Bearer key required)')}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>

                            <div className="space-y-1">
                              <FloatingInput
                                type={showKey ? 'text' : 'password'}
                                dir="ltr"
                                label={t('settings.customApiKeyLabel', 'API Key (Optional for Local)')}
                                labelBgClassName="bg-canvas-soft dark:bg-surface-sunk"
                                roundedClassName="rounded-xl"
                                startIcon={<Key className="w-3.5 h-3.5 text-accent" />}
                                value={customKeyInput}
                                onChange={(e) => {
                                  setCustomKeyInput(e.target.value);
                                  setDraftPrefs((prev) =>
                                    prev.aiProvider === 'custom' ? prev : { ...prev, aiProvider: 'custom' }
                                  );
                                }}
                                placeholder={
                                  customBaseUrlInput && isLocalEndpoint(customBaseUrlInput)
                                    ? t('settings.optionalLocalHint', 'Optional for local servers')
                                    : t('settings.pasteApiKeyPlaceholder', 'Paste API Key (Bearer token)')
                                }
                                inputClassName="text-xs font-mono text-left placeholder:font-sans"
                                endAdornment={
                                  <button
                                    type="button"
                                    onClick={() => setShowKey(!showKey)}
                                    className="p-1.5 rounded-lg text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink transition-colors cursor-pointer"
                                    title={showKey ? 'Hide key' : 'Show key'}
                                  >
                                    {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                  </button>
                                }
                              />
                              {!hideExtraInfo && customBaseUrlInput && isLocalEndpoint(customBaseUrlInput) && (
                                <p className="text-xs text-ink-muted dark:text-ink-soft">
                                  {t('settings.optionalLocalHint', 'Optional for local servers')}
                                </p>
                              )}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <FloatingInput
                                type="text"
                                dir="ltr"
                                label={t('settings.customModelLabel', 'Model Name / ID')}
                                labelBgClassName="bg-canvas-soft dark:bg-surface-sunk"
                                roundedClassName="rounded-xl"
                                startIcon={<Zap className="w-3.5 h-3.5 text-accent" />}
                                value={customModelInput}
                                onChange={(e) => {
                                  setCustomModelInput(e.target.value);
                                  setDraftPrefs((prev) =>
                                    prev.aiProvider === 'custom' ? prev : { ...prev, aiProvider: 'custom' }
                                  );
                                }}
                                placeholder={t('settings.customModelPlaceholder', 'e.g. gpt-4o, llama3.3, deepseek-chat')}
                                inputClassName="text-xs font-mono text-left placeholder:font-sans"
                              />

                              <FloatingInput
                                type="text"
                                dir="ltr"
                                label={t('settings.customApiVersionLabel', 'API Version (Optional)')}
                                labelBgClassName="bg-canvas-soft dark:bg-surface-sunk"
                                roundedClassName="rounded-xl"
                                startIcon={<Sliders className="w-3.5 h-3.5 text-accent" />}
                                value={customApiVersionInput}
                                onChange={(e) => {
                                  setCustomApiVersionInput(e.target.value);
                                  setDraftPrefs((prev) =>
                                    prev.aiProvider === 'custom' ? prev : { ...prev, aiProvider: 'custom' }
                                  );
                                }}
                                placeholder={t('settings.apiVersionPlaceholder', 'e.g. 2024-02-15-preview (Azure)')}
                                inputClassName="text-xs font-mono text-left placeholder:font-sans"
                              />
                            </div>

                            <div className="flex items-center gap-2 pt-1 flex-wrap">
                              <button
                                type="submit"
                                className="min-h-[40px] px-4 py-2 rounded-xl press bg-accent hover:bg-accent-hover text-accent-fg text-xs font-bold shadow-xs transition-colors duration-150 ease-out cursor-pointer"
                              >
                                {t('settings.saveKey', 'Save Configuration')}
                              </button>

                              <button
                                type="button"
                                onClick={handleTestConnection}
                                disabled={testingKey}
                                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-surface-raised dark:bg-surface-muted hover:bg-surface-hover dark:hover:bg-surface-hover disabled:opacity-40 text-ink dark:text-ink text-xs font-bold border border-line-strong dark:border-line-strong transition-colors duration-150 ease-out flex items-center gap-1.5 cursor-pointer"
                              >
                                {testingKey ? (
                                  <Hourglass className="w-3.5 h-3.5 opacity-80" />
                                ) : (
                                  <ShieldCheck className="w-3.5 h-3.5" />
                                )}
                                <span>{t('settings.testKey', 'Test Connection')}</span>
                              </button>
                            </div>
                          </form>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Test Result Feedback Banners */}
                  <AnimatePresence>
                    {keySavedMessage && (
                      <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={FAST_FADE}
                        className="p-3 rounded-xl bg-accent-tint dark:bg-accent-tint border border-accent/50 text-xs font-bold text-accent-text-strong dark:text-accent flex items-center gap-2"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>{keySavedMessage}</span>
                      </motion.div>
                    )}

                    {testResult && (
                      <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={FAST_FADE}
                        className={`p-3 rounded-xl border text-xs font-medium flex items-start gap-2 ${
                          testResult.success
                            ? 'bg-accent-tint dark:bg-accent-tint border-accent/50 text-accent-text-strong dark:text-accent'
                            : 'bg-danger-soft border-danger-border text-danger'
                        }`}
                      >
                        {testResult.success ? (
                          <ShieldCheck className="w-4 h-4 shrink-0 text-accent mt-0.5" />
                        ) : (
                          <AlertCircle className="w-4 h-4 shrink-0 text-danger mt-0.5" />
                        )}
                        <div className="flex-1">
                          <span className="font-bold">
                            {testResult.success
                              ? t('settings.connectionVerifiedPrefix', 'Connection Verified: ')
                              : t('settings.connectionIssuePrefix', 'Connection Issue: ')}
                          </span>
                          <span>{testResult.message}</span>
                        </div>
                        <button
                          aria-label={t('common.close', 'Close')}
                          type="button"
                          onClick={() => setTestResult(null)}
                          className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center -m-2 p-0.5 rounded-full hover:bg-black/10 transition-colors cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Interactive API Key Tester & Single-Turn Query Playground (Advanced Mode) */}
                  {aiSetupMode === 'advanced' && (
                    <div
                      id="section-api-test-playground"
                      className="p-4 sm:p-5 rounded-2xl bg-canvas-soft dark:bg-surface-sunk border border-line dark:border-line-strong space-y-3.5"
                    >
                      <div className="flex items-start gap-2.5">
                        <div className="w-8 h-8 rounded-xl bg-accent-tint dark:bg-accent-tint border border-accent/50 flex items-center justify-center text-accent-text-strong dark:text-accent shrink-0">
                          <Terminal className="w-4 h-4 stroke-[2.5]" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <h4 className="text-xs sm:text-sm font-bold text-ink dark:text-ink">
                            {t('settings.testPlaygroundTitle', 'API Key Tester & Query Playground')}
                          </h4>
                          {!hideExtraInfo && (
                            <p className="text-xs text-ink-muted dark:text-ink-muted mt-0.5">
                              {t(
                                'settings.testPlaygroundDesc',
                                'Send a single-turn prompt to verify your API key and chosen model respond accurately in real time.'
                              )}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Quick Sample Prompts */}
                      <div className="space-y-1.5">
                        <span className="text-xs font-semibold text-ink-muted dark:text-ink-muted">
                          {t('settings.samplePrompts', 'Quick Examples')}
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {[
                            t('settings.samplePrompt1', "What's your name and model version?"),
                            t('settings.samplePrompt2', 'Give 1 micro-step to start when overwhelmed (under 15 words).'),
                            t('settings.samplePrompt3', 'Give 1 practical tip to break task paralysis (under 15 words).'),
                          ].map((sampleQ) => (
                            <button
                              key={sampleQ}
                              type="button"
                              onClick={() => {
                                setTestPromptInput(sampleQ);
                                handleSendTestPrompt(sampleQ);
                              }}
                              disabled={testingPrompt}
                              className="px-2.5 py-1.5 rounded-xl text-xs font-medium bg-surface-raised dark:bg-surface-hover hover:bg-accent-tint dark:hover:bg-line-strong text-ink-muted dark:text-accent-ink-badge border border-line dark:border-line-strong transition-colors cursor-pointer disabled:opacity-50 text-start"
                            >
                              {sampleQ}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Prompt Input & Send */}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleSendTestPrompt();
                        }}
                        className="flex flex-col sm:flex-row sm:items-stretch gap-2"
                      >
                        <FloatingInput
                          type="text"
                          label={t('settings.testPromptLabel', 'Test Prompt')}
                          labelBgClassName="bg-canvas-soft dark:bg-surface-sunk"
                          roundedClassName="rounded-xl"
                          containerClassName="w-full sm:flex-1 min-w-0"
                          value={testPromptInput}
                          onChange={(e) => setTestPromptInput(e.target.value)}
                          placeholder={t(
                            'settings.testPromptPlaceholder',
                            'Type a prompt to test your API key (e.g., What is your model name?)...'
                          )}
                          inputClassName="text-xs"
                        />

                        <button
                          type="submit"
                          disabled={testingPrompt || !testPromptInput.trim()}
                          className="w-full sm:w-auto min-h-[46px] px-4 py-2.5 rounded-xl press bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg text-xs font-bold shadow-xs transition-colors duration-150 ease-out flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                        >
                          {testingPrompt ? (
                            <>
                              <Hourglass className="w-3.5 h-3.5 opacity-80" />
                              <span>{t('settings.testingPrompt', 'Sending Query...')}</span>
                            </>
                          ) : (
                            <>
                              <Send className="w-3.5 h-3.5 stroke-[2.5] rtl:rotate-180" />
                              <span>{t('settings.sendTestPrompt', 'Send Test Query')}</span>
                            </>
                          )}
                        </button>
                      </form>

                      {/* Model Response Container */}
                      <div className="space-y-1.5 pt-1">
                        <div className="flex items-center justify-between text-xs font-bold text-ink dark:text-ink flex-wrap gap-1.5">
                          <span className="flex items-center gap-1.5">
                            <MessageSquare className="w-3.5 h-3.5 text-accent" />
                            <span>{t('settings.testResponseLabel', 'Model Response')}</span>
                          </span>

                          {promptTestResult && (
                            <div className="flex items-center gap-3 text-xs font-medium text-ink-muted dark:text-ink-muted">
                              {promptTestResult.latencyMs > 0 && (
                                <span dir="ltr" className="font-mono tabular-nums inline-block">{promptTestResult.latencyMs}ms</span>
                              )}

                              {promptTestResult.response && (
                                <button
                                  type="button"
                                  onClick={handleCopyTestResponse}
                                  className="hover:text-ink dark:hover:text-ink flex items-center gap-1 cursor-pointer"
                                >
                                  {copiedResponse ? (
                                    <>
                                      <Check className="w-3.5 h-3.5 text-success" />
                                      <span className="text-success font-bold">
                                        {t('settings.copiedResponse', 'Copied!')}
                                      </span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3.5 h-3.5" />
                                      <span>{t('settings.copyResponse', 'Copy')}</span>
                                    </>
                                  )}
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => {
                                  setPromptTestResult(null);
                                  setTestPromptInput('');
                                }}
                                className="text-ink-muted dark:text-ink-muted hover:text-danger transition-colors cursor-pointer"
                              >
                                {t('settings.clearResponse', 'Clear')}
                              </button>
                            </div>
                          )}
                        </div>

                        <div
                          id="api-test-output-box"
                          className={`p-3.5 rounded-xl border text-xs leading-relaxed transition-colors min-h-[72px] flex flex-col justify-center ${
                            testingPrompt
                              ? 'bg-surface-raised dark:bg-surface-muted border-accent/50 text-ink-muted dark:text-ink-muted'
                              : promptTestResult?.success
                              ? 'bg-surface-raised dark:bg-surface-sunk border-accent/50 text-ink dark:text-ink shadow-2xs'
                              : promptTestResult?.error
                              ? 'bg-danger-soft border-danger-border text-danger'
                              : 'bg-surface-raised/60 dark:bg-surface-muted/50 border-dashed border-line dark:border-line-strong text-ink-muted dark:text-ink-soft'
                          }`}
                        >
                          {testingPrompt ? (
                            <div className="flex items-center gap-2 text-xs font-medium text-ink-muted dark:text-accent-ink-badge">
                              <Hourglass className="w-4 h-4 opacity-80 text-accent" />
                              <span>
                                {t('settings.queryingCustomApi', 'Querying Custom API ({model})...').replace(
                                  '{model}',
                                  customModelInput || DEFAULT_CUSTOM_OPENAI_MODEL
                                )}
                              </span>
                            </div>
                          ) : promptTestResult?.success ? (
                            <div className="space-y-1.5">
                              <div className="flex items-center gap-1.5 text-xs font-bold text-success">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>{promptTestResult.model}</span>
                                <span className="text-ink-muted dark:text-ink-soft font-normal font-mono tabular-nums">
                                  · {promptTestResult.timestamp}
                                </span>
                              </div>
                              <div className="whitespace-pre-wrap font-sans text-xs text-ink dark:text-ink selection:bg-accent/30">
                                {promptTestResult.response}
                              </div>
                            </div>
                          ) : promptTestResult?.error ? (
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5 text-xs font-bold text-danger">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                <span>{t('settings.queryFailed', 'Query Failed')}</span>
                              </div>
                              <p className="text-xs text-danger">{promptTestResult.error}</p>
                            </div>
                          ) : (
                            <div className="text-xs text-ink-muted dark:text-ink-soft italic">
                              {t(
                                'settings.noResponseYet',
                                'Type a prompt above or pick a quick example to test your API key response.'
                              )}
                            </div>
                          )}
                        </div>

                        {!hideExtraInfo && (
                          <p className="text-xs text-ink-muted dark:text-ink-soft pt-0.5">
                            {t(
                              'settings.isolatedContextHint',
                              'All queries are completely independent single-turn calls (zero conversation context or history retained).'
                            )}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Smart Planner Custom Instructions */}
                <div
                  id="section-settings-planner-instructions"
                  className="pt-6 border-t border-line/75 dark:border-line space-y-3"
                >
                  <div>
                    <h4 className="text-sm font-bold text-ink dark:text-ink">
                      {t('settings.plannerInstructionsSection', 'Smart Planner Custom Instructions')}
                    </h4>
                    {!hideExtraInfo && (
                      <p className="text-xs text-ink-muted dark:text-ink-muted mt-0.5">
                        {t('settings.plannerInstructionsDesc', 'Persistent rules & preferences for how AI structures your daily schedules')}
                      </p>
                    )}
                  </div>

                  <form onSubmit={handleSavePlannerInstructions} className="space-y-3">
                    <FloatingTextarea
                      label={t('settings.plannerInstructionsSection', 'Smart Planner Custom Instructions')}
                      value={plannerInstructionsInput}
                      onChange={(e) => setPlannerInstructionsInput(e.target.value)}
                      placeholder={t(
                        'settings.plannerInstructionsPlaceholder',
                        'e.g., Never schedule deep work after 4 PM; Always add 15min rest after meetings; Group errands together in the morning...'
                      )}
                      rows={4}
                      textareaClassName="text-xs resize-none"
                    />

                    <div className="flex flex-wrap gap-1.5 items-center">
                      <span className="text-xs font-semibold text-ink-muted dark:text-ink-muted">
                        {t('settings.quickIdeasLabel', 'Quick ideas:')}
                      </span>
                      {[
                        t('settings.quickIdea1', 'No heavy work after 5 PM'),
                        t('settings.quickIdea2', '10min buffer between focus blocks'),
                        t('settings.quickIdea3', 'Put physical tasks in morning'),
                      ].map((idea) => (
                        <button
                          key={idea}
                          type="button"
                          onClick={() => {
                            soundEngine.playPop();
                            setPlannerInstructionsInput((prev) => {
                              const trimmed = prev.trim();
                              return trimmed ? `${trimmed}\n${idea}` : idea;
                            });
                          }}
                          className="text-xs px-2.5 py-1 rounded-lg bg-surface-muted dark:bg-surface-sunk hover:bg-surface-hover text-accent-text dark:text-accent-soft-bright border border-line dark:border-line-strong font-medium transition-colors cursor-pointer"
                        >
                          {idea}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center justify-between pt-1 flex-wrap gap-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={plannerInstructionsInput.trim() === (draftPrefs.plannerCustomInstructions || '')}
                          className="min-h-[40px] px-4 py-2 rounded-xl press bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg text-xs font-bold shadow-xs transition flex items-center gap-1.5 cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>{t('settings.saveInstructions', 'Save Instructions')}</span>
                        </button>

                        {(plannerInstructionsInput || draftPrefs.plannerCustomInstructions) && (
                          <button
                            type="button"
                            onClick={handleClearPlannerInstructions}
                            className="min-h-[40px] px-3 py-2 rounded-xl bg-surface-raised dark:bg-surface-hover text-danger hover:bg-danger-soft text-xs font-bold border border-line dark:border-line-strong transition cursor-pointer"
                          >
                            {t('settings.clearBtn', 'Clear')}
                          </button>
                        )}
                      </div>

                      {!hideExtraInfo && (
                        <span className="text-xs text-ink-muted dark:text-ink-muted">
                          {t('settings.appliedAcrossSchedules', 'Applied across all AI schedules')}
                        </span>
                      )}
                    </div>
                  </form>

                  <AnimatePresence>
                    {instructionsSavedMessage && (
                      <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={FAST_FADE}
                        className="p-2.5 rounded-xl bg-accent-tint dark:bg-accent-tint border border-accent/50 text-xs font-bold text-accent-text-strong dark:text-accent flex items-center gap-2"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>{instructionsSavedMessage}</span>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            )}

            {/* ==============================================================
                CATEGORY 3: FOCUS & NAVIGATION
               ============================================================== */}
            {activeCategory === 'workflow' && (
              <div className="space-y-7">
                {/* Navigation Section Order */}
                <div id="section-settings-navigation" className="space-y-3">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div>
                      <h4 className="text-sm font-bold text-ink dark:text-ink">
                        {t('settings.navOrderSection', 'Navigation Section Order')}
                      </h4>
                      {!hideExtraInfo && (
                        <p className="text-xs text-ink-muted dark:text-ink-muted mt-0.5">
                          {t('settings.navOrderDesc', 'Reorder tabs in the navigation bar')}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handleResetNavOrder}
                      className="min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-bold text-accent-text dark:text-accent bg-surface-muted dark:bg-surface-sunk hover:bg-surface-hover dark:hover:bg-surface-hover border border-line dark:border-line flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{t('settings.resetNavOrder', 'Reset Order')}</span>
                    </button>
                  </div>

                  <div className="space-y-2">
                    {currentNavOrder.map((secId, index) => {
                      const icon = SECTION_ICONS[secId];
                      const label = t(`nav.${secId}`, secId);
                      const isFirst = index === 0;
                      const isLast = index === currentNavOrder.length - 1;

                      return (
                        <div
                          key={secId}
                          className="flex items-center justify-between p-3 sm:p-3.5 rounded-2xl bg-canvas-soft dark:bg-surface-sunk border border-line dark:border-line-strong hover:border-accent/60 transition-colors duration-150 ease-out"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-6 h-6 rounded-full bg-surface-raised dark:bg-surface-muted border border-line dark:border-line-strong flex items-center justify-center text-xs font-bold tabular-nums text-ink-muted dark:text-ink-muted shrink-0">
                              {localizeDigits(index + 1, selectedLanguage)}
                            </span>

                            <div className="w-9 h-9 rounded-xl bg-accent-tint dark:bg-accent-tint text-accent-text dark:text-accent flex items-center justify-center shrink-0">
                              {icon}
                            </div>

                            <div className="min-w-0">
                              <h5 className="font-bold text-sm text-ink dark:text-ink truncate">{label}</h5>
                              {index >= 4 && (
                                <p className="text-xs text-ink-muted dark:text-ink-muted truncate">
                                  {t('settings.navMoreSlotHint', 'Shown in More menu')}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleMoveNavSection(index, 'up')}
                              disabled={isFirst}
                              aria-label={t('settings.moveItemUp', 'Move {label} up').replace('{label}', label)}
                              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-surface-raised dark:bg-surface-muted border border-line-strong dark:border-line-strong text-ink dark:text-ink hover:bg-surface-hover dark:hover:bg-surface-hover disabled:opacity-30 disabled:pointer-events-none transition-colors duration-150 ease-out cursor-pointer"
                              title={t('settings.moveUp', 'Move up')}
                            >
                              <ArrowUp className="w-4 h-4 stroke-[2.5]" />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleMoveNavSection(index, 'down')}
                              disabled={isLast}
                              aria-label={t('settings.moveItemDown', 'Move {label} down').replace('{label}', label)}
                              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-surface-raised dark:bg-surface-muted border border-line-strong dark:border-line-strong text-ink dark:text-ink hover:bg-surface-hover dark:hover:bg-surface-hover disabled:opacity-30 disabled:pointer-events-none transition-colors duration-150 ease-out cursor-pointer"
                              title={t('settings.moveDown', 'Move down')}
                            >
                              <ArrowDown className="w-4 h-4 stroke-[2.5]" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Timer Tabs Order */}
                <div id="section-settings-timer-tabs" className="pt-6 border-t border-line/75 dark:border-line space-y-3">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div>
                      <h4 className="text-sm font-bold text-ink dark:text-ink">
                        {t('settings.timerTabOrderSection', 'Timer Tabs Order')}
                      </h4>
                      {!hideExtraInfo && (
                        <p className="text-xs text-ink-muted dark:text-ink-muted mt-0.5">
                          {t('settings.timerTabOrderDesc', 'Reorder Focus and Tracker tabs in the Timer section')}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handleResetTimerTabOrder}
                      className="min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-bold text-accent-text dark:text-accent bg-surface-muted dark:bg-surface-sunk hover:bg-surface-hover dark:hover:bg-surface-hover border border-line dark:border-line flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{t('settings.resetTimerTabOrder', 'Reset Tabs Order')}</span>
                    </button>
                  </div>

                  <div className="space-y-2">
                    {currentFocusTabOrder.map((tabId, index) => {
                      const isFocus = tabId === 'focus';
                      const icon = isFocus ? <Timer className="w-5 h-5" /> : <Clock className="w-5 h-5" />;
                      const label = isFocus ? t('timer.tabFocus') : t('timer.tabTracker');
                      const desc = isFocus ? t('settings.timerFocusDesc') : t('settings.timerTrackerDesc');
                      const isFirst = index === 0;
                      const isLast = index === currentFocusTabOrder.length - 1;

                      return (
                        <div
                          key={tabId}
                          className="flex items-center justify-between p-3 sm:p-3.5 rounded-2xl bg-canvas-soft dark:bg-surface-sunk border border-line dark:border-line-strong hover:border-accent/60 transition-colors duration-150 ease-out"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-6 h-6 rounded-full bg-surface-raised dark:bg-surface-muted border border-line dark:border-line-strong flex items-center justify-center text-xs font-bold tabular-nums text-ink-muted dark:text-ink-muted shrink-0">
                              {localizeDigits(index + 1, selectedLanguage)}
                            </span>

                            <div className="w-9 h-9 rounded-xl bg-accent-tint dark:bg-accent-tint text-accent-text dark:text-accent flex items-center justify-center shrink-0">
                              {icon}
                            </div>

                            <div className="min-w-0">
                              <h5 className="font-bold text-sm text-ink dark:text-ink truncate">{label}</h5>
                              {!hideExtraInfo && (
                                <p className="text-xs text-ink-muted dark:text-ink-muted truncate hidden sm:block">{desc}</p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleMoveTimerTab(index, 'up')}
                              disabled={isFirst}
                              aria-label={t('settings.moveItemUp', 'Move {label} up').replace('{label}', label)}
                              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-surface-raised dark:bg-surface-muted border border-line-strong dark:border-line-strong text-ink dark:text-ink hover:bg-surface-hover dark:hover:bg-surface-hover disabled:opacity-30 disabled:pointer-events-none transition-colors duration-150 ease-out cursor-pointer"
                              title={t('settings.moveUp', 'Move up')}
                            >
                              <ArrowUp className="w-4 h-4 stroke-[2.5]" />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleMoveTimerTab(index, 'down')}
                              disabled={isLast}
                              aria-label={t('settings.moveItemDown', 'Move {label} down').replace('{label}', label)}
                              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-surface-raised dark:bg-surface-muted border border-line-strong dark:border-line-strong text-ink dark:text-ink hover:bg-surface-hover dark:hover:bg-surface-hover disabled:opacity-30 disabled:pointer-events-none transition-colors duration-150 ease-out cursor-pointer"
                              title={t('settings.moveDown', 'Move down')}
                            >
                              <ArrowDown className="w-4 h-4 stroke-[2.5]" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Focus Timer Presets Customization */}
                <div className="pt-6 border-t border-line/75 dark:border-line space-y-3">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div>
                      <h4 className="text-sm font-bold text-ink dark:text-ink">
                        {t('focus.presetsTitle', 'Focus Timer Presets')}
                      </h4>
                      {!hideExtraInfo && (
                        <p className="text-xs text-ink-muted dark:text-ink-muted mt-0.5">
                          {t(
                            'focus.presetsDesc',
                            'Customize, add, or delete the timer durations and modes available in your focus sessions.'
                          )}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        id="btn-settings-add-preset"
                        onClick={handleOpenSettingsAddPreset}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl press bg-accent hover:bg-accent-hover text-accent-fg text-xs font-bold shadow-xs flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                        <span>{t('focus.addPreset', 'Add Preset')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleResetSettingsPresets}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl bg-surface-muted dark:bg-surface-sunk hover:bg-surface-hover dark:hover:bg-surface-hover text-accent-text dark:text-accent text-xs font-bold border border-line dark:border-line flex items-center gap-1.5 transition-colors cursor-pointer"
                        title={t('focus.resetPresets', 'Reset to Defaults')}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">{t('focus.resetPresets', 'Reset to Defaults')}</span>
                      </button>
                    </div>
                  </div>

                  {settingsPresetSuccess && (
                    <div className="p-2.5 rounded-xl bg-success-soft border border-success-border text-xs font-bold text-success flex items-center gap-2">
                      <Check className="w-4 h-4 text-success shrink-0" />
                      <span>{settingsPresetSuccess}</span>
                    </div>
                  )}

                  {settingsPresetError && (
                    <div className="p-2.5 rounded-xl bg-danger-soft border border-danger-border text-xs font-bold text-danger flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 text-danger shrink-0" />
                      <span>{settingsPresetError}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    {currentFocusPresets.map((preset) => {
                      const localized = getLocalizedFocusPreset(preset, selectedLanguage);
                      return (
                        <div
                          key={preset.id}
                          className="p-3 rounded-2xl bg-canvas-soft dark:bg-surface-sunk border border-line dark:border-line-strong flex items-center justify-between gap-2.5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-9 h-9 rounded-xl bg-surface-raised dark:bg-surface-muted border border-line dark:border-line-strong flex items-center justify-center text-lg shrink-0 shadow-2xs">
                              {preset.icon || '⏱️'}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 text-xs truncate">
                                <span className="font-bold text-ink dark:text-ink truncate">
                                  {localized.label}
                                </span>
                                <span className="text-ink-muted dark:text-ink-soft">·</span>
                                <span className="font-semibold text-accent-text dark:text-accent tabular-nums shrink-0">
                                  {preset.minutes === 0
                                    ? t('focus.modeFlow', 'Flowmodoro')
                                    : `${localizeDigits(preset.minutes, selectedLanguage)} ${t('focus.minsUnit')}`}
                                </span>
                              </div>
                              {!hideExtraInfo && localized.desc && (
                                <p className="text-xs text-ink-muted dark:text-ink-muted truncate mt-0.5">
                                  {localized.desc}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              aria-label={t('focus.editPreset', 'Edit Preset')}
                              type="button"
                              onClick={() => handleOpenSettingsEditPreset(preset)}
                              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg bg-surface-raised dark:bg-surface-muted hover:bg-accent-tint dark:hover:bg-surface-hover text-ink dark:text-ink border border-line-strong dark:border-line-strong transition cursor-pointer shadow-2xs"
                              title={t('focus.editPreset', 'Edit Preset')}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>

                            <button
                              aria-label={t('focus.deletePreset', 'Delete Preset')}
                              type="button"
                              onClick={() => handleDeleteSettingsPreset(preset.id)}
                              disabled={currentFocusPresets.length <= 1}
                              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg bg-surface-raised dark:bg-surface-muted hover:bg-danger-soft text-ink-muted dark:text-ink/80 hover:text-danger border border-line-strong dark:border-line-strong disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer shadow-2xs"
                              title={t('focus.deletePreset', 'Delete Preset')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* ==============================================================
                CATEGORY 4: AUDIO, MOTION & SENSORY
               ============================================================== */}
            {activeCategory === 'audio' && (
              <div id="section-settings-audio" className="space-y-7">
                {/* Motion & Sensory Controls */}
                <div id="section-settings-motion" className="space-y-4">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                      <h4 className="text-sm font-bold text-ink dark:text-ink">
                        {t('settings.motionSection', 'Motion & Sensory Preferences')}
                      </h4>
                      {!hideExtraInfo && (
                        <p className="text-xs text-ink-muted dark:text-ink-muted mt-0.5">
                          {t('settings.motionDesc', 'Control animations, rewards, and visual stimulation across the app')}
                        </p>
                      )}
                    </div>

                    {osPrefersReducedMotion && (
                      <span className="px-2.5 py-1 rounded-xl bg-accent-tint dark:bg-accent-tint border border-accent/50 text-xs font-bold text-accent-text-strong dark:text-accent">
                        {t('settings.osReducedMotionActive', 'OS Reduce Motion is active')}
                      </span>
                    )}
                  </div>

                  {/* Reduce Motion Toggle */}
                  <div className="flex items-center justify-between p-4 rounded-2xl bg-canvas-soft dark:bg-surface-sunk border border-line dark:border-line-strong gap-4">
                    <div className="text-xs">
                      <div className="font-bold text-ink dark:text-ink">
                        {t('settings.reduceMotion', 'Reduce Motion')}
                      </div>
                      {!hideExtraInfo && (
                        <div className="text-ink-muted dark:text-ink-muted text-xs mt-0.5 leading-relaxed">
                          {t(
                            'settings.reduceMotionSub',
                            'Replace transitions with gentle fades or instant updates, and prevent automatic motion.'
                          )}
                        </div>
                      )}
                    </div>
                    <Switch
                      aria-label={t('settings.reduceMotion', 'Reduce Motion')}
                      id="toggle-reduce-motion"
                      checked={draftPrefs.reduceMotion ?? false}
                      onChange={(e) => {
                        const nextVal = e.target.checked;
                        setDraftPrefs((prev) => ({ ...prev, reduceMotion: nextVal }));
                        soundEngine.playPop();
                      }}
                    />
                  </div>

                  {/* Sensory Tiers */}
                  <div className="space-y-2.5 pt-1">
                    <div>
                      <h5 className="text-xs font-bold text-ink dark:text-ink">
                        {t('settings.sensoryTiersTitle', 'Sensory Tiers')}
                      </h5>
                      {!hideExtraInfo && (
                        <p className="text-xs text-ink-muted dark:text-ink-muted mt-0.5">
                          {t('settings.sensoryTiersDesc', 'Choose the level of celebratory rewards and visual feedback')}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {(
                        [
                          {
                            id: 'calm' as SensoryTier,
                            label: t('settings.tierCalm', 'Calm'),
                            desc: t('settings.tierCalmDesc', 'Soft fades, subtle checkmarks, zero screen-wide effects.'),
                            icon: <Feather className="w-4 h-4" />,
                            isDefault: true,
                          },
                          {
                            id: 'playful' as SensoryTier,
                            label: t('settings.tierPlayful', 'Playful'),
                            desc: t('settings.tierPlayfulDesc', 'Gentle celebrations and extra visual rewards on completions.'),
                            icon: <Sparkles className="w-4 h-4" />,
                            isDefault: false,
                          },
                          {
                            id: 'minimal' as SensoryTier,
                            label: t('settings.tierMinimal', 'Minimal / None'),
                            desc: t('settings.tierMinimalDesc', 'Instant state changes with zero motion or visual effects.'),
                            icon: <Ban className="w-4 h-4" />,
                            isDefault: false,
                          },
                        ] as const
                      ).map((tier) => {
                        const isSelected = (draftPrefs.sensoryTier || 'calm') === tier.id;
                        return (
                          <button
                            key={tier.id}
                            id={`btn-sensory-tier-${tier.id}`}
                            type="button"
                            onClick={() => {
                              setDraftPrefs((prev) => ({ ...prev, sensoryTier: tier.id }));
                              soundEngine.playPop();
                            }}
                            className={`p-3.5 rounded-2xl border text-start flex flex-col justify-between gap-2 transition-colors duration-150 ease-out cursor-pointer ${
                              isSelected
                                ? 'bg-accent/15 dark:bg-accent/20 border-accent ring-1 ring-accent shadow-xs'
                                : 'bg-canvas-soft dark:bg-surface-sunk border-line dark:border-line-strong hover:bg-accent-tint-hover/70 dark:hover:bg-surface-hover'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 w-full">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${
                                    isSelected
                                      ? 'bg-accent text-accent-fg'
                                      : 'bg-surface-raised dark:bg-surface-muted text-ink dark:text-ink border border-line dark:border-line-strong'
                                  }`}
                                >
                                  {tier.icon}
                                </span>
                                <span className="text-xs font-bold text-ink dark:text-ink truncate">
                                  {tier.label}
                                </span>
                              </div>

                              {tier.isDefault && (
                                <span className="px-1.5 py-0.5 rounded-md bg-accent-tint dark:bg-accent-tint text-xs font-bold text-accent-text-strong dark:text-accent shrink-0">
                                  {t('settings.tierDefaultBadge', 'Default')}
                                </span>
                              )}
                            </div>

                            {!hideExtraInfo && (
                              <p className="text-xs text-ink-muted dark:text-ink-muted leading-relaxed">
                                {tier.desc}
                              </p>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Audio Cues */}
                <div className="pt-6 border-t border-line/75 dark:border-line space-y-4">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div>
                      <h4 className="text-sm font-bold text-ink dark:text-ink">
                        {t('settings.audioSection', 'Audio & Sensory Cues')}
                      </h4>
                      {!hideExtraInfo && (
                        <p className="text-xs text-ink-muted dark:text-ink-muted mt-0.5">
                          {t('settings.audioDesc', 'Haptic audio clicks & completion chimes')}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => soundEngine.playGentleChime()}
                      className="min-h-[44px] px-3 py-1.5 rounded-xl bg-surface-raised dark:bg-surface-muted hover:bg-surface-hover dark:hover:bg-surface-hover text-xs font-bold text-ink dark:text-ink border border-line-strong dark:border-line-strong flex items-center gap-1.5 shadow-2xs cursor-pointer"
                      title={t('settings.playTestChime', 'Play test chime')}
                    >
                      <Volume1 className="w-3.5 h-3.5" />
                      <span>{t('common.test', 'Test')}</span>
                    </button>
                  </div>

                  <div className="space-y-3">
                    {/* Master UI Sounds */}
                    <div className="flex items-center justify-between p-4 rounded-2xl bg-canvas-soft dark:bg-surface-sunk border border-line dark:border-line-strong gap-4">
                      <div className="text-xs">
                        <div className="font-bold text-ink dark:text-ink">
                          {t('settings.uiSounds', 'UI Sound Effects')}
                        </div>
                        {!hideExtraInfo && (
                          <div className="text-ink-muted dark:text-ink-muted text-xs mt-0.5">
                            {t('settings.uiSoundsSub', 'Subtle pops, navigation taps, and feedback')}
                          </div>
                        )}
                      </div>
                      <Switch
                        aria-label={t('settings.uiSounds', 'UI Sound Effects')}
                        checked={draftPrefs.soundEffectsEnabled ?? true}
                        onChange={(e) => {
                          const isEnabled = e.target.checked;
                          setDraftPrefs((prev) => ({ ...prev, soundEffectsEnabled: isEnabled }));
                          if (isEnabled) {
                            soundEngine.playPop();
                          }
                        }}
                      />
                    </div>

                    {/* Harmonic Completion Chime */}
                    <div
                      className={`flex items-center justify-between p-4 rounded-2xl bg-canvas-soft dark:bg-surface-sunk border border-line dark:border-line-strong gap-4 transition-opacity ${
                        !(draftPrefs.soundEffectsEnabled ?? true) ? 'opacity-50 pointer-events-none' : ''
                      }`}
                    >
                      <div className="text-xs">
                        <div className="font-bold text-ink dark:text-ink">
                          {t('settings.taskChimes', 'Task Completion Chimes')}
                        </div>
                        {!hideExtraInfo && (
                          <div className="text-ink-muted dark:text-ink-muted text-xs mt-0.5">
                            {t('settings.taskChimesSub', 'Gentle arpeggio on task done & timer finish')}
                          </div>
                        )}
                      </div>
                      <Switch
                        aria-label={t('settings.taskChimes', 'Task Completion Chimes')}
                        disabled={!(draftPrefs.soundEffectsEnabled ?? true)}
                        checked={(draftPrefs.soundAlerts ?? true) && (draftPrefs.soundEffectsEnabled ?? true)}
                        onChange={(e) => {
                          const isAlerts = e.target.checked;
                          setDraftPrefs((prev) => ({ ...prev, soundAlerts: isAlerts }));
                          if (isAlerts && (draftPrefs.soundEffectsEnabled ?? true)) {
                            soundEngine.playGentleChime();
                          }
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ==============================================================
                ACCOUNT & SYNC
               ============================================================== */}
            {activeCategory === 'account' && (
              <div id="section-settings-account" tabIndex={-1} className="space-y-4 focus:outline-none">
                <div>
                  <h4 className="text-sm font-bold text-ink dark:text-ink">
                    {t('account.title', 'Account & Sync')}
                  </h4>
                  {!hideExtraInfo && (
                    <p className="text-xs text-ink-muted dark:text-ink-muted mt-0.5">
                      {t(
                        'account.desc',
                        'Sign in to sync your data across devices. Changes stay on this device until you tap Sync now.'
                      )}
                    </p>
                  )}
                </div>

                <div className="p-4 rounded-2xl bg-canvas-soft dark:bg-surface-sunk border border-line dark:border-line-strong space-y-3">
                  {!auth.configured ? (
                    <p className="text-xs text-ink-muted dark:text-ink-muted leading-relaxed">
                      {t(
                        'account.notConfigured',
                        'Cloud sync is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to your environment.'
                      )}
                    </p>
                  ) : auth.user ? (
                    <>
                      <div className="flex items-center gap-2 text-xs font-bold text-ink dark:text-ink">
                        <Cloud className="w-4 h-4 text-accent-text-strong dark:text-accent shrink-0" />
                        <span className="truncate">
                          {t('account.signedInAs', 'Signed in as {email}').replace(
                            '{email}',
                            auth.user.email || auth.user.id
                          )}
                        </span>
                      </div>
                      <div className="text-xs text-ink-muted dark:text-ink-muted space-y-1">
                        <p>{syncStatusText}</p>
                        <p>{lastSyncedText}</p>
                      </div>
                      {(sync.error || auth.error) && (
                        <div className="p-2.5 rounded-xl bg-danger-soft border border-danger-border text-xs font-bold text-danger flex items-center gap-2">
                          <AlertCircle className="w-4 h-4 shrink-0 text-danger" />
                          <span>{sync.error || auth.error}</span>
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            void sync.syncNow();
                          }}
                          disabled={sync.phase === 'syncing'}
                          className="min-h-[40px] px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover disabled:opacity-50 text-accent-fg text-xs font-bold shadow-xs flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          {sync.phase === 'syncing' ? (
                            <Loader2 className="w-4 h-4 motion-safe:animate-spin" />
                          ) : (
                            <RefreshCw className="w-4 h-4" />
                          )}
                          <span>{t('account.syncNow', 'Sync now')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            soundEngine.playPop();
                            if (sync.pending) {
                              setShowSignOutConfirm(true);
                              return;
                            }
                            void auth.signOut();
                          }}
                          className="min-h-[40px] px-4 py-2 rounded-xl bg-surface-raised dark:bg-surface-muted hover:bg-surface-hover disabled:opacity-50 text-ink dark:text-ink text-xs font-bold border border-line-strong dark:border-line-strong flex items-center gap-2 transition-colors cursor-pointer"
                          disabled={auth.busy}
                        >
                          <LogOut className="w-4 h-4" />
                          <span>{t('account.signOut', 'Sign out')}</span>
                        </button>
                      </div>
                      {showSignOutConfirm && sync.pending && (
                        <div
                          role="alertdialog"
                          aria-label={t('account.signOut', 'Sign out')}
                          className="p-3 rounded-xl bg-warning-soft border border-warning-border space-y-2.5 text-xs text-warning"
                        >
                          <p className="font-semibold leading-relaxed">
                            {t(
                              'account.signOutPendingConfirm',
                              'You have unsynced changes. They will stay saved on this device for this account until you sign back in and sync.'
                            )}
                          </p>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setShowSignOutConfirm(false)}
                              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-surface-raised dark:bg-surface border border-line dark:border-line-strong text-xs font-bold text-ink dark:text-ink hover:bg-surface-muted cursor-pointer"
                            >
                              {t('common.cancel', 'Cancel')}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setShowSignOutConfirm(false);
                                void auth.signOut();
                              }}
                              disabled={auth.busy}
                              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-warning text-surface-raised dark:text-canvas text-xs font-bold hover:opacity-90 disabled:opacity-50 cursor-pointer"
                            >
                              {t('account.signOutConfirmBtn', 'Sign out anyway')}
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <p className="text-xs text-ink-muted dark:text-ink-muted">
                        {t('account.localOnly', 'Not signed in — data stays on this device')}
                      </p>
                      <AccountAuthForm auth={auth} idPrefix="account" />
                    </>
                  )}
                  {auth.configured && (
                    <p className="text-[11px] text-ink-muted dark:text-ink-muted leading-relaxed">
                      {t(
                        'account.privacyNote',
                        'AI provider keys stay on this device and are never synced.'
                      )}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* ==============================================================
                CATEGORY 6: DATA & BACKUP
               ============================================================== */}
            {activeCategory === 'data' && (
              <div id="section-settings-backup" className="space-y-6">
                {/* Export & Restore */}
                <div className="space-y-3">
                  <div>
                    <h4 className="text-sm font-bold text-ink dark:text-ink">
                      {t('settings.backupSection', 'Backup & Data')}
                    </h4>
                    {!hideExtraInfo && (
                      <p className="text-xs text-ink-muted dark:text-ink-muted mt-0.5">
                        {t('settings.backupDesc', 'Export or restore your workspace locally')}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={handleExport}
                      className="min-h-[44px] py-2.5 px-4 rounded-2xl bg-canvas-soft dark:bg-surface-sunk hover:bg-accent-tint-hover dark:hover:bg-line-strong text-accent-text-strong dark:text-accent-soft-bright text-xs font-bold border border-line dark:border-line-strong shadow-2xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>{t('settings.exportBtn', 'Export JSON')}</span>
                    </button>

                    <label className="min-h-[44px] py-2.5 px-4 rounded-2xl bg-canvas-soft dark:bg-surface-sunk hover:bg-accent-tint-hover dark:hover:bg-line-strong text-accent-text-strong dark:text-accent-soft-bright text-xs font-bold border border-line dark:border-line-strong shadow-2xs flex items-center justify-center gap-2 cursor-pointer transition-colors">
                      <Upload className="w-4 h-4" />
                      <span>{t('settings.restoreBtn', 'Restore JSON')}</span>
                      <input type="file" accept=".json" onChange={handleImportFile} className="hidden" />
                    </label>
                  </div>

                  {importStatus && (
                    <div
                      className={`p-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                        importStatus.type === 'success'
                          ? 'bg-success-soft border-success-border text-success'
                          : 'bg-danger-soft border-danger-border text-danger'
                      }`}
                    >
                      {importStatus.type === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-success" />
                      ) : (
                        <AlertCircle className="w-4 h-4 shrink-0 text-danger" />
                      )}
                      <span>{importStatus.message}</span>
                    </div>
                  )}
                </div>

                {/* Copy / Paste JSON Text Backup */}
                <div
                  id="section-settings-backup-text"
                  className="pt-6 border-t border-line/75 dark:border-line space-y-3"
                >
                  <div>
                    <h4 className="text-sm font-bold text-ink dark:text-ink">
                      {t('settings.jsonTextSection', 'Copy / Paste JSON Text')}
                    </h4>
                    {!hideExtraInfo && (
                      <p className="text-xs text-ink-muted dark:text-ink-muted mt-0.5">
                        {t(
                          'settings.jsonTextDesc',
                          'Copy your backup data as text or paste raw JSON to restore if you cannot use files.'
                        )}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      id="btn-copy-json-backup"
                      onClick={handleCopyBackupJson}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-canvas-soft dark:bg-surface-sunk hover:bg-accent-tint-hover dark:hover:bg-line-strong text-accent-text-strong dark:text-accent-soft-bright text-xs font-bold border border-line dark:border-line-strong shadow-2xs flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      {jsonCopySuccess ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                      <span>
                        {jsonCopySuccess
                          ? t('settings.copiedJsonBtn', 'JSON Copied!')
                          : t('settings.copyJsonBtn', 'Copy JSON Backup')}
                      </span>
                    </button>

                    <button
                      type="button"
                      id="btn-load-json-text"
                      onClick={handleLoadBackupJson}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-surface-raised dark:bg-surface-muted hover:bg-surface-hover dark:hover:bg-surface-hover text-ink dark:text-ink text-xs font-bold border border-line-strong dark:border-line-strong flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{t('settings.loadJsonBtn', 'Show JSON Text')}</span>
                    </button>
                  </div>

                  <FloatingTextarea
                    id="textarea-backup-json"
                    dir="ltr"
                    rows={5}
                    label={t('settings.jsonBackupLabel', 'JSON Backup Data')}
                    value={jsonTextValue}
                    onChange={(e) => {
                      setJsonTextValue(e.target.value);
                      if (jsonTextStatus) setJsonTextStatus(null);
                    }}
                    placeholder={t('settings.jsonTextPlaceholder', 'Paste your exported JSON backup text here...')}
                    textareaClassName="text-xs font-mono text-left placeholder:font-sans resize-y"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      id="btn-restore-json-text"
                      onClick={handleRestoreFromJsonText}
                      disabled={!jsonTextValue.trim()}
                      className="min-h-[40px] px-4 py-2 rounded-xl press bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg text-xs font-bold shadow-xs flex items-center gap-2 transition cursor-pointer"
                    >
                      <Upload className="w-4 h-4" />
                      <span>{t('settings.restoreJsonTextBtn', 'Restore from JSON Text')}</span>
                    </button>

                    {jsonTextValue && (
                      <button
                        type="button"
                        id="btn-clear-json-text"
                        onClick={() => {
                          soundEngine.playPop();
                          setJsonTextValue('');
                          setJsonTextStatus(null);
                        }}
                        className="min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-bold text-ink-muted dark:text-ink-muted hover:bg-surface-muted dark:hover:bg-surface-hover transition-colors cursor-pointer"
                      >
                        {t('settings.clearResponse', 'Clear')}
                      </button>
                    )}
                  </div>

                  {jsonTextStatus && (
                    <div
                      className={`p-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                        jsonTextStatus.type === 'success'
                          ? 'bg-success-soft border-success-border text-success'
                          : 'bg-danger-soft border-danger-border text-danger'
                      }`}
                    >
                      {jsonTextStatus.type === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-success" />
                      ) : (
                        <AlertCircle className="w-4 h-4 shrink-0 text-danger" />
                      )}
                      <span>{jsonTextStatus.message}</span>
                    </div>
                  )}
                </div>

                {/* Clean All Predefined Data (Start Fresh) */}
                <div className="pt-6 border-t border-line/75 dark:border-line space-y-4">
                  <div className="p-4 rounded-2xl bg-canvas-soft dark:bg-surface-sunk border border-line dark:border-line-strong space-y-3">
                    <div className="flex items-start gap-3">
                      <div className="w-8 h-8 rounded-xl bg-warning-soft border border-warning-border text-warning flex items-center justify-center shrink-0">
                        <Eraser className="w-4 h-4" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <h4 className="text-xs sm:text-sm font-bold text-ink dark:text-ink">
                          {t('settings.cleanWorkspaceBtn', 'Clean All Predefined Tasks & Habits')}
                        </h4>
                        {!hideExtraInfo && (
                          <p className="text-xs text-ink-muted dark:text-ink-muted leading-relaxed mt-0.5">
                            {t(
                              'settings.cleanWorkspaceDesc',
                              'Wipe out sample tasks, habits, and notes so you have a pristine, clean workspace ready for your own use. Your settings, API keys, and theme are preserved.'
                            )}
                          </p>
                        )}
                      </div>
                    </div>

                    {!showCleanConfirm ? (
                      <button
                        type="button"
                        id="btn-clean-predefined-data"
                        onClick={() => {
                          soundEngine.playPop();
                          setShowCleanConfirm(true);
                        }}
                        className="w-full min-h-[40px] py-2.5 px-3 rounded-xl bg-surface-raised dark:bg-surface-muted hover:bg-warning-soft text-warning text-xs font-bold border border-warning-border shadow-2xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <Eraser className="w-3.5 h-3.5" />
                        <span>{t('settings.cleanWorkspaceBtn', 'Clear All Workspace Data')}</span>
                      </button>
                    ) : (
                      <div className="p-3 rounded-xl bg-warning-soft border border-warning-border space-y-2.5">
                        <p className="text-xs font-semibold text-warning leading-relaxed">
                          {t(
                            'settings.cleanConfirmDesc',
                            'This will permanently remove ALL your habits, journal entries, brain dumps, spaces, focus sessions, time logs, and plans — not just sample data. Export a JSON backup first if you want to keep anything. Your settings and API keys will remain untouched.'
                          )}
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setShowCleanConfirm(false)}
                            className="flex-1 min-h-[44px] py-1.5 px-3 rounded-lg bg-surface-raised dark:bg-surface-sunk text-xs font-bold text-ink-muted dark:text-ink-muted border border-line dark:border-line-strong hover:bg-surface-muted cursor-pointer"
                          >
                            {t('common.cancel', 'Cancel')}
                          </button>
                          <button
                            type="button"
                            id="btn-confirm-clean-workspace"
                            onClick={handleCleanPredefinedData}
                            className="flex-1 min-h-[44px] py-1.5 px-3 rounded-lg bg-warning hover:opacity-90 text-surface-raised dark:text-canvas text-xs font-bold shadow-xs flex items-center justify-center gap-1.5 transition-opacity cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{t('settings.confirmCleanBtn', 'Yes, Clean All')}</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {cleanSuccessMessage && (
                      <div className="p-2.5 rounded-xl bg-success-soft border border-success-border text-xs font-bold text-success flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-success" />
                        <span>{cleanSuccessMessage}</span>
                      </div>
                    )}
                  </div>

                  {/* Reset Demo Data */}
                  <div className="p-4 rounded-2xl bg-canvas-soft dark:bg-surface border border-line dark:border-line-strong space-y-3">
                    <div className="flex items-start gap-3">
                      <div className="w-8 h-8 rounded-xl bg-accent-tint text-accent-text-strong dark:text-accent flex items-center justify-center shrink-0">
                        <RotateCcw className="w-4 h-4" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <h4 className="text-xs sm:text-sm font-bold text-ink dark:text-ink">
                          {t('settings.resetDemoBtn', 'Reset Demo Data')}
                        </h4>
                        {!hideExtraInfo && (
                          <p className="text-xs text-ink-muted dark:text-ink-muted leading-relaxed mt-0.5">
                            {t(
                              'settings.resetConfirmDesc',
                              'This will replace ALL your current habits, tasks, spaces, journal entries, timers, and plans with sample demo data. Export a JSON backup first if you want to keep your data. Your settings and API keys will remain untouched.'
                            )}
                          </p>
                        )}
                      </div>
                    </div>

                    {!showResetConfirm ? (
                      <button
                        type="button"
                        id="btn-reset-demo-data"
                        onClick={() => {
                          soundEngine.playPop();
                          setShowResetConfirm(true);
                          setShowCleanConfirm(false);
                        }}
                        className="w-full min-h-[40px] py-2.5 px-3 rounded-xl bg-surface-raised dark:bg-surface-muted hover:bg-warning-soft text-warning text-xs font-bold border border-warning-border shadow-2xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{t('settings.resetDemoBtn', 'Reset Demo Data')}</span>
                      </button>
                    ) : (
                      <div className="p-3 rounded-xl bg-danger-soft border border-danger-border space-y-2.5">
                        <p className="text-xs font-semibold text-danger leading-relaxed">
                          {t(
                            'settings.resetConfirmDesc',
                            'This will replace ALL your current habits, tasks, spaces, journal entries, timers, and plans with sample demo data. Export a JSON backup first if you want to keep your data. Your settings and API keys will remain untouched.'
                          )}
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setShowResetConfirm(false)}
                            className="flex-1 min-h-[44px] py-1.5 px-3 rounded-lg bg-surface-raised dark:bg-surface-sunk text-xs font-bold text-ink-muted dark:text-ink-muted border border-line dark:border-line-strong hover:bg-surface-muted cursor-pointer"
                          >
                            {t('common.cancel', 'Cancel')}
                          </button>
                          <button
                            type="button"
                            id="btn-confirm-reset-demo"
                            onClick={handleResetDemoData}
                            className="flex-1 min-h-[44px] py-1.5 px-3 rounded-lg bg-danger hover:opacity-90 text-white text-xs font-bold shadow-xs flex items-center justify-center gap-1.5 transition-opacity cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{t('settings.confirmResetBtn', 'Yes, Reset Demo Data')}</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {resetSuccessMessage && (
                      <div className="p-2.5 rounded-xl bg-success-soft border border-success-border text-xs font-bold text-success flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-success" />
                        <span>{resetSuccessMessage}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Modal for Adding/Editing Focus Preset from Settings */}
      <AnimatePresence>
        {showSettingsPresetModal && (
          <div
            dir={isRtl ? 'rtl' : 'ltr'}
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
          >
            <motion.div aria-hidden="true" {...presetProps('backdrop')} className="absolute inset-0 -z-10 bg-black/60 backdrop-blur-sm" />
            <motion.div
              {...presetProps('dialog')}
              className="w-full max-w-md bg-surface-raised dark:bg-surface rounded-3xl p-5 sm:p-6 shadow-2xl border border-line dark:border-line max-h-[90vh] flex flex-col overflow-hidden text-start"
            >
              <div className="flex items-center justify-between pb-3 border-b border-line dark:border-line shrink-0 gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-accent-tint dark:bg-accent-tint text-accent-text dark:text-accent flex items-center justify-center shrink-0">
                    {settingsIsCreatingPreset ? <Plus className="w-4 h-4" /> : <Pencil className="w-4 h-4" />}
                  </div>
                  <h4 className="font-bold text-sm sm:text-base text-ink dark:text-ink truncate">
                    {settingsIsCreatingPreset ? t('focus.addPreset', 'Add Preset') : t('focus.editPreset', 'Edit Preset')}
                  </h4>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {settingsIsCreatingPreset && settingsPresetStep < 3 && settingsPresetLabel.trim() && (
                    <button
                      type="button"
                      onClick={handleSaveSettingsPreset}
                      className="min-h-[40px] px-2.5 py-1 rounded-xl bg-accent-tint dark:bg-accent-tint hover:bg-accent hover:text-accent-fg text-accent-text-strong dark:text-accent text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Check className="w-3 h-3 stroke-[2.5]" />
                      <span>{t('common.saveNow', 'Save now')}</span>
                    </button>
                  )}

                  <button
                    aria-label={t('common.close', 'Close')}
                    type="button"
                    onClick={() => setShowSettingsPresetModal(false)}
                    className="w-11 h-11 rounded-full flex items-center justify-center text-ink-muted dark:text-ink-muted hover:bg-surface-muted dark:hover:bg-surface-muted transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {settingsPresetError && (
                <div className="mt-3 p-2.5 rounded-xl bg-danger-soft border border-danger-border text-xs font-bold text-danger flex items-center gap-2 shrink-0">
                  <AlertCircle className="w-4 h-4 text-danger shrink-0" />
                  <span>{settingsPresetError}</span>
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (settingsPresetStep < 3) {
                    if (settingsPresetStep === 0 && !settingsPresetLabel.trim()) {
                      setSettingsPresetError(t('focus.presetNameRequired', 'Please enter a preset name.'));
                      return;
                    }
                    setSettingsPresetError(null);
                    soundEngine.playPop();
                    setSettingsPresetStep((s) => s + 1);
                    return;
                  }
                  handleSaveSettingsPreset();
                }}
                className="flex-1 overflow-y-auto py-4 space-y-4"
              >
                <AnimatePresence mode="wait">
                  {settingsPresetStep === 0 && (
                    <motion.div
                      key="settings-preset-step-0"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={FAST_FADE}
                    >
                      <FloatingInput
                        type="text"
                        label={`${t('focus.presetName', 'Preset Name')} *`}
                        roundedClassName="rounded-xl"
                        value={settingsPresetLabel}
                        onChange={(e) => {
                          setSettingsPresetLabel(e.target.value);
                          if (settingsPresetError) setSettingsPresetError(null);
                        }}
                        placeholder={t('focus.presetNamePlaceholder', 'e.g. Ultra Deep Work, Power Nap...')}
                        inputClassName="text-xs"
                        required
                        autoFocus
                      />
                    </motion.div>
                  )}

                  {settingsPresetStep === 1 && (
                    <motion.div
                      key="settings-preset-step-1"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={FAST_FADE}
                      className="space-y-3"
                    >
                      <div className="flex flex-wrap items-center gap-2.5">
                        <FloatingInput
                          type="number"
                          min={0}
                          max={360}
                          label={`${t('focus.presetMinutes', 'Duration (Minutes, 0 for Flowmodoro)')} *`}
                          roundedClassName="rounded-xl"
                          containerClassName="w-full sm:w-56 shrink-0"
                          value={settingsPresetMinutes}
                          onChange={(e) => setSettingsPresetMinutes(Math.max(0, parseInt(e.target.value, 10) || 0))}
                          inputClassName="text-xs font-mono tabular-nums text-center"
                          required
                          autoFocus
                        />
                        <span className="text-xs text-ink-muted dark:text-ink-muted tabular-nums">
                          {settingsPresetMinutes === 0
                            ? t('focus.flowCountdownShort', 'Count-up open flowmodoro')
                            : `${localizeDigits(settingsPresetMinutes, selectedLanguage)} ${t('focus.minsUnit')}`}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        {[5, 15, 25, 45, 60, 0].map((mins) => (
                          <button
                            key={mins}
                            type="button"
                            onClick={() => {
                              soundEngine.playPop();
                              setSettingsPresetMinutes(mins);
                            }}
                            className={`px-2.5 py-1 rounded-xl text-xs font-bold transition-colors cursor-pointer tabular-nums ${
                              settingsPresetMinutes === mins
                                ? 'bg-accent text-accent-fg shadow-2xs'
                                : 'bg-canvas-soft dark:bg-surface-muted text-ink-muted dark:text-ink-muted hover:bg-accent-tint border border-line dark:border-line-strong'
                            }`}
                          >
                            {mins === 0
                              ? t('focus.flowShort', 'Flow')
                              : `${localizeDigits(mins, selectedLanguage)}${t('focus.minsShort', 'm')}`}
                          </button>
                        ))}
                      </div>
                    </motion.div>
                  )}

                  {settingsPresetStep === 2 && (
                    <motion.div
                      key="settings-preset-step-2"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={FAST_FADE}
                      className="space-y-3"
                    >
                      <label className="block text-xs font-bold text-ink dark:text-ink">
                        {t('focus.presetIcon', 'Emoji Icon')}
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={settingsPresetIcon}
                          onChange={(e) => setSettingsPresetIcon(e.target.value)}
                          maxLength={4}
                          className="w-14 h-10 rounded-xl bg-canvas-soft dark:bg-surface-hover border border-line dark:border-line-strong text-lg text-center focus:outline-none focus:ring-2 focus:ring-accent"
                        />
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {['⚡', '🎯', '🍅', '🌊', '🚀', '⏱️', '🧘', '☕', '💡', '🔥', '🏆', '🧠', '📚', '💻', '🌿', '✨'].map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => {
                              soundEngine.playPop();
                              setSettingsPresetIcon(emoji);
                            }}
                            className={`w-8 h-8 rounded-lg text-sm flex items-center justify-center transition-colors duration-150 ease-out cursor-pointer ${
                              settingsPresetIcon === emoji
                                ? 'bg-accent shadow-xs'
                                : 'bg-canvas-soft dark:bg-surface-hover hover:bg-accent-tint dark:hover:bg-line-strong'
                            }`}
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    </motion.div>
                  )}

                  {settingsPresetStep === 3 && (
                    <motion.div
                      key="settings-preset-step-3"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={FAST_FADE}
                    >
                      <FloatingInput
                        type="text"
                        label={t('focus.presetDesc', 'Description (Optional)')}
                        roundedClassName="rounded-xl"
                        value={settingsPresetDesc}
                        onChange={(e) => setSettingsPresetDesc(e.target.value)}
                        placeholder={t('focus.presetDescPlaceholder', 'e.g. 60 min sustained deep flow')}
                        inputClassName="text-xs"
                        autoFocus
                      />
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-line dark:border-line">
                  <button
                    type="button"
                    onClick={() => {
                      if (settingsPresetStep === 0) {
                        setShowSettingsPresetModal(false);
                      } else {
                        soundEngine.playPop();
                        setSettingsPresetStep((s) => s - 1);
                      }
                    }}
                    className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold text-ink-muted dark:text-ink-muted hover:bg-surface-muted dark:hover:bg-surface-hover inline-flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    {settingsPresetStep > 0 && <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />}
                    <span>
                      {settingsPresetStep === 0 ? t('common.cancel', 'Cancel') : t('common.back', 'Back')}
                    </span>
                  </button>

                  <div className="flex items-center gap-2">
                    {settingsPresetStep < 3 && (
                      <button
                        type="button"
                        onClick={() => {
                          if (settingsPresetStep === 0 && !settingsPresetLabel.trim()) {
                            setSettingsPresetError(t('focus.presetNameRequired', 'Please enter a preset name.'));
                            return;
                          }
                          setSettingsPresetError(null);
                          soundEngine.playPop();
                          setSettingsPresetStep((s) => s + 1);
                        }}
                        className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                          settingsIsCreatingPreset
                            ? 'press bg-accent hover:bg-accent-hover text-accent-fg shadow-xs'
                            : 'border border-line dark:border-line bg-surface-muted dark:bg-surface-sunk hover:bg-surface-hover text-ink dark:text-ink'
                        }`}
                      >
                        <span>{t('common.next', 'Next')}</span>
                        <ArrowRight className="w-3.5 h-3.5 rtl:rotate-180" />
                      </button>
                    )}

                    {(settingsPresetStep === 3 || !settingsIsCreatingPreset) && (
                      <button
                        type="button"
                        onClick={handleSaveSettingsPreset}
                        disabled={!settingsPresetLabel.trim()}
                        className="min-h-[40px] px-5 py-2 rounded-xl press bg-accent hover:bg-accent-hover disabled:opacity-40 text-accent-fg text-xs font-bold shadow-xs transition flex items-center gap-1.5 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                        <span>{t('focus.savePreset', 'Save Preset')}</span>
                      </button>
                    )}
                  </div>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
