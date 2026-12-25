/**
 * 효과음. 소리 파일 없이 WebAudio로 직접 만든다 (시안: docs/mockups/sfx.html).
 * 소리를 내는 곳은 `play(cue)` 하나만 부른다. 끄면(prefs.soundOn) 아무것도 하지 않는다.
 */
import { soundOn } from './prefs.js';

export type Cue =
  | 'tap'
  | 'switchOn'
  | 'switchOff'
  | 'sheetOpen'
  | 'sheetClose'
  | 'copied'
  | 'error'
  | 'join'
  | 'leave'
  | 'ready'
  | 'botAdd'
  | 'countdown'
  | 'start'
  | 'yourTurn'
  | 'tick'
  | 'timeUp'
  | 'auto'
  | 'disconnect'
  | 'reconnect'
  | 'win'
  | 'lose'
  | 'draw'
  | 'finish'
  | 'score'
  | 'eliminated'
  | 'diceRoll'
  | 'diceLost'
  | 'declare'
  | 'liar'
  | 'reveal'
  | 'cardPlay'
  | 'cardDraw'
  | 'cardFlip'
  | 'shuffle'
  | 'attack'
  | 'oneCard'
  | 'match'
  | 'stone'
  | 'flip'
  | 'bingoNumber'
  | 'bingoLine'
  | 'submit'
  | 'hintLow'
  | 'hintHigh'
  | 'correct'
  | 'clash'
  | 'pump'
  | 'pop'
  | 'bombTick'
  | 'explode'
  | 'dig'
  | 'treasure'
  | 'stack'
  | 'collapse'
  | 'jump'
  | 'land';

interface ToneOpts {
  f: number;
  f2?: number;
  dur: number;
  at?: number;
  type?: OscillatorType;
  vol?: number;
  attack?: number;
  lp?: number;
}
interface NoiseOpts {
  f: number;
  f2?: number;
  dur: number;
  at?: number;
  filter?: BiquadFilterType;
  q?: number;
  vol?: number;
  attack?: number;
}

const MASTER_VOLUME = 0.42;
/** 이 주파수 위는 깎는다. 높은 소리가 귀에 날카롭다는 의견(2026-12-25)을 반영한 부드러운 한계 */
const TREBLE_CUTOFF_HZ = 2600;
/** 잡음 필터 중심 주파수와 날카로움(Q) 상한 */
const NOISE_MAX_HZ = 2400;
const NOISE_MAX_Q = 2;
/** 제곱파·톱니파는 배음이 많아 기본으로 낮은 통과 필터를 건다 */
const HARSH_WAVE_LP_HZ = 1400;
/** 같은 소리가 이 시간 안에 다시 오면 한 번만 낸다 */
const MIN_GAP_MS = 40;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
const lastPlayed = new Map<Cue, number>();

type AudioCtor = typeof AudioContext;
function audioCtor(): AudioCtor | null {
  const w = window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function engine(): AudioContext | null {
  if (!ctx) {
    const Ctor = audioCtor();
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
    } catch {
      return null;
    }
    const comp = ctx.createDynamicsCompressor();
    master = ctx.createGain();
    master.gain.value = MASTER_VOLUME;
    const soften = ctx.createBiquadFilter();
    soften.type = 'lowpass';
    soften.frequency.value = TREBLE_CUTOFF_HZ;
    soften.Q.value = 0.5;
    master.connect(soften).connect(comp).connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
  return ctx;
}

/** 브라우저는 사용자 입력 뒤에야 소리를 허용한다. 첫 입력에서 한 번 깨워 둔다 */
export function installAudioUnlock(): void {
  const unlock = () => {
    if (soundOn()) engine();
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
  };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
}

function noiseBuffer(c: AudioContext): AudioBuffer {
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    // 소리 질감용 잡음이라 게임 판정과 무관하다 (난수 규칙은 룰 엔진에만 적용)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

function tone(c: AudioContext, o: ToneOpts): void {
  if (!master) return;
  const t = c.currentTime + (o.at ?? 0);
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.f, t);
  if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, t + o.dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.vol ?? 0.3, t + (o.attack ?? 0.012));
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  const harsh = o.type === 'square' || o.type === 'sawtooth';
  const lp = o.lp ?? (harsh ? HARSH_WAVE_LP_HZ : undefined);
  if (lp) {
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = lp;
    osc.connect(f).connect(g).connect(master);
  } else {
    osc.connect(g).connect(master);
  }
  osc.start(t);
  osc.stop(t + o.dur + 0.02);
}

