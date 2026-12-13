import { describe, expect, it } from 'vitest';
import {
  anchorPoint,
  distToPoly,
  edgeAnchor,
  flattenCurve,
  linePoints,
  pointInPolygon,
  polyOf,
  resolveEnds,
  shapePolygon,
} from '../../src/model/geom';
import type { Obj, Shape } from '../../src/model/types';

const note = (id: string, x: number, y: number): Obj => ({
  id, type: 'note', x, y, w: 140, h: 120, z: 1, color: 'yellow', text: '', fontSize: 0, align: 'center',
});
const shape = (id: string, x: number, y: number, kind: Shape['kind']): Shape => ({
  id, type: 'shape', x, y, w: 140, h: 120, kind, z: 1,
  fill: 'white', stroke: 'dark', strokeWidth: 1, text: '', fontSize: 0,
});

/** Dense samples along a flattened path (segments between consecutive points). */
function samples(pts: number[]): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 2; i < pts.length; i += 2) {
    for (let s = 0; s <= 20; s++) {
      const t = s / 20;
      out.push([pts[i - 2] + t * (pts[i] - pts[i - 2]), pts[i - 1] + t * (pts[i + 1] - pts[i - 1])]);
    }
  }
  return out;
}

describe('Audit_C6_Curve_When_docking_diagonally_on_an_ellipse', () => {
  it('then_the_curve_stays_outside_the_ellipse_and_keeps_its_endpoints', () => {
    const a = note('a', 300, 310);
    const b = shape('b', 590, 310, 'ellipse');
    const get = (id: string) => (id === 'a' ? a : b);
    const anchor = edgeAnchor(b, { x: 709.5, y: 327.6 }, 6)!;
    const line = {
      from: { id: 'a', x: 440, y: 310, ax: 1, ay: 0 },
      to: { id: 'b', x: 709.5, y: 327.6, ...anchor },
      style: 'curve' as const,
    };
    const raw = linePoints(line, get);
    expect(raw.length).toBeGreaterThanOrEqual(8);
    expect(raw.length % 6).toBe(2);
    const flat = flattenCurve(raw, 48);
    const inside = flat.filter((_, i) => i % 2 === 0).some((x, k) => {
      const y = flat[k * 2 + 1];
      return ((x - 660) / 70) ** 2 + ((y - 370) / 60) ** 2 < 1 - 1e-9;
    });
    expect(inside).toBe(false);
    const ends = resolveEnds(line, get);
    const pts = polyOf(line, get);
    expect([pts[0], pts[1]]).toEqual([ends.a.x, ends.a.y]);
    expect([pts.at(-2), pts.at(-1)]).toEqual([ends.b.x, ends.b.y]);
  });

  it('then_the_reversed_curve_also_stays_outside_the_ellipse', () => {
    const a = note('a', 300, 310);
    const b = shape('b', 590, 310, 'ellipse');
    const get = (id: string) => (id === 'a' ? a : b);
    const anchor = edgeAnchor(b, { x: 709.5, y: 327.6 }, 6)!;
    const line = {
      from: { id: 'b', x: 709.5, y: 327.6, ...anchor },
      to: { id: 'a', x: 440, y: 310, ax: 1, ay: 0 },
      style: 'curve' as const,
    };
    const flat = flattenCurve(linePoints(line, get), 48);
    const inside = samples(flat).some(([x, y]) => ((x - 660) / 70) ** 2 + ((y - 370) / 60) ** 2 < 1 - 1e-9);
    expect(inside).toBe(false);
  });

  it('then_a_clear_facing_curve_keeps_the_direct_cubic', () => {
    const a = note('a', 300, 310);
    const b = note('b', 590, 310);
    const get = (id: string) => (id === 'a' ? a : b);
    const line = {
      from: { id: 'a', x: 440, y: 370, ax: 1, ay: 0.5 },
      to: { id: 'b', x: 590, y: 370, ax: 0, ay: 0.5 },
      style: 'curve' as const,
    };
    expect(linePoints(line, get)).toEqual([446, 370, 515, 370, 515, 370, 584, 370]);
  });
});

