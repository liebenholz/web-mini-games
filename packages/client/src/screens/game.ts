import { BID_FACES, type Bid, type BidFace } from '@wmg/rules';
import { panelState, type PanelSelection } from '../bidPanel.js';
import { h, svg, toast } from '../dom.js';
import { dieSvg, icons } from '../icons.js';
import { describeServerError, type Session, type SessionSnapshot } from '../net.js';
import type { TableModel, TableScene } from '../game/TableScene.js';
import { describeReveal, summarizeReveal, type RevealSummary } from '../revealSummary.js';
import { t } from '../i18n/t.js';
import { playerName } from '../i18n/names.js';

const URGENT_MS = 5000;

/** 판정 요약 (B안). live면 남은 시간을 붙인다. headline이면 "누구의 선언 · 누가 라이어"를 맨 위에 둔다 */
function summaryView(
  summary: RevealSummary,
  s: SessionSnapshot,
  opts: { live: boolean; headline: boolean },
): { root: HTMLElement; countdown: HTMLElement | null } {
  const txt = describeReveal(summary, s.view.players, s.me);
  const countdown = opts.live ? h('span', { class: 'hint' }) : null;
  const chipDie = (face: number) =>
    h('span', { class: 'chip-die', 'aria-hidden': 'true' }, svg(dieSvg(face, `${face}`)));
  const root = h(
    'div',
    { class: 'summary', role: 'status', 'data-testid': 'reveal-summary' },
    h(
      'div',
      { class: 'summary-top' },
      h('span', { class: `pill ${summary.succeeded ? 'pill-ok' : 'pill-bad'}` }, txt.verdict),
      countdown,
    ),
    opts.headline
      ? h(
          'p',
          { class: 'summary-headline' },
          h('span', {}, txt.bidderPart),
          h('span', { class: 'sep', 'aria-hidden': 'true' }, ' · '),
          h('span', { class: 'liar' }, txt.callerPart),
          h('span', { class: 'hint' }, ` (${txt.bidPart})`),
        )
      : null,
    h(
      'div',
      {
        class: 'calc',
        'aria-label': t('liars.calc.aria', {
          face: summary.face,
          faceCount: summary.faceCount,
          wildCount: summary.wildCount,
          actual: summary.actual,
        }),
      },
      h('span', { class: 'chip' }, chipDie(summary.face), t('liars.calc.count', { n: summary.faceCount })),
      h('span', { class: 'op', 'aria-hidden': 'true' }, '+'),
      h(
        'span',
        { class: 'chip' },
        chipDie(1),
        t('liars.calc.count', { n: summary.wildCount }),
        h('span', { class: 'hint' }, t('liars.calc.wild')),
      ),
      h('span', { class: 'op', 'aria-hidden': 'true' }, '='),
      h('span', { class: 'chip chip-total' }, t('liars.calc.count', { n: summary.actual })),
    ),
    h('p', { class: 'reason' }, txt.reason),
    h(
      'div',
      { class: 'loss' },
      h('span', { class: 'minus' }, summary.loserEliminated ? t('liars.calc.out') : '-1'),
      h('span', {}, `${txt.loss} · ${txt.next}`),
    ),
  );
  return { root, countdown };
}

