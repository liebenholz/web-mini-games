import { updown } from '@wmg/rules';
import { h, svg } from '../../dom.js';
import { bombSvg, icons } from '../../icons.js';
import type { UpdownCallView, UpdownPlayerView, UpdownSession, UpdownSnapshot } from './session.js';
import { t } from '../../i18n/t.js';
import { playerName } from '../../i18n/names.js';

const URGENT_MS = 5000;
/** 방금 말한 결과 알림을 보여 주는 시간 (시안 ②) */
const FLASH_MS = 1500;
/** 범위가 1~200이라 세 자리면 충분하다 */
const MAX_DIGITS = 3;

function resultText(r: updown.CallResult): string {
  return r === 'up'
    ? t('updown.result.up')
    : r === 'down'
      ? t('updown.result.down')
      : t('updown.result.bomb');
}

/**
 * 업다운 숫자폭탄 게임 화면 (updown-bomb.md 8장, 시안 2026-11-27).
 * 남은 범위를 가장 크게, 아래에 숫자 키패드. 결과는 파티 게임 공통 "당첨 / 통과" (9장).
 * 키보드 숫자, Backspace, Enter로도 말할 수 있다.
 */
export function mountUpdownGame(root: HTMLElement, session: UpdownSession, onExit: () => void): () => void {
  let snap: UpdownSnapshot = session.snapshot;
  let entry = '';
  /** 이 차례에 이미 보냈다 */
  let sentTurnId = '';
  let raf = 0;

  const exit = h(
    'button',
    { class: 'btn btn-ghost back-link', type: 'button' },
    svg(icons.back),
    t('waiting.leave'),
  );
  exit.addEventListener('click', () => {
    const playing = snap.view.phase === 'PLAYING' && (me()?.seat ?? -1) >= 0;
    if (!playing || confirm(t('updown.leaveConfirm'))) onExit();
  });
  const conn = h('span', { class: 'hint' });
  const count = h('span', { class: 'ud-count' });
  const bar = h('header', { class: 'statusbar ud-bar' }, exit, conn, count);
  const body = h('div', { class: 'ud-body' });
  const shell = h('div', { class: 'ud' }, bar, body);
  root.replaceChildren(shell);

  function me(): UpdownPlayerView | undefined {
    return snap.view.players.find((p) => p.id === snap.me);
  }

  function seated(): UpdownPlayerView[] {
    return snap.view.players.filter((p) => p.seat >= 0).sort((a, b) => a.seat - b.seat);
  }

  function nameOf(id: string): string {
    const found = snap.view.players.find((p) => p.id === id);
    return found ? playerName(found) : '';
  }

  function myTurn(): boolean {
    const v = snap.view;
    const m = me();
    return (
      v.phase === 'PLAYING' &&
      Boolean(m && m.seat >= 0) &&
      v.currentTurn === snap.me &&
      sentTurnId !== v.turnId
    );
  }

  function entryValue(): number | null {
    return entry === '' ? null : Number(entry);
  }

  function entryOk(): boolean {
    const n = entryValue();
    return n !== null && updown.isInRange(snap.view, n);
  }

  function type(d: string): void {
    if (!myTurn()) return;
    entry = (entry + d).replace(/^0+(?=\d)/, '').slice(0, MAX_DIGITS);
    paint();
  }

  function erase(): void {
    entry = entry.slice(0, -1);
    paint();
  }

  function submit(): void {
    if (!myTurn() || !entryOk()) return;
    const turnId = snap.view.turnId;
    sentTurnId = turnId;
    session.send('call_number', { value: entryValue() as number, turnId });
    entry = '';
    // 서버가 거절하면 차례가 그대로다. 잠시 뒤 다시 말할 수 있게 한다
    window.setTimeout(() => {
      if (sentTurnId === turnId && snap.view.turnId === turnId) {
        sentTurnId = '';
        paint();
      }
    }, 2000);
    paint();
  }

  function onKey(e: KeyboardEvent): void {
    if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
    if (/^[0-9]$/.test(e.key)) {
      type(e.key);
      e.preventDefault();
    } else if (e.key === 'Backspace') {
      erase();
      e.preventDefault();
    } else if (e.key === 'Enter' && entry !== '') {
      submit();
      e.preventDefault();
    }
  }
  document.addEventListener('keydown', onKey);

  // ───── 그리기 ─────

  function playersView(): HTMLElement {
    const v = snap.view;
    return h(
      'div',
      {
        class: `ud-players${seated().length > 6 ? ' ten' : ''}${seated().length > 10 ? ' twelve' : ''}`,
        'aria-label': t('party.players'),
      },
      ...seated().map((p) => {
        const active = v.phase === 'PLAYING' && v.currentTurn === p.id;
        const tag = p.replaced || p.autopilot ? 'took' : p.isBot ? 'bot' : !p.connected ? 'off' : '';
        return h(
          'div',
          {
            class: `ud-p${active ? ' active' : ''}${p.id === snap.me ? ' me' : ''}`,
            'aria-current': active ? 'true' : null,
          },
          h(
            'span',
            { class: `avatar tone-${(p.seat % 6) + 1}`, 'aria-hidden': 'true' },
            p.id === snap.me ? t('party.me') : ([...playerName(p)][0] ?? ''),
          ),
          h('span', { class: 'nm' }, playerName(p)),
          tag
            ? h(
                'span',
                { class: `ud-tag${tag === 'off' ? ' off' : ''}${tag === 'bot' ? ' plain' : ''}` },
                tag === 'took'
                  ? t('party.tagBotTook')
                  : tag === 'bot'
                    ? t('party.tagBot')
                    : t('party.tagOffline'),
              )
            : null,
          active ? h('span', { class: 'ud-t', 'data-timer': '' }, h('i')) : null,
        );
      }),
    );
  }

  function rangeView(): HTMLElement {
    const v = snap.view;
    const total = v.options.rangeMax;
    const pct = (n: number) => ((n - 1) / Math.max(1, total - 1)) * 100;
    const left = updown.remaining(v);
    const track = h(
      'div',
      { class: 'ud-track', 'aria-hidden': 'true' },
      h('span', {
        class: 'live',
        style: `left:${pct(v.low)}%;width:${Math.max(1.5, pct(v.high) - pct(v.low))}%`,
      }),
      ...v.history
        .filter((c) => c.result !== 'bomb')
        .map((c) => h('span', { class: `mk ${c.result}`, style: `left:calc(${pct(c.value)}% - 1px)` })),
    );
    return h(
      'section',
      { class: 'ud-range', 'aria-label': t('updown.range.aria', { low: v.low, high: v.high, left }) },
      h(
        'div',
        { class: 'lab' },
        h('span', {}, t('updown.range.title')),
        h('span', { 'data-testid': 'ud-left' }, t('updown.range.left', { left })),
      ),
      h(
        'div',
        { class: 'nums', 'data-testid': 'ud-range' },
        String(v.low),
        h('span', { class: 'tilde', 'aria-hidden': 'true' }, '~'),
        String(v.high),
      ),
      track,
      h(
        'div',
        { class: 'ud-scale', 'aria-hidden': 'true' },
        h('span', {}, '1'),
        h('span', {}, String(total)),
      ),
    );
  }

  function inputView(): HTMLElement {
    const v = snap.view;
    if (!myTurn()) {
      const m = me();
      const current = v.players.find((p) => p.id === v.currentTurn);
      const n = seated().length;
      const ahead = m && current ? (m.seat - current.seat + n) % n : -1;
      const sub =
        !m || m.seat < 0 || ahead < 0
          ? t('party.spectating')
          : ahead === 0
            ? t('updown.sending')
            : t('party.ahead', { n: ahead });
      return h(
        'div',
        { class: 'ud-wait', role: 'status' },
        h(
          'div',
          {},
          v.phase === 'STARTING'
            ? h('b', {}, t('party.starting'))
            : h('span', {}, h('b', {}, current ? playerName(current) : ''), t('updown.choosing')),
          h('br'),
          h('span', { class: 'hint' }, v.phase === 'STARTING' ? t('updown.hiding') : sub),
        ),
      );
    }
    const bad = entry !== '' && !entryOk();
    const keys = h(
      'div',
      { class: 'ud-keys' },
      ...['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map((d) => {
        const b = h('button', { class: 'ud-key', type: 'button', 'data-key': d }, d);
        b.addEventListener('click', () => type(d));
        return b;
      }),
    );
    const clear = h('button', { class: 'btn', type: 'button' }, t('updown.clear'));
    clear.addEventListener('click', erase);
    const call = h(
      'button',
      { class: 'btn btn-primary', type: 'button', disabled: !entryOk(), 'data-testid': 'ud-call' },
      t('updown.say'),
    );
    call.addEventListener('click', submit);
    return h(
      'div',
      { class: 'ud-input' },
      h(
        'div',
        {
          class: `ud-val${bad ? ' bad' : ''}${entry ? '' : ' empty'}`,
          'aria-live': 'polite',
          'data-testid': 'ud-entry',
        },
        entry || t('updown.pressNumber'),
      ),
      h(
        'p',
        { class: `ud-hint${bad ? ' bad' : ''}` },
        bad
          ? t('updown.hint.bad', { low: v.low, high: v.high })
          : t('updown.hint.ok', { low: v.low, high: v.high }),
      ),
      keys,
      h('div', { class: 'ud-actions' }, clear, call),
    );
  }

  function callRow(c: UpdownCallView, fresh: boolean): HTMLElement {
    return h(
      'li',
      { class: `ud-row${fresh ? ' fresh' : ''}` },
      h(
        'span',
        { class: 'who' },
        c.playerId === snap.me ? t('party.meTag', { name: nameOf(c.playerId) }) : nameOf(c.playerId),
      ),
      c.isAuto ? h('span', { class: 'ud-auto' }, t('party.autoTag')) : null,
      h('span', { class: 'n' }, String(c.value)),
      h('span', { class: `res ${c.result}` }, resultText(c.result)),
    );
  }

  function logView(): HTMLElement {
    const rows = [...snap.view.history].reverse();
    return h(
      'section',
      { class: 'ud-log', 'aria-label': t('party.logTitle') },
      h('h3', {}, t('party.logTitle')),
      rows.length === 0
        ? h('p', { class: 'hint' }, t('updown.log.empty'))
        : h('ol', { 'data-testid': 'ud-log' }, ...rows.map((c, i) => callRow(c, i === 0))),
    );
  }

  /** 알림 줄: 방금 결과(1.5초) 또는 나의 대신 말하기, 다른 사람 이탈·끊김 */
  function flashView(): HTMLElement | null {
    const v = snap.view;
    if (v.phase !== 'PLAYING') return null;
    const f = snap.flash;
    const now = Date.now();
    const m = me();
    if (f && now - f.at < FLASH_MS * 2 && f.isAuto && f.playerId === snap.me)
      return h(
        'div',
        { class: 'ud-flash bot', role: 'status' },
        svg(icons.robot),
        h(
          'span',
          {},
          m?.autopilot
            ? t('updown.flash.botTook', { value: f.value })
            : t('updown.flash.auto', { value: f.value }),
        ),
      );
    if (f && now - f.at < FLASH_MS && f.result !== 'bomb')
      return h(
        'div',
        { class: `ud-flash ${f.result}`, role: 'status' },
        svg(f.result === 'up' ? icons.arrowUp : icons.arrowDown),
        h(
          'span',
          {},
          f.result === 'up'
            ? t('updown.flash.up', { name: nameOf(f.playerId), value: f.value })
            : t('updown.flash.down', { name: nameOf(f.playerId), value: f.value }),
        ),
      );
    const n = snap.notice;
    if (n && n.playerId !== snap.me) {
      const p = v.players.find((x) => x.id === n.playerId);
      if (n.reason === 'left' && now - n.at < 8000)
        return h(
          'div',
          { class: 'ud-flash bot', role: 'status' },
          svg(icons.robot),
          t('party.leftNotice', { name: n.nickname }),
        );
      if (n.reason === 'disconnected' && p && !p.connected)
        return h(
          'div',
          { class: 'ud-flash off', role: 'status' },
          svg(icons.wifiOff),
          t('updown.flash.offline', { name: n.nickname }),
        );
    }
    return null;
  }

  function resultView(): HTMLElement {
    const v = snap.view;
    const loser = v.players.find((p) => p.id === v.loserId);
    const mine = me();
    const played = Boolean(mine && mine.seat >= 0);
    const hit = v.loserId === snap.me;
    const again = h('button', { class: 'btn btn-primary', type: 'button' }, t('party.again'));
    again.addEventListener('click', () => session.send('rematch', {}));
    const leave = h('button', { class: 'btn', type: 'button' }, t('waiting.leave'));
    leave.addEventListener('click', onExit);
    const card = hit
      ? h(
          'section',
          { class: 'ud-hit', 'data-testid': 'result' },
          h('div', { class: 'ud-bomb-wrap' }, svg(bombSvg())),
          h('div', { class: 'ud-bombnum' }, String(v.bomb)),
          h('p', { class: 'title' }, t('party.win')),
          h(
            'p',
            { class: 'sub' },
            v.forced ? t('updown.result.forced') : t('updown.result.said', { bomb: v.bomb }),
          ),
        )
      : h(
          'section',
          { class: `ud-hit pass`, 'data-testid': 'result' },
          h('div', { class: 'ud-pass-ic' }, svg(icons.check)),
          h(
            'p',
            { class: 'title' },
            played ? t('party.pass') : t('party.winner', { name: loser ? playerName(loser) : '' }),
          ),
          h(
            'span',
            { class: `avatar tone-${((loser?.seat ?? 0) % 6) + 1}`, 'aria-hidden': 'true' },
            [...(loser ? playerName(loser) : '?')][0] ?? '?',
          ),
          h(
            'p',
            { class: 'sub' },
            h('b', {}, loser ? playerName(loser) : ''),
            t('updown.result.afterLead'),
            h('b', { class: 'bombtext' }, String(v.bomb)),
            v.forced ? t('updown.result.afterForced') : '',
          ),
        );
    return h(
      'div',
      { class: 'ud-result' },
      card,
      h('p', { class: 'ud-sum' }, t('updown.result.sum', { n: v.history.length, max: v.options.rangeMax })),
      h('div', { class: 'result-actions' }, leave, again),
      logView(),
    );
  }

  function paint(): void {
    const v = snap.view;
    conn.replaceChildren(snap.connection === 'online' ? '' : svg(icons.offline));
    count.textContent = v.phase === 'PLAYING' ? t('updown.turnNo', { n: v.history.length + 1 }) : '';
    if (v.phase === 'GAME_OVER') {
      body.className = 'ud-body over';
      body.replaceChildren(resultView());
      return;
    }
    body.className = 'ud-body';
    // 알림 줄 자리는 늘 남겨 둔다. 생겼다 사라질 때 범위와 키패드가 출렁이지 않게
    const slot = h('div', { class: 'ud-flash-slot' }, flashView() ?? '');
    const main = h('div', { class: 'ud-col main' }, slot, rangeView(), inputView());
    const side = h('div', { class: 'ud-col side' }, playersView(), logView());
    body.replaceChildren(main, side);
    tick();
  }

  function tick(): void {
    cancelAnimationFrame(raf);
    const v = snap.view;
    const bar = body.querySelector<HTMLElement>('[data-timer] i');
    if (bar && v.phase === 'PLAYING' && v.deadline > 0) {
      const left = Math.max(0, v.deadline - session.serverNow());
      bar.style.transform = `scaleX(${Math.min(1, left / (v.options.turnSeconds * 1000))})`;
      bar.parentElement?.classList.toggle('urgent', left <= URGENT_MS);
    }
    raf = requestAnimationFrame(tick);
  }

  let lastTurnId = '';
  const off = session.subscribe((s) => {
    snap = s;
    if (sentTurnId && s.view.turnId !== sentTurnId) sentTurnId = '';
    if (s.view.turnId !== lastTurnId) {
      lastTurnId = s.view.turnId;
      entry = '';
    }
    paint();
  });
  // 알림 줄을 제때 지운다
  const flashTimer = window.setInterval(() => {
    if (snap.view.phase === 'PLAYING') {
      const slot = body.querySelector('.ud-flash-slot');
      const f = flashView();
      if (slot && Boolean(slot.firstElementChild) !== Boolean(f)) slot.replaceChildren(f ?? '');
    }
  }, 300);

  return () => {
    off();
    cancelAnimationFrame(raf);
    window.clearInterval(flashTimer);
    document.removeEventListener('keydown', onKey);
  };
}
