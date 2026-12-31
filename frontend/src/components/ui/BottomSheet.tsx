import { useEffect, type ReactNode } from "react";
import { CloseIcon } from "../Icons";
import { Button } from "./Button";

export interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function BottomSheet({ open, onClose, title, children, footer }: BottomSheetProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-dark-surface-dim/85"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="flex max-h-[85vh] w-full max-w-md flex-col rounded-t-xl border-x border-t border-dark-outline-variant bg-dark-surface-container-high text-dark-on-surface">
        <div className="flex items-center justify-between border-b border-dark-outline-variant px-gutter-lg py-gutter-sm">
          <h2 className="font-headline text-title-lg text-dark-on-surface">{title}</h2>
          <Button
            variant="icon"
            size="md"
            aria-label={`Close ${title}`}
            onClick={onClose}
          >
            <CloseIcon />
          </Button>
        </div>
        <div className="overflow-y-auto px-gutter-lg py-gutter-md">{children}</div>
        {footer && (
          <div className="border-t border-dark-outline-variant bg-dark-surface-container-low px-gutter-lg py-gutter-md">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
