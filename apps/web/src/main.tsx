import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { useSchemaStore } from '@/stores/useSchemaStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import { App } from './App';
import './index.css';

// 1. Kick off SQLite Worker + WASM bootstrap immediately in parallel with React mount
void useSchemaStore.getState().bootstrap();

// 2. Prefetch ONLY the active landing route's lazy chunks in parallel with SQLite init
//    so there is zero sequential JS waterfall once DB bootstrap completes.
const initialRoute = useWorkspaceStore.getState().route;
if (initialRoute.kind === 'collection') {
  void import('@/components/views/CollectionPage');
  void import('@/components/views/ObjectTableView');
} else if (initialRoute.kind === 'daily') {
  void import('@/components/daily/DailyNotesPage');
  void import('@/components/editor/MarkdownEditor');
} else if (initialRoute.kind === 'object') {
  void import('@/components/object/ObjectDetailPage');
  void import('@/components/editor/MarkdownEditor');
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
