import { oneCard } from '@wmg/rules';
import { h, svg, toast } from '../../dom.js';
import { icons } from '../../icons.js';
import { avatar } from '../../screens/avatar.js';
import { cardFace, cardName, playHint, suitName, suitSymbol } from './cards.js';
import type { OneCardPlayerView, OneCardSession, OneCardSnapshot } from './session.js';
import { t } from '../../i18n/t.js';
import { playerName } from '../../i18n/names.js';

const URGENT_MS = 5000;
/** 판정 결과 알림을 보여 주는 시간 */
const CALL_NOTICE_MS = 3500;
const CARD_W = 52;

/**
 * 원카드 게임 화면 (one-card.md 11장, 시안 1~4).
 * 위: 상대(이름, 패 장수, 차례), 가운데: 덱·맨 위 카드·조건·공격·타이머, 아래: 내 패(부채꼴) + 가져오기.
 * 원카드 창이 열리면 가운데에 큰 버튼, 7을 내면 모양 고르기 시트를 띄운다.
 */
export function mountOneCardGame(root: HTMLElement, session: OneCardSession, onExit: () => void): () => void {
  let snap: OneCardSnapshot = session.snapshot;
  let pressedWindow = '';
  let raf = 0;

  const exit = h(
    'button',
    { class: 'btn btn-ghost back-link', type: 'button' },
    svg(icons.back),
    t('waiting.leave'),
  );
  exit.addEventListener('click', () => {
    const playing = snap.view.phase === 'PLAYING' && me()?.status === 'playing';
    if (!playing || confirm(t('oneCard.game.01'))) onExit();
  });
  const conn = h('span', { class: 'hint' });
  const direction = h('span', { class: 'oc-direction', 'data-testid': 'direction' });
  const statusbar = h('header', { class: 'statusbar oc-bar' }, exit, conn, direction);

  const notice = h('div', { class: 'oc-notice', role: 'status', 'aria-live': 'polite', hidden: true });
  const opponents = h('div', { class: 'oc-opps', 'data-testid': 'opponents' });
  const deck = h('div', { class: 'oc-deck', 'aria-label': t('oneCard.game.02') });
  const top = h('div', { class: 'oc-top', 'data-testid': 'top-card' });
  const meta = h('div', { class: 'oc-meta', 'data-testid': 'table-meta' });
  const timer = h('div', { class: 'oc-timer', 'data-timer': '' }, h('i'));
  const center = h(
    'section',
    { class: 'oc-center', 'aria-label': t('oneCard.game.03') },
    h('div', { class: 'oc-pile' }, deck, top),
    meta,
    timer,
  );
  const hand = h('div', {
    class: 'oc-hand',
    role: 'group',
    'aria-label': t('oneCard.game.04'),
    'data-testid': 'oc-hand',
  });
  const drawBtn = h(
    'button',
    { class: 'btn btn-block', type: 'button', 'data-testid': 'oc-draw' },
    t('oneCard.game.05'),
  );
  const passBtn = h(
    'button',
    { class: 'btn btn-block', type: 'button', 'data-testid': 'oc-pass', hidden: true },
    t('oneCard.game.06'),
  );
  const actions = h('div', { class: 'oc-actions' }, drawBtn, passBtn);
  // 내 패 장수 (폰에서 겹친 카드만으로는 세기 어렵다)
  const myCount = h('span', { class: 'oc-my-count', 'data-testid': 'my-count', 'aria-live': 'polite' });
  const handHead = h(
    'div',
    { class: 'oc-hand-head' },
    h('span', { class: 'oc-hand-title' }, t('oneCard.game.04')),
    myCount,
  );
  const mine = h('section', { class: 'oc-mine' }, handHead, hand, actions);

  const callBtn = h('button', {
    class: 'oc-call',
    type: 'button',
    'data-testid': 'oc-one-card',
    hidden: true,
  });
  const sheetSlot = h('div');
  const result = h('div', { class: 'gomoku-result oc-result', hidden: true, 'data-testid': 'result' });
  const shell = h(
    'div',
    { class: 'oc' },
    statusbar,
    notice,
    opponents,
    center,
    mine,
    callBtn,
    sheetSlot,
    result,
  );
  root.replaceChildren(shell);

  drawBtn.addEventListener('click', () => {
    if (!canAct()) return;
    session.send('draw', { turnId: snap.view.turnId });
  });
  passBtn.addEventListener('click', () => {
    if (!canAct()) return;
    session.send('pass', { turnId: snap.view.turnId });
  });
  callBtn.addEventListener('click', () => {
    const id = snap.view.windowId;
    if (!id) return;
    pressedWindow = id;
    session.send('call_one_card', { windowId: id });
    paint();
  });

  function me(): OneCardPlayerView | undefined {
    return snap.view.players.find((p) => p.id === snap.me);
  }

  function seated(): OneCardPlayerView[] {
    return snap.view.players.filter((p) => !p.spectator && p.seat >= 0).sort((a, b) => a.seat - b.seat);
  }

  function myTurn(): boolean {
    const v = snap.view;
    return v.phase === 'PLAYING' && !v.windowId && v.currentTurn === snap.me && me()?.status === 'playing';
  }

  function canAct(): boolean {
    return myTurn() && Boolean(snap.view.turnId);
  }

  function playView(): oneCard.PlayView {
    const v = snap.view;
    return {
      discard: v.topCard ? [v.topCard] : [],
      chosenSuit: v.chosenSuit || null,
      attack: v.attack,
      drawn: snap.drawn,
    };
  }

  function playable(card: string): boolean {
    return canAct() && Boolean(snap.view.topCard) && oneCard.canPlayCard(playView(), card);
  }

  function play(card: string): void {
    if (!playable(card)) {
      if (canAct()) toast(t('oneCard.game.07'));
      return;
    }
    if (oneCard.rankOf(card) === '7') {
      openSuitSheet(card);
      return;
    }
    session.send('play', { card, turnId: snap.view.turnId });
  }

  /** 시안 4: 7을 내면 다음 모양 고르기 (C-12) */
  function openSuitSheet(card: string): void {
    const turnId = snap.view.turnId;
    const close = () => sheetSlot.replaceChildren();
    const buttons = oneCard.SUITS.map((s) => {
      const b = h(
        'button',
        {
          class: `oc-suit ${s === 'H' || s === 'D' ? 'red' : 'black'}`,
          type: 'button',
          'aria-label': suitName(s),
          'data-testid': `suit-${s}`,
        },
        suitSymbol(s),
      );
      b.addEventListener('click', () => {
        close();
        if (snap.view.turnId === turnId) session.send('play', { card, suit: s, turnId });
      });
      return b;
    });
    const cancel = h('button', { class: 'btn btn-block', type: 'button' }, t('common.cancel'));
    cancel.addEventListener('click', close);
    const backdrop = h(
      'div',
      { class: 'oc-sheet-backdrop' },
      h(
        'div',
        { class: 'oc-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('oneCard.game.08') },
        h('strong', {}, t('oneCard.game.08')),
        h('div', { class: 'oc-suits' }, ...buttons),
        cancel,
      ),
    );
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) close();
    });
    sheetSlot.replaceChildren(backdrop);
    buttons[0]?.focus();
  }

  /** 상대: 내 다음 자리부터 진행 순서대로 */
  function drawOpponents(): void {
    const v = snap.view;
    const all = seated();
    const mySeat = me()?.seat ?? -1;
    const others = all.filter((p) => p.id !== snap.me);
    if (mySeat >= 0)
      others.sort(
        (a, b) =>
          ((a.seat - mySeat + all.length) % all.length) - ((b.seat - mySeat + all.length) % all.length),
      );
    opponents.replaceChildren(
      ...others.map((p) => {
        const active = v.phase === 'PLAYING' && (v.currentTurn === p.id || v.windowTarget === p.id);
        const backs = h(
          'span',
          { class: 'oc-backs', 'aria-hidden': 'true' },
          ...Array.from({ length: Math.min(p.handCount, 6) }, () => h('i')),
        );
        const state =
          p.status === 'finished'
            ? h('span', { class: 'oc-tag done' }, t('oneCard.game.09', { rank: p.rank }))
            : p.status === 'bankrupt'
              ? h('span', { class: 'oc-tag out' }, t('oneCard.game.10'))
              : p.handCount === 1
                ? h('span', { class: 'oc-tag one' }, t('oneCard.game.11'))
                : null;
        const extra = p.replaced
          ? h('span', { class: 'oc-sub' }, t('party.tagBotTook'))
          : !p.connected
            ? h('span', { class: 'oc-sub off' }, t('waiting.metaOffline'))
            : p.autopilot
              ? h('span', { class: 'oc-sub' }, t('oneCard.game.12'))
              : null;
        return h(
          'div',
          {
            class: `oc-opp${active ? ' active' : ''}${p.status && p.status !== 'playing' ? ' out' : ''}`,
            'data-player': p.id,
            'aria-label': active
              ? t('oneCard.opp.ariaTurn', { name: playerName(p), count: p.handCount })
              : t('oneCard.opp.aria', { name: playerName(p), count: p.handCount }),
          },
          avatar(p, p.seat),
          h('span', { class: 'oc-name' }, playerName(p), state),
          backs,
          h('span', { class: 'oc-count' }, t('oneCard.game.13', { handCount: p.handCount })),
          extra,
        );
      }),
    );
  }

  function drawCenter(): void {
    const v = snap.view;
    deck.replaceChildren(h('span', {}, t('oneCard.game.14', { deckCount: v.deckCount })));
    top.replaceChildren(v.topCard ? cardFace(v.topCard, 'big') : h('span', { class: 'oc-card empty' }));
    top.setAttribute(
      'aria-label',
      v.topCard ? t('oneCard.game.15', { topCard: cardName(v.topCard) }) : t('oneCard.game.16'),
    );
    const pills: HTMLElement[] = [];
    if (v.phase === 'PLAYING') {
      if (v.windowId) {
        pills.push(h('span', { class: 'oc-pill' }, t('oneCard.game.17')));
      } else {
        const turnPlayer = v.players.find((p) => p.id === v.currentTurn);
        const turnName = turnPlayer ? playerName(turnPlayer) : '';
        pills.push(
          h(
            'span',
            { class: `oc-pill${myTurn() ? ' mine' : ''}` },
            myTurn() ? t('oneCard.game.18') : t('oneCard.game.19', { turnName }),
          ),
        );
        if (v.attack > 0)
          pills.push(
            h(
              'span',
              { class: 'oc-pill atk', 'data-testid': 'attack' },
              t('oneCard.game.20', { attack: v.attack }),
            ),
          );
        if (v.chosenSuit)
          pills.push(
            h('span', { class: 'oc-pill' }, t('oneCard.game.21', { chosenSuit: suitSymbol(v.chosenSuit) })),
          );
        if (myTurn())
          pills.push(h('span', { class: 'oc-pill' }, playHint(v.topCard, v.chosenSuit, v.attack)));
      }
    }
    meta.replaceChildren(...pills);
    direction.textContent = v.direction === -1 ? t('oneCard.game.22') : t('oneCard.game.23');
  }

  /** 내 패: 겹친 부채꼴. 360px에서 20장이어도 한 장씩 누를 수 있게 간격을 줄인다 */
  function drawHand(): void {
    const m = me();
    if (!m || m.seat < 0 || snap.role === 'spectator') {
      hand.replaceChildren(h('p', { class: 'hint oc-watch' }, t('oneCard.game.24')));
      actions.hidden = true;
      handHead.hidden = true;
      return;
    }
    handHead.hidden = false;
    const count = snap.hand.length;
    myCount.textContent = count === 1 ? t('oneCard.game.25') : t('oneCard.game.26', { count });
    myCount.classList.toggle('one', count === 1);
    myCount.classList.toggle('many', count >= 15);
    actions.hidden = false;
    const cards = [...snap.hand];
    const width = Math.max(240, hand.clientWidth || 328);
    const n = cards.length;
    // 폰 폭에서는 카드가 34px씩 보이게 겹친다. 넓은 화면(데스크톱)에서는 자리가 남으므로 거의 다 보이게 펼친다
    const maxStep = width >= 480 ? CARD_W - 6 : 34;
    const step = n > 1 ? Math.min(maxStep, (width - CARD_W) / (n - 1)) : 0;
    const used = CARD_W + step * Math.max(0, n - 1);
    const start = (width - used) / 2;
    const fan = n <= 9;
    const turn = canAct();
    hand.replaceChildren(
      ...cards.map((card, i) => {
        const ok = turn && playable(card);
        const offset = i - (n - 1) / 2;
        const b = h(
          'button',
          {
            class: `oc-hand-card${turn ? (ok ? ' up' : ' dim') : ''}`,
            type: 'button',
            'data-card': card,
            'aria-label': ok
              ? t('oneCard.hand.ariaPlayable', { card: cardName(card) })
              : t('oneCard.hand.aria', { card: cardName(card) }),
          },
          cardFace(card),
        );
        // CSP(style-src 'self')는 style 속성 문자열을 막는다. CSSOM으로 넣는다
        b.style.left = `${start + i * step}px`;
        if (fan) b.style.transform = `rotate(${offset * 3}deg) translateY(${Math.abs(offset) * 1.5}px)`;
        b.addEventListener('click', () => play(card));
        return b;
      }),
    );
    if (n === 0)
      hand.append(
        h(
          'p',
          { class: 'hint oc-watch' },
          m.status === 'finished'
            ? t('oneCard.game.27', { rank: m.rank })
            : m.status === 'bankrupt'
              ? t('oneCard.game.28')
              : '',
        ),
      );
    const v = snap.view;
    const drawn = snap.drawn !== null && turn;
    drawBtn.hidden = drawn;
    passBtn.hidden = !drawn;
    drawBtn.disabled = !turn;
    passBtn.disabled = !turn;
    drawBtn.classList.toggle('btn-danger', turn && v.attack > 0);
    drawBtn.textContent =
      turn && v.attack > 0 ? t('oneCard.game.29', { attack: v.attack }) : t('oneCard.game.05');
    if (m.status !== 'playing') actions.hidden = true;
  }

  /** 시안 3: 원카드 창. 판에 남아 있는 사람은 누구나 누를 수 있다 (C-30) */
  function drawCall(): void {
    const v = snap.view;
    const m = me();
    const show =
      v.phase === 'PLAYING' && Boolean(v.windowId) && m?.status === 'playing' && pressedWindow !== v.windowId;
    callBtn.hidden = !show;
    if (!show) return;
    const target = v.players.find((p) => p.id === v.windowTarget);
    callBtn.replaceChildren(
      h('span', { class: 'oc-call-title' }, t('oneCard.game.30')),
      h(
        'small',
        {},
        v.windowTarget === snap.me
          ? t('oneCard.game.31')
          : t('oneCard.game.32', { nickname: target ? playerName(target) : '' }),
      ),
    );
  }

  function drawNotice(): void {
    const v = snap.view;
    let text = '';
    let kind = '';
    const c = snap.call;
    const n = snap.notice;
    const name = (id: string | null) => {
      const found = v.players.find((p) => p.id === id);
      return found ? playerName(found) : '';
    };
    // 판이 끝나면 결과 화면 위에 지난 알림("○○ 님 원카드!")을 남기지 않는다
    if (v.phase === 'GAME_OVER') {
      // 알림 없음
    } else if (c && Date.now() - c.at < CALL_NOTICE_MS) {
      if (c.result === 'penalty') {
        text =
          c.playerId === snap.me
            ? t('oneCard.game.33', { callerId: name(c.callerId) })
            : t('oneCard.game.34', { callerId: name(c.callerId), playerId: name(c.playerId) });
        kind = 'off';
      } else if (c.result === 'safe') {
        text = t('oneCard.game.35', { playerId: name(c.playerId) });
        kind = 'ok';
      } else {
        text = t('oneCard.game.36', { playerId: name(c.playerId) });
        kind = 'bot';
      }
    } else if (n && v.phase === 'PLAYING' && n.playerId !== snap.me) {
      const p = v.players.find((x) => x.id === n.playerId);
      const age = Date.now() - n.at;
      if (n.reason === 'left' && age < 8000) {
        text = t('oneCard.game.37', { nickname: n.nickname });
        kind = 'bot';
      } else if (n.reason === 'disconnected' && p && !p.connected) {
        text = t('oneCard.game.38', { nickname: n.nickname });
        kind = 'off';
      } else if (n.reason === 'returned' && age < 4000) {
        text = t('oneCard.game.39', { nickname: n.nickname });
        kind = 'ok';
      }
    }
    notice.className = `oc-notice gomoku-notice ${kind}`;
    notice.hidden = !text;
    notice.textContent = text;
  }

  function drawResult(): void {
    const v = snap.view;
    if (v.phase === 'STARTING') {
      result.hidden = false;
      result.className = 'gomoku-result oc-result starting';
      result.replaceChildren(
        h('p', { class: 'result-title' }, t('party.starting')),
        h('p', { class: 'hint' }, t('oneCard.game.40')),
      );
      return;
    }
    if (v.phase !== 'GAME_OVER') {
      result.hidden = true;
      return;
    }
    const rows = [...seated()].sort((a, b) => (a.rank || 99) - (b.rank || 99));
    const mine = me();
    const title =
      !mine || mine.seat < 0
        ? t('oneCard.game.41')
        : mine.rank === 1
          ? t('oneCard.game.42')
          : t('oneCard.game.09', { rank: mine.rank });
    const again = h('button', { class: 'btn btn-primary', type: 'button' }, t('party.again'));
    again.addEventListener('click', () => session.send('rematch', {}));
    const leave = h('button', { class: 'btn', type: 'button' }, t('waiting.leave'));
    leave.addEventListener('click', onExit);
    result.hidden = false;
    result.className = `gomoku-result oc-result ${mine?.rank === 1 ? 'win' : ''}`;
    result.replaceChildren(
      h('p', { class: 'result-title' }, title),
      h(
        'ol',
        { class: 'oc-ranking' },
        ...rows.map((p) =>
          h(
            'li',
            { class: p.id === snap.me ? 'me' : '' },
            h('b', {}, t('oneCard.game.09', { rank: p.rank })),
            h('span', {}, playerName(p)),
            h(
              'span',
              { class: 'hint' },
              p.status === 'bankrupt'
                ? t('oneCard.game.10')
                : p.handCount === 0
                  ? t('oneCard.game.43')
                  : t('oneCard.game.44', { handCount: p.handCount }),
            ),
          ),
        ),
      ),
      h('div', { class: 'result-actions' }, leave, again),
    );
  }

  function paint(): void {
    drawOpponents();
    drawCenter();
    drawHand();
    drawCall();
    drawNotice();
    drawResult();
    conn.replaceChildren(snap.connection === 'online' ? '' : svg(icons.offline));
    tick();
  }

  function tick(): void {
    cancelAnimationFrame(raf);
    const v = snap.view;
    const bar = timer.querySelector<HTMLElement>('i');
    if (bar) {
      if (v.phase === 'PLAYING' && v.windowId && v.windowClosesAt > 0) {
        const left = Math.max(0, v.windowClosesAt - session.serverNow());
        bar.style.transform = `scaleX(${Math.min(1, left / oneCard.ONE_CARD_WINDOW_MS)})`;
        timer.classList.add('urgent');
      } else if (v.phase === 'PLAYING' && v.deadline > 0) {
        const left = Math.max(0, v.deadline - session.serverNow());
        bar.style.transform = `scaleX(${Math.min(1, left / (v.options.turnSeconds * 1000))})`;
        timer.classList.toggle('urgent', left <= URGENT_MS || v.attack > 0);
      } else {
        bar.style.transform = 'scaleX(0)';
      }
    }
    raf = requestAnimationFrame(tick);
  }

  const off = session.subscribe((s) => {
    const turnChanged = s.view.turnId !== snap.view.turnId;
    snap = s;
    if (turnChanged) sheetSlot.replaceChildren();
    paint();
  });
  const onResize = () => drawHand();
  window.addEventListener('resize', onResize);
  const noticeTimer = window.setInterval(drawNotice, 500);

  return () => {
    off();
    cancelAnimationFrame(raf);
    window.clearInterval(noticeTimer);
    window.removeEventListener('resize', onResize);
  };
}
