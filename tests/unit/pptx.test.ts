import { describe, expect, it } from 'vitest';
import {
  adaptSlide, buildPptx, collectPrims, crc32, decodeDataUrl, escXml, fitXf, presentationScale, primsToPptxShapes, slideSizeEmu, zipStore,
  type PptxText, type PptxTheme, type Prim,
} from '../../src/io/pptx';
import type { Obj } from '../../src/model/types';

const theme: PptxTheme = {
  rgba: name => (name === '--canvas' ? { color: 0xf0f8fd, alpha: 1 } : { color: 0x112233, alpha: 1 }),
  color: name => (name === '--canvas' ? 0xf0f8fd : 0x1c303f),
  num: (_name, fallback) => fallback,
  font: () => 'sans-serif',
  paperText: () => '--note-text',
};

const measure = (t: string, size: number) => t.length * size * 0.6;
const fakeText: PptxText = {
  measure: () => measure,
  layout: (t, boxW, _boxH, fontSize) => {
    const size = fontSize || 20;
    const lines: string[] = [];
    for (const para of t.split('\n')) {
      let line = '';
      for (const word of para.split(' ')) {
        const cand = line ? line + ' ' + word : word;
        if (measure(cand, size) <= boxW || !line) line = cand;
        else { lines.push(line); line = word; }
      }
      lines.push(line);
    }
    const lineHeight = Math.round(size * 1.3);
    return { lines, fontSize: size, lineHeight, height: lines.length * lineHeight };
  },
};

const PNG_B64 = 'data:image/png;base64,iVBORw0KGgo=';
const PNG_BYTES = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

/** Reads a stored ZIP back (local headers); throws on any CRC mismatch. */
function unzip(bytes: Uint8Array): Map<string, Uint8Array> {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Map<string, Uint8Array>();
  let off = 0;
  while (off + 4 <= bytes.length && dv.getUint32(off, true) === 0x04034b50) {
    const nameLen = dv.getUint16(off + 26, true);
    const extraLen = dv.getUint16(off + 28, true);
    const size = dv.getUint32(off + 18, true);
    const crc = dv.getUint32(off + 14, true);
    const name = new TextDecoder().decode(bytes.subarray(off + 30, off + 30 + nameLen));
    const data = bytes.slice(off + 30 + nameLen + extraLen, off + 30 + nameLen + extraLen + size);
    if (crc32(data) !== crc) throw new Error(`CRC mismatch for ${name}`);
    out.set(name, data);
    off += 30 + nameLen + extraLen + size;
  }
  return out;
}

describe('Pptx_When_writing_a_zip_archive', () => {
  it('then_crc32_matches_the_standard_check_value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it('then_stored_entries_roundtrip_through_the_central_directory', () => {
    const zip = zipStore([['a.txt', new TextEncoder().encode('Hallo')], ['dir/b.bin', PNG_BYTES]]);
    expect(new DataView(zip.buffer).getUint16(8, true)).toBe(0); // store, not deflate
    const entries = unzip(zip);
    expect(entries.get('a.txt')!.length).toBe(5);
    expect([...entries.get('dir/b.bin')!]).toEqual([...PNG_BYTES]);
    // End-of-central-directory record is present and counts match.
    const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    expect(dv.getUint32(zip.length - 22, true)).toBe(0x06054b50);
    expect(dv.getUint16(zip.length - 22 + 10, true)).toBe(2);
  });
});

describe('Pptx_When_escaping_user_text', () => {
  it('then_markup_characters_are_escaped_and_controls_dropped', () => {
    expect(escXml('<b>&"x"</b>')).toBe('&lt;b&gt;&amp;"x"&lt;/b&gt;');
    expect(escXml('a"b', true)).toBe('a&quot;b');
    expect(escXml('a\u0001b')).toBe('ab');
  });
});

