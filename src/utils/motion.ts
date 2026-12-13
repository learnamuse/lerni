import { useState, useEffect, useSyncExternalStore } from 'react';
import type { Options as ConfettiOptions } from 'canvas-confetti';
import type { Transition, Variants, TargetAndTransition } from 'motion/react';
import { SensoryTier } from '../types';

/* =============================================================================
 * Lerni motion system
 * -----------------------------------------------------------------------------
 * Principles (neurodivergent-friendly, Material Expressive inspired):
 * - Animate only compositor-friendly properties: opacity + transform
 *   (x / y / scale). Never width / height / top / left / margin, except the
 *   explicit `collapse*` helpers for small accordions.
 * - Short, predictable durations (100–320ms). Enter = decelerate, exit =
 *   accelerate and ~30% faster than enter.
 * - Springs are critically damped (bounce: 0) in the default 'calm' tier;
 *   only the 'playful' tier gets a hint of bounce (≤ 0.15). No loops.
 * - 'minimal' tier / in-app Reduce Motion / OS prefers-reduced-motion collapse
 *   every preset to a plain opacity fade. (App's <MotionConfig
 *   reducedMotion="always"> additionally strips transforms globally.)
 * ===========================================================================*/

/* ---------------------------------------------------------------------------
 * Easing tokens (Material 3 cubic-beziers)
 * ------------------------------------------------------------------------- */
export const EASE = {
  /** Material standard: general on-screen movement / state changes */
  standard: [0.2, 0, 0, 1],
  /** Elements entering the screen */
  standardDecelerate: [0, 0, 0, 1],
  /** Elements leaving the screen */
  standardAccelerate: [0.3, 0, 1, 1],
  /** Emphasized (single-bezier approximation of M3's emphasized path) */
  emphasized: [0.2, 0, 0, 1],
  /** Emphasized enter: hero surfaces (dialogs, sheets, full-screen views) */
  emphasizedDecelerate: [0.05, 0.7, 0.1, 1],
  /** Emphasized exit */
  emphasizedAccelerate: [0.3, 0, 0.8, 0.15],
  /** Constant-rate motion (timers, progress ticking) */
  linear: [0, 0, 1, 1],
} as const;

/** CSS strings of the same curves, for inline `style.transition` or Tailwind arbitrary values. */
export const EASE_CSS = {
  standard: 'cubic-bezier(0.2, 0, 0, 1)',
  standardDecelerate: 'cubic-bezier(0, 0, 0, 1)',
  standardAccelerate: 'cubic-bezier(0.3, 0, 1, 1)',
  emphasized: 'cubic-bezier(0.2, 0, 0, 1)',
  emphasizedDecelerate: 'cubic-bezier(0.05, 0.7, 0.1, 1)',
  emphasizedAccelerate: 'cubic-bezier(0.3, 0, 0.8, 0.15)',
} as const;

/* ---------------------------------------------------------------------------
 * Duration tokens (seconds; `DURATION_MS` for setTimeout / CSS)
 * ------------------------------------------------------------------------- */
export const DURATION = {
  /** Press feedback, icon swaps */
  instant: 0.1,
  /** Small exits, chips, tooltips, hover-ish state */
  fast: 0.15,
  /** Default enter for content, list items, section crossfade */
  base: 0.22,
  /** Dialogs, sheets, full-screen views */
  slow: 0.3,
  /** Large surfaces travelling far (bottom sheet from off-screen) */
  slower: 0.38,
} as const;

export const DURATION_MS = {
  instant: 100,
  fast: 150,
  base: 220,
  slow: 300,
  slower: 380,
} as const;

/* ---------------------------------------------------------------------------
 * Legacy exports (kept stable; many components import these)
 * ------------------------------------------------------------------------- */
export const FADE_EASE = EASE.standard;

export const FAST_FADE = {
  duration: DURATION.fast,
  ease: FADE_EASE,
};

export const FADE_TRANSITION = {
  duration: 0.18,
  ease: FADE_EASE,
};

export const COLLAPSE_TRANSITION = {
  duration: 0.2,
  ease: FADE_EASE,
};

/* ---------------------------------------------------------------------------
 * Transition presets
 * ------------------------------------------------------------------------- */
