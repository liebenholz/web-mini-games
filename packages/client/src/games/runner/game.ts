import { runner } from '@wmg/rules';
import { h, svg } from '../../dom.js';
import { icons } from '../../icons.js';
import type { RunnerPlayerView, RunnerSession, RunnerSnapshot } from './session.js';

/** 논리 크기. 캔버스는 2배 해상도로 그리고 CSS가 가로에 맞춘다 */
const W = 360;
const H = 190;
const GROUND = 150;
const SCALE = 2;
/** 캐릭터 몸통 크기 (룰의 PLAYER_W와 같은 가로) */
const BODY_H = 28;
const MAX_STEPS_PER_FRAME = 1500;
/** 이어서 달릴 수 있는 최대 지각(틱). 이보다 늦게 화면을 열면 이어서 달리지 않고 지켜본다 (RN-13) */
const LATE_JOIN_TICKS = 30;

const END_TEXT: Record<string, string> = {
  crash: '부딪혔어요',
  time: '끝까지 달렸어요',
  no_record: '기록을 못 받았어요',
};

const mmss = (ticks: number): string => {
  const s = Math.max(0, Math.ceil(ticks / runner.TICK_RATE));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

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

function readPalette(): Palette {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    sky: v('--surface', '#f7f6fc'),
    sun: v('--p5-bg', '#fff1bf'),
    cloud: v('--bg', '#ffffff'),
    hill: v('--p4-bg', '#dceeff'),
    ground: v('--surface-2', '#efedf8'),
    line: v('--line-strong', '#d3cfe5'),
    obsFill: v('--p3-bg', '#ffe5d6'),
    obsLine: v('--p3-fg', '#9c4314'),
    body: v('--accent', '#6a4df4'),
    feet: v('--accent-hover', '#5a3de6'),
    eye: '#ffffff',
    ink: v('--ink', '#1d1b2c'),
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

/**
 * 장애물 달리기 화면 (runner.md 7장, 시안 2026-11-30).
 * 달리기는 이 화면에서 룰의 RunnerSim으로 로컬 진행하고(고정 틱), 끝나면 입력 기록을 서버에 보낸다 (RN-11).
 * 점프: 화면 탭, 아래 버튼, Space·↑
 */
export function mountRunnerGame(root: HTMLElement, session: RunnerSession, onExit: () => void): () => void {
  let snap: RunnerSnapshot = session.snapshot;
  const palette = readPalette();
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let course: runner.Course | null = null;
  let courseSeed = -1;
  let sim: runner.RunnerSim | null = null;
  let inputs: number[] = [];
  let pressed = false;
  let sent = false;
  let lastProgressAt = 0;
  /** 이 화면에서 달리지 않는다 (관전, 또는 달리기가 한참 진행된 뒤에 열었다) */
  let observing = false;
  let raf = 0;
  let myScoreEl: HTMLElement | null = null;
  let myBarEl: HTMLElement | null = null;

  const exit = h('button', { class: 'btn btn-ghost back-link', type: 'button' }, svg(icons.back), '나가기');
  exit.addEventListener('click', () => {
    const running = snap.view.phase === 'RUNNING' && Boolean(sim && !sent);
    if (!running || confirm('게임에서 나갈까요? 이번 판은 기록 없이 끝나요.')) onExit();
  });
  const conn = h('span', { class: 'hint' });
  const room = h('span', { class: 'ud-count' });
  const bar = h('header', { class: 'statusbar ud-bar' }, exit, conn, room);

  const canvas = h('canvas', { class: 'rn-canvas', 'aria-hidden': 'true' });
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const ctx = canvas.getContext('2d');
  const timeEl = h('span', { 'data-testid': 'rn-time' });
  const scoreEl = h('b', { 'data-testid': 'rn-score' }, '0 m');
  const hud = h('div', { class: 'rn-hud' }, timeEl, scoreEl);
  const overlay = h('div', { class: 'rn-ov', hidden: true });
  const scene = h(
    'div',
    {
      class: 'rn-scene',
      'data-testid': 'rn-scene',
      role: 'img',
      'aria-label': '달리기 화면. 탭하면 점프해요',
    },
    canvas,
    hud,
    overlay,
  );
  const bars = h('div', { class: 'rn-bars', 'data-testid': 'rn-bars', 'aria-label': '진행 상황' });
  const jump = h('button', { class: 'rn-jump', type: 'button', 'data-testid': 'rn-jump' }, '점프');
  const note = h('p', { class: 'rn-note', role: 'status' });
  const play = h('div', { class: 'rn-play' }, scene, bars, jump, note);
  const result = h('div', { class: 'rn-result' });
  root.replaceChildren(h('div', { class: 'rn' }, bar, play, result));

  const me = (): RunnerPlayerView | undefined => snap.view.players.find((p) => p.id === snap.me);
  /**
   * 달리는 사람들. 좌석은 달리기가 시작될 때(RUNNING) 정해지므로, 시작 카운트다운(STARTING) 동안은
   * 관전자가 아닌 사람 모두를 보여 주고 색은 순서로 정한다
   */
  const seated = (): RunnerPlayerView[] =>
    snap.view.phase === 'STARTING'
      ? snap.view.players.filter((p) => !p.spectator)
      : snap.view.players.filter((p) => p.seat >= 0).sort((a, b) => a.seat - b.seat);
  const slot = (p: RunnerPlayerView): number => {
    const i = p.seat >= 0 ? p.seat : seated().indexOf(p);
    return (Math.max(0, i) % 6) + 1;
  };

  // ───── 입력 ─────

  function press(): void {
    if (observing || sent || !sim) return;
    pressed = true;
    jump.classList.add('down');
    window.setTimeout(() => jump.classList.remove('down'), 90);
  }
  const onPointer = (e: PointerEvent): void => {
    e.preventDefault();
    press();
  };
  scene.addEventListener('pointerdown', onPointer);
  jump.addEventListener('pointerdown', onPointer);
  const onKey = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
      press();
      e.preventDefault();
    }
  };
  document.addEventListener('keydown', onKey);

  // ───── 진행 ─────

  /** 시드와 시작 시각이 정해지면 달리기를 준비한다 */
  function ensureSim(): void {
    const v = snap.view;
    if (!(v.seed > 0 || v.startAt > 0) || v.phase === 'WAITING' || v.phase === 'GAME_OVER') return;
    if (courseSeed === v.seed && course) return;
    courseSeed = v.seed;
    course = new runner.Course(v.seed);
    sim = null;
    inputs = [];
    sent = false;
    pressed = false;
    const m = me();
    const late = (session.serverNow() - v.startAt) / (v.tickMs || runner.TICK_MS) > LATE_JOIN_TICKS;
    observing = !m || m.spectator || (v.phase !== 'STARTING' && m.seat < 0) || late || m.finished;
    if (!observing) sim = new runner.RunnerSim(course);
  }

  function advance(now: number): void {
    const v = snap.view;
    if (!sim || observing || sent || v.tickMs <= 0) return;
    const target = Math.min(v.limitTicks, Math.floor((now - v.startAt) / v.tickMs));
    let steps = 0;
    while (sim.tick < target && !sim.crashed && steps < MAX_STEPS_PER_FRAME) {
      const t = sim.tick;
      const jumpNow = pressed;
      pressed = false;
      if (jumpNow) inputs.push(t);
      sim.step(jumpNow);
      steps += 1;
    }
    if (sim.crashed || sim.tick >= v.limitTicks) {
      sent = true;
      session.send('finish', { inputs, endTick: sim.crashed ? sim.crashTick : v.limitTicks });
      return;
    }
    // RN-14: 표시용 진행 (1초에 한 번, 시간 배율을 따른다)
    const every = v.tickMs * runner.TICK_RATE;
    if (now - lastProgressAt >= every && sim.tick > 0) {
      lastProgressAt = now;
      session.send('progress', { score: runner.scoreAtTick(sim.tick) });
    }
  }

  // ───── 그리기 ─────

  function drawScene(dist: number, tick: number, crashed: boolean, height: number): void {
    if (!ctx) return;
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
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
    if (course) {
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

  function frame(): void {
    const v = snap.view;
    const now = session.serverNow();
    ensureSim();
    advance(now);
    const tickMs = v.tickMs || runner.TICK_MS;
    const live = Boolean(sim) && !observing;
    let dist = 0;
    let tick = 0;
    let height = 0;
    let crashed = false;
    let score = 0;
    if (sim && live) {
      tick = sim.tick;
      crashed = sim.crashed;
      height = sim.height;
      const base = runner.distMilliAt(sim.crashed ? sim.crashTick : sim.tick) / 1000;
      const frac =
        sim.crashed || now < v.startAt ? 0 : Math.min(1, Math.max(0, (now - v.startAt) / tickMs - sim.tick));
      dist = base + (frac * runner.speedAt(sim.tick)) / 1000;
      score = runner.scoreAtTick(sim.crashed ? sim.crashTick : sim.tick);
    } else if (v.phase === 'RUNNING' || v.phase === 'GAME_OVER') {
      score = me()?.score ?? 0;
    }
    drawScene(dist, tick, crashed, height);
    const left = live ? v.limitTicks - tick : v.limitTicks;
    timeEl.textContent = v.limitTicks > 0 ? `남은 시간 ${mmss(left)}` : '';
    const scoreText = `${score} m`;
    if (scoreEl.textContent !== scoreText) scoreEl.textContent = scoreText;
    paintOverlay(now);
    if (live && myScoreEl && !me()?.finished) {
      if (myScoreEl.textContent !== scoreText) myScoreEl.textContent = scoreText;
      if (myBarEl) myBarEl.style.width = `${barWidth(score)}%`;
    }
    raf = requestAnimationFrame(frame);
  }

  function barWidth(score: number): number {
    const cap = Math.max(1, runner.scoreAtTick(snap.view.limitTicks));
    return Math.min(100, Math.round((score / cap) * 100));
  }

  function paintOverlay(now: number): void {
    const v = snap.view;
    const m = me();
    if (v.phase === 'STARTING' || (v.phase === 'RUNNING' && now < v.startAt)) {
      const sec = Math.max(1, Math.ceil((v.startAt - now) / 1000));
      overlay.hidden = false;
      overlay.className = 'rn-ov';
      overlay.dataset.testid = 'rn-countdown';
      overlay.setAttribute('data-testid', 'rn-countdown');
      overlay.textContent = String(sec);
      return;
    }
    if (v.phase === 'RUNNING' && (sent || m?.finished) && !observing) {
      const score = m?.finished
        ? m.score
        : sim
          ? runner.scoreAtTick(sim.crashed ? sim.crashTick : sim.tick)
          : 0;
      overlay.hidden = false;
      overlay.className = 'rn-ov end';
      overlay.setAttribute('data-testid', 'rn-end');
      const text = h('div', {}, `끝났어요 · ${score} m`, h('small', {}, '다른 사람이 끝날 때까지 기다려요'));
      if (overlay.firstElementChild?.textContent !== text.textContent) overlay.replaceChildren(text);
      return;
    }
    overlay.hidden = true;
  }

  // ───── 상태에 따른 화면 ─────

  function barsView(): void {
    const rows = seated().map((p) => {
      const isMe = p.id === snap.me;
      const local = isMe && sim && !observing && !p.finished;
      const score = local ? runner.scoreAtTick(sim?.crashed ? sim.crashTick : (sim?.tick ?? 0)) : p.score;
      const state = p.finished
        ? p.reason === 'no_record'
          ? p.replaced
            ? '나감'
            : '기록 없음'
          : '끝'
        : p.isBot && !p.finished
          ? ''
          : !p.connected
            ? '끊김'
            : '';
      const scoreNode = h('span', { class: 'sc' }, `${score} m`);
      const fill = h('i', { style: `width:${barWidth(score)}%;color:var(--p${slot(p)}-fg)` });
      if (isMe) {
        myScoreEl = scoreNode;
        myBarEl = fill;
      }
      return h(
        'div',
        {
          class: `rn-bar${p.finished ? ' done' : ''}${isMe ? ' me' : ''}`,
          'data-testid': `rn-bar-${p.seat}`,
          'aria-label': `${p.nickname}, ${score}미터${p.finished ? ', 끝남' : ''}`,
        },
        h(
          'span',
          { class: `avatar tone-${slot(p)}`, 'aria-hidden': 'true' },
          isMe ? '나' : ([...p.nickname][0] ?? ''),
        ),
        h('span', { class: 'nm' }, p.nickname, state ? h('em', {}, state) : null),
        h('span', { class: 'tr' }, fill),
        scoreNode,
      );
    });
    myScoreEl = null;
    myBarEl = null;
    bars.replaceChildren(...rows);
    // 위에서 만든 내 줄 참조를 다시 잡는다 (replaceChildren 이후에도 같은 노드다)
    const mine = rows.find((r) => r.classList.contains('me'));
    if (mine) {
      myScoreEl = mine.querySelector<HTMLElement>('.sc');
      myBarEl = mine.querySelector<HTMLElement>('.tr i');
    }
  }

  function controls(): void {
    const v = snap.view;
    const m = me();
    const playing = !observing && Boolean(sim) && !sent && !m?.finished && v.phase !== 'GAME_OVER';
    jump.disabled = !playing;
    jump.hidden = observing || !m;
    scene.classList.toggle('watching', observing);
    if (observing && v.phase !== 'GAME_OVER') {
      note.textContent =
        m && m.seat >= 0 && !m.spectator
          ? '이번 판은 이 화면에서 이어서 달릴 수 없어요. 막대로 지켜보세요'
          : '지켜보는 중이에요. 막대로 진행을 볼 수 있어요';
    } else note.textContent = '';
  }

  function resultView(): HTMLElement {
    const v = snap.view;
    const ranked = [...seated()].sort((a, b) => a.rank - b.rank || a.seat - b.seat);
    const again = h('button', { class: 'btn btn-primary', type: 'button' }, '다시 달리기');
    again.addEventListener('click', () => session.send('rematch', {}));
    const leave = h('button', { class: 'btn', type: 'button' }, '나가기');
    leave.addEventListener('click', onExit);
    const mine = me();
    return h(
      'div',
      { class: 'rn-res', 'data-testid': 'result' },
      h('h2', {}, '결과'),
      h(
        'ol',
        { class: 'rn-rank' },
        ...ranked.map((p) =>
          h(
            'li',
            { class: `rn-rk${p.rank === 1 ? ' first' : ''}`, 'data-testid': `rn-rank-${p.rank}` },
            h('span', { class: 'n' }, String(p.rank)),
            h(
              'span',
              { class: `avatar tone-${slot(p)}`, 'aria-hidden': 'true' },
              p.id === snap.me ? '나' : ([...p.nickname][0] ?? ''),
            ),
            h('span', { class: 'who' }, h('b', {}, p.nickname), h('small', {}, END_TEXT[p.reason] ?? '')),
            h('span', { class: 'sc' }, `${p.score} m`),
          ),
        ),
      ),
      h('div', { class: 'result-actions' }, leave, mine && mine.seat >= 0 ? again : null),
      h('p', { class: 'ud-sum' }, `제한 시간 ${v.options.limitSeconds}초 · 같은 점수는 공동 순위예요`),
    );
  }

  function paint(): void {
    const v = snap.view;
    conn.replaceChildren(snap.connection === 'online' ? '' : svg(icons.offline));
    room.textContent = v.phase === 'GAME_OVER' ? '결과' : '달리는 중';
    ensureSim();
    if (v.phase === 'GAME_OVER') {
      play.hidden = true;
      result.hidden = false;
      result.replaceChildren(resultView());
      return;
    }
    play.hidden = false;
    result.hidden = true;
    barsView();
    controls();
  }

  const off = session.subscribe((s) => {
    snap = s;
    paint();
  });
  raf = requestAnimationFrame(frame);

  return () => {
    off();
    cancelAnimationFrame(raf);
    document.removeEventListener('keydown', onKey);
    scene.removeEventListener('pointerdown', onPointer);
    jump.removeEventListener('pointerdown', onPointer);
  };
}
