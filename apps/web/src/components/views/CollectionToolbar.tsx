import * as Popover from '@radix-ui/react-popover';
import {
  Columns3,
  LayoutGrid,
  Plus,
  Search,
  Settings2,
  Table2,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { ObjectIcon } from '@/lib/icons';
import { cn } from '@/lib/cn';
import { useI18n } from '@/lib/i18n';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import type { ObjectTypeSchema } from '@cortix/core';
import type { CollectionView, ViewLayout } from '@cortix/core';
import { FilterBuilder } from './FilterBuilder';
import { SortBuilder } from './SortBuilder';

interface CollectionToolbarProps {
  schema: ObjectTypeSchema;
  views: CollectionView[];
  activeView: CollectionView;
  search: string;
  objectCount: number;
  durationMs: number;
  onSelectView: (viewId: string) => void;
  onCreateView: (name: string, layout: ViewLayout) => Promise<void>;
  onUpdateView: (nextView: CollectionView) => Promise<void>;
  onDeleteView: (viewId: string) => Promise<void>;
  onSearchChange: (val: string) => void;
  onCreateObject: () => Promise<void>;
}

export function CollectionToolbar({
  schema,
  views,
  activeView,
  search,
  objectCount,
  durationMs,
  onSelectView,
  onCreateView,
  onUpdateView,
  onDeleteView,
  onSearchChange,
  onCreateObject,
}: CollectionToolbarProps) {
  const openSchemaModal = useWorkspaceStore((s) => s.openSchemaModal);
  const showQueryStats = useSettingsStore((s) => s.showQueryStats);
  const { t } = useI18n();

  const [newViewOpen, setNewViewOpen] = useState(false);
  const [newViewName, setNewViewName] = useState('');
  const [newViewLayout, setNewViewLayout] = useState<ViewLayout>('table');

  const columnVisibilityMap = new Map(
    (activeView.columnState ?? []).map((c) => [c.propertyId, c.visible]),
  );

  const toggleColumnVisibility = (propertyId: string) => {
    const existing = activeView.columnState ?? [];
    const currentVisible = columnVisibilityMap.get(propertyId) ?? true;
    const found = existing.some((c) => c.propertyId === propertyId);
    const nextState = found
      ? existing.map((c) =>
          c.propertyId === propertyId ? { ...c, visible: !currentVisible } : c,
        )
      : [
          ...existing,
          { propertyId, visible: !currentVisible, width: 170 },
        ];
    void onUpdateView({ ...activeView, columnState: nextState });
  };

  return (
    <header className="shrink-0 border-b border-[#E7E5E0] bg-white px-4 pt-5 pb-3 md:px-6">
      {/* Type Title Row */}
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E7E5E0]"
            style={{ backgroundColor: `${schema.color}14` }}
          >
            <ObjectIcon icon={schema.icon} color={schema.color} size={21} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight text-[#1C1B18]">
                {schema.pluralName}
              </h1>
              <span className="rounded-full bg-[#F2EFE9] px-2 py-0.5 text-xs font-medium tabular-nums text-[#6E6A61]">
                {objectCount}
              </span>
              {showQueryStats && (
                <span className="text-[11px] tabular-nums text-[#9E998E]">
                  {durationMs.toFixed(1)} ms
                </span>
              )}
            </div>
            {schema.description && (
              <p className="text-xs text-[#6E6A61]">{schema.description}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => openSchemaModal(schema.id)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E5E0] bg-white px-3 py-1.5 text-xs font-medium text-[#4A4740] transition hover:bg-[#F9F8F6] hover:text-[#1C1B18]"
          >
            <Settings2 size={14} />
            <span>{t('toolbar.schema')}</span>
          </button>

          <button
            type="button"
            onClick={() => void onCreateObject()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C1B18] px-3.5 py-1.5 text-xs font-medium text-white shadow-xs transition hover:bg-[#33312C]"
          >
            <Plus size={14} />
            <span>{t('toolbar.newObject', { name: schema.name })}</span>
          </button>
        </div>
      </div>

      {/* View Tabs & Filter/Sort Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* View Tabs */}
        <div className="flex flex-wrap items-center gap-1">
          {views.map((view) => {
            const isActive = view.id === activeView.id;
            return (
              <div
                key={view.id}
                className={cn(
                  'group inline-flex items-center rounded-lg text-xs font-medium transition',
                  isActive
                    ? 'bg-[#F2EFE9] text-[#1C1B18]'
                    : 'text-[#6E6A61] hover:bg-[#FAF9F7] hover:text-[#1C1B18]',
                )}
              >
                <button
                  type="button"
                  onClick={() => onSelectView(view.id)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5"
                >
                  {view.layout === 'table' ? (
                    <Table2 size={13} />
                  ) : (
                    <LayoutGrid size={13} />
                  )}
                  <span>{view.name}</span>
                </button>
                {views.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void onDeleteView(view.id);
                    }}
                    className="hidden pr-1.5 text-[#8C877C] hover:text-red-600 max-md:inline-flex md:group-hover:inline-flex"
                    title={t('toolbar.deleteViewTitle', { name: view.name })}
                  >
                    <Trash2 size={11} />
                  </button>
                )}
              </div>
            );
          })}

          <Popover.Root open={newViewOpen} onOpenChange={setNewViewOpen}>
            <Popover.Trigger asChild>
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-[#6E6A61] hover:bg-[#FAF9F7] hover:text-[#1C1B18]"
                title={t('toolbar.addViewTitle')}
              >
                <Plus size={13} />
                <span>{t('toolbar.viewLabel')}</span>
              </button>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                align="start"
                sideOffset={6}
                className="z-50 w-64 max-w-[calc(100vw-1rem)] rounded-xl border border-[#E7E5E0] bg-white p-3 shadow-xl"
              >
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newViewName.trim()) return;
                    await onCreateView(newViewName.trim(), newViewLayout);
                    setNewViewName('');
                    setNewViewOpen(false);
                  }}
                  className="space-y-2.5"
                >
                  <div className="text-xs font-semibold text-[#1C1B18]">
                    {t('toolbar.createViewTitle')}
                  </div>
                  <input
                    type="text"
                    autoFocus
                    value={newViewName}
                    onChange={(e) => setNewViewName(e.target.value)}
                    placeholder={t('toolbar.viewNamePlaceholder')}
                    className="w-full rounded-lg border border-[#E7E5E0] px-2.5 py-1.5 text-xs focus:border-[#1C1B18] focus:outline-none"
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setNewViewLayout('table')}
                      className={cn(
                        'flex items-center justify-center gap-1.5 rounded-lg border py-1.5 text-xs font-medium',
                        newViewLayout === 'table'
                          ? 'border-[#1C1B18] bg-[#F9F8F6] text-[#1C1B18]'
                          : 'border-[#E7E5E0] text-[#6E6A61]',
                      )}
                    >
                      <Table2 size={13} />
                      {t('toolbar.table')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setNewViewLayout('gallery')}
                      className={cn(
                        'flex items-center justify-center gap-1.5 rounded-lg border py-1.5 text-xs font-medium',
                        newViewLayout === 'gallery'
                          ? 'border-[#1C1B18] bg-[#F9F8F6] text-[#1C1B18]'
                          : 'border-[#E7E5E0] text-[#6E6A61]',
                      )}
                    >
                      <LayoutGrid size={13} />
                      {t('toolbar.gallery')}
                    </button>
                  </div>
                  <button
                    type="submit"
                    className="w-full rounded-lg bg-[#1C1B18] py-1.5 text-xs font-medium text-white hover:bg-[#33312C]"
                  >
                    {t('toolbar.createViewBtn')}
                  </button>
                </form>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        </div>

        {/* Query & Layout Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex rounded-lg border border-[#E7E5E0] bg-[#FAF9F7] p-0.5"
            role="group"
            aria-label={t('toolbar.layoutSwitcherAria')}
          >
            <button
              type="button"
              onClick={() => void onUpdateView({ ...activeView, layout: 'table' })}
              className={cn(
                'inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition',
                activeView.layout === 'table'
                  ? 'bg-white text-[#1C1B18] shadow-2xs'
                  : 'text-[#6E6A61] hover:text-[#1C1B18]',
              )}
              title={t('toolbar.tableTooltip')}
            >
              <Table2 size={12} />
              <span>{t('toolbar.table')}</span>
            </button>
            <button
              type="button"
              onClick={() => void onUpdateView({ ...activeView, layout: 'gallery' })}
              className={cn(
                'inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition',
                activeView.layout === 'gallery'
                  ? 'bg-white text-[#1C1B18] shadow-2xs'
                  : 'text-[#6E6A61] hover:text-[#1C1B18]',
              )}
              title={t('toolbar.galleryTooltip')}
            >
              <LayoutGrid size={12} />
              <span>{t('toolbar.gallery')}</span>
            </button>
          </div>

          <div className="relative">
            <Search
              size={13}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#8C877C]"
            />
            <input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t('toolbar.searchPlaceholder', {
                name: schema.pluralName.toLowerCase(),
              })}
              className="h-7 w-44 max-md:w-40 rounded-lg border border-[#E7E5E0] bg-[#FAF9F7] pr-2.5 pl-7 text-xs text-[#1C1B18] focus:border-[#1C1B18] focus:bg-white focus:outline-none"
            />
          </div>

          <FilterBuilder
            schema={schema}
            filters={activeView.filters}
            conjunction={activeView.filterConjunction}
            onChange={(filters, filterConjunction) =>
              void onUpdateView({ ...activeView, filters, filterConjunction })
            }
          />

          <SortBuilder
            schema={schema}
            sorts={activeView.sorts}
            onChange={(sorts) => void onUpdateView({ ...activeView, sorts })}
          />

          {activeView.layout === 'table' && schema.properties.length > 0 && (
            <Popover.Root>
              <Popover.Trigger asChild>
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E5E0] bg-white px-2.5 py-1 text-xs font-medium text-[#4A4740] transition hover:bg-[#F9F8F6]"
                >
                  <Columns3 size={13} />
                  <span>{t('toolbar.columns')}</span>
                </button>
              </Popover.Trigger>
              <Popover.Portal>
                <Popover.Content
                  align="end"
                  sideOffset={6}
                  className="z-50 w-56 max-w-[calc(100vw-1rem)] rounded-xl border border-[#E7E5E0] bg-white p-2.5 shadow-xl"
                >
                  <div className="mb-1.5 px-1 text-[11px] font-semibold text-[#6E6A61] uppercase">
                    {t('toolbar.visibleColumns')}
                  </div>
                  <div className="max-h-60 space-y-1 overflow-y-auto">
                    {schema.properties.map((prop) => {
                      const visible = columnVisibilityMap.get(prop.id) ?? true;
                      return (
                        <label
                          key={prop.id}
                          className="flex cursor-pointer items-center justify-between rounded-md px-2 py-1 text-xs hover:bg-[#F9F8F6]"
                        >
                          <span className="truncate text-[#1C1B18]">{prop.name}</span>
                          <input
                            type="checkbox"
                            checked={visible}
                            onChange={() => toggleColumnVisibility(prop.id)}
                            className="rounded border-[#D5D1C8]"
                          />
                        </label>
                      );
                    })}
                  </div>
                </Popover.Content>
              </Popover.Portal>
            </Popover.Root>
          )}
        </div>
      </div>
    </header>
  );
}