/** 게임 화면: 상태 줄 + Phaser 테이블 + 선언 패널 (명세 8장). 반환값은 정리 함수 */
export function mountGame(root: HTMLElement, session: Session, onExit: () => void): () => void {
  const total = h('span', { class: 'total', 'aria-live': 'polite' });
  const conn = h('span', { class: 'hint' });
  const tableHost = h('div', { class: 'table', 'aria-label': t('liars.table.aria'), role: 'img' });
  const panel = h('section', { class: 'panel', 'aria-label': t('liars.panel.aria') });
  const statusbar = h('header', { class: 'statusbar' }, conn, total);
  const shell = h('div', { class: 'game' }, statusbar, tableHost, panel);
  root.replaceChildren(shell);

  let scene: TableScene | null = null;
  let destroyTable: (() => void) | null = null;
  let selection: PanelSelection | null = null;
  let selectionTurn = '';
  let sentTurn = '';
  let vibratedTurn = '';
  let overlay: HTMLElement | null = null;
  let raf = 0;
  let disposed = false;
  // 라운드별 판정 요약. 공개 시점(패배 반영 전) 상태로 한 번만 계산해 둔다
  const summaries = new Map<number, RevealSummary>();
  let liveCountdown: HTMLElement | null = null;
  let recall: {
    backdrop: HTMLElement;
    trigger: HTMLElement | null;
    turnId: string;
    onKey: (e: KeyboardEvent) => void;
  } | null = null;

  function summaryFor(s: SessionSnapshot): RevealSummary | null {
    if (!s.reveal) return null;
    let summary = summaries.get(s.reveal.roundNo);
    if (!summary) {
      summary = summarizeReveal(s.reveal, s.view.players, s.view.bids);
      summaries.set(s.reveal.roundNo, summary);
      for (const round of summaries.keys()) if (round < s.reveal.roundNo - 1) summaries.delete(round);
    }
    return summary;
  }

  function closeRecall(): void {
    if (!recall) return;
    document.removeEventListener('keydown', recall.onKey);
    recall.backdrop.remove();
    if (recall.trigger?.isConnected) recall.trigger.focus();
    recall = null;
  }

  /** 3번 안: 지나간 판정을 아래에서 올라오는 시트로 다시 보여 준다 */
  function openRecall(summary: RevealSummary, trigger: HTMLElement): void {
    closeRecall();
    const s = session.snapshot;
    const close = h(
      'button',
      { class: 'btn btn-ghost btn-icon', type: 'button', 'aria-label': t('common.close') },
      svg(icons.close),
    );
    const sheet = h(
      'div',
      { class: 'recall-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'recall-title' },
      h('div', { class: 'recall-head' }, h('h2', { id: 'recall-title' }, t('liars.recall.title')), close),
      summaryView(summary, s, { live: false, headline: true }).root,
    );
    const backdrop = h('div', { class: 'recall-backdrop', 'data-testid': 'recall' }, sheet);
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeRecall();
    });
    close.addEventListener('click', closeRecall);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRecall();
    };
    document.addEventListener('keydown', onKey);
    document.body.append(backdrop);
    recall = { backdrop, trigger, turnId: s.view.turnId, onKey };
    close.focus();
  }

  const timerBar = h('i');
  const timer = h('div', { class: 'timer', 'aria-hidden': 'true' }, timerBar);

  void import('../game/TableScene.js').then(async ({ mountTable }) => {
    const mounted = await mountTable(tableHost);
    if (disposed) {
      mounted.destroy();
      return;
    }
    scene = mounted.scene;
    destroyTable = mounted.destroy;
    render(session.snapshot);
  });

  const offError = session.onEvent((type, payload) => {
    if (type !== 'error') return;
    const p = payload as { code: string; message: string };
    // 이중 클릭(STALE_TURN)은 조용히 무시한다 (TC-12)
    if (p.code !== 'STALE_TURN') toast(describeServerError(p.code, p.message));
  });

  function currentBid(s: SessionSnapshot): Bid | null {
    const last = s.view.bids.at(-1);
    return last ? { quantity: last.quantity, face: last.face as BidFace } : null;
  }

  function tableModel(s: SessionSnapshot): TableModel {
    const summary = summaryFor(s);
    return {
      revealText: summary ? { bidPart: describeReveal(summary, s.view.players, s.me).bidPart } : null,
      phase: s.view.phase,
      me: s.me,
      players: s.view.players,
      myDice: s.myDice,
      currentTurn: s.view.currentTurn,
      deadline: s.view.deadline,
      turnMs: s.view.options.turnSeconds * 1000,
      bids: s.view.bids,
      reveal: s.reveal,
      roundNo: s.view.roundNo,
      serverNow: () => session.serverNow(),
    };
  }

  function tick(): void {
    const s = session.snapshot;
    if (s.view.phase === 'BIDDING' && s.view.deadline > 0) {
      const left = Math.max(0, s.view.deadline - session.serverNow());
      const ratio = Math.min(1, left / (s.view.options.turnSeconds * 1000));
      timerBar.style.transform = `scaleX(${ratio})`;
      const urgent = left <= URGENT_MS;
      timer.classList.toggle('urgent', urgent);
      // 명세 8장: 5초 남으면 색상과 진동 (내 차례일 때 한 번)
      if (urgent && s.view.currentTurn === s.me && vibratedTurn !== s.view.turnId) {
        vibratedTurn = s.view.turnId;
        navigator.vibrate?.(180);
        toast(t('party.timeLow'));
      }
    } else {
      timerBar.style.transform = 'scaleX(0)';
    }
    // 공개 중: "N초 뒤 다음 라운드" (서버 마감 시각 기준, S-05)
    if (liveCountdown && (s.view.phase === 'REVEAL' || s.view.phase === 'RESOLVE')) {
      const left = Math.max(0, s.view.phaseEndsAt - session.serverNow());
      const summary = s.reveal ? summaries.get(s.reveal.roundNo) : undefined;
      const n = Math.max(1, Math.ceil(left / 1000));
      liveCountdown.textContent =
        summary && summary.nextStarterId === null
          ? t('liars.countdown.result', { n })
          : t('liars.countdown.next', { n });
    }
    raf = requestAnimationFrame(tick);
  }
  raf = requestAnimationFrame(tick);

  function renderPanel(s: SessionSnapshot): void {
    // 공개 중에는 선언 패널 자리에 판정 요약을 보여 준다 (B안). 높이를 유지해 테이블이 흔들리지 않게 한다
    const live = s.view.phase === 'REVEAL' || s.view.phase === 'RESOLVE' ? summaryFor(s) : null;
    if (live) {
      const before = panel.offsetHeight;
      const view = summaryView(live, s, { live: true, headline: true });
      liveCountdown = view.countdown;
      panel.replaceChildren(view.root);
      if (before > 0) panel.style.minHeight = `${before}px`;
      return;
    }
    liveCountdown = null;
    panel.style.minHeight = '';

    // 3번 안: 다음 라운드 동안 직전 판정을 다시 볼 수 있다
    const previous = s.view.phase === 'BIDDING' ? summaries.get(s.view.roundNo - 1) : undefined;
    let recallBtn: HTMLElement | null = null;
    if (previous) {
      const btn = h(
        'button',
        { class: 'btn btn-ghost recall-btn', type: 'button', 'data-testid': 'recall-open' },
        svg(icons.history),
        t('liars.recall.title'),
      );
      btn.addEventListener('click', () => openRecall(previous, btn));
      recallBtn = btn;
    }

    const me = s.view.players.find((p) => p.id === s.me);
    const turnPlayer = s.view.players.find((p) => p.id === s.view.currentTurn);
    const myTurn = s.view.phase === 'BIDDING' && s.view.currentTurn === s.me && sentTurn !== s.view.turnId;
    if (selectionTurn !== s.view.turnId) {
      selectionTurn = s.view.turnId;
      selection = null; // 새 턴: 가장 낮은 합법 선언으로 다시 제안
    }
    const input = { currentBid: currentBid(s), totalDice: s.view.totalDice, myTurn };
    const state = panelState(input, selection);
    selection = state.selection;

    let status: string;
    if (s.view.phase === 'BIDDING')
      status =
        s.view.currentTurn === s.me
          ? t('liars.status.mine')
          : t('liars.status.turnOf', { name: turnPlayer ? playerName(turnPlayer) : '' });
    else if (s.view.phase === 'REVEAL' || s.view.phase === 'RESOLVE') status = t('liars.status.reveal');
    else if (s.view.phase === 'STARTING') status = t('liars.status.starting');
    else if (s.view.phase === 'ROLLING') status = t('liars.status.rolling');
    else status = '';
    const statusEl = h(
      'span',
      { class: `who ${s.view.currentTurn === s.me && s.view.phase === 'BIDDING' ? 'mine' : ''}` },
      status,
    );
    const extra = me?.autopilot ? h('span', { class: 'hint' }, t('liars.panel.autopilot')) : null;

    if (s.role === 'spectator' || !me || me.spectator || me.eliminated) {
      panel.replaceChildren(
        h(
          'div',
          { class: 'turn-line' },
          statusEl,
          h(
            'span',
            { class: 'turn-extra' },
            h(
              'span',
              { class: 'hint' },
              me?.eliminated ? t('liars.panel.outSpectating') : t('liars.panel.spectating'),
            ),
            recallBtn,
          ),
        ),
        timer,
      );
      return;
    }

    const minus = h(
      'button',
      { class: 'btn', type: 'button', 'aria-label': t('liars.panel.qtyDown'), disabled: !state.canDecrease },
      svg(icons.minus),
    );
    const plus = h(
      'button',
      { class: 'btn', type: 'button', 'aria-label': t('liars.panel.qtyUp'), disabled: !state.canIncrease },
      svg(icons.plus),
    );
    const qty = h(
      'output',
      { 'aria-live': 'polite', 'aria-label': t('liars.panel.qty') },
      state.selection ? String(state.selection.quantity) : '–',
    );
    minus.addEventListener('click', () => {
      if (selection) selection = { ...selection, quantity: selection.quantity - 1 };
      renderPanel(session.snapshot);
    });
    plus.addEventListener('click', () => {
      if (selection) selection = { ...selection, quantity: selection.quantity + 1 };
      renderPanel(session.snapshot);
    });

    const faces = h('div', { class: 'faces', role: 'group', 'aria-label': t('liars.panel.face') });
    for (const f of BID_FACES) {
      const b = h(
        'button',
        {
          class: 'face',
          type: 'button',
          'aria-pressed': String(state.selection?.face === f),
          disabled: !myTurn || !state.faceEnabled[f],
        },
        svg(dieSvg(f, `${f}`)),
      );
      b.addEventListener('click', () => {
        selection = { quantity: selection?.quantity ?? 1, face: f };
        renderPanel(session.snapshot);
      });
      faces.append(b);
    }

    const bidLabel = state.selection ? `${state.selection.quantity} × ${state.selection.face}` : '';
    const bidBtn = h(
      'button',
      { class: 'btn btn-primary', type: 'button', disabled: !state.canBid, 'data-testid': 'bid' },
      h('span', {}, t('liars.panel.bid')),
      h('span', { class: 'bid-label' }, bidLabel),
    );
    bidBtn.addEventListener('click', () => {
      const snap = session.snapshot;
      if (!selection || sentTurn === snap.view.turnId) return;
      sentTurn = snap.view.turnId; // TC-12: 같은 턴에 한 번만 보낸다
      session.send('bid', { quantity: selection.quantity, face: selection.face, turnId: snap.view.turnId });
      renderPanel(snap);
    });
    const liarBtn = h(
      'button',
      { class: 'btn btn-danger', type: 'button', disabled: !state.canLiar, 'data-testid': 'liar' },
      t('liars.panel.liar'),
    );
    liarBtn.addEventListener('click', () => {
      const snap = session.snapshot;
      if (sentTurn === snap.view.turnId) return;
      sentTurn = snap.view.turnId;
      session.send('call_liar', { turnId: snap.view.turnId });
      renderPanel(snap);
    });

    panel.replaceChildren(
      h(
        'div',
        { class: 'turn-line' },
        statusEl,
        h(
          'span',
          { class: 'turn-extra' },
          extra ??
            (state.liarOnly && myTurn ? h('span', { class: 'hint' }, t('liars.panel.cannotRaise')) : null),
          recallBtn,
        ),
      ),
      timer,
      h('div', { class: 'bid-row' }, h('div', { class: 'stepper' }, minus, qty, plus), faces),
      h('div', { class: 'actions' }, bidBtn, liarBtn),
    );
  }

  function renderOverlay(s: SessionSnapshot): void {
    const wantResult = s.view.phase === 'GAME_OVER' && s.ranking;
    const wantReconnect = s.connection === 'reconnecting';
    overlay?.remove();
    overlay = null;
    if (wantReconnect) {
      overlay = h(
        'div',
        { class: 'overlay', role: 'alertdialog', 'aria-label': t('liars.reconnect.title') },
        h(
          'div',
          { class: 'sheet centered' },
          h('div', { class: 'spinner' }),
          h('h2', {}, t('liars.reconnect.title')),
          h('p', { class: 'muted' }, t('liars.reconnect.body')),
        ),
      );
    } else if (wantResult && s.ranking) {
      const list = h('ol', { class: 'ranking' });
      for (const r of [...s.ranking].sort((a, b) => a.rank - b.rank)) {
        list.append(
          h(
            'li',
            {},
            h('span', { class: 'rank' }, String(r.rank)),
            h(
              'span',
              { class: 'name' },
              r.playerId === s.me ? t('liars.result.me', { name: playerName(r) }) : playerName(r),
            ),
            h('span', { class: 'hint' }, r.isBot ? t('common.bot') : ''),
          ),
        );
      }
      const again = h(
        'button',
        { class: 'btn btn-primary btn-block', type: 'button' },
        t('liars.result.again'),
      );
      again.addEventListener('click', () => session.send('rematch', {}));
      const lobby = h('button', { class: 'btn btn-block', type: 'button' }, t('liars.result.lobby'));
      lobby.addEventListener('click', onExit);
      const winner = s.ranking.find((r) => r.rank === 1);
      overlay = h(
        'div',
        { class: 'overlay', role: 'dialog', 'aria-label': t('liars.result.aria'), 'data-testid': 'result' },
        h(
          'div',
          { class: 'sheet' },
          h(
            'h2',
            {},
            winner?.playerId === s.me
              ? t('liars.result.youWin')
              : t('liars.result.winner', { name: winner ? playerName(winner) : '' }),
          ),
          list,
          again,
          lobby,
        ),
      );
    }
    if (overlay) document.body.append(overlay);
  }

  function render(s: SessionSnapshot): void {
    // 숫자만 굵게 보이도록 문구를 숫자 자리에서 나눈다
    const [before = '', after = ''] = t('liars.total', { n: '\u0001' }).split('\u0001');
    total.replaceChildren(before, h('b', {}, String(s.view.totalDice || '–')), after);
    conn.replaceChildren(s.connection === 'online' ? '' : svg(icons.offline));
    // 직전 판정 시트는 공개가 다시 시작되거나 새로 내 차례가 오면 닫는다 (선언 패널을 가리지 않게)
    if (
      recall &&
      (s.view.phase !== 'BIDDING' || (s.view.currentTurn === s.me && s.view.turnId !== recall.turnId))
    ) {
      closeRecall();
    }
    scene?.setModel(tableModel(s));
    tableHost.setAttribute('aria-label', describeTable(s));
    renderPanel(s);
    renderOverlay(s);
  }

  const off = session.subscribe(render);
  // 게임 중에는 방 코드를 보여 주지 않는다 (화면 공유·방송 때 노출 방지). 초대는 대기실에서 한다
  const back = h(
    'button',
    { class: 'btn btn-ghost back-link', type: 'button' },
    svg(icons.back),
    t('waiting.leave'),
  );
  back.addEventListener('click', () => {
    if (confirm(t('liars.leaveConfirm'))) onExit();
  });
  statusbar.prepend(back);

  return () => {
    disposed = true;
    off();
    offError();
    cancelAnimationFrame(raf);
    closeRecall();
    overlay?.remove();
    destroyTable?.();
  };
}

/** 스크린리더용 테이블 요약 (캔버스 대체 텍스트) */
function describeTable(s: SessionSnapshot): string {
  const last = s.view.bids.at(-1);
  const others = s.view.players
    .filter((p) => !p.spectator)
    .map((p) =>
      p.eliminated
        ? t('liars.describe.out', { name: playerName(p) })
        : t('liars.describe.dice', { name: playerName(p), n: p.diceCount }),
    )
    .join(', ');
  const mine = s.myDice.length ? t('liars.describe.mine', { dice: s.myDice.join(', ') }) : '';
  const bid = last ? t('liars.describe.bid', { quantity: last.quantity, face: last.face }) : '';
  return `${others}. ${mine} ${bid}`;
}
