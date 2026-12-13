import React from 'react';

type SwitchProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'role' | 'className'> & {
  /** Extra classes for the outer <label> wrapper */
  className?: string;
};

/**
 * Accessible on/off switch: a native checkbox exposed as role="switch".
 * - Off track has a strong outline (≥3:1 against light & dark surfaces).
 * - Keyboard focus shows a visible ring (focus-visible only).
 * - Thumb position uses logical insets so it mirrors correctly in RTL.
 * - Wrapper guarantees a 44×44px tap target.
 * Pass `aria-label` or `aria-labelledby` so the switch has an accessible name.
 */
export const Switch: React.FC<SwitchProps> = ({ className = '', ...inputProps }) => (
  <label
    className={`relative inline-flex items-center justify-center min-w-[44px] min-h-[44px] cursor-pointer shrink-0 has-[:disabled]:cursor-not-allowed ${className}`}
  >
    <input type="checkbox" role="switch" className="sr-only peer" {...inputProps} />
    <span
      aria-hidden="true"
      className="relative w-11 h-6 rounded-full border-2 border-ink-soft bg-surface-muted transition-colors duration-150 ease-out peer-checked:bg-accent peer-checked:border-accent-deep peer-focus-visible:ring-2 peer-focus-visible:ring-accent-deep peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-surface peer-disabled:opacity-50 after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:h-4 after:w-4 after:rounded-full after:bg-ink-soft after:shadow-xs after:transition-transform after:duration-200 after:ease-out peer-checked:after:bg-white peer-checked:after:translate-x-5 rtl:peer-checked:after:-translate-x-5"
    />
  </label>
);
