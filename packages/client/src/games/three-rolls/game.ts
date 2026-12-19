import { threeRolls } from '@wmg/rules';
import { h, svg } from '../../dom.js';
import { icons } from '../../icons.js';
import type { ThreeRollsPlayerView, ThreeRollsSession, ThreeRollsSnapshot } from './session.js';
import { playerName } from '../../i18n/names.js';
import { t } from '../../i18n/t.js';

const NS = 'http://www.w3.org/2000/svg';
const URGENT_MS = 5000;
const ROLL_ANIM_MS = 450;

/** 눈 위치 (viewBox 100×100) */
const PIPS: Record<number, readonly (readonly [number, number])[]> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
};

/** 주사위 눈 그림 */
function faceSvg(value: number): SVGElement {
  const node = document.createElementNS(NS, 'svg');
  node.setAttribute('viewBox', '0 0 100 100');
  node.setAttribute('aria-hidden', 'true');
  for (const [x, y] of PIPS[value] ?? []) {
    const c = document.createElementNS(NS, 'circle');
    c.setAttribute('cx', String(x));
    c.setAttribute('cy', String(y));
    c.setAttribute('r', '9');
    c.setAttribute('class', 'pip');
    node.append(c);
  }
  return node as SVGElement;
}

const parseDice = (s: string): number[] => s.split(',').map(Number).filter(threeRolls.isDie);

/**
 * 세 번 굴리기 게임 화면 (three-rolls.md 7장, 시안 2026-12-01). 참가자 칩은 업다운(ud-*)과 같은 틀을 쓴다.
 * 키보드: 1~5 고정, Space 다시 굴리기, K 멈추기
 */
const nm = (p: { nickname: string; isBot?: boolean } | undefined | null): string =>
  p ? playerName({ nickname: p.nickname, isBot: p.isBot ?? false }) : '';

