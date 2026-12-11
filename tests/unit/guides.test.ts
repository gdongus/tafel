import { describe, expect, it } from 'vitest';
import { gaps, Guides } from '../../src/board/guides';

describe('Guides_When_snapping', () => {
  const snap = { v: [{ x: 10, y0: 0, y1: 100 }], h: [] };

  it('then_motion_along_the_axis_and_reentry_preserve_opacity', () => {
    const guides = new Guides();
    function sample(now: number) {
      let opacity = 0;
      const animating = guides.draw(now, false, (_, alpha) => { opacity = alpha; });
      return [opacity, animating];
    }
    guides.update(0, snap);
    guides.update(30, { v: [{ x: 10, y0: 0, y1: 150 }], h: [] });
    expect(sample(45)).toEqual([0.5, true]);
    expect(sample(90)).toEqual([1, false]);
    guides.update(100);
    expect(sample(165)).toEqual([0.5, true]);
    guides.update(165, snap);
    expect(sample(165)).toEqual([0.5, true]);
    guides.update(210);
    expect(sample(340)).toEqual([0, false]);
  });

  it('then_reduced_motion_needs_no_animation_frames', () => {
    const guides = new Guides();
    const seen: number[] = [];
    guides.update(0, snap);
    expect(guides.draw(0, true, (_, alpha) => seen.push(alpha))).toBe(false);
    guides.update(10);
    expect(guides.draw(10, true, (_, alpha) => seen.push(alpha))).toBe(false);
    expect(seen).toEqual([1]);
  });

  it('then_vertical_guides_skip_edges_and_overlapping_objects', () => {
    const line = { vertical: true, at: 10, start: 0, end: 100 };
    expect(gaps(line, [
      { x: 10, y: 80, w: 20, h: 20 },
      { x: 0, y: 0, w: 10, h: 20 },
      { x: 0, y: 40, w: 20, h: 15 },
      { x: 0, y: 50, w: 20, h: 10 },
    ], 4)).toEqual([[24, 36], [64, 76]]);
  });
});
