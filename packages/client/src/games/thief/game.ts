import { thief } from '@wmg/rules';
import { h, svg } from '../../dom.js';
import { icons } from '../../icons.js';
import type { ThiefPlayerView, ThiefSession, ThiefSnapshot } from './session.js';
import { playerName } from '../../i18n/names.js';
import { t } from '../../i18n/t.js';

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
      {
        class: `oc-card joker color ${extra}`,
        'data-card': card,
        role: 'img',
        'aria-label': t('thief.game.01'),
      },
      h('span', { class: 'oc-corner' }, t('thief.game.01')),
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
const nm = (p: { nickname: string; isBot?: boolean } | undefined | null): string =>
  p ? playerName({ nickname: p.nickname, isBot: p.isBot ?? false }) : '';

export function mountThiefGame(root: HTMLElement, session: ThiefSession, onExit: () => void): () => void {
  let snap: ThiefSnapshot = session.snapshot;
  let raf = 0;
  let sel: number | null = null;
  let lastTurnId = '';
  /** 처음 짝 내기에서 고른 카드 (같은 숫자 두 장까지) */
  let picked: string[] = [];

  const exit = h(
    'button',
    { class: 'btn btn-ghost back-link', type: 'button' },
    svg(icons.back),
    t('waiting.leave'),
  );
  exit.addEventListener('click', () => {
    const playing =
      (snap.view.phase === 'PLAYING' || snap.view.phase === 'PAIRING') &&
      (me()?.seat ?? -1) >= 0 &&
      !me()?.out;
    if (!playing || confirm(t('thief.game.02'))) onExit();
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
  const nameOf = (id: string) => nm(byId(id));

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
      { class: `yt-players n${list.length}`, 'aria-label': t('waiting.players') },
      ...list.map((p) => {
        const active = v.phase === 'PLAYING' && v.currentTurn === p.id;
        const tag =
          p.replaced || p.autopilot ? t('party.tagBotTook') : !p.connected ? t('party.tagOffline') : '';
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
            p.id === snap.me ? t('waiting.metaMe') : ([...p.nickname][0] ?? ''),
          ),
          h('span', { class: 'nm' }, nm(p)),
          tag
            ? h('span', { class: `ud-tag${!p.connected && !(p.replaced || p.autopilot) ? ' off' : ''}` }, tag)
            : null,
          v.phase === 'PAIRING'
            ? h(
                'span',
                { class: `tf-state${p.pairsDone ? ' ok' : ''}` },
                p.pairsDone ? t('thief.game.03') : t('thief.game.04'),
              )
            : p.out && v.phase === 'PLAYING'
              ? h('span', { class: 'tf-out' }, t('thief.game.05'))
              : h('span', { class: 'tot' }, t('thief.game.06', { handCount: p.handCount })),
          active ? h('span', { class: 't', 'data-timer': '' }, h('i')) : null,
        );
      }),
    );
  }

  function noteView(): HTMLElement | null {
    const v = snap.view;
    if (v.phase === 'STARTING') return h('div', { class: 'tf-flash', role: 'status' }, t('party.starting'));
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
        left > 0 ? t('thief.game.07', { left }) : t('thief.game.08'),
      );
    }
    if (v.phase === 'PAIRING')
      return h(
        'div',
        { class: 'tf-flash', role: 'status' },
        (me()?.seat ?? -1) >= 0 ? t('thief.game.09') : t('thief.game.10'),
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
          t('thief.game.11', { targetId: nameOf(v.targetId) }),
          h('b', {}, `${rank}${SYMBOL[thief.suitOf(dn.card) as thief.Suit] ?? ''}`),
          t('thief.game.12'),
        ),
      );
    }
    if (pairStep() && !myTurn())
      return h(
        'div',
        { class: 'tf-flash', role: 'status' },
        t('thief.game.13', { currentTurn: nameOf(v.currentTurn) }),
      );
    if (dn && now - dn.at < FLASH_MS && !pairStep() && f?.toId === snap.me && !f.pending)
      return h(
        'div',
        { class: 'tf-flash', role: 'status', 'data-testid': 'tf-note' },
        thief.isJoker(dn.card)
          ? t('thief.noPair.joker')
          : t('thief.noPair.card', {
              card: `${thief.rankOf(dn.card) ?? ''}${SYMBOL[thief.suitOf(dn.card) as thief.Suit] ?? ''}`,
            }),
      );
    if (pf && now - pf.at < FLASH_MS && !pairStep())
      return h(
        'div',
        { class: 'tf-flash', role: 'status' },
        pf.playerId === snap.me
          ? pf.isAuto
            ? t('thief.pair.meAuto', { rank: pf.rank })
            : t('thief.pair.me', { rank: pf.rank })
          : pf.isAuto
            ? t('thief.pair.byOtherAuto', { name: nameOf(pf.playerId), rank: pf.rank })
            : t('thief.pair.byOther', { name: nameOf(pf.playerId), rank: pf.rank }),
      );
    if (f && now - f.at < FLASH_MS) {
      if (f.isAuto && f.toId === snap.me)
        return h(
          'div',
          { class: 'tf-flash', role: 'status' },
          svg(icons.robot),
          me()?.autopilot ? t('thief.game.14') : t('thief.game.15'),
        );
      return h(
        'div',
        { class: 'tf-flash', role: 'status' },
        f.isAuto
          ? t('thief.pull.auto', { to: nameOf(f.toId), from: nameOf(f.fromId) })
          : t('thief.pull.normal', { to: nameOf(f.toId), from: nameOf(f.fromId) }),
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
          t('thief.game.16', { nickname: nm(n) }),
        );
      if (n.reason === 'disconnected' && p && !p.connected)
        return h(
          'div',
          { class: 'tf-flash', role: 'status' },
          svg(icons.wifiOff),
          t('thief.game.17', { nickname: nm(n) }),
        );
    }
    if (myTurn() && v.step !== 'pair')
      return h('div', { class: 'tf-flash', role: 'status' }, t('thief.game.18'));
    return null;
  }

  function pairsView(): HTMLElement {
    return h(
      'div',
      { class: 'tf-pairs', 'aria-label': t('thief.game.19') },
      h('b', {}, t('thief.game.19')),
      ...(snap.view.pairs.length === 0
        ? [h('span', {}, t('thief.game.20'))]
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
      ? t('thief.game.21', { nickname: nm(target) })
      : target?.id === snap.me
        ? t('thief.game.22', { nickname: nm(drawer) })
        : v.phase === 'STARTING'
          ? t('party.starting')
          : t('thief.game.23', { nickname: nm(drawer), nickname2: nm(target) });
    const backs = Array.from({ length: n }, (_, i) => {
      const b = h(
        'button',
        {
          class: `tf-back${sel === i ? ' sel' : ''}`,
          type: 'button',
          disabled: !mine,
          'aria-pressed': mine ? String(sel === i) : null,
          'aria-label': t('thief.game.24', { i: i + 1 }),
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
      { class: 'tf-target', 'aria-label': t('thief.game.25') },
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
        ? t('thief.game.26', { string: thief.rankOf(picked[0] as string) ?? '' })
        : t('thief.game.27')
      : myPairStep()
        ? t('thief.game.28')
        : t('thief.game.29');
    return h(
      'section',
      { class: 'tf-hand-wrap', 'aria-label': t('thief.game.30') },
      h(
        'h3',
        {},
        h('span', {}, played ? t('thief.game.31', { cards: cards.length }) : t('party.spectating')),
        h('span', { class: 'hint' }, hint),
      ),
      played && m?.out
        ? h('p', { class: 'hint tf-safe' }, t('thief.game.32'))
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
        ? h(
            'p',
            { class: 'tf-cap' },
            h('span', { class: 'tf-badge' }, t('thief.game.33')),
            t('thief.game.34'),
          )
        : pp || (setup && ranks.size > 0)
          ? h('p', { class: 'tf-cap' }, t('thief.game.35'))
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
      ahead > 0
        ? h('span', {}, t('thief.game.36'), h('b', {}, t('thief.game.37', { ahead })), t('thief.game.38'))
        : t('thief.game.39'),
    );
  }

  function dockView(): HTMLElement | null {
    if (canSetupPair()) {
      const auto = h(
        'button',
        { class: 'btn', type: 'button', 'data-testid': 'tf-auto' },
        t('thief.game.40'),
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
        rank ? t('thief.game.41', { rank }) : t('thief.game.42'),
      );
      go.addEventListener('click', sendPair);
      return h('div', { class: 'yt-dock' }, h('div', { class: 'tf-actions' }, auto, go));
    }
    if (myPairStep()) {
      const pair = pendingPair();
      const go = h(
        'button',
        { class: 'btn btn-primary yt-confirm', type: 'button', disabled: !pair, 'data-testid': 'tf-pair' },
        pair ? t('thief.game.43', { pair: thief.rankOf(pair[0]) ?? '' }) : t('thief.game.42'),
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
      sel === null ? t('thief.game.44') : t('thief.game.45', { sel: sel + 1 }),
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
    const again = h('button', { class: 'btn btn-primary', type: 'button' }, t('party.again'));
    again.addEventListener('click', () => session.send('rematch', {}));
    const leave = h('button', { class: 'btn', type: 'button' }, t('waiting.leave'));
    leave.addEventListener('click', onExit);
    const card = hit
      ? h(
          'section',
          { class: 'tf-hit', 'data-testid': 'result' },
          cardFace(thief.JOKER, 'big'),
          h('p', { class: 't' }, t('party.win')),
          h('p', { class: 's' }, t('thief.game.46')),
        )
      : h(
          'section',
          { class: 'tf-hit pass', 'data-testid': 'result' },
          h('p', { class: 't' }, played ? t('party.pass') : t('thief.game.47', { nickname: nm(loser) })),
          h('p', { class: 's' }, h('b', {}, nm(loser)), t('thief.game.48')),
        );
    const rows = [...seated()].sort((a, b) => a.outOrder - b.outOrder);
    return h(
      'div',
      { class: 'ud-result yt-result' },
      card,
      h(
        'section',
        { class: 'tf-final', 'aria-label': t('thief.game.49') },
        ...rows.map((p) =>
          h(
            'div',
            { class: `row${p.id === v.loserId ? ' lose' : ''}` },
            h('span', { class: 'nm' }, p.id === snap.me ? t('thief.game.50', { nickname: nm(p) }) : nm(p)),
            h(
              'span',
              { class: 'tag' },
              p.id === v.loserId ? t('thief.game.51') : t('thief.game.52', { outOrder: p.outOrder }),
            ),
            h('span', { class: 'cards' }, ...p.finalHand.map((c) => cardFace(c))),
          ),
        ),
      ),
      h('p', { class: 'hint tf-sum' }, t('thief.game.53', { draws: v.draws })),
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
    count.textContent = v.phase === 'PLAYING' ? t('thief.game.54', { draws: v.draws + 1 }) : '';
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
      count.textContent = t('thief.game.55', { left: Math.ceil(left / 1000) });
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
