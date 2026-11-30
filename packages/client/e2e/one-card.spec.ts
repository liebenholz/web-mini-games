import { expect, test, type Page } from '@playwright/test';

/** 원카드 방을 만들고 (빈자리 봇 3명) 시작한다. E2E 서버는 시간 배율 0.05라 턴이 짧다 */
async function startWithBots(page: Page) {
  await page.addInitScript(() => localStorage.setItem('wmg.nickname', '카드테스터'));
  await page.goto('/one-card');
  await page.getByRole('button', { name: '방 만들기' }).click();
  await expect(page.getByTestId('room-code')).toBeVisible();
  await expect(page).toHaveURL(/\/one-card\/r\/[A-HJ-NP-Z2-9]{6}$/);
  await expect(page.getByTestId('fixed-rules')).toContainText('1장 남으면 원카드 (3초)');
  await page.getByRole('button', { name: '게임 시작' }).click();
  await expect(page.getByTestId('oc-hand')).toBeVisible();
  await expect(page.getByTestId('oc-hand').locator('.oc-hand-card').first()).toBeVisible({ timeout: 15_000 });
}

test('Phase 2 M3: 메인에서 원카드를 골라 로비로 가고 규칙을 볼 수 있다', async ({ page }) => {
  await page.goto('/');
  const card = page.getByTestId('game-one-card');
  await expect(card).not.toContainText('준비 중');
  await card.getByRole('button', { name: '원카드 규칙 보기' }).click();
  const sheet = page.getByRole('dialog', { name: '원카드 규칙' });
  await expect(sheet).toContainText('공격 카드로 떠넘겨요');
  await expect(sheet).toContainText('컬러 조커로만 받아쳐요');
  await page.keyboard.press('Escape');
  await card.getByRole('button', { name: '원카드 하러 가기' }).click();
  await expect(page).toHaveURL(/\/one-card$/);
  await expect(page.getByRole('heading', { name: '원카드' })).toBeVisible();
});

test('CT-16: 내 패만 앞면으로 보이고 상대 3명은 장수만 보인다', async ({ page }) => {
  await startWithBots(page);
  const opps = page.getByTestId('opponents').locator('[data-player]');
  await expect(opps).toHaveCount(3);
  await expect(opps.first()).toContainText('장');
  await expect(page.getByTestId('opponents').locator('[data-card]')).toHaveCount(0);
  await expect(page.getByTestId('top-card').locator('[data-card]')).toHaveCount(1);
  // 내 패 장수를 숫자로 보여 준다 (폰에서 겹친 카드만으로는 세기 어렵다)
  const count = await page.getByTestId('oc-hand').locator('.oc-hand-card').count();
  await expect(page.getByTestId('my-count')).toHaveText(/^(\d+장|1장 남음!)$/);
  expect(count).toBeGreaterThan(0);
});

test('M3: 사람 1명 + 봇 3명으로 한 판을 끝까지 하고 순위를 본다', async ({ page }) => {
  await startWithBots(page);
  const result = page.getByTestId('result');
  const hand = page.getByTestId('oc-hand');
  // 내 차례면 낼 수 있는 카드를 내거나 가져오고, 원카드 버튼이 뜨면 누른다. 못 하면 자동 진행(C-52)이 끝낸다
  for (let i = 0; i < 400; i += 1) {
    if (
      await result
        .locator('.oc-ranking')
        .isVisible()
        .catch(() => false)
    )
      break;
    const call = page.getByTestId('oc-one-card');
    if (await call.isVisible().catch(() => false)) await call.click({ timeout: 500 }).catch(() => undefined);
    const up = hand.locator('.oc-hand-card.up').first();
    if (await up.isVisible().catch(() => false)) {
      await up.click({ timeout: 500 }).catch(() => undefined);
      const suit = page.getByTestId('suit-S');
      if (await suit.isVisible().catch(() => false))
        await suit.click({ timeout: 500 }).catch(() => undefined);
    }
    await page.waitForTimeout(100);
  }
  await expect(result.locator('.oc-ranking li')).toHaveCount(4, { timeout: 120_000 });
  await expect(result).toContainText('다시 하기');
  // 끝난 뒤에는 지난 알림("○○ 님 원카드!")이 결과 화면 위에 남지 않는다
  await expect(page.locator('.oc-notice')).toBeHidden();
});

test('360px: 패가 많아도 카드마다 누를 수 있는 자리가 남는다', async ({ page }) => {
  await startWithBots(page);
  // 봇이 계속 두어 패가 다시 그려지고 판이 빨리 끝날 수 있으므로, 위치 측정과 누르기 검사를 페이지 안에서 한 번에 하고
  // 패가 8장 이상이 되는 순간 바로 잰다 (느린 CI에서 "세고 나서 재는" 사이에 판이 끝나 0장이 되는 경합을 피한다).
  // 처음 패가 7장이라 한 번만 가져와도 된다
  const measure = () =>
    page.evaluate(() => {
      const cards = [...document.querySelectorAll<HTMLElement>('[data-testid=oc-hand] .oc-hand-card')];
      return cards.map((el) => {
        const r = el.getBoundingClientRect();
        const hit = document
          .elementFromPoint(r.left + 4, r.bottom - 12)
          ?.closest<HTMLElement>('.oc-hand-card');
        return { card: el.dataset.card, left: r.left, right: r.right, hit: hit?.dataset.card ?? null };
      });
    });
  // 패가 12장일 때 카드가 가장 겹친다. 그때의 누르기 자리를 검사한다
  const TARGET = 12;
  const count = () => page.locator('[data-testid=oc-hand] .oc-hand-card').count();
  let report: Awaited<ReturnType<typeof measure>> = [];
  // 12장이 되면 카드가 들어오는 움직임이 끝나기를 잠깐 기다렸다가 잰다. 그 사이 자동 진행으로 패가 줄었으면 다시 가져온다
  for (let attempt = 0; attempt < 12 && report.length < TARGET; attempt += 1) {
    for (let i = 0; i < 150 && (await count()) < TARGET; i += 1) {
      const draw = page.getByTestId('oc-draw');
      if (await draw.isEnabled({ timeout: 300 }).catch(() => false))
        await draw.click({ timeout: 300 }).catch(() => undefined);
      const pass = page.getByTestId('oc-pass');
      if (await pass.isVisible().catch(() => false))
        await pass.click({ timeout: 300 }).catch(() => undefined);
      await page.waitForTimeout(30);
    }
    await page.waitForTimeout(450);
    report = await measure();
  }
  expect(report.length).toBeGreaterThanOrEqual(8);
  for (const c of report) {
    expect(c.left).toBeGreaterThanOrEqual(0);
    expect(c.right).toBeLessThanOrEqual(360);
    // 각 카드의 왼쪽 가장자리 근처를 누르면 그 카드가 잡힌다 (다음 카드에 완전히 가려지지 않음)
    expect(c.hit, c.card).toBe(c.card);
  }
});
