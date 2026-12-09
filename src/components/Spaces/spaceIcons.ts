import {
  Briefcase,
  GraduationCap,
  BookOpen,
  Code,
  Palette,
  Heart,
  Home,
  Sprout,
  Globe,
  Lightbulb,
  Wrench,
  Music,
  DollarSign,
  Dumbbell,
  Users,
  Compass,
  type LucideIcon,
} from 'lucide-react';
import { SpaceIconId } from '../../types';

export const DEFAULT_SPACE_COLOR = '#80D141';

export const SPACE_COLOR_SWATCHES: string[] = [
  '#80D141', // Lerni Green
  '#3B82F6', // Cobalt
  '#8B5CF6', // Violet
  '#F59E0B', // Amber
  '#EC4899', // Rose
  '#14B8A6', // Teal
  '#F97316', // Coral
  '#64748B', // Slate
];

export interface SpaceIconOption {
  id: SpaceIconId;
  icon: LucideIcon;
  ariaLabel: string;
}

export const SPACE_ICON_OPTIONS: SpaceIconOption[] = [
  { id: 'Briefcase', icon: Briefcase, ariaLabel: 'Briefcase' },
  { id: 'GraduationCap', icon: GraduationCap, ariaLabel: 'Graduation Cap' },
  { id: 'BookOpen', icon: BookOpen, ariaLabel: 'Book' },
  { id: 'Code', icon: Code, ariaLabel: 'Code' },
  { id: 'Palette', icon: Palette, ariaLabel: 'Palette' },
  { id: 'Lightbulb', icon: Lightbulb, ariaLabel: 'Lightbulb' },
  { id: 'Heart', icon: Heart, ariaLabel: 'Heart' },
  { id: 'Home', icon: Home, ariaLabel: 'Home' },
  { id: 'Sprout', icon: Sprout, ariaLabel: 'Sprout' },
  { id: 'Dumbbell', icon: Dumbbell, ariaLabel: 'Fitness' },
  { id: 'DollarSign', icon: DollarSign, ariaLabel: 'Finance' },
  { id: 'Users', icon: Users, ariaLabel: 'People' },
  { id: 'Globe', icon: Globe, ariaLabel: 'Globe' },
  { id: 'Wrench', icon: Wrench, ariaLabel: 'Tools' },
  { id: 'Music', icon: Music, ariaLabel: 'Music' },
  { id: 'Compass', icon: Compass, ariaLabel: 'Compass' },
];

const ICON_MAP: Record<SpaceIconId, LucideIcon> = SPACE_ICON_OPTIONS.reduce(
  (acc, opt) => {
    acc[opt.id] = opt.icon;
    return acc;
  },
  {} as Record<SpaceIconId, LucideIcon>
);

export function isValidSpaceIconId(value: unknown): value is SpaceIconId {
  return typeof value === 'string' && value in ICON_MAP;
}

export function getSpaceIconComponent(icon?: string): LucideIcon {
  if (icon && isValidSpaceIconId(icon)) {
    return ICON_MAP[icon];
  }
  return Compass;
}

export function getSpaceContrastColor(hex?: string): string {
  if (!hex || !/^#([0-9a-f]{6})$/i.test(hex)) return '#0F2600';
  const clean = hex.slice(1);
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return luminance > 0.4 ? '#0F2600' : '#FFFFFF';
}
