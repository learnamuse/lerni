import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { getMotionPresets, presetProps } from '../../utils/motion';
import { X } from 'lucide-react';
import { translate } from '../../locales';
import type { Language } from '../../types';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  message: string;
  action?: ToastAction;
  /** Milliseconds before auto-dismiss. Defaults to 5000. */
  duration?: number;
}

interface ToastItem extends ToastOptions {
  id: number;
}

interface ToastContextValue {
  showToast: (options: ToastOptions | string) => number;
  dismissToast: (id: number) => void;
}

const noop = () => 0;

const ToastContext = createContext<ToastContextValue>({
  showToast: noop,
  dismissToast: () => {},
});

const DEFAULT_DURATION = 5000;
const MAX_VISIBLE = 3;

const currentLang = (): Language => {
  const lang = typeof document !== 'undefined' ? document.documentElement.lang : '';
  return (lang.toLowerCase().startsWith('fa') ? 'fa' : 'en') as Language;
};

const ToastView: React.FC<{ toast: ToastItem; onDismiss: (id: number) => void }> = ({ toast, onDismiss }) => {
  const [paused, setPaused] = useState(false);
  const remainingRef = useRef(toast.duration ?? DEFAULT_DURATION);

  useEffect(() => {
    if (paused) return;
    const startedAt = Date.now();
    const timer = window.setTimeout(() => onDismiss(toast.id), remainingRef.current);
    return () => {
      window.clearTimeout(timer);
      remainingRef.current = Math.max(1000, remainingRef.current - (Date.now() - startedAt));
    };
  }, [paused, onDismiss, toast.id]);

  return (
    <motion.div
      layout={!getMotionPresets().reduced}
      {...presetProps('fadeUp')}
      transition={getMotionPresets().layout}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="pointer-events-auto flex w-full items-center gap-2 rounded-2xl bg-ink text-canvas shadow-lg ps-4 pe-1.5 py-1.5 min-h-12"
    >
      <p className="flex-1 text-sm font-medium leading-snug py-2">{toast.message}</p>
      {toast.action && (
        <button
          type="button"
          onClick={() => {
            toast.action?.onClick();
            onDismiss(toast.id);
          }}
          className="min-h-11 min-w-11 shrink-0 rounded-xl px-3 text-sm font-bold text-accent-bright hover:bg-canvas/10 transition-colors"
        >
          {toast.action.label}
        </button>
      )}
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label={translate(currentLang(), 'common.close')}
        className="min-h-11 min-w-11 shrink-0 inline-flex items-center justify-center rounded-xl text-canvas/70 hover:text-canvas hover:bg-canvas/10 transition-colors"
      >
        <X size={18} aria-hidden="true" />
      </button>
    </motion.div>
  );
};

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const idRef = useRef(0);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((toast) => toast.id !== id));
  }, []);

  const showToast = useCallback((options: ToastOptions | string) => {
    const normalized: ToastOptions = typeof options === 'string' ? { message: options } : options;
    const id = ++idRef.current;
    setToasts((prev) => [...prev, { ...normalized, id }].slice(-MAX_VISIBLE));
    return id;
  }, []);

  const value = useMemo(() => ({ showToast, dismissToast }), [showToast, dismissToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed inset-x-0 z-[60] flex flex-col items-center gap-2 px-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] md:bottom-[max(env(safe-area-inset-bottom),1.5rem)]"
      >
        <div className="relative flex w-full max-w-md flex-col gap-2">
          <AnimatePresence initial={false}>
            {toasts.map((toast) => (
              <ToastView key={toast.id} toast={toast} onDismiss={dismissToast} />
            ))}
          </AnimatePresence>
        </div>
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = () => useContext(ToastContext);
