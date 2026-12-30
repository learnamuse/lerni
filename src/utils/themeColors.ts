// Theme Color Management for Lerni (Material Expressive)
// Default accent: #80D141 (Lerni Apple/Leaf Green)

export const DEFAULT_ACCENT_COLOR = '#80D141';

export interface AccentColorPreset {
  id: string;
  hex: string;
  labelKey: string;
  labelEn: string;
}

export const ACCENT_COLOR_PRESETS: AccentColorPreset[] = [
  { id: 'leaf', hex: '#80D141', labelKey: 'settings.accentLeaf', labelEn: 'Leaf Green' },
  { id: 'emerald', hex: '#10B981', labelKey: 'settings.accentEmerald', labelEn: 'Emerald Mint' },
  { id: 'teal', hex: '#14B8A6', labelKey: 'settings.accentTeal', labelEn: 'Calm Teal' },
  { id: 'ocean', hex: '#3B82F6', labelKey: 'settings.accentOcean', labelEn: 'Ocean Blue' },
  { id: 'indigo', hex: '#6366F1', labelKey: 'settings.accentIndigo', labelEn: 'Indigo Focus' },
  { id: 'violet', hex: '#8B5CF6', labelKey: 'settings.accentViolet', labelEn: 'Soft Violet' },
  { id: 'rose', hex: '#EC4899', labelKey: 'settings.accentRose', labelEn: 'Berry Rose' },
  { id: 'coral', hex: '#F97316', labelKey: 'settings.accentCoral', labelEn: 'Warm Coral' },
  { id: 'amber', hex: '#F59E0B', labelKey: 'settings.accentAmber', labelEn: 'Golden Amber' },
];

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

