import { afterEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { Collab } from '../../src/collab/collab';

function makeCollab(): Collab {
  vi.stubGlobal('addEventListener', () => {});
  const doc = new Y.Doc();
  return new Collab(doc, { boardId: 'sigtest99', key: 'secretkey999' }, { id: 'u1', name: 'Test', color: '#fff' }, [], true);
}

function setProvider(collab: Collab, connected: boolean | null): void {
  (collab as unknown as { provider: unknown }).provider =
    connected === null ? null : { signalingConns: [{ connected }] };
}

describe('Collab_When_live_without_a_signaling_connection', () => {
  afterEach(() => vi.useRealTimers());

  it('then_the_status_becomes_unreachable_after_ten_seconds', () => {
    vi.useFakeTimers();
    const collab = makeCollab();
    expect(collab.status()).not.toBe('unreachable');
    vi.advanceTimersByTime(9_000);
    expect(collab.status()).not.toBe('unreachable');
    vi.advanceTimersByTime(2_000);
    expect(collab.status()).toBe('unreachable');
  });

  it('then_a_connected_signaling_server_resets_the_timer', () => {
    vi.useFakeTimers();
    const collab = makeCollab();
    collab.status();
    vi.advanceTimersByTime(11_000);
    expect(collab.status()).toBe('unreachable');
    setProvider(collab, true);
    expect(collab.status()).toBe('connecting');
    setProvider(collab, null);
    expect(collab.status()).not.toBe('unreachable');
    vi.advanceTimersByTime(11_000);
    expect(collab.status()).toBe('unreachable');
  });
});
