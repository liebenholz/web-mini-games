import { duel } from '@wmg/rules';
import { h, svg } from '../../dom.js';
import { icons } from '../../icons.js';
import type { DuelPlayerView, DuelSession, DuelSnapshot } from './session.js';

const URGENT_MS = 5000;
const SVG_NS = 'http://www.w3.org/2000/svg';
/** 방향 번호 → 화살표 (duel.DUEL_DIRS와 같은 순서) */
const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'] as const;
const DIR_NAMES = [
  '위',
  '오른쪽 위',
  '오른쪽',
  '오른쪽 아래',
  '아래',
  '왼쪽 아래',
  '왼쪽',
  '왼쪽 위',
] as const;
/** 방향 버튼 배치: 3×3 가운데는 라벨 */
const PAD_ORDER: readonly number[] = [7, 0, 1, 6, -1, 2, 5, 4, 3];

interface Draft {
  roundId: string;
  x: number | null;
  y: number | null;
  dir: number | null;
}

/**
 * 사선 결투 게임 화면 (duel.md 7장, 시안 2026-12-06). 참가자 칩은 세 번 굴리기(tr-oc), 타이머는 보물 찾기(th-*)를 같이 쓴다.
 * 키보드: 방향키로 칸 이동, Q/E로 방향 돌리기, Space(또는 Enter)로 확정
 */
