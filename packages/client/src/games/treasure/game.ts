import { treasure } from '@wmg/rules';
import { h, svg } from '../../dom.js';
import { icons } from '../../icons.js';
import type { TreasurePlayerView, TreasureSession, TreasureSnapshot } from './session.js';
import { playerName } from '../../i18n/names.js';
import { t } from '../../i18n/t.js';

const NS = 'http://www.w3.org/2000/svg';
const N = treasure.GRID_SIZE;
const COLS = 'ABCDEFGHI';
const URGENT_MS = 5000;

/** SVG 요소 만들기. style은 CSSOM으로 넣는다 (CSP style-src 'self'에서 인라인 style 속성은 막힌다) */
function svgEl(tag: string, attrs: Record<string, string>, ...children: Node[]): SVGElement {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'style') {
      if (v) (node as SVGElement).style.cssText = v;
    } else node.setAttribute(k, v);
  }
  node.append(...children);
  return node as SVGElement;
}

/** 보물 아이콘 (보석) */
function gemSvg(className: string): SVGElement {
  const node = document.createElementNS(NS, 'svg');
  node.setAttribute('viewBox', '0 0 24 24');
  node.setAttribute('aria-hidden', 'true');
  node.setAttribute('class', className);
  node.setAttribute('fill', 'currentColor');
  const body = document.createElementNS(NS, 'path');
  body.setAttribute('d', 'M6 3h12l4 6-10 12L2 9z');
  body.setAttribute('opacity', '.9');
  const lines = document.createElementNS(NS, 'path');
  lines.setAttribute('d', 'M2 9h20M9 9l3-6 3 6M9 9l3 12 3-12');
  lines.setAttribute('fill', 'none');
  lines.setAttribute('stroke', '#fff');
  lines.setAttribute('stroke-width', '1.2');
  lines.setAttribute('opacity', '.7');
  node.append(body, lines);
  return node;
}

const label = (x: number, y: number) => treasure.cellLabel({ x, y });
const FREE = treasure.FREE_MAX;
const clampFree = (v: number) => Math.min(FREE, Math.max(0, Math.round(v)));

/**
 * 보물 찾기 게임 화면 (treasure.md 8장, 시안 2026-11-28). 업다운·풍선과 같은 틀(참가자 칩, 파티 공통 결과).
 * 키보드: 방향키로 칸 이동, Enter로 선택, Space로 확정
 */
const nm = (p: { nickname: string; isBot?: boolean } | undefined | null): string =>
  p ? playerName({ nickname: p.nickname, isBot: p.isBot ?? false }) : '';