describe('Audit_M2_Star_When_a_historical_box_anchor_hits_the_notch', () => {
  it('then_the_resolved_end_stays_outside_the_star_and_the_elbow_avoids_it', () => {
    const a = note('a', 300, 310);
    const b = shape('b', 710, 530, 'star');
    const get = (id: string) => (id === 'a' ? a : b);
    const line = {
      from: { id: 'a', x: 370, y: 310, ax: 0.5, ay: 0 },
      to: { id: 'b', x: 850, y: 620, ax: 1, ay: 0.75 },
      style: 'elbow' as const,
    };
    const poly = shapePolygon('star', 140, 120)!;
    const contour = anchorPoint(b, { ax: 1, ay: 0.75 });
    const ends = resolveEnds(line, get);
    const pts = polyOf(line, get);
    expect(distToPoly(contour.x, contour.y, [...poly, poly[0], poly[1]], b.x, b.y)).toBeLessThan(1e-6);
    expect(pointInPolygon(ends.b.x - b.x, ends.b.y - b.y, poly)).toBe(false);
    expect([pts[0], pts[1]]).toEqual([ends.a.x, ends.a.y]);
    expect([pts.at(-2), pts.at(-1)]).toEqual([ends.b.x, ends.b.y]);
    const crossing = samples(pts).some(([x, y]) => pointInPolygon(x - b.x, y - b.y, poly));
    expect(crossing).toBe(false);
  });

  it('then_every_historical_box_anchor_resolves_outside_the_star', () => {
    const dirs: Array<[number, number]> = [
      [.5, 0], [1, .5], [.5, 1], [0, .5], [.5, .5],
      [0, 0], [1, 0], [1, 1], [0, 1],
      [.25, 0], [.75, 0], [1, .25], [1, .75], [.25, 1], [.75, 1], [0, .25], [0, .75],
    ];
    for (const kind of ['star', 'arrow'] as const) {
      const star = shape('s', 710, 530, kind);
      const other = note('n', 300, 310);
      const get = (id: string) => (id === 's' ? star : other);
      const shapePoly = shapePolygon(kind, 140, 120)!;
      for (const [ax, ay] of dirs) {
        const atStar = { id: 's', x: 710 + ax * 140, y: 530 + ay * 120, ax, ay };
        const atNote = { id: 'n', x: 370, y: 370, ax: 0.5, ay: 0.5 };
        const asTarget = resolveEnds({ from: atNote, to: atStar }, get).b;
        const asSource = resolveEnds({ from: atStar, to: atNote }, get).a;
        expect(pointInPolygon(asTarget.x - star.x, asTarget.y - star.y, shapePoly), `${kind} target ${ax},${ay}`).toBe(false);
        expect(pointInPolygon(asSource.x - star.x, asSource.y - star.y, shapePoly), `${kind} source ${ax},${ay}`).toBe(false);
      }
    }
  });
});

it('Routing_When_a_star_is_stretched_then_the_exit_clears_the_next_lobe', () => {
  const a = { ...note('a', 300, 310), w: 190, h: 78 };
  const b = { ...shape('b', 655, 205, 'star'), w: 98, h: 170 };
  const polygon = shapePolygon('star', b.w, b.h)!;
  const path = polyOf({ from: { id: 'a', x: 395, y: 310, ax: .5, ay: 0 },
    to: { id: 'b', x: 679.5, y: 375, ax: .25, ay: 1 }, style: 'elbow' }, id => id === 'a' ? a : b);
  expect(samples(path).some(([x, y]) => pointInPolygon(x - b.x, y - b.y, polygon))).toBe(false);
});

it('Routing_When_a_triangle_is_close_then_the_turn_stays_in_the_gap', () => {
  const a = note('a', 300, 310);
  const b = shape('b', 451, 310, 'triangle');
  const polygon = shapePolygon('triangle', b.w, b.h)!;
  const path = polyOf({ from: { id: 'a', x: 370, y: 430, ax: .5, ay: 1 },
    to: { id: 'b', x: 451, y: 370, ax: 0, ay: .5 }, style: 'elbow' }, id => id === 'a' ? a : b);
  expect(samples(path).some(([x, y]) => pointInPolygon(x - b.x, y - b.y, polygon))).toBe(false);
});

