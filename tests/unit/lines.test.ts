import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { Board } from '../../src/model/board';
import { mapLinePoints } from '../../src/commands';
import { labelOnOf, labelPosOf, labelSizes, linePoints, offsetAnchor, polyOf, textRects, dockRect } from '../../src/model/geom';
import { validateObjects } from '../../src/io/validate';
import { adaptSlide, collectPrims } from '../../src/io/pptx';
import type { Obj, TextObj } from '../../src/model/types';

const note = (id: string, x: number, y: number, w = 100, h = 100): Obj =>
  ({ id, type: 'note', x, y, w, h, z: 1, color: 'yellow', text: '', fontSize: 0, align: 'center' }) as Obj;

describe('LabelOn_When_one_end_object_moves', () => {
  it('then_the_label_stays_at_its_fraction_of_the_path', () => {
    const objs: Record<string, Obj> = { a: note('a', 0, 0), b: note('b', 300, 0) };
    const get = (id: string) => objs[id];
    const line = {
      from: { id: 'a', x: 0, y: 0, ax: 1, ay: 0.5 }, to: { id: 'b', x: 0, y: 0, ax: 0, ay: 0.5 },
      style: 'straight' as const, labelAt: [200, 20],
    };
    const on = labelOnOf(line, get);
    expect(on[0]).toBeCloseTo(0.5, 5);
    expect(on[1]).toBeCloseTo(0, 5);
    expect(on[2]).toBeCloseTo(-30, 5);
    expect(labelPosOf({ ...line, labelOn: on }, get)).toEqual({ x: 200, y: 20 });
    const moved: Record<string, Obj> = { ...objs, b: note('b', 300, 300) };
    // Stale labelAt would stay at (200, 20); the fraction point is now (200, 200) + offset.
    expect(labelPosOf({ ...line, labelOn: on }, id => moved[id])).toEqual({ x: 200, y: 170 });
  });

  it('then_a_curve_label_uses_the_flattened_path', () => {
    const objs: Record<string, Obj> = { a: note('a', 0, 0), b: note('b', 300, 0) };
    const get = (id: string) => objs[id];
    const line = {
      from: { id: 'a', x: 0, y: 0, ax: 1, ay: 0.5 }, to: { id: 'b', x: 0, y: 0, ax: 0, ay: 0.5 },
      style: 'curve' as const, ctrl: [140, 220, 260, 220], labelAt: [200, 177.5],
    };
    const on = labelOnOf(line, get);
    expect(on[0]).toBeCloseTo(0.5, 1);
    expect(Math.hypot(on[1], on[2])).toBeLessThan(2);
    const moved: Record<string, Obj> = { ...objs, b: note('b', 300, 300) };
    const movedLine = { ...line, labelOn: on };
    const pos = labelPosOf(movedLine, id => moved[id]);
    // Independent walk of the flattened new path to its arc-length fraction.
    const pts = polyOf(movedLine, id => moved[id]);
    let total = 0;
    for (let i = 0; i + 3 < pts.length; i += 2) total += Math.hypot(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]);
    let left = on[0] * total;
    let want = { x: pts[0], y: pts[1] };
    for (let i = 0; i + 3 < pts.length; i += 2) {
      const len = Math.hypot(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]);
      if (left <= len && len > 0) {
        want = { x: pts[i] + (pts[i + 2] - pts[i]) * left / len, y: pts[i + 1] + (pts[i + 3] - pts[i + 1]) * left / len };
        break;
      }
      left -= len;
    }
    expect(pos.x).toBeCloseTo(want.x + on[1], 3);
    expect(pos.y).toBeCloseTo(want.y + on[2], 3);
    expect(pos.y).toBeGreaterThan(200);
  });
});

