import React, { useState, useMemo } from 'react';
import { Layers, Check, Search, X } from 'lucide-react';
import { SpaceItem } from '../../types';
import { soundEngine } from '../../utils/audioSynth';
import { useI18n } from '../../utils/i18n';
import {
  getSpaceIconComponent,
  getSpaceContrastColor,
  DEFAULT_SPACE_COLOR,
} from '../Spaces/spaceIcons';

interface SpaceItemPickerProps {
  spaceItems: SpaceItem[];
  selectedItemId?: string;
  onChange: (itemId: string | undefined) => void;
}

export const SpaceItemPicker: React.FC<SpaceItemPickerProps> = ({
  spaceItems,
  selectedItemId,
  onChange,
}) => {
  const { t } = useI18n();
  const [searchQuery, setSearchQuery] = useState('');

  const selectedSpace = useMemo(
    () => spaceItems.find((item) => item.id === selectedItemId) || null,
    [spaceItems, selectedItemId]
  );

  const showSearch = spaceItems.length > 6;

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return spaceItems;
    return spaceItems.filter((item) => item.title.toLowerCase().includes(q));
  }, [spaceItems, searchQuery]);

  return (
    <div className="space-y-2.5">
      {/* Section Header */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <label className="text-xs font-bold text-ink dark:text-ink flex items-center gap-1.5">
          <Layers className="w-3.5 h-3.5 text-accent-text dark:text-accent" />
          <span>{t('journal.linkedItemOptional', 'Link to Space (Optional)')}</span>
        </label>

        {selectedSpace && (
          <button
            type="button"
            onClick={() => {
              soundEngine.playPop();
              onChange(undefined);
            }}
            className="min-h-[28px] px-2 py-1 rounded-lg text-[11px] font-bold text-ink-muted dark:text-ink-muted hover:text-[#B3261E] dark:hover:text-[#F2B8B5] hover:bg-surface-muted dark:hover:bg-surface-muted inline-flex items-center gap-1 transition-colors duration-150 ease-out cursor-pointer"
          >
            <X className="w-3 h-3" />
            <span>{t('journal.clear', 'Clear')}</span>
          </button>
        )}
      </div>

      {spaceItems.length === 0 ? (
        <div className="flex items-center gap-3 px-3.5 py-3 rounded-2xl bg-surface-muted/70 dark:bg-surface-sunk border border-dashed border-line dark:border-line">
          <div className="w-8 h-8 rounded-xl bg-white dark:bg-surface-hover border border-line dark:border-line-strong text-accent-text dark:text-accent flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4" />
          </div>
          <p className="text-xs text-ink-muted dark:text-ink-muted leading-relaxed">
            {t(
              'journal.noSpaceItemsHint',
              'Create spaces in the Spaces view to link entries here.'
            )}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {showSearch && (
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-[#79747E] dark:text-ink-soft absolute start-3 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('spaces.searchPlaceholder', 'Search spaces...')}
                className="w-full ps-8 pe-8 py-2 rounded-xl bg-surface-muted dark:bg-surface-sunk border border-line dark:border-line text-xs text-ink dark:text-ink placeholder:text-[#79747E] dark:placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-accent"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={t('journal.clear', 'Clear')}
                  className="absolute end-2 p-1 rounded-lg text-ink-muted dark:text-ink-muted hover:text-ink dark:hover:text-ink transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {filteredItems.length === 0 ? (
            <p className="text-xs text-ink-muted dark:text-ink-muted text-center py-4 px-3 rounded-2xl bg-surface-muted/60 dark:bg-surface-sunk border border-line dark:border-line">
              {t('spaces.noSearchResults', 'No matching spaces found')}
            </p>
          ) : (
            <div
              className={`grid grid-cols-1 sm:grid-cols-2 gap-2 ${
                showSearch ? 'max-h-[240px] overflow-y-auto p-0.5 -m-0.5' : ''
              }`}
            >
              {filteredItems.map((item) => {
                const isSelected = selectedItemId === item.id;
                const ItemIcon = getSpaceIconComponent(item.icon);
                const itemColor = item.color || DEFAULT_SPACE_COLOR;
                const iconColor = getSpaceContrastColor(itemColor);

                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => {
                      soundEngine.playPop();
                      onChange(isSelected ? undefined : item.id);
                    }}
                    title={item.title}
                    className={`min-h-[48px] px-3 py-2 rounded-2xl border text-start flex items-center gap-2.5 transition-colors duration-150 ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      isSelected
                        ? 'bg-accent-tint/90 dark:bg-accent-tint/80 border-accent ring-1 ring-accent shadow-2xs'
                        : 'bg-white dark:bg-surface-muted border-line dark:border-line hover:bg-surface-muted/80 dark:hover:bg-line'
                    }`}
                  >
                    <div
                      className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 shadow-2xs"
                      style={{ backgroundColor: itemColor, color: iconColor }}
                      aria-hidden="true"
                    >
                      <ItemIcon className="w-4 h-4" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-ink dark:text-ink truncate leading-snug">
                        {item.title}
                      </div>
                    </div>

                    {isSelected && (
                      <div
                        className="w-5 h-5 rounded-full bg-accent text-accent-fg flex items-center justify-center shrink-0"
                        aria-hidden="true"
                      >
                        <Check className="w-3 h-3 stroke-[3]" />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
