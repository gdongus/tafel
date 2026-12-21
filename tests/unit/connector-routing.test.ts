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
    const boxes = [shape(0, 0), shape(152, 0)];
    const narrow = polyOf(line, id => boxes[id === 'a' ? 0 : 1]);
    let length = 0;
    for (let i = 2; i < narrow.length; i += 2) length += Math.hypot(narrow[i] - narrow[i - 2], narrow[i + 1] - narrow[i - 1]);
    expect(length).toBeGreaterThanOrEqual(12);
    expect(crossesInterior(narrow, boxes)).toBe(false);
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

// Two 160x160 notes touch at x=260; the left note's right pin resolves 6 units
// inside the right note. The rendered line must dock on exposed sides instead.
const note160 = (id: string, x: number, y: number) => ({ ...shape(x, y), id, w: 160, h: 160 });
const touchA = note160('a', 100, 100), touchB = note160('b', 260, 132);
const touchGet = (id: string) => id === 'a' ? touchA : touchB;
const rightToBottom = { from: { id: 'a', x: 260, y: 180, ax: 1, ay: .5 }, to: { id: 'b', x: 340, y: 292, ax: .5, ay: 1 } };

for (const style of ['straight', 'elbow', 'curve'] as const) {
  it(`docks a ${style} on both bottoms while the notes touch and restores the pins when separated`, () => {
    const line = { ...rightToBottom, style };
    const before = JSON.stringify(line);
    const path = polyOf(line, touchGet);
    expect(path.slice(0, 2)).toEqual([180, 266]);
    expect(path.slice(-2)).toEqual([340, 298]);
    expect(crossesInterior(path, [touchA, touchB])).toBe(false);
    expect(JSON.stringify(line)).toBe(before);
    const separated = polyOf(line, id => id === 'a' ? touchA : note160('b', 420, 132));
    expect(separated.slice(0, 2)).toEqual([266, 180]);
    expect(separated.slice(-2)).toEqual([500, 298]);
    expect(crossesInterior(separated, [touchA, note160('b', 420, 132)])).toBe(false);
  });

  it(`docks a ${style} on both bottoms when the end pin is the blocked one`, () => {
    const line = { style, from: { id: 'b', x: 340, y: 292, ax: .5, ay: 1 }, to: { id: 'a', x: 260, y: 180, ax: 1, ay: .5 } };
    const path = polyOf(line, touchGet);
    expect(path.slice(0, 2)).toEqual([340, 298]);
    expect(path.slice(-2)).toEqual([180, 266]);
    expect(crossesInterior(path, [touchA, touchB])).toBe(false);
  });
}

for (const style of ['straight', 'elbow', 'curve'] as const) {
  it(`docks a ${style} on both bottoms when both facing pins are blocked`, () => {
    const line = { style, from: { id: 'a', x: 260, y: 180, ax: 1, ay: .5 }, to: { id: 'b', x: 260, y: 212, ax: 0, ay: .5 } };
    const path = polyOf(line, touchGet);
    expect(path.slice(0, 2)).toEqual([180, 266]);
    expect(path.slice(-2)).toEqual([340, 298]);
    expect(crossesInterior(path, [touchA, touchB])).toBe(false);
  });
}

it('docks on exposed sides when the notes overlap slightly', () => {
  const b = note160('b', 252, 132);
  const line = { ...rightToBottom, style: 'curve' as const };
  const path = polyOf(line, id => id === 'a' ? touchA : b);
  expect(path.slice(0, 2)).toEqual([180, 266]);
  expect(path.slice(-2)).toEqual([332, 298]);
  expect(crossesInterior(path, [touchA, b])).toBe(false);
});

it('chooses exposed sides for automatic centre anchors and restores the facing sides', () => {
  const middle = { ax: .5, ay: .5 };
  const line = { style: 'elbow' as const, from: { id: 'a', x: 180, y: 180, ...middle }, to: { id: 'b', x: 340, y: 212, ...middle } };
  const path = polyOf(line, touchGet);
  expect(path.slice(0, 2)).toEqual([180, 266]);
  expect(path.slice(-2)).toEqual([340, 298]);
  expect(crossesInterior(path, [touchA, touchB])).toBe(false);
  const below = (id: string) => id === 'a' ? touchA : note160('b', 100, 420);
  expect(linePoints(line, below)).toEqual([180, 266, 180, 414]);
});

it('chooses exposed sides for legacy ends without anchors', () => {
  const line = { style: 'elbow' as const, from: { id: 'a', x: 0, y: 0 }, to: { id: 'b', x: 0, y: 0 } };
  const path = polyOf(line, touchGet);
  expect(path.slice(0, 2)).toEqual([180, 266]);
  expect(path.slice(-2)).toEqual([340, 298]);
  expect(crossesInterior(path, [touchA, touchB])).toBe(false);
  expect(line.from).toEqual({ id: 'a', x: 0, y: 0 });
  expect(line.to).toEqual({ id: 'b', x: 0, y: 0 });
});

