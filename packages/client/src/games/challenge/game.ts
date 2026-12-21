import { challenge } from '@wmg/rules';
import { h, svg } from '../../dom.js';
import { icons } from '../../icons.js';
import type { ChallengePlayerView, ChallengeSession, ChallengeSnapshot } from './session.js';
import { initialOf, playerName } from '../../i18n/names.js';
import { t } from '../../i18n/t.js';
import { reduceMotion as reduceMotionPref } from '../../prefs.js';

/** 진행 표시 메시지의 최소 간격 (ms) */
const MIN_PROGRESS_GAP_MS = 250;

/** 캔버스 해상도 배율. 논리 크기를 2배로 그리고 CSS가 가로에 맞춘다 */
const SCALE = 2;
const MAX_STEPS_PER_FRAME = 1500;
/** 이어서 진행할 수 있는 최대 지각(틱). 이보다 늦게 화면을 열면 이어서 하지 않고 지켜본다 (RN-13) */
const LATE_JOIN_TICKS = 30;

/** 캔버스에 그릴 색. CSS 토큰(tokens.css)에서 한 번 읽는다 (색은 토큰에서만 정한다) */
const nm = (p: { nickname: string; isBot?: boolean } | undefined | null): string =>
  p ? playerName({ nickname: p.nickname, isBot: p.isBot ?? false }) : '';

export type Tokens = Readonly<Record<string, string>>;
const TOKEN_NAMES = [
  'bg',
  'surface',
  'surface-2',
  'line-strong',
  'ink',
  'accent',
  'accent-hover',
  'p1-bg',
  'p1-fg',
  'p2-bg',
  'p2-fg',
  'p3-bg',
  'p3-fg',
  'p4-bg',
  'p4-fg',
  'p5-bg',
  'p5-fg',
  'p6-bg',
  'p6-fg',
] as const;
const TOKEN_FALLBACK: Record<string, string> = {
  bg: '#ffffff',
  surface: '#f7f6fc',
  'surface-2': '#efedf8',
  'line-strong': '#d3cfe5',
  ink: '#1d1b2c',
  accent: '#6a4df4',
  'accent-hover': '#5a3de6',
  'p3-bg': '#ffe5d6',
  'p3-fg': '#9c4314',
  'p4-bg': '#dceeff',
  'p5-bg': '#fff1bf',
};

function readTokens(): Tokens {
  const css = getComputedStyle(document.documentElement);
  const out: Record<string, string> = {};
  for (const name of TOKEN_NAMES)
    out[name] = css.getPropertyValue(`--${name}`).trim() || TOKEN_FALLBACK[name] || '#888888';
  return out;
}

/** 한 틱 사이의 그리기 정보 */
export interface ChallengeFrame {
  /** 다음 틱까지 얼마나 갔는지 (0~1). 부드럽게 그리려고만 쓴다 */
  readonly frac: number;
  readonly reduceMotion: boolean;
}

/**
 * 한 사람의 진행 (러너의 달리기, 탑 쌓기의 쌓기). 룰의 시뮬레이션을 틱마다 한 번 진행하고 그린다.
 * 서버가 같은 룰로 다시 돌리므로 점수는 여기서 정하지 않고 보여 주기만 한다 (원칙 1, 2).
 */
export interface ChallengeRun {
  /** 지금까지 끝낸 틱 수 */
  readonly tick: number;
  /** 실패로 끝났다 (러너 부딪힘, 탑 쌓기 빗나감) */
  readonly failed: boolean;
  /** 실패한 틱 (failed일 때) */
  readonly failTick: number;
  step(pressed: boolean): void;
  /** 지금까지의 점수. 실패했으면 실패한 틱까지 */
  score(): number;
  draw(ctx: CanvasRenderingContext2D, frame: ChallengeFrame): void;
}

/** 게임마다 다른 것: 진행, 그리기, 문구 */
export interface ChallengeAdapter {
  /** 논리 캔버스 크기 */
  readonly canvas: { readonly width: number; readonly height: number };
  /** 클라이언트가 아는 규칙 버전. 서버가 알린 버전과 다르면(배포 시차) 점수가 다르게 확정될 수 있다고 안내한다 */
  readonly rulesVersion: number;
  /** 화면 설명 (스크린 리더) */
  readonly sceneLabel: string;
  /** 조작 버튼 글자 (점프, 놓기) */
  readonly action: string;
  /** 결과 화면의 다시 하기 버튼 글자 (다시 달리기, 다시 쌓기) */
  readonly again: string;
  /** 점수 글자 (123 m, 12층) */
  readonly unit: (score: number) => string;
  /** 진행 막대가 가득 차는 점수 */
  readonly barCap: (limitTicks: number) => number;
  /** 끝난 이유(time, no_record 포함) → 결과 화면 문구 */
  readonly endText: Readonly<Record<string, string>>;
  readonly createRun: (seed: number, tokens: Tokens) => ChallengeRun;
}

