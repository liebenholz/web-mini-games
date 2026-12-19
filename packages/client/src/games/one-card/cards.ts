import { oneCard } from '@wmg/rules';
import { h } from '../../dom.js';
import { t } from '../../i18n/t.js';

const SYMBOL: Record<oneCard.Suit, string> = { S: '♠', H: '♥', D: '◆', C: '♣' };

export function suitSymbol(s: oneCard.Suit): string {
  return SYMBOL[s];
}

export function suitName(s: oneCard.Suit): string {
  return s === 'S'
    ? t('oneCard.suit.S')
    : s === 'H'
      ? t('oneCard.suit.H')
      : s === 'D'
        ? t('oneCard.suit.D')
        : t('oneCard.suit.C');
}

export function isRed(card: string): boolean {
  const s = oneCard.suitOf(card);
  return s === 'H' || s === 'D';
}

/** 화면 읽기용 이름: "하트 9", "흑백 조커" */
export function cardName(card: string): string {
  if (oneCard.isJoker(card))
    return card === oneCard.COLOR_JOKER ? t('oneCard.joker.color') : t('oneCard.joker.black');
  const s = oneCard.suitOf(card);
  return s ? t('oneCard.cardName', { suit: suitName(s), rank: oneCard.rankOf(card) ?? '' }) : card;
}

/** 카드 한 장 (앞면). 조커는 별 */
export function cardFace(card: string, extra = ''): HTMLElement {
  if (oneCard.isJoker(card)) {
    const color = card === oneCard.COLOR_JOKER;
    return h(
      'span',
      { class: `oc-card joker ${color ? 'color' : 'mono'} ${extra}`, 'data-card': card },
      h('span', { class: 'oc-corner' }, color ? t('oneCard.cards.01') : t('oneCard.cards.02')),
      h('span', { class: 'oc-pip', 'aria-hidden': 'true' }, '★'),
    );
  }
  const s = oneCard.suitOf(card) as oneCard.Suit;
  return h(
    'span',
    { class: `oc-card ${isRed(card) ? 'red' : 'black'} ${extra}`, 'data-card': card },
    h('span', { class: 'oc-corner' }, `${oneCard.rankOf(card) ?? ''}${SYMBOL[s]}`),
    h('span', { class: 'oc-pip', 'aria-hidden': 'true' }, SYMBOL[s]),
  );
}

/** 지금 맨 위 카드에 낼 수 있는 조건 (시안 1: "♥ 또는 9") */
export function playHint(topCard: string, chosenSuit: string, attack: number): string {
  if (!topCard) return '';
  if (attack > 0) {
    if (topCard === oneCard.COLOR_JOKER) return t('oneCard.cards.03');
    if (topCard === oneCard.BLACK_JOKER) return t('oneCard.cards.04');
    const s = oneCard.suitOf(topCard) as oneCard.Suit;
    return t('oneCard.cards.05', { s: SYMBOL[s], topCard: oneCard.rankOf(topCard) ?? '' });
  }
  if (oneCard.isJoker(topCard)) return t('oneCard.cards.06');
  if (chosenSuit) return t('oneCard.cards.07', { Suit: SYMBOL[chosenSuit as oneCard.Suit] });
  const s = oneCard.suitOf(topCard) as oneCard.Suit;
  return t('oneCard.cards.08', { s: SYMBOL[s], topCard: oneCard.rankOf(topCard) ?? '' });
}
