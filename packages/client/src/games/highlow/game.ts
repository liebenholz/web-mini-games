import { challenge, highlow } from '@wmg/rules';
import { h, svg } from '../../dom.js';
import { icons } from '../../icons.js';
import type { HighlowPlayerView, HighlowSession, HighlowSnapshot } from './session.js';
import { initialOf, playerName } from '../../i18n/names.js';
import { t } from '../../i18n/t.js';

/** 진행 표시 메시지의 최소 간격 (ms) */
const MIN_PROGRESS_GAP_MS = 250;

const SUIT_CHAR = ['♠', '♥', '♦', '♣'] as const;
/** 이어서 진행할 수 있는 최대 지각(틱). 이보다 늦게 화면을 열면 이어서 하지 않고 지켜본다 (RN-13) */
const LATE_JOIN_TICKS = 30;
const mismatchText = (): string => t('challenge.mismatch');

const mmss = (ticks: number): string => {
  const s = Math.max(0, Math.ceil(ticks / challenge.TICK_RATE));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** 카드 한 장 (앞면). 숫자와 무늬는 룰에 영향이 없고 그림으로만 쓴다 */
function cardEl(rank: number, suit: number, kind: 'past' | 'cur', flip = false): HTMLElement {
  const red = suit === 1 || suit === 2;
  const name = highlow.RANK_NAMES[rank] ?? '?';
  return h(
    'div',
    { class: `hl-card ${kind}${red ? ' red' : ''}${flip ? ' flip' : ''}`, 'data-testid': `hl-card-${kind}` },
    h('i', { 'aria-hidden': 'true' }, `${name}${SUIT_CHAR[suit] ?? ''}`),
    h('span', { class: 'r' }, name),
    h('span', { class: 's', 'aria-hidden': 'true' }, SUIT_CHAR[suit] ?? ''),
  );
}

const backEl = (): HTMLElement =>
  h('div', { class: 'hl-card back', 'aria-label': t('highlow.game.01') }, h('span', {}, '?'));

/**
 * 높낮이 맞히기 게임 화면 (highlow.md 7장, 시안 2026-12-06). 같은 시드의 카드 순서를 각자 화면에서 고정 틱으로
 * 로컬 진행하고, 끝나면 예측 기록을 서버에 보낸다 (RN-11). 점수는 서버가 같은 룰로 다시 돌려 정한다 (원칙 1, 2).
 * 조작: 높음(H, ↑) / 낮음(L, ↓)
 */
const nm = (p: { nickname: string; isBot?: boolean } | undefined | null): string =>
  p ? playerName({ nickname: p.nickname, isBot: p.isBot ?? false }) : '';

export function mountHighlowGame(root: HTMLElement, session: HighlowSession, onExit: () => void): () => void {
  let snap: HighlowSnapshot = session.snapshot;
  let courseSeed = -1;
  let run: highlow.HighlowRun | null = null;
  let inputs: number[] = [];
  let sent = false;
  let observing = false;
  let lastProgressAt = 0;
  let feedback: { ok: boolean; text: string } | null = null;
  let flip = false;
  let raf = 0;

  const exit = h(
    'button',
    { class: 'btn btn-ghost back-link', type: 'button' },
    svg(icons.back),
    t('waiting.leave'),
  );
  exit.addEventListener('click', () => {
    const running = snap.view.phase === 'RUNNING' && Boolean(run && !sent && !observing);
    if (!running || confirm(t('highlow.game.02'))) onExit();
  });
  const conn = h('span', { class: 'hint' });
  const room = h('span', { class: 'ud-count' });
  const bar = h('header', { class: 'statusbar ud-bar' }, exit, conn, room);
  const body = h('div', { class: 'hl' });
  root.replaceChildren(h('div', { class: 'ch' }, bar, body));

  const me = (): HighlowPlayerView | undefined => snap.view.players.find((p) => p.id === snap.me);
  const seated = (): HighlowPlayerView[] =>
    snap.view.phase === 'STARTING'
      ? snap.view.players.filter((p) => !p.spectator)
      : snap.view.players.filter((p) => p.seat >= 0).sort((a, b) => a.seat - b.seat);
  const slot = (p: HighlowPlayerView): number => {
    const i = p.seat >= 0 ? p.seat : seated().indexOf(p);
    return (Math.max(0, i) % 6) + 1;
  };
  const initial = (p: HighlowPlayerView): string => (p.id === snap.me ? t('waiting.metaMe') : initialOf(p));
  const rulesMismatch = (): boolean =>
    snap.serverRules !== null && snap.serverRules !== highlow.HIGHLOW_RULES_VERSION;
  const multi = (): boolean => snap.view.options.rounds > 1;

  /** 지금 시작 카운트다운 중인가 (첫 라운드는 STARTING, 다음 라운드는 ROUND_RESULT 뒤쪽에서 새 시작 시각이 정해진다) */
  function countingDown(now: number): boolean {
    const v = snap.view;
    return v.startAt > 0 && now < v.startAt && v.phase !== 'WAITING' && v.phase !== 'GAME_OVER';
  }

  function currentTick(now: number): number {
    const v = snap.view;
    return Math.floor((now - v.startAt) / (v.tickMs || challenge.TICK_MS));
  }

  // ───── 진행 ─────

  /** 새 시드가 정해지면 진행을 준비한다 */
  function ensureRun(now: number): void {
    const v = snap.view;
    if (v.seed <= 0 && v.startAt <= 0) return;
    if (v.phase === 'WAITING' || v.phase === 'GAME_OVER') return;
    if (courseSeed === v.seed && run) return;
    const down = countingDown(now);
    // 결과를 보여 주는 동안(ROUND_RESULT, 카운트다운 아님)에는 지난 라운드 시드라 새로 만들지 않는다
    if (v.phase === 'ROUND_RESULT' && !down) return;
    courseSeed = v.seed;
    inputs = [];
    sent = false;
    feedback = null;
    flip = false;
    const m = me();
    const late = !down && currentTick(now) > LATE_JOIN_TICKS;
    observing = !m || m.spectator || (m.seat < 0 && v.phase !== 'STARTING') || late || (!down && m.finished);
    run = observing ? null : new highlow.HighlowRun(new highlow.HighlowCourse(v.seed));
  }

  function sendFinish(): void {
    if (!run || sent) return;
    sent = true;
    const v = snap.view;
    const endTick = highlow.simulate(run.course, inputs, v.limitTicks).endTick;
    session.send('finish', { inputs, endTick });
  }

  /** 높음/낮음을 고른다 (HL-03). 간격 안의 입력은 룰이 무시한다 (HL-06) */
  function answer(high: boolean): void {
    const now = session.serverNow();
    if (!run || observing || sent || snap.view.phase !== 'RUNNING' || countingDown(now)) return;
    const tick = currentTick(now);
    if (tick < 0 || tick >= snap.view.limitTicks || !run.canAnswer(tick)) return;
    const out = run.answer(tick, high);
    if (!out.accepted) return;
    inputs.push(highlow.encodeInput(tick, high));
    const same = out.next === run.course.rankAt(run.index - 1) && !out.correct;
    feedback = out.correct
      ? { ok: true, text: t('highlow.game.03', { streak: run.streak }) }
      : { ok: false, text: same ? t('highlow.feedback.same') : t('highlow.feedback.wrong') };
    flip = true;
    if (run.done) sendFinish();
    paint();
  }

  const onKey = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    if (e.key === 'h' || e.key === 'H' || e.key === 'ArrowUp') {
      answer(true);
      e.preventDefault();
    } else if (e.key === 'l' || e.key === 'L' || e.key === 'ArrowDown') {
      answer(false);
      e.preventDefault();
    }
  };
  document.addEventListener('keydown', onKey);

  // ───── 화면 조각 ─────

  /** 위쪽 숫자 칸 세 개: 지금 연속, 최장 연속, 남은 시간 */
  function statsView(): HTMLElement {
    const mk = (label: string, id: string, hot = false) =>
      h(
        'div',
        { class: `hl-st${hot ? ' hot' : ''}` },
        h('small', {}, label),
        h('b', { 'data-testid': id }, '0'),
      );
    return h(
      'div',
      { class: 'hl-stats' },
      mk(t('highlow.game.04'), 'hl-streak', true),
      mk(t('highlow.game.05'), 'hl-best'),
      mk(t('highlow.game.06'), 'hl-time'),
    );
  }

  function cardsView(): HTMLElement {
    if (!run) return h('div', { class: 'hl-cards' });
    const i = run.index;
    const c = run.course;
    const past: HTMLElement[] = [];
    for (const k of [i - 2, i - 1]) if (k >= 0) past.push(cardEl(c.rankAt(k), c.suitAt(k), 'past'));
    const f = flip;
    flip = false;
    return h(
      'div',
      {
        class: 'hl-cards',
        role: 'img',
        'aria-label': t('highlow.game.07', { current: highlow.RANK_NAMES[run.current] ?? '' }),
      },
      ...past,
      cardEl(run.current, c.suitAt(i), 'cur', f),
      backEl(),
    );
  }

  /** 카운트다운 중(stale)에는 지난 라운드 값이 남아 있으므로 새 라운드 값(0)으로 보여 준다 */
  function barsView(stale: boolean): HTMLElement {
    const rows = seated().map((p) => {
      const isMe = p.id === snap.me;
      const fin = p.finished && !stale;
      const live = isMe && run && !observing && !fin;
      const best = stale ? 0 : live && run ? run.best : p.score;
      const state = fin
        ? p.reason === 'no_record'
          ? p.replaced
            ? t('highlow.game.08')
            : t('highlow.game.09')
          : t('highlow.game.10')
        : !p.isBot && !p.connected
          ? t('party.tagOffline')
          : '';
      return h(
        'div',
        {
          class: `ch-bar${fin ? ' done' : ''}${isMe ? ' me' : ''}`,
          'data-testid': `hl-bar-${p.seat}`,
          'aria-label': fin
            ? t('highlow.aria.barDone', { name: nm(p), best })
            : t('highlow.aria.bar', { name: nm(p), best }),
        },
        h('span', { class: `avatar tone-${slot(p)}`, 'aria-hidden': 'true' }, initial(p)),
        h('span', { class: 'nm' }, nm(p), state ? h('em', {}, state) : null),
        h(
          'span',
          { class: 'tr' },
          h('i', {
            style: `width:${Math.min(100, Math.round((best / 12) * 100))}%;color:var(--p${slot(p)}-fg)`,
          }),
        ),
        h('span', { class: 'sc', 'data-bar-score': isMe ? 'me' : '' }, t('highlow.game.11', { best })),
      );
    });
    return h(
      'div',
      { class: 'ch-bars', 'data-testid': 'hl-bars', 'aria-label': t('highlow.game.12') },
      ...rows,
    );
  }

  function playView(now: number): HTMLElement {
    const v = snap.view;
    const m = me();
    const down = countingDown(now);
    const alive = seated();
    const done = down ? 0 : alive.filter((p) => p.finished).length;
    const roundText = multi()
      ? t('highlow.game.13', { v: v.round, rounds: v.options.rounds })
      : t('highlow.game.14');
    const head = h(
      'div',
      { class: 'bar2' },
      h('span', { 'data-testid': 'hl-round' }, roundText),
      h('span', {}, t('highlow.game.15', { done, alive: alive.length })),
    );
    const tm = h('div', { class: 'hl-tm' }, h('i', { 'data-timer': '' }));
    const playing = !observing && Boolean(run) && !sent && (down || !m?.finished);
    const hi = h(
      'button',
      { class: 'btn up', type: 'button', disabled: true, 'data-testid': 'hl-high' },
      t('highlow.game.16'),
      h('small', {}, 'H · ↑'),
    );
    const lo = h(
      'button',
      { class: 'btn', type: 'button', disabled: true, 'data-testid': 'hl-low' },
      t('highlow.game.17'),
      h('small', {}, 'L · ↓'),
    );
    hi.addEventListener('click', () => answer(true));
    lo.addEventListener('click', () => answer(false));
    const fb = h(
      'div',
      {
        class: `hl-fb${feedback ? (feedback.ok ? ' ok' : ' no') : ''}`,
        role: 'status',
        'data-testid': 'hl-feedback',
      },
      feedback?.text ?? '',
    );
    let note: HTMLElement | string = '';
    if (observing && v.phase !== 'GAME_OVER')
      note = h(
        'p',
        { class: 'ch-note', role: 'status' },
        m && m.seat >= 0 && !m.spectator ? t('highlow.game.18') : t('highlow.game.19'),
      );
    else if (!down && (sent || m?.finished))
      note = h(
        'p',
        { class: 'ch-note', role: 'status', 'data-testid': 'hl-end' },
        t('highlow.game.20', { score: run?.best ?? m?.score ?? 0 }),
      );
    if (rulesMismatch()) note = h('p', { class: 'ch-note', role: 'status' }, mismatchText());
    const cd = down
      ? h(
          'div',
          { class: 'hl-count', 'data-testid': 'hl-countdown' },
          h('b', { 'data-countdown': '' }, ''),
          h('small', {}, multi() ? t('highlow.game.21', { v: v.round }) : t('highlow.game.22')),
        )
      : null;
    return h(
      'div',
      { class: `hl-play${down ? ' counting' : ''}${playing ? '' : ' idle'}` },
      head,
      tm,
      statsView(),
      cd ?? cardsView(),
      fb,
      h('div', { class: 'hl-btns' }, hi, lo),
      note,
      barsView(down),
    );
  }

  /** 라운드가 끝났다: 라운드 순위와 누적 (HL-09) */
  function roundResultView(): HTMLElement {
    const v = snap.view;
    const ranked = challenge.rankScoresWithDetail(
      seated().map((p) => ({ p, score: p.score, detail: p.detail })),
    );
    ranked.sort((a, b) => a.rank - b.rank || a.p.seat - b.p.seat);
    return h(
      'div',
      { class: 'ch-res', 'data-testid': 'hl-round-result' },
      h('h2', {}, t('highlow.game.23', { v: v.round, rounds: v.options.rounds })),
      h(
        'ol',
        { class: 'ch-rank' },
        ...ranked.map(({ p, rank }) =>
          h(
            'li',
            { class: `ch-rk${rank === 1 ? ' first' : ''}` },
            h('span', { class: 'n' }, String(rank)),
            h('span', { class: `avatar tone-${slot(p)}`, 'aria-hidden': 'true' }, initial(p)),
            h(
              'span',
              { class: 'who' },
              h('b', {}, nm(p)),
              h('small', {}, t('highlow.game.24', { detail: p.detail, total: p.total })),
            ),
            h('span', { class: 'sc' }, String(p.score)),
          ),
        ),
      ),
      h('p', { class: 'ud-sum' }, t('highlow.game.25')),
    );
  }

  /** 판이 끝났다: 최종 순위 (여러 라운드는 최장 연속의 합) */
  function resultView(): HTMLElement {
    const v = snap.view;
    const ranked = [...seated()].sort((a, b) => a.rank - b.rank || a.seat - b.seat);
    const again = h('button', { class: 'btn btn-primary', type: 'button' }, t('party.again'));
    again.addEventListener('click', () => session.send('rematch', {}));
    const leave = h('button', { class: 'btn', type: 'button' }, t('waiting.leave'));
    leave.addEventListener('click', onExit);
    const mine = me();
    const endText: Record<string, string> = { deck: t('highlow.game.26'), time: '', no_record: '' };
    return h(
      'div',
      { class: 'ch-res', 'data-testid': 'result' },
      h('h2', {}, t('highlow.game.27')),
      h(
        'ol',
        { class: 'ch-rank' },
        ...ranked.map((p) =>
          h(
            'li',
            { class: `ch-rk${p.rank === 1 ? ' first' : ''}`, 'data-testid': `ch-rank-${p.rank}` },
            h('span', { class: 'n' }, String(p.rank)),
            h('span', { class: `avatar tone-${slot(p)}`, 'aria-hidden': 'true' }, initial(p)),
            h(
              'span',
              { class: 'who' },
              h('b', {}, nm(p)),
              h(
                'small',
                {},
                t('highlow.result.total', { n: p.totalDetail }) +
                  (p.reason === 'no_record'
                    ? t('highlow.result.noRecord')
                    : endText[p.reason]
                      ? t('highlow.result.reason', { text: endText[p.reason] ?? '' })
                      : ''),
              ),
            ),
            h('span', { class: 'sc' }, String(p.total)),
          ),
        ),
      ),
      h('div', { class: 'result-actions' }, leave, mine && mine.seat >= 0 ? again : null),
      rulesMismatch() ? h('p', { class: 'ud-sum', role: 'status' }, mismatchText()) : null,
      h(
        'p',
        { class: 'ud-sum' },
        multi()
          ? t('highlow.sum.multi', { rounds: v.options.rounds, seconds: v.options.limitSeconds })
          : t('highlow.sum.single', { seconds: v.options.limitSeconds }),
      ),
    );
  }

  function paint(): void {
    const v = snap.view;
    const now = session.serverNow();
    conn.replaceChildren(snap.connection === 'online' ? '' : svg(icons.offline));
    room.textContent =
      v.phase === 'GAME_OVER'
        ? t('highlow.game.27')
        : multi()
          ? t('highlow.game.28', { v: v.round })
          : t('highlow.game.29');
    ensureRun(now);
    if (v.phase === 'GAME_OVER') {
      body.replaceChildren(resultView());
      return;
    }
    if (v.phase === 'ROUND_RESULT' && !countingDown(now)) {
      body.replaceChildren(roundResultView());
      return;
    }
    body.replaceChildren(playView(now));
    tickUi(now);
  }

  /** 프레임마다 바뀌는 값만 갱신한다 (화면을 다시 만들지 않는다) */
  function tickUi(now: number): void {
    const v = snap.view;
    const set = (id: string, text: string) => {
      const el = body.querySelector<HTMLElement>(`[data-testid="${id}"]`);
      if (el && el.textContent !== text) el.textContent = text;
    };
    const down = countingDown(now);
    const cd = body.querySelector<HTMLElement>('[data-countdown]');
    if (cd) cd.textContent = String(Math.max(1, Math.ceil((v.startAt - now) / 1000)));
    const tick = currentTick(now);
    const left = run && !observing ? Math.max(0, v.limitTicks - Math.max(0, tick)) : v.limitTicks;
    set('hl-time', v.limitTicks > 0 ? mmss(down ? v.limitTicks : left) : '');
    set('hl-streak', String(run?.streak ?? 0));
    set('hl-best', String(run?.best ?? 0));
    const timer = body.querySelector<HTMLElement>('[data-timer]');
    if (timer && v.limitTicks > 0)
      timer.style.transform = `scaleX(${down ? 1 : Math.min(1, Math.max(0, left / v.limitTicks))})`;
    const ready =
      Boolean(run) && !observing && !sent && !down && v.phase === 'RUNNING' && Boolean(run?.canAnswer(tick));
    for (const id of ['hl-high', 'hl-low']) {
      const b = body.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);
      if (b && b.disabled === ready) b.disabled = !ready;
    }
    if (run && !observing) {
      const meBar = body.querySelector<HTMLElement>('[data-bar-score="me"]');
      if (
        meBar &&
        (down || !me()?.finished) &&
        meBar.textContent !== t('highlow.bar.best', { best: run.best })
      )
        meBar.textContent = t('highlow.bar.best', { best: run.best });
    }
  }

  function advance(now: number): void {
    const v = snap.view;
    if (!run || observing || sent || v.phase !== 'RUNNING' || countingDown(now) || v.tickMs <= 0) return;
    const tick = currentTick(now);
    if (tick >= v.limitTicks) {
      sendFinish();
      paint();
      return;
    }
    // RN-14: 표시용 진행 (1초에 한 번, 시간 배율을 따른다). 값은 지금까지의 최장 연속
    // 시간 배율이 작은 E2E에서도 서버 제한(초당 10회, E-14)에 걸리지 않게 최소 간격을 둔다
    const every = Math.max(v.tickMs * challenge.TICK_RATE, MIN_PROGRESS_GAP_MS);
    if (now - lastProgressAt >= every && tick > 0) {
      lastProgressAt = now;
      session.send('progress', { score: run.best });
    }
  }

  function frame(): void {
    const now = session.serverNow();
    advance(now);
    // 카운트다운이 끝나는 순간 화면을 다시 만든다 (카드가 보이도록)
    const v = snap.view;
    const down = countingDown(now);
    const hasCd = body.querySelector('[data-countdown]') !== null;
    if (hasCd && !down) paint();
    else if (v.phase !== 'GAME_OVER' && !(v.phase === 'ROUND_RESULT' && !down)) tickUi(now);
    raf = requestAnimationFrame(frame);
  }

  const off = session.subscribe((s) => {
    snap = s;
    paint();
  });
  raf = requestAnimationFrame(frame);

  return () => {
    off();
    cancelAnimationFrame(raf);
    document.removeEventListener('keydown', onKey);
  };
}
