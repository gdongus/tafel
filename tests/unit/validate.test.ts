import * as Y from 'yjs';
import { describe, expect, it } from 'vitest';
import { MAX_FILE_BYTES, MAX_OBJECTS, validateObjects, validateUpdate } from '../../src/io/validate';

const note = (over: Record<string, unknown> = {}) => ({
  id: 'n1', type: 'note', x: 1, y: 2, w: 100, h: 80, z: 1,
  color: 'yellow', text: 'Hallo', fontSize: 16, align: 'center', ...over,
});
const image = (over: Record<string, unknown> = {}) => ({
  id: 'i1', type: 'image', x: 0, y: 0, w: 50, h: 40, z: 2,
  src: 'data:image/png;base64,AAA', ...over,
});
const validSet = () => [
  note(),
  { id: 't1', type: 'text', x: 0, y: 0, w: 100, h: 20, z: 1, text: 'Text', fontSize: 22, bold: false, color: 'dark', align: 'left' },
  { id: 's1', type: 'shape', x: 0, y: 0, w: 100, h: 80, z: 1, kind: 'rect', fill: 'white', stroke: 'dark', strokeWidth: 2, text: '', fontSize: 16 },
  { id: 'l1', type: 'line', x: 0, y: 0, w: 10, h: 10, z: 1, from: { x: 0, y: 0 }, to: { id: 'n1', x: 5, y: 5, ax: 0.5, ay: 0 }, style: 'straight', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2 },
  { id: 'p1', type: 'pen', x: 0, y: 0, w: 10, h: 10, z: 1, points: [0, 0, 5, 5], color: 'dark', width: 2, highlighter: false },
  { id: 'f1', type: 'frame', x: 0, y: 0, w: 200, h: 150, z: 0, title: 'Rahmen', fill: 'white' },
  image(),
  { id: 'c1', type: 'comment', x: 0, y: 0, w: 32, h: 32, z: 1, entries: [{ author: 'A', color: '#e5484d', text: 'Hi', time: 42 }], resolved: false },
  { id: 'st1', type: 'stamp', x: 0, y: 0, w: 64, h: 64, z: 1, emoji: '👍' },
];

function stateWith(objs: Array<[string, Record<string, unknown>]>): Uint8Array {
  const doc = new Y.Doc();
  const map = doc.getMap<Y.Map<unknown>>('objects');
  for (const [id, fields] of objs) {
    const m = new Y.Map<unknown>();
    for (const [k, v] of Object.entries(fields)) m.set(k, v);
    map.set(id, m);
  }
  const bytes = Y.encodeStateAsUpdate(doc);
  doc.destroy();
  return bytes;
}

describe('Validate_When_importing_board_data', () => {
  it('then_valid_objects_pass', () => {
    expect(() => validateObjects(validSet())).not.toThrow();
  });

  it('then_unknown_extra_fields_pass', () => {
    expect(() => validateObjects([note({ futureField: 123 })])).not.toThrow();
  });

  it('then_an_unknown_type_fails', () => {
    expect(() => validateObjects([note({ type: 'video' })])).toThrow(/Objekttyp/);
  });

  it('then_a_non_finite_number_fails', () => {
    expect(() => validateObjects([note({ x: Number.NaN })])).toThrow(/x/);
    expect(() => validateObjects([note({ w: Infinity })])).toThrow(/w/);
  });

  it('then_non_finite_pen_points_fail', () => {
    const pen = { id: 'p1', type: 'pen', x: 0, y: 0, w: 1, h: 1, z: 1, points: [0, Number.NaN], color: 'dark', width: 2, highlighter: false };
    expect(() => validateObjects([pen])).toThrow(/Punkte|points/);
  });

  it('then_a_line_with_a_non_finite_endpoint_fails', () => {
    const line = { id: 'l1', type: 'line', x: 0, y: 0, w: 1, h: 1, z: 1, from: { x: Infinity, y: 0 }, to: { x: 1, y: 1 }, style: 'straight', startCap: 'none', endCap: 'none', color: 'dark', width: 2 };
    expect(() => validateObjects([line])).toThrow(/x/);
  });

  it('then_a_line_with_manual_routing_and_label_passes', () => {
    const line = { id: 'l1', type: 'line', x: 0, y: 0, w: 1, h: 1, z: 1, from: { x: 0, y: 0 }, to: { x: 9, y: 9 }, style: 'elbow', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2, waypoints: [1, 2, 3, 4], ctrl: [1, 2, 3, 4], label: 'Fluss', labelAt: [5, 6] };
    expect(() => validateObjects([line])).not.toThrow();
  });

  it('then_a_line_with_broken_manual_routing_fails', () => {
    const line = { id: 'l1', type: 'line', x: 0, y: 0, w: 1, h: 1, z: 1, from: { x: 0, y: 0 }, to: { x: 9, y: 9 }, style: 'elbow', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2, waypoints: [1, Number.NaN] };
    expect(() => validateObjects([line])).toThrow(/waypoints|Punkte/);
  });

  it('then_a_non_string_text_fails', () => {
    expect(() => validateObjects([note({ text: 42 })])).toThrow(/text/);
  });

  it('then_an_external_image_source_fails', () => {
    expect(() => validateObjects([image({ src: 'https://example.com/x.png' })])).toThrow(/Bildquelle/);
  });

  it('then_a_non_string_image_source_fails', () => {
    expect(() => validateObjects([image({ src: 42 })])).toThrow(/src/);
  });

  it('then_too_many_objects_fail', () => {
    expect(() => validateObjects(Array.from({ length: MAX_OBJECTS + 1 }, () => note()))).toThrow(/Zu viele Objekte/);
  });

  it('then_an_oversized_file_fails', () => {
    expect(() => validateObjects([note()], MAX_FILE_BYTES + 1)).toThrow(/zu groß/);
  });

  it('then_a_valid_state_update_passes', () => {
    const { id: _id, ...fields } = note();
    expect(() => validateUpdate(stateWith([['n1', fields]]))).not.toThrow();
  });

  it('then_a_broken_state_update_fails', () => {
    expect(() => validateUpdate(new Uint8Array([1, 2, 3]))).toThrow();
  });

  it('then_a_state_with_an_external_image_fails', () => {
    const { id: _id, src: _src, ...fields } = image();
    expect(() => validateUpdate(stateWith([['i1', { ...fields, src: 'https://example.com/x.png' }]]))).toThrow(/Bildquelle/);
  });

  it('then_a_state_with_an_unknown_type_fails', () => {
    const { id: _id, ...fields } = note({ type: 'video' });
    expect(() => validateUpdate(stateWith([['n1', fields]]))).toThrow(/Objekttyp/);
  });
});