export const TRANSITION = {
  instant: { duration: DURATION.instant, ease: EASE.standard },
  fast: { duration: DURATION.fast, ease: EASE.standard },
  base: { duration: DURATION.base, ease: EASE.standard },
  /** Content entering */
  enter: { duration: DURATION.base, ease: EASE.standardDecelerate },
  /** Content leaving (shorter, accelerate) */
  exit: { duration: DURATION.fast, ease: EASE.standardAccelerate },
  /** Hero surfaces entering (dialogs / sheets / full-screen) */
  emphasizedEnter: { duration: DURATION.slow, ease: EASE.emphasizedDecelerate },
  /** Hero surfaces leaving */
  emphasizedExit: { duration: DURATION.fast + 0.03, ease: EASE.emphasizedAccelerate },
  /** Progress bars / rings moving to a new value */
  progress: { duration: 0.45, ease: EASE.standard },
  /** One-second timer ticks: constant rate so a ring sweeps smoothly */
  tick: { duration: 1, ease: 'linear' },
  /** Instant (used when motion must be skipped entirely) */
  none: { duration: 0 },
} satisfies Record<string, Transition>;

/* ---------------------------------------------------------------------------
 * Spring presets — critically damped (no overshoot) unless noted
 * ------------------------------------------------------------------------- */
export const SPRING = {
  /** Calm, soft settle: cards, layout shifts, list reordering */
  gentle: { type: 'spring', visualDuration: 0.32, bounce: 0 },
  /** Quick response: toggles, press release, small chips */
  snappy: { type: 'spring', visualDuration: 0.18, bounce: 0 },
  /** Bottom sheets & dialogs following the finger / sliding in */
  sheet: { type: 'spring', visualDuration: 0.34, bounce: 0 },
  /** Layout animations (`layout` prop) */
  layout: { type: 'spring', visualDuration: 0.28, bounce: 0 },
  /** 'playful' tier only: a hint of life, still never wobbly */
  playful: { type: 'spring', visualDuration: 0.3, bounce: 0.15 },
} satisfies Record<string, Transition>;

/** Transition for `layout` / `layout="position"` props (list reflow, accordions). */
export const LAYOUT_TRANSITION: Transition = SPRING.layout;

/* ---------------------------------------------------------------------------
 * Reactive motion state (in-app Reduce Motion + sensory tier + OS setting)
 * ------------------------------------------------------------------------- */
export function getOsPrefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Tracks the user's OS/browser `prefers-reduced-motion: reduce` setting live.
 */
export function usePrefersReducedMotion(): boolean {
  const [prefersReduced, setPrefersReduced] = useState<boolean>(() =>
    getOsPrefersReducedMotion()
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReduced(mql.matches);

    const onChange = (e: MediaQueryListEvent) => {
      setPrefersReduced(e.matches);
    };

    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    }
    // Legacy Safari fallback
    mql.addListener(onChange);
    return () => mql.removeListener(onChange);
  }, []);

  return prefersReduced;
}

export interface MotionState {
  reduceMotion: boolean;
  sensoryTier: SensoryTier;
}

let runtimeReduceMotion = false;
let runtimeSensoryTier: SensoryTier = 'calm';

function computeMotionState(): MotionState {
  const osReduced = getOsPrefersReducedMotion();
  const effectiveReduced =
    runtimeReduceMotion || osReduced || runtimeSensoryTier === 'minimal';
  return {
    reduceMotion: effectiveReduced,
    sensoryTier: effectiveReduced ? 'minimal' : runtimeSensoryTier,
  };
}

let motionSnapshot: MotionState = computeMotionState();
const motionListeners = new Set<() => void>();
let detachOsListener: (() => void) | null = null;

function refreshMotionSnapshot() {
  const next = computeMotionState();
  if (
    next.reduceMotion !== motionSnapshot.reduceMotion ||
    next.sensoryTier !== motionSnapshot.sensoryTier
  ) {
    motionSnapshot = next;
    motionListeners.forEach((listener) => listener());
  }
}

function subscribeMotionState(listener: () => void): () => void {
  motionListeners.add(listener);
  if (
    !detachOsListener &&
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function'
  ) {
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => refreshMotionSnapshot();
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', onChange);
      detachOsListener = () => mql.removeEventListener('change', onChange);
    } else {
      mql.addListener(onChange);
      detachOsListener = () => mql.removeListener(onChange);
    }
  }
  // Pick up any change that happened before this subscriber attached.
  refreshMotionSnapshot();
  return () => {
    motionListeners.delete(listener);
    if (motionListeners.size === 0 && detachOsListener) {
      detachOsListener();
      detachOsListener = null;
    }
  };
}

