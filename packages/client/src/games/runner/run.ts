import { runner } from '@wmg/rules';
import type { ChallengeAdapter, ChallengeFrame, ChallengeRun, Tokens } from '../challenge/game.js';
import { t } from '../../i18n/t.js';
import { play } from '../../sfx.js';

/** 논리 크기 (360 × 190). 지면 높이와 캐릭터 몸통 높이 */
const W = 360;
const H = 190;
const GROUND = 150;
const BODY_H = 28;

interface Palette {
  sky: string;
  sun: string;
  cloud: string;
  hill: string;
  ground: string;
  line: string;
  obsFill: string;
  obsLine: string;
  body: string;
  feet: string;
  eye: string;
  ink: string;
}

function paletteOf(t: Tokens): Palette {
  return {
    sky: t.surface ?? '#f7f6fc',
    sun: t['p5-bg'] ?? '#fff1bf',
    cloud: t.bg ?? '#ffffff',
    hill: t['p4-bg'] ?? '#dceeff',
    ground: t['surface-2'] ?? '#efedf8',
    line: t['line-strong'] ?? '#d3cfe5',
    obsFill: t['p3-bg'] ?? '#ffe5d6',
    obsLine: t['p3-fg'] ?? '#9c4314',
    body: t.accent ?? '#6a4df4',
    feet: t['accent-hover'] ?? '#5a3de6',
    eye: '#ffffff',
    ink: t.ink ?? '#1d1b2c',
  };
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawScene(
  ctx: CanvasRenderingContext2D,
  course: runner.Course,
  palette: Palette,
  reduceMotion: boolean,
  dist: number,
  tick: number,
  crashed: boolean,
  height: number,
): void {
  ctx.fillStyle = palette.sky;
  ctx.fillRect(0, 0, W, H);
  const drift = reduceMotion ? 0 : dist;
  // 해와 구름
  ctx.fillStyle = palette.sun;
  ctx.beginPath();
  ctx.arc(300, 46, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = palette.cloud;
  for (const [cx, cy, rw] of [
    [90, 40, 26],
    [250, 62, 20],
    [420, 34, 24],
  ] as const) {
    const x = ((((cx - drift * 0.05) % 540) + 540) % 540) - 60;
    ctx.beginPath();
    ctx.ellipse(x, cy, rw, 9, 0, 0, Math.PI * 2);
    ctx.ellipse(x + 16, cy - 6, rw * 0.6, 8, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // 먼 언덕
  ctx.fillStyle = palette.hill;
  const hillX = -(((drift * 0.2) % 240) + 240) % 240;
  for (let i = 0; i < 4; i += 1) {
    const x0 = hillX + i * 240;
    ctx.beginPath();
    ctx.moveTo(x0, GROUND);
    ctx.lineTo(x0, GROUND - 28);
    ctx.quadraticCurveTo(x0 + 60, GROUND - 56, x0 + 120, GROUND - 30);
    ctx.quadraticCurveTo(x0 + 180, GROUND - 6, x0 + 240, GROUND - 28);
    ctx.lineTo(x0 + 240, GROUND);
    ctx.closePath();
    ctx.fill();
  }
  // 땅
  ctx.fillStyle = palette.ground;
  ctx.fillRect(0, GROUND, W, H - GROUND);
  ctx.strokeStyle = palette.line;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, GROUND);
  ctx.lineTo(W, GROUND);
  ctx.stroke();
  const dashOffset = reduceMotion ? 0 : (dist * 1) % 90;
  for (let i = -1; i < 5; i += 1) {
    const x = i * 90 + 20 - dashOffset;
    const y = GROUND + 16 + ((i + 5) % 3) * 8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 10 + ((i + 5) % 2) * 6, y);
    ctx.stroke();
  }
  // 장애물
  {
    ctx.fillStyle = palette.obsFill;
    ctx.strokeStyle = palette.obsLine;
    ctx.lineWidth = 2;
    for (const o of course.range(dist - 8, dist + W + 8)) {
      roundRect(ctx, o.x - dist, GROUND - o.h, o.w, o.h, 6);
      ctx.fill();
      ctx.stroke();
    }
  }
  // 캐릭터 (RN-05 상자는 보이는 모양보다 작다)
  const px = runner.PLAYER_X;
  const py = GROUND - BODY_H - height;
  ctx.globalAlpha = crashed ? 0.55 : 1;
  const step = !crashed && height === 0 && Math.floor(tick / 6) % 2 === 0 ? 2 : 0;
  ctx.fillStyle = palette.feet;
  roundRect(ctx, px + 4, py + BODY_H - 2, 8, 6 - step / 2, 3);
  ctx.fill();
  roundRect(ctx, px + 15, py + BODY_H - 2, 8, 6 + step / 2 - 1, 3);
  ctx.fill();
  ctx.fillStyle = palette.body;
  roundRect(ctx, px, py, runner.PLAYER_W, BODY_H, 10);
  ctx.fill();
  ctx.fillStyle = palette.eye;
  ctx.beginPath();
  ctx.arc(px + 19, py + 11, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = palette.ink;
  ctx.beginPath();
  ctx.arc(px + 20, py + 11.3, 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

/** 러너의 달리기 한 판: 룰의 RunnerSim을 진행하고 그린다 (runner.md 7장) */
class RunnerRun implements ChallengeRun {
  readonly #sim: runner.RunnerSim;
  readonly #course: runner.Course;
  readonly #palette: Palette;

  constructor(seed: number, tokens: Tokens) {
    this.#course = new runner.Course(seed);
    this.#sim = new runner.RunnerSim(this.#course);
    this.#palette = paletteOf(tokens);
  }

  get tick(): number {
    return this.#sim.tick;
  }

  get failed(): boolean {
    return this.#sim.crashed;
  }

  get failTick(): number {
    return this.#sim.crashTick;
  }

  step(pressed: boolean): void {
    const sim = this.#sim;
    const airBefore = sim.height > 0;
    const crashedBefore = sim.crashed;
    sim.step(pressed);
    // 땅을 떠난 틱엔 점프, 내려앉은 틱엔 착지, 부딪힌 틱엔 무너지는 소리
    if (!crashedBefore && sim.crashed) play('collapse');
    else if (!airBefore && sim.height > 0) play('jump');
    else if (airBefore && sim.height <= 0) play('land');
  }

  score(): number {
    return runner.scoreAtTick(this.#sim.crashed ? this.#sim.crashTick : this.#sim.tick);
  }

  draw(ctx: CanvasRenderingContext2D, frame: ChallengeFrame): void {
    const sim = this.#sim;
    const base = runner.distMilliAt(sim.crashed ? sim.crashTick : sim.tick) / 1000;
    const dist = base + (frame.frac * runner.speedAt(sim.tick)) / 1000;
    drawScene(ctx, this.#course, this.#palette, frame.reduceMotion, dist, sim.tick, sim.crashed, sim.height);
  }
}

/** 러너가 정하는 것: 화면 크기, 문구, 진행 (docs/specs/runner.md) */
export const runnerAdapter: ChallengeAdapter = {
  rulesVersion: runner.RUNNER_RULES_VERSION,
  canvas: { width: W, height: H },
  get sceneLabel() {
    return t('runner.adapter.scene');
  },
  get action() {
    return t('runner.adapter.action');
  },
  get again() {
    return t('runner.adapter.again');
  },
  unit: (score) => `${score} m`,
  barCap: (limitTicks) => Math.max(1, runner.scoreAtTick(limitTicks)),
  endText: {
    get crash() {
      return t('runner.end.crash');
    },
    get time() {
      return t('runner.end.time');
    },
    get no_record() {
      return t('runner.end.noRecord');
    },
  },
  createRun: (seed, tokens) => new RunnerRun(seed, tokens),
};
