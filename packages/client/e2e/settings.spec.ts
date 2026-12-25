import { expect, test, type Page } from '@playwright/test';

async function openSettings(page: Page) {
  await page.getByTestId('settings-button').click();
  await expect(page.getByTestId('rules-sheet')).toBeVisible();
}

test('설정: 닉네임을 바꾸면 저장되고, 열려 있는 로비 칸과 모든 게임이 같이 쓴다', async ({ page }) => {
  await page.goto('/liars-dice');
  await page.locator('#nickname').fill('처음이름');
  await openSettings(page);
  // 닉네임 칸에는 지금 저장된 값이 아니라 비어 있을 수 있다. 새 이름을 적고 저장한다
  await page.getByTestId('settings-nickname').fill('새이름');
  await page.getByTestId('settings-nickname-save').click();
  await expect(page.getByTestId('settings-nickname-msg')).toHaveText('저장했어요');
  expect(await page.evaluate(() => localStorage.getItem('wmg.nickname'))).toBe('새이름');
  await page.keyboard.press('Escape');
  await expect(page.locator('#nickname')).toHaveValue('새이름');

  // 다른 게임 로비에도 같은 이름
  await page.goto('/gomoku');
  await expect(page.locator('#nickname')).toHaveValue('새이름');
});

test('설정: 너무 짧은 닉네임은 저장하지 않고 이유를 알려 준다', async ({ page }) => {
  await page.goto('/');
  await openSettings(page);
  await page.getByTestId('settings-nickname').fill('가');
  await page.getByTestId('settings-nickname-save').click();
  await expect(page.getByTestId('settings-nickname-msg')).toBeVisible();
  await expect(page.getByTestId('settings-nickname-msg')).not.toHaveText('저장했어요');
  expect(await page.evaluate(() => localStorage.getItem('wmg.nickname'))).toBeNull();
});

test('설정: 움직임 줄이기를 켜면 바로 적용되고 새로고침해도 유지된다', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'full');
  await openSettings(page);
  const sw = page.getByTestId('settings-motion');
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
  // 실제로 전환이 거의 0이 된다
  const dur = await page.evaluate(() => getComputedStyle(document.body).transitionDuration);
  expect(['0.001s', '1ms']).toContain(dur.split(',')[0]?.trim());

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
  await openSettings(page);
  await expect(page.getByTestId('settings-motion')).toHaveAttribute('aria-checked', 'true');
  // 다시 끄면 기기 설정과 상관없이 끈 상태가 유지된다
  await page.getByTestId('settings-motion').click();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'full');
});

test.describe('기기가 동작 줄이기를 켠 경우', () => {
  test.use({ reducedMotion: 'reduce' });

  test('처음에는 기기 설정을 따르고, 사이트에서 끌 수 있다', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduce');
    await openSettings(page);
    const sw = page.getByTestId('settings-motion');
    await expect(sw).toHaveAttribute('aria-checked', 'true');
    await sw.click();
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'full');
  });
});

test('설정: 효과음은 기본으로 켜져 있고, 끄면 저장되어 새로고침해도 유지된다', async ({ page }) => {
  await page.goto('/');
  await openSettings(page);
  const sw = page.getByTestId('settings-sound');
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  expect(await page.evaluate(() => localStorage.getItem('wmg.sound'))).toBe('0');

  await page.reload();
  await openSettings(page);
  await expect(page.getByTestId('settings-sound')).toHaveAttribute('aria-checked', 'false');
});
