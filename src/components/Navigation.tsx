import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  Brain,
  Sprout,
  BookOpenText,
  CalendarCheck,
  Timer,
  MoreHorizontal,
  Settings,
  Check,
  Dices,
  HeartHandshake,
  Layers,
  ChevronRight,
  Cloud,
  CloudOff,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';
import { soundEngine } from '../utils/audioSynth';
import {
  ActiveSection,
  NavSection,
  DEFAULT_NAV_ORDER,
  EnergyLevel,
  ENERGY_LEVELS,
} from '../types';
import { useI18n } from '../utils/i18n';
import { FADE_TRANSITION, FAST_FADE, presetProps } from '../utils/motion';
import { getSyncDisplayStatus } from '../sync/status';
import type { SyncController } from '../types/sync';
import type { SettingsCategoryId } from './SettingsSection';

export type { ActiveSection };

interface NavigationProps {
  activeSection: ActiveSection;
  onChangeSection: (section: ActiveSection) => void;
  onOpenSettings?: (category?: SettingsCategoryId) => void;
  isFocusRunning?: boolean;
  navOrder?: NavSection[];
  currentEnergy?: EnergyLevel;
  onOpenStatus?: () => void;
  onOpenParalysisBuster?: () => void;
  onOpenGrounding?: () => void;
  sync: SyncController;
  updateAvailable?: boolean;
}

const SECTION_ICONS: Record<NavSection, React.ReactNode> = {
  planner: <CalendarCheck className="w-5 h-5" />,
  journal: <BookOpenText className="w-5 h-5" />,
  habits: <Sprout className="w-5 h-5" />,
  focus: <Timer className="w-5 h-5" />,
  spaces: <Layers className="w-5 h-5" />,
  braindump: <Brain className="w-5 h-5" />,
};

