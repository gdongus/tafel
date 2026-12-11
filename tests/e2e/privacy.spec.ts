import { expect, test, type Page } from '@playwright/test';

async function setup(page: Page): Promise<string[]> {
  const urls: string[] = [];
  page.on('websocket', ws => urls.push(ws.url()));
  await page.addInitScript(() => localStorage.setItem('tafel.signaling', JSON.stringify(['ws://127.0.0.1:9'])));
  return urls;
}

async function gotoTafel(page: Page, path = '/'): Promise<void> {
  await page.goto(path);
  await page.waitForFunction(() => (window as unknown as { tafel?: unknown }).tafel);
}

test.describe('Privacy_When_opening_a_board_alone', () => {
  test('then_no_connection_to_a_signaling_server_is_opened', async ({ page }) => {
    const urls = await setup(page);
    await gotoTafel(page, '/');
    await page.waitForTimeout(1500);
    expect(urls).toEqual([]);
    // bewusst lokal ist nicht „offline“
    await expect(page.locator('[data-status] .txt')).toHaveText('Lokal');
  });
});

test.describe('Privacy_When_sharing_a_board', () => {
  test('then_live_starts_only_after_consent_and_is_remembered', async ({ page }) => {
    const urls = await setup(page);
    await gotoTafel(page, '/');
    await page.locator('[data-share]').click();
    await expect(page.locator('[data-privacy]')).toContainText('IP-Adresse');
    expect(urls).toEqual([]);
    const live = page.locator('[data-live]');
    await expect(live).toHaveText('Live schalten');
    await live.click();
    await expect.poll(() => urls.some(u => u.startsWith('ws://127.0.0.1:9'))).toBe(true);
    await expect(live).toHaveText('Live beenden');

    await page.reload();
    await page.waitForFunction(() => (window as unknown as { tafel?: unknown }).tafel);
    await expect.poll(() => urls.filter(u => u.startsWith('ws://127.0.0.1:9')).length).toBeGreaterThan(1);

    await page.locator('[data-share]').click();
    await page.locator('[data-live]').click();
    await expect(page.locator('[data-live]')).toHaveText('Live schalten');
    // Verbindungsversuche von kurz vor dem Klick werden verzögert gemeldet; erst danach zählen.
    await page.waitForTimeout(500);
    const before = urls.length;
    await page.reload();
    await page.waitForFunction(() => (window as unknown as { tafel?: unknown }).tafel);
    await page.waitForTimeout(1500);
    expect(urls.length).toBe(before);
  });

  test('then_copying_the_link_also_switches_live_on', async ({ page }) => {
    const urls = await setup(page);
    await gotoTafel(page, '/');
    await page.locator('[data-share]').click();
    await page.locator('[data-copy]').click();
    await expect.poll(() => urls.some(u => u.startsWith('ws://127.0.0.1:9'))).toBe(true);
    await expect(page.locator('.toast', { hasText: 'Live-Zusammenarbeit ist an' })).toBeVisible();
  });
});

test.describe('Privacy_When_opening_a_link_from_someone_else', () => {
  test('then_it_asks_before_connecting', async ({ page }) => {
    const urls = await setup(page);
    await gotoTafel(page, '/#b=privtest1&k=secretkey999');
    const dialog = page.locator('[aria-label="Geteiltes Board"]');
    await expect(dialog).toBeVisible();
    expect(urls).toEqual([]);
    await dialog.getByRole('button', { name: 'Live verbinden' }).click();
    await expect.poll(() => urls.some(u => u.startsWith('ws://127.0.0.1:9'))).toBe(true);
  });

  test('then_only_local_keeps_it_offline', async ({ page }) => {
    const urls = await setup(page);
    await gotoTafel(page, '/#b=privtest2&k=secretkey999');
    const dialog = page.locator('[aria-label="Geteiltes Board"]');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Nur lokal' }).click();
    await expect(dialog).toBeHidden();
    await page.waitForTimeout(1500);
    expect(urls).toEqual([]);
    await page.reload();
    await page.waitForFunction(() => (window as unknown as { tafel?: unknown }).tafel);
    await expect(page.locator('[aria-label="Geteiltes Board"]')).toBeHidden();
  });
});

test.describe('Privacy_When_reading_the_privacy_notice', () => {
  test('then_the_menu_lists_all_services_that_see_the_ip_address', async ({ page }) => {
    await setup(page);
    await gotoTafel(page, '/');
    await page.locator('.topleft [data-menu]').click();
    await page.getByRole('menuitem', { name: 'Datenschutz' }).click();
    const dialog = page.locator('[aria-label="Datenschutz"]');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('ws://127.0.0.1:9');
    await expect(dialog).toContainText('stun.l.google.com');
    await expect(dialog).toContainText('global.stun.twilio.com');
    await expect(dialog).toContainText('GitHub Pages');
  });
});
