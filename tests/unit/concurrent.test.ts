import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { Board } from '../../src/model/board';
import { validateUpdate } from '../../src/io/validate';
import type { CommentEntry, Note } from '../../src/model/types';

const note = (text = '', over: Partial<Note> = {}): Omit<Note, 'id' | 'z'> => ({
  type: 'note', x: 0, y: 0, w: 176, h: 176, color: 'yellow', text, fontSize: 0, align: 'center', ...over,
});
const entry = (text: string, time: number, author = 'A'): CommentEntry => ({ author, color: '#e5484d', text, time });

/** Legt ein Objekt in der alten Form direkt ins Dokument (wie aus einer alten Datei). */
function legacyObject(doc: Y.Doc, id: string, fields: Record<string, unknown>): void {
  doc.transact(() => {
    const m = new Y.Map<unknown>();
    for (const [k, v] of Object.entries(fields)) m.set(k, v);
    doc.getMap<Y.Map<unknown>>('objects').set(id, m);
  }, 'remote');
}

/** Zwei Boards aus demselben Stand; danach werden Updates nur noch von Hand ausgetauscht. */
function syncedPair(build: (b: Board) => void): { a: Board; b: Board; d1: Y.Doc; d2: Y.Doc } {
  const d1 = new Y.Doc();
  const a = new Board(d1);
  build(a);
  a.undo.clear();
  const d2 = new Y.Doc();
  Y.applyUpdate(d2, Y.encodeStateAsUpdate(d1));
  const b = new Board(d2);
  b.undo.clear();
  return { a, b, d1, d2 };
}

function exchange(d1: Y.Doc, d2: Y.Doc): void {
  Y.applyUpdate(d2, Y.encodeStateAsUpdate(d1), 'remote');
  Y.applyUpdate(d1, Y.encodeStateAsUpdate(d2), 'remote');
}

const votesOf = (b: Board, id: string): string[] => [...(((b.get(id) as Note).votes ?? []) as string[])].sort();

describe('Concurrent_When_people_vote_at_the_same_time', () => {
  it('then_both_votes_survive', () => {
    const { a, b, d1, d2 } = syncedPair(x => x.create(note()));
    const id = a.all()[0].id;
    a.toggleVote(id, 'u1');
    b.toggleVote(id, 'u2');
    exchange(d1, d2);
    expect(votesOf(a, id)).toEqual(['u1', 'u2']);
    expect(votesOf(b, id)).toEqual(['u1', 'u2']);
  });

  it('then_votes_in_the_old_array_and_per_person_keys_merge', () => {
    const { a, b, d1, d2 } = syncedPair(x => x.create(note()));
    const id = a.all()[0].id;
    a.update(id, { votes: ['u1'] } as Partial<Note>);
    b.toggleVote(id, 'u2');
    exchange(d1, d2);
    expect(votesOf(a, id)).toEqual(['u1', 'u2']);
    expect(votesOf(b, id)).toEqual(['u1', 'u2']);
  });

  it('then_taking_back_a_vote_from_the_old_array_only_removes_that_person', () => {
    const { a, b, d1, d2 } = syncedPair(() => undefined);
    legacyObject(d1, 'n1', { type: 'note', x: 0, y: 0, w: 176, h: 176, z: 1, color: 'yellow', text: 'Alt', fontSize: 0, align: 'center', votes: ['u1', 'u2'] });
    Y.applyUpdate(d2, Y.encodeStateAsUpdate(d1), 'remote');
    const b2 = b; // gleiches Board-Objekt: Cache folgt dem Dokument
    void b2;
    a.toggleVote('n1', 'u1');
    b.toggleVote('n1', 'u3');
    exchange(d1, d2);
    expect(votesOf(a, 'n1')).toEqual(['u2', 'u3']);
    expect(votesOf(b, 'n1')).toEqual(['u2', 'u3']);
  });

  it('then_undoing_a_vote_restores_only_that_vote', () => {
    const b = new Board();
    const id = b.create(note());
    b.undo.stopCapturing();
    b.toggleVote(id, 'u1');
    b.undo.undo();
    expect(votesOf(b, id)).toEqual([]);
  });
});

