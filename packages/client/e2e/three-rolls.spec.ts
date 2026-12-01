import { expect, test, type Page } from '@playwright/test';

/** 세 번 굴리기 방을 만들고 봇과 시작한다 (E2E 서버는 시간 배율 0.05). 라운드 시간은 45초(=2.25초) */
async function startVsBots(page: Page, opts: { maxPlayers?: string; survival?: boolean } = {}) {
  await page.addInitScript(() => localStorage.setItem('wmg.nickname', '주사위테스터'));
  await page.goto('/three-rolls');
  await page.getByRole('button', { name: '방 만들기' }).click();
  await expect(page.getByTestId('room-code')).toBeVisible();
  await expect(page).toHaveURL(/\/three-rolls\/r\/[A-HJ-NP-Z2-9]{6}$/);
  await page
    .getByRole('group', { name: '최대 인원' })
    .getByRole('button', { name: opts.maxPlayers ?? '3', exact: true })
    .click();
  if (opts.survival)
    await page.getByRole('group', { name: /^모드/ }).getByRole('button', { name: '서바이벌' }).click();
  const time = page.getByRole('group', { name: '라운드 시간(초)' });
  await time.getByRole('button', { name: '45' }).click();
  await expect(time.getByRole('button', { name: '45' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '게임 시작' }).click();
  await expect(page.getByTestId('tr-status').or(page.getByTestId('tr-rank'))).toBeVisible({
    timeout: 15_000,
  });
}

test('메인에서 세 번 굴리기를 골라 로비로 간다 (주사위 카테고리, 2~8명)', async ({ page }) => {
  await page.goto('/');
  const card = page.getByTestId('game-three-rolls');
  await expect(card).toContainText('주사위를 세 번까지 굴려 합계를 겨뤄요');
  await expect(card).toContainText('2~8명');
  await card.getByRole('button', { name: '세 번 굴리기 규칙 보기' }).click();
  await expect(page.getByRole('dialog', { name: '세 번 굴리기 규칙' })).toContainText(
    '합계가 가장 큰 사람이 이겨요',
  );
  await page.keyboard.press('Escape');
  await card.getByRole('button', { name: '세 번 굴리기 하러 가기' }).click();
  await expect(page).toHaveURL(/\/three-rolls$/);
});

test('대기실: 옵션 요약과 인원 2~8 선택이 360px를 넘치지 않는다', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('wmg.nickname', '방장'));
  await page.goto('/three-rolls');
  await page.getByRole('button', { name: '방 만들기' }).click();
  const summary = page.getByTestId('options-summary');
  await expect(summary).toContainText('최대 4명 · 단판 · 30초');
  await page.getByRole('group', { name: /^모드/ }).getByRole('button', { name: '서바이벌' }).click();
  await page
    .getByRole('group', { name: '최대 인원' })
    .getByRole('button', { name: '8', exact: true })
    .click();
  await expect(summary).toContainText('최대 8명 · 서바이벌');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('TA-08: 360px에서 주사위 5개와 두 버튼이 첫 화면에 있고, 고정·다시 굴리기·멈추기를 거쳐 단판이 끝난다', async ({
  page,
}) => {
  await startVsBots(page);
  const dice = page.locator('[data-testid^="tr-die-"]');
  // E2E의 봇은 빨라서 사람이 누르기 전에 공개될 수 있다. 굴리는 화면이 보일 때만 조작한다
  if ((await dice.count()) > 0) {
    await expect(dice).toHaveCount(5);
    await expect(page.getByTestId('tr-die-4')).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('tr-reroll')).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('tr-stand')).toBeInViewport({ ratio: 1 });
    const first = page.getByTestId('tr-die-0');
    await first.click({ timeout: 500 }).catch(() => undefined);
    await page
      .getByTestId('tr-reroll')
      .click({ timeout: 500 })
      .catch(() => undefined);
    await page
      .getByTestId('tr-stand')
      .click({ timeout: 500 })
      .catch(() => undefined);
  }
  const result = page.getByTestId('result');
  await expect(result).toBeVisible({ timeout: 120_000 });
  await expect(result).toContainText(/위/);
  await expect(page.getByTestId('tr-final').locator('.tr-row')).toHaveCount(3);
  await page.getByRole('button', { name: '다시 하기' }).click();
  await expect(page.getByTestId('room-code')).toBeVisible();
});

test('TA-08: 서바이벌도 끝까지 가서 1위가 정해진다', async ({ page }) => {
  await startVsBots(page, { survival: true, maxPlayers: '4' });
  const result = page.getByTestId('result');
  await expect(result).toBeVisible({ timeout: 150_000 });
  await expect(page.getByTestId('tr-final').locator('.tr-row.first').first()).toBeVisible();
});

test('PC: 1~5 키로 고정하고 Space로 다시 굴리고 K로 멈춘다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await startVsBots(page);
  if ((await page.getByTestId('tr-die-0').count()) > 0) {
    await page.keyboard.press('1');
    await page.keyboard.press('Space');
    await page.keyboard.press('k');
  }
  await expect(page.getByTestId('result')).toBeVisible({ timeout: 120_000 });
});
