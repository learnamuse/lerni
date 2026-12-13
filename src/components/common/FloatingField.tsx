import React, { useState, useId, useRef, useEffect, useImperativeHandle } from 'react';
import { ChevronDown } from 'lucide-react';
import { useI18n } from '../../utils/i18n';

const DEFAULT_LABEL_BG = 'bg-surface-raised dark:bg-surface';

const fieldBorderClass = (isFocused: boolean, hasError: boolean) =>
  hasError
    ? `border-danger ${isFocused ? 'ring-2 ring-danger/20' : ''}`
    : isFocused
    ? 'border-accent ring-2 ring-accent/20'
    : 'border-line-strong dark:border-line-strong hover:border-ink-soft/75 dark:hover:border-ink-soft';

const isDirFlipped = (dir: string | undefined, isRtl: boolean) =>
  dir === 'ltr' ? isRtl : dir === 'rtl' ? !isRtl : false;

const joinIds = (...ids: Array<string | undefined | false>) => ids.filter(Boolean).join(' ') || undefined;

interface FieldMessageProps {
  id: string;
  error?: string;
  helperText?: string;
}

const FieldMessage: React.FC<FieldMessageProps> = ({ id, error, helperText }) => {
  if (!error && !helperText) return null;
  return error ? (
    <p id={id} role="alert" className="mt-1.5 px-3.5 text-xs font-semibold text-danger">
      {error}
    </p>
  ) : (
    <p id={id} className="mt-1.5 px-3.5 text-xs font-medium text-ink-soft">
      {helperText}
    </p>
  );
};

interface BaseFloatingProps {
  label: React.ReactNode;
  labelBgClassName?: string;
  containerClassName?: string;
  roundedClassName?: string;
  alwaysFloat?: boolean;
  startIcon?: React.ReactNode;
  endAdornment?: React.ReactNode;
  centerLabel?: boolean;
  /** Error message: marks the field invalid and is announced to assistive tech */
  error?: string;
  /** Supporting text shown below the field when there is no error */
  helperText?: string;
}

export interface FloatingInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'className'>,
    BaseFloatingProps {
  inputClassName?: string;
}

export const FloatingInput = React.forwardRef<HTMLInputElement, FloatingInputProps>(
  (
    {
      label,
      labelBgClassName = DEFAULT_LABEL_BG,
      containerClassName = '',
      roundedClassName = 'rounded-2xl',
      alwaysFloat = false,
      startIcon,
      endAdornment,
      centerLabel = false,
      inputClassName = '',
      id,
      value,
      defaultValue,
      placeholder,
      disabled,
      dir,
      onFocus,
      onBlur,
      error,
      helperText,
      'aria-describedby': ariaDescribedBy,
      ...rest
    },
    forwardedRef
  ) => {
    const { isRtl } = useI18n();
    const generatedId = useId();
    const inputId = id || generatedId;
    const messageId = `${inputId}-message`;
    const hasMessage = Boolean(error || helperText);
    const localRef = useRef<HTMLInputElement>(null);
    useImperativeHandle(forwardedRef, () => localRef.current as HTMLInputElement);

    const [isFocused, setIsFocused] = useState(false);

    useEffect(() => {
      if (localRef.current && document.activeElement === localRef.current) {
        setIsFocused(true);
      }
    }, []);

    const hasValue =
      value !== undefined
        ? value !== null && String(value).length > 0
        : defaultValue !== undefined && defaultValue !== null && String(defaultValue).length > 0;

    const isFloating = alwaysFloat || isFocused || hasValue;
    const activePlaceholder = isFloating ? placeholder : undefined;

    const field = (
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        className={`relative ${roundedClassName} border transition-colors duration-150 ease-out ${fieldBorderClass(isFocused, Boolean(error))} ${disabled ? 'opacity-60 cursor-not-allowed' : ''} ${containerClassName}`}
      >
        {startIcon && (
          <div className="absolute start-3.5 top-1/2 -translate-y-1/2 text-ink-soft pointer-events-none flex items-center justify-center">
            {startIcon}
          </div>
        )}

        <label
          htmlFor={inputId}
          className={`pointer-events-none absolute z-10 leading-tight transition-[top,transform,font-size,color] duration-150 ease-out truncate ${
            centerLabel
              ? isFloating
                ? `left-1/2 -translate-x-1/2 -top-2.5 translate-y-0 px-1.5 text-[11px] font-bold max-w-[calc(100%-24px)] rounded-sm ${labelBgClassName} ${
                    isFocused
                      ? 'text-accent-text dark:text-accent'
                      : 'text-ink-muted dark:text-ink-muted'
                  }`
                : 'left-1/2 -translate-x-1/2 top-1/2 -translate-y-1/2 text-xs sm:text-[13px] font-medium text-ink-soft max-w-[calc(100%-28px)]'
              : isFloating
              ? `start-3 -top-2.5 translate-y-0 px-1.5 text-[11px] font-bold max-w-[calc(100%-24px)] rounded-sm ${labelBgClassName} ${
                  isFocused
                    ? 'text-accent-text dark:text-accent'
                    : 'text-ink-muted dark:text-ink-muted'
                }`
              : `${startIcon ? 'start-10' : 'start-3.5'} top-1/2 -translate-y-1/2 text-xs sm:text-[13px] font-medium text-ink-soft ${
                  endAdornment ? 'max-w-[calc(100%-56px)]' : 'max-w-[calc(100%-28px)]'
                }`
          }`}
        >
          {label}
        </label>

        <input
          {...rest}
          ref={localRef}
          id={inputId}
          dir={dir}
          aria-invalid={error ? true : undefined}
          aria-describedby={joinIds(ariaDescribedBy, hasMessage && messageId)}
          value={value}
          defaultValue={defaultValue}
          disabled={disabled}
          placeholder={activePlaceholder}
          onFocus={(e) => {
            setIsFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setIsFocused(false);
            onBlur?.(e);
          }}
          className={`w-full bg-transparent ${roundedClassName} ${
            // Icons follow the wrapper's direction; if the input overrides dir (e.g. dir="ltr" for API keys), swap sides
            isDirFlipped(dir, isRtl)
              ? `${startIcon ? 'pe-10' : 'pe-3.5'} ${endAdornment ? 'ps-11' : 'ps-3.5'}`
              : `${startIcon ? 'ps-10' : 'ps-3.5'} ${endAdornment ? 'pe-11' : 'pe-3.5'}`
          } py-3 min-h-[46px] text-base sm:text-sm font-medium text-ink dark:text-ink placeholder:text-ink-soft/75 focus:outline-none ${inputClassName}`}
        />

        {endAdornment && (
          <div className="absolute end-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
            {endAdornment}
          </div>
        )}
      </div>
    );

    if (!hasMessage) return field;
    return (
      <div className="min-w-0">
        {field}
        <FieldMessage id={messageId} error={error} helperText={helperText} />
      </div>
    );
  }
);