it('keeps manual curve controls and bends while the pin is blocked', () => {
  const line = { ...rightToBottom, style: 'curve' as const, ctrl: [180, 340, 340, 340] };
  expect(linePoints(line, touchGet)).toEqual([180, 266, 180, 340, 340, 340, 340, 298]);
  expect(line.ctrl).toEqual([180, 340, 340, 340]);
  expect(line.from).toMatchObject({ ax: 1, ay: .5 });
  const away = (id: string) => id === 'a' ? touchA : note160('b', 420, 132);
  expect(linePoints(line, away)).toEqual([266, 180, 180, 340, 340, 340, 500, 298]);
});

it('keeps manual elbow bends while the pin is blocked and restores them when separated', () => {
  const line = { ...rightToBottom, style: 'elbow' as const, waypoints: [180, 320, 340, 320] };
  expect(linePoints(line, touchGet)).toEqual([180, 266, 180, 320, 340, 320, 340, 298]);
  expect(line.waypoints).toEqual([180, 320, 340, 320]);
  const away = (id: string) => id === 'a' ? touchA : note160('b', 420, 132);
  expect(linePoints(line, away)).toEqual([266, 180, 180, 320, 340, 320, 500, 298]);
});

it('reroutes when the pin clearance ends exactly on the other note border', () => {
  const b = note160('b', 266, 132);
  const path = polyOf({ ...rightToBottom, style: 'curve' }, id => id === 'a' ? touchA : b);
  expect(crossesInterior(path, [touchA, b])).toBe(false);
});

it('keeps the same elbow lane when equal path lengths differ only by rounding', () => {
  const a = shape(120.6123, 160.091);
  const line = { from, to: { ...to, ax: 0, ay: .5 }, style: 'elbow' as const };
  const path = (i: number) => polyOf(line, id => id === 'a' ? a : shape(680 - i / .73, 360 + i / .73));
  expect(path(163)[2]).toBeCloseTo(path(162)[2]);
});

it('reserves space for thick elbow tips at either end of a narrow turn', () => {
  const lower = { ...shape(180, 388), w: 128, h: 128 };
  const upper = { ...shape(100, 100), w: 128, h: 128 };
  const get = (id: string) => id === 'a' ? lower : upper;
  const bottom = { ...from, ax: .5, ay: 0 };
  const right = { ...to, ax: 1, ay: .5 };
  for (const width of [1, 2, 3, 5, 8]) {
    const line = { style: 'elbow' as const, width, from: right, to: bottom };
    const path = polyOf(line, get);
    expect(path[2] - path[0]).toBeGreaterThan((7 + width * 2.6) * Math.cos(.46) + width);
    expect(path[3]).toBe(path[1]);
    expect(crossesInterior(path, [lower, upper])).toBe(false);
  }
});

// Both pins coincide or cross when notes are closer than the two 6 px gaps.
// The rendered line must dock elsewhere until the objects move apart again.
const nearNote = (id: string, x: number, y: number) => ({ ...shape(x, y), id, w: 128, h: 128 });
const auto = { ax: .5, ay: .5 };
const pathLength = (pts: number[]) => {
  let length = 0;
  for (let i = 0; i + 3 < pts.length; i += 2) length += Math.hypot(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]);
  return length;
};
const strictInside = (x: number, y: number, r: { x: number; y: number; w: number; h: number }) =>
  x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;

function expectVisibleRoute(path: number[], boxes: Array<{ x: number; y: number; w: number; h: number }>, target: { x: number; y: number; w: number; h: number }) {
  expect(path.every(Number.isFinite)).toBe(true);
  expect(pathLength(path)).toBeGreaterThanOrEqual(12);
  const ends = [[path[0], path[1]], [path.at(-2)!, path.at(-1)!]];
  for (const [x, y] of ends) for (const box of boxes) expect(strictInside(x, y, box)).toBe(false);
  const sx = path.at(-4)!, sy = path.at(-3)!;
  const tx = target.x + target.w / 2, ty = target.y + target.h / 2;
  expect((path.at(-2)! - sx) * (tx - sx) + (path.at(-1)! - sy) * (ty - sy)).toBeGreaterThan(0);
}

