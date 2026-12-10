import * as Dialog from '@radix-ui/react-dialog';
import { AlertTriangle, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useI18n } from '@/lib/i18n';

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  destructive = false,
  onConfirm,
}: ConfirmDialogProps) {
  const { t } = useI18n();
  const resolvedConfirm = confirmLabel ?? t('common.confirm');
  const resolvedCancel = cancelLabel ?? t('common.cancel');

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[70] bg-black/30 backdrop-blur-[1px] dark:bg-black/60" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-[71] w-[92vw] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border border-[#E7E5E0] bg-white p-5 shadow-xl focus:outline-none dark:border-[#312F2A] dark:bg-[#23221E]">
          <div className="flex items-start gap-3">
            {destructive && (
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600 dark:bg-red-950/50 dark:text-red-400">
                <AlertTriangle size={18} />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-[15px] font-semibold text-[#1C1B18] dark:text-[#F2F0EB]">
                {title}
              </Dialog.Title>
              <Dialog.Description className="mt-1.5 text-sm leading-relaxed text-[#6E6A61] dark:text-[#A39E93]">
                {description}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                className="rounded-md p-1 text-[#6E6A61] hover:bg-[#F2EFE9] hover:text-[#1C1B18] dark:text-[#A39E93] dark:hover:bg-[#2C2A25] dark:hover:text-[#F2F0EB]"
                aria-label={t('common.close')}
              >
                <X size={16} />
              </button>
            </Dialog.Close>
          </div>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Dialog.Close asChild>
              <button
                type="button"
                className="rounded-lg border border-[#E7E5E0] bg-white px-3.5 py-1.5 text-sm font-medium text-[#1C1B18] transition hover:bg-[#F9F8F6] dark:border-[#3A3731] dark:bg-[#1C1B18] dark:text-[#F2F0EB] dark:hover:bg-[#2C2A25]"
              >
                {resolvedCancel}
              </button>
            </Dialog.Close>
            <button
              type="button"
              onClick={async () => {
                await onConfirm();
                onOpenChange(false);
              }}
              className={cn(
                'rounded-lg px-3.5 py-1.5 text-sm font-medium transition',
                destructive
                  ? 'bg-red-600 text-white hover:bg-red-700'
                  : 'bg-[#1C1B18] text-white hover:bg-[#33312C] dark:bg-[#F2F0EB] dark:text-[#1C1B18] dark:hover:bg-[#E0DDD6]',
              )}
            >
              {resolvedConfirm}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
