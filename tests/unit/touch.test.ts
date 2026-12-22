import { describe, expect, it } from 'vitest';
import type { App } from '../../src/app';
import { connectObjects, createAt, isConnectable } from '../../src/commands';
import { Board } from '../../src/model/board';
import type { Obj } from '../../src/model/types';
import { AppState } from '../../src/state';

/** Minimale App für die Einfüge- und Verbindungshilfen (ohne Renderer). */
function fakeApp() {
  const board = new Board();
  const state = new AppState();
  const app = {
    board,
    state,
    me: { id: 'local', name: 'Ich', color: '#3b82f6' },
    viewCenter: () => ({ x: 1000, y: 500 }),
  } as unknown as App;
  return { app, board, state };
}

const note = (x: number, y: number, text = '') => ({ type: 'note', x, y, w: 120, h: 120, color: 'yellow', text, fontSize: 0, align: 'left' }) as const;

describe('Touch_When_creating_at_the_centre', () => {
  it('then_a_note_is_centred_on_the_given_spot', () => {
    const { app, board } = fakeApp();
    const id = createAt(app, 'note', { x: 1000, y: 500 }, true);
    const o = board.get(id)!;
    expect([o.x, o.y]).toEqual([936, 436]);
  });

  it('then_repeating_the_same_spot_shifts_right_and_down_by_24_each_time', () => {
    const { app, board } = fakeApp();
    const a = board.get(createAt(app, 'note', { x: 1000, y: 500 }, true))!;
    const b = board.get(createAt(app, 'note', { x: 1000, y: 500 }, true))!;
    const c = board.get(createAt(app, 'note', { x: 1000, y: 500 }, true))!;
    expect([b.x - a.x, b.y - a.y]).toEqual([24, 24]);
    expect([c.x - b.x, c.y - b.y]).toEqual([24, 24]);
  });

  it('then_shape_text_stamp_comment_and_frame_use_the_click_offsets', () => {
    const { app, board, state } = fakeApp();
    state.shapeKind = 'rect';
    const shape = board.get(createAt(app, 'shape', { x: 1000, y: 500 }, true))!;
    expect([shape.x, shape.y, shape.w, shape.h]).toEqual([900, 440, 200, 120]);
    const text = board.get(createAt(app, 'text', { x: 1000, y: 500 }, true))!;
    expect([text.x, text.y]).toEqual([1000, 485]);
    const stamp = board.get(createAt(app, 'stamp', { x: 1000, y: 500 }, true))!;
    expect([stamp.x, stamp.y]).toEqual([968, 468]);
    const comment = board.get(createAt(app, 'comment', { x: 1000, y: 500 }, true))!;
    expect([comment.x, comment.y]).toEqual([1000, 500]);
    const frame = board.get(createAt(app, 'frame', { x: 1000, y: 500 }, true))!;
    expect([frame.x, frame.y, frame.w, frame.h]).toEqual([520, 200, 960, 600]);
  });
});

describe('Touch_When_connecting_without_a_pointer', () => {
  it('then_only_notes_text_shapes_images_and_stamps_are_connectable', () => {
    const base = { id: 'x', x: 0, y: 0, w: 10, h: 10, z: 1 };
    const mk = (type: Obj['type']) => ({ ...base, type }) as unknown as Obj;
    for (const t of ['note', 'text', 'shape', 'image', 'stamp'] as const) expect(isConnectable(mk(t)), t).toBe(true);
    for (const t of ['line', 'pen', 'comment', 'frame'] as const) expect(isConnectable(mk(t)), t).toBe(false);
  });

  it('then_connect_creates_a_selected_centre_anchored_line_with_the_current_style_in_one_undo_step', () => {
    const { app, board, state } = fakeApp();
    const a = board.create(note(0, 0));
    const b = board.create(note(300, 100));
    board.undo.clear();
    state.lineStyle = 'elbow';
    const id = connectObjects(app, a, b);
    const line = board.get(id)!;
    expect(line.type).toBe('line');
    if (line.type === 'line') {
      expect(line.style).toBe('elbow');
      expect(line.from).toMatchObject({ id: a, x: 60, y: 60, ax: 0.5, ay: 0.5 });
      expect(line.to).toMatchObject({ id: b, x: 360, y: 160, ax: 0.5, ay: 0.5 });
    }
    expect([...state.selection]).toEqual([id]);
    board.undo.undo();
    expect(board.get(id)).toBeUndefined();
    expect(board.get(a)).toBeTruthy();
  });
});