describe('LabelOn_When_an_older_labelled_line_arrives', () => {
  it('then_it_gets_labelOn_without_moving_or_an_undo_step', async () => {
    const old = new Board();
    const a = old.create({ type: 'note', x: 0, y: 0, w: 100, h: 100, color: 'yellow', text: '', fontSize: 0, align: 'center' });
    const c = old.create({ type: 'note', x: 300, y: 0, w: 100, h: 100, color: 'yellow', text: '', fontSize: 0, align: 'center' });
    old.doc.transact(() => {
      const m = new Y.Map<unknown>();
      for (const [k, v] of Object.entries({
        type: 'line', x: 0, y: 0, w: 0, h: 0, z: 9,
        from: { id: a, x: 0, y: 0, ax: 1, ay: 0.5 }, to: { id: c, x: 0, y: 0, ax: 0, ay: 0.5 },
        style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2,
        label: 'Fluss', labelAt: [200, 20],
      })) m.set(k, v);
      old.objects.set('l', m);
    }, 'remote');
    const doc = new Y.Doc();
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(old.doc));
    const b = new Board(doc);
    await new Promise(r => setTimeout(r, 0));
    const line = b.get('l');
    expect(line?.type).toBe('line');
    if (line?.type !== 'line') return;
    expect(line.labelOn).toHaveLength(3);
    expect(line.labelAt).toEqual([200, 20]);
    expect(labelPosOf(line, id => b.get(id))).toEqual({ x: 200, y: 20 });
    expect(b.undo.canUndo()).toBe(false);
    b.update(c, { y: 300 });
    const after = b.get('l');
    if (after?.type !== 'line') throw new Error('line missing');
    expect(labelPosOf(after, id => b.get(id))).toEqual({ x: 200, y: 170 });
  });
});

describe('LabelOn_When_points_are_mapped', () => {
  it('then_translation_keeps_and_scaling_scales_the_offset', () => {
    const line = {
      id: 'l', type: 'line' as const, x: 0, y: 0, w: 0, h: 0, z: 1,
      from: { x: 0, y: 0 }, to: { x: 100, y: 0 }, style: 'straight' as const,
      startCap: 'none' as const, endCap: 'arrow' as const, color: 'dark' as const, width: 2,
      labelAt: [50, 10], labelOn: [0.5, 4, -6],
    };
    expect(mapLinePoints(line, (x, y) => [x + 10, y + 20]).labelOn).toEqual([0.5, 4, -6]);
    expect(mapLinePoints(line, (x, y) => [x * 2, y * 3]).labelOn).toEqual([0.5, 8, -18]);
  });

  it('then_validation_accepts_a_fraction_and_rejects_out_of_range', () => {
    const base = {
      id: 'l1', type: 'line', x: 0, y: 0, w: 0, h: 0, z: 1, from: { x: 0, y: 0 }, to: { x: 9, y: 9 },
      style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2, label: 'x', labelAt: [5, 6],
    };
    expect(() => validateObjects([{ ...base, labelOn: [0.5, 1, -2] }])).not.toThrow();
    expect(() => validateObjects([{ ...base, labelOn: [1.5, 1, -2] }])).toThrow();
    expect(() => validateObjects([{ ...base, labelOn: [0.5, 1] }])).toThrow();
  });

  it('then_PPTX_adaptation_scales_the_offset', () => {
    const line: Obj = {
      id: 'l', type: 'line', x: 0, y: 0, w: 0, h: 0, z: 1, style: 'straight',
      from: { x: 0, y: 0 }, to: { x: 100, y: 100 }, startCap: 'none', endCap: 'arrow', color: 'dark', width: 2,
      label: 'x', labelAt: [50, 50], labelOn: [0.25, 10, 20],
    };
    const { items } = adaptSlide([line], { x: 0, y: 0, w: 400, h: 300 }, 2 / 3);
    expect(items[0]).toMatchObject({ labelOn: [0.25, 10, 40] });
  });
});

