import { describe, expect, it } from 'vitest';
import { flattenCurve, edgeAnchor, fitRect, labelPosOf, linePoints, objBounds, pinEnds, pointInPolygon, routePoints, screenToWorld, segmentAt, shapePolygon, sideAnchor, simplify, snapRect, worldToScreen, zoomAt } from '../../src/model/geom';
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

describe('ManualRouting_When_a_line_has_waypoints_or_controls', () => {
  const note = (id: string, x: number, y: number): Obj => ({ id, type: 'note', x, y, w: 100, h: 100, z: 1, color: 'yellow', text: '', fontSize: 0, align: 'center' });
  const objs: Record<string, Obj> = { a: note('a', 0, 0), b: note('b', 300, 0) };
  const get = (id: string) => objs[id];
  const bound = { from: { id: 'a', x: 0, y: 0, ax: 1, ay: 0.5 }, to: { id: 'b', x: 0, y: 0, ax: 0, ay: 0.5 } };

  it('then_straight_waypoints_form_an_orthogonal_u_below_side_by_side_notes', () => {
    const line = { ...bound, style: 'straight' as const, waypoints: [106, 200, 294, 200] };
    const p = linePoints(line, get);
    expect(p).toEqual([106, 50, 106, 200, 294, 200, 294, 50]);
    for (let i = 0; i + 3 < p.length; i += 2) expect(p[i] === p[i + 2] || p[i + 1] === p[i + 3]).toBe(true);
  });

  it('then_pulling_above_or_below_docks_on_the_nearest_face_without_overwriting_the_pins', () => {
    const route = (y: number) => linePoints({ ...bound, style: 'straight', autoDock: true, waypoints: [106, y, 294, y] }, get);
    expect(route(-50)).toEqual([50, -6, 50, -50, 350, -50, 350, -6]);
    expect(route(180)).toEqual([50, 106, 50, 180, 350, 180, 350, 106]);
    expect(route(80)).toEqual([106, 50, 106, 80, 294, 80, 294, 50]);
    expect(bound.from).toMatchObject({ ax: 1, ay: 0.5 });
    expect(bound.to).toMatchObject({ ax: 0, ay: 0.5 });
  });

  it('then_elbow_waypoints_are_used_verbatim', () => {
    const line = { ...bound, style: 'elbow' as const, waypoints: [106, 200, 294, 200] };
    expect(linePoints(line, get)).toEqual([106, 50, 106, 200, 294, 200, 294, 50]);
  });

  it('then_curve_controls_replace_the_automatic_controls', () => {
    const line = { ...bound, style: 'curve' as const, ctrl: [140, 220, 260, 220] };
    expect(linePoints(line, get)).toEqual([106, 50, 140, 220, 260, 220, 294, 50]);
  });

  it('then_manually_reshaping_a_routed_curve_preserves_every_cubic_join', () => {
    const curve = { ...bound, style: 'curve' as const, from: { ...bound.from, ax: 0 } };
    const path = linePoints(curve, get);
    expect(path.length).toBeGreaterThan(8);
    const ctrl = path.slice(2, -2).map((value, i) => i % 2 ? value + 40 : value);
    expect(linePoints({ ...curve, ctrl }, get)).toEqual([...path.slice(0, 2), ...ctrl, ...path.slice(-2)]);
  });

  it('then_a_line_without_manual_fields_routes_automatically_as_before', () => {
    const line = { ...bound, style: 'elbow' as const };
    expect(linePoints(line, get)).toEqual(routePoints({ x: 106, y: 50, side: 'h' }, { x: 294, y: 50, side: 'h' }, 'elbow'));
  });

  it('then_manual_bounds_include_the_bends', () => {
    const line = { id: 'l', type: 'line' as const, x: 0, y: 0, w: 0, h: 0, z: 3, ...bound, style: 'straight' as const, waypoints: [106, 200, 294, 200], startCap: 'none' as const, endCap: 'arrow' as const, color: 'dark' as const, width: 2 };
    const b = objBounds(line, get);
    expect(b.y + b.h).toBeGreaterThan(200);
  });

  it('then_the_label_defaults_to_the_line_midpoint_and_honours_an_explicit_position', () => {
    const base = { ...bound, style: 'straight' as const, waypoints: [106, 200, 294, 200] };
    expect(labelPosOf(base, get)).toEqual({ x: 200, y: 200 });
    expect(labelPosOf({ ...base, labelAt: [42, 84] }, get)).toEqual({ x: 42, y: 84 });
  });

  it('then_segment_at_finds_the_nearest_segment_and_parameter', () => {
    const hit = segmentAt([0, 0, 100, 0, 100, 100], 60, 4)!;
    expect(hit.seg).toBe(0);
    expect(hit.t).toBeCloseTo(0.6);
    expect(hit.dist).toBeCloseTo(4);
    expect(segmentAt([0, 0, 10, 0], 500, 500)!.dist).toBeGreaterThan(100);
  });

  it('then_perimeter_anchor_slides_along_the_edge_and_around_corners', () => {
    expect(edgeAnchor(objs.a, { x: 130, y: 20 }, 40)).toEqual({ ax: 1, ay: 0.2 });
    expect(edgeAnchor(objs.a, { x: 130, y: 130 }, 45)).toEqual({ ax: 1, ay: 1 });
    expect(edgeAnchor(objs.a, { x: 50, y: -30 }, 40)).toEqual({ ax: 0.5, ay: 0 });
  });
});

it('Curves_When_zoomed_then_long_bends_stay_within_a_quarter_pixel_of_the_cubic', () => {
  const path = flattenCurve([0, 0, 400, 900, 800, 900, 1200, 0]);
  for (let i = 2; i < path.length; i += 2) {
    const t = (path[i - 2] + path[i]) / 2400;
    expect(4 * Math.abs(2700 * t * (1 - t) - (path[i - 1] + path[i + 1]) / 2)).toBeLessThan(.25);
  }
  expect(path).toContain(600);
});

it('Curves_When_rendering_at_max_zoom_then_deviation_is_under_a_tenth_of_a_device_pixel_at_3x', () => {
  const path = flattenCurve([0, 0, 400, 900, 800, 900, 1200, 0], undefined, 2);
  for (let i = 2; i < path.length; i += 2) {
    const t = (path[i - 2] + path[i]) / 2400;
    expect(12 * Math.abs(2700 * t * (1 - t) - (path[i - 1] + path[i + 1]) / 2)).toBeLessThan(.1);
  }
});

it('Curves_When_perpendicular_pins_are_reversed_then_the_approach_is_straight_at_both_ends', () => {
  const a = { x: 428, y: 308, side: 'h' as const, sign: -1 };
  const b = { x: 180, y: 266, side: 'v' as const, sign: 1 };
  const forward = flattenCurve(routePoints(a, b, 'curve'));
  const back = flattenCurve(routePoints(b, a, 'curve'));
  expect(back[2]).toBe(b.x);
  expect(back[3] - b.y).toBeGreaterThanOrEqual(16);
  expect(forward.length).toBe(back.length);
  forward.forEach((value, i) => expect(value).toBeCloseTo(back[back.length - 2 - i + 2 * (i % 2)]));
});