describe('Concurrent_When_people_comment_at_the_same_time', () => {
  function commentPair() {
    const p = syncedPair(x => x.create({ type: 'comment', x: 0, y: 0, w: 0, h: 0, entries: [], resolved: false }));
    return { ...p, id: p.a.all()[0].id };
  }
  const entriesOf = (b: Board, id: string): CommentEntry[] => {
    const o = b.get(id);
    return o?.type === 'comment' ? o.entries : [];
  };

  it('then_both_entries_survive_in_time_order', () => {
    const { a, b, d1, d2, id } = commentPair();
    a.addEntry(id, entry('später', 200));
    b.addEntry(id, entry('früher', 100, 'B'));
    exchange(d1, d2);
    expect(entriesOf(a, id).map(e => e.text)).toEqual(['früher', 'später']);
    expect(entriesOf(b, id).map(e => e.text)).toEqual(['früher', 'später']);
  });

  it('then_deleting_an_old_entry_keeps_a_concurrent_new_one', () => {
    const { a, b, d1, d2 } = syncedPair(() => undefined);
    legacyObject(d1, 'c1', { type: 'comment', x: 0, y: 0, w: 0, h: 0, z: 1, entries: [entry('alt', 10)], resolved: false });
    Y.applyUpdate(d2, Y.encodeStateAsUpdate(d1), 'remote');
    a.update('c1', { entries: [] } as never);
    b.addEntry('c1', entry('neu', 20, 'B'));
    exchange(d1, d2);
    expect(entriesOf(a, 'c1').map(e => e.text)).toEqual(['neu']);
    expect(entriesOf(b, 'c1').map(e => e.text)).toEqual(['neu']);
  });

  it('then_deleting_one_entry_removes_only_its_key', () => {
    const { a, b, d1, d2, id } = commentPair();
    a.addEntry(id, entry('von A', 300));
    b.addEntry(id, entry('von B', 400, 'B'));
    exchange(d1, d2);
    expect(entriesOf(a, id).map(e => e.text)).toEqual(['von A', 'von B']);
    a.removeEntry(id, entry('von B', 400, 'B'));
    exchange(d1, d2);
    expect(entriesOf(b, id).map(e => e.text)).toEqual(['von A']);
  });

  it('then_a_comment_created_with_a_first_entry_keeps_it_and_gets_its_own_keys', () => {
    const b = new Board();
    const id = b.create({ type: 'comment', x: 0, y: 0, w: 0, h: 0, entries: [entry('erster', 5)], resolved: false });
    expect(entriesOf(b, id).map(e => e.text)).toEqual(['erster']);
    const raw = b.objects.get(id)!;
    expect(raw.get('entries')).toEqual([]);
    expect([...raw.keys()].some(k => k.startsWith('e:'))).toBe(true);
  });
});

describe('Concurrent_When_people_edit_the_same_text', () => {
  it('then_changes_at_different_places_both_survive', () => {
    const { a, b, d1, d2 } = syncedPair(x => x.create(note('Hallo Welt')));
    const id = a.all()[0].id;
    a.update(id, { text: 'Hallo Welt!' } as Partial<Note>);
    b.update(id, { text: 'Hallo liebe Welt' } as Partial<Note>);
    exchange(d1, d2);
    expect((a.get(id) as Note).text).toBe('Hallo liebe Welt!');
    expect((b.get(id) as Note).text).toBe('Hallo liebe Welt!');
  });

  it('then_an_old_object_without_text_type_gains_one_on_the_first_write', async () => {
    const { a, b, d1, d2 } = syncedPair(() => undefined);
    legacyObject(d1, 'n1', { type: 'note', x: 0, y: 0, w: 176, h: 176, z: 1, color: 'yellow', text: 'Hallo Welt', fontSize: 0, align: 'center' });
    Y.applyUpdate(d2, Y.encodeStateAsUpdate(d1), 'remote');
    // Beide Seiten schreiben erstmals gleichzeitig: Jede legt ihren eigenen Y.Text an.
    a.update('n1', { text: 'Hallo Welt!' } as Partial<Note>);
    b.update('n1', { text: 'Hallo liebe Welt' } as Partial<Note>);
    exchange(d1, d2);
    // Die Verliererseite schreibt ihre Eingaben in einer Mikroaufgabe in den behaltenen
    // Y.Text zurück; danach noch einmal austauschen.
    await Promise.resolve();
    await Promise.resolve();
    exchange(d1, d2);
    expect((a.get('n1') as Note).text).toBe('Hallo liebe Welt!');
    expect((b.get('n1') as Note).text).toBe('Hallo liebe Welt!');
  });

  it('then_undoing_a_text_edit_restores_the_old_text', () => {
    const b = new Board();
    const id = b.create(note('Hallo'));
    b.undo.stopCapturing();
    b.update(id, { text: 'Hallo!' } as Partial<Note>);
    b.undo.undo();
    expect((b.get(id) as Note).text).toBe('Hallo');
  });

  it('then_undoing_a_text_edit_on_an_old_object_restores_the_old_string', () => {
    const doc = new Y.Doc();
    legacyObject(doc, 'n1', { type: 'note', x: 0, y: 0, w: 176, h: 176, z: 1, color: 'yellow', text: 'Alt', fontSize: 0, align: 'center' });
    const b = new Board(doc);
    b.undo.stopCapturing();
    b.update('n1', { text: 'Neu' } as Partial<Note>);
    expect((b.get('n1') as Note).text).toBe('Neu');
    b.undo.undo();
    expect((b.get('n1') as Note).text).toBe('Alt');
  });
});

