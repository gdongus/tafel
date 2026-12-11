import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { byType, createNote, drag, open } from './helpers';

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

  test('then_a_failed_copy_does_not_switch_live_on', async ({ page }) => {
    const urls = await setup(page);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: () => Promise.reject(new Error('denied')) },
        configurable: true,
      });
      document.execCommand = () => false;
    });
    await gotoTafel(page, '/');
    await page.locator('[data-share]').click();
    await expect(page.locator('[data-live]')).toHaveText('Live schalten');
    await page.locator('[data-copy]').click();
    await expect(page.locator('.toast', { hasText: 'Kopieren nicht möglich' })).toBeVisible();
    await page.waitForTimeout(800);
    expect(urls).toEqual([]);
    await expect(page.locator('[data-live]')).toHaveText('Live schalten');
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
    // Board-Inhalt Ende-zu-Ende verschlüsselt, Zugangsschlüssel nur im Link, Verbindungsdaten getrennt benannt.
    await expect(dialog).toContainText('zwischen den Browsern Ende-zu-Ende verschlüsselt');
    await expect(dialog).toContainText('nur im Link hinter dem #');
    await expect(dialog).toContainText('nie an einen Server');
    await expect(dialog).toContainText('Raumkennung, die aus der Board-ID abgeleitet ist');
    await expect(dialog).toContainText('die STUN-Server und die anderen Teilnehmer sehen deine IP-Adresse');
    await expect(dialog).toContainText('protokolliert sie beim Laden der Seite');
  });
});

test.describe('Privacy_When_turning_live_off_in_the_running_page', () => {
  // lib0/websocket wiederholt Verbindungsversuche mit bis zu 2500 ms Abstand;
  // 3,5 s Warten liegt sicher über einem vollen Wiederholungsintervall.
  test('then_no_new_signaling_attempts_happen_and_live_can_start_again', async ({ page }) => {
    const urls = await setup(page);
    await gotoTafel(page, '/');
    await page.locator('[data-share]').click();
    await expect(page.locator('[data-live]')).toHaveText('Live schalten');
    await page.locator('[data-live]').click();
    await expect.poll(() => urls.some(u => u.startsWith('ws://127.0.0.1:9'))).toBe(true);
    await page.locator('[data-live]').click();
    await expect(page.locator('[data-live]')).toHaveText('Live schalten');
    await page.waitForTimeout(500);
    const before = urls.length;
    await page.waitForTimeout(3500);
    expect(urls.length).toBe(before);
    // Aus -> An im selben Tab muss wieder verbinden (kein hängender Raum).
    await page.locator('[data-live]').click();
    await expect.poll(() => urls.length).toBeGreaterThan(before);
    await page.locator('[data-live]').click();
    await expect(page.locator('[data-live]')).toHaveText('Live schalten');
    await page.waitForTimeout(500);
    const before2 = urls.length;
    await page.waitForTimeout(3500);
    expect(urls.length).toBe(before2);
  });

  test('then_tabs_still_sync_via_broadcastchannel_with_live_off', async ({ page }) => {
    await setup(page);
    const hash = '#b=privbc1&k=secretkey999';
    await gotoTafel(page, `/${hash}`);
    await page.locator('[aria-label="Geteiltes Board"] [data-local]').click();
    await page.locator('[data-share]').click();
    await page.locator('[data-live]').click();
    await expect(page.locator('[data-live]')).toHaveText('Live beenden');
    await page.locator('[data-live]').click();
    await expect(page.locator('[data-live]')).toHaveText('Live schalten');
    await page.keyboard.press('Escape');
    const other = await page.context().newPage();
    await other.addInitScript(() => localStorage.setItem('tafel.signaling', JSON.stringify(['ws://127.0.0.1:9'])));
    await other.goto(`/${hash}`);
    await other.waitForFunction(() => (window as unknown as { tafel?: unknown }).tafel);
    await other.evaluate(() => {
      const t = (window as unknown as { tafel: { board: { create(o: unknown): string } } }).tafel;
      t.board.create({ type: 'note', x: 0, y: 0, w: 128, h: 128, color: 'yellow', text: 'Per BroadcastChannel', fontSize: 16, align: 'left' });
    });
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            (window as unknown as { tafel: { board: { all(): Array<{ text?: string }> } } }).tafel.board
              .all()
              .some(o => o.text === 'Per BroadcastChannel'),
          ),
        { timeout: 10_000 },
      )
      .toBe(true);
  });
});

