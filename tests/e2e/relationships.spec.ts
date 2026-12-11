import { writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { byType, lineEnds, objects, open, type Obj } from './helpers';

interface End {
  id?: string;
  x: number;
  y: number;
}

function endOf(o: Obj, which: 'from' | 'to'): End {
  return o[which] as End;
}

function noteByText(list: Obj[], text: string): Obj {
  const n = list.find(o => o.type === 'note' && o.text === text);
  if (!n) throw new Error(`Notiz fehlt: ${text}`);
  return n;
}

/** Linien der Datei sind an ihrem `from.x` zu erkennen (100 = gebunden, 900 = baumelnd). */
function lineByFromX(list: Obj[], x: number): Obj {
  const l = list.find(o => o.type === 'line' && endOf(o, 'from').x === x);
  if (!l) throw new Error(`Linie fehlt: from.x=${x}`);
  return l;
}

async function importViaDialog(page: Page, path: string): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await page.evaluate(() => (window as unknown as { tafel: { ctx: { run(id: string): void } } }).tafel.ctx.run('file.open'));
  await (await chooser).setFiles(path);
}

/** JSON-Objektliste ohne Yjs-Stand; die Linien stehen vor den Notizen, auf die sie zeigen. */
function relationsFile(): string {
  const path = test.info().outputPath('beziehungen.json');
  writeFileSync(path, JSON.stringify({
    format: 'tafel', version: 1, name: 'Beziehungen',
    objects: [
      {
        id: 'linie', type: 'line', x: 0, y: 0, w: 0, h: 0, z: 4, style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2,
        from: { id: 'alpha', x: 100, y: 180 }, to: { id: 'beta', x: 400, y: 180 },
      },
      {
        id: 'lose', type: 'line', x: 0, y: 0, w: 0, h: 0, z: 5, style: 'straight', startCap: 'none', endCap: 'none', color: 'dark', width: 2,
        from: { id: 'geist', x: 900, y: 900 }, to: { id: 'alpha', x: 120, y: 200 },
      },
      {
        id: 'alpha', type: 'note', x: 40, y: 100, w: 200, h: 160, z: 1, color: 'yellow', text: 'Alpha', fontSize: 16, align: 'center',
        group: 'gruppe-1', locked: true, votes: ['waehler-1'],
      },
      {
        id: 'beta', type: 'note', x: 340, y: 100, w: 200, h: 160, z: 2, color: 'pink', text: 'Beta', fontSize: 16, align: 'center', group: 'gruppe-1',
      },
      {
        id: 'gamma', type: 'note', x: 640, y: 100, w: 200, h: 160, z: 3, color: 'blue', text: 'Gamma', fontSize: 16, align: 'center', group: 'gruppe-2',
      },
    ],
  }));
  return path;
}

async function noteTexts(page: Page): Promise<string[]> {
  return (await byType(page, 'note')).map(n => String(n.text)).sort();
}

/** Fremde Datei als eigenes Board öffnen; erst nach dem Reload wird gelesen. */
async function importAsOwnBoard(page: Page, path: string): Promise<void> {
  await open(page, { local: false });
  const before = await page.evaluate(() => location.hash);
  // Der Hashwechsel löst location.reload() aus (src/main.ts): Das alte
  // window.tafel existiert bis dahin noch und darf nicht gelesen werden.
  // Den load-Promise vor dem Klick registrieren, damit er nicht verpasst wird.
  const reloaded = page.waitForEvent('load');
  await importViaDialog(page, path);
  await page.locator('.dialog', { hasText: 'Datei öffnen' }).locator('button', { hasText: 'Als eigenes Board öffnen' }).click();
  await reloaded;
  await page.waitForFunction(b => location.hash !== b, before);
  await page.waitForFunction(() => (window as unknown as { tafel?: unknown }).tafel);
  await expect.poll(() => noteTexts(page)).toEqual(['Alpha', 'Beta', 'Gamma']);
}

