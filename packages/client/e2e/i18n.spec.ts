import { expect, test } from '@playwright/test';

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
  await expect(page.getByTestId('lang-ko')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('lang-notice')).toHaveCount(0);

  for (const locale of ['en', 'ja', 'zh'] as const) {
    await page.getByTestId(`lang-${locale}`).click();
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await expect(page.getByTestId('hub-search')).toHaveAttribute('placeholder', PLACEHOLDER[locale]);
    await expect(page.getByTestId(`lang-${locale}`)).toHaveAttribute('aria-pressed', 'true');
    // LC-T05: 360px에서 가로 넘침이 없고 선택 버튼이 터치할 수 있는 높이다
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    const box = await page.getByTestId(`lang-${locale}`).boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh');
  await expect(page.getByTestId('hub-search')).toHaveAttribute('placeholder', PLACEHOLDER.zh);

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