test.describe('Privacy_When_opening_with_a_signaling_parameter', () => {
  test('then_a_nonempty_sig_value_is_ignored', async ({ page }) => {
    const urls = await setup(page);
    await page.goto('/?sig=ws://127.0.0.1:9');
    await page.waitForFunction(() => (window as unknown as { tafel?: unknown }).tafel);
    await page.waitForTimeout(1500);
    expect(urls).toEqual([]);
    await expect(page.locator('[data-status] .txt')).toHaveText('Lokal');
    expect(
      await page.evaluate(() => (window as unknown as { tafel: { collab: { live: boolean } } }).tafel.collab.live),
    ).toBe(false);
  });

  test('then_a_nonempty_sig_does_not_skip_the_shared_board_question', async ({ page }) => {
    const urls = await setup(page);
    await page.goto('/?sig=ws://127.0.0.1:9#b=sigtest1&k=secretkey999');
    await page.waitForFunction(() => (window as unknown as { tafel?: unknown }).tafel);
    await expect(page.locator('[aria-label="Geteiltes Board"]')).toBeVisible();
    expect(urls).toEqual([]);
  });
});

async function exportViaDialog(page: Page, format: string): Promise<Buffer> {
  await page.evaluate(() => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run('file.export'));
  await page.locator('.dialog.export [data-format] button', { hasText: format }).click();
  const dl = page.waitForEvent('download');
  await page.locator('.dialog.export [data-go]').click();
  return readFileSync((await (await dl).path())!);
}

test.describe('Security_When_working_on_a_board', () => {
  test('then_no_csp_violation_or_console_error_happens', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', m => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', e => errors.push(String(e)));
    await page.addInitScript(() => {
      const w = window as unknown as { __csp: string[] };
      w.__csp = [];
      addEventListener('securitypolicyviolation', e => w.__csp.push(`${e.violatedDirective} ${e.blockedURI}`));
    });
    await open(page);
    const policy = await page.evaluate(
      () => document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content') ?? '',
    );
    expect(policy).toContain("default-src 'none'");
    await createNote(page, 500, 400, 'CSP-Test');
    await page.keyboard.press('s');
    await drag(page, { x: 200, y: 200 }, { x: 360, y: 320 });
    await page.keyboard.press('Escape');
    // Bild aus einer Datei einfügen (Ablegen aufs Board; gleicher Einfügeweg wie die Dateiauswahl).
    await page.evaluate(async () => {
      const c = document.createElement('canvas');
      c.width = c.height = 8;
      c.getContext('2d')!.fillStyle = '#f00';
      c.getContext('2d')!.fillRect(0, 0, 8, 8);
      const blob = await new Promise<Blob>(r => c.toBlob(b => r(b!), 'image/png'));
      const dt = new DataTransfer();
      dt.items.add(new File([blob], 'bild.png', { type: 'image/png' }));
      document.querySelector('.board')!.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, clientX: 400, clientY: 300 }));
    });
    await page.waitForTimeout(1500);
    const images = await byType(page, 'image');
    expect(images, `errors=${JSON.stringify(errors)}`).toHaveLength(1);
    await page.evaluate(() => {
      const t = (window as unknown as { tafel: { board: { create(o: unknown): string } } }).tafel;
      t.board.create({ type: 'frame', x: 0, y: 0, w: 400, h: 300, title: 'Folie', fill: 'white' });
    });
    expect((await exportViaDialog(page, 'PNG')).subarray(1, 4).toString()).toBe('PNG');
    expect((await exportViaDialog(page, 'PDF')).length).toBeGreaterThan(1000);
    await page.evaluate(() => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run('view.theme.dark'));
    await page.evaluate(() => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run('view.theme.light'));
    await page.locator('[data-share]').click();
    await page.locator('[data-live]').click();
    await page.locator('[data-live]').click();
    await page.keyboard.press('Escape');
    await page.evaluate(() => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run('view.present'));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    const violations = await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp);
    expect(violations).toEqual([]);
    expect(errors).toEqual([]);
  });
});

test.describe('Security_When_an_image_points_to_a_network_address', () => {
  test('then_the_image_is_not_loaded_from_the_network', async ({ page }) => {
    const requests: string[] = [];
    page.on('request', r => requests.push(r.url()));
    await open(page);
    await page.evaluate(() => {
      const t = (window as unknown as { tafel: { board: { create(o: unknown): string } } }).tafel;
      t.board.create({ type: 'image', x: 0, y: 0, w: 200, h: 150, src: 'http://127.0.0.1:9/x.png' });
    });
    await page.waitForTimeout(1500);
    expect(requests.some(u => u.startsWith('http://127.0.0.1:9'))).toBe(false);
    expect(await byType(page, 'image')).toHaveLength(1);
  });
});