describe('Parallel_When_a_second_connector_is_created', () => {
  const setup = () => {
    const b = new Board();
    const a = b.create({ type: 'note', x: 0, y: 0, w: 100, h: 100, color: 'yellow', text: '', fontSize: 0, align: 'center' });
    const c = b.create({ type: 'note', x: 300, y: 0, w: 100, h: 100, color: 'yellow', text: '', fontSize: 0, align: 'center' });
    const mk = (from: object, to: object) => b.connect({
      type: 'line', x: 0, y: 0, w: 0, h: 0, style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2, from, to,
    } as never);
    return { b, a, c, mk };
  };

  it('then_it_shifts_by_16_and_the_third_by_minus_16', () => {
    const { b, a, c, mk } = setup();
    const side = (id: string, ax: number) => ({ id, x: 0, y: 0, ax, ay: 0.5 });
    const l1 = mk(side(a, 1), side(c, 0));
    const l2 = mk(side(a, 1), side(c, 0));
    const l3 = mk(side(a, 1), side(c, 0));
    const ends = (id: string) => linePoints(b.get(id) as never, i => b.get(i));
    expect(ends(l1)).toEqual([106, 50, 294, 50]);
    expect(ends(l2)).toEqual([106, 66, 294, 66]);
    expect(ends(l3)).toEqual([106, 34, 294, 34]);
  });

  it('then_auto_centre_anchors_become_shifted_side_anchors_only_for_the_new_line', () => {
    const { b, a, c, mk } = setup();
    const centre = (id: string) => ({ id, x: 0, y: 0, ax: 0.5, ay: 0.5 });
    const l1 = mk(centre(a), centre(c));
    const l2 = mk(centre(a), centre(c));
    const g1 = b.get(l1), g2 = b.get(l2);
    expect(g1?.type === 'line' && g1.from).toMatchObject({ ax: 0.5, ay: 0.5 });
    expect(g2?.type === 'line' && g2.from).toMatchObject({ ax: 1, ay: 0.66 });
    expect(g2?.type === 'line' && g2.to).toMatchObject({ ax: 0, ay: 0.66 });
  });

  it('then_a_reversed_connector_is_parallel_too_and_a_deliberate_pin_stays', () => {
    const { b, a, c, mk } = setup();
    mk({ id: a, x: 0, y: 0, ax: 1, ay: 0.5 }, { id: c, x: 0, y: 0, ax: 0, ay: 0.5 });
    const rev = mk({ id: c, x: 0, y: 0, ax: 0, ay: 0.5 }, { id: a, x: 0, y: 0, ax: 1, ay: 0.5 });
    expect(linePoints(b.get(rev) as never, i => b.get(i))).toEqual([294, 66, 106, 66]);
    const pinned = mk({ id: a, x: 0, y: 0, ax: 1, ay: 0.9 }, { id: c, x: 0, y: 0, ax: 0, ay: 0.5 });
    expect(linePoints(b.get(pinned) as never, i => b.get(i))).toEqual([106, 90, 294, 50]);
  });

  it('then_no_slot_on_a_small_side_leaves_the_connector', () => {
    const b = new Board();
    const a = b.create({ type: 'note', x: 0, y: 0, w: 100, h: 30, color: 'yellow', text: '', fontSize: 0, align: 'center' });
    const c = b.create({ type: 'note', x: 300, y: 0, w: 100, h: 30, color: 'yellow', text: '', fontSize: 0, align: 'center' });
    const mk = () => b.connect({
      type: 'line', x: 0, y: 0, w: 0, h: 0, style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2,
      from: { id: a, x: 0, y: 0, ax: 1, ay: 0.5 }, to: { id: c, x: 0, y: 0, ax: 0, ay: 0.5 },
    } as never);
    mk();
    const l2 = mk();
    expect(linePoints(b.get(l2) as never, i => b.get(i))).toEqual([106, 15, 294, 15]);
  });

  it('then_it_also_shifts_on_ellipse_diamond_round_and_image_sides', () => {
    for (const kind of ['ellipse', 'diamond', 'round', 'rect'] as const) {
      const b = new Board();
      const a = b.create({ type: 'shape', x: 0, y: 0, w: 160, h: 120, kind, fill: 'white', stroke: 'dark', strokeWidth: 1, text: '', fontSize: 16 } as never);
      const c = b.create({ type: 'shape', x: 300, y: 0, w: 160, h: 120, kind, fill: 'white', stroke: 'dark', strokeWidth: 1, text: '', fontSize: 16 } as never);
      const mk = () => b.connect({
        type: 'line', x: 0, y: 0, w: 0, h: 0, style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2,
        from: { id: a, x: 0, y: 0, ax: 1, ay: 0.5 }, to: { id: c, x: 0, y: 0, ax: 0, ay: 0.5 },
      } as never);
      const l1 = mk();
      const l2 = mk();
      const p1 = linePoints(b.get(l1) as never, i => b.get(i));
      const p2 = linePoints(b.get(l2) as never, i => b.get(i));
      expect(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), kind).toBeGreaterThanOrEqual(10);
      expect(Math.hypot(p2[2] - p1[2], p2[3] - p1[3]), kind).toBeGreaterThanOrEqual(10);
    }
    const b = new Board();
    const a = b.create({ type: 'image', x: 0, y: 0, w: 160, h: 120, src: 'data:image/png;base64,iVBORw0KGgo=' } as never);
    const c = b.create({ type: 'image', x: 300, y: 0, w: 160, h: 120, src: 'data:image/png;base64,iVBORw0KGgo=' } as never);
    const mk = () => b.connect({
      type: 'line', x: 0, y: 0, w: 0, h: 0, style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2,
      from: { id: a, x: 0, y: 0, ax: 1, ay: 0.5 }, to: { id: c, x: 0, y: 0, ax: 0, ay: 0.5 },
    } as never);
    mk();
    const l2 = mk();
    const pts = linePoints(b.get(l2) as never, i => b.get(i));
    expect(pts[0]).toBe(166);
    expect(pts[1]).toBeCloseTo(76, 1);
    expect(pts[2]).toBe(294);
    expect(pts[3]).toBeCloseTo(76, 1);
  });

  it('then_only_drawn_connectors_shift_not_plain_creates_or_updates', () => {
    // Import, Einfügen und Rückgängig legen Linien unverändert an.
    const { b, a, c, mk } = setup();
    const ends = { from: { id: a, x: 0, y: 0, ax: 1, ay: 0.5 }, to: { id: c, x: 0, y: 0, ax: 0, ay: 0.5 } };
    mk(ends.from, ends.to);
    const plain = b.create({ type: 'line', x: 0, y: 0, w: 0, h: 0, style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2, ...ends } as never);
    expect(b.get(plain)).toMatchObject(ends);
    b.update(plain, ends as never);
    expect(b.get(plain)).toMatchObject(ends);
  });
});

