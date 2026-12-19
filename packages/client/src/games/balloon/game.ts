import { balloon } from '@wmg/rules';
import { h, svg } from '../../dom.js';
import { icons } from '../../icons.js';
import type { BalloonPlayerView, BalloonSession, BalloonSnapshot } from './session.js';
import { t } from '../../i18n/t.js';
import { playerName } from '../../i18n/names.js';

const NS = 'http://www.w3.org/2000/svg';
const URGENT_MS = 5000;
/** 방금 분 펌프 알림을 보여 주는 시간 (시안 ②) */
const FLASH_MS = 1500;

/** 풍선 그림. 터지는 범위의 맨 끝(maxPops)에 가까울수록 크고 짙고 팽팽하다 (시안 2026-11-28) */
function balloonSvg(total: number, maxPops: number): SVGElement {
  const t = Math.min(1, total / Math.max(1, maxPops));
  const r = 32 + t * 48;
  const cy = 164 - r;
  const node = document.createElementNS(NS, 'svg');
  node.setAttribute('width', '240');
  node.setAttribute('height', '200');
  node.setAttribute('viewBox', '0 0 240 200');
  node.setAttribute('aria-hidden', 'true');
  node.classList.add('bl-svg');
  const el = (tag: string, attrs: Record<string, string | number>) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    return e;
  };
  node.append(
    el('path', {
      d: `M120 ${cy + r + 6} q-6 10 4 18 q6 6 -2 12`,
      fill: 'none',
      stroke: 'var(--ink-3)',
      'stroke-width': 2,
    }),
    el('ellipse', {
      class: 'bl-body',
      cx: 120,
      cy,
      rx: r * 0.86,
      ry: r,
      fill: `color-mix(in oklab, var(--p6-bg) ${100 - t * 55}%, var(--danger))`,
      stroke: 'var(--danger)',
      'stroke-width': 1 + t * 2,
      'stroke-opacity': 0.25 + t * 0.6,
    }),
    el('ellipse', {
      cx: 120 - r * 0.3,
      cy: cy - r * 0.35,
      rx: r * 0.14,
      ry: r * 0.24,
      fill: '#fff',
      opacity: 0.55,
      transform: `rotate(25 ${120 - r * 0.3} ${cy - r * 0.35})`,
    }),
    el('path', { d: `M114 ${cy + r + 4} l6 -8 l6 8z`, fill: 'var(--danger)', opacity: 0.7 }),
  );
  return node;
}

/** 터진 풍선: 조각이 사방으로 흩어진다 */
function popSvg(): SVGElement {
  const node = document.createElementNS(NS, 'svg');
  node.setAttribute('width', '150');
  node.setAttribute('height', '150');
  node.setAttribute('viewBox', '30 10 180 180');
  node.setAttribute('aria-hidden', 'true');
  node.classList.add('bl-pop');
  for (let i = 0; i < 14; i += 1) {
    const a = (i / 14) * Math.PI * 2;
    const d = 55 + (i % 3) * 14;
    const p = document.createElementNS(NS, 'path');
    p.setAttribute(
      'd',
      `M${120 + Math.cos(a) * 20} ${100 + Math.sin(a) * 20} L${120 + Math.cos(a) * d} ${100 + Math.sin(a) * d}`,
    );
    p.setAttribute('stroke', 'var(--danger)');
    p.setAttribute('stroke-width', String(3 + (i % 3)));
    p.setAttribute('stroke-linecap', 'round');
    node.append(p);
  }
  const label = document.createElementNS(NS, 'text');
  label.setAttribute('x', '120');
  label.setAttribute('y', '108');
  label.setAttribute('text-anchor', 'middle');
  label.setAttribute('font-size', '30');
  label.setAttribute('font-weight', '800');
  label.setAttribute('fill', 'var(--danger)');
  label.textContent = t('balloon.pop');
  node.append(label);
  return node;
}

/**
 * 풍선 터뜨리기 게임 화면 (balloon.md 8장, 시안 2026-11-28). 업다운과 같은 틀(참가자 줄, 기록, 당첨/통과 결과).
 * 키보드: Space 또는 Enter = 바람 넣기, → = 넘기기
 */