export function setRuntimeMotionState(state: {
  reduceMotion: boolean;
  sensoryTier: SensoryTier;
}) {
  runtimeReduceMotion = state.reduceMotion;
  runtimeSensoryTier = state.sensoryTier;
  refreshMotionSnapshot();
}

export function getRuntimeMotionState(): MotionState {
  return computeMotionState();
}

/**
 * Reactive version of `getRuntimeMotionState()`: re-renders when the in-app
 * Reduce Motion / sensory tier (synced by App via `setRuntimeMotionState`) or
 * the OS prefers-reduced-motion setting changes.
 */
export function useMotionState(): MotionState {
  return useSyncExternalStore(
    subscribeMotionState,
    () => motionSnapshot,
    () => motionSnapshot
  );
}

/* ---------------------------------------------------------------------------
 * Variants
 * All variant sets use the labels `hidden` / `visible` / `exit`, so they can
 * be spread with `presence(variants)`:
 *   <motion.div {...presence(m.dialog)} />
 * ------------------------------------------------------------------------- */
type VariantSet = Variants & {
  hidden: TargetAndTransition;
  visible: TargetAndTransition;
  exit: TargetAndTransition;
};

/** Plain opacity fade — the universal reduced-motion fallback. */
const fadeVariants: VariantSet = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: TRANSITION.fast },
  exit: { opacity: 0, transition: TRANSITION.fast },
};

export interface MotionPresets {
  /** Whether presets are reduced to opacity-only fades */
  reduced: boolean;
  /** Effective tier the presets were built for */
  tier: SensoryTier;
  /** Opacity only */
  fade: VariantSet;
  /** Content / cards appearing: fade + small rise */
  fadeUp: VariantSet;
  /** Centered dialogs & popovers: fade + slight scale */
  dialog: VariantSet;
  /** Scrim behind dialogs/sheets (opacity only, never blur-animated) */
  backdrop: VariantSet;
  /** Bottom-anchored sheet sliding up from the screen edge */
  sheet: VariantSet;
  /** Full-screen modal views: fade + gentle rise (no full-height slide) */
  fullscreen: VariantSet;
  /** Top-level section / tab switch (use with AnimatePresence mode="wait") */
  section: VariantSet;
  /**
   * Wizard steps & in-place view swaps (AnimatePresence mode="wait").
   * Pass `custom={stepDirection(forward, isRtl)}` to both AnimatePresence
   * and the child for a short horizontal slide that mirrors in RTL.
   */
  step: Variants;
  /** List rows: pass `custom={index}` for a capped stagger on first mount */
  listItem: Variants;
  /** Parent of `listItem`s when you prefer orchestration over `custom` */
  listContainer: Variants;
  /** Small popover / menu anchored to a trigger */
  popover: VariantSet;
  /** Press feedback props: spread onto motion.button (`{...m.press}`) */
  press: { whileTap?: TargetAndTransition };
  /** Transition for `layout` props */
  layout: Transition;
  /** Default spring for state changes in this tier */
  spring: Transition;
}

const LIST_STAGGER = 0.025;
const LIST_STAGGER_CAP = 8;

/** Signed direction for `step` variants: forward in LTR = +1, mirrored in RTL. */
export function stepDirection(forward: boolean, isRtl = false): number {
  const dir = forward ? 1 : -1;
  return isRtl ? -dir : dir;
}

