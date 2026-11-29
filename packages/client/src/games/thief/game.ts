import { thief } from '@wmg/rules';
import { h, svg } from '../../dom.js';
import { icons } from '../../icons.js';
import type { ThiefPlayerView, ThiefSession, ThiefSnapshot } from './session.js';

const URGENT_MS = 5000;
const FLASH_MS = 3500;
const TIGHT_FROM = 7;
/** 이 장수를 넘으면 한 줄에 못 담아 여러 줄로 펼친다 (처음 짝 내기 때 패가 17장까지) */
const MULTI_FROM = 10;
const SYMBOL: Record<thief.Suit, string> = { S: '♠', H: '♥', D: '♦', C: '♣' };

/** 카드 한 장 (앞면). 원카드와 같은 oc-card 틀을 쓴다 */
function cardFace(card: string, extra = ''): HTMLElement {
  if (thief.isJoker(card))
    return h(
      'span',
      { class: `oc-card joker color ${extra}`, 'data-card': card, role: 'img', 'aria-label': '조커' },
      h('span', { class: 'oc-corner' }, '조커'),
      h('span', { class: 'oc-pip', 'aria-hidden': 'true' }, '★'),
    );
  const s = thief.suitOf(card) as thief.Suit;
  const r = thief.rankOf(card) ?? '';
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

/** 숫자 순(A=1) → 모양 순, 조커는 맨 뒤 (보기 정렬일 뿐이다, TF-06) */
function sorted(cards: readonly string[]): string[] {
  const key = (c: string) =>
    thief.isJoker(c)
      ? 999
      : thief.RANKS.indexOf(thief.rankOf(c) as thief.Rank) * 4 +
        thief.SUITS.indexOf(thief.suitOf(c) as thief.Suit);
  return [...cards].sort((a, b) => key(a) - key(b));
}

/**
 * 도둑잡기 게임 화면 (thief.md 7장, 시안 2026-11-28, 짝 직접 내기 시안 2026-11-29).
 * 키보드: 뽑기 ←→ 카드 선택, Enter·Space 뽑기 / 짝 내기 Enter / 처음 짝 내기 A 자동으로 내기, Enter 짝 내기
 */
export function mountThiefGame(root: HTMLElement, session: ThiefSession, onExit: () => void): () => void {
  let snap: ThiefSnapshot = session.snapshot;
  let raf = 0;
  let sel: number | null = null;
  let lastTurnId = '';
  /** 처음 짝 내기에서 고른 카드 (같은 숫자 두 장까지) */
  let picked: string[] = [];

  const exit = h('button', { class: 'btn btn-ghost back-link', type: 'button' }, svg(icons.back), '나가기');
  exit.addEventListener('click', () => {
    const playing =
      (snap.view.phase === 'PLAYING' || snap.view.phase === 'PAIRING') &&
      (me()?.seat ?? -1) >= 0 &&
      !me()?.out;
    if (!playing || confirm('게임에서 나갈까요? 봇이 이어서 합니다.')) onExit();
  });
  const conn = h('span', { class: 'hint' });
  const count = h('span', { class: 'ud-count' });
  const bar = h('header', { class: 'statusbar ud-bar' }, exit, conn, count);
  const body = h('div', { class: 'yt-col' });
  root.replaceChildren(h('div', { class: 'ud' }, bar, body));

  function me(): ThiefPlayerView | undefined {
    return snap.view.players.find((p) => p.id === snap.me);
  }

  function seated(): ThiefPlayerView[] {
    return snap.view.players.filter((p) => p.seat >= 0).sort((a, b) => a.seat - b.seat);
  }

  const byId = (id: string) => snap.view.players.find((p) => p.id === id);
  const nameOf = (id: string) => byId(id)?.nickname ?? '';

  function myTurn(): boolean {
    const v = snap.view;
    const m = me();
    return v.phase === 'PLAYING' && Boolean(m && m.seat >= 0 && !m.out) && v.currentTurn === snap.me;
  }

  const targetCount = () => byId(snap.view.targetId)?.handCount ?? 0;

  const pairing = () => snap.view.phase === 'PAIRING';
  /** TF-07: 뽑은 뒤 짝을 내는 단계 */
  const pairStep = () => snap.view.phase === 'PLAYING' && snap.view.step === 'pair';
  const myPairStep = () => pairStep() && myTurn();
  /** TF-03: 내가 처음 짝 내기를 할 수 있는 상태 */
  const canSetupPair = () => pairing() && (me()?.seat ?? -1) >= 0 && !me()?.pairsDone;

  /** 같은 숫자 두 장 이상 가진 숫자들 (처음 짝 내기에서 낼 수 있는 짝) */
  function pairableRanks(): thief.Rank[] {
    return thief.pairableRanks(snap.hand);
  }

  /** 뽑은 뒤 낼 짝: 방금 뽑은 카드와 같은 숫자의 내 패 카드 */
  function pendingPair(): [string, string] | null {
    const d = snap.drawn?.card;
    if (!d || !myPairStep()) return null;
    const rank = thief.rankOf(d);
    const other = snap.hand.find((c) => c !== d && thief.rankOf(c) === rank);
    return other ? [d, other] : null;
  }

  /** 방금 뽑은 카드를 강조해 보여 준다: 짝을 낼 때까지, 짝이 없으면 잠깐 */
  function drawnCardNow(): string | null {
    const d = snap.drawn;
    if (!d) return null;
    if (myPairStep() || Date.now() - d.at < FLASH_MS) return snap.hand.includes(d.card) ? d.card : null;
    return null;
  }

  function sendPair(): void {
    if (canSetupPair()) {
      if (picked.length !== 2) return;
      session.send('pair', { cards: [...picked] });
      picked = [];
      return;
    }
    const pair = pendingPair();
    if (pair) session.send('pair', { cards: pair, turnId: snap.view.turnId });
  }

  function autoPairs(): void {
    if (!canSetupPair()) return;
    session.send('auto_pairs', {});
    picked = [];
  }

  /** 처음 짝 내기: 카드를 누르면 고른다. 같은 숫자면 두 장째, 다른 숫자면 새로 고른다 */
  function togglePicked(card: string): void {
    if (!canSetupPair() || thief.isJoker(card)) return;
    if (picked.includes(card)) picked = picked.filter((c) => c !== card);
    else if (picked.length === 1 && thief.rankOf(picked[0] as string) === thief.rankOf(card))
      picked = [...picked, card];
    else picked = [card];
    paint();
  }

  function draw(): void {
    if (!myTurn() || snap.view.step === 'pair' || sel === null || sel >= targetCount()) return;
    session.send('draw', { index: sel, turnId: snap.view.turnId });
    sel = null;
  }

  function move(dir: 1 | -1): void {
    const n = targetCount();
    if (!myTurn() || snap.view.step === 'pair' || n === 0) return;
    sel = sel === null ? (dir === 1 ? 0 : n - 1) : (sel + dir + n) % n;
    paint();
  }

  function onKey(e: KeyboardEvent): void {
    if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target instanceof HTMLButtonElement && (e.key === ' ' || e.key === 'Enter')) return;
    if (pairing() || pairStep()) {
      if (e.key === 'Enter') {
        sendPair();
        e.preventDefault();
      } else if ((e.key === 'a' || e.key === 'A') && pairing()) {
        autoPairs();
        e.preventDefault();
      }
      return;
    }
    if (e.key === 'ArrowRight') {
      move(1);
      e.preventDefault();
    } else if (e.key === 'ArrowLeft') {
      move(-1);
      e.preventDefault();
    } else if (e.key === 'Enter' || e.key === ' ') {
      draw();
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
            class: `yt-p tf-p${active ? ' active' : ''}${p.out && v.phase === 'PLAYING' ? ' out' : ''}${p.id === snap.me ? ' me' : ''}`,
            'aria-current': active ? 'true' : null,
            'data-testid': `tf-chip-${p.seat}`,
          },
          h(
            'span',
            { class: `avatar tone-${(p.seat % 6) + 1}`, 'aria-hidden': 'true' },
            p.id === snap.me ? '나' : ([...p.nickname][0] ?? ''),
          ),
          h('span', { class: 'nm' }, p.nickname),
          tag ? h('span', { class: `ud-tag${tag === '끊김' ? ' off' : ''}` }, tag) : null,
          v.phase === 'PAIRING'
            ? h(
                'span',
                { class: `tf-state${p.pairsDone ? ' ok' : ''}` },
                p.pairsDone ? '완료 ✓' : '고르는 중',
              )
            : p.out && v.phase === 'PLAYING'
              ? h('span', { class: 'tf-out' }, '안전')
              : h('span', { class: 'tot' }, `${p.handCount}장`),
          active ? h('span', { class: 't', 'data-timer': '' }, h('i')) : null,
        );
      }),
    );
  }

  function noteView(): HTMLElement | null {
    const v = snap.view;
    if (v.phase === 'STARTING') return h('div', { class: 'tf-flash', role: 'status' }, '곧 시작합니다');
    const f = snap.flash;
    const pf = snap.pairFlash;
    const now = Date.now();
    if (v.phase === 'PAIRING' && canSetupPair()) {
      const left = pairableRanks().reduce(
        (a, r) => a + Math.floor(snap.hand.filter((c) => thief.rankOf(c) === r).length / 2),
        0,
      );
      return h(
        'div',
        { class: 'tf-flash', role: 'status', 'data-testid': 'tf-note' },
        left > 0 ? `같은 숫자 두 장을 골라 짝으로 내려놓아요 · 남은 짝 ${left}개` : '낼 짝이 없어요',
      );
    }
    if (v.phase === 'PAIRING')
      return h(
        'div',
        { class: 'tf-flash', role: 'status' },
        (me()?.seat ?? -1) >= 0 ? '완료했어요. 다른 사람을 기다려요' : '다른 사람들이 짝을 내려놓는 중이에요',
      );
    const dn = snap.drawn;
    if (myPairStep() && dn) {
      const rank = thief.rankOf(dn.card) ?? '';
      return h(
        'div',
        { class: 'tf-flash tf-drawn', role: 'status', 'data-testid': 'tf-note' },
        h(
          'span',
          {},
          `${nameOf(v.targetId)} 님의 카드에서 `,
          h('b', {}, `${rank}${SYMBOL[thief.suitOf(dn.card) as thief.Suit] ?? ''}`),
          '을 뽑았어요 · 내 패에 같은 숫자가 있어요',
        ),
      );
    }
    if (pairStep() && !myTurn())
      return h(
        'div',
        { class: 'tf-flash', role: 'status' },
        `${nameOf(v.currentTurn)} 님이 짝을 내려놓는 중이에요`,
      );
    if (dn && now - dn.at < FLASH_MS && !pairStep() && f?.toId === snap.me && !f.pending)
      return h(
        'div',
        { class: 'tf-flash', role: 'status', 'data-testid': 'tf-note' },
        `${thief.isJoker(dn.card) ? '조커' : `${thief.rankOf(dn.card)}${SYMBOL[thief.suitOf(dn.card) as thief.Suit] ?? ''}`}를 뽑았어요 · 짝이 없어요`,
      );
    if (pf && now - pf.at < FLASH_MS && !pairStep())
      return h(
        'div',
        { class: 'tf-flash', role: 'status' },
        `${pf.playerId === snap.me ? '내가' : `${nameOf(pf.playerId)} 님이`} ${pf.rank} 짝을 내려놓았어요${pf.isAuto ? ' (대신)' : ''}`,
      );
    if (f && now - f.at < FLASH_MS) {
      if (f.isAuto && f.toId === snap.me)
        return h(
          'div',
          { class: 'tf-flash', role: 'status' },
          svg(icons.robot),
          me()?.autopilot
            ? '봇이 대신 뽑고 있어요. 직접 뽑으면 돌려받아요'
            : '시간이 지나 대신 뽑았어요. 한 번 더 지나면 봇이 이어서 해요',
        );
      return h(
        'div',
        { class: 'tf-flash', role: 'status' },
        `${nameOf(f.toId)} 님이 ${nameOf(f.fromId)} 님에게서 뽑았어요${f.isAuto ? ' (대신)' : ''}`,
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
    if (myTurn() && v.step !== 'pair')
      return h('div', { class: 'tf-flash', role: 'status' }, '내 차례예요. 카드를 골라 뽑아요');
    return null;
  }

  function pairsView(): HTMLElement {
    return h(
      'div',
      { class: 'tf-pairs', 'aria-label': '내려놓은 짝' },
      h('b', {}, '내려놓은 짝'),
      ...(snap.view.pairs.length === 0
        ? [h('span', {}, '아직 없어요')]
        : snap.view.pairs.map((r) => h('span', { class: 'tf-pair' }, r))),
    );
  }

  function targetView(): HTMLElement {
    const v = snap.view;
    const target = byId(v.targetId);
    const drawer = byId(v.currentTurn);
    const mine = myTurn();
    const n = target?.handCount ?? 0;
    const title = mine
      ? `${target?.nickname ?? ''} 님의 패에서 한 장 뽑아요`
      : target?.id === snap.me
        ? `${drawer?.nickname ?? ''} 님이 나에게서 뽑는 중이에요`
        : v.phase === 'STARTING'
          ? '곧 시작합니다'
          : `${drawer?.nickname ?? ''} 님이 ${target?.nickname ?? ''} 님에게서 뽑는 중이에요`;
    const backs = Array.from({ length: n }, (_, i) => {
      const b = h(
        'button',
        {
          class: `tf-back${sel === i ? ' sel' : ''}`,
          type: 'button',
          disabled: !mine,
          'aria-pressed': mine ? String(sel === i) : null,
          'aria-label': `${i + 1}번 카드`,
          'data-testid': `tf-back-${i}`,
        },
        h('span', {}, String(i + 1)),
      );
      b.addEventListener('click', () => {
        sel = i;
        paint();
      });
      return b;
    });
    return h(
      'section',
      { class: 'tf-target', 'aria-label': '뽑을 패' },
      h(
        'h3',
        {},
        target
          ? h(
              'span',
              { class: `avatar tone-${(target.seat % 6) + 1}`, 'aria-hidden': 'true' },
              [...target.nickname][0] ?? '',
            )
          : null,
        title,
      ),
      h('div', { class: 'tf-backs' }, ...backs),
      h('div', { class: 'tf-gap' }),
    );
  }

  function handView(): HTMLElement {
    const m = me();
    const cards = sorted(snap.hand);
    const played = Boolean(m && m.seat >= 0);
    const setup = canSetupPair();
    const dn = drawnCardNow();
    const pp = pendingPair();
    const ranks = new Set<string>(pairing() ? pairableRanks() : []);
    const hint = setup
      ? picked.length === 2
        ? `${thief.rankOf(picked[0] as string)} 두 장을 골랐어요`
        : '같은 숫자 두 장을 골라요'
      : myPairStep()
        ? '짝이 될 카드가 표시돼요'
        : '숫자 순 정렬';
    return h(
      'section',
      { class: 'tf-hand-wrap', 'aria-label': '내 패' },
      h(
        'h3',
        {},
        h('span', {}, played ? `내 패 · ${cards.length}장` : '관전 중'),
        h('span', { class: 'hint' }, hint),
      ),
      played && m?.out
        ? h('p', { class: 'hint tf-safe' }, '패를 다 내려놓았어요. 안전해요!')
        : h(
            'div',
            {
              class: `tf-hand${cards.length > MULTI_FROM ? ' multi' : cards.length >= TIGHT_FROM ? ' tight' : ''}`,
              'data-testid': 'tf-hand',
            },
            ...cards.map((c, i) => {
              const cls = [
                thief.isJoker(c) ? 'joker-hl' : '',
                c === dn ? 'drawn' : '',
                pp && (c === pp[0] || c === pp[1]) ? 'pair' : '',
                setup && ranks.has(thief.rankOf(c) ?? '') ? 'pair' : '',
                picked.includes(c) ? 'sel' : '',
              ]
                .filter(Boolean)
                .join(' ');
              if (!setup) return cardFace(c, cls);
              const b = h(
                'button',
                {
                  class: `tf-card${picked.includes(c) ? ' on' : ''}`,
                  type: 'button',
                  disabled: thief.isJoker(c),
                  'aria-pressed': String(picked.includes(c)),
                  'data-testid': `tf-card-${i}`,
                },
                cardFace(c, cls),
              );
              b.addEventListener('click', () => togglePicked(c));
              return b;
            }),
          ),
      dn
        ? h('p', { class: 'tf-cap' }, h('span', { class: 'tf-badge' }, '뽑은 카드'), ' 보라 테두리')
        : pp || (setup && ranks.size > 0)
          ? h('p', { class: 'tf-cap' }, '초록 테두리 = 짝이 될 카드')
          : null,
    );
  }

  function waitView(): HTMLElement | null {
    const v = snap.view;
    const m = me();
    if (myTurn() || v.phase !== 'PLAYING' || !m || m.seat < 0 || m.out || pairStep()) return null;
    const n = seated().filter((p) => !p.out);
    const cur = n.findIndex((p) => p.id === v.currentTurn);
    const mine = n.findIndex((p) => p.id === snap.me);
    const ahead = cur >= 0 && mine >= 0 ? (mine - cur + n.length) % n.length : -1;
    return h(
      'div',
      { class: 'yt-wait tf-wait', role: 'status' },
      ahead > 0 ? h('span', {}, '내 차례는 ', h('b', {}, `${ahead}명 뒤`), '예요') : '곧 내 차례예요',
    );
  }

  function dockView(): HTMLElement | null {
    if (canSetupPair()) {
      const auto = h(
        'button',
        { class: 'btn', type: 'button', 'data-testid': 'tf-auto' },
        '남은 짝 자동으로 내기',
      );
      auto.addEventListener('click', autoPairs);
      const rank = picked.length === 2 ? thief.rankOf(picked[0] as string) : null;
      const go = h(
        'button',
        {
          class: 'btn btn-primary',
          type: 'button',
          disabled: picked.length !== 2,
          'data-testid': 'tf-pair',
        },
        rank ? `${rank} 짝 내기` : '짝 내기',
      );
      go.addEventListener('click', sendPair);
      return h('div', { class: 'yt-dock' }, h('div', { class: 'tf-actions' }, auto, go));
    }
    if (myPairStep()) {
      const pair = pendingPair();
      const go = h(
        'button',
        { class: 'btn btn-primary yt-confirm', type: 'button', disabled: !pair, 'data-testid': 'tf-pair' },
        pair ? `${thief.rankOf(pair[0]) ?? ''} 짝 내기` : '짝 내기',
      );
      go.addEventListener('click', sendPair);
      return h('div', { class: 'yt-dock' }, go);
    }
    if (!myTurn() || snap.view.step === 'pair') return null;
    const b = h(
      'button',
      {
        class: 'btn btn-primary yt-confirm',
        type: 'button',
        disabled: sel === null,
        'data-testid': 'tf-draw',
      },
      sel === null ? '뽑을 카드를 골라요' : `${sel + 1}번 카드 뽑기`,
    );
    b.addEventListener('click', draw);
    return h('div', { class: 'yt-dock' }, b);
  }

  function resultView(): HTMLElement {
    const v = snap.view;
    const loser = byId(v.loserId);
    const m = me();
    const played = Boolean(m && m.seat >= 0);
    const hit = v.loserId === snap.me;
    const again = h('button', { class: 'btn btn-primary', type: 'button' }, '다시 하기');
    again.addEventListener('click', () => session.send('rematch', {}));
    const leave = h('button', { class: 'btn', type: 'button' }, '나가기');
    leave.addEventListener('click', onExit);
    const card = hit
      ? h(
          'section',
          { class: 'tf-hit', 'data-testid': 'result' },
          cardFace(thief.JOKER, 'big'),
          h('p', { class: 't' }, '당첨!'),
          h('p', { class: 's' }, '조커를 끝까지 들고 있었어요'),
        )
      : h(
          'section',
          { class: 'tf-hit pass', 'data-testid': 'result' },
          h('p', { class: 't' }, played ? '통과!' : `${loser?.nickname ?? ''} 님 당첨`),
          h('p', { class: 's' }, h('b', {}, loser?.nickname ?? ''), ' 님이 조커를 끝까지 들고 있었어요'),
        );
    const rows = [...seated()].sort((a, b) => a.outOrder - b.outOrder);
    return h(
      'div',
      { class: 'ud-result yt-result' },
      card,
      h(
        'section',
        { class: 'tf-final', 'aria-label': '결과' },
        ...rows.map((p) =>
          h(
            'div',
            { class: `row${p.id === v.loserId ? ' lose' : ''}` },
            h('span', { class: 'nm' }, p.id === snap.me ? `${p.nickname} (나)` : p.nickname),
            h('span', { class: 'tag' }, p.id === v.loserId ? '당첨' : `안전 ${p.outOrder}번째`),
            h('span', { class: 'cards' }, ...p.finalHand.map((c) => cardFace(c))),
          ),
        ),
      ),
      h('p', { class: 'hint tf-sum' }, `뽑기 ${v.draws}번`),
      h('div', { class: 'result-actions' }, leave, again),
    );
  }

  function paint(): void {
    const v = snap.view;
    if (v.turnId !== lastTurnId) {
      lastTurnId = v.turnId;
      sel = null;
    }
    // 낸 카드나 사라진 카드는 선택에서 뺀다
    picked = picked.filter((c) => snap.hand.includes(c));
    if (!pairing()) picked = [];
    if (sel !== null && sel >= targetCount()) sel = null;
    conn.replaceChildren(snap.connection === 'online' ? '' : svg(icons.offline));
    count.textContent = v.phase === 'PLAYING' ? `뽑기 ${v.draws + 1}번째` : '';
    if (v.phase === 'GAME_OVER') {
      body.className = 'yt-col over';
      body.replaceChildren(playersView(), resultView());
      return;
    }
    body.className = 'yt-col';
    const note = noteView();
    const wait = waitView();
    const dock = dockView();
    const showTarget = v.phase !== 'PAIRING' && !myPairStep();
    body.replaceChildren(
      playersView(),
      ...(note ? [note] : []),
      pairsView(),
      ...(showTarget ? [targetView()] : []),
      handView(),
      ...(wait ? [wait] : []),
      ...(dock ? [dock] : []),
    );
    tick();
  }

  function tick(): void {
    cancelAnimationFrame(raf);
    const v = snap.view;
    if (v.phase === 'PAIRING' && v.phaseEndsAt > 0) {
      const left = Math.max(0, v.phaseEndsAt - session.serverNow());
      count.textContent = `짝 내기 ${Math.ceil(left / 1000)}초`;
      count.classList.toggle('urgent', left <= URGENT_MS);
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
    if (snap.view.phase !== 'PLAYING' && snap.view.phase !== 'PAIRING') return;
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