FloatingInput.displayName = 'FloatingInput';

export interface FloatingTextareaProps
  extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'className'>,
    BaseFloatingProps {
  textareaClassName?: string;
}

export const FloatingTextarea = React.forwardRef<HTMLTextAreaElement, FloatingTextareaProps>(
  (
    {
      label,
      labelBgClassName = DEFAULT_LABEL_BG,
      containerClassName = '',
      roundedClassName = 'rounded-2xl',
      alwaysFloat = false,
      endAdornment,
      textareaClassName = '',
      id,
      value,
      defaultValue,
      placeholder,
      disabled,
      dir,
      onFocus,
      onBlur,
      error,
      helperText,
      'aria-describedby': ariaDescribedBy,
      ...rest
    },
    forwardedRef
  ) => {
    const { isRtl } = useI18n();
    const generatedId = useId();
    const textareaId = id || generatedId;
    const messageId = `${textareaId}-message`;
    const hasMessage = Boolean(error || helperText);
    const localRef = useRef<HTMLTextAreaElement>(null);
    useImperativeHandle(forwardedRef, () => localRef.current as HTMLTextAreaElement);

    const [isFocused, setIsFocused] = useState(false);

    useEffect(() => {
      if (localRef.current && document.activeElement === localRef.current) {
        setIsFocused(true);
      }
    }, []);

    const hasValue =
      value !== undefined
        ? value !== null && String(value).length > 0
        : defaultValue !== undefined && defaultValue !== null && String(defaultValue).length > 0;

    const isFloating = alwaysFloat || isFocused || hasValue;
    const activePlaceholder = isFloating ? placeholder : undefined;

    const field = (
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        className={`relative ${roundedClassName} border transition-colors duration-150 ease-out ${fieldBorderClass(isFocused, Boolean(error))} ${disabled ? 'opacity-60 cursor-not-allowed' : ''} ${containerClassName}`}
      >
        <label
          htmlFor={textareaId}
          className={`pointer-events-none absolute z-10 leading-tight transition-[top,transform,font-size,color] duration-150 ease-out truncate ${
            isFloating
              ? `start-3 -top-2.5 px-1.5 text-[11px] font-bold max-w-[calc(100%-24px)] rounded-sm ${labelBgClassName} ${
                  isFocused
                    ? 'text-accent-text dark:text-accent'
                    : 'text-ink-muted dark:text-ink-muted'
                }`
              : 'start-3.5 top-3.5 text-xs sm:text-[13px] font-medium text-ink-soft max-w-[calc(100%-28px)]'
          }`}
        >
          {label}
        </label>

        <textarea
          {...rest}
          ref={localRef}
          id={textareaId}
          dir={dir}
          aria-invalid={error ? true : undefined}
          aria-describedby={joinIds(ariaDescribedBy, hasMessage && messageId)}
          value={value}
          defaultValue={defaultValue}
          disabled={disabled}
          placeholder={activePlaceholder}
          onFocus={(e) => {
            setIsFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setIsFocused(false);
            onBlur?.(e);
          }}
          className={`w-full bg-transparent ${roundedClassName} px-3.5 pt-3.5 pb-3 text-base sm:text-sm font-medium text-ink dark:text-ink placeholder:text-ink-soft/75 focus:outline-none leading-relaxed ${textareaClassName}`}
        />

        {endAdornment && (
          <div className="absolute end-2.5 top-2.5 flex items-center gap-1">
            {endAdornment}
          </div>
        )}
      </div>
    );

    if (!hasMessage) return field;
    return (
      <div className="min-w-0">
        {field}
        <FieldMessage id={messageId} error={error} helperText={helperText} />
      </div>
    );
  }
);