describe('Pptx_When_choosing_the_slide_size', () => {
  it('then_fixed_ratios_use_the_standard_emu_sizes', () => {
    expect(slideSizeEmu('16:9', { x: 0, y: 0, w: 10, h: 10 })).toEqual({ cx: 12192000, cy: 6858000 });
    expect(slideSizeEmu('4:3', { x: 0, y: 0, w: 10, h: 10 })).toEqual({ cx: 9144000, cy: 6858000 });
  });

  it('then_original_uses_the_first_area_aspect_without_distortion', () => {
    expect(slideSizeEmu('orig', { x: 0, y: 0, w: 800, h: 400 })).toEqual({ cx: 12192000, cy: 6096000 });
    expect(slideSizeEmu('orig', { x: 0, y: 0, w: 400, h: 800 })).toEqual({ cx: 3429000, cy: 6858000 });
    expect(slideSizeEmu('orig', { x: 0, y: 0, w: 0, h: 0 })).toEqual({ cx: 12192000, cy: 6858000 });
  });

  it('then_the_fit_centers_content_with_a_uniform_scale', () => {
    const xf = fitXf({ x: 100, y: 100, w: 200, h: 100 }, { cx: 1000, cy: 1000 });
    expect(xf.s).toBe(5);
    expect(xf.ox + 100 * xf.s).toBe(0);
    expect(xf.oy + 100 * xf.s).toBe(250);
    expect(xf.oy + 200 * xf.s).toBe(750);
  });
});

describe('Pptx_When_limiting_presentation_zoom', () => {
  const size = slideSizeEmu('16:9', { x: 0, y: 0, w: 1, h: 1 });
  const text = (size: number, label = 'Text'): Prim => ({
    k: 'text', box: { x: 0, y: 0, w: 300, h: 90 }, lines: [label], size, lh: size,
    align: 'left', color: { c: 0, a: 1 }, bold: false, font: 'ui',
  });

  it('then_a_headline_alone_targets_48pt_but_body_text_takes_priority', () => {
    const title = text(64);
    expect(presentationScale([title, text(8, ' ')], size) * 64 / 12700).toBe(48);
    expect(presentationScale([title, text(16)], size) * 16 / 12700).toBe(18);
  });

  it('then_a_photo_can_fill_nine_tenths_of_either_axis', () => {
    for (const [w, h] of [[1200, 400], [400, 1200]]) {
      const scale = presentationScale([{ k: 'img', box: { x: 0, y: 0, w, h }, src: PNG_B64 }], size);
      expect(Math.max(w * scale / size.cx, h * scale / size.cy)).toBeCloseTo(0.9);
    }
  });

  it('then_wide_and_tall_boards_still_fit_without_extra_shrinking', () => {
    const max = presentationScale([text(16)], size);
    for (const [w, h] of [[1364, 224], [264, 764]]) {
      const area = { x: -33, y: 530, w, h };
      const layout = adaptSlide([], area, size.cx / size.cy, undefined, size.cy / max);
      expect(fitXf(layout.area, size).s).toBeCloseTo(fitXf(area, size).s);
    }
  });
});

