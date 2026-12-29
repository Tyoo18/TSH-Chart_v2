export interface TactileSettings {
  soundEnabled: boolean;
  vibrationEnabled: boolean;
}

const STORAGE_KEY = "tsh_chart_v2_tactile";

const DEFAULT_TACTILE_SETTINGS: TactileSettings = {
  soundEnabled: true,
  vibrationEnabled: true,
};

let currentSettings: TactileSettings | null = null;
const listeners = new Set<(next: TactileSettings) => void>();

let tactileAudioCtx: AudioContext | null = null;
let listenersInstalled = false;
let lastRatchetAt = 0;
const RATCHET_MIN_INTERVAL_MS = 36;

function readStorage(): TactileSettings {
  if (typeof window === "undefined") return { ...DEFAULT_TACTILE_SETTINGS };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_TACTILE_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<TactileSettings>;
    return {
      soundEnabled:
        typeof parsed.soundEnabled === "boolean"
          ? parsed.soundEnabled
          : DEFAULT_TACTILE_SETTINGS.soundEnabled,
      vibrationEnabled:
        typeof parsed.vibrationEnabled === "boolean"
          ? parsed.vibrationEnabled
          : DEFAULT_TACTILE_SETTINGS.vibrationEnabled,
    };
  } catch {
    return { ...DEFAULT_TACTILE_SETTINGS };
  }
}

export function loadTactileSettings(): TactileSettings {
  if (!currentSettings) {
    currentSettings = readStorage();
  }
  return currentSettings;
}

export function saveTactileSettings(patch: Partial<TactileSettings>): TactileSettings {
  const prev = loadTactileSettings();
  const next: TactileSettings = {
    soundEnabled:
      typeof patch.soundEnabled === "boolean"
        ? patch.soundEnabled
        : prev.soundEnabled,
    vibrationEnabled:
      typeof patch.vibrationEnabled === "boolean"
        ? patch.vibrationEnabled
        : prev.vibrationEnabled,
  };
  currentSettings = next;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  listeners.forEach((listener) => listener(next));
  return next;
}

export function subscribeTactileSettings(
  listener: (next: TactileSettings) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isVibrationSupported(): boolean {
  return (
    typeof navigator !== "undefined" && typeof navigator.vibrate === "function"
  );
}

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    if (!tactileAudioCtx) {
      tactileAudioCtx = new AudioCtx();
    }
    if (tactileAudioCtx.state === "suspended") {
      void tactileAudioCtx.resume();
    }
    return tactileAudioCtx;
  } catch {
    return null;
  }
}

export type TactileKind = "click" | "drop" | "ratchet";

function playClickSound(kind: TactileKind): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "triangle";
    const startFreq = kind === "drop" ? 320 : kind === "ratchet" ? 580 : 620;
    const endFreq = kind === "drop" ? 160 : kind === "ratchet" ? 300 : 280;
    const duration = kind === "drop" ? 0.022 : kind === "ratchet" ? 0.01 : 0.014;
    const peakGain = kind === "drop" ? 0.065 : kind === "ratchet" ? 0.038 : 0.045;

    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.004);
  } catch {
    // Ignore audio errors if blocked by browser autoplay policy
  }
}

function playVibration(kind: TactileKind): void {
  if (!isVibrationSupported()) return;
  try {
    navigator.vibrate(kind === "drop" ? 14 : kind === "ratchet" ? 4 : 8);
  } catch {
    // Ignore vibration errors
  }
}

export function triggerTactile(kind: TactileKind = "click"): void {
  if (kind === "ratchet") {
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (now - lastRatchetAt < RATCHET_MIN_INTERVAL_MS) return;
    lastRatchetAt = now;
  }
  const settings = loadTactileSettings();
  if (settings.soundEnabled) playClickSound(kind);
  if (settings.vibrationEnabled) playVibration(kind);
}

export function triggerRatchet(): void {
  triggerTactile("ratchet");
}

/**
 * Installs a single capture-phase click listener for tactile feedback on
 * buttons and toggles. Pan/zoom on the chart canvas never dispatches a
 * button click so it stays completely silent.
 */
export function initTactileListeners(): () => void {
  if (typeof document === "undefined" || listenersInstalled) {
    return () => {};
  }
  listenersInstalled = true;

  const handleClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (target.closest("[data-tactile-ignore]")) return;

    const control = target.closest(
      'button:not(:disabled), [role="button"]:not([aria-disabled="true"]), summary',
    );
    if (!control) return;

    triggerTactile("click");
  };

  document.addEventListener("click", handleClick, true);
  return () => {
    document.removeEventListener("click", handleClick, true);
    listenersInstalled = false;
  };
}