/** 서버와 규칙 버전이 다를 때 안내 (서버 업데이트 중) */
const mismatchText = (): string => t('challenge.mismatch');

const mmss = (ticks: number): string => {
  const s = Math.max(0, Math.ceil(ticks / challenge.TICK_RATE));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/**
 * 챌린지 게임 화면 틀 (runner.md 7장, tower.md 7장). 위쪽에 게임 화면(캔버스), 아래쪽에 모두의 진행 막대와 조작 버튼.
 * 같은 시드의 한 판을 이 화면에서 고정 틱으로 로컬 진행하고, 끝나면 입력 기록을 서버에 보낸다 (RN-11).
 * 조작: 화면 탭, 아래 버튼, Space·↑
 */
export function mountChallengeGame(
  root: HTMLElement,
  session: ChallengeSession,
  onExit: () => void,
  adapter: ChallengeAdapter,
): () => void {
  let snap: ChallengeSnapshot = session.snapshot;
  const tokens = readTokens();
  const reduceMotion = reduceMotionPref();
  const { width: W, height: H } = adapter.canvas;

  let courseSeed = -1;
  let run: ChallengeRun | null = null;
  let inputs: number[] = [];
  let pressed = false;
  let sent = false;
  let lastProgressAt = 0;
  /** 이 화면에서 진행하지 않는다 (관전, 또는 판이 한참 진행된 뒤에 열었다) */
  let observing = false;
  let raf = 0;
  let myScoreEl: HTMLElement | null = null;
  let myBarEl: HTMLElement | null = null;

  const exit = h(
    'button',
    { class: 'btn btn-ghost back-link', type: 'button' },
    svg(icons.back),
    t('waiting.leave'),
  );
  exit.addEventListener('click', () => {
    const running = snap.view.phase === 'RUNNING' && Boolean(run && !sent);
    if (!running || confirm(t('challenge.game.01'))) onExit();
  });
  const conn = h('span', { class: 'hint' });
  const room = h('span', { class: 'ud-count' });
  const bar = h('header', { class: 'statusbar ud-bar' }, exit, conn, room);

  const canvas = h('canvas', { class: 'ch-canvas', 'aria-hidden': 'true' });
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  canvas.style.aspectRatio = `${W} / ${H}`;
  const ctx = canvas.getContext('2d');
  const timeEl = h('span', { 'data-testid': 'ch-time' });
  const scoreEl = h('b', { 'data-testid': 'ch-score' }, adapter.unit(0));
  const hud = h('div', { class: 'ch-hud' }, timeEl, scoreEl);
  const overlay = h('div', { class: 'ch-ov', hidden: true });
  const scene = h(
    'div',
    { class: 'ch-scene', 'data-testid': 'ch-scene', role: 'img', 'aria-label': adapter.sceneLabel },
    canvas,
    hud,
    overlay,
  );
  const bars = h('div', { class: 'ch-bars', 'data-testid': 'ch-bars', 'aria-label': t('challenge.game.02') });
  const action = h(
    'button',
    { class: 'ch-action', type: 'button', 'data-testid': 'ch-action' },
    adapter.action,
  );
  const note = h('p', { class: 'ch-note', role: 'status' });
  const play = h('div', { class: 'ch-play' }, scene, bars, action, note);
  const result = h('div', { class: 'ch-result' });
  root.replaceChildren(h('div', { class: 'ch' }, bar, play, result));

  /** 배포 시차: 서버와 규칙 버전이 다르면 서버가 확정하는 점수가 화면과 다를 수 있다 */
  const rulesMismatch = (): boolean => snap.serverRules !== null && snap.serverRules !== adapter.rulesVersion;
  const me = (): ChallengePlayerView | undefined => snap.view.players.find((p) => p.id === snap.me);
  /**
   * 참가한 사람들. 좌석은 진행이 시작될 때(RUNNING) 정해지므로, 시작 카운트다운(STARTING) 동안은
   * 관전자가 아닌 사람 모두를 보여 주고 색은 순서로 정한다
   */
  const seated = (): ChallengePlayerView[] =>
    snap.view.phase === 'STARTING'
      ? snap.view.players.filter((p) => !p.spectator)
      : snap.view.players.filter((p) => p.seat >= 0).sort((a, b) => a.seat - b.seat);
  const slot = (p: ChallengePlayerView): number => {
    const i = p.seat >= 0 ? p.seat : seated().indexOf(p);
    return (Math.max(0, i) % 6) + 1;
  };

  // ───── 입력 ─────

  function press(): void {
    if (observing || sent || !run) return;
    pressed = true;
    action.classList.add('down');
    window.setTimeout(() => action.classList.remove('down'), 90);
  }
  const onPointer = (e: PointerEvent): void => {
    e.preventDefault();
    press();
  };
  scene.addEventListener('pointerdown', onPointer);
  action.addEventListener('pointerdown', onPointer);
  const onKey = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
      press();
      e.preventDefault();
    }
  };
  document.addEventListener('keydown', onKey);

  // ───── 진행 ─────

  /** 시드와 시작 시각이 정해지면 진행을 준비한다 */
  function ensureRun(): void {
    const v = snap.view;
    if (!(v.seed > 0 || v.startAt > 0) || v.phase === 'WAITING' || v.phase === 'GAME_OVER') return;
    if (courseSeed === v.seed && run) return;
    courseSeed = v.seed;
    run = null;
    inputs = [];
    sent = false;
    pressed = false;
    const m = me();
    const late = (session.serverNow() - v.startAt) / (v.tickMs || challenge.TICK_MS) > LATE_JOIN_TICKS;
    observing = !m || m.spectator || (v.phase !== 'STARTING' && m.seat < 0) || late || m.finished;
    if (!observing) run = adapter.createRun(v.seed, tokens);
  }

  function advance(now: number): void {
    const v = snap.view;
    if (!run || observing || sent || v.tickMs <= 0) return;
    const target = Math.min(v.limitTicks, Math.floor((now - v.startAt) / v.tickMs));
    let steps = 0;
    while (run.tick < target && !run.failed && steps < MAX_STEPS_PER_FRAME) {
      const tk = run.tick;
      const now1 = pressed;
      pressed = false;
      if (now1) inputs.push(tk);
      run.step(now1);
      steps += 1;
    }
    if (run.failed || run.tick >= v.limitTicks) {
      sent = true;
      session.send('finish', { inputs, endTick: run.failed ? run.failTick : v.limitTicks });
      return;
    }
    // RN-14: 표시용 진행 (1초에 한 번, 시간 배율을 따른다)
    // 시간 배율이 작은 E2E에서도 서버 제한(초당 10회, E-14)에 걸리지 않게 최소 간격을 둔다
    const every = Math.max(v.tickMs * challenge.TICK_RATE, MIN_PROGRESS_GAP_MS);
    if (now - lastProgressAt >= every && run.tick > 0) {
      lastProgressAt = now;
      session.send('progress', { score: run.score() });
    }
  }

  function frame(): void {
    const v = snap.view;
    const now = session.serverNow();
    ensureRun();
    advance(now);
    const tickMs = v.tickMs || challenge.TICK_MS;
    const live = Boolean(run) && !observing;
    let score = 0;
    if (run && live) {
      const f =
        run.failed || sent || now < v.startAt
          ? 0
          : Math.min(1, Math.max(0, (now - v.startAt) / tickMs - run.tick));
      if (ctx) {
        ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
        run.draw(ctx, { frac: f, reduceMotion });
      }
      score = run.score();
    } else {
      if (ctx) {
        ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
        ctx.fillStyle = tokens.surface ?? '#f7f6fc';
        ctx.fillRect(0, 0, W, H);
      }
      if (v.phase === 'RUNNING' || v.phase === 'GAME_OVER') score = me()?.score ?? 0;
    }
    const left = live && run ? v.limitTicks - run.tick : v.limitTicks;
    timeEl.textContent = v.limitTicks > 0 ? t('challenge.game.03', { left: mmss(left) }) : '';
    const scoreText = adapter.unit(score);
    if (scoreEl.textContent !== scoreText) scoreEl.textContent = scoreText;
    paintOverlay(now);
    if (live && myScoreEl && !me()?.finished) {
      if (myScoreEl.textContent !== scoreText) myScoreEl.textContent = scoreText;
      if (myBarEl) myBarEl.style.width = `${barWidth(score)}%`;
    }
    raf = requestAnimationFrame(frame);
  }

  function barWidth(score: number): number {
    const cap = Math.max(1, adapter.barCap(snap.view.limitTicks));
    return Math.min(100, Math.round((score / cap) * 100));
  }

  function paintOverlay(now: number): void {
    const v = snap.view;
    const m = me();
    if (v.phase === 'STARTING' || (v.phase === 'RUNNING' && now < v.startAt)) {
      const sec = Math.max(1, Math.ceil((v.startAt - now) / 1000));
      overlay.hidden = false;
      overlay.className = 'ch-ov';
      overlay.setAttribute('data-testid', 'ch-countdown');
      overlay.textContent = String(sec);
      return;
    }
    if (v.phase === 'RUNNING' && (sent || m?.finished) && !observing) {
      const score = m?.finished ? m.score : run ? run.score() : 0;
      overlay.hidden = false;
      overlay.className = 'ch-ov end';
      overlay.setAttribute('data-testid', 'ch-end');
      const text = h(
        'div',
        {},
        t('challenge.game.04', { score: adapter.unit(score) }),
        h('small', {}, t('challenge.game.05')),
      );
      if (overlay.firstElementChild?.textContent !== text.textContent) overlay.replaceChildren(text);
      return;
    }
    overlay.hidden = true;
  }

  // ───── 상태에 따른 화면 ─────

  function barsView(): void {
    const rows = seated().map((p) => {
      const isMe = p.id === snap.me;
      const local = isMe && run && !observing && !p.finished;
      const score = local && run ? run.score() : p.score;
      const state = p.finished
        ? p.reason === 'no_record'
          ? p.replaced
            ? t('challenge.game.06')
            : t('challenge.game.07')
          : t('challenge.game.08')
        : !p.isBot && !p.connected
          ? t('party.tagOffline')
          : '';
      const scoreNode = h('span', { class: 'sc' }, adapter.unit(score));
      const fill = h('i', { style: `width:${barWidth(score)}%;color:var(--p${slot(p)}-fg)` });
      return h(
        'div',
        {
          class: `ch-bar${p.finished ? ' done' : ''}${isMe ? ' me' : ''}`,
          'data-testid': `ch-bar-${p.seat}`,
          'aria-label': p.finished
            ? t('challenge.aria.barDone', { name: nm(p), score: adapter.unit(score) })
            : t('challenge.aria.bar', { name: nm(p), score: adapter.unit(score) }),
        },
        h(
          'span',
          { class: `avatar tone-${slot(p)}`, 'aria-hidden': 'true' },
          isMe ? t('waiting.metaMe') : initialOf(p),
        ),
        h('span', { class: 'nm' }, nm(p), state ? h('em', {}, state) : null),
        h('span', { class: 'tr' }, fill),
        scoreNode,
      );
    });
    bars.replaceChildren(...rows);
    // 내 줄은 프레임마다 값만 바꾼다 (줄 전체를 다시 만들지 않는다)
    const mine = rows.find((r) => r.classList.contains('me'));
    myScoreEl = mine?.querySelector<HTMLElement>('.sc') ?? null;
    myBarEl = mine?.querySelector<HTMLElement>('.tr i') ?? null;
  }

  function controls(): void {
    const v = snap.view;
    const m = me();
    const playing = !observing && Boolean(run) && !sent && !m?.finished && v.phase !== 'GAME_OVER';
    action.disabled = !playing;
    action.hidden = observing || !m;
    scene.classList.toggle('watching', observing);
    if (observing && v.phase !== 'GAME_OVER') {
      note.textContent = m && m.seat >= 0 && !m.spectator ? t('challenge.game.09') : t('challenge.game.10');
    } else note.textContent = '';
    if (rulesMismatch() && v.phase !== 'GAME_OVER') note.textContent = mismatchText();
  }

  function resultView(): HTMLElement {
    const v = snap.view;
    const ranked = [...seated()].sort((a, b) => a.rank - b.rank || a.seat - b.seat);
    const again = h('button', { class: 'btn btn-primary', type: 'button' }, adapter.again);
    again.addEventListener('click', () => session.send('rematch', {}));
    const leave = h('button', { class: 'btn', type: 'button' }, t('waiting.leave'));
    leave.addEventListener('click', onExit);
    const mine = me();
    return h(
      'div',
      { class: 'ch-res', 'data-testid': 'result' },
      h('h2', {}, t('challenge.game.11')),
      h(
        'ol',
        { class: 'ch-rank' },
        ...ranked.map((p) =>
          h(
            'li',
            { class: `ch-rk${p.rank === 1 ? ' first' : ''}`, 'data-testid': `ch-rank-${p.rank}` },
            h('span', { class: 'n' }, String(p.rank)),
            h(
              'span',
              { class: `avatar tone-${slot(p)}`, 'aria-hidden': 'true' },
              p.id === snap.me ? t('waiting.metaMe') : initialOf(p),
            ),
            h('span', { class: 'who' }, h('b', {}, nm(p)), h('small', {}, adapter.endText[p.reason] ?? '')),
            h('span', { class: 'sc' }, adapter.unit(p.score)),
          ),
        ),
      ),
      h('div', { class: 'result-actions' }, leave, mine && mine.seat >= 0 ? again : null),
      rulesMismatch() ? h('p', { class: 'ud-sum', role: 'status' }, mismatchText()) : null,
      h('p', { class: 'ud-sum' }, t('challenge.game.12', { limitSeconds: v.options.limitSeconds })),
    );
  }

  function paint(): void {
    const v = snap.view;
    conn.replaceChildren(snap.connection === 'online' ? '' : svg(icons.offline));
    room.textContent = v.phase === 'GAME_OVER' ? t('challenge.game.11') : t('challenge.game.13');
    ensureRun();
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
    action.removeEventListener('pointerdown', onPointer);
  };
}
