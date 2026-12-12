import { expect, it } from 'vitest';
import { isHex, parseColor } from '../../src/board/theme';

it('keeps the original RGB channels even for transparent colors', () => {
  expect(parseColor('#12aB3400')).toEqual({ color: 0x12ab34, alpha: 0 });
  expect(parseColor('#12345601')).toEqual({ color: 0x123456, alpha: 1 / 255 });
  expect(parseColor('#123456')).toEqual({ color: 0x123456, alpha: 1 });
});

it('only treats complete six or eight digit literals as custom colors', () => {
  for (const value of ['#123', '#1234567', '#123456789', '#xyzxyz', '#123456;', 'yellow']) {
    expect(isHex(value)).toBe(false);
  }
});