export function mountThreeRollsGame(
  root: HTMLElement,
  session: ThreeRollsSession,
  onExit: () => void,
): () => void {
  let snap: ThreeRollsSnapshot = session.snapshot;
  /** 고정 표시 (라운드가 바뀌면 지운다) */
  let held: boolean[] = Array.from({ length: threeRolls.DICE_COUNT }, () => false);
  let heldRound = '';
  let lastDiceKey = '';
  let rollingUntil = 0;
  let raf = 0;
  let rollTimer = 0;

  const exit = h(
    'button',
    { class: 'btn btn-ghost back-link', type: 'button' },
    svg(icons.back),
    t('waiting.leave'),
  );
  exit.addEventListener('click', () => {
    const playing =
      (snap.view.phase === 'ROLLING' || snap.view.phase === 'REVEAL') && (me()?.seat ?? -1) >= 0;
    if (!playing || confirm(t('threeRolls.game.01'))) onExit();
  });
  const conn = h('span', { class: 'hint' });
  const count = h('span', { class: 'ud-count' });
  const bar = h('header', { class: 'statusbar ud-bar' }, exit, conn, count);
  const body = h('div', { class: 'ud-body' });
  root.replaceChildren(h('div', { class: 'ud' }, bar, body));

  function me(): ThreeRollsPlayerView | undefined {
    return snap.view.players.find((p) => p.id === snap.me);
  }
  const seated = () => snap.view.players.filter((p) => p.seat >= 0).sort((a, b) => a.seat - b.seat);
  const nameOf = (id: string) => nm(snap.view.players.find((p) => p.id === id));
  const seatOf = (id: string) => snap.view.players.find((p) => p.id === id)?.seat ?? 0;
  const initial = (id: string) => (id === snap.me ? t('waiting.metaMe') : ([...nameOf(id)][0] ?? ''));
  const modeText = () =>
    snap.view.options.mode === 'survival' ? t('threeRolls.game.02') : t('threeRolls.game.03');

  /** 내 주사위 (서버가 알려 준 값) */
  function myDice() {
    const d = snap.myDice;
    return d && d.roundId === snap.view.roundId ? d : null;
  }

  function canAct(): boolean {
    const m = me();
    const d = myDice();
    return (
      snap.view.phase === 'ROLLING' && Boolean(m && m.seat >= 0 && m.inRound) && Boolean(d) && !d?.confirmed
    );
  }

  function canReroll(): boolean {
    const d = myDice();
    return canAct() && Boolean(d && d.rerollsLeft > 0) && held.some((x) => !x);
  }

  function toggleHold(i: number): void {
    if (!canAct()) return;
    held = held.map((x, k) => (k === i ? !x : x));
    paint();
  }

  function doReroll(): void {
    if (!canReroll()) return;
    session.send('reroll', { held: [...held], roundId: snap.view.roundId });
  }

  function doStand(): void {
    if (!canAct()) return;
    session.send('stand', { roundId: snap.view.roundId });
  }

  function onKey(e: KeyboardEvent): void {
    if (e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement) return;
    if (e.metaKey || e.ctrlKey || e.altKey || !canAct()) return;
    if (e.key >= '1' && e.key <= '5') {
      toggleHold(Number(e.key) - 1);
      e.preventDefault();
    } else if (e.key === ' ') {
      doReroll();
      e.preventDefault();
    } else if (e.key === 'k' || e.key === 'K') {
      doStand();
      e.preventDefault();
    }
  }
  document.addEventListener('keydown', onKey);

  // ───── 그리기 ─────

  function die(value: number, opts: { mini?: boolean; hold?: boolean; dim?: boolean; no?: number } = {}) {
    return h(
      'span',
      { class: `tr-die${opts.mini ? ' mini' : ''}${opts.hold ? ' hold' : ''}${opts.dim ? ' dim' : ''}` },
      faceSvg(value),
    );
  }

  /** 다른 참가자 칩: 합계와 남은 횟수, 확정하면 초록 (TR-05) */
  function othersView(): HTMLElement {
    const v = snap.view;
    const chips = seated()
      .filter((p) => p.id !== snap.me)
      .map((p) => {
        const live = v.phase === 'ROLLING' && p.inRound;
        const tag =
          p.replaced || p.autopilot
            ? t('party.tagBotTook')
            : p.isBot
              ? t('waiting.metaBot')
              : !p.connected
                ? t('party.tagOffline')
                : '';
        const status = p.eliminated
          ? t('threeRolls.game.04')
          : live
            ? p.confirmed
              ? t('threeRolls.game.05', { sum: p.sum })
              : t('threeRolls.game.06', { sum: p.sum, rerollsLeft: p.rerollsLeft })
            : '';
        return h(
          'div',
          {
            class: `tr-oc${live && p.confirmed ? ' done' : ''}${p.eliminated ? ' out' : ''}`,
            'data-testid': 'tr-chip',
            'aria-label': `${nm(p)}${status ? `, ${status}` : ''}`,
          },
          h(
            'b',
            {},
            nm(p),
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
          h('span', { class: 'st' }, status || ' '),
        );
      });
    return h('div', { class: 'tr-others', 'aria-label': t('threeRolls.game.07') }, ...chips);
  }

  function headView(): HTMLElement {
    const v = snap.view;
    const alive = seated().filter((p) => p.inRound);
    const done = alive.filter((p) => p.confirmed).length;
    const round = v.options.mode === 'survival' ? t('threeRolls.game.08', { v: v.round }) : '';
    const redo = v.redo > 0 ? t('threeRolls.game.09') : '';
    return h(
      'div',
      { class: 'th-head' },
      h(
        'div',
        { class: 'th-lab' },
        h(
          'span',
          { 'data-testid': 'tr-status' },
          t('threeRolls.game.10', { v: round, redo, modeText: modeText(), done, alive: alive.length }),
        ),
        h('span', { 'data-seconds': '' }),
      ),
      h('div', { class: 'th-bar' }, h('i', { 'data-timer': '' })),
    );
  }

  /** 내 주사위, 합계, 남은 횟수 */
  function stageView(): HTMLElement {
    const m = me();
    const d = myDice();
    if (!m || m.seat < 0 || !m.inRound || !d) {
      return h(
        'div',
        { class: 'tr-stage tr-watch' },
        h(
          'p',
          { class: 'tr-left' },
          m && m.seat >= 0 && m.eliminated ? t('threeRolls.game.11') : t('threeRolls.game.12'),
        ),
      );
    }
    const confirmed = d.confirmed;
    const sum = threeRolls.sumOf(d.dice);
    const left = confirmed
      ? d.rerollsLeft === 0
        ? t('threeRolls.game.13')
        : t('threeRolls.game.14')
      : t('threeRolls.game.15', { rerollsLeft: d.rerollsLeft });
    const dice = h(
      'div',
      { class: 'tr-dice', role: 'group', 'aria-label': t('threeRolls.game.16') },
      ...d.dice.map((value, i) => {
        const isHeld = held[i] === true && !confirmed;
        const b = h(
          'button',
          {
            class: `tr-die${isHeld ? ' hold' : ''}${confirmed ? ' dim' : ''}`,
            type: 'button',
            disabled: !canAct(),
            'data-testid': `tr-die-${i}`,
            'aria-pressed': String(isHeld),
            'aria-label': isHeld
              ? t('threeRolls.aria.dieHeld', { i: i + 1, value })
              : t('threeRolls.aria.die', { i: i + 1, value }),
          },
          h('span', { class: 'no', 'aria-hidden': 'true' }, String(i + 1)),
          faceSvg(value),
          isHeld ? h('span', { class: 'tg', 'aria-hidden': 'true' }, t('threeRolls.game.17')) : null,
        );
        b.addEventListener('click', () => toggleHold(i));
        return b;
      }),
    );
    return h(
      'div',
      { class: `tr-stage${Date.now() < rollingUntil ? ' rolling' : ''}${confirmed ? ' confirmed' : ''}` },
      dice,
      h(
        'div',
        { class: 'tr-sum', 'aria-live': 'polite' },
        t('threeRolls.game.18'),
        h('b', { 'data-testid': 'tr-sum' }, String(sum)),
      ),
      h('p', { class: `tr-left${confirmed ? ' ok' : ''}`, 'data-testid': 'tr-left' }, left),
    );
  }

  function buttonsView(): HTMLElement {
    const reroll = h(
      'button',
      { class: 'btn btn-primary', type: 'button', disabled: !canReroll(), 'data-testid': 'tr-reroll' },
      t('threeRolls.game.19'),
    );
    const stand = h(
      'button',
      { class: 'btn', type: 'button', disabled: !canAct(), 'data-testid': 'tr-stand' },
      myDice()?.confirmed ? t('threeRolls.game.20') : t('threeRolls.game.21'),
    );
    reroll.addEventListener('click', doReroll);
    stand.addEventListener('click', doStand);
    return h('div', { class: 'tr-btns' }, reroll, stand);
  }

  /** 공개: 모든 주사위와 합계 순위 (TR-06). 같은 합계는 공동 순위 */
  function revealView(): HTMLElement {
    const v = snap.view;
    const sums = v.reveal.rolls.map((r) => r.sum);
    const ranks = threeRolls.rankBySum(sums);
    const out = new Set(v.reveal.out.split(',').filter(Boolean));
    return h(
      'div',
      { class: 'tr-rank', 'data-testid': 'tr-rank' },
      ...v.reveal.rolls.map((r, i) =>
        h(
          'div',
          {
            class: `tr-row${ranks[i] === 1 && !v.reveal.redo ? ' first' : ''}${out.has(r.playerId) ? ' out' : ''}`,
          },
          h('span', { class: 'n' }, String(ranks[i])),
          h(
            'span',
            { class: `avatar tone-${(seatOf(r.playerId) % 6) + 1}`, 'aria-hidden': 'true' },
            initial(r.playerId),
          ),
          h(
            'div',
            { class: 'mid' },
            h(
              'b',
              {},
              nameOf(r.playerId),
              r.isAuto ? h('span', { class: 'ud-auto' }, t('party.autoTag')) : null,
            ),
            h('div', { class: 'ds' }, ...parseDice(r.dice).map((x) => die(x, { mini: true }))),
            out.has(r.playerId) ? h('small', {}, t('threeRolls.game.22')) : null,
          ),
          h('span', { class: 's' }, String(r.sum)),
        ),
      ),
    );
  }

  function noteView(): HTMLElement | null {
    const v = snap.view;
    if (v.phase === 'REVEAL' && v.hasReveal) {
      if (v.reveal.redo) return h('div', { class: 'tr-note', role: 'status' }, t('threeRolls.game.23'));
      const out = v.reveal.out.split(',').filter(Boolean);
      if (out.length > 0)
        return h(
          'div',
          { class: 'tr-note danger', role: 'status', 'data-testid': 'tr-out' },
          t('threeRolls.game.24', { join: out.map(nameOf).join(', ') }),
        );
    }
    if (v.phase === 'ROLLING' && v.redo > 0)
      return h('div', { class: 'tr-note', role: 'status' }, t('threeRolls.game.25'));
    if (v.phase === 'ROLLING' && me()?.autopilot)
      return h('div', { class: 'tr-note', role: 'status' }, t('threeRolls.game.26'));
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
    const card = won
      ? h(
          'section',
          { class: 'th-hit pass', 'data-testid': 'result' },
          h('div', { class: 'ud-pass-ic' }, svg(icons.check)),
          h('p', { class: 't' }, winners.length > 1 ? t('threeRolls.game.27') : t('threeRolls.game.28')),
          h(
            'p',
            { class: 's' },
            v.options.mode === 'survival' ? t('threeRolls.game.29') : t('threeRolls.game.30'),
          ),
        )
      : h(
          'section',
          { class: 'th-hit', 'data-testid': 'result' },
          h(
            'p',
            { class: 't' },
            played
              ? t('threeRolls.game.31', { rank })
              : t('threeRolls.game.32', { join: winners.map((p) => nm(p)).join(', ') }),
          ),
          h(
            'p',
            { class: 's' },
            winners.length > 0 ? t('threeRolls.game.33', { join: winners.map((p) => nm(p)).join(', ') }) : '',
          ),
        );
    return h(
      'div',
      { class: 'ud-result' },
      card,
      h('div', { class: 'result-actions' }, leave, again),
      h(
        'div',
        { class: 'tr-rank', 'data-testid': 'tr-final' },
        ...ranked.map((p) => {
          const r = v.reveal.rolls.find((x) => x.playerId === p.id);
          return h(
            'div',
            { class: `tr-row${p.rank === 1 ? ' first' : ''}` },
            h('span', { class: 'n' }, String(p.rank)),
            h('span', { class: `avatar tone-${(p.seat % 6) + 1}`, 'aria-hidden': 'true' }, initial(p.id)),
            h('div', { class: 'mid' }, h('b', {}, nm(p))),
            h('span', { class: 's' }, v.options.mode === 'single' && r ? String(r.sum) : ''),
          );
        }),
      ),
    );
  }

  function paint(): void {
    // 화면을 다시 그리면 눌러 둔 버튼이 사라지므로, 키보드 사용자가 자리를 잃지 않게 같은 버튼에 포커스를 돌려준다
    const focusId =
      document.activeElement instanceof HTMLElement ? document.activeElement.dataset.testid : undefined;
    draw();
    if (focusId) body.querySelector<HTMLElement>(`[data-testid="${focusId}"]:not(:disabled)`)?.focus();
  }

  function draw(): void {
    const v = snap.view;
    conn.replaceChildren(snap.connection === 'online' ? '' : svg(icons.offline));
    count.textContent =
      v.phase === 'ROLLING' || v.phase === 'REVEAL'
        ? v.options.mode === 'survival'
          ? t('threeRolls.game.34', { v: v.round })
          : modeText()
        : '';
    if (v.phase === 'GAME_OVER') {
      body.className = 'ud-body over';
      body.replaceChildren(resultView());
      return;
    }
    body.className = 'ud-body tr-body';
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
              h('div', { class: 'th-lab' }, h('span', {}, t('threeRolls.game.35')), h('span', {})),
            )
          : headView(),
        reveal ? revealView() : stageView(),
        reveal ? '' : buttonsView(),
      ),
    );
    tick();
  }

  function tick(): void {
    cancelAnimationFrame(raf);
    const v = snap.view;
    const timer = body.querySelector<HTMLElement>('[data-timer]');
    const secs = body.querySelector<HTMLElement>('[data-seconds]');
    if (timer && v.phase === 'ROLLING' && v.deadline > 0) {
      const left = Math.max(0, v.deadline - session.serverNow());
      timer.style.transform = `scaleX(${Math.min(1, left / (v.options.roundSeconds * 1000))})`;
      timer.parentElement?.classList.toggle('urgent', left <= URGENT_MS);
      if (secs) secs.textContent = t('threeRolls.game.36', { left: Math.ceil(left / 1000) });
    }
    raf = requestAnimationFrame(tick);
  }

  const off = session.subscribe((s) => {
    snap = s;
    if (s.view.roundId !== heldRound) {
      heldRound = s.view.roundId;
      held = Array.from({ length: threeRolls.DICE_COUNT }, () => false);
      lastDiceKey = '';
    }
    // 새 눈이 오면 잠깐 흔들린다 (움직임 줄이기는 CSS가 막는다)
    const d = myDice();
    const key = d ? `${d.dice.join('')}:${d.rerollsLeft}` : '';
    if (d && lastDiceKey && key !== lastDiceKey) {
      rollingUntil = Date.now() + ROLL_ANIM_MS;
      window.clearTimeout(rollTimer);
      rollTimer = window.setTimeout(paint, ROLL_ANIM_MS + 20);
    }
    lastDiceKey = key;
    paint();
  });

  return () => {
    off();
    cancelAnimationFrame(raf);
    window.clearTimeout(rollTimer);
    document.removeEventListener('keydown', onKey);
  };
}
