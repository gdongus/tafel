import { describe, expect, it } from 'vitest';
import { edgeAnchor, fitRect, linePoints, pinEnds, pointInPolygon, routePoints, screenToWorld, shapePolygon, sideAnchor, simplify, snapRect, worldToScreen, zoomAt } from '../../src/model/geom';
import type { Obj } from '../../src/model/types';

describe('Camera_When_zooming', () => {
  it('then_the_point_under_the_cursor_stays_in_place', () => {
    const cam = { x: 40, y: -20, z: 1 };
    const before = screenToWorld(cam, 300, 200);
    const next = zoomAt(cam, 300, 200, 1.7);
    const after = screenToWorld(next, 300, 200);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('then_world_and_screen_conversions_are_inverse', () => {
    const cam = { x: 12, y: 34, z: 0.37 };
    const s = worldToScreen(cam, 500, -80);
    const w = screenToWorld(cam, s.x, s.y);
    expect(w.x).toBeCloseTo(500);
    expect(w.y).toBeCloseTo(-80);
  });

  it('then_fit_centers_the_rect_and_respects_the_max_zoom', () => {
    const cam = fitRect({ x: 0, y: 0, w: 100, h: 100 }, 1000, 800, 80, 1);
    expect(cam.z).toBe(1);
    expect(worldToScreen(cam, 50, 50)).toEqual({ x: 500, y: 400 });
  });
});

describe('Snapping_When_moving_near_other_objects', () => {
  it('then_edges_snap_within_the_threshold_and_guides_are_reported', () => {
    const r = snapRect({ x: 103, y: 0, w: 50, h: 50 }, [{ x: 100, y: 200, w: 50, h: 50 }], 6);
    expect(r.dx).toBe(-3);
    expect(r.guides.v[0].x).toBe(100);
  });

  it('then_nothing_snaps_outside_the_threshold', () => {
    const r = snapRect({ x: 175, y: 0, w: 50, h: 50 }, [{ x: 100, y: 200, w: 50, h: 50 }], 6);
    expect(r.dx).toBe(0);
    expect(r.guides.v).toHaveLength(0);
  });
});

describe('Lines_When_bound_to_objects', () => {
  const objs: Record<string, Obj> = {
    a: { id: 'a', type: 'note', x: 0, y: 0, w: 100, h: 100, z: 1, color: 'yellow', text: '', fontSize: 0, align: 'center' },
    b: { id: 'b', type: 'note', x: 300, y: 0, w: 100, h: 100, z: 2, color: 'yellow', text: '', fontSize: 0, align: 'center' },
  };
  const get = (id: string) => objs[id];

  it('then_straight_lines_start_and_end_at_the_object_edges', () => {
    const p = linePoints({ from: { id: 'a', x: 0, y: 0 }, to: { id: 'b', x: 0, y: 0 }, style: 'straight' }, get);
    expect(p[0]).toBeCloseTo(106);
    expect(p[2]).toBeCloseTo(294);
    expect(p[1]).toBeCloseTo(50);
  });

  it('then_elbow_lines_have_only_horizontal_and_vertical_segments', () => {
    const p = routePoints({ x: 0, y: 0 }, { x: 100, y: 60 }, 'elbow');
    for (let i = 0; i + 3 < p.length; i += 2) expect(p[i] === p[i + 2] || p[i + 1] === p[i + 3]).toBe(true);
  });
});

describe('Geometry_helpers', () => {
  it('then_point_in_polygon_works_for_shapes', () => {
    const tri = shapePolygon('triangle', 100, 100)!;
    expect(pointInPolygon(50, 80, tri)).toBe(true);
    expect(pointInPolygon(5, 5, tri)).toBe(false);
  });

  it('then_simplify_keeps_the_endpoints_and_drops_collinear_points', () => {
    expect(simplify([0, 0, 1, 0.01, 2, 0, 3, 0], 0.5)).toEqual([0, 0, 3, 0]);
  });
});

describe('Line_When_its_ends_have_fixed_anchors', () => {
  const note = (id: string, x: number, y: number): Obj => ({ id, type: 'note', x, y, w: 100, h: 100, z: 1, color: 'yellow', text: '', fontSize: 0, align: 'center' });
  const objs: Record<string, Obj> = { a: note('a', 0, 0), b: note('b', 300, 0) };
  const get = (id: string) => objs[id];

  it('then_an_end_stays_at_its_point_when_the_other_object_moves', () => {
    const line = { from: { id: 'a', x: 0, y: 0, ax: 1, ay: 0.5 }, to: { id: 'b', x: 0, y: 0, ax: 0, ay: 0.5 }, style: 'straight' as const };
    const before = linePoints(line, get);
    const moved: Record<string, Obj> = { ...objs, b: note('b', 300, 400) };
    const after = linePoints(line, id => moved[id]);
    expect(after.slice(0, 2)).toEqual(before.slice(0, 2));
    expect(after[2]).toBeCloseTo(294);
    expect(after[3]).toBeCloseTo(450);
  });

  it('then_center_points_switch_sides_when_the_target_moves_below', () => {
    const from = { id: 'a', x: 50, y: 50, ax: 0.5, ay: 0.5 };
    const line = { from, to: { ...from, id: 'b' }, style: 'straight' as const };
    expect(linePoints(line, get)).toEqual([106, 50, 294, 50]);
    expect(linePoints(line, id => id === 'b' ? note('b', 0, 300) : objs.a)).toEqual([50, 106, 50, 294]);
  });

  it('then_the_side_facing_the_other_end_is_chosen', () => {
    expect(sideAnchor(objs.a, { x: 500, y: 60 })).toEqual({ ax: 1, ay: 0.5 });
    expect(sideAnchor(objs.a, { x: 40, y: -300 })).toEqual({ ax: 0.5, ay: 0 });
  });

  it('then_a_point_near_the_edge_becomes_the_exact_anchor_and_snaps_to_the_middle', () => {
    expect(edgeAnchor(objs.a, { x: 98, y: 20 }, 6)).toEqual({ ax: 1, ay: 0.2 });
    expect(edgeAnchor(objs.a, { x: 103, y: 47 }, 6)).toEqual({ ax: 1, ay: 0.5 });
    expect(edgeAnchor(objs.a, { x: 50, y: 50 }, 6)).toBeNull();
  });

  it('then_pinning_an_older_line_keeps_its_look', () => {
    const old = { from: { id: 'a', x: 0, y: 0 }, to: { id: 'b', x: 0, y: 0 }, style: 'straight' as const };
    const pinned = pinEnds(old, get)!;
    expect(pinned.from).toMatchObject({ ax: 1, ay: 0.5 });
    expect(pinned.to).toMatchObject({ ax: 0, ay: 0.5 });
    expect(linePoints({ ...old, ...pinned }, get)).toEqual(linePoints(old, get));
  });
});
