import { expect, test, type Page } from '@playwright/test';

/** 높낮이 맞히기 방을 만들고 봇과 시작한다 (E2E 서버는 시간 배율 0.1: 제한 30초 = 3초) */
async function startVsBots(page: Page, opts: { maxPlayers?: string; rounds?: string } = {}) {
  await page.addInitScript(() => localStorage.setItem('wmg.nickname', '카드테스터'));
  await page.goto('/highlow');
  await page.getByRole('button', { name: '방 만들기' }).click();
  await expect(page.getByTestId('room-code')).toBeVisible();
  await expect(page).toHaveURL(/\/highlow\/r\/[A-HJ-NP-Z2-9]{6}$/);
  await page
    .getByRole('group', { name: '최대 인원' })
    .getByRole('button', { name: opts.maxPlayers ?? '3', exact: true })
    .click();
  const time = page.getByRole('group', { name: /^라운드 시간/ });
  await time.getByRole('button', { name: '30' }).click();
  await expect(time.getByRole('button', { name: '30' })).toHaveAttribute('aria-pressed', 'true');
  if (opts.rounds) {
    const rounds = page.getByRole('group', { name: /^라운드 수/ });
    await rounds.getByRole('button', { name: opts.rounds, exact: true }).click();
    await expect(rounds.getByRole('button', { name: opts.rounds, exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  }
  await page.getByRole('button', { name: '게임 시작' }).click();
  await expect(page.getByTestId('hl-round')).toBeVisible({ timeout: 15_000 });
}

test('메인에서 높낮이 맞히기를 챌린지로 찾는다 (규칙 시트, 칩에 세 게임)', async ({ page }) => {
  await page.goto('/');
  const card = page.getByTestId('game-highlow');
  await expect(card).toContainText('다음 카드가 높을지 낮을지 길게 이어 맞혀요');
  await expect(card).toContainText('2~8명');
  await expect(card.getByTestId('game-kind')).toHaveText('각자 플레이 · 점수 비교');
  await card.getByRole('button', { name: '높낮이 맞히기 규칙 보기' }).click();
  await expect(page.getByRole('dialog', { name: '높낮이 맞히기 규칙' })).toContainText(
    '같은 숫자는 어느 쪽을 골라도 틀려요',
  );
  await page.keyboard.press('Escape');
  await card.getByRole('button', { name: '높낮이 맞히기 하러 가기' }).click();
  await expect(page).toHaveURL(/\/highlow$/);
});

test('대기실: 옵션 요약과 시간·라운드·인원 선택이 360px를 넘치지 않는다', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('wmg.nickname', '방장'));
  await page.goto('/highlow');
  await page.getByRole('button', { name: '방 만들기' }).click();
  const summary = page.getByTestId('options-summary');
  await expect(summary).toContainText('최대 4명 · 제한 45초 · 1라운드');
  await page
    .getByRole('group', { name: /^라운드 수/ })
    .getByRole('button', { name: '5', exact: true })
    .click();
  await expect(summary).toContainText('5라운드');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('HA-09: 360px에서 카드·높음/낮음·막대가 첫 화면에 있고, 답하면 카드가 넘어가 끝까지 간다', async ({
  page,
}) => {
  await startVsBots(page);
  // E2E의 시간은 짧아서 카운트다운이 끝난 뒤에만 조작한다. 화면이 보이면 한 번 눌러 본다
  const high = page.getByTestId('hl-high');
  if ((await page.getByTestId('hl-card-cur').count()) > 0) {
    await expect(page.getByTestId('hl-card-cur')).toBeInViewport({ ratio: 1 });
    await expect(high).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('hl-bars')).toBeInViewport();
    await high.click({ timeout: 500 }).catch(() => undefined);
  }
  const result = page.getByTestId('result');
  await expect(result).toBeVisible({ timeout: 120_000 });
  await expect(result).toContainText(/총 정답/);
  await expect(result.locator('.ch-rk')).toHaveCount(3);
  await page.getByRole('button', { name: '다시 하기' }).click();
  await expect(page.getByTestId('room-code')).toBeVisible();
});

test('여러 라운드: 라운드 결과를 거쳐 다음 라운드로 가고 최종 결과가 나온다', async ({ page }) => {
  await startVsBots(page, { rounds: '3' });
  const roundResult = page.getByTestId('hl-round-result');
  // 라운드 결과와 최종 결과가 같은 순간에 DOM에 있을 수 있어 첫 번째만 본다 (엄격 모드 위반 방지)
  await expect(roundResult.or(page.getByTestId('result')).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('result')).toBeVisible({ timeout: 120_000 });
  await expect(page.getByTestId('result')).toContainText('3라운드');
});

test('PC: H/L 키로 높음·낮음을 고른다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await startVsBots(page);
  if ((await page.getByTestId('hl-card-cur').count()) > 0) {
    await page.keyboard.press('h');
    await page.keyboard.press('l');
  }
  await expect(page.getByTestId('result')).toBeVisible({ timeout: 120_000 });
});
