import { expect, it } from 'vitest';
import { anchorPoint, distToPoly, edgeAnchor, linePoints, pinEnds, polyOf, shapePolygon } from '../../src/model/geom';
import { SHAPE_KINDS, type Shape } from '../../src/model/types';

const shape = (x: number, y: number, kind: Shape['kind'] = 'rect'): Shape => ({
  id: 'shape', type: 'shape', x, y, w: 140, h: 120, kind, z: 1,
  fill: 'white', stroke: 'dark', strokeWidth: 1, text: '', fontSize: 0,
});
const from = { x: 0, y: 0, id: 'a', ax: 1, ay: .5 };
const to = { ...from, id: 'b', ax: .5, ay: 1 };
const sides = [
  { ax: 1, ay: .5, nx: 1, ny: 0 }, { ax: 0, ay: .5, nx: -1, ny: 0 },
  { ax: .5, ay: 1, nx: 0, ny: 1 }, { ax: .5, ay: 0, nx: 0, ny: -1 },
];

function crossesInterior(path: number[], boxes: Shape[]): boolean {
  const epsilon = 1e-7;
  for (let i = 2; i < path.length; i += 2) {
    for (let step = 0; step <= 20; step++) {
      const t = step / 20;
      const x = path[i - 2] + t * (path[i] - path[i - 2]);
      const y = path[i - 1] + t * (path[i + 1] - path[i - 1]);
      if (boxes.some(r => x > r.x + epsilon && x < r.x + r.w - epsilon &&
          y > r.y + epsilon && y < r.y + r.h - epsilon)) return true;
    }
  }
  return false;
}

for (const style of ['curve', 'elbow'] as const) {
  for (const [x, y] of [[300, 200], [-300, 0], [0, -300], [0, 300]]) {
    it(`${style} keeps right-to-bottom end directions after the target moves to ${x}/${y}`, () => {
      const boxes = [shape(0, 0), shape(x, y)];
      const p = polyOf({ from, to, style }, id => boxes[id === 'a' ? 0 : 1]);
      expect(p[2]).toBeGreaterThan(p[0]);
      expect(p.at(-3)!).toBeGreaterThan(p.at(-1)!);
      expect(crossesInterior(p, boxes)).toBe(false);
    });
  }

  it(`preserves all pairs of end normals in aligned, reversed and narrow layouts (${style})`, () => {
    const layouts = [
      [0, 0, 300, 0], [0, 0, -300, 0], [0, 0, 0, 300], [0, 0, 0, -300],
      [350, 400, 300, 0], [-250, -180, 300, 0], [0, 0, 145, 160],
      [0, 0, 154, 20], [0, 0, 20, 134], [0, 0, 154, 115], [0, 0, 150, 120],
    ];
    for (const source of sides) for (const target of sides) {
      const line = { style, from: { ...from, ...source }, to: { ...to, ...target } };
      for (const [sx, sy, tx, ty] of layouts) {
        const a = shape(sx, sy), b = shape(tx, ty);
        const p = polyOf(line, id => id === 'a' ? a : b);
        expect((p[2] - p[0]) * source.nx + (p[3] - p[1]) * source.ny).toBeGreaterThan(0);
        expect((p.at(-4)! - p.at(-2)!) * target.nx + (p.at(-3)! - p.at(-1)!) * target.ny).toBeGreaterThan(0);
        expect(crossesInterior(p, [a, b]), JSON.stringify({ source, target, sx, sy, tx, ty })).toBe(false);
      }
    }
  });

  it(`handles coincident objects and the twelve-unit gap deterministically (${style})`, () => {
    const line = { style, from, to: { ...to, ax: 0, ay: .5 } };
    const get = () => shape(0, 0);
    const overlap = polyOf(line, get);
    expect(overlap.every(Number.isFinite)).toBe(true);
    expect(polyOf(line, get)).toEqual(overlap);
    expect(polyOf(line, id => shape(id === 'a' ? 0 : 152, 0))).toEqual([146, 60, 146, 60]);
  });
}

it('attaches six units outside the triangle silhouette', () => {
  const line = { from: { ...from, ax: 0 }, to: { x: -100, y: 60 }, style: 'straight' as const };
  expect(linePoints(line, () => shape(0, 0, 'triangle'))[0]).toBe(29);
});

it('resolves every side handle on the drawn contour and translates it with the shape', () => {
  for (const kind of SHAPE_KINDS) for (const side of sides) {
    const obj = shape(0, 0, kind);
    const p = anchorPoint(obj, side);
    const poly = shapePolygon(kind, obj.w, obj.h);
    if (poly) expect(distToPoly(p.x, p.y, [...poly, poly[0], poly[1]])).toBeLessThan(1e-6);
    if (kind === 'ellipse') expect(((p.x - 70) / 70) ** 2 + ((p.y - 60) / 60) ** 2).toBeCloseTo(1);
    expect(edgeAnchor(obj, p, 1)).toEqual({ ax: side.ax, ay: side.ay });
    const line = { from: { ...from, ...side }, to: { x: 350, y: 350 }, style: 'straight' as const };
    const tip = linePoints(line, () => obj);
    expect(tip[0]).toBeCloseTo(p.x + 6 * side.nx);
    expect(tip[1]).toBeCloseTo(p.y + 6 * side.ny);
    const moved = linePoints(line, () => ({ ...obj, x: 80, y: -75 }));
    expect(moved[0] - tip[0]).toBeCloseTo(80);
    expect(moved[1] - tip[1]).toBeCloseTo(-75);
  }
});

