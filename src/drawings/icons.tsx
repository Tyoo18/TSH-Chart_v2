export interface IconProps {
  className?: string;
}

export function CursorToolIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M9 2v4.5M9 11.5V16M2 9h4.5M11.5 9H16" />
      <circle cx="9" cy="9" r="1.2" />
    </svg>
  );
}

export function TrendlineToolIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M4.8 13.2L13.2 4.8" />
      <circle cx="3.8" cy="14.2" r="1.6" />
      <circle cx="14.2" cy="3.8" r="1.6" />
    </svg>
  );
}

export function HorizontalRayToolIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      aria-hidden="true"
      className={className}
    >
      <circle cx="4.2" cy="9" r="1.7" />
      <path d="M6 9h10" />
    </svg>
  );
}

export function RayToolIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      aria-hidden="true"
      className={className}
    >
      <circle cx="3.6" cy="14.4" r="1.5" />
      <path d="M4.7 13.3L14.8 3.2" />
      <path d="M11.6 3.2h3.2v3.2" />
    </svg>
  );
}

export function RectToolIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect x="3.5" y="4.5" width="11" height="9" rx="0.6" />
      <circle cx="3.5" cy="4.5" r="1.2" fill="currentColor" />
      <circle cx="14.5" cy="13.5" r="1.2" fill="currentColor" />
    </svg>
  );
}

export function FibToolIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M2.5 3.5h13M2.5 7.2h13M2.5 10.8h13M2.5 14.5h13" />
      <path d="M4 14.5L14 3.5" strokeDasharray="1.8 1.8" opacity="0.7" />
    </svg>
  );
}

export function PriceRangeToolIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect
        x="3.5"
        y="2.8"
        width="11"
        height="12.4"
        fill="currentColor"
        fillOpacity="0.12"
        stroke="none"
      />
      <path d="M3 2.8h12M3 15.2h12" />
      <path d="M9 5.5v7" />
      <path d="M6.8 7.4L9 5.2l2.2 2.2M6.8 10.6L9 12.8l2.2-2.2" />
    </svg>
  );
}

export function LongPosToolIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect
        x="3.5"
        y="3"
        width="11"
        height="6.5"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <rect x="3.5" y="9.5" width="11" height="5.5" />
      <path d="M2.5 9.5h13" strokeWidth="1.6" />
      <path d="M7 7.1L9 4.9l2 2.2" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

export function ShortPosToolIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect x="3.5" y="3" width="11" height="5.5" />
      <rect
        x="3.5"
        y="8.5"
        width="11"
        height="6.5"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <path d="M2.5 8.5h13" strokeWidth="1.6" />
      <path d="M7 10.9L9 13.1l2-2.2" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

export function FrvpToolIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M3 2.8v12.4M15 2.8v12.4" opacity="0.6" />
      <path d="M14.5 5H10.5M14.5 7.5H8.5M14.5 12.5H9.5" strokeWidth="1.4" />
      <path d="M14.5 10H5.5" strokeWidth="2" />
    </svg>
  );
}

export function AvpToolIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M4.2 2.8v12.4" />
      <path d="M4.2 6.8L6.4 9l-2.2 2.2L2 9l2.2-2.2Z" fill="currentColor" stroke="none" />
      <path d="M15.5 5H11.5M15.5 7.5H9.5M15.5 12.5H10.5" strokeWidth="1.4" />
      <path d="M15.5 10H7.5" strokeWidth="2" />
    </svg>
  );
}

export function MagnetIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M3.5 3v6a5.5 5.5 0 0 0 11 0V3h-3.2v6a2.3 2.3 0 0 1-4.6 0V3H3.5Z" />
      <path d="M3.5 6.2h3.2M11.3 6.2h3.2" />
    </svg>
  );
}

export function UndoIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11" />
    </svg>
  );
}

export function RedoIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="m15 14 5-5-5-5" />
      <path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5A5.5 5.5 0 0 0 9.5 20H13" />
    </svg>
  );
}

export function TrashIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M3 6h18" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <line x1="10" x2="10" y1="11" y2="17" />
      <line x1="14" x2="14" y1="11" y2="17" />
    </svg>
  );
}

export function CheckIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

export function LockIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect x="4" y="11" width="16" height="10" rx="1.5" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

export function UnlockIcon({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect x="4" y="11" width="16" height="10" rx="1.5" />
      <path d="M8 11V7a4 4 0 0 1 7.6-1.7" />
    </svg>
  );
}
