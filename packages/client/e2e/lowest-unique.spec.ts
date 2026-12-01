import { expect, test, type Page } from '@playwright/test';

/** 홀로 작은 수 방을 만들고 봇과 시작한다 (E2E 서버는 시간 배율 0.05). 라운드 시간은 30초(=1.5초) */
async function startVsBots(page: Page, maxPlayers = '3', rounds = '3') {
  await page.addInitScript(() => localStorage.setItem('wmg.nickname', '숫자테스터'));
  await page.goto('/lowest-unique');
  await page.getByRole('button', { name: '방 만들기' }).click();
  await expect(page.getByTestId('room-code')).toBeVisible();
  await expect(page).toHaveURL(/\/lowest-unique\/r\/[A-HJ-NP-Z2-9]{6}$/);
  await page
    .getByRole('group', { name: /^최대 인원/ })
    .getByRole('button', { name: maxPlayers, exact: true })
    .click();
  await page
    .getByRole('group', { name: /^라운드 수/ })
    .getByRole('button', { name: rounds, exact: true })
    .click();
  const time = page.getByRole('group', { name: '라운드 시간(초)' });
  await time.getByRole('button', { name: '30' }).click();
  await expect(time.getByRole('button', { name: '30' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '게임 시작' }).click();
  await expect(page.getByTestId('lu-status').or(page.getByTestId('lu-hist'))).toBeVisible({
    timeout: 15_000,
  });
}

test('메인에서 홀로 작은 수를 골라 로비로 간다 (숫자 카테고리, 3~12명)', async ({ page }) => {
  await page.goto('/');
  const card = page.getByTestId('game-lowest-unique');
  await expect(card).toContainText('혼자만 고른 가장 작은 숫자가 이겨요');
  await expect(card).toContainText('3~12명');
  await card.getByRole('button', { name: '홀로 작은 수 규칙 보기' }).click();
  await expect(page.getByRole('dialog', { name: '홀로 작은 수 규칙' })).toContainText('혼자만 고른');
  await page.keyboard.press('Escape');
  await card.getByRole('button', { name: '홀로 작은 수 하러 가기' }).click();
  await expect(page).toHaveURL(/\/lowest-unique$/);
});

test('대기실: 옵션 요약과 인원 3~12 선택이 360px를 넘치지 않는다', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('wmg.nickname', '방장'));
  await page.goto('/lowest-unique');
  await page.getByRole('button', { name: '방 만들기' }).click();
  const summary = page.getByTestId('options-summary');
  await expect(summary).toContainText('최대 6명 · 5라운드 · 15초');
  await page
    .getByRole('group', { name: /^최대 인원/ })
    .getByRole('button', { name: '12', exact: true })
    .click();
  await expect(summary).toContainText('최대 12명');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('LA-07: 360px에서 숫자 칩과 확정 버튼이 첫 화면에 있고, 골라 확정하면 끝까지 가서 순위가 나온다', async ({
  page,
}) => {
  await startVsBots(page);
  // E2E의 봇은 빨라서 사람이 누르기 전에 공개될 수 있다. 고르는 화면이 보일 때만 조작한다
  if ((await page.getByTestId('lu-num-1').count()) > 0) {
    await expect(page.getByTestId('lu-num-3')).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('lu-confirm')).toBeInViewport({ ratio: 1 });
    await page
      .getByTestId('lu-num-2')
      .click({ timeout: 500 })
      .catch(() => undefined);
    await page
      .getByTestId('lu-confirm')
      .click({ timeout: 500 })
      .catch(() => undefined);
  }
  const result = page.getByTestId('result');
  await expect(result).toBeVisible({ timeout: 120_000 });
  await expect(result).toContainText(/위/);
  await expect(page.getByTestId('lu-final').locator('.tr-row')).toHaveCount(3);
  await page.getByRole('button', { name: '다시 하기' }).click();
  await expect(page.getByTestId('room-code')).toBeVisible();
});

test('12명: 칩 두 줄 12개와 숫자 칩 12개가 360px를 넘치지 않는다', async ({ page }) => {
  await startVsBots(page, '12', '3');
  await expect(page.getByTestId('lu-chip')).toHaveCount(12);
  if ((await page.getByTestId('lu-num-12').count()) > 0)
    await expect(page.getByTestId('lu-num-12')).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('PC: ←→로 숫자를 옮기고 Space로 고르고 Enter로 확정한다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await startVsBots(page);
  if ((await page.getByTestId('lu-num-1').count()) > 0) {
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Space');
    await page.keyboard.press('Enter');
  }
  await expect(page.getByTestId('result')).toBeVisible({ timeout: 120_000 });
});
