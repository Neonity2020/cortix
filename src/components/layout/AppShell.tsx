import { useEffect, useState } from 'react';
import { ObjectDetailModal } from '@/components/object/ObjectDetailModal';
import { ObjectDetailPage } from '@/components/object/ObjectDetailPage';
import { ObjectTypeModal } from '@/components/schema/ObjectTypeModal';
import { CollectionPage } from '@/components/views/CollectionPage';
import { useSchemaStore } from '@/stores/useSchemaStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import { Sidebar } from './Sidebar';

export function AppShell() {
  const initialized = useSchemaStore((s) => s.initialized);
  const initError = useSchemaStore((s) => s.initError);
  const orderedTypeIds = useSchemaStore((s) => s.orderedTypeIds);
  const typesById = useSchemaStore((s) => s.typesById);
  const bootstrap = useSchemaStore((s) => s.bootstrap);

  const route = useWorkspaceStore((s) => s.route);
  const syncFromUrl = useWorkspaceStore((s) => s.syncFromUrl);
  const navigateToType = useWorkspaceStore((s) => s.navigateToType);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    if (!initialized || orderedTypeIds.length === 0) return;
    const fallback = typesById['type_book'] ? 'type_book' : orderedTypeIds[0];
    syncFromUrl(fallback);

    const onPopState = () => {
      syncFromUrl(fallback);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [initialized, orderedTypeIds, typesById, syncFromUrl]);

  // If current collection typeId was deleted, fallback cleanly
  useEffect(() => {
    if (!initialized || orderedTypeIds.length === 0) return;
    if (route.kind === 'collection' && !typesById[route.typeId]) {
      navigateToType(orderedTypeIds[0]);
    }
  }, [initialized, orderedTypeIds, route, typesById, navigateToType]);

  if (initError) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#F9F8F6] p-6">
        <div className="max-w-md rounded-xl border border-red-200 bg-white p-6 shadow-sm">
          <h1 className="text-base font-semibold text-red-700">
            Database Initialization Failed
          </h1>
          <p className="mt-2 text-sm text-[#6E6A61]">{initError}</p>
        </div>
      </div>
    );
  }

  if (!initialized) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#F9F8F6]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#E7E5E0] border-t-[#1C1B18]" />
          <p className="text-sm font-medium text-[#6E6A61]">
            Starting Cortix Object Engine...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-white text-[#1C1B18]">
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
      />

      <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-white">
        {route.kind === 'collection' ? (
          <CollectionPage typeId={route.typeId} />
        ) : (
          <ObjectDetailPage objectId={route.objectId} />
        )}
      </main>

      <ObjectDetailModal />
      <ObjectTypeModal />
    </div>
  );
}
