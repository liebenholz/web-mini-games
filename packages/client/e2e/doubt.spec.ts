import { expect, test, type Page } from '@playwright/test';

/** 다우트 방을 만들고 봇과 시작한다 (E2E 서버는 시간 배율 0.05). 턴 30초 = 1.5초 */
async function startVsBots(page: Page, maxPlayers = '4') {
  await page.addInitScript(() => localStorage.setItem('wmg.nickname', '다우트테스터'));
  await page.goto('/doubt');
  await page.getByRole('button', { name: '방 만들기' }).click();
  await expect(page.getByTestId('room-code')).toBeVisible();
  await expect(page).toHaveURL(/\/doubt\/r\/[A-HJ-NP-Z2-9]{6}$/);
  await page
    .getByRole('group', { name: '최대 인원' })
    .getByRole('button', { name: maxPlayers, exact: true })
    .click();
  const time = page.getByRole('group', { name: '턴 제한(초) · 넘기면 대신 해요' });
  await time.getByRole('button', { name: '30' }).click();
  await expect(time.getByRole('button', { name: '30' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '게임 시작' }).click();
  await expect(page.locator('.db-hand-wrap')).toBeVisible({ timeout: 15_000 });
}

test('메인에서 다우트를 골라 로비로 간다 (카드 카테고리, 2~6명)', async ({ page }) => {
  await page.goto('/');
  const card = page.getByTestId('game-doubt');
  await expect(card).toContainText('엎어 낸 카드가 거짓이면 의심해요');
  await expect(card).toContainText('2~6명');
  await card.getByRole('button', { name: '다우트 규칙 보기' }).click();
  await expect(page.getByRole('dialog', { name: '다우트 규칙' })).toContainText('의심하면 카드를 뒤집어요');
  await page.keyboard.press('Escape');
  await card.getByRole('button', { name: '다우트 하러 가기' }).click();
  await expect(page).toHaveURL(/\/doubt$/);
});

test('대기실: 옵션 요약과 인원 2~6 선택', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('wmg.nickname', '방장'));
  await page.goto('/doubt');
  await page.getByRole('button', { name: '방 만들기' }).click();
  const summary = page.getByTestId('options-summary');
  await expect(summary).toContainText('최대 4명 · 턴 30초');
  await page
    .getByRole('group', { name: '최대 인원' })
    .getByRole('button', { name: '6', exact: true })
    .click();
  await expect(summary).toContainText('최대 6명');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('DA-11: 360px에서 내 패와 내기·의심 버튼이 넘치지 않고, 끝까지 가서 승리 결과가 나온다', async ({
  page,
}) => {
  await startVsBots(page, '4');
  await expect(page.locator('.yt-players .yt-p')).toHaveCount(4);
  await expect(page.getByTestId('db-rank')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const result = page.getByTestId('result');
  let played = 0;
  const fastClick = (loc: ReturnType<Page['locator']>) =>
    loc.click({ timeout: 700 }).then(
      () => true,
      () => false,
    );
  for (let i = 0; i < 1500 && !(await result.isVisible()); i += 1) {
    const play = page.getByTestId('db-play');
    if (played < 3 && (await play.count()) > 0 && (await fastClick(page.getByTestId('db-card-0')))) {
      if (await fastClick(play)) played += 1;
    }
    await page.waitForTimeout(80);
  }
  await expect(result).toBeVisible({ timeout: 180_000 });
  await expect(result).toContainText(/승리/);
  await expect(page.locator('.tf-final .row')).toHaveCount(4);
  await expect(page.locator('.tf-final .row.win')).toHaveCount(1);
  await page.getByRole('button', { name: '다시 하기' }).click();
  await expect(page.getByTestId('room-code')).toBeVisible();
});

test('PC: ←→와 Space로 카드를 고르고 Enter로 낸다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await startVsBots(page, '3');
  const play = page.getByTestId('db-play');
  await expect(play).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Space');
  await expect(play).toContainText('냈다고 말하기');
  await page.keyboard.press('Enter');
  await expect(play).toBeHidden({ timeout: 5_000 });
});
