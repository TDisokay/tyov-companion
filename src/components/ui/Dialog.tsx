"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "./primitives";

export function IconButton({
  icon,
  label,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "children"> & {
  icon: "add" | "edit" | "delete" | "view" | "close" | "download" | "reload";
  label: string;
}) {
  const paths = {
    add: "M12 5v14M5 12h14",
    edit: "m16 3 5 5-12 12H4v-5L16 3ZM14 5l5 5",
    delete: "M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 10v7M14 10v7",
    view: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
    close: "m6 6 12 12M6 18 18 6",
    download: "M12 3v12m0 0 5-5m-5 5-5-5M5 21h14",
    reload: "M20 11a8 8 0 1 0-2.34 5.66M20 4v7h-7",
  };
  return (
    <Button
      variant="quiet"
      {...props}
      className={`icon-button ${props.className ?? ""}`}
      aria-label={label}
      title={label}
    >
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d={paths[icon]} />
      </svg>
    </Button>
  );
}

export function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    id = useId();
  useEffect(() => {
    const element = ref.current!,
      previous = document.activeElement as HTMLElement | null;
    element.showModal();
    return () => {
      element.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="record-dialog"
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <header className="panel-heading">
        <h2 id={id}>{title}</h2>
        <IconButton icon="close" label="Close dialog" onClick={onClose} />
      </header>
      {children}
    </dialog>
  );
}