function buildPresets(state: MotionState): MotionPresets {
  const { reduceMotion, sensoryTier } = state;

  if (reduceMotion || sensoryTier === 'minimal') {
    const fadeStep: Variants = {
      hidden: { opacity: 0 },
      visible: { opacity: 1, transition: TRANSITION.fast },
      exit: { opacity: 0, transition: TRANSITION.fast },
    };
    return {
      reduced: true,
      tier: 'minimal',
      fade: fadeVariants,
      fadeUp: fadeVariants,
      dialog: fadeVariants,
      backdrop: fadeVariants,
      sheet: fadeVariants,
      fullscreen: fadeVariants,
      section: fadeVariants,
      step: fadeStep,
      listItem: fadeStep,
      listContainer: { hidden: {}, visible: {}, exit: {} },
      popover: fadeVariants,
      press: {},
      layout: TRANSITION.none,
      spring: TRANSITION.fast,
    };
  }

  const playful = sensoryTier === 'playful';
  // Calm keeps distances tiny so motion reads as "settling", not "moving".
  const rise = playful ? 12 : 8;
  const stepShift = playful ? 24 : 16;
  const dialogScale = playful ? 0.94 : 0.96;
  const spring = playful ? SPRING.playful : SPRING.gentle;

  const fadeUp: VariantSet = {
    hidden: { opacity: 0, y: rise },
    visible: { opacity: 1, y: 0, transition: TRANSITION.enter },
    exit: { opacity: 0, y: rise / 2, transition: TRANSITION.exit },
  };

  const dialog: VariantSet = {
    hidden: { opacity: 0, scale: dialogScale },
    visible: {
      opacity: 1,
      scale: 1,
      transition: playful
        ? { opacity: TRANSITION.enter, scale: SPRING.playful }
        : TRANSITION.emphasizedEnter,
    },
    exit: { opacity: 0, scale: 0.98, transition: TRANSITION.emphasizedExit },
  };

  const backdrop: VariantSet = {
    hidden: { opacity: 0 },
    visible: { opacity: 1, transition: { duration: DURATION.base, ease: EASE.standard } },
    exit: { opacity: 0, transition: { duration: DURATION.fast, ease: EASE.standard, delay: 0.03 } },
  };

  const sheet: VariantSet = {
    hidden: { y: '100%' },
    visible: { y: 0, transition: playful ? SPRING.playful : TRANSITION.emphasizedEnter },
    exit: { y: '100%', transition: { duration: DURATION.base, ease: EASE.emphasizedAccelerate } },
  };

  const fullscreen: VariantSet = {
    hidden: { opacity: 0, y: playful ? 24 : 16 },
    visible: {
      opacity: 1,
      y: 0,
      transition: {
        y: TRANSITION.emphasizedEnter,
        opacity: { duration: DURATION.base, ease: EASE.standard },
      },
    },
    exit: { opacity: 0, y: 8, transition: TRANSITION.emphasizedExit },
  };

  const section: VariantSet = {
    hidden: { opacity: 0, y: 6 },
    visible: { opacity: 1, y: 0, transition: TRANSITION.enter },
    // Exit is opacity-only and quick so mode="wait" doesn't feel laggy.
    exit: { opacity: 0, transition: { duration: 0.12, ease: EASE.standardAccelerate } },
  };

  const step: Variants = {
    hidden: (dir: number = 1) => ({ opacity: 0, x: stepShift * dir }),
    visible: { opacity: 1, x: 0, transition: TRANSITION.enter },
    exit: (dir: number = 1) => ({
      opacity: 0,
      x: -(stepShift / 2) * dir,
      transition: TRANSITION.exit,
    }),
  };

  const listItem: Variants = {
    hidden: { opacity: 0, y: rise / 2 },
    visible: (i: number = 0) => ({
      opacity: 1,
      y: 0,
      transition: {
        ...TRANSITION.enter,
        delay: Math.min(Math.max(i, 0), LIST_STAGGER_CAP) * LIST_STAGGER,
      },
    }),
    exit: { opacity: 0, transition: TRANSITION.exit },
  };

  const listContainer: Variants = {
    hidden: {},
    visible: { transition: { staggerChildren: LIST_STAGGER } },
    exit: {},
  };

  const popover: VariantSet = {
    hidden: { opacity: 0, scale: 0.97, y: -4 },
    visible: { opacity: 1, scale: 1, y: 0, transition: TRANSITION.enter },
    exit: { opacity: 0, scale: 0.98, transition: TRANSITION.exit },
  };

  return {
    reduced: false,
    tier: playful ? 'playful' : 'calm',
    fade: fadeVariants,
    fadeUp,
    dialog,
    backdrop,
    sheet,
    fullscreen,
    section,
    step,
    listItem,
    listContainer,
    popover,
    press: {
      whileTap: {
        scale: playful ? 0.95 : 0.97,
        transition: SPRING.snappy,
      },
    },
    layout: SPRING.layout,
    spring,
  };
}

const presetCache = new Map<string, MotionPresets>();

/** Non-hook access (e.g. outside React or in callbacks). */
export function getMotionPresets(state: MotionState = getRuntimeMotionState()): MotionPresets {
  const key = `${state.reduceMotion ? 1 : 0}:${state.sensoryTier}`;
  let presets = presetCache.get(key);
  if (!presets) {
    presets = buildPresets(state);
    presetCache.set(key, presets);
  }
  return presets;
}

