import { doubt } from '@wmg/rules';
import { h, svg } from '../../dom.js';
import { icons } from '../../icons.js';
import type { DoubtPlayerView, DoubtSession, DoubtSnapshot } from './session.js';
import { playerName } from '../../i18n/names.js';
import { t } from '../../i18n/t.js';

const URGENT_MS = 5000;
const FLASH_MS = 3500;
const SYMBOL: Record<doubt.Suit, string> = { S: '♠', H: '♥', D: '♦', C: '♣' };
const PILE_SHOWN = 9;

/** 카드 한 장 (앞면). 원카드와 같은 oc-card 틀을 쓴다 */
function cardFace(card: string, extra = ''): HTMLElement {
  const s = doubt.suitOf(card) as doubt.Suit;
  const r = doubt.rankOf(card) ?? '';
  return h(
    'span',
    {
      class: `oc-card ${s === 'H' || s === 'D' ? 'red' : 'black'} ${extra}`,
      'data-card': card,
      role: 'img',
      'aria-label': `${r} ${SYMBOL[s]}`,
    },
    h('span', { class: 'oc-corner' }, `${r}${SYMBOL[s]}`),
    h('span', { class: 'oc-pip', 'aria-hidden': 'true' }, SYMBOL[s]),
  );
}

/** 숫자 순(A=1) → 모양 순 (보기 정렬일 뿐이다) */
function sorted(cards: readonly string[]): string[] {
  const key = (c: string) =>
    doubt.RANKS.indexOf(doubt.rankOf(c) as doubt.Rank) * 4 +
    doubt.SUITS.indexOf(doubt.suitOf(c) as doubt.Suit);
  return [...cards].sort((a, b) => key(a) - key(b));
}

/**
 * 다우트 게임 화면 (doubt.md 7장, 시안 2026-11-29).
 * 키보드: ←→ 카드 이동, Space 선택·해제, Enter 내기, D 의심, A 인정
 */
const nm = (p: { nickname: string; isBot?: boolean } | undefined | null): string =>
  p ? playerName({ nickname: p.nickname, isBot: p.isBot ?? false }) : '';

