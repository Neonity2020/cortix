import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnSizingState,
} from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ArrowDown,
  ArrowUp,
  EyeOff,
  Maximize2,
  Pencil,
  Plus,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PropertyRenderer } from '@/components/properties/registry';
import {
  PROPERTY_TYPE_META,
  PropertyConfigPopover,
} from '@/components/schema/PropertyConfigPopover';
import { ObjectIcon } from '@/lib/icons';
import { cn } from '@/lib/cn';
import { useI18n } from '@/lib/i18n';
import { debounce } from '@cortix/core';
import { useSchemaStore } from '@/stores/useSchemaStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import type {
  ObjectTypeSchema,
  PropertyId,
  PropertySchema,
  PropertyValue,
  SpaceObject,
} from '@cortix/core';
import type { CollectionView, ColumnStateItem } from '@cortix/core';

interface ObjectTableViewProps {
  schema: ObjectTypeSchema;
  view: CollectionView;
  objects: SpaceObject[];
  onUpdateTitle: (objectId: string, title: string) => Promise<void>;
  onUpdateProperty: (
    objectId: string,
    propertyId: PropertyId,
    value: PropertyValue,
  ) => Promise<void>;
  onCreateObject: () => Promise<void>;
  onUpdateView: (nextView: CollectionView) => Promise<void>;
}

function TitleCellEditor({
  obj,
  schemaColor,
  onSaveTitle,
  onOpen,
}: {
  obj: SpaceObject;
  schemaColor: string;
  onSaveTitle: (title: string) => Promise<void>;
  onOpen: () => void;
}) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(obj.title);
  const committedRef = useRef(false);

  useEffect(() => {
    if (!editing) setDraft(obj.title);
  }, [obj.title, editing]);

  const commit = () => {
    if (committedRef.current) return;
    committedRef.current = true;
    setEditing(false);
    const trimmed = draft.trim() || 'Untitled';
    if (trimmed !== obj.title) {
      void onSaveTitle(trimmed);
    }
  };

  return (
    <div className="group/title flex h-full w-full items-center justify-between gap-1.5 px-2">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <ObjectIcon icon={obj.icon} color={schemaColor} size={15} />
        {editing ? (
          <input
            type="text"
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commit();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                committedRef.current = true;
                setDraft(obj.title);
                setEditing(false);
              }
            }}
            className="w-full rounded bg-white px-1.5 py-0.5 text-[13px] font-medium text-[#1C1B18] ring-1 ring-[#1C1B18] focus:outline-none dark:bg-[#1C1B18] dark:text-[#F2F0EB] dark:ring-[#F2F0EB]"
          />
        ) : (
          <button
            type="button"
            onClick={() => {
              committedRef.current = false;
              setDraft(obj.title);
              setEditing(true);
            }}
            className="min-w-0 flex-1 truncate text-left text-[13px] font-medium text-[#1C1B18] hover:underline dark:text-[#F2F0EB]"
            title={obj.title || t('common.untitled')}
          >
            {obj.title || <span className="text-[#A8A296] dark:text-[#6B675E]">{t('common.untitled')}</span>}
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onOpen();
        }}
        className="hidden shrink-0 items-center gap-1 rounded border border-[#E7E5E0] bg-white px-1.5 py-0.5 text-[11px] font-medium text-[#4A4740] shadow-2xs transition hover:border-[#C9C3B8] hover:text-[#1C1B18] max-md:inline-flex md:group-hover/title:inline-flex dark:border-[#312F2A] dark:bg-[#23221E] dark:text-[#C5C0B6] dark:hover:border-[#4D4A42] dark:hover:text-[#F2F0EB]"
        title={t('table.openObjectDetails')}
      >
        <Maximize2 size={10} />
        <span>{t('common.open')}</span>
      </button>
    </div>
  );
}

