export interface TimerAlertOptions {
  sound?: boolean;
  vibrate?: boolean;
}

type AudioContextConstructor = new () => AudioContext;

interface WindowWithWebkitAudio {
  AudioContext?: AudioContextConstructor;
  webkitAudioContext?: AudioContextConstructor;
}

function getAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as WindowWithWebkitAudio;
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function playBeepSequence(): void {
  const AudioCtor = getAudioContextConstructor();
  if (!AudioCtor) return;

  let ctx: AudioContext | null = null;
  try {
    ctx = new AudioCtor();
    const now = ctx.currentTime;
    const notes: readonly { freq: number; start: number; duration: number }[] = [
      { freq: 880, start: now, duration: 0.14 },
      { freq: 1175, start: now + 0.18, duration: 0.2 },
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(note.freq, note.start);
      gain.gain.setValueAtTime(0.0001, note.start);
      gain.gain.exponentialRampToValueAtTime(0.18, note.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, note.start + note.duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(note.start);
      osc.stop(note.start + note.duration + 0.02);
    }

    const activeCtx = ctx;
    window.setTimeout(() => {
      void activeCtx.close().catch(() => {});
    }, 600);
  } catch {
    if (ctx) {
      void ctx.close().catch(() => {});
    }
  }
}

/** Fire vibration and/or offline Web Audio dual-tone chime on timer completion. */
export function triggerTimerAlert(options: TimerAlertOptions = {}): void {
  const { sound = true, vibrate = true } = options;

  if (vibrate && typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate([180, 90, 180]);
    } catch {
      // Ignore vibration failures on restricted devices
    }
  }

  if (sound) {
    playBeepSequence();
  }
}
