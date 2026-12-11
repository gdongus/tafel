import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { extractEmbedded, persist } from '../../src/collab/persist';

const tag = (body: string) => `<script type="application/json" id="tafel-state">${body}</script>`;

describe('Embedded_When_reading_an_exported_file', () => {
  it('then_the_real_state_is_found_even_if_the_code_contains_the_tag_text', () => {
    // Der eingebettete Programmcode enthält den Tag-Text als Zeichenkette.
    const code = `<script type="module">const t = '<script type="application/json" id="tafel-state">' + x;<\\/script></script>`;
    const html = `<html><body>${code}${tag('{"v":1,"update":"AAA="}')}</body></html>`;
    expect(extractEmbedded(html)).toEqual({ v: 1, update: 'AAA=' });
  });

  it('then_a_file_without_state_yields_null', () => {
    expect(extractEmbedded('<html><body><script type="module">"<script type=\\"application/json\\" id=\\"tafel-state\\">"</script></body></html>')).toBeNull();
  });
});

describe('Persist_When_storing_a_board', () => {
  beforeEach(() => {
    // Node-Umgebung ohne Fenster-Listener; die Fehlerfälle laufen im Browser (e2e).
    vi.stubGlobal('addEventListener', () => {});
    vi.stubGlobal('removeEventListener', () => {});
  });
  it('then_the_state_goes_from_loading_to_saved', async () => {
    const doc = new Y.Doc();
    const store = persist(doc, { boardId: 'unitpersist1', key: 'secretkey999' });
    expect(store.state()).toBe('loading');
    await store.ready;
    await vi.waitFor(() => expect(store.state()).toBe('saved'));
    await store.destroy();
    doc.destroy();
  });

  it('then_the_state_is_session_without_indexeddb', async () => {
    const original = (globalThis as { indexedDB?: unknown }).indexedDB;
    Object.defineProperty(globalThis, 'indexedDB', { value: undefined, configurable: true });
    try {
      const doc = new Y.Doc();
      const store = persist(doc, { boardId: 'unitpersist2', key: 'secretkey999' });
      expect(store.state()).toBe('session');
      await store.ready;
      await store.destroy();
      doc.destroy();
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: original, configurable: true });
    }
  });
});