describe('Pptx_When_scaling_slide_primitives', () => {
  it('then_every_element_uses_the_same_uniform_transform', () => {
    const group = { x: 1, y: 2, w: 3, h: 4 };
    const ink = { c: 0x112233, a: 1 };
    const prims: Prim[] = [
      { k: 'path', box: group, prst: 'rect', close: true, fill: ink, stroke: ink, sw: 2, group },
      { k: 'text', box: group, lines: ['Skaliert'], size: 16, lh: 21, align: 'left', color: ink, bold: false, font: 'ui', group },
      { k: 'conn', a: { x: 1, y: 2 }, b: { x: 4, y: 6 }, stroke: ink, sw: 2 },
      { k: 'img', box: { x: 5, y: 6, w: 7, h: 8 }, src: PNG_B64 },
      { k: 'path', box: group, pts: [1, 2, 4, 6], close: false, stroke: ink, sw: 2 },
      { k: 'path', box: group, curve: [1, 2, 2, 3, 3, 4, 4, 6], close: false, stroke: ink, sw: 2 },
    ];
    const xml = primsToPptxShapes(prims, { ox: 1000, oy: 2000, s: 10000 }, () => 'rId4');
    expect(xml).toContain('<a:off x="11000" y="22000"/><a:ext cx="30000" cy="40000"/>');
    expect(xml).toContain('<a:chOff x="11000" y="22000"/><a:chExt cx="30000" cy="40000"/>');
    expect(xml).toContain('sz="1260"');
    expect(xml).toContain('<a:ln w="20000">');
    expect(xml).toContain('<a:off x="51000" y="62000"/><a:ext cx="70000" cy="80000"/>');
    expect(xml).toContain('<a:path w="30000" h="40000"><a:moveTo><a:pt x="0" y="0"/></a:moveTo><a:lnTo><a:pt x="30000" y="40000"/></a:lnTo>');
    expect(xml).toContain('<a:cubicBezTo><a:pt x="10000" y="10000"/><a:pt x="20000" y="20000"/><a:pt x="30000" y="40000"/></a:cubicBezTo>');
  });
});

describe('Pptx_When_decoding_local_media', () => {
  it('then_data_urls_decode_and_remote_sources_stay_out', () => {
    const dec = decodeDataUrl(PNG_B64);
    expect(dec?.ext).toBe('png');
    expect([...dec!.bytes]).toEqual([...PNG_BYTES]);
    expect(decodeDataUrl('https://example.invalid/x.png')).toBeNull();
    expect(decodeDataUrl('blob:http://localhost/123')).toBeNull();
  });
});

const boardObjs: Obj[] = [
  { id: 'n1', type: 'note', x: 0, y: 0, w: 200, h: 160, z: 1, color: 'yellow', text: 'Hallo Welt', fontSize: 16, align: 'center', votes: ['v1', 'v2'] },
  { id: 'l1', type: 'line', x: 0, y: 0, w: 0, h: 0, z: 2, from: { x: 250, y: 20 }, to: { x: 380, y: 120 }, style: 'curve', startCap: 'none', endCap: 'arrow', color: 'dark', width: 2, label: 'Pfeil' },
  { id: 'i1', type: 'image', x: 0, y: 220, w: 100, h: 60, z: 3, src: PNG_B64 },
  { id: 'i2', type: 'image', x: 200, y: 220, w: 100, h: 60, z: 4, src: 'https://example.invalid/secret.png' },
  { id: 'c1', type: 'comment', x: 400, y: 300, w: 32, h: 32, z: 5, resolved: false, entries: [{ author: 'SecretAuthor', color: '#ff0000', text: 'SecretComment', time: 1 }] },
];
const get = (id: string) => boardObjs.find(o => o.id === id);
const AREA = { x: -100, y: -100, w: 1200, h: 900 };

describe('Pptx_When_collecting_slide_primitives', () => {
  it('then_notes_lines_and_local_images_become_shared_primitives', () => {
    const prims = collectPrims(boardObjs, AREA, null, get, theme, fakeText);
    const texts = prims.flatMap(p => (p.k === 'text' ? [p.lines.join(' ')] : []));
    expect(texts.some(t => t.includes('Hallo Welt'))).toBe(true);
    expect(texts).toContain('2'); // vote count only, never the voters
    expect(texts.some(t => t.includes('Pfeil'))).toBe(true);
    expect(prims.some(p => p.k === 'path' && 'curve' in p && !!p.curve)).toBe(true);
    expect(prims.some(p => p.only === 'svg' && p.k === 'path')).toBe(true); // SVG arrowhead chevron
    expect(prims.some(p => p.k === 'img' && p.src === PNG_B64)).toBe(true);
    expect(prims.some(p => p.k === 'img' && p.src.startsWith('http'))).toBe(false);
  });

  it('then_comment_bodies_and_authors_never_become_primitives', () => {
    const prims = collectPrims(boardObjs, AREA, null, get, theme, fakeText);
    const dump = JSON.stringify(prims);
    expect(dump).not.toContain('SecretComment');
    expect(dump).not.toContain('SecretAuthor');
  });

  it('then_a_selection_excludes_everything_unselected', () => {
    const prims = collectPrims(boardObjs, AREA, new Set(['n1']), get, theme, fakeText);
    const dump = JSON.stringify(prims);
    expect(dump).toContain('Hallo Welt');
    expect(dump).not.toContain('Pfeil');
    expect(dump).not.toContain('SecretComment');
  });
});