export function mountBalloonGame(root: HTMLElement, session: BalloonSession, onExit: () => void): () => void {
  let snap: BalloonSnapshot = session.snapshot;
  let raf = 0;

  const exit = h(
    'button',
    { class: 'btn btn-ghost back-link', type: 'button' },
    svg(icons.back),
    t('waiting.leave'),
  );
  exit.addEventListener('click', () => {
    const playing = snap.view.phase === 'PLAYING' && (me()?.seat ?? -1) >= 0;
    if (!playing || confirm(t('balloon.leaveConfirm'))) onExit();
  });
  const conn = h('span', { class: 'hint' });
  const count = h('span', { class: 'ud-count' });
  const bar = h('header', { class: 'statusbar ud-bar' }, exit, conn, count);
  const body = h('div', { class: 'ud-body' });
  root.replaceChildren(h('div', { class: 'ud' }, bar, body));

  function me(): BalloonPlayerView | undefined {
    return snap.view.players.find((p) => p.id === snap.me);
  }

  function seated(): BalloonPlayerView[] {
    return snap.view.players.filter((p) => p.seat >= 0).sort((a, b) => a.seat - b.seat);
  }

  function nameOf(id: string): string {
    const found = snap.view.players.find((p) => p.id === id);
    return found ? playerName(found) : '';
  }

  function myTurn(): boolean {
    const v = snap.view;
    const m = me();
    return v.phase === 'PLAYING' && Boolean(m && m.seat >= 0) && v.currentTurn === snap.me;
  }

  const canPump = () => myTurn() && snap.view.turnPumps < balloon.MAX_PUMPS_PER_TURN;
  const canEnd = () => myTurn() && snap.view.turnPumps >= 1;

  function pump(): void {
    if (canPump()) session.send('pump', { turnId: snap.view.turnId });
  }

  function endTurn(): void {
    if (canEnd()) session.send('end_turn', { turnId: snap.view.turnId });
  }

  function onKey(e: KeyboardEvent): void {
    if (e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === ' ' || e.key === 'Enter') {
      pump();
      e.preventDefault();
    } else if (e.key === 'ArrowRight') {
      endTurn();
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

  function stageView(): HTMLElement {
    const v = snap.view;
    const safe = Math.min(100, (v.total / Math.max(1, v.maxPops)) * 100);
    return h(
      'section',
      { class: 'bl-stage', 'aria-label': t('balloon.stage.aria', { n: v.total }) },
      h(
        'div',
        { class: 'lab' },
        h('span', {}, t('balloon.stage.title')),
        h('span', {}, t('balloon.stage.range', { min: balloon.MIN_THRESHOLD, max: v.maxPops })),
      ),
      h('div', { class: 'bl-air', key: String(v.total) }, balloonSvg(v.total, v.maxPops)),
      h(
        'div',
        { class: 'bl-count', 'data-testid': 'bl-total' },
        String(v.total),
        h('small', {}, t('balloon.stage.pumped')),
      ),
      h(
        'div',
        { class: 'bl-meter', 'aria-hidden': 'true' },
        h('span', { class: 'safe', style: `width:${safe}%` }),
        h('span', { class: 'zone', style: `left:${safe}%` }),
      ),
      h(
        'p',
        { class: 'bl-range' },
        ...(v.total >= balloon.MIN_THRESHOLD
          ? [t('balloon.stage.anytimeLead'), h('b', {}, t('balloon.stage.anytime'))]
          : [t('balloon.stage.safe', { min: balloon.MIN_THRESHOLD })]),
      ),
    );
  }

  function dots(n: number): HTMLElement {
    return h(
      'div',
      { class: 'bl-dots', 'aria-label': t('balloon.dots', { n }) },
      ...[0, 1, 2].map((i) => h('i', { class: i < n ? 'on' : '' })),
    );
  }

  function controlsView(): HTMLElement {
    const v = snap.view;
    if (!myTurn()) {
      const m = me();
      const current = v.players.find((p) => p.id === v.currentTurn);
      const n = seated().length;
      const ahead = m && current ? (m.seat - current.seat + n) % n : -1;
      const sub = !m || m.seat < 0 || ahead < 0 ? t('party.spectating') : t('party.ahead', { n: ahead });
      return h(
        'div',
        { class: 'ud-wait bl-wait', role: 'status' },
        h(
          'div',
          {},
          v.phase === 'STARTING'
            ? h('b', {}, t('party.starting'))
            : h('span', {}, h('b', {}, current ? playerName(current) : ''), t('balloon.blowing')),
          h('br'),
          h('span', { class: 'hint' }, v.phase === 'STARTING' ? t('balloon.preparing') : sub),
        ),
      );
    }
    const left = balloon.MAX_PUMPS_PER_TURN - v.turnPumps;
    const pumpBtn = h(
      'button',
      { class: 'btn btn-primary bl-pump', type: 'button', disabled: !canPump(), 'data-testid': 'bl-pump' },
      t('balloon.pump', { left }),
    );
    pumpBtn.addEventListener('click', pump);
    const endBtn = h(
      'button',
      { class: 'btn', type: 'button', disabled: !canEnd(), 'data-testid': 'bl-end' },
      t('balloon.pass'),
    );
    endBtn.addEventListener('click', endTurn);
    return h('div', { class: 'bl-controls' }, h('div', { class: 'bl-actions' }, pumpBtn, endBtn));
  }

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
        h('span', {}, m?.autopilot ? t('balloon.flash.botTook') : t('balloon.flash.auto')),
      );
    if (f && now - f.at < FLASH_MS && f.playerId !== snap.me)
      return h(
        'div',
        { class: 'ud-flash up', role: 'status' },
        svg(icons.arrowUp),
        h('span', {}, t('balloon.flash.pumped', { name: nameOf(f.playerId), n: f.turnPumps })),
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
          t('balloon.flash.offline', { name: n.nickname }),
        );
    }
    return null;
  }

  function logView(): HTMLElement {
    const rows = [...snap.view.history].reverse();
    return h(
      'section',
      { class: 'ud-log', 'aria-label': t('party.logTitle') },
      h('h3', {}, t('party.logTitle')),
      rows.length === 0
        ? h('p', { class: 'hint' }, t('balloon.log.empty'))
        : h(
            'ol',
            { 'data-testid': 'bl-log' },
            ...rows.map((turn, i) =>
              h(
                'li',
                { class: `ud-row${i === 0 ? ' fresh' : ''}` },
                h(
                  'span',
                  { class: 'who' },
                  turn.playerId === snap.me
                    ? t('party.meTag', { name: nameOf(turn.playerId) })
                    : nameOf(turn.playerId),
                ),
                turn.isAuto ? h('span', { class: 'ud-auto' }, t('party.autoTag')) : null,
                h('span', { class: 'n' }, t('balloon.log.pumps', { n: turn.pumps })),
                h(
                  'span',
                  { class: `res ${turn.popped ? 'bomb' : 'up'}` },
                  turn.popped ? t('balloon.log.popped') : t('balloon.log.passed'),
                ),
              ),
            ),
          ),
    );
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
          h('div', { class: 'bl-air pop' }, popSvg()),
          h('div', { class: 'ud-bombnum' }, t('balloon.result.nth', { n: v.threshold })),
          h('p', { class: 'title' }, t('party.win')),
          h('p', { class: 'sub' }, t('balloon.result.sub', { n: v.threshold })),
        )
      : h(
          'section',
          { class: 'ud-hit pass', 'data-testid': 'result' },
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
            t('balloon.result.afterLead'),
            h('b', { class: 'bombtext' }, String(v.threshold)),
            t('balloon.result.afterTail'),
          ),
        );
    return h(
      'div',
      { class: 'ud-result' },
      card,
      h('p', { class: 'ud-sum' }, t('balloon.result.sum', { turns: v.history.length, total: v.threshold })),
      h('div', { class: 'result-actions' }, leave, again),
      logView(),
    );
  }

  function paint(): void {
    const v = snap.view;
    conn.replaceChildren(snap.connection === 'online' ? '' : svg(icons.offline));
    count.textContent = v.phase === 'PLAYING' ? t('balloon.turnNo', { n: v.history.length + 1 }) : '';
    if (v.phase === 'GAME_OVER') {
      body.className = 'ud-body over';
      body.replaceChildren(resultView());
      return;
    }
    body.className = 'ud-body bl-body-wrap';
    const slot = h('div', { class: 'ud-flash-slot' }, flashView() ?? '');
    const main = h('div', { class: 'ud-col main' }, slot, stageView(), dots(v.turnPumps), controlsView());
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

  const off = session.subscribe((s) => {
    snap = s;
    paint();
  });
  const flashTimer = window.setInterval(() => {
    if (snap.view.phase !== 'PLAYING') return;
    const slot = body.querySelector('.ud-flash-slot');
    const f = flashView();
    if (slot && Boolean(slot.firstElementChild) !== Boolean(f)) slot.replaceChildren(f ?? '');
  }, 300);

  return () => {
    off();
    cancelAnimationFrame(raf);
    window.clearInterval(flashTimer);
    document.removeEventListener('keydown', onKey);
  };
}