it('hits a rounded corner on its arc and misses the empty box corner', () => {
  const obj = shape(0, 0, 'round'), r = 16;
  const p = { x: r - r * Math.cos(.3), y: r - r * Math.sin(.3) };
  expect(edgeAnchor(obj, { x: 0, y: 0 }, 1)).toBeNull();
  const anchor = edgeAnchor(obj, p, 1)!;
  const resolved = anchorPoint(obj, anchor);
  expect(resolved.x).toBeCloseTo(p.x, 1);
  expect(resolved.y).toBeCloseTo(p.y, 1);
});

it('preserves the rendered line when pinning older shape bindings', () => {
  for (const kind of SHAPE_KINDS) {
    const line = { from: { id: 'a', x: 0, y: 0 }, to: { x: 160, y: 130 }, style: 'straight' as const };
    const get = () => shape(0, 0, kind);
    expect(linePoints({ ...line, ...pinEnds(line, get) }, get)).toEqual(linePoints(line, get));
  }
});

it('keeps a straight connection and its explicit anchors when the objects exchange sides', () => {
  const line = { from, to: { ...to, ax: 0, ay: .5 }, style: 'straight' as const };
  expect(linePoints(line, id => shape(id === 'a' ? 300 : 0, 0))).toEqual([446, 60, -6, 60]);
});

it('moves automatic centres to the new facing side at the diagonal boundary', () => {
  const middle = { x: 0, y: 0, ax: .5, ay: .5 };
  const line = { from: { ...middle, id: 'a' }, to: { ...middle, id: 'b' }, style: 'elbow' as const };
  const route = (dy: number) => linePoints(line, id => id === 'a' ? shape(0, 0) : shape(280, dy));
  expect(route(239).slice(0, 2)).toEqual([146, 60]);
  expect(route(239).slice(-2)).toEqual([274, 299]);
  expect(route(241).slice(0, 2)).toEqual([70, 126]);
  expect(route(241).slice(-2)).toEqual([350, 235]);
});

it('leaves the arrow shaft along the outward side at an arbitrary contour hit', () => {
  const arrow = shape(0, 0, 'arrow');
  const p = { x: 14, y: 120 * .28 };
  const anchor = edgeAnchor(arrow, p, 1)!;
  const line = { from: { ...from, ...anchor }, to: { x: 0, y: -100 }, style: 'straight' as const };
  const [x, y] = linePoints(line, () => arrow);
  expect(x).toBeCloseTo(p.x);
  expect(y).toBeCloseTo(p.y - 6);
});

it('keeps polygon vertex hits on their visible vertex, including the arrowhead shoulder', () => {
  for (const kind of SHAPE_KINDS) {
    const obj = shape(0, 0, kind);
    const poly = shapePolygon(kind, obj.w, obj.h) ?? [];
    for (let i = 0; i < poly.length; i += 2) {
      const p = { x: poly[i], y: poly[i + 1] };
      const anchor = edgeAnchor(obj, p, .01)!;
      const q = anchorPoint(obj, anchor);
      expect(q.x).toBeCloseTo(p.x, 1);
      expect(q.y).toBeCloseTo(p.y, 1);
    }
  }
});

for (const style of ['straight', 'elbow', 'curve'] as const) {
  it(`keeps a manually bent ${style} outside both notes when an endpoint moves`, () => {
    const boxes = [shape(260, 100), shape(0, 0)];
    const line = { style, from: { ...from, ax: .5, ay: 0 }, to, ctrl: [50, 350, -30, 350], waypoints: [330, 340, 70, 340] };
    for (const y of [100, 220, 0]) {
      boxes[0].y = y;
      const path = polyOf(line, id => boxes[id === 'a' ? 0 : 1]);
      expect(crossesInterior(path, boxes)).toBe(false);
      expect(path.slice(0, 2)).toEqual([330, y - 6]);
      expect(path.slice(-2)).toEqual([70, 126]);
    }
  });
}

it('routes a straight connector around the original anchors after swapping sides', () => {
  const boxes = [shape(300, 0), shape(0, 0)];
  const path = polyOf({ from, to: { ...to, ax: 0, ay: .5 }, style: 'straight' }, id => boxes[id === 'a' ? 0 : 1]);
  expect(crossesInterior(path, boxes)).toBe(false);
});

it('keeps broad bends when a saved curve must go around the two notes', () => {
  const boxes = [shape(260, 100), shape(0, 0)];
  const line = { style: 'curve' as const, from: { ...from, ax: .5, ay: 0 }, to, ctrl: [50, 350, -30, 350] };
  const path = polyOf(line, id => boxes[id === 'a' ? 0 : 1]);
  expect(crossesInterior(path, boxes)).toBe(false);
  expect(Math.min(...path.filter((_, i) => i % 2))).toBeLessThan(65);
  expect(Math.max(...path.filter((_, i) => i % 2))).toBeGreaterThan(155);
});
