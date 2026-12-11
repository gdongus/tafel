import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { Board } from '../../src/model/board';
import type { Note } from '../../src/model/types';

const note = (x = 0, y = 0): Omit<Note, 'id' | 'z'> => ({ type: 'note', x, y, w: 176, h: 176, color: 'yellow', text: '', fontSize: 0, align: 'center' });

/** Verbindet zwei Dokumente direkt, wie es WebRTC im Produkt tut. */
function link(a: Y.Doc, b: Y.Doc) {
  a.on('update', (u: Uint8Array, origin: unknown) => origin !== 'remote' && Y.applyUpdate(b, u, 'remote'));
  b.on('update', (u: Uint8Array, origin: unknown) => origin !== 'remote' && Y.applyUpdate(a, u, 'remote'));
}

describe('Board_When_editing', () => {
  it('then_created_objects_are_readable_and_sorted_by_z', () => {
    const b = new Board();
    const a = b.create(note());
    const c = b.create(note(10));
    expect(b.all().map(o => o.id)).toEqual([a, c]);
    b.update(a, { z: 100 });
    expect(b.all().map(o => o.id)).toEqual([c, a]);
  });

  it('then_frames_stay_below_other_objects', () => {
    const b = new Board();
    const n = b.create(note());
    const f = b.create({ type: 'frame', x: 0, y: 0, w: 500, h: 500, title: 'F', fill: 'white' });
    expect(b.all().map(o => o.id)).toEqual([f, n]);
  });

  it('then_change_listeners_receive_changed_and_removed_ids', () => {
    const b = new Board();
    const seen: string[] = [];
    b.onChange((ch, rm) => seen.push(`${[...ch].join()}|${[...rm].join()}`));
    const id = b.create(note());
    b.update(id, { text: 'Hallo' });
    b.remove([id]);
    expect(seen).toEqual([`${id}|`, `${id}|`, `|${id}`]);
    expect(b.get(id)).toBeUndefined();
  });

  it('then_undo_only_reverts_own_changes_not_those_of_others', () => {
    const d1 = new Y.Doc(), d2 = new Y.Doc();
    link(d1, d2);
    const me = new Board(d1), other = new Board(d2);
    const mine = me.create(note());
    me.undo.stopCapturing();
    const theirs = other.create(note(300));
    other.update(theirs, { text: 'von Lena' });
    me.undo.undo();
    expect(me.get(mine)).toBeUndefined();
    expect(me.get(theirs)?.type).toBe('note');
    expect((me.get(theirs) as Note).text).toBe('von Lena');
  });

  it('then_concurrent_moves_of_the_same_object_converge', () => {
    const d1 = new Y.Doc(), d2 = new Y.Doc();
    const a = new Board(d1);
    const id = a.create(note());
    Y.applyUpdate(d2, Y.encodeStateAsUpdate(d1));
    const b = new Board(d2);
    a.update(id, { x: 100 });
    b.update(id, { x: 200 });
    Y.applyUpdate(d2, Y.encodeStateAsUpdate(d1));
    Y.applyUpdate(d1, Y.encodeStateAsUpdate(d2));
    expect(a.get(id)!.x).toBe(b.get(id)!.x);
  });

  it('then_changes_inside_one_action_form_one_undo_step_even_after_a_long_pause', async () => {
    const b = new Board();
    const id = b.create(note());
    b.undo.clear();
    b.beginAction();
    b.update(id, { x: 10 });
    await new Promise(r => setTimeout(r, 600));
    b.update(id, { x: 20 });
    b.endAction();
    expect(b.undo.captureTimeout).toBe(500);
    b.undo.undo();
    expect(b.get(id)!.x).toBe(0);
  });

  it('then_two_separate_actions_are_two_undo_steps_even_when_fast', () => {
    const b = new Board();
    const id = b.create(note());
    b.undo.clear();
    b.action(() => b.update(id, { x: 10 }));
    b.action(() => b.update(id, { x: 20 }));
    b.undo.undo();
    expect(b.get(id)!.x).toBe(10);
    b.undo.undo();
    expect(b.get(id)!.x).toBe(0);
  });

  it('then_a_nested_action_starts_its_own_undo_step_and_only_the_outer_end_restores_the_timeout', () => {
    const b = new Board();
    const id = b.create(note());
    b.undo.clear();
    b.beginAction();
    b.update(id, { x: 10 });
    b.beginAction();
    b.update(id, { x: 20 });
    b.endAction();
    expect(b.undo.captureTimeout).toBe(Infinity);
    b.update(id, { x: 30 });
    b.endAction();
    expect(b.undo.captureTimeout).toBe(500);
    b.undo.undo();
    expect(b.get(id)!.x).toBe(10);
    b.undo.undo();
    expect(b.get(id)!.x).toBe(0);
  });

  it('then_action_returns_the_result_and_ends_the_action_when_the_function_throws', () => {
    const b = new Board();
    const id = b.create(note());
    b.undo.clear();
    expect(b.action(() => 42)).toBe(42);
    expect(() =>
      b.action(() => {
        b.update(id, { x: 10 });
        throw new Error('Abbruch');
      }),
    ).toThrow('Abbruch');
    expect(b.undo.captureTimeout).toBe(500);
    b.undo.undo();
    expect(b.get(id)!.x).toBe(0);
    // Enden ohne begonnenes Gegenstück ist ein ungefährliches No-op.
    b.endAction();
    expect(b.undo.captureTimeout).toBe(500);
  });

  it('then_an_async_action_stays_open_until_its_promise_settles', async () => {
    const b = new Board();
    const id = b.create(note());
    b.undo.clear();
    await b.action(async () => {
      b.update(id, { x: 10 });
      await new Promise(r => setTimeout(r, 600));
      b.update(id, { x: 20 });
    });
    expect(b.undo.captureTimeout).toBe(500);
    b.undo.undo();
    expect(b.get(id)!.x).toBe(0);
  });

  it('then_meta_changes_are_not_part_of_undo', () => {
    const b = new Board();
    b.setMeta('name', 'Retro');
    b.undo.undo();
    expect(b.getMeta('name')).toBe('Retro');
  });
});

describe('Board_When_an_older_line_without_anchors_arrives', () => {
  it('then_it_gets_fixed_anchors_where_it_attaches_without_an_undo_step', async () => {
    // Älterer Stand: Linie mit gebundenen Enden ohne ax/ay, direkt im Dokument (wie aus einer alten Datei)
    const old = new Board();
    const a = old.create(note(0, 0));
    const c = old.create(note(400, 0));
    old.doc.transact(() => {
      const m = new Y.Map<unknown>();
      for (const [k, v] of Object.entries({ type: 'line', x: 0, y: 0, w: 0, h: 0, z: 9, from: { id: a, x: 0, y: 0 }, to: { id: c, x: 0, y: 0 }, style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2 })) m.set(k, v);
      old.objects.set('l', m);
    }, 'remote');
    const doc = new Y.Doc();
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(old.doc));
    const b = new Board(doc);
    await Promise.resolve();
    const line = b.get('l');
    expect(line?.type === 'line' && line.from).toMatchObject({ id: a, ax: 1, ay: 0.5 });
    expect(line?.type === 'line' && line.to).toMatchObject({ id: c, ax: 0, ay: 0.5 });
    expect(b.undo.canUndo()).toBe(false);
  });
});
