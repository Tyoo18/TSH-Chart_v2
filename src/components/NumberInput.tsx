import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FocusEvent,
  type KeyboardEvent,
} from "react";

export interface NumberInputProps {
  id?: string;
  value: number | null;
  min?: number;
  max?: number;
  integer?: boolean;
  allowEmpty?: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
  ariaInvalid?: boolean;
  onCommit: (next: number) => void;
  onCommitNullable?: (next: number | null) => void;
  onInvalidInput?: (message: string | null) => void;
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void;
  onFocus?: (e: FocusEvent<HTMLInputElement>) => void;
  onBlur?: (e: FocusEvent<HTMLInputElement>) => void;
}

const VALID_THOUSANDS_INTEGER_RE = /^\d{1,3}(,\d{3})+$/;
const VALID_THOUSANDS_DECIMAL_RE = /^\d{1,3}(,\d{3})+(\.\d*)?$/;

function addThousandsCommas(intPart: string): string {
  if (!intPart) return "";
  // Keep a single leading zero when typing "0." or "0", strip redundant leading zeros
  const stripped = intPart.replace(/^0+(?=\d)/, "");
  return stripped.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * Formats a raw numeric string with comma thousands separators and dot decimals,
 * independent of browser locale. Preserves empty string and in-progress states
 * such as "0." or "12.0".
 */
export function formatNumericText(raw: string, integer = false): string {
  const trimmed = raw.trim();
  if (trimmed === "") return "";

  const isNegative = trimmed.startsWith("-");
  const unsigned = isNegative ? trimmed.slice(1) : trimmed;
  const noCommas = unsigned.replace(/,/g, "");

  if (integer) {
    const digits = noCommas.replace(/\D/g, "");
    if (!digits) return isNegative ? "-" : "";
    return `${isNegative ? "-" : ""}${addThousandsCommas(digits)}`;
  }

  const dotIdx = noCommas.indexOf(".");
  if (dotIdx === -1) {
    const digits = noCommas.replace(/\D/g, "");
    if (!digits) return isNegative ? "-" : "";
    return `${isNegative ? "-" : ""}${addThousandsCommas(digits)}`;
  }

  const intDigits = noCommas.slice(0, dotIdx).replace(/\D/g, "");
  const fracDigits = noCommas.slice(dotIdx + 1).replace(/\D/g, "");
  const formattedInt = intDigits === "" ? "0" : addThousandsCommas(intDigits);
  return `${isNegative ? "-" : ""}${formattedInt}.${fracDigits}`;
}

/**
 * Formats a stored JS number for display (never locale-dependent).
 */
export function formatNumberValue(
  value: number | null | undefined,
  integer = false,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "";
  }
  const raw = integer ? String(Math.round(value)) : String(value);
  return formatNumericText(raw, integer);
}

/**
 * Parses a comma-formatted numeric string into a plain finite number.
 * Returns null for empty, partial ("0.", "-"), or malformed strings.
 */
export function parseFormattedNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "" || trimmed === "-" || trimmed === "." || trimmed === "-.") {
    return null;
  }
  const normalized = trimmed.replace(/,/g, "");
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(normalized)) {
    return null;
  }
  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

function countSignificantBefore(text: string, caret: number): number {
  let count = 0;
  const end = Math.max(0, Math.min(text.length, caret));
  for (let i = 0; i < end; i += 1) {
    const ch = text[i];
    if ((ch >= "0" && ch <= "9") || ch === "." || ch === "-") {
      count += 1;
    }
  }
  return count;
}

function caretFromSignificantCount(text: string, target: number): number {
  if (target <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if ((ch >= "0" && ch <= "9") || ch === "." || ch === "-") {
      seen += 1;
      if (seen >= target) return i + 1;
    }
  }
  return text.length;
}

function sanitizePastedText(raw: string, integer: boolean): string | null {
  const trimmed = raw.trim();
  if (trimmed === "") return "";

  const isNegative = trimmed.startsWith("-");
  const unsigned = isNegative ? trimmed.slice(1) : trimmed;

  if (integer) {
    const stripped = unsigned.replace(/[\s,]/g, "");
    if (!/^\d+$/.test(stripped)) return null;
    return `${isNegative ? "-" : ""}${stripped}`;
  }

  // Decimal field: allow commas only when they are valid thousands separators.
  // Reject values like "0,1" or "12,5" so comma is never silently dropped.
  if (unsigned.includes(",")) {
    if (
      !VALID_THOUSANDS_INTEGER_RE.test(unsigned) &&
      !VALID_THOUSANDS_DECIMAL_RE.test(unsigned)
    ) {
      return null;
    }
    const stripped = unsigned.replace(/,/g, "");
    return `${isNegative ? "-" : ""}${stripped}`;
  }

  if (!/^(\d+\.?\d*|\.\d+)$/.test(unsigned)) {
    return null;
  }
  return `${isNegative ? "-" : ""}${unsigned}`;
}

