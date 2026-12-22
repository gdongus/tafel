import { describe, expect, it } from 'vitest';
import { GifDecoder, gifInfo, MAX_GIF_PIXELS } from '../../src/board/gif';
import { textClipped } from '../../src/board/text';
import { validateObjects } from '../../src/io/validate';
import { buildGif, fullFrame, solid } from '../gif-fixture';

const RED: [number, number, number] = [255, 0, 0];
const GREEN: [number, number, number] = [0, 200, 0];
const BLUE: [number, number, number] = [0, 0, 255];
const BLACK: [number, number, number] = [10, 10, 10];
const FARBEN = [BLACK, RED, GREEN, BLUE];

function rgba(dec: GifDecoder, frameIndex: number): number[] {
  let f: ReturnType<GifDecoder['next']> = null;
  for (let i = 0; i <= frameIndex; i++) f = dec.next();
  return f ? [...f.rgba] : [];
}
const px = (rgbaArr: number[], i: number) => rgbaArr.slice(i * 4, i * 4 + 4);

describe('Gif_When_decoding_built_files', () => {
  it('then_the_classic_one_by_one_transparent_gif_decodes', () => {
    const bytes = Uint8Array.from(atob('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'), c => c.charCodeAt(0));
    const dec = new GifDecoder(bytes);
    expect(dec.width).toBe(1);
    expect(dec.height).toBe(1);
    expect(dec.frames).toBe(1);
    expect(dec.next()?.rgba).toEqual(new Uint8ClampedArray([0, 0, 0, 0]));
  });

  it('then_two_frames_keep_their_colours_and_delays', () => {
    const bytes = buildGif({ width: 2, height: 1, palette: FARBEN, frames: [
      fullFrame(2, 1, 1, { delayCs: 50 }),
      fullFrame(2, 1, 2, { delayCs: 1 }),
    ] });
    const dec = new GifDecoder(bytes);
    const f1 = dec.next()!;
    expect(px([...f1.rgba], 0)).toEqual([255, 0, 0, 255]);
    expect(f1.delayMs).toBe(500);
    const f2 = dec.next()!;
    expect(px([...f2.rgba], 1)).toEqual([0, 200, 0, 255]);
    expect(f2.delayMs).toBe(100); // 1 cs = 10 ms < 20 ms zählt als 100 ms
  });

  it('then_decoding_loops_back_to_the_first_frame', () => {
    const bytes = buildGif({ width: 1, height: 1, palette: FARBEN, frames: [fullFrame(1, 1, 1), fullFrame(1, 1, 2)] });
    const dec = new GifDecoder(bytes);
    expect(dec.next()?.rgba[0]).toBe(255);
    expect(dec.next()?.rgba[1]).toBe(200);
    expect(dec.next()?.rgba[0]).toBe(255);
  });

  it('then_a_zero_delay_counts_as_100_ms', () => {
    const bytes = buildGif({ width: 1, height: 1, palette: FARBEN, frames: [fullFrame(1, 1, 1, { delayCs: 0 })] });
    expect(new GifDecoder(bytes).next()?.delayMs).toBe(100);
  });

  it('then_transparent_pixels_leave_the_previous_frame', () => {
    const bytes = buildGif({ width: 2, height: 1, palette: FARBEN, frames: [
      fullFrame(2, 1, 1),
      { x: 1, y: 0, w: 1, h: 1, indices: [0], transIndex: 0 },
    ] });
    const all = rgba(new GifDecoder(bytes), 1);
    expect(px(all, 0)).toEqual([255, 0, 0, 255]);
    expect(px(all, 1)).toEqual([255, 0, 0, 255]);
  });

  it('then_disposal_1_keeps_the_frame_and_disposal_2_clears_it', () => {
    const mk = (disposal: number) => buildGif({ width: 4, height: 1, palette: FARBEN, frames: [
      fullFrame(4, 1, 1),
      { x: 1, y: 0, w: 2, h: 1, indices: [2, 2], disposal },
      { x: 0, y: 0, w: 1, h: 1, indices: [3] },
    ] });
    const keep = rgba(new GifDecoder(mk(1)), 2);
    expect(px(keep, 1)).toEqual([0, 200, 0, 255]);
    const cleared = rgba(new GifDecoder(mk(2)), 2);
    expect(px(cleared, 0)).toEqual([0, 0, 255, 255]);
    expect(px(cleared, 1)).toEqual([0, 0, 0, 0]);
    expect(px(cleared, 2)).toEqual([0, 0, 0, 0]);
    expect(px(cleared, 3)).toEqual([255, 0, 0, 255]);
  });

  it('then_disposal_3_restores_the_frame_before_it', () => {
    const bytes = buildGif({ width: 4, height: 1, palette: FARBEN, frames: [
      fullFrame(4, 1, 1),
      { x: 1, y: 0, w: 2, h: 1, indices: [2, 2], disposal: 3 },
      { x: 0, y: 0, w: 1, h: 1, indices: [3] },
    ] });
    const all = rgba(new GifDecoder(bytes), 2);
    expect(px(all, 0)).toEqual([0, 0, 255, 255]);
    expect(px(all, 1)).toEqual([255, 0, 0, 255]);
    expect(px(all, 3)).toEqual([255, 0, 0, 255]);
  });

  it('then_a_local_palette_overrides_the_global_one', () => {
    const bytes = buildGif({ width: 1, height: 1, palette: FARBEN, frames: [
      fullFrame(1, 1, 1),
      { x: 0, y: 0, w: 1, h: 1, indices: [1], palette: [BLACK, BLUE] },
    ] });
    expect(px(rgba(new GifDecoder(bytes), 1), 0)).toEqual([0, 0, 255, 255]);
  });

  it('then_interlaced_rows_land_in_the_right_order', () => {
    const palette = Array.from({ length: 8 }, (_, i): [number, number, number] => [i * 30, 0, 0]);
    const indices = Array.from({ length: 8 }, (_, r) => solid(2, 1, r)).flat();
    const bytes = buildGif({ width: 2, height: 8, palette, frames: [{ x: 0, y: 0, w: 2, h: 8, indices, interlace: true }] });
    const all = rgba(new GifDecoder(bytes), 0);
    for (let r = 0; r < 8; r++) expect(px(all, r * 2)[0]).toBe(r * 30);
  });

  it('then_a_real_world_gif_from_imagemagick_decodes', () => {
    // Mit ImageMagick erzeugt (12x8, 2 Frames, Delay 30 cs): links rot/rechts blau, dann gelb/grün.
    const bytes = Uint8Array.from(atob('R0lGODlhDAAIAPEAAP8AAAAA/////wAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQAHgAAACH/C0ltYWdlTWFnaWNrDmdhbW1hPTAuNDU0NTQ1ACwAAAAADAAIAAACEIQfqYeabNyDMkBQb6ZSywIAIfkEAB4AAAAh/wtJbWFnZU1hZ2ljaw5nYW1tYT0wLjQ1NDU0NQAsAAAAAAwACACB//8AAIAA////AAAAAgqEH6nL7Q+jnLMAADs='), c => c.charCodeAt(0));
    const dec = new GifDecoder(bytes);
    expect(dec.frames).toBe(2);
    const f1 = dec.next()!;
    expect(f1.delayMs).toBe(300);
    expect(px([...f1.rgba], 0)).toEqual([255, 0, 0, 255]);
    expect(px([...f1.rgba], 11)).toEqual([0, 0, 255, 255]);
    expect(px([...f1.rgba], 12 * 7 + 11)).toEqual([0, 0, 255, 255]);
    const f2 = dec.next()!;
    expect(px([...f2.rgba], 0)).toEqual([255, 255, 0, 255]);
    expect(px([...f2.rgba], 6)).toEqual([0, 128, 0, 255]);
    expect(px([...f2.rgba], 12 * 7)).toEqual([0, 128, 0, 255]);
  });

  it('then_frame_count_is_bounded_per_loop', () => {
    const frames = Array.from({ length: 1005 }, (_, i) => fullFrame(1, 1, i === 0 ? 1 : 2));
    const dec = new GifDecoder(buildGif({ width: 1, height: 1, palette: FARBEN, frames }));
    let last: ReturnType<GifDecoder['next']> = null;
    for (let i = 0; i < 1001; i++) last = dec.next();
    // Nach 1000 Frames beginnt die Schleife von vorn, statt der Datei endlos zu folgen.
    expect(last?.rgba[0]).toBe(255);
  });
});

