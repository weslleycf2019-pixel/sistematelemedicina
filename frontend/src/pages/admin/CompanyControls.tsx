import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Ellipsis, X } from "lucide-react";
import { RC, type MenuItem } from "../../components/ui";

type DialogProps = {
  title: string;
  children: ReactNode;
  footer: ReactNode;
  onClose: () => void;
  busy?: boolean;
  wide?: boolean;
};

export function CompanyDialog({ title, children, footer, onClose, busy, wide }: DialogProps) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const element = dialog.current!;
    const trigger = document.activeElement;
    element.showModal();
    element.querySelector<HTMLElement>("[data-initial-focus]")?.focus();
    return () => {
      element.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  function containFocus(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== "Tab") return;
    const controls = event.currentTarget.querySelectorAll<HTMLElement>(
      ":is(button, input, select):not(:disabled)",
    );
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (!first) {
      event.preventDefault();
      return;
    }
    const active = document.activeElement;
    if (!Array.from(controls).some((control) => control === active) ||
        active === (event.shiftKey ? first : last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
      onKeyDown={containFocus}
      className={`fixed inset-0 m-auto w-[calc(100%-2rem)] max-h-[calc(100dvh-2rem)] overflow-hidden border border-border bg-card p-0 text-foreground rounded-[var(--radius-modal)] backdrop:bg-black/50 ${wide ? "max-w-3xl" : "max-w-md"}`}
    >
      <div className="flex max-h-[calc(100dvh-2rem-2px)] flex-col">
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-border px-4 py-3 sm:px-6">
          <h2 id={titleId}>{title}</h2>
          <button type="button" aria-label="Fechar diálogo" className="rounded p-2 text-text-secondary hover:bg-surface-hover" disabled={busy} onClick={onClose}>
            <X className="h-5 w-5" />
          </button>
        </header>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">{children}</div>
        <footer className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-border bg-card px-4 py-3 sm:px-6">
          {footer}
        </footer>
      </div>
    </dialog>
  );
}

export function CompanyMenu({ label, items }: { label: string; items: MenuItem[] }) {
  const menuId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    if (!open) return;
    const button = trigger.current!;
    const panel = menu.current!;
    const anchor = button.getBoundingClientRect();
    const gap = 8;
    const below = window.innerHeight - anchor.bottom - gap;
    const above = anchor.top - gap;
    const showBelow = below >= panel.offsetHeight || below >= above;
    const room = Math.max(0, showBelow ? below : above);
    panel.style.maxHeight = `${room}px`;
    panel.style.left = `${Math.max(gap, Math.min(anchor.right - panel.offsetWidth, window.innerWidth - panel.offsetWidth - gap))}px`;
    panel.style.top = `${showBelow ? anchor.bottom : anchor.top - panel.offsetHeight}px`;
    panel.querySelector("button")?.focus({ preventScroll: true });

    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!panel.contains(target) && !button.contains(target)) setOpen(false);
    };
    const dismissOnScroll = (event: Event) => {
      if (event.target instanceof Node && panel.contains(event.target)) return;
      button.focus({ preventScroll: true });
      setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    window.addEventListener("resize", dismissOnScroll);
    window.addEventListener("scroll", dismissOnScroll, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("resize", dismissOnScroll);
      window.removeEventListener("scroll", dismissOnScroll, true);
    };
  }, [open]);

  function close() {
    trigger.current?.focus({ preventScroll: true });
    setOpen(false);
  }

  function navigateMenu(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" || event.key === "Tab") {
      if (event.key === "Escape") event.preventDefault();
      close();
      return;
    }
    const buttons = Array.from(event.currentTarget.querySelectorAll("button"));
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    let next: number;
    switch (event.key) {
      case "ArrowDown": next = (current + 1) % buttons.length; break;
      case "ArrowUp": next = (current - 1 + buttons.length) % buttons.length; break;
      case "Home": next = 0; break;
      case "End": next = buttons.length - 1; break;
      default: return;
    }
    event.preventDefault();
    buttons[next]?.focus();
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={(event) => { event.stopPropagation(); setOpen(!open); }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") { event.preventDefault(); setOpen(true); }
        }}
        className="rounded p-2 text-text-secondary hover:bg-surface-hover"
      >
        <Ellipsis className="h-5 w-5" />
      </button>
      {open && createPortal(
        <div
          id={menuId}
          ref={menu}
          role="menu"
          aria-label={label}
          onKeyDown={navigateMenu}
          onClick={(event) => event.stopPropagation()}
          onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
          className={`fixed z-[60] w-52 max-w-[calc(100%-1rem)] overflow-y-auto bg-card border border-border py-1 shadow-lg ${RC}`}
        >
          {items.map(({ icon: Icon, label: itemLabel, action, danger }) => (
            <button
              key={itemLabel}
              type="button"
              role="menuitem"
              tabIndex={-1}
              onClick={() => { close(); action(); }}
              className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-surface-hover focus:bg-surface-hover ${danger ? "text-destructive" : "text-text-secondary"}`}
            >
              <Icon className="h-4 w-4" />
              {itemLabel}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}