describe('Pptx_When_building_the_package', () => {
  const prims1: Prim[] = [
    { k: 'text', box: { x: 0, y: 0, w: 200, h: 21 }, lines: ['Grüße <b>&'], size: 16, lh: 21, align: 'left', color: { c: 0x111111, a: 1 }, bold: false, font: 'ui' },
    { k: 'conn', a: { x: 0, y: 40 }, b: { x: 120, y: 90 }, stroke: { c: 0x111111, a: 1 }, sw: 2, tail: 'arrow' },
    { k: 'img', box: { x: 0, y: 120, w: 100, h: 60 }, src: PNG_B64 },
  ];
  const prims2: Prim[] = [
    { k: 'text', box: { x: 0, y: 0, w: 200, h: 21 }, lines: ['ZweiteFolge'], size: 16, lh: 21, align: 'left', color: { c: 0x111111, a: 1 }, bold: false, font: 'ui' },
  ];
  const bytes = buildPptx([
    { area: { x: 0, y: 0, w: 400, h: 300 }, prims: prims1, bg: { c: 0xf0f8fd, a: 1 } },
    { area: { x: 0, y: 0, w: 400, h: 300 }, prims: prims2, bg: { c: 0xf0f8fd, a: 1 } },
    { area: { x: 0, y: 0, w: 400, h: 300 }, prims: prims1, png: PNG_BYTES, bg: { c: 0xf0f8fd, a: 1 } },
  ], slideSizeEmu('16:9', { x: 0, y: 0, w: 1, h: 1 }));
  const entries = unzip(bytes);
  const text = (name: string) => new TextDecoder().decode(entries.get(name)!);

  it('then_the_package_has_master_layout_theme_and_one_slide_per_input', () => {
    for (const name of ['[Content_Types].xml', '_rels/.rels', 'ppt/presentation.xml', 'ppt/themes/theme1.xml', 'ppt/slideMasters/slideMaster1.xml', 'ppt/slideLayouts/slideLayout1.xml', 'ppt/slides/slide1.xml', 'ppt/slides/slide2.xml', 'ppt/media/slide3.png', 'ppt/media/slide3.svg', 'ppt/media/image1.png']) {
      expect(entries.has(name), name).toBe(true);
    }
    const pres = text('ppt/presentation.xml');
    expect(pres).toContain('cx="12192000" cy="6858000"');
    expect(pres.match(/<p:sldId /g)).toHaveLength(3);
  });

  it('then_slides_carry_native_text_shapes_and_the_svg_extension', () => {
    const s1 = text('ppt/slides/slide1.xml');
    expect(s1).toContain('<a:t>Grüße &lt;b&gt;&amp;</a:t>');
    expect(s1).not.toContain('asvg:svgBlip');
    const vector = text('ppt/slides/slide3.xml');
    expect(vector).toContain('asvg:svgBlip');
    expect(vector).not.toContain('<p:sp>');
    expect(vector).toContain('{96DAC541-7B7A-43D3-8B79-37D633B846F1}');
    expect(vector).toContain('http://schemas.microsoft.com/office/drawing/2016/SVG/main');
    expect(s1).toContain('<p:cxnSp>');
    expect(s1).toContain('tailEnd');
    expect(text('ppt/slides/_rels/slide1.xml.rels')).toContain('media/image1.png');
    expect(text('ppt/slides/_rels/slide3.xml.rels')).toContain('media/slide3.png');
    expect(text('ppt/slides/_rels/slide3.xml.rels')).toContain('media/slide3.svg');
  });

  it('then_each_slide_is_isolated_and_media_are_real_bytes', () => {
    expect(text('ppt/slides/slide1.xml')).not.toContain('ZweiteFolge');
    expect(text('ppt/slides/slide2.xml')).not.toContain('Grüße');
    expect([...entries.get('ppt/media/slide3.png')!]).toEqual([...PNG_BYTES]);
    expect([...entries.get('ppt/media/image1.png')!]).toEqual([...PNG_BYTES]);
    const svg = text('ppt/media/slide3.svg');
    expect(svg).toContain('<svg');
    expect(svg).toContain('Grüße &lt;b&gt;&amp;');
    expect(svg).toContain('data:image/png;base64,');
    expect(text('[Content_Types].xml')).toContain('Extension="svg"');
    expect(text('[Content_Types].xml')).toContain('presentationml.slide+xml');
  });
});

