import { describe, expect, it } from 'vitest';
import { formatHash, newKey, parseHash, resolveKey } from '../../src/collab/session';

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

describe('Session_When_resolving_a_key_for_a_board_file', () => {
  it('then_a_new_key_is_generated_when_none_is_known', () => {
    expect(newKey().length).toBeGreaterThanOrEqual(8);
    expect(resolveKey('unbekannt123').length).toBeGreaterThanOrEqual(8);
  });
});
