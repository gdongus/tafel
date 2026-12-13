import { expect, test } from '@playwright/test';
import { byType, drag, open } from './helpers';

test('Flow_When_inserting_then_four_steps_are_connected_once', async ({ page }) => {
  await open(page);
  // Bound allocation even if the original infinite loop returns.
  await page.evaluate(() => {
    const { board } = window.tafel;
    const create = board.create.bind(board);
    let count = 0;
    board.create = (...args) => {
      if (++count > 7) throw Error('Too many template objects');
      return create(...args);
    };
  });
  const errors: Error[] = [];
  page.on('pageerror', e => errors.push(e));
  await page.locator('[data-menu]').click();
  await page.getByText('Vorlage einfügen').click();
  await page.locator('.templates-fly button', { hasText: 'Ablauf' }).click();
  const ids = (await byType(page, 'shape')).sort((a, b) => a.x - b.x).map(o => o.id);
  expect(errors).toEqual([]);
  expect(ids).toHaveLength(4);
  const lines = await byType(page, 'line');
  expect(lines).toHaveLength(3);
  for (let i = 0; i < 3; i++) expect(lines).toContainEqual(expect.objectContaining({ from: expect.objectContaining({ id: ids[i] }), to: expect.objectContaining({ id: ids[i + 1] }) }));
});

test('Frame_When_dragging_then_only_internal_bends_and_labels_move', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const { board, app } = window.tafel;
    app.setCam({ x: 0, y: 0, z: 1 });
    board.create({ type: 'frame', x: 300, y: 210, w: 500, h: 300, fill: 'white', title: 'Board' });
    const [a, b, c] = [350, 600, 1000].map(x => board.create({ type: 'note', x, y: 270, w: 100, h: 100, text: '', align: 'left', fontSize: 0, color: 'yellow' }));
    for (const id of [b, c]) board.create({ type: 'line', x: 0, y: 0, w: 0, h: 0, from: { id: a, x: 400, y: 370, ax: .5, ay: 1 },
      to: { id, x: 650, y: 370, ax: .5, ay: 1 }, style: 'elbow', color: 'dark', startCap: 'none', endCap: 'arrow', width: 2,
      waypoints: [400, 435, 650, 435], label: id === b ? 'internal' : 'external', labelAt: [525, 435] });
  });
  await drag(page, { x: 320, y: 192 }, { x: 430, y: 318 });
  const [frame] = await byType(page, 'frame');
  expect(frame).toMatchObject({ x: 410, y: 336 });
  const lines = await byType(page, 'line');
  expect(lines.find(l => l.label === 'internal')).toMatchObject({ waypoints: [510, 561, 760, 561], labelAt: [635, 561] });
  expect(lines.find(l => l.label === 'external')).toMatchObject({ waypoints: [400, 435, 650, 435], labelAt: [525, 435] });
});
