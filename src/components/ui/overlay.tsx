"use client";

import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button, IconButton } from "./button";

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Open overlays, oldest first. Only the top one reacts to Escape and Tab. */
const stack: symbol[] = [];

function useOverlay(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!open) return;
    const id = Symbol();
    const previous = document.activeElement as HTMLElement | null;
    stack.push(id);
    document.body.style.overflow = "hidden";
    const panel = ref.current;
    (panel?.querySelector<HTMLElement>("[data-autofocus]") ?? panel)?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== id) return;
      if (e.key === "Escape") close.current();
      if (e.key === "Tab" && panel) {
        const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((n) => n.offsetParent);
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        const at = document.activeElement;
        if (!panel.contains(at) || (e.shiftKey && (at === first || at === panel))) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (!e.shiftKey && at === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      stack.splice(stack.indexOf(id), 1);
      if (!stack.length) document.body.style.overflow = "";
      previous?.focus?.();
    };
  }, [open]);

  return ref;
}

interface OverlayProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  footer?: React.ReactNode;
  /** CSS width limit, when the content decides how wide the panel should be. */
  maxWidth?: string;
  children: React.ReactNode;
}

function Frame({
  open,
  onClose,
  title,
  description,
  footer,
  maxWidth,
  children,
  outerClassName,
  panelClassName,
}: OverlayProps & { outerClassName: string; panelClassName: string }) {
  const titleId = useId();
  const ref = useOverlay(open, onClose);
  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div
      className={cn("motion-ui fixed inset-0 z-50 flex animate-fade-in bg-ink/40", outerClassName)}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        style={maxWidth ? { maxWidth } : undefined}
        className={cn("motion-ui flex w-full flex-col overflow-hidden bg-surface shadow-overlay outline-none", panelClassName)}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="break-words text-md font-semibold tracking-tight">{title}</h2>
            {description && <div className="mt-0.5 text-sm text-ink-2">{description}</div>}
          </div>
          <IconButton icon={X} label="Close" size="sm" onClick={onClose} className="-mr-1.5" />
        </div>
        {children}
        {footer}
      </div>
    </div>,
    document.body
  );
}

const widths = { sm: "max-w-md", md: "max-w-xl", lg: "max-w-2xl", xl: "max-w-[1320px]" };

export function Modal({ size = "sm", ...props }: OverlayProps & { size?: keyof typeof widths }) {
  return (
    <Frame
      {...props}
      outerClassName="items-end justify-center p-0 sm:items-center sm:p-4"
      panelClassName={cn("max-h-[94dvh] animate-pop-in rounded-t-xl sm:max-h-[90dvh] sm:rounded-xl", widths[size])}
    />
  );
}

export function Drawer(props: OverlayProps) {
  return (
    <Frame {...props} outerClassName="justify-end" panelClassName="h-full max-w-2xl animate-slide-in-right border-l border-line" />
  );
}

/** Scrollable middle of a modal or drawer. */
export function OverlayBody({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("scroll-area min-h-0 flex-1 overflow-y-auto px-5 py-5", className)}>{children}</div>;
}

export function OverlayFooter({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center justify-end gap-2 border-t border-line bg-subtle px-5 py-3", className)}>
      {children}
    </div>
  );
}

/** Form that keeps its actions visible while the fields scroll. */
export function OverlayForm({
  onSubmit,
  children,
  footer,
}: {
  onSubmit: (e: React.FormEvent) => void;
  children: React.ReactNode;
  footer: React.ReactNode;
}) {
  return (
    <form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
      <OverlayBody className="space-y-4">{children}</OverlayBody>
      <OverlayFooter>{footer}</OverlayFooter>
    </form>
  );
}

interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
}

const ConfirmContext = createContext<(options: ConfirmOptions) => Promise<boolean>>(async () => false);

/** `await confirm({...})` resolves to the person's answer. */
export const useConfirm = () => useContext(ConfirmContext);

export function ConfirmationProvider({ children }: { children: React.ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<(answer: boolean) => void>();

  const confirm = useCallback(
    (next: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        resolver.current = resolve;
        setOptions(next);
      }),
    []
  );

  const answer = (value: boolean) => {
    resolver.current?.(value);
    setOptions(null);
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <ConfirmationDialog options={options} onAnswer={answer} />
    </ConfirmContext.Provider>
  );
}

function ConfirmationDialog({ options, onAnswer }: { options: ConfirmOptions | null; onAnswer: (value: boolean) => void }) {
  return (
    <Modal
      open={!!options}
      onClose={() => onAnswer(false)}
      title={options?.title}
      footer={
        <OverlayFooter>
          <Button data-autofocus onClick={() => onAnswer(false)}>Cancel</Button>
          <Button variant="danger" onClick={() => onAnswer(true)}>{options?.confirmLabel ?? "Confirm"}</Button>
        </OverlayFooter>
      }
    >
      <OverlayBody>
        <p className="text-sm text-ink-2">{options?.message}</p>
      </OverlayBody>
    </Modal>
  );
}
