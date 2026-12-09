import { useCallback, useEffect, useState } from 'react';
import { objectRepo } from '@/db/repositories/objectRepo';
import { viewRepo } from '@/db/repositories/viewRepo';
import { useSchemaStore } from '@/stores/useSchemaStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import type {
  ObjectTypeId,
  PropertyId,
  PropertyValue,
  SpaceObject,
} from '@/types/schema';
import type { CollectionView, ViewLayout } from '@/types/view';
import { CollectionToolbar } from './CollectionToolbar';
import { ObjectGalleryView } from './ObjectGalleryView';
import { ObjectTableView } from './ObjectTableView';

interface CollectionPageProps {
  typeId: ObjectTypeId;
}

export function CollectionPage({ typeId }: CollectionPageProps) {
  const schema = useSchemaStore((s) => s.typesById[typeId]);
  const refreshCounts = useSchemaStore((s) => s.refreshCounts);
  const upsertSummary = useSchemaStore((s) => s.upsertSummary);

  const activeViewIdByType = useWorkspaceStore((s) => s.activeViewIdByType);
  const setActiveViewId = useWorkspaceStore((s) => s.setActiveViewId);
  const dataVersion = useWorkspaceStore((s) => s.dataVersion);
  const bumpDataVersion = useWorkspaceStore((s) => s.bumpDataVersion);
  const openPeek = useWorkspaceStore((s) => s.openPeek);
  const setLastQueryStats = useWorkspaceStore((s) => s.setLastQueryStats);

  const [views, setViews] = useState<CollectionView[]>([]);
  const [objects, setObjects] = useState<SpaceObject[]>([]);
  const [durationMs, setDurationMs] = useState(0);
  const [search, setSearch] = useState('');

  // Load views for this type
  useEffect(() => {
    let active = true;
    setSearch('');
    void viewRepo.listViewsByType(typeId).then(async (loaded) => {
      if (!active) return;
      if (loaded.length === 0) {
        const defaultAll = await viewRepo.createView({
          typeId,
          name: 'All',
          layout: 'table',
          filters: [],
          filterConjunction: 'and',
          sorts: [],
        });
        const defaultCards = await viewRepo.createView({
          typeId,
          name: 'Cards',
          layout: 'gallery',
          filters: [],
          filterConjunction: 'and',
          sorts: [],
        });
        if (!active) return;
        setViews([defaultAll, defaultCards]);
        setActiveViewId(typeId, defaultAll.id);
      } else {
        setViews(loaded);
        const current = activeViewIdByType[typeId];
        if (!current || !loaded.some((v) => v.id === current)) {
          setActiveViewId(typeId, loaded[0].id);
        }
      }
    });
    return () => {
      active = false;
    };
  }, [typeId]);

  const activeView =
    views.find((v) => v.id === activeViewIdByType[typeId]) ?? views[0];

  const activeFilters = activeView?.filters;
  const activeConjunction = activeView?.filterConjunction;
  const activeSorts = activeView?.sorts;

  // Query objects whenever schema, query criteria, search, or dataVersion changes
  const runQuery = useCallback(async () => {
    if (!schema || !activeFilters || !activeConjunction || !activeSorts) return;
    const result = await objectRepo.queryObjects({
      typeId,
      schema,
      filters: activeFilters,
      filterConjunction: activeConjunction,
      sorts: activeSorts,
      search,
    });
    setObjects(result.objects);
    setDurationMs(result.durationMs);
    setLastQueryStats(result.durationMs, result.objects.length);
  }, [
    typeId,
    schema,
    activeFilters,
    activeConjunction,
    activeSorts,
    search,
    setLastQueryStats,
  ]);

  useEffect(() => {
    void runQuery();
  }, [runQuery, dataVersion]);

  const handleUpdateTitle = useCallback(
    async (objectId: string, title: string) => {
      const updatedAt = await objectRepo.updateObjectTitle(objectId, title);
      setObjects((prev) =>
        prev.map((o) =>
          o.id === objectId ? { ...o, title, updatedAt } : o,
        ),
      );
      if (schema) {
        upsertSummary({
          id: objectId,
          typeId: schema.id,
          title,
          icon: schema.icon,
        });
      }
      bumpDataVersion();
    },
    [schema, upsertSummary, bumpDataVersion],
  );

  const handleUpdateProperty = useCallback(
    async (objectId: string, propertyId: PropertyId, value: PropertyValue) => {
      if (!schema) return;
      const saved = await objectRepo.updateObjectProperty(
        objectId,
        propertyId,
        value,
        schema,
      );
      setObjects((prev) => prev.map((o) => (o.id === objectId ? saved : o)));
      bumpDataVersion();
    },
    [schema, bumpDataVersion],
  );

  if (!schema || !activeView) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-[#8C877C]">
        Loading collection...
      </div>
    );
  }

  const handleUpdateView = async (nextView: CollectionView) => {
    setViews((prev) => prev.map((v) => (v.id === nextView.id ? nextView : v)));
    await viewRepo.updateView(nextView);
  };

  const handleCreateView = async (name: string, layout: ViewLayout) => {
    const created = await viewRepo.createView({
      typeId,
      name,
      layout,
      filters: [...activeView.filters],
      filterConjunction: activeView.filterConjunction,
      sorts: [...activeView.sorts],
    });
    setViews((prev) => [...prev, created]);
    setActiveViewId(typeId, created.id);
  };

  const handleDeleteView = async (viewId: string) => {
    if (views.length <= 1) return;
    await viewRepo.deleteView(viewId);
    const remaining = views.filter((v) => v.id !== viewId);
    setViews(remaining);
    if (activeView.id === viewId && remaining[0]) {
      setActiveViewId(typeId, remaining[0].id);
    }
  };

  const handleCreateObject = async () => {
    const created = await objectRepo.createObject(
      {
        spaceId: schema.spaceId,
        typeId: schema.id,
        title: `Untitled ${schema.name}`,
        icon: schema.icon,
      },
      schema,
    );
    upsertSummary({
      id: created.id,
      typeId: created.typeId,
      title: created.title,
      icon: created.icon,
    });
    await refreshCounts();
    bumpDataVersion();
    if (activeView.layout === 'gallery') {
      openPeek(created.id);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <CollectionToolbar
        schema={schema}
        views={views}
        activeView={activeView}
        search={search}
        objectCount={objects.length}
        durationMs={durationMs}
        onSelectView={(viewId) => setActiveViewId(typeId, viewId)}
        onCreateView={handleCreateView}
        onUpdateView={handleUpdateView}
        onDeleteView={handleDeleteView}
        onSearchChange={setSearch}
        onCreateObject={handleCreateObject}
      />

      {activeView.layout === 'table' ? (
        <ObjectTableView
          schema={schema}
          view={activeView}
          objects={objects}
          onUpdateTitle={handleUpdateTitle}
          onUpdateProperty={handleUpdateProperty}
          onCreateObject={handleCreateObject}
          onUpdateView={handleUpdateView}
        />
      ) : (
        <ObjectGalleryView
          schema={schema}
          objects={objects}
          onCreateObject={handleCreateObject}
        />
      )}
    </div>
  );
}