/**
 * Tier-aware motion presets. Returned objects are referentially stable per
 * tier, so they are safe to pass straight to `variants`.
 *
 *   const m = useMotionPresets();
 *   <AnimatePresence>
 *     {open && (
 *       <motion.div key="scrim" {...presence(m.backdrop)} className="fixed inset-0 bg-black/40" />
 *     )}
 *     {open && <motion.div key="dialog" {...presence(m.dialog)} />}
 *   </AnimatePresence>
 */
export function useMotionPresets(): MotionPresets {
  return getMotionPresets(useMotionState());
}

/** Static calm-tier presets for module-level use. Prefer `useMotionPresets()`. */
export const MOTION = getMotionPresets({ reduceMotion: false, sensoryTier: 'calm' });

/**
 * Spread helper wiring a variant set to AnimatePresence lifecycle labels.
 *   <motion.div {...presence(m.fadeUp)} />
 */
export function presence(variants: Variants) {
  return {
    variants,
    initial: 'hidden',
    animate: 'visible',
    exit: 'exit',
  } as const;
}

type PresetName = {
  [K in keyof MotionPresets]: MotionPresets[K] extends VariantSet ? K : never;
}[keyof MotionPresets];

/**
 * Non-hook shorthand: `<motion.div {...presetProps('dialog')} />`.
 * Reads the current runtime tier at render time (modals/overlays re-render
 * when they open, so they always pick up the active tier).
 */
export function presetProps(name: PresetName) {
  return presence(getMotionPresets()[name]);
}

/**
 * Props for a row inside `<AnimatePresence mode="popLayout" initial={false}>`:
 * fades/rises in with a capped stagger, and siblings glide (layout="position")
 * instead of snapping when a row is added or removed. Reduced: fade only.
 *   {items.map((it, i) => <motion.div key={it.id} {...listItemProps(i)} />)}
 */
export function listItemProps(index = 0) {
  const m = getMotionPresets();
  return {
    layout: m.reduced ? false : ('position' as const),
    variants: m.listItem,
    custom: index,
    initial: 'hidden',
    animate: 'visible',
    exit: 'exit',
    transition: m.layout,
  } as const;
}

/**
 * Height collapse for small accordions/expanders only (animates layout; keep
 * contents light). Opacity finishes before height on exit so text never
 * squashes. Collapses to a quick fade when motion is reduced.
 */
export function getCollapseVariants(reduced: boolean): VariantSet {
  if (reduced) return fadeVariants;
  return {
    hidden: { opacity: 0, height: 0 },
    visible: {
      opacity: 1,
      height: 'auto',
      transition: {
        height: { duration: DURATION.base, ease: EASE.standard },
        opacity: { duration: DURATION.base, ease: EASE.standard, delay: 0.04 },
      },
    },
    exit: {
      opacity: 0,
      height: 0,
      transition: {
        height: { duration: DURATION.fast + 0.03, ease: EASE.standardAccelerate },
        opacity: { duration: 0.1, ease: EASE.standard },
      },
    },
  };
}

const collapseFull = getCollapseVariants(false);

/**
 * Non-hook shorthand for expanders: `<motion.div {...collapseProps()} className="overflow-hidden" />`.
 * Must sit inside an AnimatePresence. Reduced motion → plain fade.
 */
export function collapseProps() {
  return presence(getMotionPresets().reduced ? fadeVariants : collapseFull);
}

/* ---------------------------------------------------------------------------
 * Celebration (confetti)
 * ------------------------------------------------------------------------- */

/**
 * Triggers screen-wide celebratory rewards (confetti) ONLY when:
 * - Sensory Tier is 'playful'
 * - Reduce Motion (in-app and OS prefers-reduced-motion) is OFF
 * In 'calm' (default) and 'minimal', zero screen-wide confetti is emitted.
 */
export function triggerCelebration(options?: ConfettiOptions): void {
  const { reduceMotion, sensoryTier } = getRuntimeMotionState();
  if (reduceMotion || sensoryTier !== 'playful') {
    return;
  }
  // Loaded on demand: canvas-confetti is only needed in the 'playful' tier.
  import('canvas-confetti')
    .then(({ default: confetti }) => {
      confetti({
        particleCount: 28,
        spread: 48,
        origin: { y: 0.65 },
        ...options,
        disableForReducedMotion: true,
      });
    })
    .catch(() => {
      // Ignore canvas/network errors in headless or offline environments
    });
}