describe('TextDock_When_text_is_short_in_a_wide_box', () => {
  const textObj = (align: TextObj['align'], text = 'Hi'): TextObj =>
    ({ id: 't', type: 'text', x: 0, y: 0, w: 260, h: 29, z: 1, text, fontSize: 22, bold: false, color: 'dark', align });

  it('then_auto_anchors_dock_at_the_visible_rect_not_the_box', () => {
    const t = textObj('left');
    textRects.set(t, { x: 0, y: 0, w: 30, h: 29 });
    const objs: Record<string, Obj> = { t, b: note('b', 400, -35) };
    const line = { from: { id: 't', x: 0, y: 0, ax: 0.5, ay: 0.5 }, to: { id: 'b', x: 0, y: 0, ax: 0, ay: 0.5 }, style: 'straight' as const };
    expect(linePoints(line, id => objs[id])).toEqual([36, 14.5, 394, 15]);
    expect(offsetAnchor(t, { ax: 1, ay: 0.5 }, 6).box).toEqual({ x: 0, y: 0, w: 30, h: 29 });
    expect(dockRect(t)).toEqual({ x: 0, y: 0, w: 30, h: 29 });
  });

  it('then_right_alignment_docks_at_the_right_hand_text_edge', () => {
    const t = textObj('right');
    textRects.set(t, { x: 230, y: 0, w: 30, h: 29 });
    const objs: Record<string, Obj> = { t, b: note('b', -200, -35) };
    const line = { from: { id: 'b', x: 0, y: 0, ax: 1, ay: 0.5 }, to: { id: 't', x: 0, y: 0, ax: 0.5, ay: 0.5 }, style: 'straight' as const };
    expect(linePoints(line, id => objs[id])).toEqual([-94, 15, 224, 14.5]);
  });

  it('then_empty_text_falls_back_to_the_box', () => {
    const t = textObj('left', '');
    textRects.set(t, { x: 0, y: 0, w: 30, h: 29 });
    const objs: Record<string, Obj> = { t, b: note('b', 400, -35) };
    const line = { from: { id: 't', x: 0, y: 0, ax: 0.5, ay: 0.5 }, to: { id: 'b', x: 0, y: 0, ax: 0, ay: 0.5 }, style: 'straight' as const };
    expect(linePoints(line, id => objs[id])[0]).toBe(266);
    expect(dockRect(t)).toMatchObject({ x: 0, y: 0, w: 260, h: 29 });
  });

  it('then_PPTX_collects_the_same_endpoints_from_its_measurer', () => {
    const t = textObj('left');
    const b = note('b', 400, -35);
    const line: Obj = {
      id: 'l', type: 'line', x: 0, y: 0, w: 0, h: 0, z: 3, style: 'straight',
      from: { id: 't', x: 0, y: 0, ax: 0.5, ay: 0.5 }, to: { id: 'b', x: 0, y: 0, ax: 0, ay: 0.5 },
      startCap: 'none', endCap: 'arrow', color: 'dark', width: 2,
    };
    const objs = [t, b, line];
    const measure = (s: string, size: number) => s.length * size * 0.6;
    const fake = {
      measure: () => measure,
      layout: (txt: string, _w: number, _h: number, fontSize: number) => ({
        lines: txt.split('\n'), fontSize: fontSize || 22, lineHeight: 29, height: 29,
      }),
    };
    const theme = {
      rgba: () => ({ color: 0x112233, alpha: 1 }), color: () => 0x112233, num: (_n: string, f: number) => f,
      font: () => 'sans-serif', paperText: () => '--note-text',
    };
    const prims = collectPrims(objs, { x: -300, y: -100, w: 1000, h: 400 }, null, id => objs.find(o => o.id === id), theme, fake as never);
    const conn = prims.find(p => p.k === 'conn');
    // 'Hi' at 22px measures 26.4, +4 = 30.4 wide; the line starts 6 units out.
    expect(conn?.a.x).toBeCloseTo(36.4);
    expect(conn?.a.y).toBeCloseTo(14.5);
  });
});