describe('Gif_When_the_file_is_broken', () => {
  it('then_garbage_never_throws_and_yields_no_frame', () => {
    const dec = new GifDecoder(Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]));
    expect(dec.next()).toBeNull();
    expect(new GifDecoder(new Uint8Array(0)).next()).toBeNull();
  });

  it('then_a_truncated_second_frame_keeps_the_first', () => {
    const bytes = buildGif({ width: 2, height: 1, palette: FARBEN, frames: [fullFrame(2, 1, 1), fullFrame(2, 1, 2)] });
    const cut = bytes.slice(0, bytes.length - 4);
    const dec = new GifDecoder(cut);
    const first = dec.next();
    expect(first?.rgba[0]).toBe(255);
    const firstCopy = [...first!.rgba];
    expect(dec.next()).toBeNull();
    expect(firstCopy[0]).toBe(255);
    expect(dec.frames).toBe(0); // Scan erkennt die abgeschnittene Datei
  });

  it('then_an_oversized_canvas_is_refused', () => {
    const w = 3000, h = 2000;
    expect(w * h).toBeGreaterThan(MAX_GIF_PIXELS);
    const bytes = Uint8Array.from([
      ...[...'GIF89a'].map(c => c.charCodeAt(0)),
      w & 255, w >> 8, h & 255, h >> 8, 0, 0, 0, 0x3b,
    ]);
    const dec = new GifDecoder(bytes);
    expect(dec.next()).toBeNull();
    expect(gifInfo(bytes)).toEqual({ width: w, height: h, frames: 0 });
  });

  it('then_an_invalid_minimum_code_size_is_refused', () => {
    const bytes = buildGif({ width: 1, height: 1, palette: FARBEN, frames: [fullFrame(1, 1, 1, { minCode: 12 })] });
    expect(new GifDecoder(bytes).next()).toBeNull();
  });

  it('then_a_frame_with_huge_dimensions_is_refused_without_allocating', () => {
    const bytes = Uint8Array.from([
      ...[...'GIF89a'].map(c => c.charCodeAt(0)),
      10, 0, 10, 0, 0, 0, 0,
      0x2c, 0, 0, 0, 0, 255, 255, 255, 255, 0, 2, 1, 44, 0, 0x3b,
    ]);
    const dec = new GifDecoder(bytes);
    expect(() => dec.next()).not.toThrow();
    expect(dec.next()).toBeNull();
  });
});

