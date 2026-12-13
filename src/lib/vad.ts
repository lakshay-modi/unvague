/**
 * Is there speech in this recording? Checked in the browser before a voice note is sent, so a
 * silent clip or a beep never reaches the speech service, which can invent words for it.
 *
 * Speech goes up and down in loudness from syllable to syllable, and its "zero-crossing rate"
 * (how often the wave crosses zero, high for "s" and "f", low for vowels) changes all the time.
 * A beep or a hum is steady on both; silence has almost no loudness at all.
 * Kept free of browser imports, so it can be tested on plain numbers.
 */

export interface SpeechCheck {
  verdict: "speech" | "silent" | "tone" | "short";
  /** Seconds of sound above the noise. */
  voiced: number;
  /** How much the pitch and the loudness vary, relative to their middle, when judged. */
  pitch?: number;
  loudness?: number;
}

const FRAME_S = 0.03;

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};

/** How much values spread around their middle, relative to it. Robust: the frames where a sound starts or stops don't count much. */
function spread(xs: number[]): number {
  const m = median(xs);
  return m === 0 ? 0 : median(xs.map((x) => Math.abs(x - m))) / m;
}

/** `samples` is mono audio from -1 to 1; `rate` its sample rate. */
export function checkSpeech(samples: Float32Array, rate: number): SpeechCheck {
  const size = Math.max(1, Math.round(rate * FRAME_S));
  const rms: number[] = [];
  const zcr: number[] = [];
  for (let at = 0; at + size <= samples.length; at += size) {
    let sum = 0;
    let crossings = 0;
    for (let i = at; i < at + size; i++) {
      const v = samples[i];
      sum += v * v;
      if (i > at && (v >= 0) !== (samples[i - 1] >= 0)) crossings++;
    }
    rms.push(Math.sqrt(sum / size));
    zcr.push(crossings / size);
  }
  if (rms.length === 0) return { verdict: "short", voiced: 0 };
  const sorted = [...rms].sort((a, b) => a - b);
  const floor = sorted[Math.floor(sorted.length * 0.1)];
  // Loud enough to be heard, and above the room's own noise when the clip has quiet parts.
  // A clip with no quiet parts at all (a held tone, a hum, hiss) is judged on all of it.
  const gate = floor > 0.006 ? 0.006 : Math.max(0.006, floor * 2.5);
  const active = rms.map((r, i) => (r > gate ? i : -1)).filter((i) => i >= 0);
  const voiced = active.length * FRAME_S;
  if (samples.length / rate < 0.6) return { verdict: "short", voiced };
  if (voiced < 0.3) return { verdict: "silent", voiced };
  const pitch = spread(active.map((i) => zcr[i]));
  const loudness = spread(active.map((i) => rms[i]));
  // Speech never holds one pitch or one loudness for seconds; beeps, hums and hiss do.
  if (pitch < 0.06 || loudness < 0.06) return { verdict: "tone", voiced, pitch, loudness };
  return { verdict: "speech", voiced, pitch, loudness };
}

export const SPEECH_MESSAGES: Record<Exclude<SpeechCheck["verdict"], "speech">, string> = {
  silent: "I couldn’t understand that clearly: no speech was found, so nothing was written down. Retry, record again closer to the microphone, or type the message.",
  tone: "This recording has a tone or noise but no speech, so nothing was written down. Record the client’s words, or type the message.",
  short: "This recording is too short to hold a request. Record a longer voice note, or type the message.",
};
