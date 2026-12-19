import { duel } from '@wmg/rules';
import { h, svg } from '../../dom.js';
import { icons } from '../../icons.js';
import type { DuelPlayerView, DuelSession, DuelSnapshot } from './session.js';
import { playerName } from '../../i18n/names.js';
import { t } from '../../i18n/t.js';

const URGENT_MS = 5000;
const SVG_NS = 'http://www.w3.org/2000/svg';
/** 방향 번호 → 화살표 (duel.DUEL_DIRS와 같은 순서) */
const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'] as const;
const dirName = (d: number): string =>
  [
    t('duel.dir.0'),
    t('duel.dir.1'),
    t('duel.dir.2'),
    t('duel.dir.3'),
    t('duel.dir.4'),
    t('duel.dir.5'),
    t('duel.dir.6'),
    t('duel.dir.7'),
  ][d] ?? '';
/** 방향 버튼 배치: 3×3 가운데는 라벨 */
const PAD_ORDER: readonly number[] = [7, 0, 1, 6, -1, 2, 5, 4, 3];

interface Draft {
  roundId: string;
  x: number | null;
  y: number | null;
  /** 칸 모드의 방향 */
  dir: number | null;
  /** 자유 모드의 겨냥점 */
  tx: number | null;
  ty: number | null;
}

type Cur = Omit<Draft, 'roundId'>;
const NONE: Cur = { x: null, y: null, dir: null, tx: null, ty: null };
const FREE = duel.DUEL_FREE_MAX;
/** 자유 모드 키보드: 이동 한 번 = 10 (Shift는 1), 방향 돌리기 한 번 = 5° (Shift는 1°) */
const KEY_STEP = 10;
const KEY_TURN_DEG = 5;
const DEFAULT_AIM_LEN = 250;

/**
 * 사선 결투 게임 화면 (duel.md 7장, 시안 2026-12-06). 참가자 칩은 세 번 굴리기(tr-oc), 타이머는 보물 찾기(th-*)를 같이 쓴다.
 * 키보드: 방향키로 칸 이동, Q/E로 방향 돌리기, Space(또는 Enter)로 확정
 * 자유 위치 모드 (duel.md 13장, 시안 2026-12-07): 위치를 놓고(끌어서 맞춤) 조준 고리를 끌어 방향을 정한다.
 * 방향키 10(Shift 1), Q/E 5°(Shift 1°), Enter로 위치 놓기, Space로 확정
 */
const nm = (p: { nickname: string; isBot?: boolean } | undefined | null): string =>
  p ? playerName({ nickname: p.nickname, isBot: p.isBot ?? false }) : '';

