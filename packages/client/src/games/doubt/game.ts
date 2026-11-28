import { doubt } from '@wmg/rules';
import { h, svg } from '../../dom.js';
import { icons } from '../../icons.js';
import type { DoubtPlayerView, DoubtSession, DoubtSnapshot } from './session.js';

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
export function mountDoubtGame(root: HTMLElement, session: DoubtSession, onExit: () => void): () => void {
  let snap: DoubtSnapshot = session.snapshot;
  let raf = 0;
  const picked = new Set<string>();
  let cursor = 0;
  let lastTurnId = '';

  const exit = h('button', { class: 'btn btn-ghost back-link', type: 'button' }, svg(icons.back), '나가기');
  exit.addEventListener('click', () => {
    const playing = snap.view.phase === 'PLAYING' && (me()?.seat ?? -1) >= 0;
    if (!playing || confirm('게임에서 나갈까요? 봇이 이어서 합니다.')) onExit();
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
  const nameOf = (id: string) => byId(id)?.nickname ?? '';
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
      { class: `yt-players n${list.length}`, 'aria-label': '참가자' },
      ...list.map((p) => {
        const active = v.phase === 'PLAYING' && v.currentTurn === p.id;
        const tag = p.replaced || p.autopilot ? '봇이 대신' : !p.connected ? '끊김' : '';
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
            p.id === snap.me ? '나' : ([...p.nickname][0] ?? ''),
          ),
          h('span', { class: 'nm' }, p.nickname),
          tag ? h('span', { class: `ud-tag${tag === '끊김' ? ' off' : ''}` }, tag) : null,
          h('span', { class: 'tot' }, `${p.handCount}장`),
          active ? h('span', { class: 't', 'data-timer': '' }, h('i')) : null,
        );
      }),
    );
  }

  function noteView(): HTMLElement | null {
    const v = snap.view;
    if (v.phase === 'STARTING') return h('div', { class: 'tf-flash', role: 'status' }, '곧 시작합니다');
    const f = snap.flash;
    const now = Date.now();
    if (f && now - f.at < FLASH_MS && !revealing()) {
      if (f.isAuto && f.playerId === snap.me)
        return h(
          'div',
          { class: 'tf-flash', role: 'status' },
          svg(icons.robot),
          me()?.autopilot
            ? '봇이 대신 하고 있어요. 직접 하면 돌려받아요'
            : '시간이 지나 대신 했어요. 한 번 더 지나면 봇이 이어서 해요',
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
          `${n.nickname} 님이 나가서 봇이 이어서 해요`,
        );
      if (n.reason === 'disconnected' && p && !p.connected)
        return h(
          'div',
          { class: 'tf-flash', role: 'status' },
          svg(icons.wifiOff),
          `${n.nickname} 님 연결 끊김`,
        );
    }
    return null;
  }

  function rankView(): HTMLElement {
    const v = snap.view;
    const cur = byId(v.currentTurn);
    const text = myTurn()
      ? v.mustDecide
        ? [h('b', {}, nameOf(v.lastPlayerId)), ' 님이 마지막 카드를 냈어요. 의심하거나 인정해요']
        : [
            '이번 숫자는 ',
            h('b', {}, v.rank),
            '예요.',
            h('br'),
            '카드를 엎어서 내고 ',
            h('b', {}, `"${v.rank} N장"`),
            '이라고 말해요',
          ]
      : revealing()
        ? ['의심 결과를 확인해요']
        : cur
          ? [h('b', {}, cur.nickname), ' 님 차례 · 숫자는 ', h('b', {}, v.rank)]
          : ['이번 숫자는 ', h('b', {}, v.rank)];
    return h(
      'section',
      { class: 'db-rank', 'aria-label': '이번 숫자' },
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
        h(
          'div',
          { class: 'db-count' },
          `${doubter?.nickname ?? ''} 님이 ${owner?.nickname ?? ''} 님을 의심했어요`,
        ),
        h(
          'div',
          { class: 'db-reveal' },
          ...v.doubtCards.map((c) => cardFace(c, doubt.rankOf(c) === v.lastRank ? 'good' : 'bad')),
        ),
        h(
          'div',
          { class: `db-verdict${lie ? ' lie' : ''}` },
          lie ? '거짓말이었어요!' : '사실이에요!',
          h(
            'small',
            {},
            taker
              ? `${taker.id === snap.me ? '내가' : `${taker.nickname} 님이`} 쌓인 카드 ${v.taken}장을 가져가요`
              : `${owner?.nickname ?? ''} 님이 마지막 카드를 인정받았어요`,
          ),
        ),
      );
    }
    const claim =
      v.pile > 0 && v.lastPlayerId
        ? [
            h('b', {}, nameOf(v.lastPlayerId)),
            ' 님이 ',
            h('b', {}, `${v.lastRank} ${v.lastCount}장`),
            '이라고 했어요',
          ]
        : ['쌓인 카드가 없어요. 첫 카드를 내요'];
    return h(
      'section',
      { class: 'db-table', 'aria-label': '쌓인 카드' },
      h('div', { class: 'db-pile' }, ...Array.from({ length: Math.min(v.pile, PILE_SHOWN) }, () => h('i'))),
      h('div', { class: 'db-count', 'data-testid': 'db-pile' }, `쌓인 카드 ${v.pile}장`),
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
      { class: 'db-hand-wrap', 'aria-label': '내 패' },
      h(
        'h3',
        {},
        h('span', {}, played ? `내 패 · ${cards.length}장` : '관전 중'),
        h('span', { class: 'hint' }, mine ? `1~4장을 골라요 (${picked.size}장 선택)` : '숫자 순 정렬'),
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
      ahead > 0 ? h('span', {}, '내 차례는 ', h('b', {}, `${ahead}명 뒤`), '예요') : '곧 내 차례예요',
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
              h('button', { class: 'btn', type: 'button', disabled: true }, '공개 중…'),
            ),
          )
        : null;
    }
    const doubtBtn = h(
      'button',
      { class: 'btn btn-danger', type: 'button', 'data-testid': 'db-doubt' },
      '의심!',
    );
    doubtBtn.addEventListener('click', () => send('doubt'));
    if (v.mustDecide) {
      const accept = h(
        'button',
        { class: 'btn', type: 'button', 'data-testid': 'db-accept' },
        `인정 (${nameOf(v.lastPlayerId)} 승리)`,
      );
      accept.addEventListener('click', () => send('accept'));
      return h('div', { class: 'yt-dock' }, h('div', { class: 'db-actions' }, doubtBtn, accept));
    }
    const n = picked.size;
    const playBtn = h(
      'button',
      { class: 'btn btn-primary', type: 'button', disabled: n < doubt.MIN_PLAY, 'data-testid': 'db-play' },
      n < doubt.MIN_PLAY ? '카드를 골라요 (1~4장)' : `${v.rank} ${n}장 냈다고 말하기`,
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
    const label = (r: number) => `${joint(r) ? '공동 ' : ''}${r}위`;
    const again = h('button', { class: 'btn btn-primary', type: 'button' }, '다시 하기');
    again.addEventListener('click', () => session.send('rematch', {}));
    const leave = h('button', { class: 'btn', type: 'button' }, '나가기');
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
            ? '승리!'
            : m && m.seat >= 0
              ? `${winner?.nickname ?? ''} 님 승리`
              : `${winner?.nickname ?? ''} 님 승리`,
        ),
        h('p', { class: 's' }, won ? '패를 먼저 다 냈어요' : '패를 가장 먼저 다 냈어요'),
      ),
      h(
        'section',
        { class: 'tf-final', 'aria-label': '순위' },
        ...rows.map((p) =>
          h(
            'div',
            { class: `row${p.rank === 1 ? ' win' : ''}` },
            h('span', { class: 'nm' }, p.id === snap.me ? `${p.nickname} (나)` : p.nickname),
            h('span', { class: 'tag' }, `${p.handCount}장 · ${label(p.rank)}`),
          ),
        ),
      ),
      h('p', { class: 'hint tf-sum' }, `${v.turns}차례`),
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
    count.textContent = v.phase === 'PLAYING' ? `${v.turns + 1}번째 차례` : '';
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