FloatingTextarea.displayName = 'FloatingTextarea';

export interface FloatingSelectProps
  extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'className'>,
    BaseFloatingProps {
  selectClassName?: string;
}

export const FloatingSelect = React.forwardRef<HTMLSelectElement, FloatingSelectProps>(
  (
    {
      label,
      labelBgClassName = DEFAULT_LABEL_BG,
      containerClassName = '',
      roundedClassName = 'rounded-2xl',
      startIcon,
      selectClassName = '',
      id,
      disabled,
      dir,
      onFocus,
      onBlur,
      error,
      helperText,
      'aria-describedby': ariaDescribedBy,
      children,
      ...rest
    },
    forwardedRef
  ) => {
    const { isRtl } = useI18n();
    const generatedId = useId();
    const selectId = id || generatedId;
    const messageId = `${selectId}-message`;
    const hasMessage = Boolean(error || helperText);
    const [isFocused, setIsFocused] = useState(false);

    const field = (
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        className={`relative ${roundedClassName} border transition-colors duration-150 ease-out ${fieldBorderClass(isFocused, Boolean(error))} ${disabled ? 'opacity-60 cursor-not-allowed' : ''} ${containerClassName}`}
      >
        {startIcon && (
          <div className="absolute start-3.5 top-1/2 -translate-y-1/2 text-ink-soft pointer-events-none flex items-center justify-center">
            {startIcon}
          </div>
        )}

        <label
          htmlFor={selectId}
          className={`pointer-events-none absolute z-10 start-3 -top-2.5 px-1.5 text-[11px] leading-tight font-bold max-w-[calc(100%-24px)] truncate rounded-sm transition-colors duration-150 ease-out ${labelBgClassName} ${
            isFocused
              ? 'text-accent-text dark:text-accent'
              : 'text-ink-muted dark:text-ink-muted'
          }`}
        >
          {label}
        </label>

        <select
          {...rest}
          ref={forwardedRef}
          id={selectId}
          dir={dir}
          aria-invalid={error ? true : undefined}
          aria-describedby={joinIds(ariaDescribedBy, hasMessage && messageId)}
          disabled={disabled}
          onFocus={(e) => {
            setIsFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setIsFocused(false);
            onBlur?.(e);
          }}
          className={`w-full appearance-none bg-transparent ${roundedClassName} ${
            isDirFlipped(dir, isRtl)
              ? `${startIcon ? 'pe-10' : 'pe-3.5'} ps-9`
              : `${startIcon ? 'ps-10' : 'ps-3.5'} pe-9`
          } py-2.5 min-h-[46px] text-base sm:text-sm font-semibold text-ink dark:text-ink focus:outline-none cursor-pointer disabled:cursor-not-allowed ${selectClassName}`}
        >
          {children}
        </select>

        <div className="absolute end-3 top-1/2 -translate-y-1/2 pointer-events-none text-ink-muted dark:text-ink-muted">
          <ChevronDown className="w-4 h-4" />
        </div>
      </div>
    );

    if (!hasMessage) return field;
    return (
      <div className="min-w-0">
        {field}
        <FieldMessage id={messageId} error={error} helperText={helperText} />
      </div>
    );
  }
);

FloatingSelect.displayName = 'FloatingSelect';
