import { useState, useEffect } from 'react';
import confetti from 'canvas-confetti';
import { SensoryTier } from '../types';

/**
 * Neurodivergent-friendly shared motion & sensory presets:
 * - Short, predictable opacity/color fades (150ms–220ms) with ease-out curve.
 * - Zero springs, zero bounces, zero automatic loops.
 */
export const FADE_EASE = [0.2, 0, 0, 1] as const;

export const FAST_FADE = {
  duration: 0.15,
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

let runtimeReduceMotion = false;
let runtimeSensoryTier: SensoryTier = 'calm';

export function setRuntimeMotionState(state: {
  reduceMotion: boolean;
  sensoryTier: SensoryTier;
}) {
  runtimeReduceMotion = state.reduceMotion;
  runtimeSensoryTier = state.sensoryTier;
}

export function getRuntimeMotionState(): {
  reduceMotion: boolean;
  sensoryTier: SensoryTier;
} {
  const osReduced = getOsPrefersReducedMotion();
  const effectiveReduced =
    runtimeReduceMotion || osReduced || runtimeSensoryTier === 'minimal';
  return {
    reduceMotion: effectiveReduced,
    sensoryTier: effectiveReduced ? 'minimal' : runtimeSensoryTier,
  };
}

/**
 * Triggers screen-wide celebratory rewards (confetti) ONLY when:
 * - Sensory Tier is 'playful'
 * - Reduce Motion (in-app and OS prefers-reduced-motion) is OFF
 * In 'calm' (default) and 'minimal', zero screen-wide confetti is emitted.
 */
export function triggerCelebration(options?: confetti.Options): void {
  const { reduceMotion, sensoryTier } = getRuntimeMotionState();
  if (reduceMotion || sensoryTier !== 'playful') {
    return;
  }
  try {
    confetti({
      particleCount: 28,
      spread: 48,
      origin: { y: 0.65 },
      ...options,
      disableForReducedMotion: true,
    });
  } catch {
    // Ignore canvas errors in headless environments
  }
}
