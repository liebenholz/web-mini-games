import { bulls } from '@wmg/rules';
import { h, svg } from '../../dom.js';
import { icons } from '../../icons.js';
import type { BullsPlayerView, BullsSession, BullsSnapshot } from './session.js';
import { t } from '../../i18n/t.js';
import { playerName } from '../../i18n/names.js';

const URGENT_MS = 5000;
const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;
/** 메모판: 0 = ?, 1 = 없음, 2 = 있음 (8장) */
type Mark = 0 | 1 | 2;
const markLabel = (mark: Mark): string =>
  mark === 0 ? t('bulls.mark.0') : mark === 1 ? t('bulls.mark.1') : t('bulls.mark.2');

/**
 * 숫자야구 게임 화면 (bulls-and-cows.md 8장, 시안 3~6).
 * 비밀 숫자 단계: 칸 + 키패드 + 무작위 / 추측 단계: 두 사람 카드, 내 비밀 숫자, 추측 기록, 메모판, 입력.
 * 키보드(0~9, Backspace, Enter)로도 입력할 수 있다.
 */
const nm = (p: { nickname: string; isBot?: boolean } | undefined | null): string =>
  p ? playerName({ nickname: p.nickname, isBot: p.isBot ?? false }) : '';

export function mountBullsGame(root: HTMLElement, session: BullsSession, onExit: () => void): () => void {
  let snap: BullsSnapshot = session.snapshot;
  let secretInput = '';
  let guessInput = '';
  let memo: Mark[] = DIGITS.map(() => 0);
  let lastPhase = '';
  let raf = 0;

  const exit = h(
    'button',
    { class: 'btn btn-ghost back-link', type: 'button' },
    svg(icons.back),
    t('waiting.leave'),
  );
  exit.addEventListener('click', () => {
    const playing =
      (snap.view.phase === 'PLAYING' || snap.view.phase === 'SECRET') && (me()?.seat ?? -1) >= 0;
    if (!playing || confirm(t('bullsAndCows.game.01'))) onExit();
  });
  const conn = h('span', { class: 'hint' });
  const right = h('span', { class: 'bc-right', 'data-testid': 'bc-status' });
  const statusbar = h('header', { class: 'statusbar oc-bar' }, exit, conn, right);
  const notice = h('div', { class: 'gomoku-notice', role: 'status', 'aria-live': 'polite', hidden: true });
  const body = h('div', { class: 'bc-body' });
  const result = h('div', { class: 'gomoku-result', hidden: true, 'data-testid': 'result' });
  root.replaceChildren(h('div', { class: 'bc' }, statusbar, notice, body, result));

  function me(): BullsPlayerView | undefined {
    return snap.view.players.find((p) => p.id === snap.me);
  }

  function seated(): BullsPlayerView[] {
    return snap.view.players.filter((p) => !p.spectator && p.seat >= 0).sort((a, b) => a.seat - b.seat);
  }

  function digits(): bulls.Digits {
    return snap.view.options.digits;
  }

  function myTurn(): boolean {
    const v = snap.view;
    return v.phase === 'PLAYING' && v.currentTurn === snap.me && Boolean(v.turnId);
  }

  // ───── 입력 (화면 키패드와 키보드가 같은 함수를 쓴다) ─────

  function type(d: string): void {
    if (snap.view.phase === 'SECRET' && !me()?.secretSet) {
      if (secretInput.length < digits() && !secretInput.includes(d)) secretInput += d;
    } else if (myTurn()) {
      if (guessInput.length < digits() && !guessInput.includes(d)) guessInput += d;
    } else return;
    paint();
  }

  function erase(all = false): void {
    if (snap.view.phase === 'SECRET') secretInput = all ? '' : secretInput.slice(0, -1);
    else guessInput = all ? '' : guessInput.slice(0, -1);
    paint();
  }

  function submit(): void {
    if (snap.view.phase === 'SECRET') {
      if (me()?.secretSet || secretInput.length !== digits()) return;
      session.send('set_secret', { digits: secretInput });
    } else if (myTurn() && guessInput.length === digits()) {
      session.send('guess', { digits: guessInput, turnId: snap.view.turnId });
      guessInput = '';
      paint();
    }
  }

  function onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if ((e.target as HTMLElement | null)?.closest('input, textarea')) return;
    if (/^[0-9]$/.test(e.key)) type(e.key);
    else if (e.key === 'Backspace') erase();
    else if (e.key === 'Enter') submit();
    else return;
    e.preventDefault();
  }

  function slots(value: string, testid: string, small = false): HTMLElement {
    return h(
      'div',
      {
        class: `bc-slots${small ? ' small' : ''}`,
        'data-testid': testid,
        'aria-label': value ? t('bulls.aria.input', { value }) : t('bulls.aria.inputEmpty'),
      },
      ...Array.from({ length: digits() }, (_, i) =>
        h(
          'span',
          { class: `bc-slot${i === value.length ? ' cur' : ''}${value[i] ? ' on' : ''}` },
          value[i] ?? '',
        ),
      ),
    );
  }

  function keypad(value: string, enabled: boolean, extra: HTMLElement[] = []): HTMLElement {
    const keys = DIGITS.map((d) => {
      const b = h(
        'button',
        {
          class: 'bc-key',
          type: 'button',
          'data-key': d,
          disabled: !enabled || value.includes(d) || value.length >= digits(),
        },
        d,
      );
      b.addEventListener('click', () => type(d));
      return b;
    });
    return h('div', { class: `bc-keys${extra.length ? ' six' : ''}` }, ...keys, ...extra);
  }

  // ───── 비밀 숫자 (시안 3) ─────

  function secretView(): HTMLElement {
    const m = me();
    const players = seated().map((p) =>
      h(
        'div',
        { class: 'bc-ready-row' },
        h('span', {}, p.id === snap.me ? t('bullsAndCows.game.02', { nickname: nm(p) }) : nm(p)),
        h(
          'span',
          { class: `pill ${p.secretSet ? 'ok' : 'wait'}` },
          p.secretSet ? t('bullsAndCows.game.03') : t('bullsAndCows.game.04'),
        ),
      ),
    );
    if (!m || m.seat < 0)
      return h(
        'section',
        { class: 'bc-secret' },
        h('p', { class: 'bc-title' }, t('bullsAndCows.game.05')),
        ...players,
      );
    if (m.secretSet)
      return h(
        'section',
        { class: 'bc-secret' },
        h('p', { class: 'bc-title' }, t('bullsAndCows.game.06')),
        h(
          'p',
          { class: 'bc-mysecret big', 'data-testid': 'my-secret' },
          t('bullsAndCows.game.07'),
          h('b', {}, snap.secret || '•••'),
        ),
        h('p', { class: 'hint center' }, t('bullsAndCows.game.08')),
        timerBar(),
        ...players,
      );
    const erase1 = h('button', { class: 'btn', type: 'button' }, t('bullsAndCows.game.09'));
    erase1.addEventListener('click', () => erase());
    const random = h(
      'button',
      { class: 'btn', type: 'button', 'data-testid': 'random-secret' },
      t('bullsAndCows.game.10'),
    );
    random.addEventListener('click', () => session.send('random_secret', {}));
    const done = h(
      'button',
      {
        class: 'btn btn-primary btn-block',
        type: 'button',
        'data-testid': 'set-secret',
        disabled: secretInput.length !== digits(),
      },
      t('bullsAndCows.game.11'),
    );
    done.addEventListener('click', submit);
    return h(
      'section',
      { class: 'bc-secret' },
      h('p', { class: 'bc-title' }, t('bullsAndCows.game.12')),
      h('p', { class: 'hint center' }, t('bullsAndCows.game.13', { digits: digits() })),
      timerBar(),
      slots(secretInput, 'secret-slots'),
      keypad(secretInput, true),
      h('div', { class: 'bc-row' }, erase1, random),
      done,
      ...players,
    );
  }

  function timerBar(): HTMLElement {
    return h('div', { class: 'oc-timer bc-timer', 'data-timer': '' }, h('i'));
  }

  // ───── 추측 (시안 4, 5) ─────

  function playView(): HTMLElement {
    const v = snap.view;
    const m = me();
    const amPlayer = Boolean(m && m.seat >= 0);
    const limit = v.options.maxAttempts;
    const cards = seated().map((p) => {
      const turn = v.phase === 'PLAYING' && v.currentTurn === p.id;
      const name = p.id === snap.me ? t('bullsAndCows.game.14', { nickname: nm(p) }) : nm(p);
      const sub = [
        p.seat === 0 ? t('bullsAndCows.game.15') : t('bullsAndCows.game.16'),
        t('bullsAndCows.game.17', { attempts: p.attempts }),
        turn ? (p.id === snap.me ? t('bullsAndCows.game.18') : t('bullsAndCows.game.19')) : '',
        p.replaced
          ? t('party.tagBotTook')
          : p.autopilot
            ? t('bullsAndCows.game.20')
            : !p.connected
              ? t('waiting.metaOffline')
              : '',
      ].filter(Boolean);
      return h(
        'div',
        { class: `bc-pc${turn ? ' turn' : ''}`, 'data-player': p.id },
        h('b', {}, name),
        h('small', {}, sub.join(' · ')),
      );
    });
    const nameOf = (id: string) =>
      id === snap.me ? t('waiting.metaMe') : (v.players.find((p) => p.id === id)?.nickname ?? '');
    const log = h(
      'ol',
      { class: 'bc-log', 'data-testid': 'guess-log', 'aria-label': t('bullsAndCows.game.21') },
      ...v.history.map((g) => {
        const solved = !g.skipped && g.strikes === digits();
        const text = g.skipped ? t('bullsAndCows.game.22') : bulls.formatScore(g, digits());
        const kind = g.skipped || (g.strikes === 0 && g.balls === 0) ? 'out' : solved ? 'win' : 's';
        return h(
          'li',
          { class: `bc-entry${g.playerId === snap.me ? ' me' : ''}` },
          h('span', { class: 'who' }, nameOf(g.playerId)),
          h('span', { class: 'n' }, g.skipped ? '—' : g.guess),
          h('span', { class: `res ${kind}` }, text),
        );
      }),
    );
    queueMicrotask(() => (log.scrollTop = log.scrollHeight));
    const parts: (HTMLElement | null)[] = [h('div', { class: 'bc-players' }, ...cards)];
    if (v.lastChance && v.phase === 'PLAYING') {
      const first = seated().find((p) => p.seat === 0);
      parts.push(
        h(
          'div',
          { class: 'bc-banner', 'data-testid': 'last-chance' },
          first?.id === snap.me
            ? t('bulls.last.me')
            : t('bulls.last.byOther', { name: first ? playerName(first) : '' }),
        ),
      );
    }
    if (amPlayer && snap.secret)
      parts.push(
        h(
          'p',
          { class: 'bc-mysecret', 'data-testid': 'my-secret' },
          t('bullsAndCows.game.23'),
          h('b', {}, snap.secret),
        ),
      );
    parts.push(log);
    if (amPlayer && v.phase === 'PLAYING') {
      parts.push(memoPad());
      const go = h(
        'button',
        {
          class: 'btn btn-primary bc-go',
          type: 'button',
          'data-testid': 'guess',
          disabled: !myTurn() || guessInput.length !== digits(),
        },
        t('bullsAndCows.game.24'),
      );
      go.addEventListener('click', submit);
      const turnPlayer = v.players.find((p) => p.id === v.currentTurn);
      const back = h(
        'button',
        { class: 'bc-key fn', type: 'button', 'aria-label': t('bullsAndCows.game.25') },
        '⌫',
      );
      back.addEventListener('click', () => erase());
      const clear = h(
        'button',
        { class: 'bc-key fn', type: 'button', 'aria-label': t('bullsAndCows.game.26') },
        t('bullsAndCows.game.27'),
      );
      clear.addEventListener('click', () => erase(true));
      parts.push(
        h(
          'section',
          { class: 'bc-guessbar' },
          timerBar(),
          h(
            'p',
            { class: 'hint' },
            myTurn()
              ? limit === 0
                ? t('bulls.turn.noLimit')
                : t('bulls.turn.left', { left: limit - (m?.attempts ?? 0) })
              : turnPlayer
                ? t('bulls.turn.byOther', { name: playerName(turnPlayer) })
                : t('bulls.turn.byOtherUnknown'),
          ),
          h('div', { class: 'bc-row' }, slots(guessInput, 'guess-slots', true), go),
          keypad(guessInput, myTurn(), [back, clear]),
        ),
      );
    } else if (!amPlayer) {
      parts.push(h('p', { class: 'hint center' }, t('bullsAndCows.game.28')));
    }
    return h('section', { class: 'bc-play' }, ...parts);
  }

  /** 8장: 누를 때마다 ? → 없음 → 있음. 내 화면 전용 (서버로 보내지 않는다) */
  function memoPad(): HTMLElement {
    const clear = h(
      'button',
      { class: 'btn btn-ghost bc-memo-clear', type: 'button' },
      t('bullsAndCows.game.29'),
    );
    clear.addEventListener('click', () => {
      memo = DIGITS.map(() => 0);
      paint();
    });
    return h(
      'div',
      { class: 'bc-memo', 'data-testid': 'memo' },
      h('div', { class: 'bc-memo-head' }, h('span', {}, t('bullsAndCows.game.30')), clear),
      h(
        'div',
        { class: 'bc-memo-keys' },
        ...DIGITS.map((d, i) => {
          const mark = memo[i] as Mark;
          const b = h(
            'button',
            {
              class: `bc-mark m${mark}`,
              type: 'button',
              'data-memo': d,
              'aria-label': `${d} ${markLabel(mark)}`,
            },
            d,
          );
          b.addEventListener('click', () => {
            memo[i] = (((memo[i] as Mark) + 1) % 3) as Mark;
            paint();
          });
          return b;
        }),
      ),
    );
  }

  // ───── 상태 표시와 결과 (시안 6) ─────

  function drawStatus(): void {
    const v = snap.view;
    const m = me();
    if (v.phase === 'SECRET')
      right.textContent = t('bullsAndCows.game.31', {
        serverNow: Math.max(0, Math.ceil((v.phaseEndsAt - session.serverNow()) / 1000)),
      });
    else if (v.phase === 'PLAYING' || v.phase === 'GAME_OVER') {
      const limit = v.options.maxAttempts;
      const mine = m && m.seat >= 0 ? m.attempts : Math.max(0, ...seated().map((p) => p.attempts));
      right.textContent =
        limit === 0 ? t('bullsAndCows.game.32', { mine }) : t('bullsAndCows.game.33', { mine, limit });
    } else right.textContent = '';
  }

  function drawNotice(): void {
    const n = snap.notice;
    const v = snap.view;
    let text = '';
    let kind = '';
    if (n && (v.phase === 'PLAYING' || v.phase === 'SECRET') && n.playerId !== snap.me) {
      const p = v.players.find((x) => x.id === n.playerId);
      const age = Date.now() - n.at;
      if (n.reason === 'left' && age < 8000) {
        text = t('bullsAndCows.game.34', { nickname: nm(n) });
        kind = 'bot';
      } else if (n.reason === 'disconnected' && p && !p.connected) {
        text = t('bullsAndCows.game.35', { nickname: nm(n) });
        kind = 'off';
      } else if (n.reason === 'returned' && age < 4000) {
        text = t('bullsAndCows.game.36', { nickname: nm(n) });
        kind = 'ok';
      }
    }
    notice.className = `gomoku-notice ${kind}`;
    notice.hidden = !text;
    notice.textContent = text;
  }

  function drawResult(): void {
    const v = snap.view;
    if (v.phase === 'STARTING') {
      result.hidden = false;
      result.className = 'gomoku-result starting';
      result.replaceChildren(
        h('p', { class: 'result-title' }, t('party.starting')),
        h('p', { class: 'hint' }, t('bullsAndCows.game.37', { digits: v.options.digits })),
      );
      return;
    }
    if (v.phase !== 'GAME_OVER') {
      result.hidden = true;
      return;
    }
    const m = me();
    const amPlayer = Boolean(m && m.seat >= 0);
    const winner = v.players.find((p) => p.id === v.winnerId);
    const title =
      v.result === 'draw'
        ? t('bullsAndCows.game.38')
        : !amPlayer
          ? t('bullsAndCows.game.39', { nickname: nm(winner) })
          : v.winnerId === snap.me
            ? t('bullsAndCows.game.40')
            : t('bullsAndCows.game.41');
    const anySolved = v.history.some((g) => !g.skipped && g.strikes === v.options.digits);
    const reason =
      v.result === 'draw'
        ? anySolved
          ? t('bullsAndCows.game.42')
          : t('bullsAndCows.game.43')
        : winner?.seat === 1
          ? t('bullsAndCows.game.44')
          : t('bullsAndCows.game.45');
    const reveal = seated().map((p) =>
      h(
        'div',
        { class: `bc-reveal${p.id === v.winnerId ? ' w' : ''}` },
        h(
          'b',
          {},
          p.id === snap.me
            ? t('bulls.reveal.mine', { n: p.attempts })
            : t('bulls.reveal.theirs', { name: playerName(p), n: p.attempts }),
        ),
        h('span', {}, p.revealed || snap.over?.secrets[p.id] || '—'),
      ),
    );
    const again = h('button', { class: 'btn btn-primary', type: 'button' }, t('party.again'));
    again.addEventListener('click', () => session.send('rematch', {}));
    const leave = h('button', { class: 'btn', type: 'button' }, t('waiting.leave'));
    leave.addEventListener('click', onExit);
    result.hidden = false;
    result.className = `gomoku-result ${v.winnerId === snap.me ? 'win' : ''}`;
    result.replaceChildren(
      h('p', { class: 'result-title' }, title),
      h('p', { class: 'hint' }, reason),
      h('div', { class: 'bc-reveals', 'data-testid': 'reveal' }, ...reveal),
      h('div', { class: 'result-actions' }, leave, again),
    );
  }

  function paint(): void {
    const v = snap.view;
    if (v.phase !== lastPhase) {
      if (v.phase === 'SECRET') {
        secretInput = '';
        guessInput = '';
        memo = DIGITS.map(() => 0);
      }
      lastPhase = v.phase;
    }
    body.replaceChildren(
      v.phase === 'SECRET' ? secretView() : v.phase === 'STARTING' ? h('div') : playView(),
    );
    drawStatus();
    drawNotice();
    drawResult();
    conn.replaceChildren(snap.connection === 'online' ? '' : svg(icons.offline));
    tick();
  }

  function tick(): void {
    cancelAnimationFrame(raf);
    const v = snap.view;
    const bar = body.querySelector<HTMLElement>('[data-timer] i');
    if (bar) {
      let left = 0;
      let total = 1;
      if (v.phase === 'SECRET') {
        left = v.phaseEndsAt - session.serverNow();
        total = bulls.SECRET_MS;
      } else if (v.phase === 'PLAYING' && v.deadline > 0) {
        left = v.deadline - session.serverNow();
        total = v.options.turnSeconds * 1000;
      }
      left = Math.max(0, left);
      bar.style.transform = `scaleX(${Math.min(1, left / total)})`;
      bar.parentElement?.classList.toggle('urgent', left <= URGENT_MS || v.lastChance);
    }
    if (v.phase === 'SECRET') drawStatus();
    raf = requestAnimationFrame(tick);
  }

  const off = session.subscribe((s) => {
    const turnChanged = s.view.turnId !== snap.view.turnId;
    snap = s;
    if (turnChanged && !myTurn()) guessInput = '';
    paint();
  });
  document.addEventListener('keydown', onKey);
  const noticeTimer = window.setInterval(drawNotice, 1000);

  return () => {
    off();
    cancelAnimationFrame(raf);
    window.clearInterval(noticeTimer);
    document.removeEventListener('keydown', onKey);
  };
}
