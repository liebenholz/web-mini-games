import { tower } from '@wmg/rules';
import type { ChallengeAdapter, ChallengeFrame, ChallengeRun, Tokens } from '../challenge/game.js';
import { t } from '../../i18n/t.js';
import { play } from '../../sfx.js';

/** 논리 크기 (360 × 260). 한 층의 높이(2px 틈 포함)와 탑 맨 위 층의 화면 위치 */
const W = 360;
const H = 260;
const FH = 22;
const TOP_Y = 120;
/** 움직이는 블록은 맨 위 층 위쪽에 떠 있다 */
const MOVING_Y = TOP_Y - FH - 8;
/** 잘린 조각과 빗나간 블록이 떨어지는 시간, 완벽 연출 시간 */
const FALL_MS = 500;
const PERFECT_TICKS = 30;

interface Palette {
  sky: string;
  sun: string;
  cloud: string;
  guide: string;
  base: string;
  baseLine: string;
  accent: string;
  tones: readonly { bg: string; fg: string }[];
}

function paletteOf(t: Tokens): Palette {
  return {
    sky: t.surface ?? '#f7f6fc',
    sun: t['p5-bg'] ?? '#fff1bf',
    cloud: t.bg ?? '#ffffff',
    guide: t['line-strong'] ?? '#d3cfe5',
    base: t['surface-2'] ?? '#efedf8',
    baseLine: t['line-strong'] ?? '#d3cfe5',
    accent: t.accent ?? '#6a4df4',
    tones: [1, 2, 3, 4, 5, 6].map((i) => ({
      bg: t[`p${i}-bg`] ?? '#ebe5ff',
      fg: t[`p${i}-fg`] ?? '#5434d6',
    })),
  };
}

/** 5개 층마다 파스텔 6색이 바뀐다 (tower.md 7장). 1~5층 첫째 색, 6~10층 둘째 색 … */
function toneOf(p: Palette, floor: number): { bg: string; fg: string } {
  return p.tones[Math.floor((floor - 1) / 5) % 6] ?? { bg: '#ebe5ff', fg: '#5434d6' };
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

/** 블록 하나 (밀리 유닛을 유닛으로 바꿔 그린다) */
function drawBlock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  tone: { bg: string; fg: string },
): void {
  ctx.fillStyle = tone.bg;
  ctx.strokeStyle = tone.fg;
  ctx.lineWidth = 2;
  roundRect(ctx, x + 1, y + 1, Math.max(2, w - 2), FH - 4, 5);
  ctx.fill();
  ctx.stroke();
}

/** 탑 쌓기 한 판: 룰의 TowerSim을 진행하고 그린다 (tower.md 7장) */
class TowerRun implements ChallengeRun {
  readonly #sim: tower.TowerSim;
  readonly #palette: Palette;
  /** 빗나간 블록이 떨어지기 시작한 시각 (실패는 틱이 멈추므로 실제 시간으로 연출한다) */
  #failAt = 0;

  constructor(seed: number, tokens: Tokens) {
    this.#sim = new tower.TowerSim(new tower.TowerCourse(seed));
    this.#palette = paletteOf(tokens);
  }

  get tick(): number {
    return this.#sim.tick;
  }

  get failed(): boolean {
    return this.#sim.failed;
  }

  get failTick(): number {
    return this.#sim.failTick;
  }

  step(pressed: boolean): void {
    const before = this.#sim.lastDrop;
    this.#sim.step(pressed);
    const drop = this.#sim.lastDrop;
    // 블록을 놓은 틱에만 소리: 빗나가면 무너지는 소리, 아니면 쌓는 소리 (완벽은 한 번 더 맑은 소리)
    if (drop && drop !== before) {
      if (drop.kind === 'miss') play('collapse');
      else {
        play('stack');
        if (drop.kind === 'perfect') play('score');
      }
    }
  }

  score(): number {
    return this.#sim.floors;
  }