describe('Concurrent_When_reading_or_copying_objects', () => {
  it('then_an_old_object_reads_exactly_as_before', () => {
    const doc = new Y.Doc();
    legacyObject(doc, 'n1', { type: 'note', x: 1, y: 2, w: 176, h: 176, z: 3, color: 'pink', text: 'Alt', fontSize: 0, align: 'left', votes: ['u1'] });
    legacyObject(doc, 'c1', { type: 'comment', x: 0, y: 0, w: 0, h: 0, z: 4, entries: [entry('hi', 7)], resolved: true });
    const b = new Board(doc);
    expect(b.get('n1')).toMatchObject({ type: 'note', text: 'Alt', votes: ['u1'] });
    expect(Object.keys(b.get('n1')!)).not.toContain('t');
    const c = b.get('c1')!;
    expect(c.type === 'comment' && c.entries).toEqual([entry('hi', 7)]);
    expect(Object.keys(c).some(k => k.startsWith('e:'))).toBe(false);
  });

  it('then_no_helper_keys_leak_into_read_results', () => {
    const b = new Board();
    const n = b.create(note('Hallo', { votes: ['u1'] }));
    b.toggleVote(n, 'u2');
    const c = b.create({ type: 'comment', x: 0, y: 0, w: 0, h: 0, entries: [entry('hi', 1)], resolved: false });
    for (const id of [n, c]) {
      const keys = Object.keys(b.get(id)!);
      expect(keys).not.toContain('t');
      expect(keys).not.toContain('t0');
      expect(keys.some(k => k.startsWith('v:') || k.startsWith('e:'))).toBe(false);
    }
    expect(votesOf(b, n)).toEqual(['u1', 'u2']);
  });

  it('then_an_old_reader_still_sees_text_as_a_string_after_new_writes', () => {
    const b = new Board();
    const id = b.create(note('Hallo'));
    b.update(id, { text: 'Hallo Welt' } as Partial<Note>);
    const raw = b.objects.get(id)!;
    const oldView = Object.fromEntries(raw);
    expect(typeof oldView.text).toBe('string');
    expect(oldView.text).toBe('Hallo Welt');
  });

  it('then_a_copy_from_the_read_result_gets_fresh_structures', () => {
    const b = new Board();
    const orig = b.create(note('Hallo'));
    b.toggleVote(orig, 'u1');
    const read = b.get(orig) as Note;
    const { id: _id, z: _z, ...rest } = read;
    const copyId = b.create({ ...rest, x: 300 } as never);
    b.update(copyId, { text: 'Kopie' } as Partial<Note>);
    expect((b.get(orig) as Note).text).toBe('Hallo');
    expect((b.get(copyId) as Note).text).toBe('Kopie');
    expect(b.objects.get(copyId)).not.toBe(b.objects.get(orig));
    expect(b.objects.get(copyId)!.get('t')).toBeInstanceOf(Y.Text);
    expect(b.objects.get(copyId)!.get('t')).not.toBe(b.objects.get(orig)!.get('t'));
  });

  it('then_a_state_with_new_structures_passes_validation_and_reopens', () => {
    const b = new Board();
    const n = b.create(note('Neu'));
    b.toggleVote(n, 'u1');
    const c = b.create({ type: 'comment', x: 0, y: 0, w: 0, h: 0, entries: [], resolved: false });
    b.addEntry(c, entry('hi', 1));
    const bytes = Y.encodeStateAsUpdate(b.doc);
    expect(() => validateUpdate(bytes)).not.toThrow();
    const doc2 = new Y.Doc();
    Y.applyUpdate(doc2, bytes, 'import');
    const reopened = new Board(doc2);
    expect((reopened.get(n) as Note).text).toBe('Neu');
    expect(votesOf(reopened, n)).toEqual(['u1']);
    const rc = reopened.get(c);
    expect(rc?.type === 'comment' && rc.entries.map(e => e.text)).toEqual(['hi']);
  });
});
