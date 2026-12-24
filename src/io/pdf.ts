import type { App } from '../app';
import type { Rect } from '../model/types';
import license from '../fonts/OFL.txt?raw';
import { roboto } from '../fonts/roboto';
import { face350, face700 } from '../fonts/metrics';
import { noteSpacing } from '../board/text';
import { paint } from './pdf-paint';

export interface PdfPen {
  raw(s: string): void;
  color(rgb: number, alpha?: number, stroke?: boolean): void;
  text(text: string, x: number, y: number, size: number, width: number, bold?: boolean): void;
  image(src: string, x: number, y: number, w: number, h: number): void;
  emoji(text: string, x: number, y: number, w: number, h: number): void;
}

const num = (x: number) => Number(x.toFixed(5));
const hex = (n: number) => n.toString(16).padStart(4, '0');
const segmenter = new Intl.Segmenter();
const unicode = (s: string) => s.split('').map(c => hex(c.charCodeAt(0))).join('');
const bytes = (s: string) => new TextEncoder().encode(s);

async function zip(data: BlobPart) {
  const compressed = new Blob([data]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(compressed).arrayBuffer());
}

// Only photos, joined scripts and glyphs missing from the offline font use image objects.
// `aspect` is the width to height ratio of a text image, 0 for a photo.
async function raster(src: string, aspect: number, color: number, bold?: boolean) {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d')!;
  if (aspect) {
    // Browsers limit the canvas width, so a very long line gets a lower resolution.
    const h = c.height = Math.min(192, Math.ceil(8192 / aspect));
    c.width = Math.ceil(h * aspect);
    ctx.fillStyle = '#' + color.toString(16).padStart(6, '0');
    ctx.font = (bold ? 700 : 350) + ' ' + h * .75 + 'px "Tafel Roboto", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(src, c.width / 2, h / 2, c.width);
  } else {
    const img = new Image();
    img.src = src;
    await img.decode();
    const scale = Math.min(1, 4096 / Math.max(img.width, img.height));
    c.width = Math.max(1, img.width * scale);
    c.height = Math.max(1, img.height * scale);
    ctx.drawImage(img, 0, 0, c.width, c.height);
  }
  return ctx.getImageData(0, 0, c.width, c.height);
}