export function mountDuelGame(root: HTMLElement, session: DuelSession, onExit: () => void): () => void {
  let snap: DuelSnapshot = session.snapshot;
  /** 고르는 중인 칸과 방향 (확정 전). 라운드가 바뀌면 지운다 */
  let draft: Draft | null = null;
  let raf = 0;

  const exit = h('button', { class: 'btn btn-ghost back-link', type: 'button' }, svg(icons.back), '나가기');
  exit.addEventListener('click', () => {
    const playing =
      (snap.view.phase === 'CHOOSING' || snap.view.phase === 'REVEAL') && (me()?.seat ?? -1) >= 0;
    if (!playing || confirm('게임에서 나갈까요? 봇이 이어서 합니다.')) onExit();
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
  const nameOf = (id: string) => snap.view.players.find((p) => p.id === id)?.nickname ?? '';
  const seatOf = (id: string) => snap.view.players.find((p) => p.id === id)?.seat ?? 0;
  const initial = (id: string) => (id === snap.me ? '나' : ([...nameOf(id)][0] ?? ''));
  const size = () => snap.view.options.boardSize;
  const roundText = () => `${snap.view.round} / ${snap.view.options.maxRounds}라운드`;
  const alivePlayers = () => seated().filter((p) => p.outRound === 0);

  /** 지금 화면에 보이는 내 선택: 누르는 중인 값, 없으면 서버가 받아 둔 값 (재접속 뒤) */
  function current(): { x: number | null; y: number | null; dir: number | null } {
    if (draft && draft.roundId === snap.view.roundId) return draft;
    const a = snap.myAim;
    if (a && a.roundId === snap.view.roundId && a.x >= 0)
      return { x: a.x, y: a.y, dir: a.dir >= 0 ? a.dir : null };
    return { x: null, y: null, dir: null };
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

  function edit(next: Partial<Omit<Draft, 'roundId'>>): void {
    if (!canAct()) return;
    const c = current();
    draft = { roundId: snap.view.roundId, x: c.x, y: c.y, dir: c.dir, ...next };
    // DU-02: 칸과 방향이 모두 정해지면 서버에도 알린다 (확정 전에는 몇 번이든 바꿀 수 있다)
    if (draft.x !== null && draft.y !== null && draft.dir !== null)
      session.send('aim', { x: draft.x, y: draft.y, dir: draft.dir, roundId: draft.roundId });
    paint();
  }

  function confirmAim(): void {
    if (!canAct()) return;
    const c = current();
    if (c.x === null || c.y === null || c.dir === null) return;
    session.send('aim', { x: c.x, y: c.y, dir: c.dir, roundId: snap.view.roundId });
    session.send('lock_aim', { roundId: snap.view.roundId });
  }

  function onKey(e: KeyboardEvent): void {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.metaKey || e.ctrlKey || e.altKey || !canAct()) return;
    const onButton = e.target instanceof HTMLButtonElement;
    const c = current();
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
      { class: 'lu-others', 'aria-label': '참가자' },
      ...seated().map((p) => {
        const tag = p.replaced || p.autopilot ? '봇이 대신' : p.isBot ? '봇' : !p.connected ? '끊김' : '';
        const out = p.outRound > 0;
        const done = choosing && !out && p.inRound && p.locked;
        const status = out ? `${p.outRound}라운드 탈락` : done ? '확정' : choosing ? '선택 중' : '생존';
        return h(
          'div',
          {
            class: `tr-oc${done ? ' done' : ''}${out ? ' out' : ''}${p.id === snap.me ? ' me' : ''}`,
            'data-testid': 'du-chip',
            'aria-label': `${p.nickname}, ${status}`,
          },
          h(
            'b',
            {},
            p.id === snap.me ? '나' : p.nickname,
            tag
              ? h(
                  'span',
                  { class: `ud-tag${tag === '끊김' ? ' off' : ''}${tag === '봇' ? ' plain' : ''}` },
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
          `${roundText()} · 생존 ${alive.length}명 · ${done}/${alive.length} 확정`,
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
    const grid = h('div', { class: 'du-grid', role: 'group', 'aria-label': `${n}×${n} 판` });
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
            'aria-label': `${x + 1}열 ${y + 1}행${isMe ? ', 내 위치' : ''}`,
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
      { class: 'du-pad', role: 'group', 'aria-label': '방향' },
      ...PAD_ORDER.map((d) => {
        if (d < 0) return h('span', { class: 'mid', 'aria-hidden': 'true' }, '방향');
        const b = h(
          'button',
          {
            class: `du-dir${c.dir === d ? ' on' : ''}`,
            type: 'button',
            disabled: !enabled,
            'data-testid': `du-dir-${d}`,
            'aria-label': DIR_NAMES[d],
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
        `확정했어요 · 기다리는 중 (${done}/${alive.length})`,
      );
    const ready = c.x !== null && c.y !== null && c.dir !== null;
    const btn = h(
      'button',
      {
        class: 'btn btn-primary lu-confirm',
        type: 'button',
        disabled: !canAct() || !ready,
        'data-testid': 'du-confirm',
      },
      ready
        ? `(${(c.x ?? 0) + 1}, ${(c.y ?? 0) + 1}) ${ARROWS[c.dir ?? 0]} 방향으로 확정`
        : c.x === null
          ? '칸을 눌러 주세요'
          : '방향을 골라 주세요',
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
          m && m.outRound > 0 ? '탈락했어요 · 남은 사람의 선택을 지켜봐요' : '지켜보는 중',
        ),
        gridView('watch'),
        h('p', { class: 'du-hint' }, '공개 때 모든 사선이 보여요'),
      );
    }
    const locked = myLocked() || Boolean(m?.locked);
    return h(
      'div',
      { class: 'du-stage' },
      gridView('pick'),
      padView(),
      h(
        'p',
        { class: 'du-hint' },
        locked
          ? '확정했어요 · 다른 사람을 기다려요'
          : '내 위치와 방향은 나만 볼 수 있어요 · 연한 칸은 내 사선 미리 보기',
      ),
      confirmView(),
    );
  }

  /** 공개: 모든 사선이 순서대로 그어지고 맞은 사람에 ✕ */
  function revealView(): HTMLElement {
    const v = snap.view;
    const n = size();
    const aims = v.reveal.aims;
    const cells = new Map<string, typeof aims>();
    for (const a of aims) {
      const k = `${a.x},${a.y}`;
      cells.set(k, [...(cells.get(k) ?? []), a]);
    }
    const grid = h('div', { class: 'du-grid', 'aria-label': `${n}×${n} 판` });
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

  function noteView(): HTMLElement | null {
    const v = snap.view;
    if (v.phase === 'REVEAL' && v.hasReveal) {
      if (v.reveal.voided)
        return h(
          'div',
          { class: 'lu-note none', role: 'status', 'data-testid': 'du-note' },
          '서로를 모두 맞혀 전원이 탈락할 판정이에요 · 이 라운드는 무효예요',
        );
      const out = v.reveal.aims.filter((a) => a.hit).map((a) => a.playerId);
      if (out.length === 0)
        return h(
          'div',
          { class: 'lu-note none', role: 'status', 'data-testid': 'du-note' },
          '아무도 맞지 않았어요 · 다음 라운드로 가요',
        );
      const names = out.map((id) => (id === snap.me ? '나' : nameOf(id)));
      return h(
        'div',
        { class: `lu-note${out.includes(snap.me) ? ' bad' : ''}`, role: 'status', 'data-testid': 'du-note' },
        `탈락했어요 · ${names.join(', ')}`,
      );
    }
    if (v.phase === 'CHOOSING' && me()?.autopilot)
      return h(
        'div',
        { class: 'lu-note none', role: 'status' },
        '못 골라서 봇이 대신 정하고 있어요. 직접 고르면 돌려받아요',
      );
    return null;
  }

  function resultView(): HTMLElement {
    const v = snap.view;
    const mine = me();
    const played = Boolean(mine && mine.seat >= 0);
    const rank = mine?.rank ?? 0;
    const ranked = [...seated()].sort((a, b) => a.rank - b.rank || a.seat - b.seat);
    const winners = ranked.filter((p) => p.rank === 1);
    const again = h('button', { class: 'btn btn-primary', type: 'button' }, '다시 하기');
    again.addEventListener('click', () => session.send('rematch', {}));
    const leave = h('button', { class: 'btn', type: 'button' }, '나가기');
    leave.addEventListener('click', onExit);
    const won = played && rank === 1;
    const winnerNames = winners.map((p) => p.nickname).join(', ');
    const card = won
      ? h(
          'section',
          { class: 'th-hit pass', 'data-testid': 'result' },
          h('div', { class: 'ud-pass-ic' }, svg(icons.check)),
          h('p', { class: 't' }, winners.length > 1 ? '공동 1위!' : '1위!'),
          h('p', { class: 's' }, v.forced ? '라운드 상한까지 버텼어요' : '끝까지 살아남았어요'),
        )
      : h(
          'section',
          { class: 'th-hit', 'data-testid': 'result' },
          h('p', { class: 't' }, played ? `${rank}위` : `${winnerNames} 님 1위`),
          h('p', { class: 's' }, `1위는 ${winnerNames} 님이에요`),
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
            h('div', { class: 'mid' }, h('b', {}, p.nickname)),
            h('span', { class: 's' }, p.outRound === 0 ? '끝까지 생존' : `${p.outRound}라운드 탈락`),
          ),
        ),
      ),
      h(
        'p',
        { class: 'du-hint' },
        '같은 라운드에 탈락하면 공동 순위예요 · 상한에 닿으면 남은 사람이 공동 1위예요',
      ),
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
        h('div', { class: 'lu-note none', role: 'status', 'data-testid': 'du-starting' }, '곧 시작해요'),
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
              h('div', { class: 'th-lab' }, h('span', {}, `${roundText()} 공개`), h('span', {})),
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
      if (secs) secs.textContent = `${Math.ceil(left / 1000)}초 남음`;
    }
    raf = requestAnimationFrame(tick);
  }

  const off = session.subscribe((s) => {
    snap = s;
    if (draft && draft.roundId !== s.view.roundId) draft = null;
    paint();
  });

  return () => {
    off();
    cancelAnimationFrame(raf);
    document.removeEventListener('keydown', onKey);
  };
}
