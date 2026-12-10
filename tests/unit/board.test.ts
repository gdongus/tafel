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

  it('then_meta_changes_are_not_part_of_undo', () => {
    const b = new Board();
    b.setMeta('name', 'Retro');
    b.undo.undo();
    expect(b.getMeta('name')).toBe('Retro');
  });
});
