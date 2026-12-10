import { describe, expect, it } from 'vitest';
import { fitRect, linePoints, pointInPolygon, routePoints, screenToWorld, shapePolygon, simplify, snapRect, worldToScreen, zoomAt } from '../../src/model/geom';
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