export async function buildPdf(app: App, areas: Rect[], only: Set<string> | Array<Set<string> | null> | null, title: string, clipsList?: Array<Map<string, Rect[]> | null>): Promise<Blob> {
  const objects: BlobPart[] = [];
  const add = (data: BlobPart) => objects.push(data);
  // Image IDs are reserved while painting. Their binary data is filled in after decoding.
  const stream = (dict: string, data: Uint8Array<ArrayBuffer>, id = add('')) => {
    objects[id - 1] = new Blob(['<< ' + dict + ' /Length ' + data.length + ' >>\nstream\n', data, '\nendstream']);
    return id;
  };
  const tree = add('');
  const root = add(`<< /Type /Catalog /Pages ${tree} 0 R >>`);
  const info = add(`<< /Title <feff${unicode(title)}> /Producer (tafel) >>`);
  async function embedFont(bold: boolean) {
    const { glyphs, widths, bbox } = bold ? face700 : face350;
    const name = bold ? 'Roboto-Bold' : 'Roboto-Regular';
    const font = await roboto(bold);
    const file = stream('/Length1 ' + font.length + ' /TafelLicense <feff' + unicode(license) + '>', font);
    const descriptor = add(`<< /Type /FontDescriptor /FontName /${name} /Flags 4 /FontBBox [${bbox.join(' ')}] /ItalicAngle 0 /Ascent 928 /Descent -244 /CapHeight 711 /StemV ${bold ? 120 : 70} /FontFile2 ${file} 0 R >>`);
    const cid = add(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${name} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /CIDToGIDMap /Identity /FontDescriptor ${descriptor} 0 R /W [0 [${widths.join(' ')}]] >>`);
    const pairs = glyphs.split('').map((c, i) => c === '\0' ? '' : '<' + hex(i) + '> <' + unicode(c) + '>').filter(Boolean);
    let map = '/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def /CMapName /Tafel def /CMapType 2 def 1 begincodespacerange <0000> <ffff> endcodespacerange\n';
    while (pairs.length) {
      const part = pairs.splice(0, 100);
      map += part.length + ' beginbfchar\n' + part.join('\n') + '\nendbfchar\n';
    }
    const cmap = stream('', bytes(map + 'endcmap CMapName currentdict /CMap defineresource pop end end'));
    return add(`<< /Type /Font /Subtype /Type0 /BaseFont /${name} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${cmap} 0 R >>`);
  }
  const faces = new Map<string, number>();
  const images = new Map<string, number>();
  const pages = [];
  for (const [page, area] of areas.entries()) {
    const [w, h] = area.w >= area.h ? [842, 595] : [595, 842];
    const scale = Math.min(w / area.w, h / area.h);
    const ops: string[] = [];
    const raw = (s: string) => { ops.push(s); };
    const fonts = new Set<string>();
    const states = new Map<string, string>();
    const pending = new Map<string, { src: string; aspect: number; color: number; bold?: boolean }>();
    let fill = 0;
    const image = (src: string, x: number, y: number, w: number, h: number, aspect = 0, bold = false) => {
      const key = aspect ? [fill, bold, aspect.toFixed(2), src] + '' : src;
      pending.set(key, { src, aspect, color: fill, bold });
      if (!images.has(key)) images.set(key, add(''));
      raw(`q ${w} 0 0 ${-h} ${x} ${y + h} cm /I${images.get(key)} Do Q`);
    };
    const pen: PdfPen = {
      raw, image,
      emoji: (s, x, y, w, h) => image(s, x, y, w, h, 1),
      color(rgb, alpha = 1, stroke = false) {
        if (!stroke) fill = rgb;
        const key = stroke ? 'CA' : 'ca';
        const name = key + Math.round(alpha * 1000);
        states.set(name, `/${name} << /${key} ${num(alpha)} >>`);
        raw('/' + name + ' gs ' + [16, 8, 0].map(n => num((rgb >> n & 255) / 255)).join(' ') + (stroke ? ' RG' : ' rg'));
      },
      text(s, x, y, size, width, bold) {
        if (!s || width <= 0) return;
        // ActualText keeps a mixed-script line searchable even with individual bitmap glyphs.
        const { glyphs, widths } = bold ? face700 : face350;
        const key = bold ? 'B' : 'F';
        fonts.add(key);
        // Joined and right-to-left scripts need shaping, so such a line stays in one piece.
        const joined = !noteSpacing(s);
        const chars = joined ? [s] : Array.from(segmenter.segment(s.normalize()), g => g.segment);
        const ids = chars.map(c => c.length === 1 ? glyphs.indexOf(c) : -1);
        const fallback = ids.some(id => id <= 0);
        const total = ids.reduce((n, id) => n + (widths[id] ?? 1000), 0);
        const unit = width / total;
        let run = '';
        const flush = () => {
          if (run) raw(`BT /${key} ${size} Tf ${num(unit * 1000 / size)} 0 0 -1 ${x} ${y + size} Tm <${run}> Tj ET`);
          run = '';
        };
        raw('q');
        if (fallback) raw('/Span << /ActualText <feff' + unicode(s) + '> >> BDC');
        let at = x;
        ids.forEach((id, i) => {
          if (id > 0) {
            run += hex(id);
            at += widths[id] * unit;
          } else {
            flush();
            const c = chars[i], advance = unit * 1000;
            raw(`BT /${key} ${size} Tf 1 0 0 -1 ${at} ${y + size} Tm <0001> Tj ET`);
            image(c, at, y, advance, size * 1.3, joined ? advance / size / 1.3 : 1, bold);
            at += advance;
            x = at;
          }
        });
        flush();
        if (fallback) raw('EMC');
        raw('Q');
      },
    };
    raw(`q ${scale} 0 0 ${-scale} ${(w - area.w * scale) / 2 - area.x * scale} ${(h + area.h * scale) / 2 + area.y * scale} cm`);
    pen.color(app.theme.color('--canvas'));
    raw(`${area.x} ${area.y} ${area.w} ${area.h} re W f`);
    paint(app, area, Array.isArray(only) ? only[page] : only, pen, clipsList?.[page] ?? null);
    raw('Q');
    const refs = [];
    for (const [key, { src, aspect, color, bold }] of pending) {
      const id = images.get(key)!;
      refs.push(`/I${id} ${id} 0 R`);
      if (objects[id - 1]) continue;
      const { width, height, data } = await raster(src, aspect, color, bold);
      const alpha = new Uint8Array(width * height);
      for (let i = 0; i < alpha.length; i++) {
        alpha[i] = data[i * 4 + 3];
        for (let j = 0; j < 3; j++) data[i * 3 + j] = data[i * 4 + j];
      }
      const dict = `/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /BitsPerComponent 8 /Filter /FlateDecode /ColorSpace /Device`;
      const mask = alpha.some(v => v < 255) ? ' /SMask ' + stream(dict + 'Gray', await zip(alpha)) + ' 0 R' : '';
      stream(dict + 'RGB' + mask, await zip(data.subarray(0, alpha.length * 3)), id);
    }
    const contents = stream('', bytes(ops.join('\n').replace(/-?\d+(?:\.\d+)?e[+-]\d+/gi, s => String(num(+s)))));
    for (const key of fonts) if (!faces.has(key)) faces.set(key, await embedFont(key === 'B'));
    const fontRefs = [...fonts].map(key => `/${key} ${faces.get(key)} 0 R`).join(' ');
    const resources = `/Font << ${fontRefs} >> /ExtGState << ${[...states.values()].join(' ')} >> /XObject << ${refs.join(' ')} >>`;
    pages.push(add(`<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 ${w} ${h}] /Resources << ${resources} >> /Contents ${contents} 0 R >>`) + ' 0 R');
  }
  objects[tree - 1] = `<< /Type /Pages /Kids [${pages.join(' ')}] /Count ${pages.length} >>`;
  const count = objects.length + 1;
  let table = `xref\n0 ${count}\n0000000000 65535 f \n`;
  let offset = 0;
  const parts: Blob[] = [];
  const push = (...data: BlobPart[]) => {
    const blob = new Blob(data);
    parts.push(blob);
    offset += blob.size;
  };
  push('%PDF-1.4\n%âãÏÓ\n');
  objects.forEach((o, i) => {
    table += String(offset).padStart(10, '0') + ' 00000 n \n';
    push(i + 1 + ' 0 obj\n', o, '\nendobj\n');
  });
  push(table, `trailer\n<< /Size ${count} /Root ${root} 0 R /Info ${info} 0 R >>\nstartxref\n${offset}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
