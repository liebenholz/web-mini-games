import { describe, expect, it } from 'vitest';
import { icons } from '../src/icons.js';
import { heroIcons } from '../src/screens/lobby.js';

describe('로비 머리 장식', () => {
  it('판 게임(오목)은 주사위가 아니라 판 위 돌 1→5개다', () => {
    const icons = heroIcons({ category: 'board' });
    expect(icons).toHaveLength(5);
    icons.forEach((svg, i) => expect(svg.match(/<circle/g)?.length).toBe(i + 1));
    expect(icons.join('')).not.toMatch(/r="1.9"/); // 주사위 눈 아님
  });

  it('주사위 게임은 그대로 주사위다', () => {
    expect(heroIcons({ category: 'dice' }).join('')).toMatch(/r="1.9"/);
  });

  it('파티 게임은 폭탄이 아니라 파티 소품 5종이고, 게임마다 같다 (2026-11-29)', () => {
    const party = heroIcons({ category: 'party' });
    expect(party).toHaveLength(5);
    expect(new Set(party).size).toBe(5);
    // 폭탄 그림(몸통 원 + 도화선)이나 업다운 전용 화살표·물음표 글자가 없다
    for (const svg of party) {
      expect(svg).not.toMatch(/<circle cx="10" cy="14" r="7"/);
      expect(svg).not.toMatch(/<text/);
    }
  });

  it('챌린지는 깃발·스톱워치·산봉우리·상승·점프 호 5종이고, 카테고리 아이콘(트로피)과 겹치지 않는다 (2026-11-30)', () => {
    const challenge = heroIcons({ category: 'challenge' });
    expect(challenge).toHaveLength(5);
    expect(new Set(challenge).size).toBe(5);
    expect(challenge).not.toContain(icons.trophy);
    for (const svg of challenge) expect(svg).not.toMatch(/<text/);
  });
});
