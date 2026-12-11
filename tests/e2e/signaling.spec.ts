import { expect, test } from '@playwright/test';
import { open } from './helpers';

const OWN_SIGNALING = 'wss://tafel-signaling.tafel.workers.dev';

test.describe('Signaling_When_live_and_the_signaling_server_is_unreachable', () => {
  test('then_the_chip_and_the_share_panel_show_the_error_after_ten_seconds', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('tafel.signaling', JSON.stringify(['ws://127.0.0.1:9']));
      localStorage.setItem('tafel.live.sigunreach1', '1');
    });
    await page.goto('/#b=sigunreach1&k=secretkey999');
    await page.waitForFunction(() => (window as unknown as { tafel?: unknown }).tafel);
    // Das Teilen-Menü ist schon offen, wenn die Schwelle überschritten wird.
    await page.locator('[data-share]').click();
    await expect(page.locator('.peers-line')).toContainText('Warte auf andere', { timeout: 5_000 });
    await expect(page.locator('[data-status] .txt')).toHaveText('Vermittlung nicht erreichbar', { timeout: 15_000 });
    await expect(page.locator('.peers-line')).toContainText('Vermittlung nicht erreichbar');
  });
});

test.describe('Signaling_When_nothing_is_configured', () => {
  test('then_the_own_cloudflare_service_is_the_default', async ({ page }) => {
    await open(page);
    await page.locator('[data-share]').click();
    await page.locator('details summary', { hasText: 'Erweitert' }).click();
    const field = page.locator('[data-sig]');
    await expect(field).toHaveValue(OWN_SIGNALING);
    await field.fill('wss://anderer.example');
    await page.locator('[data-sig-reset]').click();
    await expect(field).toHaveValue(OWN_SIGNALING);
  });
});

test.describe('Share_When_the_advanced_section_is_expanded', () => {
  test('then_the_panel_stays_inside_the_window_and_its_last_button_is_reachable', async ({ page }) => {
    await open(page);
    await page.locator('[data-share]').click();
    await page.locator('details summary', { hasText: 'Erweitert' }).click();
    const bottom = await page.locator('.popover.share').evaluate(el => el.getBoundingClientRect().bottom);
    expect(bottom).toBeLessThanOrEqual(await page.evaluate(() => innerHeight));
    await page.locator('[data-sig-reset]').click();
  });
});
