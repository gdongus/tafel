import { describe, expect, it } from 'vitest';
import { autoFontMax, fitFontSize, wrap } from '../../src/model/textfit';

// Feste Zeichenbreite: 0,6 × Schriftgröße pro Zeichen.
const measure = (t: string, size: number) => t.length * size * 0.6;

describe('Textfit_When_text_gets_longer', () => {
  it('then_the_font_size_shrinks_so_the_text_fits', () => {
    const short = fitFontSize('Hallo', 140, 140, measure);
    const long = fitFontSize('Lange Texte werden automatisch kleiner gesetzt, damit sie in die Notiz passen.', 140, 140, measure);
    expect(short).toBeGreaterThan(long);
    const lines = wrap('Lange Texte werden automatisch kleiner gesetzt, damit sie in die Notiz passen.', long, 140, measure);
    expect(lines.length * long * 1.3).toBeLessThanOrEqual(140);
  });

  it('then_long_words_are_broken_instead_of_overflowing', () => {
    const lines = wrap('Donaudampfschifffahrtsgesellschaft', 10, 60, measure);
    expect(lines.every(l => measure(l, 10) <= 60)).toBe(true);
    expect(lines.join('')).toBe('Donaudampfschifffahrtsgesellschaft');
  });

  it('then_explicit_line_breaks_are_kept', () => {
    expect(wrap('a\nb', 10, 100, measure)).toEqual(['a', 'b']);
  });

  it('then_words_stay_whole_when_a_smaller_size_fits_them', () => {
    const size = fitFontSize('Kundeninterviews auswerten', 144, 144, measure);
    const lines = wrap('Kundeninterviews auswerten', size, 144, measure);
    expect(lines).toEqual(['Kundeninterviews', 'auswerten']);
  });

  it('then_a_word_too_long_even_at_small_sizes_is_still_broken', () => {
    const size = fitFontSize('Donaudampfschifffahrtsgesellschaftskapitän', 60, 60, measure);
    expect(size).toBeGreaterThanOrEqual(8);
    const lines = wrap('Donaudampfschifffahrtsgesellschaftskapitän', size, 60, measure);
    expect(lines.length * size * 1.3).toBeLessThanOrEqual(60);
  });
});

describe('Textfit_When_a_short_text_sits_in_a_note', () => {
  it('then_the_automatic_size_stays_moderate_and_grows_with_the_note', () => {
    // Standardnotiz 128 mit 16 Rand: Textfeld 96
    const small = fitFontSize('Aufgabe 1', 96, 96, measure, 8, autoFontMax(96, 96));
    expect(small).toBeLessThanOrEqual(24);
    expect(small).toBeGreaterThanOrEqual(18);
    // große Notiz: weiterhin große Schrift
    expect(autoFontMax(376, 376)).toBeGreaterThanOrEqual(64);
  });
});

it('Textfit_When_wrapping_then_graphemes_stay_intact_even_in_narrow_boxes', () => {
  const units = ['👨‍👩‍👧‍👦', '👩🏽‍💻', '🇩🇪', '🙂', 'e\u0301', '字'];
  expect(wrap(units.join(''), 10, 6, measure)).toEqual(units);
});

it('Textfit_When_a_url_fits_on_two_lines_then_auto_keeps_the_maximum', () => {
  expect(fitFontSize('https://a.test', 120, 100, measure, 8, 20, false)).toBe(20);
});
