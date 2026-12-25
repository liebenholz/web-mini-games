import { expect, test, type Page } from '@playwright/test';

/** 터치 대상 최소 44px. 화면 배율 때문에 43.99998처럼 나오는 소수점 오차를 허용한다 */
const MIN_TAP = 43.5;

/** 탑 쌓기 방을 만들고 봇과 시작한다 (E2E 서버는 시간 배율 0.05: 제한 60초 = 3초, 카운트다운 150ms) */
async function startVsBots(page: Page, maxPlayers = '3') {
  await page.addInitScript(() => localStorage.setItem('wmg.nickname', '쌓기테스터'));
  await page.goto('/tower');
  await page.getByRole('button', { name: '방 만들기' }).click();
  await expect(page.getByTestId('room-code')).toBeVisible();
  await expect(page).toHaveURL(/\/tower\/r\/[A-HJ-NP-Z2-9]{6}$/);
  await page
    .getByRole('group', { name: '최대 인원' })
    .getByRole('button', { name: maxPlayers, exact: true })
    .click();
  const time = page.getByRole('group', { name: '제한 시간(초) · 끝나면 그때까지 쌓은 층이 기록돼요' });
  await time.getByRole('button', { name: '60' }).click();
  await expect(time.getByRole('button', { name: '60' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '게임 시작' }).click();
  await expect(page.getByTestId('ch-scene')).toBeVisible({ timeout: 15_000 });
}

test('메인에서 탑 쌓기를 챌린지로 찾는다 (카드 한 줄, 규칙 시트, 칩에 두 게임)', async ({ page }) => {
  await page.goto('/');
  const card = page.getByTestId('game-tower');
  await expect(card).toContainText('움직이는 블록을 맞춰 가장 높이 쌓아요');
  await expect(card).toContainText('2~8명');
  await expect(card.getByTestId('game-kind')).toHaveText('각자 플레이 · 점수 비교');
  await card.getByRole('button', { name: '탑 쌓기 규칙 보기' }).click();
  await expect(page.getByRole('dialog', { name: '탑 쌓기 규칙' })).toContainText('어긋난 부분은 잘려요');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^챌린지/ }).click();
  await expect(page.getByTestId('game-tower')).toBeVisible();
  await expect(page.getByTestId('game-runner')).toBeVisible();
  await expect(page.getByTestId('game-treasure')).toHaveCount(0);
  await card.getByRole('button', { name: '탑 쌓기 하러 가기' }).click();
  await expect(page).toHaveURL(/\/tower$/);
});

test('대기실: 옵션 요약과 인원 2~8 선택이 360px를 넘치지 않는다', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('wmg.nickname', '방장'));
  await page.goto('/tower');
  await page.getByRole('button', { name: '방 만들기' }).click();
  await expect(page.getByTestId('options-summary')).toContainText('최대 4명 · 제한 90초');
  await page
    .getByRole('group', { name: '최대 인원' })
    .getByRole('button', { name: '8', exact: true })
    .click();
  await expect(page.getByTestId('options-summary')).toContainText('최대 8명');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('TA-12: 360px에서 탑 화면, 진행 막대, 놓기 버튼이 보이고, 빗나가 끝나면 기다렸다가 결과가 나온다', async ({
  page,
}) => {
  await startVsBots(page);
  const action = page.getByTestId('ch-action');
  await expect(action).toHaveText('놓기');
  await expect(page.getByTestId('ch-scene')).toBeInViewport({ ratio: 1 });
  await expect(action).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('ch-bars').locator('.ch-bar')).toHaveCount(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const box = await action.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(MIN_TAP);
  // 첫 블록을 놓은 뒤 계속 연타하면 어긋나 빗나가서 끝난다 (놓기 연타)
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press('Space');
    await page.waitForTimeout(25);
  }
  // 끝남 안내는 모든 사람이 끝날 때까지만 보인다. 느린 환경에서는 그 사이에 결과로 넘어갈 수 있어 둘 중 하나를 기다린다
  // (끝남 안내는 숨겨진 채로 DOM에 남을 수 있어 보이는 것만 센다)
  const done = page.locator('[data-testid="ch-end"]:visible, [data-testid="result"]:visible');
  await expect(done).toHaveCount(1, { timeout: 15_000 });
  if (await page.getByTestId('ch-end').isVisible())
    await expect(page.getByTestId('ch-end')).toContainText('끝났어요');
  await expect(page.getByTestId('result')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.ch-rk')).toHaveCount(3);
  await expect(page.locator('.ch-rk .avatar', { hasText: '나' })).toHaveCount(1);
  await expect(page.locator('.ch-rk').first()).toContainText('층');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('탭이나 Space로 놓으면 입력이 기록되어 서버가 층 수를 확정하고, 다시 쌓기로 대기실에 돌아온다', async ({
  page,
}) => {
  await startVsBots(page, '2');
  const scene = page.getByTestId('ch-scene');
  for (let i = 0; i < 6; i += 1) {
    await page.keyboard.press('Space');
    await scene.click({ position: { x: 100, y: 80 }, timeout: 300 }).catch(() => undefined);
    await page.waitForTimeout(60);
  }
  await expect(page.getByTestId('result')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.ch-rk')).toHaveCount(2);
  await page.getByRole('button', { name: '다시 쌓기' }).click();
  await expect(page.getByTestId('options-summary')).toBeVisible();
});

test('8명: 진행 막대 8줄과 조작 버튼이 360px 첫 화면 안에 있다', async ({ page }) => {
  await startVsBots(page, '8');
  await expect(page.getByTestId('ch-bars').locator('.ch-bar')).toHaveCount(8);
  await expect(page.getByTestId('ch-scene')).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('ch-action')).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
