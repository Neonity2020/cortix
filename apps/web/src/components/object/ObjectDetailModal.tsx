import * as Dialog from '@radix-ui/react-dialog';
import { useI18n } from '@/lib/i18n';
import { useAiStore } from '@/stores/useAiStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import { ObjectDetailContent } from './ObjectDetailContent';

export function ObjectDetailModal() {
  const { t } = useI18n();
  const aiOpen = useAiStore((s) => s.isOpen);
  const peekStack = useWorkspaceStore((s) => s.peekStack);
  const pushPeek = useWorkspaceStore((s) => s.pushPeek);
  const popPeek = useWorkspaceStore((s) => s.popPeek);
  const closePeek = useWorkspaceStore((s) => s.closePeek);
  const expandPeekToFullPage = useWorkspaceStore((s) => s.expandPeekToFullPage);

  const activeObjectId = peekStack[peekStack.length - 1];

  return (
    <Dialog.Root
      open={Boolean(activeObjectId)}
      modal={!aiOpen}
      onOpenChange={(open) => {
        if (!open) closePeek();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[1px] dark:bg-black/60" />
        <Dialog.Content
          aria-describedby={undefined}
          onInteractOutside={(e) => {
            if (useAiStore.getState().isOpen) {
              e.preventDefault();
            }
          }}
          className="fixed left-1/2 top-1/2 z-40 flex h-[88dvh] w-[94vw] max-w-4xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-[#E7E5E0] bg-white shadow-2xl focus:outline-none max-md:inset-0 max-md:h-auto max-md:w-full max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-none max-md:border-0 dark:border-[#312F2A] dark:bg-[#1C1B18]"
        >
          <Dialog.Title className="sr-only">{t('detail.objectDetailsTitle')}</Dialog.Title>
          {activeObjectId && (
            <ObjectDetailContent
              key={activeObjectId}
              objectId={activeObjectId}
              isModal
              canGoBack={peekStack.length > 1}
              backStackDepth={peekStack.length}
              onBack={popPeek}
              onExpand={expandPeekToFullPage}
              onClose={closePeek}
              onOpenObject={pushPeek}
            />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