export function NumberInput({
  id,
  value,
  min,
  max,
  integer = false,
  allowEmpty = false,
  disabled = false,
  placeholder,
  className = "",
  ariaLabel,
  ariaInvalid,
  onCommit,
  onCommitNullable,
  onInvalidInput,
  onKeyDown,
  onFocus,
  onBlur,
}: NumberInputProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const focusedRef = useRef(false);
  const pendingCaretRef = useRef<number | null>(null);
  const [draft, setDraft] = useState<string>(() =>
    formatNumberValue(value, integer),
  );

  useEffect(() => {
    if (!focusedRef.current) {
      setDraft(formatNumberValue(value, integer));
    }
  }, [value, integer]);

  useLayoutEffect(() => {
    const nextSig = pendingCaretRef.current;
    if (nextSig === null) return;
    pendingCaretRef.current = null;
    const el = inputRef.current;
    if (!el || document.activeElement !== el) return;
    const pos = caretFromSignificantCount(draft, nextSig);
    el.setSelectionRange(pos, pos);
  }, [draft]);

  const applyFormatted = (nextRaw: string, sigBeforeCaret: number) => {
    const formatted = formatNumericText(nextRaw, integer);
    pendingCaretRef.current = sigBeforeCaret;
    setDraft(formatted);
    onInvalidInput?.(null);

    if (formatted === "") {
      if (allowEmpty) onCommitNullable?.(null);
      return;
    }
    if (formatted.endsWith(".") || formatted === "-") {
      return;
    }

    const parsed = parseFormattedNumber(formatted);
    if (parsed === null) return;
    if (min !== undefined && parsed < min) return;
    if (max !== undefined && parsed > max) return;

    const finalVal = integer ? Math.round(parsed) : parsed;
    onCommit(finalVal);
    onCommitNullable?.(finalVal);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "," && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      if (!integer) {
        onInvalidInput?.("Use dot (.) for decimals");
      }
      onKeyDown?.(e);
      return;
    }

    if (integer && e.key === "." && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      onKeyDown?.(e);
      return;
    }

    if (e.key === "Escape") {
      setDraft(formatNumberValue(value, integer));
      onInvalidInput?.(null);
      e.currentTarget.blur();
    } else if (e.key === "Enter") {
      e.currentTarget.blur();
    }

    onKeyDown?.(e);
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData("text");
    const sanitized = sanitizePastedText(pasted, integer);
    e.preventDefault();

    if (sanitized === null) {
      if (!integer && pasted.includes(",")) {
        onInvalidInput?.("Use dot (.) for decimals");
      }
      return;
    }

    const el = e.currentTarget;
    const start = el.selectionStart ?? draft.length;
    const end = el.selectionEnd ?? draft.length;
    const combined = draft.slice(0, start) + sanitized + draft.slice(end);
    const sigBefore =
      countSignificantBefore(draft, start) +
      countSignificantBefore(sanitized, sanitized.length);
    applyFormatted(combined, sigBefore);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const el = e.target;
    const raw = el.value;
    const caret = el.selectionStart ?? raw.length;

    // Reject stray typed comma in decimal fields (e.g. IME or mobile keyboards)
    const draftCommaCount = (draft.match(/,/g) ?? []).length;
    const rawCommaCount = (raw.match(/,/g) ?? []).length;
    if (rawCommaCount > draftCommaCount) {
      if (!integer) {
        onInvalidInput?.("Use dot (.) for decimals");
      }
      pendingCaretRef.current = countSignificantBefore(draft, Math.max(0, caret - 1));
      setDraft(draft);
      return;
    }

    if (raw === "") {
      pendingCaretRef.current = 0;
      setDraft("");
      onInvalidInput?.(null);
      if (allowEmpty) onCommitNullable?.(null);
      return;
    }

    const sigBefore = countSignificantBefore(raw, caret);
    const allowNeg = min === undefined || min < 0;
    let cleaned = "";
    let seenDot = false;

    for (let i = 0; i < raw.length; i += 1) {
      const ch = raw[i];
      if (ch >= "0" && ch <= "9") {
        cleaned += ch;
      } else if (ch === "." && !integer && !seenDot) {
        seenDot = true;
        cleaned += ch;
      } else if (ch === "-" && allowNeg && cleaned.length === 0) {
        cleaned += ch;
      }
    }

    applyFormatted(cleaned, sigBefore);
  };

  const handleBlur = (e: FocusEvent<HTMLInputElement>) => {
    focusedRef.current = false;
    const trimmed = draft.trim();

    if (trimmed === "") {
      if (allowEmpty) {
        setDraft("");
        onCommitNullable?.(null);
      } else {
        setDraft(formatNumberValue(value, integer));
      }
      onInvalidInput?.(null);
      onBlur?.(e);
      return;
    }

    const parsed = parseFormattedNumber(trimmed);
    if (parsed === null) {
      setDraft(formatNumberValue(value, integer));
      onInvalidInput?.(null);
      onBlur?.(e);
      return;
    }

    let finalVal = integer ? Math.round(parsed) : parsed;
    if (min !== undefined) finalVal = Math.max(min, finalVal);
    if (max !== undefined) finalVal = Math.min(max, finalVal);

    setDraft(formatNumberValue(finalVal, integer));
    onInvalidInput?.(null);
    if (finalVal !== value) {
      onCommit(finalVal);
      onCommitNullable?.(finalVal);
    }
    onBlur?.(e);
  };

  return (
    <input
      ref={inputRef}
      id={id}
      type="text"
      inputMode={integer ? "numeric" : "decimal"}
      autoComplete="off"
      spellCheck={false}
      disabled={disabled}
      placeholder={placeholder}
      value={draft}
      aria-label={ariaLabel}
      aria-invalid={ariaInvalid}
      onFocus={(e) => {
        focusedRef.current = true;
        onFocus?.(e);
      }}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
      onPaste={handlePaste}
      onBlur={handleBlur}
      className={className}
    />
  );
}
