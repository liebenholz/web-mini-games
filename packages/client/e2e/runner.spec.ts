import { expect, test, type Page } from '@playwright/test';

/** 터치 대상 최소 44px. 화면 배율 때문에 43.99998처럼 나오는 소수점 오차를 허용한다 */
const MIN_TAP = 43.5;

/** 장애물 달리기 방을 만들고 봇과 시작한다 (E2E 서버는 시간 배율 0.05: 제한 60초 = 3초, 카운트다운 150ms) */
async function startVsBots(page: Page, maxPlayers = '3') {
  await page.addInitScript(() => localStorage.setItem('wmg.nickname', '달리기테스터'));
  await page.goto('/runner');
  await page.getByRole('button', { name: '방 만들기' }).click();
  await expect(page.getByTestId('room-code')).toBeVisible();
  await expect(page).toHaveURL(/\/runner\/r\/[A-HJ-NP-Z2-9]{6}$/);
  await page
    .getByRole('group', { name: '최대 인원' })
    .getByRole('button', { name: maxPlayers, exact: true })
    .click();
  const time = page.getByRole('group', { name: '제한 시간(초) · 속도가 빨라져서 보통 그 전에 끝나요' });
  await time.getByRole('button', { name: '60' }).click();
  await expect(time.getByRole('button', { name: '60' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '게임 시작' }).click();
  await expect(page.getByTestId('ch-scene')).toBeVisible({ timeout: 15_000 });
}

test('메인에서 장애물 달리기를 챌린지로 찾는다 (카드 한 줄, 규칙 시트)', async ({ page }) => {
  await page.goto('/');
  const card = page.getByTestId('game-runner');
  await expect(card).toContainText('장애물을 뛰어넘어 가장 멀리 달려요');
  await expect(card).toContainText('2~8명');
  await expect(card.getByTestId('game-kind')).toHaveText('각자 플레이 · 점수 비교');
  await card.getByRole('button', { name: '장애물 달리기 규칙 보기' }).click();
  await expect(page.getByRole('dialog', { name: '장애물 달리기 규칙' })).toContainText('탭하면 점프해요');
  await page.keyboard.press('Escape');
  // 챌린지 칩으로 거른다
  await page.getByRole('button', { name: /^챌린지/ }).click();
  await expect(page.getByTestId('game-runner')).toBeVisible();
  await expect(page.getByTestId('game-treasure')).toHaveCount(0);
  await card.getByRole('button', { name: '장애물 달리기 하러 가기' }).click();
  await expect(page).toHaveURL(/\/runner$/);
});

test('대기실: 옵션 요약과 인원 2~8 선택이 360px를 넘치지 않는다', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('wmg.nickname', '방장'));
  await page.goto('/runner');
  await page.getByRole('button', { name: '방 만들기' }).click();
  await expect(page.getByTestId('options-summary')).toContainText('최대 4명 · 제한 90초');
  await page
    .getByRole('group', { name: '최대 인원' })
    .getByRole('button', { name: '8', exact: true })
    .click();
  await expect(page.getByTestId('options-summary')).toContainText('최대 8명');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('RA-14: 360px에서 달리기 화면, 진행 막대, 점프 버튼이 보이고, 부딪혀 끝나면 기다렸다가 결과가 나온다', async ({
  page,
}) => {
  await startVsBots(page);
  const jump = page.getByTestId('ch-action');
  await expect(jump).toBeVisible();
  await expect(page.getByTestId('ch-scene')).toBeInViewport({ ratio: 1 });
  await expect(jump).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('ch-bars').locator('.ch-bar')).toHaveCount(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // 점프 버튼의 터치 영역은 44px 이상
  const box = await jump.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(MIN_TAP);
  // 점프를 누르지 않으면 첫 장애물에서 끝난다. 끝나면 안내가 나온다
  // 끝남 안내는 모든 사람이 끝날 때까지만 보인다. 느린 환경에서는 그 사이에 결과로 넘어갈 수 있어 둘 중 하나를 기다린다
  // ch-end는 숨겨진 채로 DOM에 남아 있고 둘이 동시에 있을 수도 있어, 보이는 것만 골라 첫 번째를 본다 (엄격 모드 위반·숨은 요소 대기 방지)
  const done = page.locator('[data-testid=ch-end]:not([hidden]), [data-testid=result]').first();
  await expect(done).toBeVisible({ timeout: 15_000 });
  if (await page.getByTestId('ch-end').isVisible())
    await expect(page.getByTestId('ch-end')).toContainText('끝났어요');
  // 봇이 끝나면 결과 (순위가 3줄, 내 줄 포함)
  await expect(page.getByTestId('result')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.ch-rk')).toHaveCount(3);
  await expect(page.locator('.ch-rk .avatar', { hasText: '나' })).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('점프: 화면을 탭하거나 Space를 누르면 입력이 기록되어 서버가 점수를 확정한다', async ({ page }) => {
  await startVsBots(page, '2');
  // 카운트다운 뒤부터 Space와 탭을 번갈아 누른다
  const scene = page.getByTestId('ch-scene');
  for (let i = 0; i < 6; i += 1) {
    await page.keyboard.press('Space');
    // 판이 이미 끝나 화면이 닫혔으면 클릭은 건너뛴다 (기다리지 않는다)
    await scene.click({ position: { x: 100, y: 80 }, timeout: 300 }).catch(() => undefined);
    await page.waitForTimeout(60);
  }
  await expect(page.getByTestId('result')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.ch-rk')).toHaveCount(2);
  await page.getByRole('button', { name: '다시 달리기' }).click();
  await expect(page.getByTestId('options-summary')).toBeVisible();
});

test('8명: 진행 막대 8줄과 조작 버튼이 360px 첫 화면 안에 있다', async ({ page }) => {
  await startVsBots(page, '8');
  await expect(page.getByTestId('ch-bars').locator('.ch-bar')).toHaveCount(8);
  await expect(page.getByTestId('ch-scene')).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('ch-action')).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
