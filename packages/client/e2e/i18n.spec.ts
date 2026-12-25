import { expect, test, type Page } from '@playwright/test';

/** 터치 대상 최소 44px. 화면 배율 때문에 43.99998처럼 나오는 소수점 오차를 허용한다 */
const MIN_TAP = 43.5;

/** 설정 버튼으로 설정 시트를 연다 (언어 선택은 시트 안에 있다) */
async function openSettings(page: Page) {
  await page.getByTestId('settings-button').click();
  await expect(page.getByTestId('rules-sheet')).toBeVisible();
}

/**
 * 현지화 L0 (docs/specs/localization.md). 이 E2E 빌드는 VITE_LOCALES로 네 언어를 모두 켠다.
 * 운영 빌드는 번역이 끝난 언어만 켠다.
 */
const PLACEHOLDER = {
  ko: '게임 이름이나 소개로 찾기',
  en: 'Search by name or intro',
  ja: 'ゲーム名や紹介文で探す',
  zh: '按游戏名称或介绍搜索',
} as const;

test('언어 선택: 고르면 바로 바뀌고 새로고침해도 유지된다 (LC-T06)', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
  await expect(page.getByTestId('hub-search')).toHaveAttribute('placeholder', PLACEHOLDER.ko);
  await expect(page.getByTestId('lang-notice')).toHaveCount(0);
  await openSettings(page);
  await expect(page.getByTestId('lang-ko')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');

  for (const locale of ['en', 'ja', 'zh'] as const) {
    await openSettings(page);
    await page.getByTestId(`lang-${locale}`).click();
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await expect(page.getByTestId('hub-search')).toHaveAttribute('placeholder', PLACEHOLDER[locale]);
    await expect(page.getByTestId('rules-sheet')).toHaveCount(0);
    // LC-T05: 360px에서 가로 넘침이 없고 선택 버튼이 터치할 수 있는 높이다
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    const gear = await page.getByTestId('settings-button').boundingBox();
    expect(gear!.width).toBeGreaterThanOrEqual(MIN_TAP);
    expect(gear!.height).toBeGreaterThanOrEqual(MIN_TAP);
    await openSettings(page);
    await expect(page.getByTestId(`lang-${locale}`)).toHaveAttribute('aria-pressed', 'true');
    const box = await page.getByTestId(`lang-${locale}`).boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(MIN_TAP);
    await page.keyboard.press('Escape');
  }

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh');
  await expect(page.getByTestId('hub-search')).toHaveAttribute('placeholder', PLACEHOLDER.zh);

  await openSettings(page);
  await page.getByTestId('lang-ko').click();
  await expect(page.getByTestId('hub-search')).toHaveAttribute('placeholder', PLACEHOLDER.ko);
});

test.describe('영어 브라우저에서 처음 방문', () => {
  test.use({ locale: 'en-US' });

  test('자동으로 영어가 되고 안내는 한 번만 보이며, 한국어로 되돌릴 수 있다', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByTestId('hub-search')).toHaveAttribute('placeholder', PLACEHOLDER.en);
    await expect(page.getByTestId('lang-notice')).toContainText('Showing English');

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByTestId('lang-notice')).toHaveCount(0);
  });

  test('안내의 한국어 버튼은 한국어로 되돌리고 저장한다', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('lang-notice').getByRole('button', { name: '한국어' }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
    await expect(page.getByTestId('hub-search')).toHaveAttribute('placeholder', PLACEHOLDER.ko);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
  });
});