export function mountDuelGame(root: HTMLElement, session: DuelSession, onExit: () => void): () => void {
  let snap: DuelSnapshot = session.snapshot;
  /** 고르는 중인 칸과 방향 (확정 전). 라운드가 바뀌면 지운다 */
  let draft: Draft | null = null;
  let raf = 0;
  /** 자유 모드: 지금 입력 단계(위치 / 방향) */
  let step: 'pos' | 'aim' = 'pos';
  /** 판을 누르고 있는 중이면 서버 상태가 와도 다시 그리지 않는다 (끌기가 끊기지 않게) */
  let dragging = false;

  const exit = h(
    'button',
    { class: 'btn btn-ghost back-link', type: 'button' },
    svg(icons.back),
    t('waiting.leave'),
  );
  exit.addEventListener('click', () => {
    const playing =
      (snap.view.phase === 'CHOOSING' || snap.view.phase === 'REVEAL') && (me()?.seat ?? -1) >= 0;
    if (!playing || confirm(t('duel.game.01'))) onExit();
  });
  const conn = h('span', { class: 'hint' });
  const count = h('span', { class: 'ud-count' });
  const bar = h('header', { class: 'statusbar ud-bar' }, exit, conn, count);
  const body = h('div', { class: 'ud-body' });
  root.replaceChildren(h('div', { class: 'ud' }, bar, body));

  function me(): DuelPlayerView | undefined {
    return snap.view.players.find((p) => p.id === snap.me);
  }
  const seated = () => snap.view.players.filter((p) => p.seat >= 0).sort((a, b) => a.seat - b.seat);
  const nameOf = (id: string) => nm(snap.view.players.find((p) => p.id === id));
  const seatOf = (id: string) => snap.view.players.find((p) => p.id === id)?.seat ?? 0;
  const initial = (id: string) => (id === snap.me ? t('waiting.metaMe') : ([...nameOf(id)][0] ?? ''));
  const size = () => snap.view.options.boardSize;
  const isFree = () => snap.view.options.mode === 'free';
  const bodyR = () => snap.view.options.body;
  const roundText = () =>
    t('duel.game.02', { view: snap.view.round, maxRounds: snap.view.options.maxRounds });
  const alivePlayers = () => seated().filter((p) => p.outRound === 0);

  /** 지금 화면에 보이는 내 선택: 누르는 중인 값, 없으면 서버가 받아 둔 값 (재접속 뒤) */
  function current(): Cur {
    if (draft && draft.roundId === snap.view.roundId) return draft;
    const a = snap.myAim;
    if (a && a.roundId === snap.view.roundId && a.x >= 0)
      return {
        x: a.x,
        y: a.y,
        dir: a.dir >= 0 ? a.dir : null,
        tx: a.tx >= 0 ? a.tx : null,
        ty: a.ty >= 0 ? a.ty : null,
      };
    return NONE;
  }

  /** 자유 모드에서 위치와 방향이 모두 정해졌는가 */
  function isReady(c: Cur): boolean {
    return isFree()
      ? c.x !== null && c.y !== null && c.tx !== null && c.ty !== null
      : c.x !== null && c.y !== null && c.dir !== null;
  }

  /** 서버에 알릴 aim 본문 (모드에 맞는 필드만) */
  function aimBody(c: Cur, roundId: string): duel.DuelClientMessages['aim'] | null {
    if (c.x === null || c.y === null) return null;
    if (isFree())
      return c.tx === null || c.ty === null ? null : { x: c.x, y: c.y, tx: c.tx, ty: c.ty, roundId };
    return c.dir === null ? null : { x: c.x, y: c.y, dir: c.dir, roundId };
  }

  const myLocked = () => Boolean(snap.myAim?.locked && snap.myAim.roundId === snap.view.roundId);

  function canAct(): boolean {
    const m = me();
    return (
      snap.view.phase === 'CHOOSING' &&
      Boolean(m && m.seat >= 0 && m.inRound && m.outRound === 0) &&
      !myLocked() &&
      !m?.locked
    );
  }

  function edit(next: Partial<Cur>): void {
    if (!canAct()) return;
    draft = { roundId: snap.view.roundId, ...current(), ...next };
    // DU-02: 위치와 방향이 모두 정해지면 서버에도 알린다 (확정 전에는 몇 번이든 바꿀 수 있다)
    const body = aimBody(draft, draft.roundId);
    if (body) session.send('aim', body);
    paint();
  }

  function confirmAim(): void {
    if (!canAct()) return;
    const body = aimBody(current(), snap.view.roundId);
    if (!body) return;
    session.send('aim', body);
    session.send('lock_aim', { roundId: snap.view.roundId });
  }

  /** 자유 모드: 점 (x, y)에서 판 가운데 쪽으로 DEFAULT_AIM_LEN 떨어진 겨냥점 (처음 놓을 때의 기본 방향) */
  function defaultAim(x: number, y: number): { tx: number; ty: number } {
    let dx = FREE / 2 - x;
    let dy = FREE / 2 - y;
    const len = Math.hypot(dx, dy);
    if (len < 1) {
      dx = 1;
      dy = 0;
    } else {
      dx /= len;
      dy /= len;
    }
    return duel.fixFreeAim(x, y, x + dx * DEFAULT_AIM_LEN, y + dy * DEFAULT_AIM_LEN);
  }

  /** 자유 모드: 겨냥 방향을 deg도 돌린다 (길이는 유지, 판 밖이면 줄인다) */
  function rotatedAim(c: Cur, deg: number): { tx: number; ty: number } {
    const x = c.x ?? FREE / 2;
    const y = c.y ?? FREE / 2;
    const dx = (c.tx ?? x + DEFAULT_AIM_LEN) - x;
    const dy = (c.ty ?? y) - y;
    const ang = Math.atan2(dy, dx) + (deg * Math.PI) / 180;
    const base = Math.max(Math.hypot(dx, dy), DEFAULT_AIM_LEN);
    for (let len = base; len > duel.DUEL_MIN_AIM; len -= 10) {
      const tx = Math.round(x + Math.cos(ang) * len);
      const ty = Math.round(y + Math.sin(ang) * len);
      if (tx >= 0 && ty >= 0 && tx <= FREE && ty <= FREE && duel.isValidFreeAim(x, y, tx, ty))
        return { tx, ty };
    }
    return duel.fixFreeAim(
      x,
      y,
      x + Math.cos(ang) * (duel.DUEL_MIN_AIM + 1),
      y + Math.sin(ang) * (duel.DUEL_MIN_AIM + 1),
    );
  }

  function onKey(e: KeyboardEvent): void {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.metaKey || e.ctrlKey || e.altKey || !canAct()) return;
    const onButton = e.target instanceof HTMLButtonElement;
    const c = current();
    if (isFree()) {
      const stepBy = e.shiftKey ? 1 : KEY_STEP;
      const moveFree = (dx: number, dy: number) => {
        const x = c.x === null ? FREE / 2 : Math.min(FREE, Math.max(0, c.x + dx * stepBy));
        const y = c.y === null ? FREE / 2 : Math.min(FREE, Math.max(0, c.y + dy * stepBy));
        // 겨냥점도 같이 옮겨 방향을 유지한다
        const aim =
          c.tx === null || c.ty === null || c.x === null || c.y === null
            ? defaultAim(x, y)
            : duel.fixFreeAim(x, y, c.tx + (x - c.x), c.ty + (y - c.y));
        edit({ x, y, ...aim });
        e.preventDefault();
      };
      const turnFree = (sign: number) => {
        if (c.x === null || c.y === null) return;
        step = 'aim';
        edit(rotatedAim(c, sign * (e.shiftKey ? 1 : KEY_TURN_DEG)));
        e.preventDefault();
      };
      if (e.key === 'ArrowLeft') moveFree(-1, 0);
      else if (e.key === 'ArrowRight') moveFree(1, 0);
      else if (e.key === 'ArrowUp') moveFree(0, -1);
      else if (e.key === 'ArrowDown') moveFree(0, 1);
      else if (e.key === 'q' || e.key === 'Q') turnFree(-1);
      else if (e.key === 'e' || e.key === 'E') turnFree(1);
      else if (!onButton && e.key === 'Enter') {
        if (c.x !== null) {
          step = 'aim';
          paint();
        }
        e.preventDefault();
      } else if (!onButton && e.key === ' ') {
        confirmAim();
        e.preventDefault();
      }
      return;
    }
    const n = size();
    const move = (dx: number, dy: number) => {
      const x = c.x === null ? Math.floor(n / 2) : Math.min(n - 1, Math.max(0, c.x + dx));
      const y = c.y === null ? Math.floor(n / 2) : Math.min(n - 1, Math.max(0, c.y + dy));
      edit({ x, y });
      e.preventDefault();
    };
    const turn = (d: number) => {
      edit({ dir: c.dir === null ? 0 : (c.dir + d + 8) % 8 });
      e.preventDefault();
    };
    if (e.key === 'ArrowLeft') move(-1, 0);
    else if (e.key === 'ArrowRight') move(1, 0);
    else if (e.key === 'ArrowUp') move(0, -1);
    else if (e.key === 'ArrowDown') move(0, 1);
    else if (e.key === 'q' || e.key === 'Q') turn(-1);
    else if (e.key === 'e' || e.key === 'E') turn(1);
    else if (!onButton && (e.key === ' ' || e.key === 'Enter')) {
      confirmAim();
      e.preventDefault();
    }
  }
  document.addEventListener('keydown', onKey);

  // ───── 그리기 ─────

  /** 참가자 칩: 확정 여부(초록), 탈락(회색). 칸·방향은 없다 */
  function othersView(): HTMLElement {
    const v = snap.view;
    const choosing = v.phase === 'CHOOSING';
    return h(
      'div',
      { class: 'lu-others', 'aria-label': t('waiting.players') },
      ...seated().map((p) => {
        const tag =
          p.replaced || p.autopilot
            ? t('party.tagBotTook')
            : p.isBot
              ? t('waiting.metaBot')
              : !p.connected
                ? t('party.tagOffline')
                : '';
        const out = p.outRound > 0;
        const done = choosing && !out && p.inRound && p.locked;
        const status = out
          ? t('duel.game.03', { outRound: p.outRound })
          : done
            ? t('duel.game.04')
            : choosing
              ? t('duel.game.05')
              : t('duel.game.06');
        return h(
          'div',
          {
            class: `tr-oc${done ? ' done' : ''}${out ? ' out' : ''}${p.id === snap.me ? ' me' : ''}`,
            'data-testid': 'du-chip',
            'aria-label': `${nm(p)}, ${status}`,
          },
          h(
            'b',
            {},
            p.id === snap.me ? t('waiting.metaMe') : nm(p),
            tag
              ? h(
                  'span',
                  {
                    class: `ud-tag${tag === t('party.tagOffline') ? ' off' : ''}${tag === t('waiting.metaBot') ? ' plain' : ''}`,
                  },
                  tag,
                )
              : null,
          ),
          h('span', { class: 'st' }, status),
        );
      }),
    );
  }

  function headView(): HTMLElement {
    const alive = alivePlayers();
    const done = alive.filter((p) => p.locked).length;
    return h(
      'div',
      { class: 'th-head' },
      h(
        'div',
        { class: 'th-lab' },
        h(
          'span',
          { 'data-testid': 'du-status' },
          t('duel.game.07', { roundText: roundText(), alive: alive.length, done, alive2: alive.length }),
        ),
        h('span', { 'data-seconds': '' }),
      ),
      h('div', { class: 'th-bar' }, h('i', { 'data-timer': '' })),
    );
  }

  /** 칸 격자. 고르는 중에는 누를 수 있고 내 위치와 사선 미리 보기만 보인다 */
  function gridView(mode: 'pick' | 'watch'): HTMLElement {
    const n = size();
    const c = current();
    const preview = new Set(
      c.x !== null && c.y !== null && c.dir !== null
        ? duel.rayCells(c.x, c.y, c.dir, n).map((p) => `${p.x},${p.y}`)
        : [],
    );
    const locked = myLocked() || Boolean(me()?.locked);
    const enabled = mode === 'pick' && canAct();
    const grid = h('div', {
      class: 'du-grid',
      role: 'group',
      'aria-label': t('duel.game.08', { v: n, v2: n }),
    });
    grid.style.setProperty('--n', String(n));
    for (let y = 0; y < n; y += 1) {
      for (let x = 0; x < n; x += 1) {
        const isMe = c.x === x && c.y === y;
        const cell = h(
          'button',
          {
            class: `du-cell${preview.has(`${x},${y}`) ? ' line' : ''}${isMe ? ` me${locked ? ' lock' : ''}` : ''}`,
            type: 'button',
            disabled: !enabled,
            'data-testid': `du-cell-${x}-${y}`,
            'aria-label': isMe
              ? t('duel.cell.ariaMe', { x: x + 1, y: y + 1 })
              : t('duel.cell.aria', { x: x + 1, y: y + 1 }),
            'aria-pressed': String(isMe),
          },
          isMe ? h('span', { class: 'du-me' }) : null,
        );
        if (enabled) cell.addEventListener('click', () => edit({ x, y }));
        grid.append(cell);
      }
    }
    return h('div', { class: 'du-board', 'data-testid': 'du-board' }, grid);
  }

  /** 8방향 버튼 (3×3, 가운데는 라벨) */
  function padView(): HTMLElement {
    const c = current();
    const enabled = canAct();
    return h(
      'div',
      { class: 'du-pad', role: 'group', 'aria-label': t('duel.game.09') },
      ...PAD_ORDER.map((d) => {
        if (d < 0) return h('span', { class: 'mid', 'aria-hidden': 'true' }, t('duel.game.09'));
        const b = h(
          'button',
          {
            class: `du-dir${c.dir === d ? ' on' : ''}`,
            type: 'button',
            disabled: !enabled,
            'data-testid': `du-dir-${d}`,
            'aria-label': dirName(d),
            'aria-pressed': String(c.dir === d),
          },
          ARROWS[d],
        );
        b.addEventListener('click', () => edit({ dir: d }));
        return b;
      }),
    );
  }

  function confirmView(): HTMLElement {
    const alive = alivePlayers();
    const done = alive.filter((p) => p.locked).length;
    const c = current();
    if (myLocked() || me()?.locked)
      return h(
        'button',
        { class: 'btn lu-confirm', type: 'button', disabled: true, 'data-testid': 'du-locked' },
        t('duel.game.10', { done, alive: alive.length }),
      );
    const ready = isReady(c);
    const btn = h(
      'button',
      {
        class: 'btn btn-primary lu-confirm',
        type: 'button',
        disabled: !canAct() || !ready,
        'data-testid': 'du-confirm',
      },
      ready
        ? isFree()
          ? t('duel.game.11')
          : t('duel.game.12', { x: (c.x ?? 0) + 1, y: (c.y ?? 0) + 1, dir: ARROWS[c.dir ?? 0] ?? '' })
        : c.x === null
          ? isFree()
            ? t('duel.game.13')
            : t('duel.game.14')
          : t('duel.game.15'),
    );
    btn.addEventListener('click', confirmAim);
    return btn;
  }

  /** 고르는 중 화면 */
  function chooseView(): HTMLElement {
    const m = me();
    const playing = Boolean(m && m.seat >= 0 && m.inRound && m.outRound === 0);
    if (!playing) {
      return h(
        'div',
        { class: 'du-stage' },
        h(
          'div',
          { class: 'lu-note none', role: 'status', 'data-testid': 'du-watch' },
          m && m.outRound > 0 ? t('duel.game.16') : t('duel.game.17'),
        ),
        isFree() ? freeBoardView('watch') : gridView('watch'),
        h('p', { class: 'du-hint' }, t('duel.game.18')),
      );
    }
    const locked = myLocked() || Boolean(m?.locked);
    if (isFree())
      return h(
        'div',
        { class: 'du-stage' },
        freeTabsView(),
        freeBoardView('pick'),
        h(
          'p',
          { class: 'du-hint', 'data-testid': 'du-hint' },
          locked ? t('duel.game.19') : step === 'pos' ? t('duel.game.20') : t('duel.game.21'),
        ),
        confirmView(),
      );
    return h(
      'div',
      { class: 'du-stage' },
      gridView('pick'),
      padView(),
      h('p', { class: 'du-hint' }, locked ? t('duel.game.19') : t('duel.game.22')),
      confirmView(),
    );
  }

  /** 공개: 모든 사선이 순서대로 그어지고 맞은 사람에 ✕ */
  function revealView(): HTMLElement {
    if (isFree()) return freeBoardView('reveal');
    const v = snap.view;
    const n = size();
    const aims = v.reveal.aims;
    const cells = new Map<string, typeof aims>();
    for (const a of aims) {
      const k = `${a.x},${a.y}`;
      cells.set(k, [...(cells.get(k) ?? []), a]);
    }
    const grid = h('div', { class: 'du-grid', 'aria-label': t('duel.game.08', { v: n, v2: n }) });
    grid.style.setProperty('--n', String(n));
    for (let y = 0; y < n; y += 1) {
      for (let x = 0; x < n; x += 1) {
        const here = cells.get(`${x},${y}`) ?? [];
        grid.append(
          h(
            'div',
            { class: 'du-cell static', 'data-testid': here.length ? `du-at-${x}-${y}` : null },
            ...here.map((a) => {
              const tone = (seatOf(a.playerId) % 6) + 1;
              return h(
                'span',
                {
                  class: `du-tok${here.length > 1 ? ' small' : ''}${a.hit ? ' hit' : ''}`,
                  style: `background:var(--p${tone}-bg);color:var(--p${tone}-fg)`,
                  title: nameOf(a.playerId),
                },
                initial(a.playerId),
                a.hit ? h('i', { class: 'du-x', 'aria-hidden': 'true' }, '✕') : null,
              );
            }),
          ),
        );
      }
    }
    const overlay = document.createElementNS(SVG_NS, 'svg');
    overlay.setAttribute('class', 'du-ov');
    overlay.setAttribute('viewBox', `0 0 ${n} ${n}`);
    overlay.setAttribute('aria-hidden', 'true');
    aims.forEach((a, i) => {
      const ray = duel.rayCells(a.x, a.y, a.dir, n);
      const last = ray[ray.length - 1];
      if (!last) return;
      const line = document.createElementNS(SVG_NS, 'line');
      line.setAttribute('x1', String(a.x + 0.5));
      line.setAttribute('y1', String(a.y + 0.5));
      line.setAttribute('x2', String(last.x + 0.5));
      line.setAttribute('y2', String(last.y + 0.5));
      line.setAttribute('pathLength', '1');
      line.setAttribute('class', 'du-ray');
      line.setAttribute('stroke', `var(--p${(seatOf(a.playerId) % 6) + 1}-fg)`);
      line.style.animationDelay = `${i * 0.25}s`;
      overlay.append(line);
    });
    return h('div', { class: 'du-board', 'data-testid': 'du-board' }, grid, overlay);
  }

  // ───── 자유 위치 모드 (duel.md 13장) ─────

  function sv<K extends keyof SVGElementTagNameMap>(
    tag: K,
    attrs: Record<string, string | number>,
    parent?: Element,
  ): SVGElementTagNameMap[K] {
    const e = document.createElementNS(SVG_NS, tag);
    for (const k of Object.keys(attrs)) e.setAttribute(k, String(attrs[k]));
    parent?.append(e);
    return e;
  }

  const toneOf = (id: string) => (seatOf(id) % 6) + 1;
  /** 몸 원에 적는 글자: 나, 이름 끝 숫자(봇 1 → 1), 없으면 첫 글자 */
  const tokenLabel = (id: string) =>
    id === snap.me ? t('waiting.metaMe') : (nameOf(id).match(/\d+$/)?.[0] ?? initial(id));

  /** "① 위치 / ② 방향" 단계 단추 */
  function freeTabsView(): HTMLElement {
    const c = current();
    const enabled = canAct();
    const mk = (id: 'pos' | 'aim', label: string, disabled: boolean) => {
      const b = h(
        'button',
        {
          class: `du-tab${step === id ? ' on' : ''}`,
          type: 'button',
          disabled: !enabled || disabled,
          'aria-pressed': String(step === id),
          'data-testid': `du-tab-${id}`,
        },
        label,
      );
      b.addEventListener('click', () => {
        step = id;
        paint();
      });
      return b;
    };
    return h(
      'div',
      { class: 'du-tabs', role: 'group', 'aria-label': t('duel.game.23') },
      mk('pos', t('duel.game.24'), false),
      mk('aim', t('duel.game.25'), c.x === null),
    );
  }

  /** 자유 판. pick: 내 위치·방향을 놓는다 / watch: 탈락·관전 / reveal: 모든 사선 공개 */
  function freeBoardView(kind: 'pick' | 'watch' | 'reveal'): HTMLElement {
    const R = bodyR();
    const enabled = kind === 'pick' && canAct();
    const locked = myLocked() || Boolean(me()?.locked);
    const board = h('div', {
      class: `du-free${enabled ? '' : ' off'}`,
      role: 'group',
      tabindex: enabled ? '0' : null,
      'data-testid': 'du-free',
      'aria-label': t('duel.game.26'),
    });
    const svgEl = sv('svg', { class: 'du-fsvg', viewBox: `0 0 ${FREE} ${FREE}`, 'aria-hidden': 'true' });
    board.append(svgEl);
    const wrap = h('div', { class: 'du-free-wrap' }, board);

    /** 몸 원 (이름 첫 글자) */
    const bodyDot = (x: number, y: number, label: string, fill: string, text: string, parent: Element) => {
      sv('circle', { cx: x, cy: y, r: R, fill, stroke: '#fff', 'stroke-width': 6 }, parent);
      const label_ = sv(
        'text',
        { x, y: y + 13, 'text-anchor': 'middle', 'font-size': 38, 'font-weight': 800, fill: text },
        parent,
      );
      label_.textContent = label;
    };

    if (kind === 'reveal') {
      const aims = snap.view.reveal.aims;
      aims.forEach((a, i) => {
        const end = duel.freeRayEnd({ x: a.x, y: a.y, tx: a.tx, ty: a.ty });
        const color = `var(--p${toneOf(a.playerId)}-fg)`;
        sv(
          'line',
          { x1: a.x, y1: a.y, x2: end.x, y2: end.y, stroke: color, 'stroke-width': R * 2, opacity: 0.16 },
          svgEl,
        );
        const line = sv(
          'line',
          {
            x1: a.x,
            y1: a.y,
            x2: end.x,
            y2: end.y,
            stroke: color,
            'stroke-width': 5,
            pathLength: 1,
            class: 'du-ray free',
          },
          svgEl,
        );
        line.style.animationDelay = `${i * 0.25}s`;
      });
      for (const a of aims) {
        const tone = toneOf(a.playerId);
        bodyDot(a.x, a.y, tokenLabel(a.playerId), `var(--p${tone}-bg)`, `var(--p${tone}-fg)`, svgEl);
        if (a.hit) {
          const x = sv(
            'text',
            {
              x: a.x,
              y: a.y - R - 12,
              'text-anchor': 'middle',
              'font-size': 64,
              'font-weight': 900,
              fill: 'var(--danger)',
              'data-testid': 'du-x',
            },
            svgEl,
          );
          x.textContent = '✕';
        }
      }
      return wrap;
    }

    const mag = h('div', { class: 'du-mag', 'aria-hidden': 'true', 'data-testid': 'du-mag' });
    mag.hidden = true;
    wrap.append(mag);

    /** 끌고 있는 동안의 값 (놓을 때 edit으로 한 번만 보낸다) */
    let live: Cur = { ...current() };
    let active: 'pos' | 'aim' | null = null;

    const render = () => {
      svgEl.replaceChildren();
      const c = dragging ? live : current();
      if (kind === 'watch' || c.x === null || c.y === null) return;
      const me0 = { x: c.x, y: c.y };
      if (c.tx !== null && c.ty !== null) {
        const end = duel.freeRayEnd({ x: me0.x, y: me0.y, tx: c.tx, ty: c.ty });
        sv(
          'line',
          {
            x1: me0.x,
            y1: me0.y,
            x2: end.x,
            y2: end.y,
            stroke: 'var(--accent)',
            'stroke-width': R * 2,
            opacity: 0.16,
          },
          svgEl,
        );
        sv(
          'line',
          {
            x1: me0.x,
            y1: me0.y,
            x2: end.x,
            y2: end.y,
            stroke: 'var(--accent)',
            'stroke-width': 4,
            'stroke-dasharray': locked ? 'none' : '14 12',
            'data-testid': 'du-band',
          },
          svgEl,
        );
      }
      bodyDot(me0.x, me0.y, t('waiting.metaMe'), 'var(--accent)', '#fff', svgEl);
      if (c.tx !== null && c.ty !== null) {
        sv(
          'circle',
          {
            cx: c.tx,
            cy: c.ty,
            r: locked ? 18 : 34,
            fill: '#fff',
            stroke: 'var(--accent)',
            'stroke-width': 8,
            'data-testid': 'du-handle',
          },
          svgEl,
        );
        if (!locked) sv('circle', { cx: c.tx, cy: c.ty, r: 10, fill: 'var(--accent)' }, svgEl);
      }
    };
    render();
    if (!enabled) return wrap;

    const toPoint = (e: PointerEvent) => {
      const r = board.getBoundingClientRect();
      const clamp = (v: number) => Math.min(FREE, Math.max(0, Math.round(v)));
      return {
        x: clamp(((e.clientX - r.left) / r.width) * FREE),
        y: clamp(((e.clientY - r.top) / r.height) * FREE),
      };
    };
    const showMag = (label: string, p: { x: number; y: number }) => {
      mag.hidden = false;
      mag.textContent = label;
      mag.style.left = `${p.x / 10}%`;
      mag.style.top = `${p.y / 10}%`;
      // 위쪽이 모자라면 점 아래에 띄운다
      mag.classList.toggle('below', p.y < 150);
    };
    const move = (e: PointerEvent) => {
      const p = toPoint(e);
      if (active === 'pos') {
        live = { ...live, x: p.x, y: p.y, tx: null, ty: null };
        showMag(t('duel.game.27', { x: p.x, y: p.y }), p);
      } else if (active === 'aim' && live.x !== null && live.y !== null) {
        const a = duel.fixFreeAim(live.x, live.y, p.x, p.y);
        live = { ...live, tx: a.tx, ty: a.ty };
        showMag(t('duel.game.28', { tx: a.tx, ty: a.ty }), { x: a.tx, y: a.ty });
      }
      render();
    };
    board.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      live = { ...current() };
      // 위치 단계이거나 아직 위치가 없으면 위치를, 방향 단계면 고리를 놓는다
      active = step === 'pos' || live.x === null ? 'pos' : 'aim';
      dragging = true;
      board.setPointerCapture(e.pointerId);
      move(e);
    });
    board.addEventListener('pointermove', (e) => {
      if (dragging) move(e);
    });
    const finish = () => {
      const was = active;
      dragging = false;
      active = null;
      mag.hidden = true;
      if (was === 'pos' && live.x !== null && live.y !== null) {
        // 놓은 자리에서 판 가운데 쪽을 기본 방향으로 하고 방향 단계로 넘어간다
        step = 'aim';
        edit({ x: live.x, y: live.y, ...defaultAim(live.x, live.y) });
      } else if (was === 'aim' && live.tx !== null && live.ty !== null) {
        edit({ tx: live.tx, ty: live.ty });
      } else paint();
    };
    board.addEventListener('pointerup', finish);
    board.addEventListener('pointercancel', () => {
      dragging = false;
      active = null;
      mag.hidden = true;
      paint();
    });
    return wrap;
  }

  function noteView(): HTMLElement | null {
    const v = snap.view;
    if (v.phase === 'REVEAL' && v.hasReveal) {
      if (v.reveal.voided)
        return h(
          'div',
          { class: 'lu-note none', role: 'status', 'data-testid': 'du-note' },
          t('duel.game.29'),
        );
      const out = v.reveal.aims.filter((a) => a.hit).map((a) => a.playerId);
      if (out.length === 0)
        return h(
          'div',
          { class: 'lu-note none', role: 'status', 'data-testid': 'du-note' },
          t('duel.game.30'),
        );
      const names = out.map((id) => (id === snap.me ? t('waiting.metaMe') : nameOf(id)));
      return h(
        'div',
        { class: `lu-note${out.includes(snap.me) ? ' bad' : ''}`, role: 'status', 'data-testid': 'du-note' },
        t('duel.game.31', { join: names.join(', ') }),
      );
    }
    if (v.phase === 'CHOOSING' && me()?.autopilot)
      return h('div', { class: 'lu-note none', role: 'status' }, t('duel.game.32'));
    return null;
  }

  function resultView(): HTMLElement {
    const v = snap.view;
    const mine = me();
    const played = Boolean(mine && mine.seat >= 0);
    const rank = mine?.rank ?? 0;
    const ranked = [...seated()].sort((a, b) => a.rank - b.rank || a.seat - b.seat);
    const winners = ranked.filter((p) => p.rank === 1);
    const again = h('button', { class: 'btn btn-primary', type: 'button' }, t('party.again'));
    again.addEventListener('click', () => session.send('rematch', {}));
    const leave = h('button', { class: 'btn', type: 'button' }, t('waiting.leave'));
    leave.addEventListener('click', onExit);
    const won = played && rank === 1;
    const winnerNames = winners.map((p) => nm(p)).join(', ');
    const card = won
      ? h(
          'section',
          { class: 'th-hit pass', 'data-testid': 'result' },
          h('div', { class: 'ud-pass-ic' }, svg(icons.check)),
          h('p', { class: 't' }, winners.length > 1 ? t('duel.game.33') : t('duel.game.34')),
          h('p', { class: 's' }, v.forced ? t('duel.game.35') : t('duel.game.36')),
        )
      : h(
          'section',
          { class: 'th-hit', 'data-testid': 'result' },
          h('p', { class: 't' }, played ? t('duel.game.37', { rank }) : t('duel.game.38', { winnerNames })),
          h('p', { class: 's' }, t('duel.game.39', { winnerNames })),
        );
    return h(
      'div',
      { class: 'ud-result' },
      card,
      h('div', { class: 'result-actions' }, leave, again),
      h(
        'div',
        { class: 'tr-rank', 'data-testid': 'du-final' },
        ...ranked.map((p) =>
          h(
            'div',
            { class: `tr-row${p.rank === 1 ? ' first' : ''}` },
            h('span', { class: 'n' }, String(p.rank)),
            h('span', { class: `avatar tone-${(p.seat % 6) + 1}`, 'aria-hidden': 'true' }, initial(p.id)),
            h('div', { class: 'mid' }, h('b', {}, nm(p))),
            h(
              'span',
              { class: 's' },
              p.outRound === 0 ? t('duel.game.40') : t('duel.game.03', { outRound: p.outRound }),
            ),
          ),
        ),
      ),
      h('p', { class: 'du-hint' }, t('duel.game.41')),
    );
  }

  function paint(): void {
    // 다시 그리면 눌러 둔 버튼이 사라지므로, 키보드 사용자가 자리를 잃지 않게 같은 버튼에 포커스를 돌려준다
    const focusId =
      document.activeElement instanceof HTMLElement ? document.activeElement.dataset.testid : undefined;
    draw();
    if (focusId) body.querySelector<HTMLElement>(`[data-testid="${focusId}"]:not(:disabled)`)?.focus();
  }

  function draw(): void {
    const v = snap.view;
    conn.replaceChildren(snap.connection === 'online' ? '' : svg(icons.offline));
    count.textContent = v.phase === 'CHOOSING' || v.phase === 'REVEAL' ? roundText() : '';
    if (v.phase === 'GAME_OVER') {
      body.className = 'ud-body over';
      body.replaceChildren(resultView());
      return;
    }
    body.className = 'ud-body du-body';
    if (v.phase === 'STARTING') {
      body.replaceChildren(
        h('div', { class: 'lu-note none', role: 'status', 'data-testid': 'du-starting' }, t('duel.game.42')),
      );
      return;
    }
    const reveal = v.phase === 'REVEAL' && v.hasReveal;
    body.replaceChildren(
      h(
        'div',
        { class: 'ud-col main' },
        othersView(),
        noteView() ?? '',
        reveal
          ? h(
              'div',
              { class: 'th-head' },
              h(
                'div',
                { class: 'th-lab' },
                h('span', {}, t('duel.game.43', { roundText: roundText() })),
                h('span', {}),
              ),
            )
          : headView(),
        reveal ? revealView() : chooseView(),
      ),
    );
    tick();
  }

  function tick(): void {
    cancelAnimationFrame(raf);
    const v = snap.view;
    const timer = body.querySelector<HTMLElement>('[data-timer]');
    const secs = body.querySelector<HTMLElement>('[data-seconds]');
    if (timer && v.phase === 'CHOOSING' && v.deadline > 0) {
      const left = Math.max(0, v.deadline - session.serverNow());
      timer.style.transform = `scaleX(${Math.min(1, left / (v.options.roundSeconds * 1000))})`;
      timer.parentElement?.classList.toggle('urgent', left <= URGENT_MS);
      if (secs) secs.textContent = t('duel.game.44', { left: Math.ceil(left / 1000) });
    }
    raf = requestAnimationFrame(tick);
  }

  const off = session.subscribe((s) => {
    snap = s;
    if (draft && draft.roundId !== s.view.roundId) {
      draft = null;
      step = 'pos';
    }
    if (dragging && s.view.phase === 'CHOOSING') return;
    dragging = false;
    paint();
  });

  return () => {
    off();
    cancelAnimationFrame(raf);
    document.removeEventListener('keydown', onKey);
  };
}