export function ObjectTableView({
  schema,
  view,
  objects,
  onUpdateTitle,
  onUpdateProperty,
  onCreateObject,
  onUpdateView,
}: ObjectTableViewProps) {
  const addProperty = useSchemaStore((s) => s.addProperty);
  const updateProperty = useSchemaStore((s) => s.updateProperty);
  const deleteProperty = useSchemaStore((s) => s.deleteProperty);
  const openPeek = useWorkspaceStore((s) => s.openPeek);
  const bumpDataVersion = useWorkspaceStore((s) => s.bumpDataVersion);
  const { t } = useI18n();

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [dragColId, setDragColId] = useState<string | null>(null);
  const [dragOverColId, setDragOverColId] = useState<string | null>(null);

  // Build ordered visible property list from view.columnState + schema.properties
  const { orderedProps, initialSizing } = useMemo(() => {
    const stateMap = new Map<string, ColumnStateItem>();
    for (const item of view.columnState ?? []) {
      stateMap.set(item.propertyId, item);
    }

    const propMap = new Map(schema.properties.map((p) => [p.id, p]));
    const ordered: PropertySchema[] = [];
    const seen = new Set<string>();

    for (const item of view.columnState ?? []) {
      const p = propMap.get(item.propertyId);
      if (p) {
        seen.add(p.id);
        if (item.visible !== false) ordered.push(p);
      }
    }

    for (const p of schema.properties) {
      if (!seen.has(p.id)) {
        ordered.push(p);
      }
    }

    const sizing: ColumnSizingState = {
      title: stateMap.get('title')?.width ?? 270,
    };
    for (const p of ordered) {
      sizing[p.id] = stateMap.get(p.id)?.width ?? (p.type === 'checkbox' ? 100 : 175);
    }

    return { orderedProps: ordered, initialSizing: sizing };
  }, [schema.properties, view.columnState]);

  const [columnSizing, setColumnSizing] = useState<ColumnSizingState>(initialSizing);

  useEffect(() => {
    setColumnSizing((prev) => {
      const prevKeys = Object.keys(prev);
      const nextKeys = Object.keys(initialSizing);
      if (
        prevKeys.length === nextKeys.length &&
        nextKeys.every((k) => prev[k] === initialSizing[k])
      ) {
        return prev;
      }
      return initialSizing;
    });
  }, [initialSizing]);

  // Debounced persistence of columnState (visibility, order, widths)
  const debouncedSaveColumns = useMemo(
    () =>
      debounce((nextSizing: ColumnSizingState, currentProps: PropertySchema[]) => {
        const existingMap = new Map(
          (view.columnState ?? []).map((c) => [c.propertyId, c]),
        );
        const nextState: ColumnStateItem[] = [
          {
            propertyId: 'title',
            visible: true,
            width: nextSizing.title ?? 270,
          },
          ...currentProps.map((p) => ({
            propertyId: p.id,
            visible: existingMap.get(p.id)?.visible ?? true,
            width: nextSizing[p.id] ?? existingMap.get(p.id)?.width ?? 175,
          })),
        ];
        // Preserve hidden columns so they remember their width
        for (const [propId, item] of existingMap.entries()) {
          if (propId !== 'title' && !nextState.some((s) => s.propertyId === propId)) {
            nextState.push(item);
          }
        }
        void onUpdateView({ ...view, columnState: nextState });
      }, 300),
    [view, onUpdateView],
  );

  useEffect(() => () => debouncedSaveColumns.cancel(), [debouncedSaveColumns]);

  const handleReorderColumn = (sourcePropId: string, targetPropId: string) => {
    if (!sourcePropId || sourcePropId === targetPropId) return;
    const ids = orderedProps.map((p) => p.id);
    const fromIdx = ids.indexOf(sourcePropId);
    const toIdx = ids.indexOf(targetPropId);
    if (fromIdx === -1 || toIdx === -1) return;
    const [moved] = ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, moved);

    const existingMap = new Map(
      (view.columnState ?? []).map((c) => [c.propertyId, c]),
    );
    const nextState: ColumnStateItem[] = [
      { propertyId: 'title', visible: true, width: columnSizing.title ?? 270 },
      ...ids.map((id) => ({
        propertyId: id,
        visible: true,
        width: columnSizing[id] ?? existingMap.get(id)?.width ?? 175,
      })),
    ];
    for (const [propId, item] of existingMap.entries()) {
      if (propId !== 'title' && !nextState.some((s) => s.propertyId === propId)) {
        nextState.push(item);
      }
    }
    void onUpdateView({ ...view, columnState: nextState });
  };

  const toggleSort = (propertyId: string) => {
    const existing = view.sorts.find((s) => s.propertyId === propertyId);
    const nextSorts =
      !existing
        ? [{ propertyId, direction: 'asc' as const }]
        : existing.direction === 'asc'
          ? [{ propertyId, direction: 'desc' as const }]
          : [];
    void onUpdateView({ ...view, sorts: nextSorts });
  };

  const hideColumn = (propertyId: string) => {
    const existingMap = new Map(
      (view.columnState ?? []).map((c) => [c.propertyId, c]),
    );
    const nextState: ColumnStateItem[] = [
      { propertyId: 'title', visible: true, width: columnSizing.title ?? 270 },
      ...schema.properties.map((p) => ({
        propertyId: p.id,
        visible:
          p.id === propertyId ? false : (existingMap.get(p.id)?.visible ?? true),
        width: columnSizing[p.id] ?? existingMap.get(p.id)?.width ?? 175,
      })),
    ];
    void onUpdateView({ ...view, columnState: nextState });
  };

  const columns = useMemo<ColumnDef<SpaceObject>[]>(() => {
    const titleCol: ColumnDef<SpaceObject> = {
      id: 'title',
      header: () => {
        const sortRule = view.sorts.find((s) => s.propertyId === 'title');
        return (
          <div className="flex items-center justify-between gap-1 px-2">
            <button
              type="button"
              onClick={() => toggleSort('title')}
              className="flex items-center gap-1 text-xs font-semibold text-[#6E6A61] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:text-[#F2F0EB]"
            >
              <span>{t('common.title')}</span>
              {sortRule?.direction === 'asc' && <ArrowUp size={12} />}
              {sortRule?.direction === 'desc' && <ArrowDown size={12} />}
            </button>
          </div>
        );
      },
      size: columnSizing.title ?? 270,
      minSize: 160,
      cell: ({ row }) => (
        <TitleCellEditor
          obj={row.original}
          schemaColor={schema.color}
          onSaveTitle={(title) => onUpdateTitle(row.original.id, title)}
          onOpen={() => openPeek(row.original.id)}
        />
      ),
    };

    const propCols: ColumnDef<SpaceObject>[] = orderedProps.map((prop) => {
      const meta = PROPERTY_TYPE_META[prop.type];
      const Icon = meta.icon;
      const sortRule = view.sorts.find((s) => s.propertyId === prop.id);

      return {
        id: prop.id,
        size: columnSizing[prop.id] ?? 175,
        minSize: 90,
        header: () => (
          <div
            draggable
            onDragStart={() => setDragColId(prop.id)}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverColId(prop.id);
            }}
            onDragLeave={() => setDragOverColId(null)}
            onDrop={() => {
              if (dragColId) handleReorderColumn(dragColId, prop.id);
              setDragColId(null);
              setDragOverColId(null);
            }}
            onDragEnd={() => {
              setDragColId(null);
              setDragOverColId(null);
            }}
            className={cn(
              'group/hdr flex h-full cursor-grab items-center justify-between gap-1 px-2 active:cursor-grabbing',
              dragOverColId === prop.id && 'bg-amber-50/80 dark:bg-amber-950/40',
            )}
          >
            <button
              type="button"
              onClick={() => toggleSort(prop.id)}
              className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-xs font-medium text-[#6E6A61] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:text-[#F2F0EB]"
            >
              <Icon size={12} className="shrink-0 text-[#8C877C] dark:text-[#9E998E]" />
              <span className="truncate">{prop.name}</span>
              {sortRule?.direction === 'asc' && (
                <ArrowUp size={11} className="shrink-0 text-sky-600 dark:text-sky-400" />
              )}
              {sortRule?.direction === 'desc' && (
                <ArrowDown size={11} className="shrink-0 text-sky-600 dark:text-sky-400" />
              )}
            </button>

            <div className="hidden shrink-0 items-center gap-0.5 max-md:flex md:group-hover/hdr:flex">
              <PropertyConfigPopover
                existingProperty={prop}
                currentTypeId={schema.id}
                onSave={async (updated) => {
                  await updateProperty(schema.id, updated);
                  bumpDataVersion();
                }}
                onDelete={async () => {
                  await deleteProperty(schema.id, prop.id);
                  bumpDataVersion();
                }}
                trigger={
                  <button
                    type="button"
                    onClick={(e) => e.stopPropagation()}
                    className="rounded p-1 text-[#8C877C] hover:bg-[#E7E5E0] hover:text-[#1C1B18] dark:text-[#9E998E] dark:hover:bg-[#35332D] dark:hover:text-[#F2F0EB]"
                    title={t('table.editProperty')}
                  >
                    <Pencil size={11} />
                  </button>
                }
              />
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  hideColumn(prop.id);
                }}
                className="rounded p-1 text-[#8C877C] hover:bg-[#E7E5E0] hover:text-[#1C1B18] dark:text-[#9E998E] dark:hover:bg-[#35332D] dark:hover:text-[#F2F0EB]"
                title={t('table.hideColumn')}
              >
                <EyeOff size={11} />
              </button>
            </div>
          </div>
        ),
        cell: ({ row }) => (
          <PropertyRenderer
            typeId={schema.id}
            property={prop}
            value={row.original.properties[prop.id]}
            mode="cell"
            onChange={(val) => onUpdateProperty(row.original.id, prop.id, val)}
            onOpenObject={openPeek}
          />
        ),
      };
    });

    return [titleCol, ...propCols];
  }, [
    orderedProps,
    columnSizing,
    schema.id,
    schema.color,
    view.sorts,
    dragColId,
    dragOverColId,
    onUpdateTitle,
    onUpdateProperty,
    t,
  ]);

  const table = useReactTable({
    data: objects,
    columns,
    state: { columnSizing },
    columnResizeMode: 'onChange',
    onColumnSizingChange: (updater) => {
      setColumnSizing((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        debouncedSaveColumns(next, orderedProps);
        return next;
      });
    },
    getCoreRowModel: getCoreRowModel(),
  });

  const rows = table.getRowModel().rows;
  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => 40,
    overscan: 12,
  });

  const virtualRows = rowVirtualizer.getVirtualItems();
  const paddingTop = virtualRows.length > 0 ? virtualRows[0].start : 0;
  const paddingBottom =
    virtualRows.length > 0
      ? rowVirtualizer.getTotalSize() - virtualRows[virtualRows.length - 1].end
      : 0;

  return (
    <div
      ref={scrollContainerRef}
      className="relative flex-1 overflow-auto bg-white dark:bg-[#1C1B18]"
    >
      <div className="inline-block min-w-full align-middle">
        <table
          className="w-full border-collapse text-left"
          style={{ width: table.getCenterTotalSize() + 44 }}
        >
          <thead className="sticky top-0 z-20 border-b border-[#E7E5E0] bg-[#FAF9F7] dark:border-[#312F2A] dark:bg-[#21201C]">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id} className="h-9">
                {headerGroup.headers.map((header, idx) => (
                  <th
                    key={header.id}
                    style={{ width: header.getSize() }}
                    className={cn(
                      'relative border-r border-[#EFECE6] p-0 select-none dark:border-[#2A2824]',
                      idx === 0 && 'sticky left-0 z-30 bg-[#FAF9F7] dark:bg-[#21201C]',
                    )}
                  >
                    {flexRender(
                      header.column.columnDef.header,
                      header.getContext(),
                    )}
                    <div
                      onMouseDown={header.getResizeHandler()}
                      onTouchStart={header.getResizeHandler()}
                      className={cn(
                        'absolute top-0 right-0 h-full w-1.5 cursor-col-resize touch-none select-none hover:bg-amber-400',
                        header.column.getIsResizing() && 'bg-amber-500',
                      )}
                    />
                  </th>
                ))}
                {/* Trailing '+' column header to add property inline */}
                <th className="w-11 border-b border-[#E7E5E0] bg-[#FAF9F7] p-0 text-center dark:border-[#312F2A] dark:bg-[#21201C]">
                  <PropertyConfigPopover
                    currentTypeId={schema.id}
                    onSave={async (prop) => {
                      await addProperty(schema.id, prop);
                      bumpDataVersion();
                    }}
                    trigger={
                      <button
                        type="button"
                        className="flex h-9 w-11 items-center justify-center text-[#8C877C] transition hover:bg-[#EFECE6] hover:text-[#1C1B18] dark:text-[#9E998E] dark:hover:bg-[#2E2C27] dark:hover:text-[#F2F0EB]"
                        title={t('table.addPropertyColumn')}
                      >
                        <Plus size={15} />
                      </button>
                    }
                  />
                </th>
              </tr>
            ))}
          </thead>

          <tbody>
            {paddingTop > 0 && (
              <tr>
                <td
                  colSpan={columns.length + 1}
                  style={{ height: `${paddingTop}px` }}
                />
              </tr>
            )}

            {virtualRows.map((virtualRow) => {
              const row = rows[virtualRow.index];
              return (
                <tr
                  key={row.original.id}
                  className="h-10 border-b border-[#F2EFE9] transition-colors hover:bg-[#FAF9F7]/80 dark:border-[#262420] dark:hover:bg-[#23221E]/80"
                >
                  {row.getVisibleCells().map((cell, idx) => (
                    <td
                      key={cell.id}
                      style={{ width: cell.column.getSize() }}
                      className={cn(
                        'h-10 max-w-0 border-r border-[#F2EFE9] p-0 align-middle dark:border-[#262420]',
                        idx === 0 && 'sticky left-0 z-10 bg-white dark:bg-[#1C1B18]',
                      )}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                  <td className="w-11 border-b border-[#F2EFE9] dark:border-[#262420]" />
                </tr>
              );
            })}

            {paddingBottom > 0 && (
              <tr>
                <td
                  colSpan={columns.length + 1}
                  style={{ height: `${paddingBottom}px` }}
                />
              </tr>
            )}

            {rows.length === 0 && (
              <tr>
                <td
                  colSpan={columns.length + 1}
                  className="py-12 text-center text-sm text-[#8C877C] dark:text-[#9E998E]"
                >
                  {t('table.noMatching', { name: schema.pluralName.toLowerCase() })}
                </td>
              </tr>
            )}
          </tbody>
        </table>

        {/* Quick Create Footer Row */}
        <button
          type="button"
          onClick={() => void onCreateObject()}
          className="flex h-10 w-full items-center gap-2 border-b border-[#F2EFE9] px-3 text-xs font-medium text-[#6E6A61] transition hover:bg-[#FAF9F7] hover:text-[#1C1B18] dark:border-[#262420] dark:text-[#A39E93] dark:hover:bg-[#262420] dark:hover:text-[#F2F0EB]"
        >
          <Plus size={14} />
          <span>{t('toolbar.newObject', { name: schema.name })}</span>
        </button>
      </div>
    </div>
  );
}