function noise(c: AudioContext, o: NoiseOpts): void {
  if (!master) return;
  const t = c.currentTime + (o.at ?? 0);
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c);
  const f = c.createBiquadFilter();
  f.type = o.filter ?? 'bandpass';
  f.frequency.setValueAtTime(Math.min(o.f, NOISE_MAX_HZ), t);
  if (o.f2) f.frequency.exponentialRampToValueAtTime(Math.min(o.f2, NOISE_MAX_HZ), t + o.dur);
  f.Q.value = Math.min(o.q ?? 1, NOISE_MAX_Q);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime((o.vol ?? 0.3) * 0.8, t + (o.attack ?? 0.008));
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  src.connect(f).connect(g).connect(master);
  src.start(t, Math.random() * 0.5);
  src.stop(t + o.dur + 0.02);
}

type Maker = (c: AudioContext) => void;

const arp =
  (notes: readonly number[], step: number, vol = 0.28): Maker =>
  (c) =>
    notes.forEach((f, i) => tone(c, { f, at: i * step, dur: step * 2.2, type: 'triangle', vol }));

const wood =
  (f = 900, at = 0): Maker =>
  (c) => {
    tone(c, { f, f2: f * 0.6, dur: 0.05, at, vol: 0.35 });
    noise(c, { filter: 'highpass', f: 3000, dur: 0.02, at, vol: 0.15 });
  };

