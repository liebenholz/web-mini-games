import { bingo } from '@wmg/rules';
import { h, svg } from '../../dom.js';
import { icons } from '../../icons.js';
import type { BingoPlayerView, BingoSession, BingoSnapshot } from './session.js';
import { playerName } from '../../i18n/names.js';
import { t } from '../../i18n/t.js';

const URGENT_MS = 5000;
const FLASH_MS = 3500;
const SAVE_DELAY_MS = 300;
const NUMBERS = Array.from({ length: bingo.MAX_NUMBER }, (_, i) => i + 1);

/**
 * 빙고 게임 화면 (bingo.md 7장, 시안 2026-11-29).
 * 키보드: 배치 R 무작위, Enter 완료 / 부르기 방향키로 숫자 이동, Space 선택, Enter 부르기
 */
const nm = (p: { nickname: string; isBot?: boolean } | undefined | null): string =>
  p ? playerName({ nickname: p.nickname, isBot: p.isBot ?? false }) : '';

export function mountBingoGame(root: HTMLElement, session: BingoSession, onExit: () => void): () => void {
  let snap: BingoSnapshot = session.snapshot;
  let raf = 0;
  /** 배치 중인 내 판 (0 = 빈 칸) */
  let draft: number[] = bingo.emptyDraft();
  let adoptedBoard: readonly number[] | null = null;
  let adoptedDraft: readonly number[] | null = null;
  /** 배치: 적을 숫자, 부르기: 부를 숫자 */
  let selected = 0;
  let cursor = 1;
  let lastTurnId = '';
  let saveTimer = 0;

  const exit = h(
    'button',
    { class: 'btn btn-ghost back-link', type: 'button' },
    svg(icons.back),
    t('waiting.leave'),
  );
  exit.addEventListener('click', () => {
    const playing =
      (snap.view.phase === 'PLACING' || snap.view.phase === 'PLAYING') && (me()?.seat ?? -1) >= 0;
    if (!playing || confirm(t('bingo.game.01'))) onExit();
  });
  const conn = h('span', { class: 'hint' });
  const count = h('span', { class: 'ud-count' });
  const bar = h('header', { class: 'statusbar ud-bar' }, exit, conn, count);
  const body = h('div', { class: 'yt-col' });
  root.replaceChildren(h('div', { class: 'ud' }, bar, body));

  function me(): BingoPlayerView | undefined {
    return snap.view.players.find((p) => p.id === snap.me);
  }

  function seated(): BingoPlayerView[] {
    return snap.view.players.filter((p) => p.seat >= 0).sort((a, b) => a.seat - b.seat);
  }

  const byId = (id: string) => snap.view.players.find((p) => p.id === id);
  const nameOf = (id: string) => byId(id)?.nickname ?? '';
  const isPlayer = () => Boolean(me() && (me()?.seat ?? -1) >= 0);
  const placing = () => snap.view.phase === 'PLACING';
  const canPlace = () => placing() && isPlayer() && !snap.boardDone;

  function myTurn(): boolean {
    const v = snap.view;
    return v.phase === 'PLAYING' && isPlayer() && v.currentTurn === snap.me;
  }

  /** 서버가 보낸 판을 내 판으로 받아들인다 (처음 받을 때, 완료 때, 무작위 때) */
  function adopt(): void {
    if (snap.board !== adoptedBoard && snap.board.length === bingo.CELLS) {
      adoptedBoard = snap.board;
      draft = [...snap.board];
    }
    if (snap.draft && snap.draft !== adoptedDraft) {
      adoptedDraft = snap.draft;
      draft = [...snap.draft];
      selected = 0;
    }
  }

  function saveDraft(done: boolean): void {
    window.clearTimeout(saveTimer);
    if (!canPlace()) return;
    if (done) session.send('place', { cells: [...draft], done: true });
    else
      saveTimer = window.setTimeout(() => {
        if (canPlace()) session.send('place', { cells: [...draft], done: false });
      }, SAVE_DELAY_MS);
  }

  const used = () => new Set(draft.filter((v) => v !== 0));
  const full = () => draft.every((v) => v !== 0);

  function tapCell(i: number): void {
    if (!canPlace()) return;
    if (selected !== 0) {
      draft[i] = selected;
      selected = 0;
    } else draft[i] = 0;
    saveDraft(false);
    paint();
  }

  function tapPool(n: number): void {
    if (!canPlace()) return;
    selected = selected === n ? 0 : n;
    paint();
  }

  function complete(): void {
    if (!canPlace() || !full()) return;
    saveDraft(true);
  }

  function randomize(): void {
    if (!canPlace()) return;
    window.clearTimeout(saveTimer);
    session.send('random_board', {});
  }

  function pickNumber(n: number): void {
    if (!myTurn() || snap.view.called.includes(n)) return;
    selected = selected === n ? 0 : n;
    cursor = n;
    paint();
  }

  function callNow(): void {
    if (!myTurn()) return;
    const n = selected || 0;
    if (n === 0 || snap.view.called.includes(n)) return;
    session.send('call', { number: n, turnId: snap.view.turnId });
    selected = 0;
  }

  function onKey(e: KeyboardEvent): void {
    if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target instanceof HTMLButtonElement && (e.key === ' ' || e.key === 'Enter')) return;
    if (placing()) {
      if (e.key === 'r' || e.key === 'R') {
        randomize();
        e.preventDefault();
      } else if (e.key === 'Enter') {
        complete();
        e.preventDefault();
      }
      return;
    }
    if (!myTurn()) return;
    const move: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -5, ArrowDown: 5 };
    if (e.key in move) {
      const next = cursor + (move[e.key] as number);
      if (next >= 1 && next <= bingo.MAX_NUMBER) cursor = next;
      paint();
      e.preventDefault();
    } else if (e.key === ' ') {
      pickNumber(cursor);
      e.preventDefault();
    } else if (e.key === 'Enter') {
      if (selected === 0) pickNumber(cursor);
      else callNow();
      e.preventDefault();
    }
  }
  document.addEventListener('keydown', onKey);

  // ───── 그리기 ─────

  function playersView(): HTMLElement {
    const v = snap.view;
    const list = seated();
    const target = v.targetLines;
    return h(
      'div',
      { class: `yt-players n${list.length}`, 'aria-label': t('waiting.players') },
      ...list.map((p) => {
        const active = v.phase === 'PLAYING' && v.currentTurn === p.id;
        const tag =
          p.replaced || p.autopilot ? t('party.tagBotTook') : !p.connected ? t('party.tagOffline') : '';
        const right =
          v.phase === 'PLACING'
            ? h(
                'span',
                { class: `bg-state${p.placed ? ' ok' : ''}` },
                p.placed ? t('bingo.game.02') : t('bingo.game.03'),
              )
            : h(
                'span',
                { class: 'bg-lines', 'aria-label': t('bingo.game.04', { lines: p.lines }) },
                ...Array.from({ length: target }, (_, k) => h('i', { class: k < p.lines ? 'on' : '' })),
                h('b', {}, t('bingo.game.04', { lines: p.lines })),
              );
        return h(
          'div',
          {
            class: `yt-p bg-pl${active ? ' active' : ''}${p.id === snap.me ? ' me' : ''}`,
            'aria-current': active ? 'true' : null,
            'data-testid': `bg-chip-${p.seat}`,
          },
          h(
            'span',
            { class: `avatar tone-${(p.seat % 6) + 1}`, 'aria-hidden': 'true' },
            p.id === snap.me ? t('waiting.metaMe') : ([...p.nickname][0] ?? ''),
          ),
          h('span', { class: 'nm' }, nm(p)),
          tag ? h('span', { class: `ud-tag${tag === t('party.tagOffline') ? ' off' : ''}` }, tag) : null,
          right,
          active ? h('span', { class: 't', 'data-timer': '' }, h('i')) : null,
        );
      }),
    );
  }

  function noteView(): HTMLElement | null {
    const v = snap.view;
    if (v.phase === 'STARTING') return h('div', { class: 'tf-flash', role: 'status' }, t('party.starting'));
    const f = snap.flash;
    const now = Date.now();
    if (v.phase === 'PLAYING' && f && now - f.at < FLASH_MS) {
      if (f.isAuto && f.playerId === snap.me)
        return h(
          'div',
          { class: 'tf-flash', role: 'status' },
          svg(icons.robot),
          me()?.autopilot ? t('bingo.game.05') : t('bingo.game.06'),
        );
      return h(
        'div',
        { class: 'tf-flash', role: 'status', 'data-testid': 'bg-flash' },
        h('b', {}, nameOf(f.playerId)),
        t('bingo.game.07', { number: f.number, targetLines: v.targetLines }),
      );
    }
    const n = snap.notice;
    if (n && n.playerId !== snap.me) {
      const p = byId(n.playerId);
      if (n.reason === 'left' && now - n.at < 8000)
        return h(
          'div',
          { class: 'tf-flash', role: 'status' },
          svg(icons.robot),
          t('bingo.game.08', { nickname: nm(n) }),
        );
      if (n.reason === 'disconnected' && p && !p.connected)
        return h(
          'div',
          { class: 'tf-flash', role: 'status' },
          svg(icons.wifiOff),
          t('bingo.game.09', { nickname: nm(n) }),
        );
    }
    return null;
  }

  /** 배치 화면 (BG-02) */
  function placingBoard(): HTMLElement {
    const cells = draft.map((v, i) => {
      const el = h(
        'button',
        {
          class: `bg-c${v === 0 ? ' empty' : ''}${v !== 0 && v === selected ? ' sel' : ''}`,
          type: 'button',
          disabled: !canPlace(),
          'aria-label': v === 0 ? t('bingo.game.10', { i: i + 1 }) : t('bingo.game.11', { i: i + 1, v }),
          'data-testid': `bg-cell-${i}`,
        },
        v === 0 ? t('bingo.game.12') : String(v),
      );
      el.addEventListener('click', () => tapCell(i));
      return el;
    });
    return h('div', { class: 'bg-board', 'data-testid': 'bg-board' }, ...cells);
  }

  function poolView(): HTMLElement {
    const u = used();
    const left = NUMBERS.filter((n) => !u.has(n));
    return h(
      'section',
      { class: 'bg-pool', 'aria-label': t('bingo.game.13') },
      h(
        'h3',
        {},
        h('span', {}, t('bingo.game.13')),
        h('span', {}, t('bingo.game.14', { left: left.length })),
      ),
      ...left.map((n) => {
        const b = h(
          'button',
          {
            class: `bg-n${n === selected ? ' cur' : ''}`,
            type: 'button',
            disabled: !canPlace(),
            'aria-pressed': String(n === selected),
            'data-testid': `bg-pool-${n}`,
          },
          String(n),
        );
        b.addEventListener('click', () => tapPool(n));
        return b;
      }),
    );
  }

  /** 부르는 중 내 판: 지운 칸, 완성된 줄, 방금 부른 칸 */
  function playBoard(board: readonly number[]): HTMLElement {
    const called = new Set(snap.view.called);
    const lines = bingo.completedLines(board, called);
    const inLine = new Set(lines.flatMap((l) => [...(bingo.LINES[l] ?? [])]));
    const last = snap.view.called[snap.view.called.length - 1] ?? 0;
    return h(
      'div',
      {
        class: 'bg-board',
        'data-testid': 'bg-board',
        'aria-label': t('bingo.game.15', { lines: lines.length }),
      },
      ...board.map((n, i) =>
        h(
          'div',
          {
            class: `bg-c${inLine.has(i) ? ' line' : called.has(n) ? ' hit' : ''}${n === last ? ' last' : ''}`,
            'data-n': String(n),
          },
          String(n),
        ),
      ),
    );
  }

  function callGrid(): HTMLElement {
    const v = snap.view;
    const mine = myTurn();
    return h(
      'section',
      { class: 'bg-calls', 'aria-label': t('bingo.game.16') },
      h(
        'h3',
        {},
        h('span', {}, mine ? t('bingo.game.17') : t('bingo.game.18')),
        h('span', {}, t('bingo.game.19', { called: v.called.length, MAX_NUMBER: bingo.MAX_NUMBER })),
      ),
      h(
        'div',
        { class: 'bg-grid' },
        ...NUMBERS.map((n) => {
          const out = v.called.includes(n);
          const b = h(
            'button',
            {
              class: `bg-n${out ? ' used' : mine ? ' can' : ''}${n === selected ? ' pick' : ''}${mine && n === cursor ? ' kcur' : ''}`,
              type: 'button',
              disabled: !mine || out,
              'aria-pressed': mine ? String(n === selected) : null,
              'aria-label': out ? t('bingo.game.20', { v: n }) : `${n}`,
              'data-testid': `bg-num-${n}`,
            },
            String(n),
          );
          b.addEventListener('click', () => pickNumber(n));
          return b;
        }),
      ),
    );
  }

  function guide(): HTMLElement | null {
    const v = snap.view;
    if (placing()) {
      if (!isPlayer()) return h('div', { class: 'yt-note' }, t('bingo.game.21'));
      return snap.boardDone
        ? h('div', { class: 'yt-note', role: 'status' }, t('bingo.game.22'))
        : h('div', { class: 'yt-note' }, t('bingo.game.23'));
    }
    if (v.phase !== 'PLAYING') return null;
    const cur = byId(v.currentTurn);
    return h(
      'div',
      { class: 'yt-note', role: 'status' },
      myTurn()
        ? t('bingo.game.24', { targetLines: v.targetLines })
        : cur
          ? t('bingo.game.25', { nickname: nm(cur) })
          : '',
    );
  }

  function dockView(): HTMLElement | null {
    if (placing() && canPlace()) {
      const rnd = h(
        'button',
        { class: 'btn', type: 'button', 'data-testid': 'bg-random' },
        t('bingo.game.26'),
      );
      rnd.addEventListener('click', randomize);
      const filled = draft.filter((v) => v !== 0).length;
      const done = h(
        'button',
        {
          class: 'btn btn-primary',
          type: 'button',
          disabled: !full(),
          'data-testid': 'bg-done',
        },
        full() ? t('bingo.game.27') : t('bingo.game.28', { filled, CELLS: bingo.CELLS }),
      );
      done.addEventListener('click', complete);
      return h('div', { class: 'yt-dock' }, h('div', { class: 'bg-dock' }, rnd, done));
    }
    if (myTurn()) {
      const call = h(
        'button',
        {
          class: 'btn btn-primary',
          type: 'button',
          disabled: selected === 0,
          'data-testid': 'bg-call',
        },
        selected === 0 ? t('bingo.game.29') : t('bingo.game.30', { selected }),
      );
      call.addEventListener('click', callNow);
      return h('div', { class: 'yt-dock' }, h('div', { class: 'bg-dock' }, call));
    }
    return null;
  }

  function resultView(): HTMLElement {
    const v = snap.view;
    const rows = [...seated()].sort((a, b) => a.rank - b.rank || a.seat - b.seat);
    const winners = rows.filter((p) => p.rank === 1);
    const won = winners.some((p) => p.id === snap.me);
    const joint = winners.length > 1;
    const calledSet = new Set(v.called);
    const label = (r: number) =>
      rows.filter((x) => x.rank === r).length > 1
        ? t('bingo.rank.joint', { rank: r })
        : t('bingo.rank.single', { rank: r });
    const again = h('button', { class: 'btn btn-primary', type: 'button' }, t('party.again'));
    again.addEventListener('click', () => session.send('rematch', {}));
    const leave = h('button', { class: 'btn', type: 'button' }, t('waiting.leave'));
    leave.addEventListener('click', onExit);
    const mini = (p: BingoPlayerView) => {
      const lines = bingo.completedLines(p.finalBoard, calledSet);
      const inLine = new Set(lines.flatMap((l) => [...(bingo.LINES[l] ?? [])]));
      return h(
        'div',
        { class: 'bg-mini', 'aria-hidden': 'true' },
        ...p.finalBoard.map((n, i) =>
          h('i', { class: inLine.has(i) ? 'line' : calledSet.has(n) ? 'hit' : '' }, String(n)),
        ),
      );
    };
    return h(
      'div',
      { class: 'ud-result yt-result' },
      h(
        'section',
        { class: 'bg-hit', 'data-testid': 'result' },
        h(
          'p',
          { class: 't' },
          won
            ? joint
              ? t('bingo.game.31')
              : t('bingo.game.32')
            : joint
              ? t('bingo.game.33')
              : t('bingo.game.34', { nickname: winners[0]?.nickname ?? '' }),
        ),
        h(
          'p',
          { class: 's' },
          joint
            ? t('bingo.game.35', { join: winners.map((w) => nm(w)).join(', '), targetLines: v.targetLines })
            : t('bingo.game.36', { targetLines: v.targetLines }),
        ),
      ),
      ...rows.map((p) =>
        h(
          'div',
          { class: `bg-res${p.rank === 1 ? ' win' : ''}`, 'data-testid': `bg-rank-${p.seat}` },
          h('span', { class: 'no' }, String(p.rank)),
          h(
            'div',
            { class: 'bg-who' },
            h('div', { class: 'nm' }, p.id === snap.me ? t('bingo.game.37', { nickname: nm(p) }) : nm(p)),
            h('div', { class: 'ln' }, t('bingo.game.38', { lines: p.lines, rank: label(p.rank) })),
          ),
          mini(p),
        ),
      ),
      h('p', { class: 'hint tf-sum' }, t('bingo.game.39', { turns: v.turns })),
      h('div', { class: 'result-actions' }, leave, again),
    );
  }

  function paint(): void {
    const v = snap.view;
    adopt();
    if (v.turnId !== lastTurnId) {
      lastTurnId = v.turnId;
      if (v.phase === 'PLAYING') selected = 0;
    }
    // 이미 나온 숫자는 선택에서 뺀다
    if (v.phase === 'PLAYING' && v.called.includes(selected)) selected = 0;
    if (v.phase === 'PLAYING' && !myTurn()) selected = 0;
    conn.replaceChildren(snap.connection === 'online' ? '' : svg(icons.offline));
    if (v.phase === 'GAME_OVER') {
      count.textContent = '';
      body.className = 'yt-col over';
      body.replaceChildren(playersView(), resultView());
      return;
    }
    body.className = 'yt-col';
    const note = noteView();
    const g = guide();
    const dock = dockView();
    const myBoard = placing() ? draft : snap.board.length === bingo.CELLS ? snap.board : draft;
    const parts: (HTMLElement | null)[] = [playersView(), note, g];
    if (!isPlayer()) {
      parts.push(callGrid());
    } else if (placing()) parts.push(placingBoard(), canPlace() ? poolView() : null);
    else if (v.phase === 'PLAYING') parts.push(playBoard(myBoard), callGrid());
    parts.push(dock);
    body.replaceChildren(...parts.filter((x): x is HTMLElement => x !== null));
    tick();
  }

  function tick(): void {
    cancelAnimationFrame(raf);
    const v = snap.view;
    if (v.phase === 'PLACING' && v.phaseEndsAt > 0) {
      const left = Math.max(0, v.phaseEndsAt - session.serverNow());
      count.textContent = t('bingo.game.40', { left: Math.ceil(left / 1000) });
      count.classList.toggle('urgent', left <= URGENT_MS);
    } else if (v.phase === 'PLAYING') {
      count.textContent = t('bingo.game.41', { called: v.called.length });
      count.classList.remove('urgent');
    }
    const timer = body.querySelector<HTMLElement>('[data-timer] i');
    if (timer && v.phase === 'PLAYING' && v.deadline > 0) {
      const left = Math.max(0, v.deadline - session.serverNow());
      timer.style.transform = `scaleX(${Math.min(1, left / (v.options.turnSeconds * 1000))})`;
      timer.parentElement?.classList.toggle('urgent', left <= URGENT_MS);
    }
    raf = requestAnimationFrame(tick);
  }

  const off = session.subscribe((s) => {
    snap = s;
    paint();
  });
  const noteTimer = window.setInterval(() => {
    if (snap.view.phase !== 'PLAYING') return;
    const old = body.querySelector('.tf-flash');
    if (Boolean(old) !== Boolean(noteView())) paint();
  }, 400);

  return () => {
    off();
    cancelAnimationFrame(raf);
    window.clearInterval(noteTimer);
    window.clearTimeout(saveTimer);
    document.removeEventListener('keydown', onKey);
  };
}