test.describe('JsonImport_When_importing_a_json_object_list', () => {
  test('then_lines_follow_the_new_targets_even_when_the_line_comes_first', async ({ page }) => {
    await importAsOwnBoard(page, relationsFile());

    const list = await objects(page);
    const alpha = noteByText(list, 'Alpha');
    const beta = noteByText(list, 'Beta');
    const gamma = noteByText(list, 'Gamma');
    // Neue Kennungen statt der Datei-Ids, Gruppen frisch vergeben, Sperre und Stimme erhalten.
    expect(alpha.id).not.toBe('alpha');
    expect(beta.id).not.toBe('beta');
    expect(gamma.id).not.toBe('gamma');
    expect(alpha.group).toBeTruthy();
    expect(alpha.group).toBe(beta.group);
    expect(alpha.group).not.toBe('gruppe-1');
    expect(gamma.group).toBeTruthy();
    expect(gamma.group).not.toBe(alpha.group);
    expect(gamma.group).not.toBe('gruppe-2');
    expect(alpha.locked).toBe(true);
    expect(alpha.votes).toEqual(['waehler-1']);

    const line = lineByFromX(list, 100);
    expect(line.id).not.toBe('linie');
    expect(endOf(line, 'from').id).toBe(alpha.id);
    expect(endOf(line, 'to').id).toBe(beta.id);

    // Beta um ein kleines horizontales Delta verschieben (die Seite bleibt
    // gleich): Das gebundene Ende wandert um dasselbe Delta mit, das andere bleibt.
    const dx = 10;
    const beforeEnds = await lineEnds(page, line.id);
    await page.evaluate(({ id, x }: { id: string; x: number }) => {
      (window as unknown as { tafel: { board: { update(id: string, p: object): void } } }).tafel.board.update(id, { x });
    }, { id: beta.id, x: beta.x + dx });
    const afterEnds = await lineEnds(page, line.id);
    expect(afterEnds.b.x).toBeCloseTo(beforeEnds.b.x + dx, 1);
    expect(afterEnds.b.y).toBeCloseTo(beforeEnds.b.y, 1);
    expect(afterEnds.a.x).toBeCloseTo(beforeEnds.a.x, 1);
    expect(afterEnds.a.y).toBeCloseTo(beforeEnds.a.y, 1);
  });

  test('then_a_missing_target_stays_a_free_endpoint', async ({ page }) => {
    await importAsOwnBoard(page, relationsFile());

    const list = await objects(page);
    const alpha = noteByText(list, 'Alpha');
    const loose = lineByFromX(list, 900);
    expect(endOf(loose, 'from').id).toBeUndefined();
    expect(endOf(loose, 'from')).toMatchObject({ x: 900, y: 900 });
    expect(endOf(loose, 'to').id).toBe(alpha.id);
  });

  test('then_a_second_import_forms_its_own_groups_and_targets', async ({ page }) => {
    const path = relationsFile();
    await importAsOwnBoard(page, path);
    const first = await objects(page);
    const firstAlpha = noteByText(first, 'Alpha');
    const firstBeta = noteByText(first, 'Beta');
    const firstGamma = noteByText(first, 'Gamma');
    const firstIds = new Set(first.map(o => o.id));

    await importViaDialog(page, path);
    await page.locator('.dialog', { hasText: 'Datei öffnen' }).locator('button', { hasText: 'In dieses Board einfügen' }).click();
    await expect.poll(() => noteTexts(page)).toEqual(['Alpha', 'Alpha', 'Beta', 'Beta', 'Gamma', 'Gamma']);

    const all = await objects(page);
    const second = all.filter(o => !firstIds.has(o.id));
    expect(second).toHaveLength(5);
    const secondAlpha = noteByText(second, 'Alpha');
    const secondBeta = noteByText(second, 'Beta');
    const secondGamma = noteByText(second, 'Gamma');
    // Getrennte Gruppen je Import, Linien zeigen auf die Objekte ihres eigenen Imports.
    expect(secondAlpha.group).toBe(secondBeta.group);
    expect(secondAlpha.group).not.toBe(firstAlpha.group);
    expect(secondGamma.group).not.toBe(secondAlpha.group);
    expect(secondGamma.group).not.toBe(firstGamma.group);
    const secondLine = lineByFromX(second, 100);
    expect(endOf(secondLine, 'from').id).toBe(secondAlpha.id);
    expect(endOf(secondLine, 'to').id).toBe(secondBeta.id);
    const secondLoose = lineByFromX(second, 900);
    expect(endOf(secondLoose, 'from').id).toBeUndefined();
    expect(endOf(secondLoose, 'to').id).toBe(secondAlpha.id);
    // Der erste Import bleibt unverändert.
    const firstLine = lineByFromX(first, 100);
    expect(endOf(firstLine, 'from').id).toBe(firstAlpha.id);
    expect(endOf(firstLine, 'to').id).toBe(firstBeta.id);
  });
});
