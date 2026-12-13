import React, { useState, useId, useRef, useEffect, useImperativeHandle } from 'react';
import { ChevronDown } from 'lucide-react';
import { useI18n } from '../../utils/i18n';

const DEFAULT_LABEL_BG = 'bg-white dark:bg-surface';

interface BaseFloatingProps {
  label: React.ReactNode;
  labelBgClassName?: string;
  containerClassName?: string;
  roundedClassName?: string;
  alwaysFloat?: boolean;
  startIcon?: React.ReactNode;
  endAdornment?: React.ReactNode;
  centerLabel?: boolean;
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
      ...rest
    },
    forwardedRef
  ) => {
    const { isRtl } = useI18n();
    const generatedId = useId();
    const inputId = id || generatedId;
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

    return (
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        className={`relative ${roundedClassName} border transition-colors duration-150 ease-out ${
          isFocused
            ? 'border-accent ring-2 ring-accent/20'
            : 'border-line-strong dark:border-line-strong hover:border-ink-soft/75 dark:hover:border-ink-soft'
        } ${disabled ? 'opacity-60 cursor-not-allowed' : ''} ${containerClassName}`}
      >
        {startIcon && (
          <div className="absolute start-3.5 top-1/2 -translate-y-1/2 text-[#79747E] dark:text-ink-soft pointer-events-none flex items-center justify-center">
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
                : 'left-1/2 -translate-x-1/2 top-1/2 -translate-y-1/2 text-xs sm:text-[13px] font-medium text-[#79747E] dark:text-ink-soft max-w-[calc(100%-28px)]'
              : isFloating
              ? `start-3 -top-2.5 translate-y-0 px-1.5 text-[11px] font-bold max-w-[calc(100%-24px)] rounded-sm ${labelBgClassName} ${
                  isFocused
                    ? 'text-accent-text dark:text-accent'
                    : 'text-ink-muted dark:text-ink-muted'
                }`
              : `${startIcon ? 'start-10' : 'start-3.5'} top-1/2 -translate-y-1/2 text-xs sm:text-[13px] font-medium text-[#79747E] dark:text-ink-soft ${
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
            isRtl
              ? endAdornment
                ? 'pl-11'
                : 'pl-3.5'
              : startIcon
              ? 'pl-10'
              : 'pl-3.5'
          } ${
            isRtl
              ? startIcon
                ? 'pr-10'
                : 'pr-3.5'
              : endAdornment
              ? 'pr-11'
              : 'pr-3.5'
          } py-3 min-h-[46px] text-xs sm:text-sm font-medium text-ink dark:text-ink placeholder:text-[#79747E]/75 dark:placeholder:text-ink-soft/75 focus:outline-none ${inputClassName}`}
        />

        {endAdornment && (
          <div className="absolute end-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
            {endAdornment}
          </div>
        )}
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
      ...rest
    },
    forwardedRef
  ) => {
    const { isRtl } = useI18n();
    const generatedId = useId();
    const textareaId = id || generatedId;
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

    return (
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        className={`relative ${roundedClassName} border transition-colors duration-150 ease-out ${
          isFocused
            ? 'border-accent ring-2 ring-accent/20'
            : 'border-line-strong dark:border-line-strong hover:border-ink-soft/75 dark:hover:border-ink-soft'
        } ${disabled ? 'opacity-60 cursor-not-allowed' : ''} ${containerClassName}`}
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
              : 'start-3.5 top-3.5 text-xs sm:text-[13px] font-medium text-[#79747E] dark:text-ink-soft max-w-[calc(100%-28px)]'
          }`}
        >
          {label}
        </label>

        <textarea
          {...rest}
          ref={localRef}
          id={textareaId}
          dir={dir}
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
          className={`w-full bg-transparent ${roundedClassName} px-3.5 pt-3.5 pb-3 text-xs sm:text-sm font-medium text-ink dark:text-ink placeholder:text-[#79747E]/75 dark:placeholder:text-ink-soft/75 focus:outline-none leading-relaxed ${textareaClassName}`}
        />

        {endAdornment && (
          <div className="absolute end-2.5 top-2.5 flex items-center gap-1">
            {endAdornment}
          </div>
        )}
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
      children,
      ...rest
    },
    forwardedRef
  ) => {
    const { isRtl } = useI18n();
    const generatedId = useId();
    const selectId = id || generatedId;
    const [isFocused, setIsFocused] = useState(false);

    return (
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        className={`relative ${roundedClassName} border transition-colors duration-150 ease-out ${
          isFocused
            ? 'border-accent ring-2 ring-accent/20'
            : 'border-line-strong dark:border-line-strong hover:border-ink-soft/75 dark:hover:border-ink-soft'
        } ${disabled ? 'opacity-60 cursor-not-allowed' : ''} ${containerClassName}`}
      >
        {startIcon && (
          <div className="absolute start-3.5 top-1/2 -translate-y-1/2 text-[#79747E] dark:text-ink-soft pointer-events-none flex items-center justify-center">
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
            isRtl ? 'pl-9' : startIcon ? 'pl-10' : 'pl-3.5'
          } ${
            isRtl ? (startIcon ? 'pr-10' : 'pr-3.5') : 'pr-9'
          } py-2.5 min-h-[46px] text-xs sm:text-sm font-semibold text-ink dark:text-ink focus:outline-none cursor-pointer disabled:cursor-not-allowed ${selectClassName}`}
        >
          {children}
        </select>

        <div className="absolute end-3 top-1/2 -translate-y-1/2 pointer-events-none text-ink-muted dark:text-ink-muted">
          <ChevronDown className="w-4 h-4" />
        </div>
      </div>
    );
  }
);

FloatingSelect.displayName = 'FloatingSelect';