describe('Pptx_When_adapting_slide_layout', () => {
  const box = { x: 0, y: 0, w: 400, h: 300 };
  it('then_group_members_move_together_and_images_keep_their_shape', () => {
    const group = [boardObjs[0], boardObjs[2]].map(o => ({ ...o, group: 'A' }));
    const { items, area } = adaptSlide(group, box, 2);
    expect(area).toEqual({ ...box, w: 600 });
    expect(items[0]).toMatchObject({ x: 50, y: 0, w: 200, h: 160 });
    expect(items[1]).toMatchObject({ x: 50, y: 220, w: 100, h: 60 });
    expect(group[0].x).toBe(0);
  });

  it('then_vertical_growth_remaps_free_points_bends_and_labels', () => {
    const line = { ...boardObjs[1], waypoints: [120, 60], ctrl: [40, 90, 60, 120], labelAt: [100, 30] };
    const { area, items } = adaptSlide([line], box, 2 / 3);
    expect(area).toEqual({ ...box, h: 600 });
    expect(items[0]).toMatchObject({ from: { x: 250, y: 40 }, to: { x: 380, y: 240 },
      waypoints: [120, 120], ctrl: [40, 180, 60, 240], labelAt: [100, 60] });
  });
});

it('Pptx_When_widening_a_frame_then_bound_connectors_follow_the_moved_notes', () => {
  const frame: Obj = { type: 'frame', id: 'f', title: 'T', x: 0, y: 30, w: 400, h: 800, z: 0, fill: 'white' };
  const a = { ...boardObjs[0], x: 10, y: 80, w: 100, h: 120 };
  const b = { ...a, id: 'b', x: 290 };
  const line: Obj = { type: 'line', id: 'l', x: 0, y: 0, w: 0, h: 0, z: 3, style: 'straight',
    from: { id: a.id, x: 110, y: 140, ax: 1, ay: .5 }, to: { id: b.id, x: 290, y: 140, ax: 0, ay: .5 },
    startCap: 'none', endCap: 'arrow', color: 'dark', width: 2 };
  const { items, area } = adaptSlide([frame, a, b, line], { x: 0, y: 0, w: 400, h: 830 }, 2, frame);
  expect(area).toEqual({ x: 0, y: 0, w: 432, h: 216 });
  expect(items[0]).toMatchObject({ y: 30, w: 432, h: 186 });
  const prims = collectPrims(items, area, null, id => items.find(o => o.id === id), theme, fakeText);
  const connector = prims.find(p => p.k === 'conn');
  expect(connector?.a.x).toBeCloseTo(items[1].x + 100 + 6);
  expect(connector?.b.x).toBeCloseTo(items[2].x - 6 - line.width * 1.6); // Allow for the native arrowhead.
});