test('L1: 영어로 바꾸면 메인·로비·대기실·오류 문구와 봇 이름이 영어로 나온다', async ({ page }) => {
  await page.goto('/');
  await openSettings(page);
  await page.getByTestId('lang-en').click();
  await expect(page.getByTestId('hub-count')).toContainText('games');
  await expect(page.getByRole('button', { name: "Play Liar's Dice" })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play Old Maid' })).toBeVisible();

  await page.goto('/liars-dice');
  await expect(page.getByRole('button', { name: 'Create room' })).toBeVisible();
  await expect(page.locator('label[for="nickname"]')).toHaveText('Nickname');
  await page.locator('#room-code').fill('ABC');
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(page.locator('.error-text')).toHaveText('Room codes are 6 letters and digits.');

  await page.locator('#nickname').fill('Tester');
  await page.getByRole('button', { name: 'Create room' }).click();
  await expect(page.getByTestId('room-code')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy invite link' })).toBeVisible();
  await page.getByRole('button', { name: 'Add bot' }).click();
  await expect(page.locator('.seats .name', { hasText: 'Bot 1' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start game' })).toBeVisible();
  await expect(page.locator('.options h2')).toHaveText('Room options');
});

test('L4: 언어마다 그 언어의 이름·별칭으로 게임을 찾는다', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('wmg.locale', 'en'));
  await page.goto('/');
  await page.getByTestId('hub-search').fill('othello');
  await expect(page.getByTestId('game-reversi')).toBeVisible();
  await expect(page.getByTestId('game-gomoku')).toHaveCount(0);
  // 야추는 한국어 전용 별칭이라 영어 화면에서는 찾지 않는다
  await page.getByTestId('hub-search').fill('야추');
  await expect(page.getByTestId('game-yacht')).toHaveCount(0);

  await openSettings(page);
  await page.getByTestId('lang-ja').click();
  // 언어를 바꾸면 메인이 다시 그려진다. 다 그려진 뒤에 입력해야 입력칸이 바뀌지 않는다
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
  await expect(page.getByTestId('hub-search')).toHaveAttribute('placeholder', PLACEHOLDER.ja);
  await page.getByTestId('hub-search').fill('オセロ');
  await expect(page.getByTestId('game-reversi')).toBeVisible();
  await page.getByTestId('hub-search').fill('ババ');
  await expect(page.getByTestId('game-thief')).toBeVisible();

  await openSettings(page);
  await page.getByTestId('lang-zh').click();
  // 언어를 바꾸면 메인이 다시 그려진다. 다 그려진 뒤에 입력해야 입력칸이 바뀌지 않는다
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh');
  await expect(page.getByTestId('hub-search')).toHaveAttribute('placeholder', PLACEHOLDER.zh);
  await page.getByTestId('hub-search').fill('1A2B');
  await expect(page.getByTestId('game-bulls-and-cows')).toBeVisible();
});

test('L1: 한국어 화면에서 봇 이름은 서버가 보낸 "봇 N" 그대로다', async ({ page }) => {
  await page.goto('/liars-dice');
  await page.locator('#nickname').fill('테스터');
  await page.getByRole('button', { name: '방 만들기' }).click();
  await page.getByRole('button', { name: '봇 추가' }).click();
  await expect(page.locator('.seats .name', { hasText: '봇 1' })).toBeVisible();
});

for (const locale of ['en', 'ja', 'zh'] as const) {
  test(`LC-T05: ${locale} 로비와 대기실이 360px에서 가로로 넘치지 않는다`, async ({ page }) => {
    await page.addInitScript((l) => localStorage.setItem('wmg.locale', l), locale);
    await page.goto('/liars-dice');
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    const overflow = () =>
      page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await overflow()).toBeLessThanOrEqual(0);
    await page.locator('#nickname').fill('Tester');
    await page.locator('.btn-primary.btn-block').first().click();
    await expect(page.getByTestId('room-code')).toBeVisible();
    expect(await overflow()).toBeLessThanOrEqual(0);
    // 좌석 옆 버튼과 하단 시작 줄이 화면 안에 있다
    const width = page.viewportSize()!.width;
    for (const button of await page.locator('button:visible').all()) {
      const box = await button.boundingBox();
      if (box) expect(box.x + box.width).toBeLessThanOrEqual(width + 0.5);
    }
  });
}

for (const locale of ['en', 'ja', 'zh'] as const) {
  test(`L4: ${locale} 메인 카드가 360px에서 가로로 넘치지 않는다`, async ({ page }) => {
    await page.addInitScript((l) => localStorage.setItem('wmg.locale', l), locale);
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await expect(page.getByTestId('game-liars-dice')).toBeVisible();
    const over = await page.evaluate(() => {
      const root = document.documentElement;
      const cards = [...document.querySelectorAll<HTMLElement>('.game-card')];
      return {
        page: root.scrollWidth - root.clientWidth,
        cards: cards.filter((c) => c.scrollWidth > c.clientWidth + 1).length,
      };
    });
    expect(over).toEqual({ page: 0, cards: 0 });
  });
}

test('설정 버튼은 게임 로비에도 있고, 여기서 바꾼 언어가 바로 적용된다', async ({ page }) => {
  await page.goto('/liars-dice');
  await openSettings(page);
  await page.getByTestId('lang-en').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page).toHaveURL(/\/liars-dice$/);
  await expect(page.getByTestId('settings-button')).toBeVisible();
});
