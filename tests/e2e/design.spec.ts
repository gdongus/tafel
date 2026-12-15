import { expect, test, type Page } from '@playwright/test';
import { byType, center, createNote, open, toScreen } from './helpers';

// Abnahmetests für Design 1d (Desktop-Anordnung 1440×900, Auswahlleiste, Werkzeugzugriff).

interface Box { x: number; y: number; width: number; height: number }
const box = async (page: Page, sel: string): Promise<Box> => {
  const b = await page.locator(sel).boundingBox();
  expect(b, sel).not.toBeNull();
  return b!;
};
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;
const disjoint = (a: Box, b: Box) => !overlaps(a, b);

test.describe('Design_When_on_a_wide_desktop', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('then_three_floating_islands_sit_at_the_top_without_overlap', async ({ page }) => {
    await open(page);
    const left = await box(page, '.topleft');
    const mid = await box(page, '.toolbar');
    const right = await box(page, '.topright');
    expect(Math.abs(left.x - 28)).toBeLessThanOrEqual(2);
    expect(Math.abs(left.y - 22)).toBeLessThanOrEqual(2);
    expect(Math.abs(mid.y - 22)).toBeLessThanOrEqual(2);
    expect(Math.abs(mid.x + mid.width / 2 - 720)).toBeLessThanOrEqual(8);
    expect(Math.abs(right.y - 22)).toBeLessThanOrEqual(2);
    expect(Math.abs(right.x + right.width - (1440 - 28))).toBeLessThanOrEqual(2);
    expect(disjoint(left, mid)).toBe(true);
    expect(disjoint(mid, right)).toBe(true);
    const sel = await box(page, '.toolbar [data-tool="select"]');
    const note = await box(page, '.toolbar [data-tool="note"]');
    await expect(page.locator('.toolbar [data-tool="hand"]')).toHaveCount(0);
    expect(Math.abs(sel.y - note.y)).toBeLessThanOrEqual(2);
    expect(note.x).toBeGreaterThan(sel.x + sel.width);
    // Undo/Redo unten links, Zoom unten rechts.
    const undo = await box(page, '.bottomleft [data-undo]');
    const redo = await box(page, '.bottomleft [data-redo]');
    expect(undo.y + undo.height).toBeGreaterThan(900 - 90);
    expect(redo.x).toBeGreaterThan(undo.x);
    const zoom = await box(page, '.zoombar');
    expect(Math.abs(zoom.x + zoom.width - (1440 - 28))).toBeLessThanOrEqual(2);
    expect(Math.abs(zoom.y + zoom.height - (900 - 22))).toBeLessThanOrEqual(2);
  });

  test('then_logo_wordmark_and_share_button_match_the_design', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('tafel.scheme', 'Klassisch'));
    await open(page);
    const logo = await box(page, '.topleft .logo');
    expect(Math.abs(logo.width - 33)).toBeLessThanOrEqual(1);
    expect(Math.abs(logo.height - 33)).toBeLessThanOrEqual(1);
    await expect(page.locator('.topleft .logo')).toHaveCSS('background-color', 'rgba(60, 141, 182, 0.15)');
    await expect(page.locator('.topleft .logo svg')).toHaveCSS('stroke', 'rgb(28, 48, 63)');
    await expect(page.locator('.topleft .wordmark')).toHaveText('tafel');
    const wordmarkSize = await page.evaluate(() => getComputedStyle(document.querySelector('.topleft .wordmark')!).fontSize);
    expect(wordmarkSize).toBe('24px');
    const share = page.locator('[data-share]');
    await expect(share).toHaveCSS('background-color', 'rgba(60, 141, 182, 0.15)');
    await expect(share).toHaveCSS('color', 'rgb(28, 48, 63)');
    await share.hover();
    await expect(share).toHaveCSS('background-color', 'rgba(60, 141, 182, 0.22)');
    await expect(page.locator('[data-share]')).toContainText('Teilen');
    await expect(page.locator('[data-share] svg')).toHaveCount(1);
    await expect(page.locator('[data-timer]')).toBeVisible();
    await expect(page.locator('[data-comments]')).toBeVisible();
  });

  test('then_startup_templates_have_visible_button_edges_and_keyboard_focus', async ({ page }) => {
    await open(page);
    const button = page.getByRole('button', { name: 'Retrospektive' });
    await expect(button).toHaveCSS('border-top-style', 'solid');
    await expect(button).toHaveCSS('border-top-width', '1px');
    const btnBox = await button.boundingBox();
    expect(btnBox, 'template button box').not.toBeNull();
    expect(btnBox!.height).toBeGreaterThanOrEqual(44);
    await expect(button.locator('svg')).toHaveAttribute('aria-hidden', 'true');
    const restShadow = await button.evaluate(el => getComputedStyle(el).boxShadow);
    await button.focus();
    await expect(button).toBeFocused();
    await expect(button).not.toHaveCSS('box-shadow', restShadow);
    await page.keyboard.press('Enter');
    await expect(page.locator('.empty-hint')).toBeHidden();
  });

  test('then_empty_board_shows_distinct_template_previews_without_the_shortcut_row', async ({ page }) => {
    await open(page);
    await expect(page.locator('.empty-hint .keys')).toHaveCount(0);
    await expect(page.locator('.empty-hint kbd')).toHaveCount(0);
    await expect(page.locator('.empty-hint')).toContainText('Doppelklick legt eine Notiz an');
    const buttons = page.locator('.empty-hint .templates button');
    await expect(buttons).toHaveCount(4);
    const names = (await buttons.allInnerTexts()).map(t => t.trim());
    expect(names).toEqual(['Retrospektive', 'Kanban', 'Brainstorming', 'SWOT-Analyse']);
    const previews = await page.$$eval('.empty-hint .templates svg', els => els.map(e => ({ html: e.innerHTML, vb: e.getAttribute('viewBox') })));
    expect(previews).toHaveLength(4);
    expect(new Set(previews.map(p => p.html)).size).toBe(4);
    expect(previews.map(p => p.vb)).toEqual(['0 0 48 28', '0 0 48 28', '0 0 48 28', '0 0 48 28']);
    for (const button of await buttons.all()) {
      const svg = button.locator('svg');
      await expect(svg).toHaveAttribute('aria-hidden', 'true');
      await expect(svg).toBeVisible();
      const b = await button.boundingBox();
      const s = await svg.boundingBox();
      expect(b!.height).toBeGreaterThanOrEqual(44);
      expect(s!.width).toBeGreaterThan(s!.height);
    }
    // Der Doppelklick-Hinweis bleibt wirksam: Doppelklick legt eine Notiz an.
    await createNote(page, 320, 650, 'Hinweis');
    expect(await byType(page, 'note')).toHaveLength(1);
    await expect(page.locator('.empty-hint')).toBeHidden();
  });

  test('then_toolbar_connector_glyphs_are_distinct_with_a_straight_terminal_curve', async ({ page }) => {
    await open(page);
    const lineBtn = page.locator('.toolbar [data-tool="line"]');
    const shaft = await lineBtn.locator('svg path').first().getAttribute('d');
    const head = await lineBtn.locator('svg path').nth(1).getAttribute('d');
    // Kurve: Kurve mit geradem Endstück (V5) und separater, symmetrischer Pfeilspitze zur Senkrechten.
    expect(shaft).toMatch(/V5$/);
    expect(head).toBe('M11 9l4-4 4 4');
    const defaultIcon = await lineBtn.locator('svg').innerHTML();
    await lineBtn.click();
    const opt = (name: string) => page.locator(`.flyout button[aria-label="${name}"]`);
    const icons: Record<string, string> = {};
    for (const name of ['Gerade', 'Rechtwinklig', 'Kurve']) icons[name] = await opt(name).locator('svg').innerHTML();
    expect(new Set(Object.values(icons)).size).toBe(3);
    expect(icons['Kurve']).toBe(defaultIcon);
    await opt('Gerade').click();
    await expect(opt('Gerade')).toBeHidden();
    await expect(lineBtn).toHaveAttribute('aria-pressed', 'true');
    expect(await lineBtn.locator('svg').innerHTML()).toBe(icons['Gerade']);
    await lineBtn.click();
    await opt('Rechtwinklig').click();
    expect(await lineBtn.locator('svg').innerHTML()).toBe(icons['Rechtwinklig']);
    await lineBtn.click();
    await opt('Kurve').click();
    expect(await lineBtn.locator('svg').innerHTML()).toBe(defaultIcon);
  });

  test('then_all_tools_are_reachable_and_the_active_tool_has_a_soft_tint', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('tafel.scheme', 'Klassisch'));
    await open(page);
    for (const tool of ['select', 'note', 'text', 'shape', 'line', 'pen', 'frame']) {
      await expect(page.locator(`.toolbar [data-tool="${tool}"]`)).toBeVisible();
    }
    await expect(page.locator('.toolbar [data-id="more-tools"]')).toBeVisible();
    const note = page.locator('.toolbar [data-tool="note"]');
    await note.click();
    await expect(note).toHaveAttribute('aria-pressed', 'true');
    await expect(note).toHaveCSS('background-color', 'rgba(60, 141, 182, 0.22)');
    await page.mouse.move(640, 200);
    await expect(note).toHaveCSS('background-color', 'rgba(60, 141, 182, 0.15)');
    // Der Rest hängt hinter „Mehr“: Vorlagen, Kommentar, Sticker, Bild.
    await page.locator('.toolbar [data-id="more-tools"]').click();
    await expect(page.locator('.more-fly [data-tool="comment"]')).toBeVisible();
    await expect(page.locator('.more-fly [data-id="templates"]')).toBeVisible();
    await expect(page.locator('.more-fly [data-tool="stamp"]')).toBeVisible();
    await expect(page.locator('.more-fly [data-id="image"]')).toBeVisible();
    await page.locator('.more-fly [data-tool="comment"]').click();
    await expect(page.locator('.toolbar [data-tool="comment"]')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await page.locator('.toolbar [data-id="more-tools"]').click();
    await page.locator('.more-fly [data-id="templates"]').click();
    await expect(page.locator('.templates-fly .menu-item').first()).toBeVisible();
    await page.keyboard.press('Escape');
  });

  test('then_a_long_board_name_does_not_overlap_the_toolbar', async ({ page }) => {
    await open(page);
    await page.locator('.board-name').fill('Ein wirklich sehr langer Boardname für eine lange Sitzung');
    const left = await box(page, '.topleft');
    const mid = await box(page, '.toolbar');
    const right = await box(page, '.topright');
    expect(disjoint(left, mid)).toBe(true);
    expect(disjoint(mid, right)).toBe(true);
  });

  test('then_intermediate_widths_keep_the_islands_apart', async ({ page }) => {
    await open(page);
    await page.locator('.board-name').fill('Eine sehr lange Überschrift für das Board');
    for (const width of [1280, 1160, 1000, 761, 720, 641]) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForTimeout(150);
      const left = await box(page, '.topleft');
      const mid = await box(page, '.toolbar');
      const right = await box(page, '.topright');
      expect(disjoint(left, mid), `width ${width}`).toBe(true);
      expect(disjoint(mid, right), `width ${width}`).toBe(true);
      expect(disjoint(left, right), `width ${width}`).toBe(true);
    }
  });

  test('then_the_classic_theme_tokens_match_the_design', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('tafel.scheme', 'Klassisch'));
    await open(page);
    const tokens = await page.evaluate(() => {
      const cs = getComputedStyle(document.documentElement);
      const get = (n: string) => cs.getPropertyValue(n).trim().toLowerCase();
      return {
        canvas: get('--canvas'), dot: get('--canvas-dot'), text: get('--text'),
        display: get('--font-display'), radiusNote: get('--radius-note'),
        selection: get('--selection'), noteGreen: get('--note-green'),
        notePink: get('--note-pink'), noteBlue: get('--note-blue'), noteText: get('--note-text'),
      };
    });
    await page.locator('.toolbar [data-tool="note"]').click();
    const colors = page.locator('[aria-label="Notizfarbe"] .swatch i');
    await expect(colors).toHaveCount(10);
    expect(await colors.evaluateAll(els => els.map(el => getComputedStyle(el).backgroundColor))).toEqual([
      'rgb(246, 238, 140)', 'rgb(238, 209, 166)', 'rgb(241, 167, 190)', 'rgb(196, 221, 245)', 'rgb(93, 187, 230)',
      'rgb(200, 183, 100)', 'rgb(220, 223, 156)', 'rgb(87, 190, 168)', 'rgb(139, 221, 222)', 'rgb(219, 229, 235)',
    ]);
    expect(tokens.canvas).toContain('#f0f8fd');
    expect(tokens.dot).toContain('#cedbe3');
    expect(tokens.text).toContain('#1c303f');
    expect(tokens.display).toContain('georgia');
    expect(tokens.radiusNote).toBe('4px');
    expect(tokens.selection).toContain('#3c8db6');
    expect(tokens.noteGreen).toContain('#57bea8');
    expect(tokens.notePink).toContain('#f1a7be');
    expect(tokens.noteBlue).toContain('#5dbbe6');
    expect(tokens.noteText).toContain('#1c303f');
  });
});

