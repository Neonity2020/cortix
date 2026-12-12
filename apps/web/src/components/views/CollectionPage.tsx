import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { objectRepo } from '@cortix/db';
import { viewRepo } from '@cortix/db';
import { useI18n } from '@/lib/i18n';
import { fetchYouTubeMetadata } from '@/lib/youtube';
import { useSchemaStore } from '@/stores/useSchemaStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import {
  YOUTUBE_CHANNEL_PROP_ID,
  YOUTUBE_STATUS_PROP_ID,
  YOUTUBE_TYPE_ID,
  YOUTUBE_URL_PROP_ID,
  parseYouTubeUrl,
  type ObjectTypeId,
  type PropertyId,
  type PropertyValue,
  type SpaceObject,
} from '@cortix/core';
import type { CollectionView, ViewLayout } from '@cortix/core';
import { CollectionToolbar } from './CollectionToolbar';

const ObjectTableView = lazy(() =>
  import('./ObjectTableView').then((m) => ({ default: m.ObjectTableView })),
);
const ObjectGalleryView = lazy(() =>
  import('./ObjectGalleryView').then((m) => ({ default: m.ObjectGalleryView })),
);

interface CollectionPageProps {
  typeId: ObjectTypeId;
}

export function CollectionPage({ typeId }: CollectionPageProps) {
  const { t } = useI18n();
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
      const optimisticNow = Date.now();
      setObjects((prev) =>
        prev.map((o) =>
          o.id === objectId ? { ...o, title, updatedAt: optimisticNow } : o,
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
      try {
        const updatedAt = await objectRepo.updateObjectTitle(objectId, title);
        setObjects((prev) =>
          prev.map((o) =>
            o.id === objectId ? { ...o, title, updatedAt } : o,
          ),
        );
        bumpDataVersion();
      } catch (err) {
        console.error('[Cortix] Failed to update title:', err);
        void runQuery();
      }
    },
    [schema, upsertSummary, bumpDataVersion, runQuery],
  );

  const handleUpdateProperty = useCallback(
    async (objectId: string, propertyId: PropertyId, value: PropertyValue) => {
      if (!schema) return;
      setObjects((prev) =>
        prev.map((o) => {
          if (o.id !== objectId) return o;
          const nextProps = { ...o.properties };
          if (value === null || (Array.isArray(value) && value.length === 0)) {
            delete nextProps[propertyId];
          } else {
            nextProps[propertyId] = value;
          }
          return { ...o, properties: nextProps, updatedAt: Date.now() };
        }),
      );
      try {
        const saved = await objectRepo.updateObjectProperty(
          objectId,
          propertyId,
          value,
          schema,
        );
        setObjects((prev) => prev.map((o) => (o.id === objectId ? saved : o)));
        bumpDataVersion();
      } catch (err) {
        console.error('[Cortix] Failed to update property:', err);
        void runQuery();
      }
    },
    [schema, bumpDataVersion, runQuery],
  );

  if (!schema || !activeView) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-[#8C877C]">
        {t('table.loadingCollection')}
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
        title: t('table.untitledPrefix', { name: schema.name }),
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

  const handleCreateYouTubeFromUrl = async (rawUrl: string) => {
    const parsed = parseYouTubeUrl(rawUrl);
    if (!parsed) return;

    const meta = await fetchYouTubeMetadata(parsed.canonicalUrl);
    const props: Record<PropertyId, PropertyValue> = {
      [YOUTUBE_URL_PROP_ID]: parsed.canonicalUrl,
      [YOUTUBE_STATUS_PROP_ID]: 'opt_yt_towatch',
    };
    if (meta?.authorName) {
      props[YOUTUBE_CHANNEL_PROP_ID] = meta.authorName;
    }

    const created = await objectRepo.createObject(
      {
        spaceId: schema.spaceId,
        typeId: schema.id,
        title: meta?.title || t('table.untitledPrefix', { name: schema.name }),
        icon: schema.icon,
        properties: props,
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
    openPeek(created.id);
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
        onCreateYouTubeFromUrl={
          schema.id === YOUTUBE_TYPE_ID ? handleCreateYouTubeFromUrl : undefined
        }
      />

      <Suspense
        fallback={
          <div className="flex flex-1 items-center justify-center text-xs text-[#8C877C] dark:text-[#9E998E]">
            {t('table.loadingCollection')}
          </div>
        }
      >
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
      </Suspense>
    </div>
  );
}
