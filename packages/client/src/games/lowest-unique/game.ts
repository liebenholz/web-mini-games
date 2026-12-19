import { h, svg } from '../../dom.js';
import { icons } from '../../icons.js';
import type { LowestUniquePlayerView, LowestUniqueSession, LowestUniqueSnapshot } from './session.js';
import { t } from '../../i18n/t.js';
import { playerName } from '../../i18n/names.js';

const URGENT_MS = 5000;

/**
 * 홀로 작은 수 게임 화면 (lowest-unique.md 7장, 시안 2026-12-01). 참가자 칩은 업다운(ud-*), 타이머는 보물 찾기(th-*)를 같이 쓴다.
 * 키보드: ←→로 숫자 이동, Space로 선택, Enter로 확정
 */
const nm = (p: { nickname: string; isBot?: boolean } | undefined | null): string =>
  p ? playerName({ nickname: p.nickname, isBot: p.isBot ?? false }) : '';

export function mountLowestUniqueGame(
  root: HTMLElement,
  session: LowestUniqueSession,
  onExit: () => void,
): () => void {
  let snap: LowestUniqueSnapshot = session.snapshot;
  /** 누른 숫자(아직 확정 전). 라운드가 바뀌면 지운다 */
  let sel: { roundId: string; n: number } | null = null;
  let cursor = 1;
  let raf = 0;

  const exit = h(
    'button',
    { class: 'btn btn-ghost back-link', type: 'button' },
    svg(icons.back),
    t('waiting.leave'),
  );
  exit.addEventListener('click', () => {
    const playing =
      (snap.view.phase === 'CHOOSING' || snap.view.phase === 'REVEAL') && (me()?.seat ?? -1) >= 0;
    if (!playing || confirm(t('lowestUnique.game.01'))) onExit();
  });
  const conn = h('span', { class: 'hint' });
  const count = h('span', { class: 'ud-count' });
  const bar = h('header', { class: 'statusbar ud-bar' }, exit, conn, count);
  const body = h('div', { class: 'ud-body' });
  root.replaceChildren(h('div', { class: 'ud' }, bar, body));

  function me(): LowestUniquePlayerView | undefined {
    return snap.view.players.find((p) => p.id === snap.me);
  }
  const seated = () => snap.view.players.filter((p) => p.seat >= 0).sort((a, b) => a.seat - b.seat);
  const nameOf = (id: string) => nm(snap.view.players.find((p) => p.id === id));
  const seatOf = (id: string) => snap.view.players.find((p) => p.id === id)?.seat ?? 0;
  const initial = (id: string) => (id === snap.me ? t('waiting.metaMe') : ([...nameOf(id)][0] ?? ''));
  const roundText = () => {
    const v = snap.view;
    return v.suddenDeath > 0
      ? t('lowestUnique.game.02', { suddenDeath: v.suddenDeath > 1 ? ` ${v.suddenDeath}` : '' })
      : t('lowestUnique.game.03', { v: v.round, rounds: v.options.rounds });
  };

  /** 서버가 받아 둔 내 확정 숫자 */
  function myLocked(): number | null {
    const c = snap.myChoice;
    return c && c.roundId === snap.view.roundId ? c.n : null;
  }

  function canChoose(): boolean {
    const m = me();
    return (
      snap.view.phase === 'CHOOSING' &&
      Boolean(m && m.seat >= 0 && m.inRound) &&
      myLocked() === null &&
      !m?.locked
    );
  }

  function select(n: number): void {
    if (!canChoose()) return;
    sel = { roundId: snap.view.roundId, n };
    cursor = n;
    paint();
  }

  /** LU-02: 확정하면 되돌릴 수 없다 */
  function confirmChoice(): void {
    if (!canChoose() || !sel || sel.roundId !== snap.view.roundId) return;
    session.send('choose', { n: sel.n, roundId: snap.view.roundId });
  }

  function onKey(e: KeyboardEvent): void {
    if (e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement) return;
    if (e.metaKey || e.ctrlKey || e.altKey || !canChoose()) return;
    const range = snap.view.range;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      cursor = Math.min(range, Math.max(1, cursor + (e.key === 'ArrowRight' ? 1 : -1)));
      paint();
      e.preventDefault();
    } else if (e.key === ' ') {
      select(cursor);
      e.preventDefault();
    } else if (e.key === 'Enter') {
      confirmChoice();
      e.preventDefault();
    }
  }
  document.addEventListener('keydown', onKey);

  // ───── 그리기 ─────

  /** 참가자 칩: 점수, 고르는 중에는 확정 여부 (초록). 숫자는 없다 */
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
        const done = choosing && p.inRound && p.locked;
        const out = choosing && v.suddenDeath > 0 && !p.inRound;
        return h(
          'div',
          {
            class: `tr-oc${done ? ' done' : ''}${out ? ' out' : ''}${p.id === snap.me ? ' me' : ''}`,
            'data-testid': 'lu-chip',
            'aria-label':
              done && out
                ? t('lowestUnique.aria.chipDoneOut', { name: playerName(p), score: p.score })
                : done
                  ? t('lowestUnique.aria.chipDone', { name: playerName(p), score: p.score })
                  : out
                    ? t('lowestUnique.aria.chipOut', { name: playerName(p), score: p.score })
                    : t('lowestUnique.aria.chip', { name: playerName(p), score: p.score }),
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
          h(
            'span',
            { class: 'st' },
            out
              ? t('lowestUnique.game.04')
              : done
                ? t('lowestUnique.chip.scoreDone', { score: p.score })
                : t('lowestUnique.chip.score', { score: p.score }),
          ),
        );
      }),
    );
  }

  function headView(): HTMLElement {
    const v = snap.view;
    const alive = seated().filter((p) => p.inRound);
    const done = alive.filter((p) => p.locked).length;
    return h(
      'div',
      { class: 'th-head' },
      h(
        'div',
        { class: 'th-lab' },
        h(
          'span',
          { 'data-testid': 'lu-status' },
          t('lowestUnique.game.05', { roundText: roundText(), range: v.range, done, alive: alive.length }),
        ),
        h('span', { 'data-seconds': '' }),
      ),
      h('div', { class: 'th-bar' }, h('i', { 'data-timer': '' })),
    );
  }

  /** 숫자 칩 1~M과 확정 버튼 */
  function stageView(): HTMLElement {
    const v = snap.view;
    const m = me();
    const locked = myLocked();
    if (!m || m.seat < 0 || !m.inRound) {
      return h(
        'div',
        { class: 'lu-stage lu-watch' },
        h('p', { class: 'lu-sub' }, m && m.seat >= 0 ? t('lowestUnique.game.06') : t('lowestUnique.game.07')),
      );
    }
    const chosen = locked ?? (sel && sel.roundId === v.roundId ? sel.n : null);
    const enabled = canChoose();
    const cols = Math.min(6, v.range);
    const grid = h(
      'div',
      {
        class: `lu-nums c${cols}`,
        role: 'group',
        'aria-label': t('lowestUnique.game.08', { range: v.range }),
      },
      ...Array.from({ length: v.range }, (_, i) => {
        const n = i + 1;
        const isLocked = locked === n;
        const b = h(
          'button',
          {
            class: `lu-num${chosen === n ? (isLocked ? ' lock' : ' sel') : ''}${enabled && cursor === n && chosen !== n ? ' cursor' : ''}`,
            type: 'button',
            disabled: !enabled,
            'data-testid': `lu-num-${n}`,
            'aria-pressed': String(chosen === n),
          },
          String(n),
        );
        b.addEventListener('click', () => select(n));
        return b;
      }),
    );
    const alive = seated().filter((p) => p.inRound);
    const done = alive.filter((p) => p.locked).length;
    const btn = locked
      ? h(
          'button',
          { class: 'btn lu-confirm', type: 'button', disabled: true, 'data-testid': 'lu-locked' },
          t('lowestUnique.game.09', { done, alive: alive.length }),
        )
      : h(
          'button',
          {
            class: 'btn btn-primary lu-confirm',
            type: 'button',
            disabled: !enabled || chosen === null,
            'data-testid': 'lu-confirm',
          },
          chosen === null ? t('lowestUnique.game.10') : t('lowestUnique.game.11', { chosen }),
        );
    btn.addEventListener('click', confirmChoice);
    return h(
      'div',
      { class: 'lu-block' },
      h(
        'div',
        { class: 'lu-stage' },
        h('h3', {}, locked ? t('lowestUnique.game.12') : t('lowestUnique.game.13')),
        h('p', { class: 'lu-sub' }, locked ? t('lowestUnique.game.14') : t('lowestUnique.game.15')),
        grid,
      ),
      btn,
    );
  }

  /** 공개: 숫자마다 고른 사람이 쌓인다. 겹친 숫자는 회색, 혼자 고른 숫자는 보라, 가장 작은 고유 숫자는 초록 */
  function revealView(): HTMLElement {
    const v = snap.view;
    const counts = v.reveal.counts.split(',').filter(Boolean).map(Number);
    const uniques = new Set(v.reveal.uniques.split(',').filter(Boolean).map(Number));
    const winner = v.reveal.picks.find((p) => p.playerId === v.reveal.winnerId);
    return h(
      'div',
      { class: 'lu-hist', 'data-testid': 'lu-hist' },
      ...counts.map((k, i) => {
        const n = i + 1;
        const picks = v.reveal.picks.filter((p) => p.n === n);
        const isWin = winner?.n === n;
        const cls = k === 0 ? 'empty' : isWin ? 'win uni' : uniques.has(n) ? 'uni' : 'dup';
        const tag =
          k === 0
            ? ''
            : isWin
              ? t('lowestUnique.game.16')
              : uniques.has(n)
                ? t('lowestUnique.game.17')
                : t('lowestUnique.game.18');
        return h(
          'div',
          { class: `lu-hrow ${cls}`, 'data-n': String(n) },
          h('span', { class: 'no' }, String(n)),
          h(
            'span',
            { class: 'lu-stack' },
            ...picks.map((p) =>
              h(
                'span',
                {
                  class: 'lu-pick',
                  style: `background:var(--p${(seatOf(p.playerId) % 6) + 1}-bg);color:var(--p${(seatOf(p.playerId) % 6) + 1}-fg)`,
                  title: nameOf(p.playerId),
                },
                initial(p.playerId),
              ),
            ),
          ),
          h('span', { class: 'tag' }, tag),
        );
      }),
    );
  }

  function noteView(): HTMLElement | null {
    const v = snap.view;
    if (v.phase === 'REVEAL' && v.hasReveal) {
      const win = v.reveal.picks.find((p) => p.playerId === v.reveal.winnerId);
      if (!win)
        return h(
          'div',
          { class: 'lu-note none', role: 'status', 'data-testid': 'lu-note' },
          t('lowestUnique.game.19'),
        );
      return h(
        'div',
        { class: 'lu-note', role: 'status', 'data-testid': 'lu-note' },
        win.playerId === snap.me
          ? t('lowestUnique.game.20')
          : t('lowestUnique.game.21', { playerId: nameOf(win.playerId) }),
        t('lowestUnique.game.22', { n: win.n }),
      );
    }
    if (v.phase === 'CHOOSING' && v.suddenDeath > 0) {
      const names = seated()
        .filter((p) => p.inRound)
        .map((p) => (p.id === snap.me ? t('waiting.metaMe') : nm(p)));
      return h(
        'div',
        { class: 'lu-note sd', role: 'status', 'data-testid': 'lu-sd' },
        t('lowestUnique.game.23', { join: names.join(', '), range: v.range }),
      );
    }
    if (v.phase === 'CHOOSING' && me()?.autopilot)
      return h('div', { class: 'lu-note none', role: 'status' }, t('lowestUnique.game.24'));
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
          h('p', { class: 't' }, winners.length > 1 ? t('lowestUnique.game.25') : t('lowestUnique.game.26')),
          h('p', { class: 's' }, t('lowestUnique.game.27', { score: mine?.score ?? 0 })),
        )
      : h(
          'section',
          { class: 'th-hit', 'data-testid': 'result' },
          h(
            'p',
            { class: 't' },
            played
              ? t('lowestUnique.game.28', { rank })
              : t('lowestUnique.game.29', { join: winners.map((p) => nm(p)).join(', ') }),
          ),
          h('p', { class: 's' }, t('lowestUnique.game.30', { join: winners.map((p) => nm(p)).join(', ') })),
        );
    void v;
    return h(
      'div',
      { class: 'ud-result' },
      card,
      h('div', { class: 'result-actions' }, leave, again),
      h(
        'div',
        { class: 'tr-rank', 'data-testid': 'lu-final' },
        ...ranked.map((p) =>
          h(
            'div',
            { class: `tr-row${p.rank === 1 ? ' first' : ''}` },
            h('span', { class: 'n' }, String(p.rank)),
            h('span', { class: `avatar tone-${(p.seat % 6) + 1}`, 'aria-hidden': 'true' }, initial(p.id)),
            h('div', { class: 'mid' }, h('b', {}, nm(p))),
            h('span', { class: 's' }, t('lowestUnique.game.31', { score: p.score })),
          ),
        ),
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
    body.className = 'ud-body lu-body';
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
                h('span', {}, t('lowestUnique.game.32', { roundText: roundText() })),
                h('span', {}),
              ),
            )
          : headView(),
        reveal ? revealView() : stageView(),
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
      if (secs) secs.textContent = t('lowestUnique.game.33', { left: Math.ceil(left / 1000) });
    }
    raf = requestAnimationFrame(tick);
  }

  const off = session.subscribe((s) => {
    snap = s;
    if (sel && sel.roundId !== s.view.roundId) sel = null;
    if (s.view.phase !== 'CHOOSING') cursor = 1;
    paint();
  });

  return () => {
    off();
    cancelAnimationFrame(raf);
    document.removeEventListener('keydown', onKey);
  };
}
