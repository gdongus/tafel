import { beforeEach, describe, expect, it, vi } from 'vitest';
import { formatHash, newKey, parseHash, recentBoards, rememberBoard, resolveKey } from '../../src/collab/session';

describe('Session_When_formatting_a_hash', () => {
  it('then_a_missing_key_throws_instead_of_encoding_undefined', () => {
    expect(() => formatHash({ boardId: 'abcd1234', key: undefined as unknown as string })).toThrow();
  });

  it('then_a_valid_session_roundtrips', () => {
    const s = { boardId: 'abcd1234', key: 'secretkey1' };
    expect(parseHash(formatHash(s))).toEqual(s);
  });

  it('then_a_hash_without_a_key_is_rejected', () => {
    expect(parseHash('#b=abcd1234')).toBeNull();
  });
});

describe('Session_When_remembering_boards', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });

  it('then_the_list_keeps_100_boards_instead_of_dropping_to_20', () => {
    for (let i = 0; i < 105; i++) rememberBoard({ boardId: `board-${i}`, key: 'secretkey999' }, `Board ${i}`);
    const list = recentBoards();
    expect(list).toHaveLength(100);
    expect(list[0].boardId).toBe('board-104');
    expect(list.map(r => r.boardId)).toContain('board-5');
    expect(list.map(r => r.boardId)).not.toContain('board-4');
  });
});

describe('Session_When_resolving_a_key_for_a_board_file', () => {
  it('then_a_new_key_is_generated_when_none_is_known', () => {
    expect(newKey().length).toBeGreaterThanOrEqual(8);
    expect(resolveKey('unbekannt123').length).toBeGreaterThanOrEqual(8);
  });
});
