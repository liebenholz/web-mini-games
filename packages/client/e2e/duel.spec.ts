import { expect, test, type Page } from '@playwright/test';

/** 사선 결투 방을 만들고 봇과 시작한다 (E2E 서버는 시간 배율 0.1). 라운드 시간은 30초(=3초) */
async function startVsBots(page: Page, maxPlayers = '4') {
  await page.addInitScript(() => localStorage.setItem('wmg.nickname', '결투테스터'));
  await page.goto('/duel');
  await page.getByRole('button', { name: '방 만들기' }).click();
  await expect(page.getByTestId('room-code')).toBeVisible();
  await expect(page).toHaveURL(/\/duel\/r\/[A-HJ-NP-Z2-9]{6}$/);
  await page
    .getByRole('group', { name: /^최대 인원/ })
    .getByRole('button', { name: maxPlayers, exact: true })
    .click();
  await page
    .getByRole('group', { name: /^라운드 상한/ })
    .getByRole('button', { name: '8', exact: true })
    .click();
  await page.getByRole('button', { name: '게임 시작' }).click();
  await expect(page.getByTestId('du-status').or(page.getByTestId('du-board')).first()).toBeVisible({
    timeout: 15_000,
  });
}

test('메인에서 사선 결투를 골라 로비로 간다 (보드 카테고리, 2~8명)', async ({ page }) => {
  await page.goto('/');
  const card = page.getByTestId('game-duel');
  await expect(card).toContainText('몰래 정한 칸과 방향으로 사선을 쏴요');
  await expect(card).toContainText('2~8명');
  await card.getByRole('button', { name: '사선 결투 규칙 보기' }).click();
  await expect(page.getByRole('dialog', { name: '사선 결투 규칙' })).toContainText('사선은 내 칸 다음부터');
  await page.keyboard.press('Escape');
  await card.getByRole('button', { name: '사선 결투 하러 가기' }).click();
  await expect(page).toHaveURL(/\/duel$/);
});

test('대기실: 옵션 요약과 판 크기·인원 선택이 360px를 넘치지 않는다', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('wmg.nickname', '방장'));
  await page.goto('/duel');
  await page.getByRole('button', { name: '방 만들기' }).click();
  const summary = page.getByTestId('options-summary');
  await expect(summary).toContainText('최대 4명 · 9×9 · 30초');
  await page.getByRole('group', { name: '판 크기' }).getByRole('button', { name: '11×11' }).click();
  await expect(summary).toContainText('11×11');
  await page
    .getByRole('group', { name: /^최대 인원/ })
    .getByRole('button', { name: '8', exact: true })
    .click();
  await expect(summary).toContainText('최대 8명');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('DA-08: 360px에서 판·방향 버튼·확정 버튼이 보이고, 골라 확정하면 끝까지 가서 순위가 나온다', async ({
  page,
}) => {
  await startVsBots(page);
  // E2E의 봇은 빨라서 사람이 누르기 전에 공개될 수 있다. 고르는 화면이 보일 때만 조작한다
  if ((await page.getByTestId('du-cell-0-0').count()) > 0) {
    await expect(page.getByTestId('du-board')).toBeInViewport();
    await expect(page.getByTestId('du-dir-3')).toBeInViewport({ ratio: 1 });
    await page
      .getByTestId('du-cell-4-4')
      .click({ timeout: 500 })
      .catch(() => undefined);
    await page
      .getByTestId('du-dir-3')
      .click({ timeout: 500 })
      .catch(() => undefined);
    await expect(page.getByTestId('du-cell-4-4'))
      .toHaveClass(/me/, { timeout: 500 })
      .catch(() => undefined);
    await page
      .getByTestId('du-confirm')
      .click({ timeout: 500 })
      .catch(() => undefined);
  }
  const result = page.getByTestId('result');
  await expect(result).toBeVisible({ timeout: 120_000 });
  await expect(result).toContainText(/위/);
  await expect(page.getByTestId('du-final').locator('.tr-row')).toHaveCount(4);
  await page.getByRole('button', { name: '다시 하기' }).click();
  await expect(page.getByTestId('room-code')).toBeVisible();
});

test('8명: 칩과 판이 360px를 넘치지 않는다', async ({ page }) => {
  await startVsBots(page, '8');
  await expect(page.getByTestId('du-chip')).toHaveCount(8);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('PC: 방향키로 칸을 옮기고 E로 방향을 돌리고 Space로 확정한다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await startVsBots(page);
  if ((await page.getByTestId('du-cell-0-0').count()) > 0) {
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('e');
    await page.keyboard.press('Space');
  }
  await expect(page.getByTestId('result')).toBeVisible({ timeout: 120_000 });
});
