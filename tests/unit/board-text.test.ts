import { describe, expect, it } from 'vitest';
import { avoidWidow, NOTE_SPACING, noteSpacing } from '../../src/board/text';

// Feste Zeichenbreite wie in textfit.test.ts: 0,6 × Schriftgröße pro Zeichen.
const measure = (t: string, size: number) => t.length * size * 0.6;

describe('BoardText_When_the_last_line_holds_a_single_word', () => {
  it('then_the_previous_word_moves_down_without_changing_line_count', () => {
    const lines = ['aa bb cc', 'dd'];
    const out = avoidWidow(lines, 'aa bb cc dd', 10, 60, measure);
    expect(out).toEqual(['aa bb', 'cc dd']);
    expect(out.length).toBe(lines.length);
  });

  it('then_nothing_changes_when_the_moved_word_would_overflow', () => {
    // 'cc dd' = 5 Zeichen × 6 = 30 > 24
    expect(avoidWidow(['aa bb cc', 'dd'], 'aa bb cc dd', 10, 24, measure)).toEqual(['aa bb cc', 'dd']);
  });

  it('then_nothing_changes_across_a_char_broken_word', () => {
    // Quelle ohne Leerzeichen zwischen cc und dd: kein Wort verschieben.
    expect(avoidWidow(['aa bb cc', 'dd'], 'aa bb ccdd', 10, 60, measure)).toEqual(['aa bb cc', 'dd']);
  });

  it('then_a_last_line_with_two_or_more_words_stays_untouched', () => {
    expect(avoidWidow(['aa bb', 'cc dd'], 'aa bb cc dd', 10, 60, measure)).toEqual(['aa bb', 'cc dd']);
  });

  it('then_a_single_line_stays_untouched', () => {
    expect(avoidWidow(['aa'], 'aa', 10, 60, measure)).toEqual(['aa']);
  });
});

describe('NoteSpacing_When_the_text_uses_a_joined_script', () => {
  it('then_zero_is_used_for_Arabic_Hebrew_Hindi_and_mixed_text', () => {
    expect(noteSpacing('مرحبا بالعالم')).toBe(0);
    expect(noteSpacing('שלום עולם')).toBe(0);
    expect(noteSpacing('नमस्ते दुनिया')).toBe(0);
    expect(noteSpacing('Hello مرحبا')).toBe(0);
  });

  it('then_the_note_spacing_stays_for_Latin_umlauts_emoji_and_Chinese', () => {
    expect(noteSpacing('Hello world')).toBe(NOTE_SPACING);
    expect(noteSpacing('Grüße, Größe!')).toBe(NOTE_SPACING);
    expect(noteSpacing('❤️ ✈️')).toBe(NOTE_SPACING);
    expect(noteSpacing('你好世界')).toBe(NOTE_SPACING);
  });
});