// Helper to convert hex to RGB
function hexToRgb(hex: string): { r: number; g: number; b: number } {
  let c = hex.replace('#', '');
  if (c.length === 3) {
    c = c.split('').map((char) => char + char).join('');
  }
  const num = parseInt(c, 16);
  if (isNaN(num)) return { r: 128, g: 209, b: 65 }; // fallback #80D141
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function getContrastRatio(hex1: string, hex2: string): number {
  const l1 = getRelativeLuminance(hex1);
  const l2 = getRelativeLuminance(hex2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function getBestOnColor(bgHex: string, darkInkHex: string): string {
  const whiteContrast = getContrastRatio(bgHex, '#FFFFFF');
  const darkContrast = getContrastRatio(bgHex, darkInkHex);
  return darkContrast >= whiteContrast ? darkInkHex : '#FFFFFF';
}

// Convert RGB to HSL
function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }
  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

// Convert HSL back to Hex string
function hslToHex(h: number, s: number, l: number): string {
  s /= 100;
  l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) =>
    l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const toHex = (x: number) => {
    const hex = Math.round(x * 255).toString(16);
    return hex.length === 1 ? '0' + hex : hex;
  };
  return `#${toHex(f(0))}${toHex(f(8))}${toHex(f(4))}`;
}

export function sanitizeHexColor(hex: unknown, fallback: string = DEFAULT_ACCENT_COLOR): string {
  if (typeof hex !== 'string') return fallback;
  const trimmed = hex.trim();
  if (/^#([0-9a-fA-F]{3})$/.test(trimmed)) {
    const expanded = trimmed
      .slice(1)
      .split('')
      .map((c) => c + c)
      .join('');
    return `#${expanded.toUpperCase()}`;
  }
  if (/^#([0-9a-fA-F]{6})$/.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  return fallback;
}

export function getAccentContrastText(hex: unknown): string {
  const safeHex = sanitizeHexColor(hex, DEFAULT_ACCENT_COLOR);
  if (safeHex === '#80D141') return '#0F2600';
  const { r, g, b } = hexToRgb(safeHex);
  const { h, s } = rgbToHsl(r, g, b);
  const darkInk = hslToHex(h, clamp(s, 30, 90), 8);
  return getBestOnColor(safeHex, darkInk);
}

export function getDerivedThemeTokens(baseHex: string, isDark: boolean = false) {
  const safeHex = sanitizeHexColor(baseHex, DEFAULT_ACCENT_COLOR);
  const { r, g, b } = hexToRgb(safeHex);
  const { h, s, l } = rgbToHsl(r, g, b);

  // Preserve exact pixel-identical palette for the default Leaf Green accent
  if (safeHex === DEFAULT_ACCENT_COLOR) {
    if (!isDark) {
      return {
        primary: '#80D141',
        onPrimary: '#0F2600',
        primaryHover: '#72BF36',
        primaryEdge: '#6EBD32',
        primaryDeep: '#469B14',
        accentText: '#3B7E10',
        accentTextStrong: '#1C3700',
        accentBright: '#80D141',
        accentSoftBright: '#9DD97A',
        primaryContainer: '#E8F8D8',
        primaryContainerHover: '#DDF4CD',
        primaryContainerDone: '#CCEBB6',
        onPrimaryContainer: '#1C3700',
        primaryContainerDoneFg: '#14300B',
        accentCardDone: '#E1F6D0',
        accentBorderSoft: '#72C833',
        accentInkBadge: '#276007',
        canvas: '#F4F7F1',
        canvasSoft: '#F7FAF4',
        surface: '#F8FAF5',
        surfaceSunk: '#F3F8EF',
        surfaceMuted: '#EDF6E8',
        surfaceHover: '#E2F2D9',
        line: '#DCEAD4',
        lineStrong: '#C8DEC2',
        ink: '#151E14',
        inkMuted: '#485B44',
        inkSoft: '#5A7055',
        primaryBorder: '#B9E29A',
        primaryBadge: '#E8F8D8',
        glow: 'rgba(128, 209, 65, 0.25)',
        rgb: '128, 209, 65',
      };
    }

    return {
      primary: '#80D141',
      onPrimary: '#0F2600',
      primaryHover: '#72BF36',
      primaryEdge: '#6EBD32',
      primaryDeep: '#469B14',
      accentText: '#80D141',
      accentTextStrong: '#80D141',
      accentBright: '#80D141',
      accentSoftBright: '#9DD97A',
      primaryContainer: '#1E3800',
      primaryContainerHover: '#283A23',
      primaryContainerDone: '#254A20',
      onPrimaryContainer: '#80D141',
      primaryContainerDoneFg: '#CFF3B8',
      accentCardDone: '#1B3618',
      accentBorderSoft: '#529E25',
      accentInkBadge: '#9EC992',
      canvas: '#121B11',
      canvasSoft: '#141C13',
      surface: '#182316',
      surfaceSunk: '#1C281A',
      surfaceMuted: '#202E1E',
      surfaceHover: '#22301F',
      line: '#263722',
      lineStrong: '#2A3E26',
      ink: '#E8F2E4',
      inkMuted: '#9EB598',
      inkSoft: '#8EA887',
      primaryBorder: '#3B5E26',
      primaryBadge: '#20381B',
      glow: 'rgba(128, 209, 65, 0.35)',
      rgb: '128, 209, 65',
    };
  }

  const darkInk = hslToHex(h, clamp(s, 0, 90), 8);
  const satScale = s < 8 ? 0 : Math.min(1, s / 70);

  if (!isDark) {
    const accentL = l > 78 ? 72 : l;
    const primary = accentL !== l ? hslToHex(h, s, accentL) : safeHex;
    const pRgb = hexToRgb(primary);
    const onPrimary = getBestOnColor(primary, darkInk);
    const primaryHover = hslToHex(h, clamp(s + 4, 0, 100), clamp(accentL - 7, 20, 72));
    const primaryEdge = hslToHex(h, clamp(s + 4, 0, 100), clamp(accentL - 9, 18, 70));
    const primaryDeep = hslToHex(h, clamp(s + 8, 0, 100), clamp(accentL - 18, 16, 60));
    const accentText = hslToHex(h, Math.round(clamp(s, 35, 95) * satScale), clamp(accentL - 22, 22, 34));
    const accentTextStrong = hslToHex(h, Math.round(clamp(s, 35, 95) * satScale), 16);
    const accentSoftBright = hslToHex(h, Math.round(clamp(s, 35, 90) * satScale), 68);
    const primaryContainer = hslToHex(h, Math.round(clamp(s, 35, 85) * satScale), 93);
    const primaryContainerHover = hslToHex(h, Math.round(clamp(s, 35, 85) * satScale), 88);
    const primaryContainerDone = hslToHex(h, Math.round(clamp(s, 30, 75) * satScale), 82);
    const onPrimaryContainer = hslToHex(h, Math.round(clamp(s, 35, 95) * satScale), 16);
    const primaryContainerDoneFg = hslToHex(h, Math.round(clamp(s, 35, 95) * satScale), 14);
    const primaryBorder = hslToHex(h, Math.round(clamp(s, 28, 75) * satScale), 78);

    const accentCardDone = hslToHex(h, Math.round(58 * satScale), 89);
    const accentBorderSoft = hslToHex(h, Math.round(clamp(s, 40, 82) * satScale), 49);
    const accentInkBadge = hslToHex(h, Math.round(clamp(s, 45, 85) * satScale), 22);

    const canvas = hslToHex(h, Math.round(24 * satScale), 96);
    const canvasSoft = hslToHex(h, Math.round(28 * satScale), 97);
    const surface = hslToHex(h, Math.round(26 * satScale), 97);
    const surfaceSunk = hslToHex(h, Math.round(30 * satScale), 95);
    const surfaceMuted = hslToHex(h, Math.round(34 * satScale), 94);
    const surfaceHover = hslToHex(h, Math.round(38 * satScale), 90);
    const line = hslToHex(h, Math.round(28 * satScale), 87);
    const lineStrong = hslToHex(h, Math.round(24 * satScale), 82);
    const ink = hslToHex(h, Math.round(18 * satScale), 10);
    const inkMuted = hslToHex(h, Math.round(14 * satScale), 31);
    const inkSoft = hslToHex(h, Math.round(14 * satScale), 39);

    return {
      primary,
      onPrimary,
      primaryHover,
      primaryEdge,
      primaryDeep,
      accentText,
      accentTextStrong,
      accentBright: primary,
      accentSoftBright,
      primaryContainer,
      primaryContainerHover,
      primaryContainerDone,
      onPrimaryContainer,
      primaryContainerDoneFg,
      accentCardDone,
      accentBorderSoft,
      accentInkBadge,
      canvas,
      canvasSoft,
      surface,
      surfaceSunk,
      surfaceMuted,
      surfaceHover,
      line,
      lineStrong,
      ink,
      inkMuted,
      inkSoft,
      primaryBorder,
      primaryBadge: primaryContainer,
      glow: `rgba(${pRgb.r}, ${pRgb.g}, ${pRgb.b}, 0.25)`,
      rgb: `${pRgb.r}, ${pRgb.g}, ${pRgb.b}`,
    };
  } else {
    const darkL = l < 54 ? clamp(l + 10, 56, 72) : clamp(l, 54, 76);
    const darkS = s < 8 ? s : clamp(s, 35, 96);
    const primary = hslToHex(h, darkS, darkL);
    const pRgb = hexToRgb(primary);
    const onPrimary = getBestOnColor(primary, darkInk);
    const primaryHover = hslToHex(h, darkS, clamp(darkL - 7, 36, 70));
    const primaryEdge = hslToHex(h, darkS, clamp(darkL - 9, 32, 68));
    const primaryDeep = hslToHex(h, clamp(darkS + 4, 0, 100), clamp(darkL - 18, 24, 58));
    const accentText = hslToHex(h, Math.round(clamp(darkS, 45, 95) * satScale), clamp(darkL + 6, 64, 80));
    const accentSoftBright = hslToHex(h, Math.round(clamp(darkS, 40, 90) * satScale), clamp(darkL + 10, 70, 84));
    const primaryContainer = hslToHex(h, Math.round(clamp(s, 28, 72) * satScale), 16);
    const primaryContainerHover = hslToHex(h, Math.round(clamp(s, 28, 72) * satScale), 21);
    const primaryContainerDone = hslToHex(h, Math.round(clamp(s, 26, 65) * satScale), 21);
    const primaryContainerDoneFg = hslToHex(h, Math.round(clamp(darkS, 40, 90) * satScale), 82);
    const primaryBorder = hslToHex(h, Math.round(clamp(s, 28, 70) * satScale), 32);

    const accentCardDone = hslToHex(h, Math.round(38 * satScale), 15);
    const accentBorderSoft = hslToHex(h, Math.round(clamp(darkS, 38, 75) * satScale), 38);
    const accentInkBadge = hslToHex(h, Math.round(36 * satScale), 72);

    const canvas = hslToHex(h, Math.round(21 * satScale), 8);
    const canvasSoft = hslToHex(h, Math.round(19 * satScale), 9);
    const surface = hslToHex(h, Math.round(22 * satScale), 11);
    const surfaceSunk = hslToHex(h, Math.round(21 * satScale), 13);
    const surfaceMuted = hslToHex(h, Math.round(21 * satScale), 15);
    const surfaceHover = hslToHex(h, Math.round(22 * satScale), 17);
    const line = hslToHex(h, Math.round(22 * satScale), 18);
    const lineStrong = hslToHex(h, Math.round(22 * satScale), 22);
    const ink = hslToHex(h, Math.round(28 * satScale), 92);
    const inkMuted = hslToHex(h, Math.round(16 * satScale), 66);
    const inkSoft = hslToHex(h, Math.round(15 * satScale), 59);

    return {
      primary,
      onPrimary,
      primaryHover,
      primaryEdge,
      primaryDeep,
      accentText,
      accentTextStrong: accentText,
      accentBright: primary,
      accentSoftBright,
      primaryContainer,
      primaryContainerHover,
      primaryContainerDone,
      onPrimaryContainer: accentText,
      primaryContainerDoneFg,
      accentCardDone,
      accentBorderSoft,
      accentInkBadge,
      canvas,
      canvasSoft,
      surface,
      surfaceSunk,
      surfaceMuted,
      surfaceHover,
      line,
      lineStrong,
      ink,
      inkMuted,
      inkSoft,
      primaryBorder,
      primaryBadge: primaryContainer,
      glow: `rgba(${pRgb.r}, ${pRgb.g}, ${pRgb.b}, 0.35)`,
      rgb: `${pRgb.r}, ${pRgb.g}, ${pRgb.b}`,
    };
  }
}

export function applyThemeToDocument(hex: string, isDark: boolean = false) {
  const tokens = getDerivedThemeTokens(hex, isDark);
  const root = document.documentElement;

  // Dynamic app accent variables (consumed by Tailwind @theme tokens & SVG/inline styles)
  root.style.setProperty('--app-accent', tokens.primary);
  root.style.setProperty('--app-accent-hover', tokens.primaryHover);
  root.style.setProperty('--app-accent-edge', tokens.primaryEdge);
  root.style.setProperty('--app-accent-deep', tokens.primaryDeep);
  root.style.setProperty('--app-accent-fg', tokens.onPrimary);
  root.style.setProperty('--app-accent-text', tokens.accentText);
  root.style.setProperty('--app-accent-text-strong', tokens.accentTextStrong);
  root.style.setProperty('--app-accent-bright', tokens.accentBright);
  root.style.setProperty('--app-accent-soft-bright', tokens.accentSoftBright);
  root.style.setProperty('--app-accent-tint', tokens.primaryContainer);
  root.style.setProperty('--app-accent-tint-hover', tokens.primaryContainerHover);
  root.style.setProperty('--app-accent-tint-done', tokens.primaryContainerDone);
  root.style.setProperty('--app-accent-tint-fg', tokens.onPrimaryContainer);
  root.style.setProperty('--app-accent-tint-done-fg', tokens.primaryContainerDoneFg);
  root.style.setProperty('--app-accent-card-done', tokens.accentCardDone);
  root.style.setProperty('--app-accent-border-soft', tokens.accentBorderSoft);
  root.style.setProperty('--app-accent-ink-badge', tokens.accentInkBadge);

  // Adaptive background, surface, border & ink tokens
  root.style.setProperty('--app-canvas', tokens.canvas);
  root.style.setProperty('--app-canvas-soft', tokens.canvasSoft);
  root.style.setProperty('--app-surface', tokens.surface);
  root.style.setProperty('--app-surface-sunk', tokens.surfaceSunk);
  root.style.setProperty('--app-surface-muted', tokens.surfaceMuted);
  root.style.setProperty('--app-surface-hover', tokens.surfaceHover);
  root.style.setProperty('--app-line', tokens.line);
  root.style.setProperty('--app-line-strong', tokens.lineStrong);
  root.style.setProperty('--app-ink', tokens.ink);
  root.style.setProperty('--app-ink-muted', tokens.inkMuted);
  root.style.setProperty('--app-ink-soft', tokens.inkSoft);

  // Legacy primary variables
  root.style.setProperty('--color-primary', tokens.primary);
  root.style.setProperty('--color-on-primary', tokens.onPrimary);
  root.style.setProperty('--color-primary-hover', tokens.primaryHover);
  root.style.setProperty('--color-primary-container', tokens.primaryContainer);
  root.style.setProperty('--color-on-primary-container', tokens.onPrimaryContainer);
  root.style.setProperty('--color-primary-border', tokens.primaryBorder);
  root.style.setProperty('--color-primary-badge', tokens.primaryBadge);
  root.style.setProperty('--color-primary-rgb', tokens.rgb);
  root.style.setProperty('--color-primary-glow', tokens.glow);

  // Match browser/system UI scheme (scrollbars, form controls, system nav handle contrast)
  root.style.colorScheme = isDark ? 'dark' : 'light';

  // Keep a single unconditional theme-color meta tag so in-app theme/accent overrides OS prefers-color-scheme
  const navSurfaceColor = isDark ? tokens.surface : tokens.surfaceMuted;
  const metaThemes = Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'));
  if (metaThemes.length === 0) {
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.content = navSurfaceColor;
    document.head.appendChild(meta);
  } else {
    const [primaryMeta, ...extraMetas] = metaThemes;
    primaryMeta.removeAttribute('media');
    primaryMeta.setAttribute('content', navSurfaceColor);
    extraMetas.forEach((meta) => meta.remove());
  }
}
