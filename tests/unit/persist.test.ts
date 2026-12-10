import { describe, expect, it } from 'vitest';
import { extractEmbedded } from '../../src/collab/persist';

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