describe('Label_When_the_line_is_too_short_for_it', () => {
  const setup = (gap: number, patch = {}) => {
    const objs: Record<string, Obj> = { a: note('a', 0, 0), b: note('b', 100 + gap, 0) };
    const get = (id: string) => objs[id];
    const line = {
      id: 'l', type: 'line', x: 0, y: 0, w: 0, h: 0, z: 2, style: 'straight', width: 2, color: 'dark', dashed: false,
      startCap: 'none', endCap: 'arrow', label: 'führt zu', labelOn: [0.5, 0, 0],
      from: { id: 'a', x: 0, y: 0, ax: 1, ay: 0.5 }, to: { id: 'b', x: 0, y: 0, ax: 0, ay: 0.5 }, ...patch,
    } as Extract<Obj, { type: 'line' }>;
    labelSizes.set(line, { w: 66, h: 26 });
    return { line, get, objs };
  };

  it('then_it_moves_beside_the_line_and_keeps_the_arrowhead_free', () => {
    const { line, get } = setup(80);
    const p = labelPosOf(line, get);
    expect(p.x).toBeCloseTo(140, 5);
    expect(Math.abs(p.y - 50) - 13).toBeGreaterThanOrEqual(6);
    // Clear of both notes.
    expect(p.x - 33).toBeGreaterThanOrEqual(100);
    expect(p.x + 33).toBeLessThanOrEqual(180);
  });

  it('then_it_stays_on_a_line_with_enough_room', () => {
    const { line, get } = setup(200);
    expect(labelPosOf(line, get)).toEqual({ x: 200, y: 50 });
  });

  it('then_a_place_chosen_by_hand_is_kept', () => {
    const { line, get } = setup(80, { labelOn: [0.5, 0, 5] });
    expect(labelPosOf(line, get)).toEqual({ x: 140, y: 55 });
  });

  it('then_the_stored_place_on_the_line_is_unchanged', () => {
    const { line, get } = setup(80, { labelOn: undefined });
    expect(labelOnOf(line, get)).toEqual([0.5, 0, 0]);
  });
});