export function mountTreasureGame(
  root: HTMLElement,
  session: TreasureSession,
  onExit: () => void,
): () => void {
  let snap: TreasureSnapshot = session.snapshot;
  /** 키보드 커서 */
  let cursor: { x: number; y: number } | null = null;
  /** 서버 응답 전에 바로 보이게 하는 내가 방금 누른 칸 */
  let local: { roundId: string; x: number; y: number } | null = null;
  let raf = 0;
  /** 자유 모드: 판을 누른 채 끄는 중이면 서버 상태가 와도 화면을 다시 그리지 않는다 (끌기가 끊긴다) */
  let dragging = false;

  const isFree = () => snap.view.options.mode === 'free';
  const km = (distSq: number) => treasure.distanceLabel(distSq, snap.view.options.mode);
  /** 위치 이름: 칸 모드는 "E4", 자유 모드는 이름이 없다 */
  const spotName = (x: number, y: number) => (isFree() ? '' : label(x, y));

  const exit = h(
    'button',
    { class: 'btn btn-ghost back-link', type: 'button' },
    svg(icons.back),
    t('waiting.leave'),
  );
  exit.addEventListener('click', () => {
    const playing =
      (snap.view.phase === 'PICKING' || snap.view.phase === 'REVEAL') && (me()?.seat ?? -1) >= 0;
    if (!playing || confirm(t('treasure.game.01'))) onExit();
  });
  const conn = h('span', { class: 'hint' });
  const count = h('span', { class: 'ud-count' });
  const bar = h('header', { class: 'statusbar ud-bar' }, exit, conn, count);
  const body = h('div', { class: 'ud-body' });
  root.replaceChildren(h('div', { class: 'ud' }, bar, body));

  function me(): TreasurePlayerView | undefined {
    return snap.view.players.find((p) => p.id === snap.me);
  }

  const seated = () => snap.view.players.filter((p) => p.seat >= 0).sort((a, b) => a.seat - b.seat);
  const nameOf = (id: string) => nm(snap.view.players.find((p) => p.id === id));

  /** 내 현재 선택 (서버가 받은 값, 아니면 방금 누른 값) */
  function myCell(): { x: number; y: number; locked: boolean } | null {
    const v = snap.view;
    const p = snap.myPick;
    if (p && p.roundId === v.roundId) return { x: p.x, y: p.y, locked: p.locked };
    if (local && local.roundId === v.roundId) return { x: local.x, y: local.y, locked: false };
    return null;
  }

  function canPick(): boolean {
    const m = me();
    const mine = myCell();
    return snap.view.phase === 'PICKING' && Boolean(m && m.seat >= 0 && m.inRound) && !mine?.locked;
  }

  function pickCell(x: number, y: number): void {
    if (!canPick()) return;
    local = { roundId: snap.view.roundId, x, y };
    session.send('pick', { x, y, roundId: snap.view.roundId });
    cursor = { x, y };
    paint();
  }

  function lockPick(): void {
    if (!canPick() || !myCell()) return;
    session.send('lock_pick', { roundId: snap.view.roundId });
  }

  function onKey(e: KeyboardEvent): void {
    if (e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement) return;
    if (e.metaKey || e.ctrlKey || e.altKey || !canPick()) return;
    const steps: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const d = steps[e.key];
    if (d) {
      const free = isFree();
      // BH-31: 자유 모드는 방향키 10, Shift+방향키 1 (13-3)
      const unit = free ? (e.shiftKey ? 1 : 10) : 1;
      const start = cursor ?? myCell() ?? (free ? { x: FREE / 2, y: FREE / 2 } : { x: 4, y: 4 });
      const max = free ? FREE : N - 1;
      cursor = {
        x: Math.min(max, Math.max(0, start.x + d[0] * unit)),
        y: Math.min(max, Math.max(0, start.y + d[1] * unit)),
      };
      paint();
      e.preventDefault();
    } else if (e.key === 'Enter' && cursor) {
      pickCell(cursor.x, cursor.y);
      e.preventDefault();
    } else if (e.key === ' ') {
      lockPick();
      e.preventDefault();
    }
  }
  document.addEventListener('keydown', onKey);

  // ───── 그리기 ─────

  function playersView(): HTMLElement {
    const v = snap.view;
    const picking = v.phase === 'PICKING';
    return h(
      'div',
      {
        class: `ud-players${seated().length > 6 ? ' ten' : ''}${seated().length > 10 ? ' twelve' : ''}`,
        'aria-label': t('waiting.players'),
      },
      ...seated().map((p) => {
        const out = picking && v.replay > 0 && !p.inRound;
        const tag =
          p.replaced || p.autopilot
            ? t('party.tagBotTook')
            : p.isBot
              ? t('waiting.metaBot')
              : !p.connected
                ? t('party.tagOffline')
                : '';
        return h(
          'div',
          {
            class: `ud-p${out ? ' pass' : ''}${p.id === snap.me ? ' me' : ''}`,
            'aria-label':
              p.locked && out
                ? t('treasure.aria.chipLockedOut', { name: nm(p) })
                : p.locked
                  ? t('treasure.aria.chipLocked', { name: nm(p) })
                  : out
                    ? t('treasure.aria.chipOut', { name: nm(p) })
                    : t('treasure.aria.chip', { name: nm(p) }),
          },
          h(
            'span',
            { class: `avatar tone-${(p.seat % 6) + 1}`, 'aria-hidden': 'true' },
            p.id === snap.me ? t('waiting.metaMe') : ([...p.nickname][0] ?? ''),
          ),
          h('span', { class: 'nm' }, nm(p)),
          tag
            ? h(
                'span',
                {
                  class: `ud-tag${tag === t('party.tagOffline') ? ' off' : ''}${tag === t('waiting.metaBot') ? ' plain' : ''}`,
                },
                tag,
              )
            : null,
          picking && p.inRound && p.locked ? h('span', { class: 'chk', 'aria-hidden': 'true' }, '✓') : null,
        );
      }),
    );
  }

  /** 9×9 판. 선택 단계에서는 내 선택만, 공개 때는 보물과 모든 선택 */
  function boardView(reveal: boolean): HTMLElement {
    if (isFree()) return freeBoardView(reveal);
    const v = snap.view;
    const mine = myCell();
    const near = new Set(v.reveal.near.split(',').filter(Boolean));
    const byCell = new Map<string, TreasureSnapshot['view']['reveal']['picks'][number][]>();
    if (reveal)
      for (const p of v.reveal.picks) {
        const k = `${p.x},${p.y}`;
        byCell.set(k, [...(byCell.get(k) ?? []), p]);
      }
    const grid = h('div', { class: 'th-grid', role: 'grid', 'aria-label': t('treasure.game.02') });
    const enabled = !reveal && canPick();
    for (let y = 0; y < N; y += 1)
      for (let x = 0; x < N; x += 1) {
        const isMine = !reveal && mine?.x === x && mine.y === y;
        const isTreasure = reveal && v.reveal.treasureX === x && v.reveal.treasureY === y;
        const picks = byCell.get(`${x},${y}`) ?? [];
        const cls = ['th-cell'];
        if (isMine) cls.push(mine?.locked ? 'locked' : 'sel');
        if (isTreasure) cls.push('treasure');
        if (!reveal && cursor?.x === x && cursor.y === y && !isMine) cls.push('cursor');
        const cell = h('button', {
          class: cls.join(' '),
          type: 'button',
          disabled: !enabled,
          'data-cell': `${x},${y}`,
          'aria-label':
            isMine && isTreasure
              ? t('treasure.aria.cellMineTreasure', { label: label(x, y) })
              : isMine
                ? t('treasure.aria.cellMine', { label: label(x, y) })
                : isTreasure
                  ? t('treasure.aria.cellTreasure', { label: label(x, y) })
                  : t('treasure.aria.cell', { label: label(x, y) }),
          'aria-pressed': isMine ? 'true' : null,
        });
        if (isMine) cell.append(h('span', {}, '●'));
        else if (!reveal && x === 0) cell.append(String(y + 1));
        if (isTreasure)
          cell.append(
            gemSvg('gem'),
            h('span', { class: 'th-tlab', 'aria-hidden': 'true' }, t('treasure.game.03')),
          );
        for (const p of picks) {
          const seat = snap.view.players.find((q) => q.id === p.playerId)?.seat ?? 0;
          cell.append(
            h(
              'span',
              {
                class: `avatar dot tone-${(seat % 6) + 1}${near.has(p.playerId) ? ' near' : ''}${isTreasure ? ' corner' : ''}`,
                'aria-hidden': 'true',
              },
              p.playerId === snap.me ? t('waiting.metaMe') : ([...nameOf(p.playerId)][0] ?? ''),
            ),
          );
        }
        if (enabled) cell.addEventListener('click', () => pickCell(x, y));
        grid.append(cell);
      }
    const axis = h(
      'div',
      { class: 'th-axis', 'aria-hidden': 'true' },
      ...[...COLS].map((c) => h('span', {}, c)),
    );
    if (!reveal) return h('div', { class: 'th-board' }, axis, grid);
    return h(
      'div',
      { class: 'th-board' },
      axis,
      h('div', { class: 'th-gridwrap' }, grid, distanceLines(near)),
    );
  }

  /**
   * 자유 위치 판 (13-3). 눌러서 점을 놓고, 떼기 전에 끌어서 맞춘다. 끄는 동안 점 위(가까우면 아래)에
   * 확대 말풍선이 좌표를 보여 준다. 서버에는 손가락을 뗄 때 한 번만 보낸다
   */
  function freeBoardView(reveal: boolean): HTMLElement {
    const v = snap.view;
    const mine = myCell();
    const enabled = !reveal && canPick();
    const near = new Set(v.reveal.near.split(',').filter(Boolean));
    const board = h('div', {
      class: `th-free${enabled ? '' : ' off'}`,
      role: 'group',
      tabindex: enabled ? '0' : null,
      'data-testid': 'th-free',
      'aria-label': t('treasure.game.04'),
    });
    const at = (x: number, y: number) => `left:${x / 10}%;top:${y / 10}%`;
    const pt = h('span', { class: 'th-pt', 'aria-hidden': 'true', 'data-testid': 'th-pt' });
    const setPt = (x: number, y: number, kind: 'sel' | 'locked' | 'cursor') => {
      pt.hidden = false;
      pt.className = `th-pt${kind === 'sel' ? '' : ` ${kind}`}`;
      pt.style.left = `${x / 10}%`;
      pt.style.top = `${y / 10}%`;
    };
    pt.hidden = true;
    if (!reveal) {
      if (mine) setPt(mine.x, mine.y, mine.locked ? 'locked' : 'sel');
      else if (cursor) setPt(cursor.x, cursor.y, 'cursor');
      if (mine && !mine.locked && cursor && (cursor.x !== mine.x || cursor.y !== mine.y)) {
        // 방향키로 옮기는 중: 놓기 전 위치를 점선 원으로
        setPt(cursor.x, cursor.y, 'cursor');
      }
      board.append(pt);
    }
    const wrap = h('div', { class: 'th-free-wrap' }, board);
    if (reveal) {
      board.append(distanceLines(near));
      board.append(
        h(
          'span',
          {
            class: 'th-gem',
            style: at(v.reveal.treasureX, v.reveal.treasureY),
            'aria-label': t('treasure.game.03'),
          },
          gemSvg('gem'),
        ),
      );
      for (const p of v.reveal.picks) {
        const seat = v.players.find((q) => q.id === p.playerId)?.seat ?? 0;
        board.append(
          h(
            'span',
            {
              class: `avatar fdot tone-${(seat % 6) + 1}${near.has(p.playerId) ? ' near' : ''}`,
              style: at(p.x, p.y),
              'aria-hidden': 'true',
            },
            p.playerId === snap.me ? t('waiting.metaMe') : ([...nameOf(p.playerId)][0] ?? ''),
          ),
        );
      }
      return h('div', { class: 'th-board' }, wrap);
    }
    if (!enabled) return h('div', { class: 'th-board' }, wrap);

    const mag = h('div', { class: 'th-mag', 'aria-hidden': 'true' }, h('b', {}));
    mag.hidden = true;
    wrap.append(mag);
    let preview: { x: number; y: number } | null = null;
    const toPoint = (e: PointerEvent) => {
      const r = board.getBoundingClientRect();
      return {
        x: clampFree(((e.clientX - r.left) / r.width) * FREE),
        y: clampFree(((e.clientY - r.top) / r.height) * FREE),
      };
    };
    const showMag = (p: { x: number; y: number }) => {
      const bw = board.getBoundingClientRect();
      const ww = wrap.getBoundingClientRect();
      mag.hidden = false;
      mag.style.left = `${bw.left - ww.left + (p.x / FREE) * bw.width}px`;
      // 위쪽이 모자라면 점 아래에 띄운다
      const py = bw.top - ww.top + (p.y / FREE) * bw.height;
      mag.style.top = `${p.y < 270 ? py + 36 : py - 128}px`;
      mag.style.backgroundPosition = `${-(p.x * 0.02) % 10}px ${-(p.y * 0.02) % 10}px`;
      const lab = mag.querySelector('b');
      if (lab) lab.textContent = `${p.x}, ${p.y}`;
    };
    const move = (e: PointerEvent) => {
      preview = toPoint(e);
      setPt(preview.x, preview.y, 'sel');
      showMag(preview);
    };
    board.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      dragging = true;
      board.setPointerCapture(e.pointerId);
      move(e);
    });
    board.addEventListener('pointermove', (e) => {
      if (dragging) move(e);
    });
    board.addEventListener('pointerup', () => {
      dragging = false;
      mag.hidden = true;
      if (preview) pickCell(preview.x, preview.y);
      else paint();
    });
    board.addEventListener('pointercancel', () => {
      dragging = false;
      mag.hidden = true;
      paint();
    });
    return h('div', { class: 'th-board' }, wrap);
  }

  /**
   * 공개: 모든 선택에서 보물까지 점선을 잇고 직선 거리(칸)를 적는다 (2026-11-29).
   * 칸 중심은 (열 + 0.5) / 9 위치다. 가장 가까운 사람의 선은 굵은 빨강
   */
  function distanceLines(near: ReadonlySet<string>): HTMLElement {
    const v = snap.view;
    // 칸 모드는 칸 중심 (열 + 0.5), 자유 모드는 좌표 ÷ 1000, 둘 다 판 한 변을 N으로 본 값
    const pos = (v0: number) => (isFree() ? (v0 / FREE) * N : v0 + 0.5);
    const tx = pos(v.reveal.treasureX);
    const ty = pos(v.reveal.treasureY);
    const lines = svgEl(
      'svg',
      { class: 'th-lines', viewBox: `0 0 ${N} ${N}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' },
      ...v.reveal.picks.map((p) => {
        const seat = v.players.find((q) => q.id === p.playerId)?.seat ?? 0;
        return svgEl('line', {
          class: `th-line${near.has(p.playerId) ? ' near' : ''}`,
          style: near.has(p.playerId) ? '' : `color:var(--p${(seat % 6) + 1}-fg)`,
          x1: String(pos(p.x)),
          y1: String(pos(p.y)),
          x2: String(tx),
          y2: String(ty),
        });
      }),
    );
    const wrap = h('div', { class: 'th-lines-wrap', 'data-testid': 'th-lines' }, lines);
    for (const p of v.reveal.picks) {
      const seat = v.players.find((q) => q.id === p.playerId)?.seat ?? 0;
      // 보물 쪽에서 선의 62% 지점에 거리를 적는다 (보물 칸 근처에서 겹치는 것을 줄인다)
      const f = p.distSq === 0 ? 0 : 0.62;
      const lx = tx + (pos(p.x) - tx) * f;
      const ly = ty + (pos(p.y) - ty) * f + (p.distSq === 0 ? 0.55 : 0);
      wrap.append(
        h(
          'span',
          {
            class: `th-dist${near.has(p.playerId) ? ' near' : ''}`,
            style: `left:${((lx / N) * 100).toFixed(2)}%;top:${((ly / N) * 100).toFixed(2)}%;${near.has(p.playerId) ? '' : `color:var(--p${(seat % 6) + 1}-fg)`}`,
            'data-testid': `th-dist-${p.playerId === snap.me ? 'me' : seat}`,
          },
          km(p.distSq),
        ),
      );
    }
    return wrap;
  }

  function headView(): HTMLElement {
    const v = snap.view;
    const inRound = seated().filter((p) => p.inRound);
    const done = inRound.filter((p) => p.locked).length;
    const text =
      v.phase === 'PICKING'
        ? v.replay > 0
          ? t('treasure.head.pickingReplay', { n: v.replay, done, total: inRound.length })
          : t('treasure.head.picking', { done, total: inRound.length })
        : t('treasure.game.05');
    return h(
      'div',
      { class: 'th-head' },
      h(
        'div',
        { class: 'th-lab' },
        h('span', { 'data-testid': 'th-status' }, text),
        h('span', { 'data-seconds': '' }),
      ),
      h('div', { class: 'th-bar' }, h('i', { 'data-timer': '' })),
    );
  }

  function confirmView(): HTMLElement {
    const v = snap.view;
    const m = me();
    const mine = myCell();
    const inRound = seated().filter((p) => p.inRound);
    const done = inRound.filter((p) => p.locked).length;
    if (!m || m.seat < 0 || !m.inRound) {
      return h(
        'button',
        { class: 'btn th-confirm', type: 'button', disabled: true },
        m && m.seat >= 0 ? t('treasure.game.06') : t('party.spectating'),
      );
    }
    if (v.phase !== 'PICKING')
      return h('button', { class: 'btn th-confirm', type: 'button', disabled: true }, t('treasure.game.07'));
    if (mine?.locked)
      return h(
        'button',
        { class: 'btn th-confirm', type: 'button', disabled: true, 'data-testid': 'th-locked' },
        t('treasure.game.08', { done, inRound: inRound.length }),
      );
    const btn = h(
      'button',
      { class: 'btn btn-primary th-confirm', type: 'button', disabled: !mine, 'data-testid': 'th-confirm' },
      mine
        ? isFree()
          ? t('treasure.game.09')
          : t('treasure.game.10', { y: label(mine.x, mine.y) })
        : isFree()
          ? t('treasure.game.11')
          : t('treasure.game.12'),
    );
    btn.addEventListener('click', lockPick);
    return btn;
  }

  function rankView(): HTMLElement {
    const v = snap.view;
    const near = v.reveal.near.split(',').filter(Boolean);
    return h(
      'div',
      { class: 'th-rank', 'data-testid': 'th-rank' },
      ...v.reveal.picks.map((p, i) => {
        const seat = v.players.find((q) => q.id === p.playerId)?.seat ?? 0;
        const isNear = i === 0 || near.includes(p.playerId);
        return h(
          'div',
          { class: `row${isNear && p.distSq === (v.reveal.picks[0]?.distSq ?? -1) ? ' near' : ''}` },
          h(
            'span',
            { class: `avatar tone-${(seat % 6) + 1}`, 'aria-hidden': 'true' },
            p.playerId === snap.me ? t('waiting.metaMe') : ([...nameOf(p.playerId)][0] ?? ''),
          ),
          h('span', { class: 'nm' }, nameOf(p.playerId)),
          p.isAuto ? h('span', { class: 'ud-auto' }, t('party.autoTag')) : null,
          isNear && p.distSq === (v.reveal.picks[0]?.distSq ?? -1)
            ? h('span', { class: 'tag' }, t('treasure.game.13'))
            : null,
          h(
            'span',
            { class: 'd' },
            t('treasure.game.14', {
              y: spotName(p.x, p.y) ? `${spotName(p.x, p.y)} · ` : '',
              distSq: km(p.distSq),
            }),
          ),
        );
      }),
    );
  }

  function noteView(): HTMLElement | null {
    const v = snap.view;
    const names = (ids: string[]) => ids.map(nameOf).join(t('treasure.game.15'));
    if (v.phase === 'REVEAL' && v.hasReveal && v.reveal.tie) {
      const ids = v.reveal.near.split(',').filter(Boolean);
      return h('div', { class: 'th-note', role: 'status' }, t('treasure.game.16', { ids: names(ids) }));
    }
    if (v.phase === 'REVEAL' && v.hasReveal) {
      const win = v.reveal.picks[0];
      if (win)
        return h(
          'div',
          { class: 'th-note th-won', role: 'status', 'data-testid': 'th-won' },
          h(
            'b',
            {},
            win.playerId === snap.me
              ? t('treasure.game.17')
              : t('treasure.game.18', { playerId: nameOf(win.playerId) }),
          ),
          t('treasure.game.19', { distSq: km(win.distSq) }),
        );
    }
    if (v.phase === 'PICKING' && v.replay > 0) {
      const ids = seated()
        .filter((p) => p.inRound)
        .map((p) => p.id);
      return h('div', { class: 'th-note', role: 'status' }, t('treasure.game.20', { ids: names(ids) }));
    }
    const m = me();
    if (v.phase === 'PICKING' && m?.autopilot)
      return h('div', { class: 'th-note', role: 'status' }, t('treasure.game.21'));
    return null;
  }

  function resultView(): HTMLElement {
    const v = snap.view;
    const loser = v.players.find((p) => p.id === v.loserId);
    const mine = me();
    const played = Boolean(mine && mine.seat >= 0);
    const hit = v.loserId === snap.me;
    const spot = spotName(v.reveal.treasureX, v.reveal.treasureY);
    const again = h('button', { class: 'btn btn-primary', type: 'button' }, t('party.again'));
    again.addEventListener('click', () => session.send('rematch', {}));
    const leave = h('button', { class: 'btn', type: 'button' }, t('waiting.leave'));
    leave.addEventListener('click', onExit);
    const maxPick = v.reveal.picks.find((p) => p.playerId === v.loserId);
    const card = hit
      ? h(
          'section',
          { class: 'th-hit', 'data-testid': 'result' },
          h('div', { class: 'gemb' }, gemSvg('gem')),
          h('p', { class: 't', style: 'color:var(--danger)' }, t('party.win')),
          h(
            'p',
            { class: 's' },
            (spot ? t('treasure.hit.baseSpot', { spot }) : t('treasure.hit.base')) +
              (maxPick ? t('treasure.hit.dist', { km: km(maxPick.distSq) }) : '') +
              (v.tieBreak ? t('treasure.hit.tie') : ''),
          ),
        )
      : h(
          'section',
          { class: 'th-hit pass', 'data-testid': 'result' },
          h('div', { class: 'ud-pass-ic' }, svg(icons.check)),
          h('p', { class: 't' }, played ? t('party.pass') : t('treasure.game.22', { nickname: nm(loser) })),
          h(
            'p',
            { class: 's' },
            h('b', {}, nm(loser)),
            t('treasure.pass.rest') +
              (spot ? t('treasure.pass.spot', { spot }) : '') +
              (v.tieBreak ? t('treasure.pass.tie') : ''),
          ),
        );
    return h(
      'div',
      { class: 'ud-result' },
      card,
      h('div', { class: 'result-actions' }, leave, again),
      h('p', { class: 'ud-sum' }, t('treasure.game.23', { replay: v.replay + 1 })),
      rankView(),
    );
  }

  function paint(): void {
    const v = snap.view;
    conn.replaceChildren(snap.connection === 'online' ? '' : svg(icons.offline));
    count.textContent =
      v.phase === 'PICKING'
        ? t('treasure.game.24', { replay: v.replay + 1 })
        : v.phase === 'REVEAL'
          ? t('treasure.game.05')
          : '';
    if (v.phase === 'GAME_OVER') {
      body.className = 'ud-body over';
      body.replaceChildren(resultView());
      return;
    }
    body.className = 'ud-body th-body';
    const reveal = v.phase === 'REVEAL' && v.hasReveal;
    const main = h(
      'div',
      { class: 'ud-col main' },
      playersView(),
      noteView() ?? '',
      reveal
        ? h(
            'div',
            { class: 'th-head' },
            h('div', { class: 'th-lab' }, h('span', {}, t('treasure.game.05')), h('span', {})),
          )
        : headView(),
      boardView(reveal),
      reveal ? rankView() : confirmView(),
    );
    body.replaceChildren(main);
    tick();
  }

  function tick(): void {
    cancelAnimationFrame(raf);
    const v = snap.view;
    const timer = body.querySelector<HTMLElement>('[data-timer]');
    const secs = body.querySelector<HTMLElement>('[data-seconds]');
    if (timer && v.phase === 'PICKING' && v.deadline > 0) {
      const left = Math.max(0, v.deadline - session.serverNow());
      timer.style.transform = `scaleX(${Math.min(1, left / (v.options.pickSeconds * 1000))})`;
      timer.parentElement?.classList.toggle('urgent', left <= URGENT_MS);
      if (secs) secs.textContent = t('treasure.game.25', { left: Math.ceil(left / 1000) });
    }
    raf = requestAnimationFrame(tick);
  }

  const off = session.subscribe((s) => {
    snap = s;
    // 끄는 중에는 다시 그리지 않는다. 손가락을 떼면 pickCell/paint가 따라온다
    if (dragging && s.view.phase === 'PICKING') return;
    dragging = false;
    if (local && local.roundId !== s.view.roundId) local = null;
    if (s.view.phase !== 'PICKING') cursor = null;
    paint();
  });

  return () => {
    off();
    cancelAnimationFrame(raf);
    document.removeEventListener('keydown', onKey);
  };
}
