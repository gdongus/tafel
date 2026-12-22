import { describe, expect, it } from 'vitest';
import type { App } from '../../src/app';
import { Board } from '../../src/model/board';
import { bringToFront, group, sendToBack, toggleVote, ungroup } from '../../src/commands';
import { TEMPLATES, insertTemplate, type Template } from '../../src/io/templates';
import { union } from '../../src/model/geom';
import type { NewObj, Rect } from '../../src/model/types';

const note = (x: number, y: number, extra: Partial<NewObj> = {}): NewObj => ({
  type: 'note', x, y, w: 128, h: 128, color: 'yellow', text: 'x', fontSize: 16, align: 'left', ...extra,
}) as NewObj;

function fakeApp(board: Board, sel: string[], center = { x: 0, y: 0 }) {
  const zoomed: Rect[] = [];
  const app = {
    board,
    selected: () => sel.map(id => board.get(id)!).filter(Boolean),
    state: { selection: new Set(sel), select: (ids: string[]) => { sel = [...ids]; }, emit: () => {}, clearSelection: () => {} },
    viewCenter: () => center,
    zoomToRect: (r: Rect) => { zoomed.push(r); },
    viewW: 1280, viewH: 800,
  } as unknown as App;
  return { app, zoomed, getSel: () => sel, setSel: (ids: string[]) => { sel = [...ids]; } };
}

describe('Templates_When_inserted', () => {
  it('then_centred_on_the_view_when_the_margin_is_free', () => {
    const board = new Board();
    const existingId = board.create(note(5000, 5000));
    const { app } = fakeApp(board, [], { x: 0, y: 0 });
    const ids = insertTemplate(app, TEMPLATES[0]);
    const objs = board.all().filter(o => o.id !== existingId);
    const b = union(objs.map(o => ({ x: o.x, y: o.y, w: o.w, h: o.h })))!;
    expect(b.x + b.w / 2).toBeCloseTo(0);
    expect(b.y + b.h / 2).toBeCloseTo(0);
    expect(ids.length).toBe(objs.length);
  });

  it('then_right_of_all_content_with_top_aligned_when_the_centre_is_occupied', () => {
    const board = new Board();
    const existing = board.create(note(-100, -200));
    const other = board.create({ ...note(900, 300) });
    const all = union(board.all().map(o => ({ x: o.x, y: o.y, w: o.w, h: o.h })))!;
    const { app, zoomed } = fakeApp(board, [], { x: 0, y: 0 });
    insertTemplate(app, TEMPLATES[0]);
    const added = board.all().filter(o => o.id !== existing && o.id !== other);
    const b = union(added.map(o => ({ x: o.x, y: o.y, w: o.w, h: o.h })))!;
    expect(b.x).toBe(all.x + all.w + 80);
    expect(b.y).toBe(all.y);
    // Die Ansicht zoomt wie bisher auf die neue Vorlage (mit 40er-Rand).
    expect(zoomed[0].x).toBe(b.x - 40);
    expect(zoomed[0].y).toBe(b.y - 40);
  });

  it('then_right_of_all_content_when_only_the_40_margin_touches', () => {
    const board = new Board();
    // Vorlage (retro) ist um die Mitte zentriert; eine Notiz 30 rechts davon berührt nur den Rand.
    const t: Template = { id: 'x', name: 'x', description: 'x', build: (x, y) => [note(x, y)] };
    const existingId = board.create(note(64 + 20, -64));
    const { app } = fakeApp(board, [], { x: 0, y: 0 });
    insertTemplate(app, t);
    const added = board.all().filter(o => o.id !== existingId);
    expect(added).toHaveLength(1);
    expect(added[0].x).toBe(84 + 128 + 80);
  });
});

describe('Locked_When_reordering_grouping_or_voting', () => {
  function setup() {
    const board = new Board();
    const locked = board.create(note(0, 0, { locked: true } as Partial<NewObj>));
    const free = board.create(note(200, 0));
    const free2 = board.create(note(400, 0));
    const f = fakeApp(board, [locked, free, free2]);
    return { board, locked, free, free2, ...f };
  }

  it('then_bringToFront_and_sendToBack_skip_locked', () => {
    const { board, locked, free, app } = setup();
    const lz = board.get(locked)!.z;
    bringToFront(app);
    expect(board.get(locked)!.z).toBe(lz);
    expect(board.get(free)!.z).toBeGreaterThan(lz + 2);
    const fz = board.get(free)!.z;
    sendToBack(app);
    expect(board.get(locked)!.z).toBe(lz);
    expect(board.get(free)!.z).toBeLessThan(fz);
  });

  it('then_group_needs_two_unlocked_and_ungroup_skips_locked', () => {
    const { board, locked, free, free2, app, setSel } = setup();
    setSel([locked, free]);
    group(app);
    expect(board.get(locked)?.group).toBeUndefined();
    expect(board.get(free)?.group).toBeUndefined();
    setSel([locked, free, free2]);
    group(app);
    const g = board.get(free)!.group;
    expect(g).toBeTruthy();
    expect(board.get(free2)!.group).toBe(g);
    expect(board.get(locked)?.group).toBeUndefined();
    ungroup(app);
    expect(board.get(free)?.group).toBeUndefined();
    expect(board.get(free2)?.group).toBeUndefined();
  });

  it('then_toggleVote_skips_locked_notes', () => {
    const { board, locked, free, app, setSel } = setup();
    setSel([locked, free, free2Of(board)]);
    toggleVote(app, 'v1');
    expect(board.get(locked)?.type === 'note' ? (board.get(locked) as { votes?: string[] }).votes : undefined).toBeUndefined();
    expect((board.get(free) as { votes?: string[] }).votes).toEqual(['v1']);
  });

  function free2Of(board: Board): string {
    return board.all()[2].id;
  }
});