describe('GifInfo_When_scanning_a_file', () => {
  it('then_it_counts_frames_and_dimensions', () => {
    const bytes = buildGif({ width: 3, height: 2, palette: FARBEN, frames: [fullFrame(3, 2, 1), fullFrame(3, 2, 2), fullFrame(3, 2, 3)] });
    expect(gifInfo(bytes)).toEqual({ width: 3, height: 2, frames: 3 });
  });

  it('then_a_truncated_file_has_no_info', () => {
    const bytes = buildGif({ width: 2, height: 1, palette: FARBEN, frames: [fullFrame(2, 1, 1)] });
    expect(gifInfo(bytes.slice(0, bytes.length - 3))).toBeNull();
    expect(gifInfo(Uint8Array.from([71, 73, 70]))).toBeNull();
  });
});

describe('TextClipped_When_a_line_does_not_fully_fit', () => {
  const measure = (t: string, size: number) => t.length * size * 0.6;
  it('then_height_overflow_is_clipped_but_exact_fit_is_not', () => {
    expect(textClipped(['aa'], 21, 100, 20, measure, 16)).toBe(true);
    expect(textClipped(['aa'], 21, 100, 21, measure, 16)).toBe(false);
  });
  it('then_width_overflow_is_clipped', () => {
    expect(textClipped(['aaaaaaaaaa'], 21, 50, 100, measure, 16)).toBe(true);
    expect(textClipped(['aa'], 21, 50, 100, measure, 16)).toBe(false);
    expect(textClipped([], 0, 50, 100, measure, 16)).toBe(false);
  });
});

describe('Validate_When_an_image_is_an_animated_gif', () => {
  it('then_a_gif_data_url_passes', () => {
    expect(() => validateObjects([{ id: 'i1', type: 'image', x: 0, y: 0, w: 10, h: 10, z: 1, src: 'data:image/gif;base64,R0lGODlhAQABAAAAADs=' }])).not.toThrow();
  });
});
