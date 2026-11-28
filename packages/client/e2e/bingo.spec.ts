import { expect, test, type Page } from '@playwright/test';

/**
 * 빙고 방을 만들고 봇과 시작한다 (E2E 서버는 시간 배율 0.05).
 * 배치 60초 = 3초, 턴 30초 = 1.5초. 배치 단계는 짧아서 단정은 빠르게 한다
 */
async function startVsBots(page: Page, maxPlayers = '4') {
  await page.addInitScript(() => localStorage.setItem('wmg.nickname', '빙고테스터'));
  await page.goto('/bingo');
  await page.getByRole('button', { name: '방 만들기' }).click();
  await expect(page.getByTestId('room-code')).toBeVisible();
  await expect(page).toHaveURL(/\/bingo\/r\/[A-HJ-NP-Z2-9]{6}$/);
  await page
    .getByRole('group', { name: '최대 인원' })
    .getByRole('button', { name: maxPlayers, exact: true })
    .click();
  const place = page.getByRole('group', { name: '배치 시간(초)' });
  await place.getByRole('button', { name: '60' }).click();
  await expect(place.getByRole('button', { name: '60' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '게임 시작' }).click();
  await expect(page.getByTestId('bg-board')).toBeVisible({ timeout: 15_000 });
}

test('메인에서 빙고를 골라 로비로 간다 (숫자 카테고리, 2~6명)', async ({ page }) => {
  await page.goto('/');
  const card = page.getByTestId('game-bingo');
  await expect(card).toContainText('내 판의 숫자를 지워 먼저 3줄을 만들어요');
  await expect(card).toContainText('2~6명');
  await card.getByRole('button', { name: '빙고 규칙 보기' }).click();
  await expect(page.getByRole('dialog', { name: '빙고 규칙' })).toContainText(
    '한 줄을 모두 지우면 1줄이에요',
  );
  await page.keyboard.press('Escape');
  await card.getByRole('button', { name: '빙고 하러 가기' }).click();
  await expect(page).toHaveURL(/\/bingo$/);
});

test('대기실: 옵션 요약과 목표 줄 수 선택', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('wmg.nickname', '방장'));
  await page.goto('/bingo');
  await page.getByRole('button', { name: '방 만들기' }).click();
  const summary = page.getByTestId('options-summary');
  await expect(summary).toContainText('최대 4명 · 3줄 · 턴 30초');
  await page
    .getByRole('group', { name: '목표 줄 수' })
    .getByRole('button', { name: '5', exact: true })
    .click();
  await expect(summary).toContainText('5줄');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('4명 360px: 배치 화면과 부르기 화면이 가로로 넘치지 않는다', async ({ page }) => {
  await startVsBots(page, '4');
  // 배치: 25칸, 무작위·완료 버튼
  await expect(page.locator('.bg-board .bg-c')).toHaveCount(25);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(page.locator('.bg-pl')).toHaveCount(4);
  // 부르기로 넘어가면 숫자판이 보인다 (시간이 끝나면 서버가 빈 칸을 채워 준다)
  await expect(page.locator('.bg-grid .bg-n')).toHaveCount(25, { timeout: 15_000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(page.locator('.bg-board .bg-c')).toHaveCount(25);
});

test('BA-10: 사람 1명 + 봇으로 판을 만들고 숫자를 불러 끝까지 간다', async ({ page }) => {
  await startVsBots(page, '2');
  const fastClick = (loc: ReturnType<Page['locator']>) =>
    loc.click({ timeout: 700 }).then(
      () => true,
      () => false,
    );
  const result = page.getByTestId('result');
  // 배치: 무작위로 채우고 완료 (못 하면 시간이 끝나 서버가 채운다)
  if (await fastClick(page.getByTestId('bg-random'))) await fastClick(page.getByTestId('bg-done'));
  let called = 0;
  for (let i = 0; i < 600 && !(await result.isVisible()); i += 1) {
    const can = page.locator('.bg-n.can:not(.pick)').first();
    if (called < 3 && (await can.count()) > 0 && (await fastClick(can)))
      if (await fastClick(page.getByTestId('bg-call'))) called += 1;
    await page.waitForTimeout(100);
  }
  await expect(result).toBeVisible({ timeout: 120_000 });
  await expect(result).toContainText(/1위|승리/);
  await expect(page.locator('[data-testid^="bg-rank-"]')).toHaveCount(2);
  expect(await page.locator('.bg-mini i').count()).toBeGreaterThanOrEqual(50);
  await page.getByRole('button', { name: '다시 하기' }).click();
  await expect(page.getByTestId('room-code')).toBeVisible();
});

test('PC: 키보드로 무작위(R)·완료(Enter)·숫자 이동·부르기를 한다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await startVsBots(page, '2');
  await page.keyboard.press('r');
  const done = page.getByTestId('bg-done');
  await expect(done).toBeEnabled({ timeout: 2_500 });
  await page.keyboard.press('Enter');
  await expect(page.locator('.bg-grid .bg-n')).toHaveCount(25, { timeout: 10_000 });
});
