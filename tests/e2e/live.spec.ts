import { spawn, type ChildProcess } from 'node:child_process';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { byType, createNote } from './helpers';

// Echte Live-Zusammenarbeit über zwei getrennte Browser-Kontexte (wie normales und privates Fenster:
// kein gemeinsamer Speicher, kein BroadcastChannel) und einen lokalen y-webrtc-Vermittlungsdienst.
const PORT = 4455;
const SIGNALING = `ws://127.0.0.1:${PORT}`;
let server: ChildProcess;

test.beforeAll(async () => {
  server = spawn(process.execPath, ['node_modules/y-webrtc/bin/server.js'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'pipe' });
  await new Promise<void>((resolve, reject) => {
    server.stdout!.on('data', d => String(d).includes('running') && resolve());
    server.on('error', reject);
  });
});
test.afterAll(() => {
  server.kill();
});

async function freshPage(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
  await context.addInitScript(s => localStorage.setItem('tafel.signaling', JSON.stringify([s])), SIGNALING);
  return context.newPage();
}

test.describe('Live_When_a_link_is_opened_in_a_separate_browser', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Zwischenablage-Rechte nur in Chromium');

  test('then_both_see_each_others_notes', async ({ browser }) => {
    const a = await freshPage(browser);
    await a.goto('/');
    await a.waitForFunction(() => (window as unknown as { tafel?: unknown }).tafel);
    await createNote(a, 400, 300, 'Von A');
    // Teilen → Kopieren: Link in der Zwischenablage, Live an
    await a.locator('[data-share]').click();
    await a.locator('[data-copy]').click();
    await expect(a.locator('[data-live]')).toHaveText('Live beenden');
    const link = await a.evaluate(() => navigator.clipboard.readText());
    expect(link).toContain('#b=');

    const b = await freshPage(browser);
    await b.goto(link.replace(/^https?:\/\/[^/]+/, ''));
    await b.waitForFunction(() => (window as unknown as { tafel?: unknown }).tafel);
    await b.locator('[data-go]').click();

    await expect.poll(async () => (await byType(b, 'note')).map(n => n.text), { timeout: 20_000 }).toContain('Von A');
    await createNote(b, 700, 300, 'Von B');
    await expect.poll(async () => (await byType(a, 'note')).map(n => n.text), { timeout: 20_000 }).toContain('Von B');
  });
});