const RECIPES: Record<Cue, Maker> = {
  tap: (c) => tone(c, { f: 660, f2: 520, dur: 0.05, vol: 0.2 }),
  switchOn: (c) => (
    tone(c, { f: 520, dur: 0.07, vol: 0.2 }),
    tone(c, { f: 780, dur: 0.09, at: 0.06, vol: 0.2 })
  ),
  switchOff: (c) => (
    tone(c, { f: 780, dur: 0.07, vol: 0.2 }),
    tone(c, { f: 520, dur: 0.09, at: 0.06, vol: 0.2 })
  ),
  sheetOpen: (c) => (
    noise(c, { f: 400, f2: 1800, dur: 0.14, vol: 0.12, q: 2 }),
    tone(c, { f: 440, dur: 0.1, at: 0.04, vol: 0.12 })
  ),
  sheetClose: (c) => noise(c, { f: 1800, f2: 400, dur: 0.12, vol: 0.1, q: 2 }),
  copied: (c) => (
    tone(c, { f: 988, dur: 0.06, vol: 0.2 }),
    tone(c, { f: 1319, dur: 0.1, at: 0.05, vol: 0.2 })
  ),
  error: (c) => (
    tone(c, { f: 180, dur: 0.12, type: 'square', vol: 0.14, lp: 600 }),
    tone(c, { f: 150, dur: 0.16, at: 0.13, type: 'square', vol: 0.14, lp: 600 })
  ),
  join: (c) => (
    tone(c, { f: 784, dur: 0.12, type: 'triangle', vol: 0.25 }),
    tone(c, { f: 988, dur: 0.2, at: 0.09, type: 'triangle', vol: 0.25 })
  ),
  leave: (c) => (
    tone(c, { f: 988, dur: 0.1, type: 'triangle', vol: 0.2 }),
    tone(c, { f: 660, dur: 0.2, at: 0.09, type: 'triangle', vol: 0.2 })
  ),
  ready: (c) => (
    tone(c, { f: 660, dur: 0.08, vol: 0.22 }),
    tone(c, { f: 880, dur: 0.14, at: 0.07, vol: 0.22 })
  ),
  botAdd: (c) => (wood(700)(c), wood(1000, 0.08)(c)),
  countdown: (c) => tone(c, { f: 880, dur: 0.09, vol: 0.25 }),
  start: (c) => (arp([523, 659, 784, 1047], 0.08)(c), tone(c, { f: 1047, dur: 0.5, at: 0.3, vol: 0.18 })),
  yourTurn: (c) => (
    tone(c, { f: 880, dur: 0.3, vol: 0.28 }),
    tone(c, { f: 1175, dur: 0.45, at: 0.12, vol: 0.28 })
  ),
  tick: wood(1200),
  timeUp: (c) => (
    tone(c, { f: 440, f2: 200, dur: 0.35, type: 'sawtooth', vol: 0.16, lp: 900 }),
    noise(c, { f: 300, dur: 0.2, filter: 'lowpass', vol: 0.12 })
  ),
  auto: (c) => (wood(800)(c), wood(600, 0.1)(c)),
  disconnect: (c) => tone(c, { f: 500, f2: 250, dur: 0.3, vol: 0.18 }),
  reconnect: (c) => (
    tone(c, { f: 400, dur: 0.1, vol: 0.2 }),
    tone(c, { f: 600, dur: 0.16, at: 0.09, vol: 0.2 })
  ),
  win: (c) => {
    arp([523, 659, 784, 1047, 1319], 0.1, 0.3)(c);
    for (const [f, v] of [
      [1047, 0.14],
      [1319, 0.12],
      [1568, 0.1],
    ] as const)
      tone(c, { f, dur: 0.9, at: 0.45, vol: v });
  },
  lose: (c) =>
    [392, 349, 311, 262].forEach((f, i) =>
      tone(c, { f, dur: 0.35, at: i * 0.2, type: 'triangle', vol: 0.24 }),
    ),
  draw: (c) => (
    tone(c, { f: 523, dur: 0.2, vol: 0.22, type: 'triangle' }),
    tone(c, { f: 523, dur: 0.3, at: 0.22, vol: 0.22, type: 'triangle' })
  ),
  finish: arp([523, 659, 784], 0.1, 0.26),
  score: (c) => (
    tone(c, { f: 1047, dur: 0.1, vol: 0.22 }),
    tone(c, { f: 1568, dur: 0.18, at: 0.07, vol: 0.2 })
  ),
  eliminated: (c) => tone(c, { f: 330, f2: 110, dur: 0.4, type: 'triangle', vol: 0.25 }),
  diceRoll: (c) => {
    for (let i = 0; i < 7; i++) {
      noise(c, {
        f: 2200 + Math.random() * 1500,
        dur: 0.035,
        at: i * 0.07 + Math.random() * 0.03,
        vol: 0.22,
        q: 4,
      });
      tone(c, { f: 260 + Math.random() * 120, f2: 140, dur: 0.04, at: i * 0.07, vol: 0.12 });
    }
  },
  diceLost: (c) => (
    tone(c, { f: 440, f2: 180, dur: 0.3, type: 'triangle', vol: 0.25 }),
    noise(c, { f: 200, filter: 'lowpass', dur: 0.15, vol: 0.2 })
  ),
  declare: (c) => (wood(700)(c), tone(c, { f: 523, dur: 0.12, at: 0.04, type: 'triangle', vol: 0.2 })),
  liar: (c) => (
    tone(c, { f: 233, dur: 0.35, type: 'sawtooth', vol: 0.18, lp: 1200 }),
    tone(c, { f: 220, dur: 0.35, type: 'sawtooth', vol: 0.18, lp: 1200 }),
    tone(c, { f: 80, f2: 40, dur: 0.3, vol: 0.4 })
  ),
  reveal: (c) => (
    noise(c, { f: 300, f2: 3000, dur: 0.35, vol: 0.14, q: 1.5 }),
    tone(c, { f: 1047, dur: 0.4, at: 0.3, vol: 0.2 })
  ),
  cardPlay: (c) => (
    noise(c, { filter: 'highpass', f: 2500, dur: 0.07, vol: 0.2 }),
    tone(c, { f: 180, dur: 0.05, at: 0.03, vol: 0.18 })
  ),
  cardDraw: (c) => noise(c, { f: 1200, f2: 3500, dur: 0.1, vol: 0.18, q: 1.5 }),
  cardFlip: (c) => (
    noise(c, { f: 1500, f2: 3200, dur: 0.06, vol: 0.18 }),
    noise(c, { f: 3200, f2: 1500, dur: 0.06, at: 0.07, vol: 0.18 })
  ),
  shuffle: (c) => {
    for (let i = 0; i < 6; i++) noise(c, { f: 1500 + i * 200, dur: 0.05, at: i * 0.05, vol: 0.14 });
  },
  attack: (c) => (
    tone(c, { f: 220, f2: 130, dur: 0.25, type: 'sawtooth', vol: 0.15, lp: 900 }),
    noise(c, { filter: 'highpass', f: 2000, dur: 0.08, vol: 0.2 })
  ),
  oneCard: (c) => (
    tone(c, { f: 784, dur: 0.1, type: 'square', vol: 0.12, lp: 2500 }),
    tone(c, { f: 1047, dur: 0.22, at: 0.1, type: 'square', vol: 0.12, lp: 2500 })
  ),
  match: (c) => (
    tone(c, { f: 880, dur: 0.08, vol: 0.22 }),
    tone(c, { f: 1175, dur: 0.16, at: 0.07, vol: 0.22 })
  ),
  stone: (c) => (
    tone(c, { f: 330, f2: 170, dur: 0.09, vol: 0.4 }),
    noise(c, { filter: 'lowpass', f: 1500, dur: 0.03, vol: 0.2 })
  ),
  flip: (c) => {
    for (let i = 0; i < 3; i++) {
      tone(c, { f: 600 + i * 90, f2: 400, dur: 0.05, at: i * 0.07, vol: 0.2 });
      noise(c, { filter: 'highpass', f: 3000, dur: 0.02, at: i * 0.07, vol: 0.1 });
    }
  },
  bingoNumber: (c) => (
    tone(c, { f: 523, f2: 500, dur: 0.18, vol: 0.28 }),
    tone(c, { f: 1046, dur: 0.1, vol: 0.08 })
  ),
  bingoLine: arp([523, 659, 784, 1047, 1319, 1568], 0.06, 0.26),
  submit: (c) => (
    tone(c, { f: 523, dur: 0.07, vol: 0.2 }),
    tone(c, { f: 784, dur: 0.11, at: 0.06, vol: 0.2 })
  ),
  hintLow: (c) => tone(c, { f: 440, f2: 330, dur: 0.2, type: 'triangle', vol: 0.22 }),
  hintHigh: (c) => tone(c, { f: 330, f2: 440, dur: 0.2, type: 'triangle', vol: 0.22 }),
  correct: arp([784, 988, 1175, 1568], 0.07, 0.26),
  clash: (c) => (
    noise(c, { filter: 'highpass', f: 4000, dur: 0.15, vol: 0.2, q: 6 }),
    tone(c, { f: 2200, f2: 1800, dur: 0.2, vol: 0.14 }),
    tone(c, { f: 3300, dur: 0.15, vol: 0.08 })
  ),
  pump: (c) => (
    noise(c, { f: 700, f2: 1800, dur: 0.18, vol: 0.14, q: 3 }),
    tone(c, { f: 300, f2: 520, dur: 0.18, vol: 0.12 })
  ),
  pop: (c) => (
    noise(c, { filter: 'lowpass', f: 6000, f2: 400, dur: 0.18, vol: 0.45 }),
    tone(c, { f: 120, f2: 50, dur: 0.18, vol: 0.4 })
  ),
  bombTick: wood(1000),
  explode: (c) => (
    noise(c, { filter: 'lowpass', f: 3000, f2: 80, dur: 0.7, vol: 0.55 }),
    tone(c, { f: 70, f2: 30, dur: 0.6, vol: 0.5 })
  ),
  dig: (c) => (
    noise(c, { filter: 'lowpass', f: 700, dur: 0.12, vol: 0.28 }),
    tone(c, { f: 120, f2: 70, dur: 0.1, vol: 0.2 })
  ),
  treasure: (c) => (
    tone(c, { f: 1319, dur: 0.07, type: 'square', vol: 0.1, lp: 3000 }),
    tone(c, { f: 1760, dur: 0.22, at: 0.06, type: 'square', vol: 0.1, lp: 3000 }),
    tone(c, { f: 2093, dur: 0.3, at: 0.1, vol: 0.08 })
  ),
  stack: (c) => (
    tone(c, { f: 200, f2: 110, dur: 0.12, type: 'triangle', vol: 0.4 }),
    noise(c, { filter: 'lowpass', f: 900, dur: 0.06, vol: 0.2 })
  ),
  collapse: (c) => {
    for (let i = 0; i < 6; i++) {
      tone(c, { f: 220 - i * 20, f2: 90, dur: 0.14, at: i * 0.07, type: 'triangle', vol: 0.3 });
      noise(c, { filter: 'lowpass', f: 1200, dur: 0.08, at: i * 0.07, vol: 0.2 });
    }
  },
  jump: (c) => tone(c, { f: 300, f2: 760, dur: 0.14, type: 'square', vol: 0.1, lp: 2000 }),
  land: (c) => (
    tone(c, { f: 160, f2: 90, dur: 0.08, vol: 0.3 }),
    noise(c, { filter: 'lowpass', f: 800, dur: 0.05, vol: 0.15 })
  ),
};

/** 효과음을 낸다. 꺼져 있거나 화면이 가려져 있으면 아무것도 하지 않는다 */
export function play(cue: Cue): void {
  if (!soundOn() || document.hidden) return;
  const now = Date.now();
  if (now - (lastPlayed.get(cue) ?? 0) < MIN_GAP_MS) return;
  lastPlayed.set(cue, now);
  const c = engine();
  if (!c || c.state !== 'running') return;
  RECIPES[cue](c);
}
