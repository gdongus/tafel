import { expect, it, vi } from 'vitest';
import type { Graphics } from 'pixi.js';
import { drawCap } from '../../src/board/renderer';

for (const atEnd of [false, true]) {
  for (const sign of [-1, 1]) {
    it(`orients the ${atEnd ? 'end' : 'start'} arrow past repeated points toward ${sign}`, () => {
      const g = { moveTo: vi.fn().mockReturnThis(), lineTo: vi.fn().mockReturnThis(), stroke: vi.fn() };
      drawCap(g as unknown as Graphics, [0, 0, 0, 0, sign * 80, 0, sign * 80, 0], atEnd, 'arrow', 2, 0);
      const tip = atEnd ? 80 * sign : 0;
      expect(Math.sign(g.moveTo.mock.calls[0][0] - tip)).toBe(atEnd ? -sign : sign);
    });
  }
}
it('keeps dots and omits directionless arrows on a collapsed path', () => {
  const g = { moveTo: vi.fn().mockReturnThis(), lineTo: vi.fn().mockReturnThis(), stroke: vi.fn(), circle: vi.fn().mockReturnThis(), fill: vi.fn() };
  for (const cap of ['dot', 'arrow'] as const) drawCap(g as unknown as Graphics, [4, 6, 4, 6], true, cap, 2, 0);
  expect(g.circle).toHaveBeenCalledOnce();
  expect(g.moveTo).not.toHaveBeenCalled();
});