it('Routing_When_opposite_exits_face_away_then_the_detour_clears_both_boxes', () => {
  const a = { ...shape('a', 300, 310, 'ellipse'), w: 190, h: 78 };
  const b = { ...shape('b', 655, 205, 'arrow'), w: 98, h: 170 };
  const path = polyOf({ from: { id: 'a', x: 300, y: 329.5, ax: 0, ay: .25 },
    to: { id: 'b', x: 655, y: 332.5, ax: 0, ay: .75 }, style: 'elbow' }, id => id === 'a' ? a : b);
  expect(samples(path).some(([x, y]) => ((x - 395) / 95) ** 2 + ((y - 349) / 39) ** 2 < 1)).toBe(false);
});

it('Routing_When_boxes_overlap_then_an_exposed_pin_can_turn_before_the_triangle', () => {
  const a = note('a', 300, 310);
  const b = shape('b', 390, 380, 'triangle');
  const polygon = shapePolygon('triangle', b.w, b.h)!;
  for (const style of ['straight', 'elbow', 'curve'] as const) {
    const path = polyOf({ from: { id: 'a', x: 440, y: 400, ax: 1, ay: .75 },
      to: { id: 'b', x: 460, y: 380, ax: .5, ay: 0 }, style }, id => id === 'a' ? a : b);
    expect(samples(path).some(([x, y]) => pointInPolygon(x - b.x, y - b.y, polygon))).toBe(false);
  }
});

it('Routing_When_a_star_blocks_the_middle_then_the_route_uses_the_outer_lanes', () => {
  const a = note('a', 300, 310);
  const b = shape('b', 390, 380, 'star');
  const polygon = shapePolygon('star', b.w, b.h)!;
  const path = polyOf({ from: { id: 'a', x: 440, y: 400, ax: 1, ay: .75 },
    to: { id: 'b', x: 425, y: 500, ax: .25, ay: 1 }, style: 'elbow' }, id => id === 'a' ? a : b);
  expect(samples(path).some(([x, y]) => pointInPolygon(x - b.x, y - b.y, polygon))).toBe(false);
});

it('Routing_When_an_exposed_pin_is_between_two_slopes_then_the_path_bends_around_them', () => {
  const a = shape('a', 300, 310, 'ellipse');
  const b = shape('b', 390, 380, 'triangle');
  const polygon = shapePolygon('triangle', b.w, b.h)!;
  const path = polyOf({ from: { id: 'a', x: 370, y: 310, ax: .5, ay: 0 },
    to: { id: 'b', x: 390, y: 380, ax: 0, ay: 0 }, style: 'elbow' }, id => id === 'a' ? a : b);
  expect(samples(path).some(([x, y]) => ((x - 370) / 70) ** 2 + ((y - 370) / 60) ** 2 < 1 || pointInPolygon(x - b.x, y - b.y, polygon))).toBe(false);
});

it('Routing_When_the_opening_is_narrow_then_the_path_steps_out_along_the_contour', () => {
  const a = shape('a', 300, 310, 'arrow');
  const b = shape('b', 390, 380, 'hexagon');
  const path = polyOf({ from: { id: 'a', x: 405, y: 430, ax: .75, ay: 1 },
    to: { id: 'b', x: 460, y: 380, ax: .5, ay: 0 }, style: 'elbow' }, id => id === 'a' ? a : b);
  for (const o of [a, b]) {
    const poly = shapePolygon(o.kind, o.w, o.h)!;
    expect(samples(path).some(([x, y]) => pointInPolygon(x - o.x, y - o.y, poly))).toBe(false);
  }
});

it('Retro_When_moving_past_manual_bends_then_the_connector_does_not_cross_itself', () => {
  const a = { ...note('a', 1018, 160), w: 154, h: 156 };
  const b = { ...note('b', 838, 545), w: 156, h: 156 };
  const get = (id: string) => id === 'a' ? a : b;
  const from = { id: 'a', x: 1095, y: 316, ax: .5, ay: 1 };
  const to = { id: 'b', x: 838, y: 623, ax: 0, ay: .5 };
  const bends = [167, 610, 460, 610, 460, 468];
  for (const style of ['straight', 'elbow'] as const) {
    for (const reversed of [false, true]) {
      const line = reversed ? { from: to, to: from, style, waypoints: [460, 468, 460, 610, 167, 610] }
        : { from, to, style, waypoints: [...bends] };
      const path = polyOf(line, get);
      expect(Math.min(...path.filter((_, i) => i % 2 === 0))).toBeGreaterThan(700);
      expect(line.waypoints).toHaveLength(6);
    }
  }
});