for (const style of ['straight', 'elbow', 'curve'] as const) {
  for (const gap of [6.5, 8, 10, 12]) {
    it(`keeps a ${style} connector visible at a ${gap} px horizontal gap`, () => {
      for (const swapped of [false, true]) {
        const a = nearNote('a', 0, 0), b = nearNote('b', 128 + gap, 0);
        const line = swapped
          ? { style, from: { id: 'b', x: 0, y: 0, ...auto }, to: { id: 'a', x: 0, y: 0, ...auto } }
          : { style, from: { id: 'a', x: 0, y: 0, ...auto }, to: { id: 'b', x: 0, y: 0, ...auto } };
        expectVisibleRoute(polyOf(line, id => id === 'a' ? a : b), [a, b], swapped ? a : b);
      }
    });

    it(`keeps a ${style} connector visible at a ${gap} px vertical gap`, () => {
      for (const swapped of [false, true]) {
        const a = nearNote('a', 0, 0), b = nearNote('b', 0, 128 + gap);
        const line = swapped
          ? { style, from: { id: 'b', x: 0, y: 0, ...auto }, to: { id: 'a', x: 0, y: 0, ...auto } }
          : { style, from: { id: 'a', x: 0, y: 0, ...auto }, to: { id: 'b', x: 0, y: 0, ...auto } };
        expectVisibleRoute(polyOf(line, id => id === 'a' ? a : b), [a, b], swapped ? a : b);
      }
    });
  }

  it(`keeps a ${style} connector visible for fixed facing anchors at narrow gaps`, () => {
    for (const gap of [8, 12]) for (const swapped of [false, true]) {
      const a = nearNote('a', 0, 0), b = nearNote('b', 128 + gap, 0);
      const line = swapped
        ? { style, from: { id: 'b', x: 0, y: 0, ax: 0, ay: .5 }, to: { id: 'a', x: 0, y: 0, ax: 1, ay: .5 } }
        : { style, from: { id: 'a', x: 0, y: 0, ax: 1, ay: .5 }, to: { id: 'b', x: 0, y: 0, ax: 0, ay: .5 } };
      expectVisibleRoute(polyOf(line, id => id === 'a' ? a : b), [a, b], swapped ? a : b);
    }
  });

  it(`keeps a ${style} connector visible when both pins coincide on flush edges`, () => {
    const ellipse = { ...shape(0, 0, 'ellipse'), id: 'a', w: 160, h: 140 };
    const stamp = { id: 'b', type: 'stamp' as const, x: 96, y: 38, w: 64, h: 64, emoji: '⭐', z: 2 };
    const line = { style, from: { id: 'a', x: 160, y: 70, ax: 1, ay: .5 }, to: { id: 'b', x: 160, y: 70, ax: 1, ay: .5 } };
    expectVisibleRoute(polyOf(line, id => id === 'a' ? ellipse : stamp), [ellipse, stamp], stamp);
  });

  it(`keeps a ${style} connector outside both objects when a sticker with automatic pins touches the edge`, () => {
    const stamp = { id: 'b', type: 'stamp' as const, x: 96, y: 38, w: 64, h: 64, emoji: '⭐', z: 2 };
    for (const kind of ['rect', 'ellipse'] as const) for (const swapped of [false, true]) {
      const box = { ...shape(0, 0, kind), id: 'a', w: 160, h: 140 };
      const ends = [{ id: 'a', x: 0, y: 0, ...auto }, { id: 'b', x: 0, y: 0, ...auto }];
      const path = polyOf({ style, from: ends[swapped ? 1 : 0], to: ends[swapped ? 0 : 1] }, id => id === 'a' ? box : stamp);
      expect(pathLength(path)).toBeGreaterThanOrEqual(12);
      expect(crossesInterior(path, [box])).toBe(false);
    }
  });

  it(`leaves a ${style} connector unchanged at gaps of 13, 16 and 24 px`, () => {
    const horiz = (gap: number) => linePoints(
      { style, from: { id: 'a', x: 0, y: 0, ...auto }, to: { id: 'b', x: 0, y: 0, ...auto } },
      id => id === 'a' ? nearNote('a', 0, 0) : nearNote('b', 128 + gap, 0));
    if (style === 'curve') {
      expect(horiz(13)).toEqual([134, 64, 134.5, 64, 134.5, 64, 135, 64]);
      expect(horiz(16)).toEqual([134, 64, 136, 64, 136, 64, 138, 64]);
      expect(horiz(24)).toEqual([134, 64, 140, 64, 140, 64, 146, 64]);
    } else {
      expect(horiz(13)).toEqual([134, 64, 135, 64]);
      expect(horiz(16)).toEqual([134, 64, 138, 64]);
      expect(horiz(24)).toEqual([134, 64, 146, 64]);
    }
    const vert = (gap: number) => linePoints(
      { style, from: { id: 'a', x: 0, y: 0, ...auto }, to: { id: 'b', x: 0, y: 0, ...auto } },
      id => id === 'a' ? nearNote('a', 0, 0) : nearNote('b', 0, 128 + gap));
    if (style === 'curve') {
      expect(vert(13)).toEqual([64, 134, 64, 134.5, 64, 134.5, 64, 135]);
      expect(vert(16)).toEqual([64, 134, 64, 136, 64, 136, 64, 138]);
      expect(vert(24)).toEqual([64, 134, 64, 140, 64, 140, 64, 146]);
    } else {
      expect(vert(13)).toEqual([64, 134, 64, 135]);
      expect(vert(16)).toEqual([64, 134, 64, 138]);
      expect(vert(24)).toEqual([64, 134, 64, 146]);
    }
  });
}

it('keeps both pins of a connector that starts and ends at the same object', () => {
  const obj = shape(0, 0);
  const line = { style: 'elbow' as const, from: { ...from, ay: .47 }, to: { ...to, id: 'a', ax: 1, ay: .53 } };
  const p = polyOf(line, () => obj);
  expect([p[0], p.at(-2)]).toEqual([146, 146]);
  expect(p[1]).toBeCloseTo(56.4);
  expect(p.at(-1)).toBeCloseTo(63.6);
});
