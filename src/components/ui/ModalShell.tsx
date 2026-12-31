import { useEffect, type ReactNode } from "react";

interface ModalShellProps {
  open: boolean;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  heightClass?: string;
  onReset?: () => void;
  resetLabel?: string;
  onClose: () => void;
  closeLabel?: string;
  onApply?: () => void;
  applyLabel?: string;
  hideFooter?: boolean;
  sidebar?: ReactNode;
  children: ReactNode;
}

export function ModalShell({
  open,
  title,
  subtitle,
  maxWidthClass = "max-w-md",
  heightClass = "",
  onReset,
  resetLabel = "Reset",
  onClose,
  closeLabel = "Close",
  onApply,
  applyLabel = "Apply",
  hideFooter = false,
  sidebar,
  children,
}: ModalShellProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 sm:p-4 select-none"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`flex max-h-[90dvh] w-full flex-col overflow-hidden border border-(--tsh-border) bg-(--tsh-surface) text-(--tsh-text-primary) ${maxWidthClass} ${heightClass}`}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-(--tsh-border) px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="truncate text-[13px] font-semibold tracking-tight text-(--tsh-text-primary)">
              {title}
            </h2>
            {subtitle ? (
              <span className="shrink-0 font-mono text-[10px] text-(--tsh-text-muted)">
                {subtitle}
              </span>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            title="Close"
            className="flex h-7 w-7 shrink-0 items-center justify-center text-(--tsh-text-muted) hover:bg-(--tsh-elevated) hover:text-(--tsh-text-primary) cursor-pointer transition-colors"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Body */}
        {sidebar ? (
          <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
            {sidebar}
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
              {children}
            </div>
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
            {children}
          </div>
        )}

        {/* Footer */}
        {!hideFooter ? (
          <div className="flex shrink-0 items-center justify-between gap-2 border-t border-(--tsh-border) bg-(--tsh-surface) px-4 py-2.5">
            <div>
              {onReset ? (
                <button
                  type="button"
                  onClick={onReset}
                  className="border border-(--tsh-border) bg-(--tsh-elevated) px-3 py-1.5 text-[11px] font-medium text-(--tsh-text-secondary) hover:bg-(--tsh-subtle) hover:text-(--tsh-text-primary) cursor-pointer transition-colors"
                >
                  {resetLabel}
                </button>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="border border-(--tsh-border) bg-(--tsh-elevated) px-3 py-1.5 text-[11px] font-medium text-(--tsh-text-secondary) hover:bg-(--tsh-subtle) hover:text-(--tsh-text-primary) cursor-pointer transition-colors"
              >
                {closeLabel}
              </button>
              {onApply ? (
                <button
                  type="button"
                  onClick={onApply}
                  className="bg-(--tsh-accent) px-3.5 py-1.5 text-[11px] font-semibold text-(--tsh-accent-fg) hover:opacity-90 cursor-pointer transition-opacity"
                >
                  {applyLabel}
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

interface SettingsSectionProps {
  title?: string;
  divider?: boolean;
  children: ReactNode;
  className?: string;
}

export function SettingsSection({
  title,
  divider = false,
  children,
  className = "",
}: SettingsSectionProps) {
  return (
    <div
      className={`flex flex-col gap-2.5 ${
        divider ? "border-t border-(--tsh-border) pt-3" : ""
      } ${className}`}
    >
      {title ? (
        <div className="text-[10px] font-medium tracking-wider text-(--tsh-text-muted) uppercase">
          {title}
        </div>
      ) : null}
      {children}
    </div>
  );
}

export interface SettingsTabItem<T extends string> {
  id: T;
  label: string;
}

interface SettingsTabsProps<T extends string> {
  tabs: readonly SettingsTabItem<T>[];
  activeTab: T;
  onChange: (next: T) => void;
}

export function SettingsTabs<T extends string>({
  tabs,
  activeTab,
  onChange,
}: SettingsTabsProps<T>) {
  return (
    <div className="flex border-b border-(--tsh-border)">
      {tabs.map((tab) => {
        const active = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className={`px-3 py-1.5 text-[11px] font-medium capitalize cursor-pointer transition-colors ${
              active
                ? "bg-(--tsh-subtle) text-(--tsh-text-primary)"
                : "text-(--tsh-text-muted) hover:text-(--tsh-text-primary)"
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
