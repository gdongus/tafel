import { describe, expect, it } from 'vitest';
import { equalSpacing } from '../../src/model/equal-spacing';
import type { Rect } from '../../src/model/types';

const rect = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });

describe('EqualSpacing_When_moving_horizontally_between_neighbors', () => {
  it('then_delta_centers_the_moving_rect_with_equal_gaps', () => {
    const moving = rect(115, 0, 100, 100);
    const others = [rect(0, 0, 100, 100), rect(220, 0, 100, 100)];
    expect(equalSpacing(moving, others, 10, false)).toEqual({ delta: -5, before: 100, after: 220, at: 50 });
  });

  it('then_an_already_centered_rect_gives_zero_delta', () => {
    const moving = rect(110, 0, 100, 100);
    const others = [rect(0, 0, 100, 100), rect(220, 0, 100, 100)];
    expect(equalSpacing(moving, others, 10, false)).toEqual({ delta: 0, before: 100, after: 220, at: 50 });
  });

  it('then_the_nearest_neighbors_win_over_farther_ones_on_both_sides', () => {
    const moving = rect(205, 0, 100, 100);
    const others = [
      rect(0, 0, 100, 100),
      rect(90, 0, 100, 100),
      rect(400, 0, 100, 100),
      rect(50, 0, 100, 100),
      rect(310, 0, 100, 100),
      rect(360, 0, 100, 100),
    ];
    expect(equalSpacing(moving, others, 100, false)).toEqual({ delta: -5, before: 190, after: 310, at: 50 });
  });

  it('then_unrelated_rows_and_overlapping_rects_are_ignored', () => {
    const moving = rect(115, 0, 100, 100);
    const others = [
      rect(10, 200, 100, 100),
      rect(218, 200, 100, 100),
      rect(150, 0, 100, 100),
      rect(0, 0, 100, 100),
      rect(220, 0, 100, 100),
    ];
    expect(equalSpacing(moving, others, 10, false)).toEqual({ delta: -5, before: 100, after: 220, at: 50 });
  });

  it('then_at_is_the_midpoint_of_the_overlap_common_to_all_three', () => {
    const moving = rect(110, 0, 100, 100);
    const others = [rect(0, 10, 100, 100), rect(220, 30, 100, 100)];
    expect(equalSpacing(moving, others, 10, false)).toEqual({ delta: 0, before: 100, after: 220, at: 65 });
  });

  it('then_null_without_overlap_common_to_all_three', () => {
    const moving = rect(110, 50, 100, 100);
    const others = [rect(0, 0, 100, 100), rect(220, 100, 100, 100)];
    expect(equalSpacing(moving, others, 100, false)).toBeNull();
  });
});

describe('EqualSpacing_When_moving_vertically_between_neighbors', () => {
  it('then_delta_centers_the_moving_rect_with_equal_gaps', () => {
    const moving = rect(0, 115, 100, 100);
    const others = [
      rect(0, -200, 100, 100),
      rect(10, 0, 100, 100),
      rect(0, 400, 100, 100),
      rect(30, 220, 100, 100),
    ];
    expect(equalSpacing(moving, others, 10, true)).toEqual({ delta: -5, before: 100, after: 220, at: 65 });
  });
});

describe('EqualSpacing_When_no_equal_spacing_applies', () => {
  it('then_a_delta_on_the_threshold_still_applies_and_beyond_it_does_not', () => {
    const others = [rect(0, 0, 100, 100), rect(220, 0, 100, 100)];
    expect(equalSpacing(rect(115, 0, 100, 100), others, 5, false)?.delta).toBe(-5);
    expect(equalSpacing(rect(115, 0, 100, 100), others, 4, false)).toBeNull();
    expect(equalSpacing(rect(105, 0, 100, 100), others, 5, false)?.delta).toBe(5);
    expect(equalSpacing(rect(105, 0, 100, 100), others, 4, false)).toBeNull();
  });

  it('then_null_when_a_neighbor_is_absent', () => {
    const moving = rect(110, 0, 100, 100);
    expect(equalSpacing(moving, [], 10, false)).toBeNull();
    expect(equalSpacing(moving, [rect(0, 0, 100, 100)], 10, false)).toBeNull();
    expect(equalSpacing(moving, [rect(220, 0, 100, 100)], 10, false)).toBeNull();
    expect(equalSpacing(moving, [rect(110, 0, 100, 100)], 10, false)).toBeNull();
    expect(equalSpacing(rect(0, 110, 100, 100), [rect(0, 0, 100, 100)], 10, true)).toBeNull();
  });

  it('then_null_when_the_centered_gaps_would_not_be_positive', () => {
    const wedged = [rect(0, 0, 100, 100), rect(200, 0, 100, 100)];
    expect(equalSpacing(rect(100, 0, 100, 100), wedged, 100, false)).toBeNull();
    const wedgedVertical = [rect(0, 0, 100, 100), rect(0, 200, 100, 100)];
    expect(equalSpacing(rect(0, 100, 100, 100), wedgedVertical, 100, true)).toBeNull();
  });
});