export const Navigation: React.FC<NavigationProps> = ({
  activeSection,
  onChangeSection,
  onOpenSettings,
  isFocusRunning = false,
  navOrder = DEFAULT_NAV_ORDER,
  currentEnergy = 'medium',
  onOpenStatus,
  onOpenParalysisBuster,
  onOpenGrounding,
  sync,
  updateAvailable = false,
}) => {
  const { t, isRtl } = useI18n();
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const [desktopMenuPos, setDesktopMenuPos] = useState<{ top: number; left?: number; right?: number } | null>(null);
  const railMoreBtnRef = useRef<HTMLButtonElement | null>(null);
  const mobileMoreBtnRef = useRef<HTMLButtonElement | null>(null);
  const moreTriggerRef = useRef<HTMLButtonElement | null>(null);
  const bodyScrollLockedRef = useRef(false);
  const prevBodyOverflowRef = useRef('');

  const currentOrder =
    navOrder && navOrder.length >= DEFAULT_NAV_ORDER.length
      ? navOrder
      : DEFAULT_NAV_ORDER;
  const primaryOrder = currentOrder.slice(0, 4);
  const overflowSectionIds = currentOrder.slice(4);

  const primarySections = primaryOrder.map((secId) => ({
    id: secId,
    label: t(`nav.${secId}`, secId),
    icon: SECTION_ICONS[secId] || <Brain className="w-5 h-5" />,
    isPulsing: secId === 'focus' ? isFocusRunning : false,
  }));

  const overflowSections = overflowSectionIds.map((secId) => ({
    id: secId,
    label: t(`nav.${secId}`, secId),
    icon: SECTION_ICONS[secId] || <Brain className="w-5 h-5" />,
    isPulsing: secId === 'focus' ? isFocusRunning : false,
  }));

  const isAnyOverflowPulsing = overflowSections.some((s) => s.isPulsing);
  const isMoreActive =
    overflowSectionIds.includes(activeSection as NavSection) ||
    activeSection === 'settings';

  const syncStatus = getSyncDisplayStatus(sync.phase, sync.pending);
  const canSync = syncStatus !== 'signed_out' && syncStatus !== 'disabled';
  const syncStatusLabel =
    syncStatus === 'syncing'
      ? t('account.statusSyncing', 'Syncing…')
      : syncStatus === 'offline'
      ? t('account.statusOffline', 'Offline — changes saved locally')
      : syncStatus === 'error'
      ? t('account.statusError', 'Sync issue')
      : syncStatus === 'pending'
      ? t('account.statusPending', 'Changes pending')
      : syncStatus === 'signed_out'
      ? t('account.signedOutShort', 'Local only')
      : syncStatus === 'disabled'
      ? t('account.notConfiguredShort', 'Not configured')
      : t('account.statusIdle', 'Up to date');
  const syncTitle = canSync ? t('account.syncNow', 'Sync now') : syncStatusLabel;
  const syncSubtitle = canSync
    ? syncStatusLabel
    : syncStatus === 'signed_out'
    ? t('account.syncSignInHint', 'Sign in from Settings to sync across devices')
    : '';
  const showSyncDot = canSync && syncStatus === 'error';
  const syncIcon =
    syncStatus === 'syncing' ? (
      <RefreshCw className="w-5 h-5 motion-safe:animate-spin" />
    ) : syncStatus === 'error' ? (
      <AlertCircle className="w-5 h-5" />
    ) : syncStatus === 'offline' || syncStatus === 'signed_out' ? (
      <CloudOff className="w-5 h-5" />
    ) : syncStatus === 'pending' ? (
      <RefreshCw className="w-5 h-5" />
    ) : (
      <Cloud className="w-5 h-5" />
    );
  const syncIconTone =
    syncStatus === 'error'
      ? 'bg-danger-soft text-danger'
      : syncStatus === 'syncing' || syncStatus === 'pending'
      ? 'bg-accent-tint text-accent-text-strong dark:text-accent'
      : 'bg-surface-muted dark:bg-surface-hover text-ink-muted dark:text-ink-muted';

  const syncInteractive = syncStatus === 'signed_out' || (canSync && syncStatus !== 'syncing');
  const handleSyncNow = () => {
    if (!syncInteractive) return;
    soundEngine.playPop();
    if (syncStatus === 'signed_out') {
      setIsMoreOpen(false);
      onOpenSettings?.('account');
      return;
    }
    void sync.syncNow();
  };

  const currentEnergyMeta = ENERGY_LEVELS.find((l) => l.id === currentEnergy) || ENERGY_LEVELS[1];
  const currentEnergyName =
    currentEnergy === 'low'
      ? t('header.lowEnergy', 'Low Energy')
      : currentEnergy === 'high'
      ? t('header.highEnergy', 'High Energy')
      : t('header.medEnergy', 'Medium Energy');

  const closeMoreAndRestoreFocus = () => {
    setIsMoreOpen(false);
    const trigger = moreTriggerRef.current;
    if (trigger) requestAnimationFrame(() => trigger.focus());
  };

  const handleSelect = (secId: ActiveSection) => {
    soundEngine.playPop();
    setIsMoreOpen(false);
    if (secId === 'settings' && onOpenSettings) {
      onOpenSettings();
    } else {
      onChangeSection(secId);
    }
  };

  const handleTriggerTool = (cb?: () => void) => {
    soundEngine.playPop();
    setIsMoreOpen(false);
    cb?.();
  };

  const updateDesktopMenuAnchor = () => {
    if (!railMoreBtnRef.current) return;
    const rect = railMoreBtnRef.current.getBoundingClientRect();
    const viewportHeight = window.innerHeight;
    const estimatedHeight = Math.min(viewportHeight - 32, 350 + (overflowSections.length + 1) * 50);
    const top = Math.min(Math.max(rect.top - 40, 16), Math.max(16, viewportHeight - estimatedHeight - 16));
    if (isRtl) {
      setDesktopMenuPos({ top, right: window.innerWidth - rect.left + 12 });
    } else {
      setDesktopMenuPos({ top, left: rect.right + 12 });
    }
  };

  const handleToggleMore = (fromDesktopRail: boolean) => {
    soundEngine.playPop();
    moreTriggerRef.current = fromDesktopRail ? railMoreBtnRef.current : mobileMoreBtnRef.current;
    if (!isMoreOpen && fromDesktopRail) {
      updateDesktopMenuAnchor();
    } else if (!fromDesktopRail) {
      setDesktopMenuPos(null);
    }
    setIsMoreOpen((prev) => !prev);
  };

  // Close More menu on Escape or viewport resize, and prevent background scroll on mobile full-screen view
  useEffect(() => {
    if (!isMoreOpen) return;

    const lockBodyScroll = () => {
      if (bodyScrollLockedRef.current) return;
      prevBodyOverflowRef.current = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      bodyScrollLockedRef.current = true;
    };

    const unlockBodyScroll = () => {
      if (!bodyScrollLockedRef.current) return;
      document.body.style.overflow = prevBodyOverflowRef.current;
      bodyScrollLockedRef.current = false;
    };

    const syncMobileBodyLock = () => {
      if (window.innerWidth < 768) {
        lockBodyScroll();
      } else {
        unlockBodyScroll();
      }
    };
    syncMobileBodyLock();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeMoreAndRestoreFocus();
        return;
      }
      if (e.key !== 'Tab') return;
      const activeContainer =
        (desktopMenuPos ? document.getElementById('desktop-more-menu') : document.getElementById('mobile-more-sheet')) ||
        document.getElementById('desktop-more-menu') ||
        document.getElementById('mobile-more-sheet');
      if (!activeContainer) return;
      const focusable = Array.from(
        activeContainer.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.getClientRects().length > 0);
      if (focusable.length === 0) {
        e.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (!active || !activeContainer.contains(active)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    const handleResize = () => {
      syncMobileBodyLock();
      if (window.innerWidth >= 768) {
        const railRect = railMoreBtnRef.current?.getBoundingClientRect();
        if (railRect && railRect.width > 0) {
          moreTriggerRef.current = railMoreBtnRef.current;
          updateDesktopMenuAnchor();
        } else {
          setIsMoreOpen(false);
        }
      } else if (desktopMenuPos) {
        moreTriggerRef.current = mobileMoreBtnRef.current;
        setDesktopMenuPos(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleResize);
    return () => {
      unlockBodyScroll();
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleResize);
    };
  }, [isMoreOpen, desktopMenuPos, isRtl]);

  // Move focus into the opened More sheet/popover
  const isDesktopMenu = desktopMenuPos !== null;
  useEffect(() => {
    if (!isMoreOpen) return;
    const frame = requestAnimationFrame(() => {
      const container = document.getElementById(isDesktopMenu ? 'desktop-more-menu' : 'mobile-more-sheet');
      container?.querySelector<HTMLElement>('button')?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [isMoreOpen, isDesktopMenu]);

  const moreNavItems: Array<{
    id: ActiveSection;
    label: string;
    icon: React.ReactNode;
    isPulsing?: boolean;
    hasBadge?: boolean;
  }> = [
    ...overflowSections.map((sec) => ({
      id: sec.id as ActiveSection,
      label: sec.label,
      icon: sec.icon,
      isPulsing: sec.isPulsing,
    })),
    {
      id: 'settings',
      label: t('nav.settings', 'Settings'),
      icon: <Settings className="w-5 h-5" />,
      hasBadge: updateAvailable,
    },
  ];

  const moreToolItems: Array<{
    id: string;
    label: string;
    icon: React.ReactNode;
    onClick: () => void;
  }> = [
    {
      id: 'energy',
      label: `${t('header.energy', 'Energy')} · ${currentEnergyName}`,
      icon: <span className="text-lg leading-none">{currentEnergyMeta.icon}</span>,
      onClick: () => handleTriggerTool(onOpenStatus),
    },
    {
      id: 'paralysis',
      label: t('header.paralysisBuster', 'Paralysis Buster'),
      icon: <Dices className="w-5 h-5" />,
      onClick: () => handleTriggerTool(onOpenParalysisBuster),
    },
    {
      id: 'grounding',
      label: t('header.sensoryReset', 'Sensory Reset'),
      icon: <HeartHandshake className="w-5 h-5" />,
      onClick: () => handleTriggerTool(onOpenGrounding),
    },
  ];

  return (
    <>
      {/* =========================================================================
          1. Desktop Navigation Rail (md and up)
         ========================================================================= */}
      <nav
        id="desktop-navigation-rail"
        aria-label={t('a11y.mainNav', 'Main navigation')}
        className="hidden md:flex flex-col items-center justify-between sticky top-0 h-dvh w-20 lg:w-24 shrink-0 py-6 px-2 border-r rtl:border-r-0 rtl:border-l border-line dark:border-surface-hover bg-surface-muted/40 dark:bg-surface/40 backdrop-blur-xs select-none z-20 transition-colors"
      >
        <div className="flex flex-col items-center gap-4 w-full">
          {primarySections.map((sec) => {
            const isActive = activeSection === sec.id;
            return (
              <button
                id={`rail-nav-tab-${sec.id}`}
                key={`rail-${sec.id}`}
                type="button"
                onClick={() => handleSelect(sec.id)}
                aria-current={isActive ? 'page' : undefined}
                className="group relative flex flex-col items-center justify-center w-full min-h-[44px] py-2 px-1 rounded-2xl transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent cursor-pointer"
              >
                <div
                  className={`relative w-14 lg:w-16 h-8 flex items-center justify-center rounded-full transition-colors duration-150 ease-out ${
                    isActive
                      ? 'bg-accent shadow-xs'
                      : 'group-hover:bg-line/60 dark:group-hover:bg-surface-hover/70'
                  }`}
                >
                  <div
                    className={`relative z-10 transition-colors duration-150 ease-out ${
                      isActive
                        ? 'text-accent-fg font-bold'
                        : 'text-ink-muted dark:text-ink-muted group-hover:text-ink dark:group-hover:text-ink'
                    }`}
                  >
                    {sec.icon}
                  </div>

                  {sec.isPulsing && (
                    <>
                      <span aria-hidden="true" className="absolute -top-0.5 -end-0.5 z-20 w-2.5 h-2.5 rounded-full bg-accent ring-2 ring-surface-muted dark:ring-surface" />
                      <span className="sr-only">{t('a11y.focusRunning', 'Focus timer running')}</span>
                    </>
                  )}
                </div>

                <span
                  className={`mt-1 text-[11px] font-bold tracking-tight transition-colors duration-150 ease-out text-center whitespace-nowrap ${
                    isActive
                      ? 'text-ink dark:text-ink'
                      : 'text-ink-muted dark:text-ink-muted group-hover:text-ink dark:group-hover:text-ink'
                  }`}
                >
                  {sec.label}
                </span>
              </button>
            );
          })}

          {/* 5th Item: More */}
          <button
            ref={railMoreBtnRef}
            id="rail-nav-tab-more"
            type="button"
            aria-expanded={isMoreOpen}
            aria-controls={isMoreOpen && desktopMenuPos ? 'desktop-more-menu' : undefined}
            onClick={() => handleToggleMore(true)}
            className="group relative flex flex-col items-center justify-center w-full min-h-[44px] py-2 px-1 rounded-2xl transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent cursor-pointer"
          >
            <div
              className={`relative w-14 lg:w-16 h-8 flex items-center justify-center rounded-full transition-colors duration-150 ease-out ${
                isMoreActive
                  ? 'bg-accent shadow-xs'
                  : 'group-hover:bg-line/60 dark:group-hover:bg-surface-hover/70'
              }`}
            >
              <div
                className={`relative z-10 transition-colors duration-150 ease-out ${
                  isMoreActive
                    ? 'text-accent-fg font-bold'
                    : isMoreOpen
                    ? 'text-ink dark:text-ink'
                    : 'text-ink-muted dark:text-ink-muted group-hover:text-ink dark:group-hover:text-ink'
                }`}
              >
                <MoreHorizontal className="w-5 h-5" />
              </div>

              {isAnyOverflowPulsing && (
                <>
                  <span aria-hidden="true" className="absolute -top-0.5 -end-0.5 z-20 w-2.5 h-2.5 rounded-full bg-accent ring-2 ring-surface-muted dark:ring-surface" />
                  <span className="sr-only">{t('a11y.focusRunning', 'Focus timer running')}</span>
                </>
              )}
              {showSyncDot && (
                <>
                  <span aria-hidden="true" className="absolute -bottom-0.5 -end-0.5 z-20 w-2.5 h-2.5 rounded-full bg-warning ring-2 ring-surface-muted dark:ring-surface" />
                  <span className="sr-only">{syncStatusLabel}</span>
                </>
              )}
              {updateAvailable && !isAnyOverflowPulsing && (
                <>
                  <span aria-hidden="true" className="absolute -top-0.5 -end-0.5 z-20 w-2.5 h-2.5 rounded-full bg-accent ring-2 ring-surface-muted dark:ring-surface" />
                  <span className="sr-only">{t('update.availableTitle', 'Update available')}</span>
                </>
              )}
            </div>

            <span
              className={`mt-1 text-[11px] font-bold tracking-tight transition-colors duration-150 ease-out text-center whitespace-nowrap ${
                isMoreActive || isMoreOpen
                  ? 'text-ink dark:text-ink'
                  : 'text-ink-muted dark:text-ink-muted group-hover:text-ink dark:group-hover:text-ink'
              }`}
            >
              {t('nav.more', 'More')}
            </span>
          </button>
        </div>
      </nav>

      {/* =========================================================================
          2. Mobile Bottom Navigation Bar (below md)
         ========================================================================= */}
      <div
        id="mobile-navigation-wrapper"
        className="md:hidden fixed bottom-0 inset-x-0 w-full z-[45]"
      >
        <nav
          id="m3-mobile-navigation-bar"
          aria-label={t('a11y.mainNav', 'Main navigation')}
          className="pointer-events-auto w-full bg-surface-muted/98 dark:bg-surface/98 backdrop-blur-xs border-t border-line dark:border-surface-hover shadow-[0_-4px_24px_rgba(0,0,0,0.07)] px-2 pt-1.5 pb-[max(env(safe-area-inset-bottom),0.5rem)] flex items-center justify-around gap-1"
        >
          {primarySections.map((sec) => {
            const isActive = !isMoreOpen && activeSection === sec.id;
            return (
              <button
                id={`mobile-nav-tab-${sec.id}`}
                key={`mobile-${sec.id}`}
                type="button"
                onClick={() => handleSelect(sec.id)}
                aria-current={isActive ? 'page' : undefined}
                className="group relative flex flex-col items-center justify-center flex-1 min-h-12 py-1 px-1 rounded-2xl transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent cursor-pointer"
              >
                <div
                  className={`relative w-14 h-8 flex items-center justify-center rounded-full transition-colors duration-150 ease-out ${
                    isActive
                      ? 'bg-accent shadow-xs'
                      : 'group-hover:bg-line/60 dark:group-hover:bg-surface-hover/70'
                  }`}
                >
                  <div
                    className={`relative z-10 transition-colors duration-150 ease-out ${
                      isActive
                        ? 'text-accent-fg font-bold'
                        : 'text-ink-muted dark:text-ink-muted group-hover:text-ink dark:group-hover:text-ink'
                    }`}
                  >
                    {sec.icon}
                  </div>

                  {sec.isPulsing && (
                    <>
                      <span aria-hidden="true" className="absolute -top-0.5 -end-0.5 z-20 w-2.5 h-2.5 rounded-full bg-accent ring-2 ring-surface-muted dark:ring-surface" />
                      <span className="sr-only">{t('a11y.focusRunning', 'Focus timer running')}</span>
                    </>
                  )}
                </div>

                <span
                  className={`mt-1 text-[11px] font-bold tracking-tight transition-colors duration-150 ease-out truncate max-w-[80px] text-center ${
                    isActive
                      ? 'text-ink dark:text-ink'
                      : 'text-ink-muted dark:text-ink-muted group-hover:text-ink dark:group-hover:text-ink'
                  }`}
                >
                  {sec.label}
                </span>
              </button>
            );
          })}

          {/* 5th Item: More */}
          <button
            ref={mobileMoreBtnRef}
            id="mobile-nav-tab-more"
            type="button"
            aria-expanded={isMoreOpen}
            aria-controls={isMoreOpen && !desktopMenuPos ? 'mobile-more-sheet' : undefined}
            onClick={() => handleToggleMore(false)}
            className="group relative flex flex-col items-center justify-center flex-1 min-h-12 py-1 px-1 rounded-2xl transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent cursor-pointer"
          >
            <div
              className={`relative w-14 h-8 flex items-center justify-center rounded-full transition-colors duration-150 ease-out ${
                isMoreActive || isMoreOpen
                  ? 'bg-accent shadow-xs'
                  : 'group-hover:bg-line/60 dark:group-hover:bg-surface-hover/70'
              }`}
            >
              <div
                className={`relative z-10 transition-colors duration-150 ease-out ${
                  isMoreActive || isMoreOpen
                    ? 'text-accent-fg font-bold'
                    : 'text-ink-muted dark:text-ink-muted group-hover:text-ink dark:group-hover:text-ink'
                }`}
              >
                <MoreHorizontal className="w-5 h-5" />
              </div>

              {isAnyOverflowPulsing && (
                <>
                  <span aria-hidden="true" className="absolute -top-0.5 -end-0.5 z-20 w-2.5 h-2.5 rounded-full bg-accent ring-2 ring-surface-muted dark:ring-surface" />
                  <span className="sr-only">{t('a11y.focusRunning', 'Focus timer running')}</span>
                </>
              )}
              {updateAvailable && !isAnyOverflowPulsing && (
                <>
                  <span aria-hidden="true" className="absolute -top-0.5 -end-0.5 z-20 w-2.5 h-2.5 rounded-full bg-accent ring-2 ring-surface-muted dark:ring-surface" />
                  <span className="sr-only">{t('update.availableTitle', 'Update available')}</span>
                </>
              )}
              {showSyncDot && (
                <>
                  <span aria-hidden="true" className="absolute -bottom-0.5 -end-0.5 z-20 w-2.5 h-2.5 rounded-full bg-warning ring-2 ring-surface-muted dark:ring-surface" />
                  <span className="sr-only">{syncStatusLabel}</span>
                </>
              )}
            </div>

            <span
              className={`mt-1 text-[11px] font-bold tracking-tight transition-colors duration-150 ease-out truncate max-w-[80px] text-center ${
                isMoreActive || isMoreOpen
                  ? 'text-ink dark:text-ink'
                  : 'text-ink-muted dark:text-ink-muted group-hover:text-ink dark:group-hover:text-ink'
              }`}
            >
              {t('nav.more', 'More')}
            </span>
          </button>
        </nav>
      </div>

      {/* =========================================================================
          3. "More" Menu Overlay (Desktop Flyout Popover / Mobile Full-Screen Menu)
         ========================================================================= */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {isMoreOpen && (
              <div
                dir={isRtl ? 'rtl' : 'ltr'}
                className="fixed inset-0 z-40 md:z-50 pointer-events-none text-start"
              >
                {/* Desktop Backdrop */}
                <motion.div
                  {...presetProps('backdrop')}
                  onClick={closeMoreAndRestoreFocus}
                  className="pointer-events-auto hidden md:block fixed inset-0 bg-black/10"
                />

                {/* Desktop Popover Anchored Next to Rail "More" Tab */}
                {desktopMenuPos && (
                  <motion.div
                    id="desktop-more-menu"
                    role="dialog"
                    aria-modal="true"
                    aria-label={t('nav.moreTitle', 'More')}
                    {...presetProps('popover')}
                    style={{
                      transformOrigin: isRtl ? 'right center' : 'left center',
                      top: desktopMenuPos.top,
                      left: desktopMenuPos.left,
                      right: desktopMenuPos.right,
                    }}
                    className="pointer-events-auto hidden md:block fixed w-80 max-h-[calc(100dvh-32px)] overflow-y-auto rounded-2xl bg-surface-raised dark:bg-surface border border-line dark:border-line-strong shadow-xl p-2 z-50"
                  >
                    {/* Sync Status / Manual Sync */}
                    <div className="px-3 py-1.5 text-[11px] font-bold text-ink-soft dark:text-ink-soft">
                      {t('more.sectionSync', 'Sync')}
                    </div>
                    <button
                      id="more-menu-item-sync"
                      type="button"
                      onClick={handleSyncNow}
                      disabled={!syncInteractive}
                      title={syncSubtitle || syncTitle}
                      className={`w-full min-h-[46px] px-3 py-2 rounded-xl flex items-center gap-3 text-start transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                        syncInteractive
                          ? 'hover:bg-surface-sunk dark:hover:bg-surface-hover text-ink dark:text-ink cursor-pointer'
                          : 'text-ink-muted dark:text-ink-muted cursor-default'
                      }`}
                    >
                      <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${syncIconTone}`}>
                        {syncIcon}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-bold truncate">{syncTitle}</div>
                        {syncSubtitle && (
                          <div className="text-[11px] font-medium text-ink-muted dark:text-ink-muted leading-snug mt-0.5">
                            {syncSubtitle}
                          </div>
                        )}
                      </div>
                      {syncStatus === 'signed_out' && (
                        <ChevronRight className="w-4 h-4 text-ink-soft dark:text-ink-soft shrink-0 rtl:rotate-180" />
                      )}
                    </button>

                    <div className="mt-2 pt-2 border-t border-line dark:border-line">
                      {/* Section Navigation Group */}
                      <div className="px-3 py-1 text-[11px] font-bold text-ink-soft dark:text-ink-soft">
                        {t('more.sectionNav', 'Navigation')}
                      </div>

                      <div className="space-y-1">
                        {moreNavItems.map((item) => {
                        const isSelected = activeSection === item.id;
                        return (
                          <button
                            key={`desktop-more-${item.id}`}
                            id={`more-menu-item-${item.id}`}
                            type="button"
                            onClick={() => handleSelect(item.id)}
                            aria-current={isSelected ? 'page' : undefined}
                            className={`w-full min-h-[46px] px-3 py-2 rounded-xl flex items-center gap-3 text-start transition-colors duration-150 ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                              isSelected
                                ? 'bg-accent-tint dark:bg-accent-tint text-ink dark:text-ink'
                                : 'hover:bg-surface-sunk dark:hover:bg-surface-hover text-ink dark:text-ink'
                            }`}
                          >
                            <div
                              className={`relative w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                isSelected
                                  ? 'bg-accent text-accent-fg'
                                  : 'bg-surface-muted dark:bg-surface-hover text-ink-muted dark:text-ink-muted'
                              }`}
                            >
                              {item.icon}
                              {item.isPulsing && (
                                <>
                                  <span aria-hidden="true" className="absolute -top-0.5 -end-0.5 w-2.5 h-2.5 rounded-full bg-accent ring-2 ring-surface-raised dark:ring-surface" />
                                  <span className="sr-only">{t('a11y.focusRunning', 'Focus timer running')}</span>
                                </>
                              )}
                              {item.hasBadge && !item.isPulsing && (
                                <>
                                  <span aria-hidden="true" className="absolute -top-0.5 -end-0.5 w-2.5 h-2.5 rounded-full bg-accent ring-2 ring-surface-raised dark:ring-surface" />
                                  <span className="sr-only">{t('update.availableTitle', 'Update available')}</span>
                                </>
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="text-sm font-bold truncate">{item.label}</div>
                            </div>
                            {isSelected && <Check className="w-4 h-4 text-accent-text dark:text-accent shrink-0" />}
                          </button>
                        );
                      })}
                      </div>
                    </div>

                    {/* Check-in & Quick Support Tools Group */}
                    <div className="mt-2 pt-2 border-t border-line dark:border-line">
                      <div className="px-3 py-1 text-[11px] font-bold text-ink-soft dark:text-ink-soft">
                        {t('more.sectionTools', 'Check-in & Tools')}
                      </div>

                      <div className="space-y-1">
                        {moreToolItems.map((tool) => (
                          <button
                            key={`desktop-tool-${tool.id}`}
                            id={`more-menu-item-${tool.id}`}
                            type="button"
                            onClick={tool.onClick}
                            className="w-full min-h-[46px] px-3 py-2 rounded-xl flex items-center gap-3 text-start transition-colors duration-150 ease-out hover:bg-surface-sunk dark:hover:bg-surface-hover text-ink dark:text-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                          >
                            <div className="w-9 h-9 rounded-xl bg-surface-muted dark:bg-surface-hover text-ink-muted dark:text-ink-muted flex items-center justify-center shrink-0">
                              {tool.icon}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="text-sm font-bold truncate">{tool.label}</div>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* Mobile Full-Screen More View (keeps bottom navigation bar visible) */}
                <motion.div
                  id="mobile-more-sheet"
                  role="dialog"
                  aria-modal="true"
                  aria-label={t('nav.moreTitle', 'More')}
                  {...presetProps('fullscreen')}
                  className="pointer-events-auto md:hidden fixed inset-0 z-40 flex flex-col bg-canvas dark:bg-canvas text-ink dark:text-ink overscroll-contain"
                >
                  {/* Scrollable View Content matching other views */}
                  <div
                    className="flex-1 overflow-y-auto px-4 pt-[max(env(safe-area-inset-top),1.25rem)] pb-[calc(5.75rem+env(safe-area-inset-bottom))]"
                  >
                    <div className="w-full max-w-5xl mx-auto space-y-6">
                      {/* Sync Status / Manual Sync */}
                      <div className="space-y-2.5">
                        <div className="px-1 text-xs font-bold text-ink-soft dark:text-ink-soft">
                          {t('more.sectionSync', 'Sync')}
                        </div>
                        <button
                          id="mobile-more-item-sync"
                          type="button"
                          onClick={handleSyncNow}
                          disabled={!syncInteractive}
                          title={syncSubtitle || syncTitle}
                          className={`w-full min-h-[58px] px-4 py-3 rounded-2xl border flex items-center gap-3.5 text-start transition-colors duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                            syncInteractive
                              ? 'bg-surface-raised dark:bg-surface border-line dark:border-line text-ink dark:text-ink hover:bg-surface-sunk dark:hover:bg-surface-hover active:scale-[0.99] cursor-pointer'
                              : 'bg-surface-raised dark:bg-surface border-line dark:border-line text-ink-muted dark:text-ink-muted cursor-default'
                          }`}
                        >
                          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${syncIconTone}`}>
                            {syncIcon}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="text-[15px] font-bold truncate">{syncTitle}</div>
                            {syncSubtitle && (
                              <div className="text-xs font-medium text-ink-muted dark:text-ink-muted leading-snug mt-0.5">
                                {syncSubtitle}
                              </div>
                            )}
                          </div>
                          {syncStatus === 'signed_out' && (
                            <ChevronRight className="w-4 h-4 text-ink-soft dark:text-ink-soft shrink-0 rtl:rotate-180" />
                          )}
                        </button>
                      </div>

                      {/* Navigation Group */}
                      <div className="space-y-2.5 pt-4 border-t border-line dark:border-line">
                        <div className="px-1 text-xs font-bold text-ink-soft dark:text-ink-soft">
                          {t('more.sectionNav', 'Navigation')}
                        </div>

                        <div className="space-y-2">
                          {moreNavItems.map((item) => {
                            const isSelected = activeSection === item.id;
                            return (
                              <button
                                key={`mobile-more-${item.id}`}
                                id={`mobile-more-item-${item.id}`}
                                type="button"
                                onClick={() => handleSelect(item.id)}
                                aria-current={isSelected ? 'page' : undefined}
                                className={`w-full min-h-[58px] px-4 py-3 rounded-2xl border flex items-center gap-3.5 text-start transition-colors duration-150 ease-out active:scale-[0.99] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                                  isSelected
                                    ? 'bg-accent-tint dark:bg-accent-tint border-accent text-ink dark:text-ink'
                                    : 'bg-surface-raised dark:bg-surface border-line dark:border-line text-ink dark:text-ink hover:bg-surface-sunk dark:hover:bg-surface-hover'
                                }`}
                              >
                                <div
                                  className={`relative w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                                    isSelected
                                      ? 'bg-accent text-accent-fg'
                                      : 'bg-surface-muted dark:bg-surface-hover text-ink-muted dark:text-ink-muted'
                                  }`}
                                >
                                  {item.icon}
                                  {item.isPulsing && (
                                    <>
                                      <span aria-hidden="true" className="absolute -top-0.5 -end-0.5 w-2.5 h-2.5 rounded-full bg-accent ring-2 ring-surface-raised dark:ring-surface" />
                                      <span className="sr-only">{t('a11y.focusRunning', 'Focus timer running')}</span>
                                    </>
                                  )}
                                  {item.hasBadge && !item.isPulsing && (
                                    <>
                                      <span aria-hidden="true" className="absolute -top-0.5 -end-0.5 w-2.5 h-2.5 rounded-full bg-accent ring-2 ring-surface-raised dark:ring-surface" />
                                      <span className="sr-only">{t('update.availableTitle', 'Update available')}</span>
                                    </>
                                  )}
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="text-[15px] font-bold truncate">{item.label}</div>
                                </div>
                                {isSelected ? (
                                  <Check className="w-4 h-4 text-accent-text dark:text-accent shrink-0" />
                                ) : (
                                  <ChevronRight className="w-4 h-4 text-ink-soft dark:text-ink-soft shrink-0 rtl:rotate-180" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Check-in & Support Tools Group */}
                      <div className="space-y-2.5 pt-4 border-t border-line dark:border-line">
                        <div className="px-1 text-xs font-bold text-ink-soft dark:text-ink-soft">
                          {t('more.sectionTools', 'Check-in & Tools')}
                        </div>

                        <div className="space-y-2">
                          {moreToolItems.map((tool) => (
                            <button
                              key={`mobile-tool-${tool.id}`}
                              id={`mobile-more-item-${tool.id}`}
                              type="button"
                                onClick={tool.onClick}
                              className="w-full min-h-[58px] px-4 py-3 rounded-2xl border bg-surface-raised dark:bg-surface border-line dark:border-line text-ink dark:text-ink hover:bg-surface-sunk dark:hover:bg-surface-hover flex items-center gap-3.5 text-start transition-colors duration-150 ease-out active:scale-[0.99] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                            >
                              <div className="w-10 h-10 rounded-xl bg-surface-muted dark:bg-surface-hover text-ink-muted dark:text-ink-muted flex items-center justify-center shrink-0">
                                {tool.icon}
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="text-[15px] font-bold truncate">{tool.label}</div>
                              </div>
                              <ChevronRight className="w-4 h-4 text-ink-soft dark:text-ink-soft shrink-0 rtl:rotate-180" />
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
};