  draw(ctx: CanvasRenderingContext2D, frame: ChallengeFrame): void {
    const sim = this.#sim;
    const p = this.#palette;
    const u = (milli: number) => milli / tower.UNIT;
    ctx.fillStyle = p.sky;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = p.sun;
    ctx.beginPath();
    ctx.arc(306, 44, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = p.cloud;
    ctx.beginPath();
    ctx.ellipse(80, 40, 26, 9, 0, 0, Math.PI * 2);
    ctx.ellipse(98, 34, 16, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    const drop = sim.lastDrop;
    const sinceDrop = drop ? sim.tick - drop.tick + frame.frac : Infinity;
    // 새 층이 놓이면 탑이 한 층만큼 아래로 내려온다 (카메라가 따라간다). 움직임 줄이기면 바로 맞춘다
    const settle =
      drop && drop.kind !== 'miss' && !frame.reduceMotion ? Math.min(1, sinceDrop / tower.SPAWN_DELAY) : 1;
    const shift = FH * (1 - settle);
    const topY = TOP_Y - shift;

    // 안내선: 아래 층 양쪽 끝을 위로 이은 점선 (모양 안내일 뿐 룰에는 영향 없다)
    ctx.strokeStyle = p.guide;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 5]);
    for (const x of [u(sim.topX), u(sim.topX + sim.topW)]) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, TOP_Y);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // 탑: 맨 위 층부터 아래로 (화면 아래로 벗어나면 그리지 않는다)
    const n = sim.floors;
    for (let j = n; j >= 0; j -= 1) {
      const y = topY + (n - j) * FH;
      if (y > H) break;
      if (j === 0) {
        ctx.fillStyle = p.base;
        ctx.strokeStyle = p.baseLine;
        ctx.lineWidth = 2;
        roundRect(ctx, u(tower.BASE_X * tower.UNIT) + 1, y + 1, tower.BASE_W - 2, FH - 4, 5);
        ctx.fill();
        ctx.stroke();
        continue;
      }
      const f = sim.history[j - 1];
      if (!f) continue;
      const tone = toneOf(p, j);
      const x = u(f.x);
      const w = u(f.w);
      const isTop = j === n;
      if (isTop && drop?.kind === 'perfect' && sinceDrop < PERFECT_TICKS) {
        // 완벽: 층이 살짝 커졌다 돌아오고 "완벽!"이 나온다 (깜빡임 없음)
        const k = sinceDrop / PERFECT_TICKS;
        const scale = frame.reduceMotion ? 1 : 1 + 0.05 * Math.sin(Math.PI * Math.min(1, k * 2));
        ctx.save();
        ctx.translate(x + w / 2, y + FH / 2);
        ctx.scale(scale, scale);
        ctx.translate(-(x + w / 2), -(y + FH / 2));
        drawBlock(ctx, x, y, w, tone);
        ctx.restore();
        ctx.globalAlpha = 0.55 * (1 - k);
        ctx.strokeStyle = p.accent;
        ctx.lineWidth = 2;
        roundRect(ctx, x - 3, y - 2, w + 6, FH + 2, 8);
        ctx.stroke();
        ctx.globalAlpha = 1 - k * k;
        ctx.fillStyle = p.accent;
        ctx.font = '800 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(t('tower.run.01'), x + w / 2, y - 12);
        ctx.globalAlpha = 1;
      } else {
        drawBlock(ctx, x, y, w, tone);
      }
    }

    // 잘려 나간 조각: 아래로 떨어지며 옅어진다
    if (
      drop?.kind === 'trim' &&
      drop.cutW > 0 &&
      sinceDrop < FALL_MS / tower.TICK_MS &&
      !frame.reduceMotion
    ) {
      const age = sinceDrop / (FALL_MS / tower.TICK_MS);
      const w = u(drop.cutW);
      const cx = u(drop.cutX) + w / 2;
      ctx.save();
      ctx.globalAlpha = 0.6 * (1 - age);
      ctx.translate(cx, topY + FH / 2 + age * 70);
      ctx.rotate(age * 0.3 * (drop.cutX < sim.topX ? -1 : 1));
      drawBlock(ctx, -w / 2, -FH / 2, w, toneOf(p, Math.max(1, n)));
      ctx.restore();
    }

    if (sim.failed) {
      // 빗나간 블록이 통째로 떨어진다 (틱이 멈췄으므로 실제 시간으로 연출한다)
      if (this.#failAt === 0) this.#failAt = performance.now();
      const age = frame.reduceMotion ? 1 : Math.min(1, (performance.now() - this.#failAt) / FALL_MS);
      if (drop && age < 1) {
        ctx.globalAlpha = 0.6 * (1 - age);
        drawBlock(ctx, u(drop.x), MOVING_Y + age * 120, u(drop.w), toneOf(p, n + 1));
        ctx.globalAlpha = 1;
      }
      return;
    }

    // 움직이는 블록 (출발 전에는 옅게 서 있다). 잔상으로 움직이는 방향을 알려 준다
    const x0 = sim.blockX(sim.tick);
    const x1 = sim.blockX(sim.tick + 1);
    const waiting = sim.tick < sim.spawnTick;
    const smooth =
      Math.abs(x1 - x0) <= 2 * tower.SPEED_MAX * tower.PEAK_FACTOR ? x0 + (x1 - x0) * frame.frac : x0;
    const mx = u(waiting ? x0 : smooth);
    const mw = u(sim.topW);
    const tone = toneOf(p, sim.floorNo);
    if (!waiting && !frame.reduceMotion) {
      const dir = Math.sign(x1 - x0);
      if (dir !== 0) {
        ctx.globalAlpha = 0.14;
        drawBlock(ctx, mx - dir * 52, MOVING_Y, mw, tone);
        ctx.globalAlpha = 0.3;
        drawBlock(ctx, mx - dir * 26, MOVING_Y, mw, tone);
      }
    }
    ctx.globalAlpha = waiting ? 0.35 : 1;
    drawBlock(ctx, mx, MOVING_Y, mw, tone);
    ctx.globalAlpha = 1;
  }
}

/** 탑 쌓기가 정하는 것: 화면 크기, 문구, 진행 (docs/specs/tower.md) */
export const towerAdapter: ChallengeAdapter = {
  rulesVersion: tower.TOWER_RULES_VERSION,
  canvas: { width: W, height: H },
  get sceneLabel() {
    return t('tower.adapter.scene');
  },
  get action() {
    return t('tower.adapter.action');
  },
  get again() {
    return t('tower.adapter.again');
  },
  unit: (score) => t('tower.adapter.unit', { score }),
  /** 막대는 50층에서 가득 찬다 (tower.md 7장) */
  barCap: () => 50,
  endText: {
    get miss() {
      return t('tower.end.miss');
    },
    get time() {
      return t('tower.end.time');
    },
    get no_record() {
      return t('tower.end.noRecord');
    },
  },
  createRun: (seed, tokens) => new TowerRun(seed, tokens),
};