export function mountDoubtGame(root: HTMLElement, session: DoubtSession, onExit: () => void): () => void {
  let snap: DoubtSnapshot = session.snapshot;
  let raf = 0;
  const picked = new Set<string>();
  let cursor = 0;
  let lastTurnId = '';

  const exit = h(
    'button',
    { class: 'btn btn-ghost back-link', type: 'button' },
    svg(icons.back),
    t('waiting.leave'),
  );
  exit.addEventListener('click', () => {
    const playing = snap.view.phase === 'PLAYING' && (me()?.seat ?? -1) >= 0;
    if (!playing || confirm(t('doubt.game.01'))) onExit();
  });
  const conn = h('span', { class: 'hint' });
  const count = h('span', { class: 'ud-count' });
  const bar = h('header', { class: 'statusbar ud-bar' }, exit, conn, count);
  const body = h('div', { class: 'yt-col' });
  root.replaceChildren(h('div', { class: 'ud' }, bar, body));

  function me(): DoubtPlayerView | undefined {
    return snap.view.players.find((p) => p.id === snap.me);
  }

  function seated(): DoubtPlayerView[] {
    return snap.view.players.filter((p) => p.seat >= 0).sort((a, b) => a.seat - b.seat);
  }

  const byId = (id: string) => snap.view.players.find((p) => p.id === id);
  const nameOf = (id: string) => nm(byId(id));
  const revealing = () => snap.view.doubterId !== '';

  function myTurn(): boolean {
    const v = snap.view;
    const m = me();
    return v.phase === 'PLAYING' && !revealing() && Boolean(m && m.seat >= 0) && v.currentTurn === snap.me;
  }

  const hand = () => sorted(snap.hand);

  function send(type: 'play' | 'doubt' | 'accept'): void {
    if (!myTurn()) return;
    const turnId = snap.view.turnId;
    if (type === 'play') {
      if (picked.size < doubt.MIN_PLAY || picked.size > doubt.MAX_PLAY || snap.view.mustDecide) return;
      session.send('play', { cards: [...picked], turnId });
      picked.clear();
    } else if (type === 'doubt') {
      if (snap.view.canDoubt) session.send('doubt', { turnId });
    } else if (snap.view.mustDecide) session.send('accept', { turnId });
  }

  function toggle(card: string): void {
    if (!myTurn() || snap.view.mustDecide) return;
    if (picked.has(card)) picked.delete(card);
    else if (picked.size < doubt.MAX_PLAY) picked.add(card);
    paint();
  }

  function onKey(e: KeyboardEvent): void {
    if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target instanceof HTMLButtonElement && (e.key === ' ' || e.key === 'Enter')) return;
    const cards = hand();
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      if (!myTurn() || cards.length === 0) return;
      cursor = (cursor + (e.key === 'ArrowRight' ? 1 : -1) + cards.length) % cards.length;
      paint();
      e.preventDefault();
    } else if (e.key === ' ') {
      const c = cards[cursor];
      if (c) toggle(c);
      e.preventDefault();
    } else if (e.key === 'Enter') {
      send('play');
      e.preventDefault();
    } else if (e.key === 'd' || e.key === 'D') {
      send('doubt');
      e.preventDefault();
    } else if (e.key === 'a' || e.key === 'A') {
      send('accept');
      e.preventDefault();
    }
  }
  document.addEventListener('keydown', onKey);

  // ───── 그리기 ─────

  function playersView(): HTMLElement {
    const v = snap.view;
    const list = seated();
    return h(
      'div',
      { class: `yt-players n${list.length}`, 'aria-label': t('waiting.players') },
      ...list.map((p) => {
        const active = v.phase === 'PLAYING' && v.currentTurn === p.id;
        const tag =
          p.replaced || p.autopilot ? t('party.tagBotTook') : !p.connected ? t('party.tagOffline') : '';
        return h(
          'div',
          {
            class: `yt-p tf-p${active ? ' active' : ''}${p.id === snap.me ? ' me' : ''}`,
            'aria-current': active ? 'true' : null,
            'data-testid': `db-chip-${p.seat}`,
          },
          h(
            'span',
            { class: `avatar tone-${(p.seat % 6) + 1}`, 'aria-hidden': 'true' },
            p.id === snap.me ? t('waiting.metaMe') : ([...p.nickname][0] ?? ''),
          ),
          h('span', { class: 'nm' }, nm(p)),
          tag
            ? h('span', { class: `ud-tag${!p.connected && !(p.replaced || p.autopilot) ? ' off' : ''}` }, tag)
            : null,
          h('span', { class: 'tot' }, t('doubt.game.02', { handCount: p.handCount })),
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
    if (f && now - f.at < FLASH_MS && !revealing()) {
      if (f.isAuto && f.playerId === snap.me)
        return h(
          'div',
          { class: 'tf-flash', role: 'status' },
          svg(icons.robot),
          me()?.autopilot ? t('doubt.game.03') : t('doubt.game.04'),
        );
      if (f.kind === 'accepted') return null;
    }
    const n = snap.notice;
    if (n && n.playerId !== snap.me) {
      const p = byId(n.playerId);
      if (n.reason === 'left' && now - n.at < 8000)
        return h(
          'div',
          { class: 'tf-flash', role: 'status' },
          svg(icons.robot),
          t('doubt.game.05', { nickname: nm(n) }),
        );
      if (n.reason === 'disconnected' && p && !p.connected)
        return h(
          'div',
          { class: 'tf-flash', role: 'status' },
          svg(icons.wifiOff),
          t('doubt.game.06', { nickname: nm(n) }),
        );
    }
    return null;
  }

  function rankView(): HTMLElement {
    const v = snap.view;
    const cur = byId(v.currentTurn);
    const text = myTurn()
      ? v.mustDecide
        ? [h('b', {}, nameOf(v.lastPlayerId)), t('doubt.game.07')]
        : [
            t('doubt.game.08'),
            h('b', {}, v.rank),
            t('doubt.game.09'),
            h('br'),
            t('doubt.game.10'),
            h('b', {}, t('doubt.game.11', { rank: v.rank })),
            t('doubt.game.12'),
          ]
      : revealing()
        ? [t('doubt.game.13')]
        : cur
          ? [h('b', {}, nm(cur)), t('doubt.game.14'), h('b', {}, v.rank)]
          : [t('doubt.game.08'), h('b', {}, v.rank)];
    return h(
      'section',
      { class: 'db-rank', 'aria-label': t('doubt.game.15') },
      h('span', { class: 'big', 'data-testid': 'db-rank' }, v.rank),
      h('span', { class: 'txt' }, ...text),
    );
  }

  function tableView(): HTMLElement {
    const v = snap.view;
    if (revealing()) {
      const doubter = byId(v.doubterId);
      const owner = byId(v.doubtedId);
      const taker = byId(v.takerId);
      const lie = !v.doubtTruth;
      return h(
        'section',
        { class: 'db-table', 'data-testid': 'db-reveal' },
        h('div', { class: 'db-count' }, t('doubt.game.16', { nickname: nm(doubter), nickname2: nm(owner) })),
        h(
          'div',
          { class: 'db-reveal' },
          ...v.doubtCards.map((c) => cardFace(c, doubt.rankOf(c) === v.lastRank ? 'good' : 'bad')),
        ),
        h(
          'div',
          { class: `db-verdict${lie ? ' lie' : ''}` },
          lie ? t('doubt.game.17') : t('doubt.game.18'),
          h(
            'small',
            {},
            taker
              ? taker.id === snap.me
                ? t('doubt.take.me', { count: v.taken })
                : t('doubt.take.byOther', { name: playerName(taker), count: v.taken })
              : t('doubt.game.19', { nickname: nm(owner) }),
          ),
        ),
      );
    }
    const claim =
      v.pile > 0 && v.lastPlayerId
        ? [
            h('b', {}, nameOf(v.lastPlayerId)),
            t('doubt.game.20'),
            h('b', {}, t('doubt.game.21', { lastRank: v.lastRank, lastCount: v.lastCount })),
            t('doubt.game.22'),
          ]
        : [t('doubt.game.23')];
    return h(
      'section',
      { class: 'db-table', 'aria-label': t('doubt.game.24') },
      h('div', { class: 'db-pile' }, ...Array.from({ length: Math.min(v.pile, PILE_SHOWN) }, () => h('i'))),
      h('div', { class: 'db-count', 'data-testid': 'db-pile' }, t('doubt.game.25', { pile: v.pile })),
      h('div', { class: 'db-claim' }, ...claim),
    );
  }

  function handView(): HTMLElement {
    const m = me();
    const cards = hand();
    const played = Boolean(m && m.seat >= 0);
    const mine = myTurn() && !snap.view.mustDecide;
    const size = cards.length > 16 ? ' xs' : cards.length > 8 ? ' sm' : '';
    return h(
      'section',
      { class: 'db-hand-wrap', 'aria-label': t('doubt.game.26') },
      h(
        'h3',
        {},
        h('span', {}, played ? t('doubt.game.27', { cards: cards.length }) : t('party.spectating')),
        h('span', { class: 'hint' }, mine ? t('doubt.game.28', { size: picked.size }) : t('doubt.game.29')),
      ),
      h(
        'div',
        { class: `db-hand${size}`, 'data-testid': 'db-hand' },
        ...cards.map((c, i) => {
          const el = h(
            'button',
            {
              class: `db-card${picked.has(c) ? ' pick' : ''}${doubt.rankOf(c) === snap.view.rank ? ' match' : ''}${mine && i === cursor ? ' cur' : ''}`,
              type: 'button',
              disabled: !mine,
              'aria-pressed': mine ? String(picked.has(c)) : null,
              'data-testid': `db-card-${i}`,
            },
            cardFace(c),
          );
          el.addEventListener('click', () => {
            cursor = i;
            toggle(c);
          });
          return el;
        }),
      ),
    );
  }

  function waitView(): HTMLElement | null {
    const v = snap.view;
    const m = me();
    if (myTurn() || v.phase !== 'PLAYING' || revealing() || !m || m.seat < 0) return null;
    const n = seated();
    const cur = n.findIndex((p) => p.id === v.currentTurn);
    const ahead = cur >= 0 ? (m.seat - cur + n.length) % n.length : -1;
    return h(
      'div',
      { class: 'yt-wait tf-wait', role: 'status' },
      ahead > 0
        ? h('span', {}, t('doubt.game.30'), h('b', {}, t('doubt.game.31', { ahead })), t('doubt.game.32'))
        : t('doubt.game.33'),
    );
  }

  function dockView(): HTMLElement | null {
    const v = snap.view;
    if (!myTurn()) {
      return revealing()
        ? h(
            'div',
            { class: 'yt-dock' },
            h(
              'div',
              { class: 'db-actions' },
              h('button', { class: 'btn', type: 'button', disabled: true }, t('doubt.game.34')),
            ),
          )
        : null;
    }
    const doubtBtn = h(
      'button',
      { class: 'btn btn-danger', type: 'button', 'data-testid': 'db-doubt' },
      t('doubt.game.35'),
    );
    doubtBtn.addEventListener('click', () => send('doubt'));
    if (v.mustDecide) {
      const accept = h(
        'button',
        { class: 'btn', type: 'button', 'data-testid': 'db-accept' },
        t('doubt.game.36', { lastPlayerId: nameOf(v.lastPlayerId) }),
      );
      accept.addEventListener('click', () => send('accept'));
      return h('div', { class: 'yt-dock' }, h('div', { class: 'db-actions' }, doubtBtn, accept));
    }
    const n = picked.size;
    const playBtn = h(
      'button',
      { class: 'btn btn-primary', type: 'button', disabled: n < doubt.MIN_PLAY, 'data-testid': 'db-play' },
      n < doubt.MIN_PLAY ? t('doubt.game.37') : t('doubt.game.38', { rank: v.rank, v: n }),
    );
    playBtn.addEventListener('click', () => send('play'));
    return h(
      'div',
      { class: 'yt-dock' },
      h('div', { class: 'db-actions' }, ...(v.canDoubt ? [doubtBtn] : []), playBtn),
    );
  }

  function resultView(): HTMLElement {
    const v = snap.view;
    const winner = byId(v.winnerId);
    const m = me();
    const won = v.winnerId === snap.me;
    const rows = [...seated()].sort((a, b) => a.rank - b.rank || a.seat - b.seat);
    const joint = (r: number) => rows.filter((x) => x.rank === r).length > 1;
    const label = (r: number) =>
      joint(r) ? t('doubt.rank.joint', { rank: r }) : t('doubt.rank.single', { rank: r });
    const again = h('button', { class: 'btn btn-primary', type: 'button' }, t('party.again'));
    again.addEventListener('click', () => session.send('rematch', {}));
    const leave = h('button', { class: 'btn', type: 'button' }, t('waiting.leave'));
    leave.addEventListener('click', onExit);
    return h(
      'div',
      { class: 'ud-result yt-result' },
      h(
        'section',
        { class: 'tf-hit win', 'data-testid': 'result' },
        h(
          'p',
          { class: 't' },
          won
            ? t('doubt.game.39')
            : m && m.seat >= 0
              ? t('doubt.game.40', { nickname: nm(winner) })
              : t('doubt.game.40', { nickname: nm(winner) }),
        ),
        h('p', { class: 's' }, won ? t('doubt.game.41') : t('doubt.game.42')),
      ),
      h(
        'section',
        { class: 'tf-final', 'aria-label': t('doubt.game.43') },
        ...rows.map((p) =>
          h(
            'div',
            { class: `row${p.rank === 1 ? ' win' : ''}` },
            h('span', { class: 'nm' }, p.id === snap.me ? t('doubt.game.44', { nickname: nm(p) }) : nm(p)),
            h('span', { class: 'tag' }, t('doubt.game.45', { handCount: p.handCount, rank: label(p.rank) })),
          ),
        ),
      ),
      h('p', { class: 'hint tf-sum' }, t('doubt.game.46', { turns: v.turns })),
      h('div', { class: 'result-actions' }, leave, again),
    );
  }

  function paint(): void {
    const v = snap.view;
    if (v.turnId !== lastTurnId) {
      lastTurnId = v.turnId;
      picked.clear();
      cursor = 0;
    }
    // 내 패에서 사라진 카드는 선택에서 뺀다
    for (const c of [...picked]) if (!snap.hand.includes(c)) picked.delete(c);
    if (cursor >= snap.hand.length) cursor = Math.max(0, snap.hand.length - 1);
    conn.replaceChildren(snap.connection === 'online' ? '' : svg(icons.offline));
    count.textContent = v.phase === 'PLAYING' ? t('doubt.game.47', { turns: v.turns + 1 }) : '';
    if (v.phase === 'GAME_OVER') {
      body.className = 'yt-col over';
      body.replaceChildren(playersView(), resultView());
      return;
    }
    body.className = 'yt-col';
    const note = noteView();
    const wait = waitView();
    const dock = dockView();
    body.replaceChildren(
      playersView(),
      ...(note ? [note] : []),
      rankView(),
      tableView(),
      handView(),
      ...(wait ? [wait] : []),
      ...(dock ? [dock] : []),
    );
    tick();
  }

  function tick(): void {
    cancelAnimationFrame(raf);
    const v = snap.view;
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
    document.removeEventListener('keydown', onKey);
  };
}