test.describe('Design_When_selecting_on_a_wide_desktop', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('then_the_context_bar_sits_centred_near_the_bottom', async ({ page }) => {
    await open(page);
    await createNote(page, 720, 450, 'Auswahl');
    const [n] = await byType(page, 'note');
    const c = await center(page, n);
    await page.mouse.click(c.x, c.y);
    await expect(page.locator('.ctx')).toBeVisible();
    const bar = await box(page, '.ctx');
    expect(Math.abs(bar.y + bar.height - (900 - 60))).toBeLessThanOrEqual(4);
    expect(Math.abs(bar.x + bar.width / 2 - 720)).toBeLessThanOrEqual(40);
    // Notiz-Chip in Schieferblau plus die vorhandenen Funktionen.
    await expect(page.locator('.ctx .ctx-type')).toContainText('Notiz');
    const chipColor = await page.evaluate(() => getComputedStyle(document.querySelector('.ctx .ctx-type')!).color);
    expect(chipColor).toBe('rgb(33, 99, 133)');
    await expect(page.locator('.ctx button[aria-label="Farbe"]')).toBeVisible();
    await expect(page.locator('.ctx button[aria-label="Schriftgröße"]')).toBeVisible();
    await expect(page.locator('.ctx button[aria-label="Ausrichtung"]')).toBeVisible();
    await expect(page.locator('.ctx button[aria-label="Kopieren"]')).toBeVisible();
    await expect(page.locator('.ctx button[aria-label="Löschen"]')).toBeVisible();
    await expect(page.locator('.ctx button[aria-label="Mehr"]')).toBeVisible();
    const top = await toScreen(page, n.x, n.y);
    const bottom = await toScreen(page, n.x + n.w, n.y + n.h);
    expect(disjoint(bar, { x: top.x, y: top.y, width: bottom.x - top.x, height: bottom.y - top.y })).toBe(true);
  });

  test('then_the_context_bar_stays_in_view_after_resizing', async ({ page }) => {
    await open(page);
    await createNote(page, 720, 450, 'Auswahl');
    await page.mouse.click(720, 450);
    await expect(page.locator('.ctx')).toBeVisible();
    for (const width of [900, 390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await expect.poll(async () => {
        const bar = await box(page, '.ctx');
        return Math.abs(bar.x + bar.width / 2 - width / 2);
      }).toBeLessThan(2);
      const bar = await box(page, '.ctx');
      expect(disjoint(bar, await box(page, '.bottomleft'))).toBe(true);
      expect(disjoint(bar, await box(page, '.zoombar'))).toBe(true);
    }
  });

  test('then_a_short_desktop_keeps_the_canvas_above_the_bottom_controls_clickable', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page);
    await createNote(page, 640, 400, 'Auswahl');
    await page.mouse.click(640, 400);
    await expect(page.locator('.ctx')).toBeVisible();
    await page.mouse.click(640, 700);
    await expect(page.locator('.ctx')).toBeHidden();
  });

  test('then_the_context_bar_moves_when_it_would_cover_the_selection', async ({ page }) => {
    await open(page);
    await createNote(page, 720, 800, 'Unten');
    const [n] = await byType(page, 'note');
    const c = await center(page, n);
    await page.mouse.click(c.x, c.y);
    await expect(page.locator('.ctx')).toBeVisible();
    const bar = await box(page, '.ctx');
    const top = await toScreen(page, n.x, n.y);
    const bottom = await toScreen(page, n.x + n.w, n.y + n.h);
    expect(disjoint(bar, { x: top.x, y: top.y, width: bottom.x - top.x, height: bottom.y - top.y })).toBe(true);
    expect(bar.x).toBeGreaterThanOrEqual(0);
    expect(bar.x + bar.width).toBeLessThanOrEqual(1440);
    expect(bar.y).toBeGreaterThanOrEqual(0);
    expect(bar.y + bar.height).toBeLessThanOrEqual(900);
  });
});

test('Tooltip_When_moving_across_a_tool_icon_then_the_hint_stays_visible', async ({ page }) => {
  await open(page);
  const tool = page.locator('.toolbar [data-tool="note"]');
  const tip = page.getByRole('tooltip');
  await tool.hover({ position: { x: 4, y: 18 } });
  await expect(tip).toHaveClass(/show/);
  const changes = await tip.evaluateHandle(el => {
    const observer = new MutationObserver(records => count += records.length);
    let count = 0;
    observer.observe(el, { attributes: true, attributeFilter: ['class'], childList: true });
    return () => { observer.disconnect(); return count; };
  });
  const r = await box(page, '.toolbar [data-tool="note"]');
  await page.mouse.move(r.x + r.width - 4, r.y + r.height / 2, { steps: 18 });
  expect(await changes.evaluate(read => read())).toBe(0);
  await page.locator('.toolbar [data-tool="text"]').hover();
  await expect(tip).toContainText('Text');
  await page.mouse.move(20, 200);
  await expect(tip).not.toHaveClass(/show/);
});
