// Visual QA matrix for tafel. Evidence only: renders contact sheets and computes independent
// geometry checks on the drawn app state. See README.md in this folder.
//
// Usage (needs `pnpm build` and a running `pnpm preview`):
//   node docs/visual-qa-2026-12-21/run.mjs [--out <dir>]
//   node docs/visual-qa-2026-12-21/run.mjs --set A|B|C [--out <dir>]
//   node docs/visual-qa-2026-12-21/run.mjs --case A0001 [--out <dir>]
// TAFEL_URL overrides the app address, TAFEL_CHROMIUM the browser binary.
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const args = parseArgs(process.argv.slice(2));
const OUT = path.resolve(args.out);
const SHEETS = path.join(OUT, 'sheets');

const APP_URL = new URL('?sig=&local', process.env.TAFEL_URL ?? 'http://127.0.0.1:4173/').href;
const VIEW_W = 1728, VIEW_H = 1296;
const CELL_W = 432, CELL_H = 432, COLS = 4, ROWS = 3, PER_SHEET = 12;

// ---------------------------------------------------------------------------
// Case data
// ---------------------------------------------------------------------------

const SHAPE_KINDS = ['rect', 'round', 'ellipse', 'triangle', 'diamond', 'hexagon', 'star', 'arrow'];
const SRC_VARIANTS = ['note', 'text', 'heading', ...SHAPE_KINDS, 'image', 'stamp'];
const STYLES = ['straight', 'elbow', 'curve'];
const MODES = ['empty', 'text'];
const PLACEMENTS = ['right', 'below', 'diagonal', 'left', 'tight', 'overlap'];
const ANCHORS = ['auto', 'fixed-right'];
const NL = String.fromCharCode(10);

const TEXT_SHORT = 'Kurz';
const TEXT_LINES3 = ['Erste Zeile', 'Zweite Zeile', 'Dritte Zeile'].join(NL);
const TEXT_PARA = 'Kundenfeedback ist wertvoll, weil es zeigt, was Menschen wirklich brauchen. Wir sammeln Aussagen, sortieren Themen und leiten konkrete Schritte ab, damit Teams schneller entscheiden und bessere Ergebnisse erzielen. Jede Rückmeldung hilft, Produkte klarer, einfacher und nützlicher zu machen.';
const TEXT_WORD45 = 'Kraftfahrzeughaftpflichtversicherungsvertrags';
const TEXT_EMOJI = '👨‍👩‍👧‍👦 👨‍👩‍👦 🇩🇪 🇯🇵 👩‍💻 🏳️‍🌈';
const TEXT_ARABIC = 'مرحبا بالعالم، هذا اختبار للنص العربي.';
const TEXT_CHINESE = '这是一个测试中文显示的句子。';
const TEXT_WS = '   ' + NL + '  ';
if (TEXT_WORD45.length !== 45) throw new Error('word45 length ' + TEXT_WORD45.length);

const SET_B_TEXTS = [
  ['short', TEXT_SHORT],
  ['lines3', TEXT_LINES3],
  ['paragraph', TEXT_PARA],
  ['word45', TEXT_WORD45],
  ['emoji', TEXT_EMOJI],
  ['arabic', TEXT_ARABIC],
  ['chinese', TEXT_CHINESE],
  ['whitespace', TEXT_WS],
];

const LABEL_SHORT = 'kurz';
const LABEL_60 = 'Kundenfeedback sammeln und daraus konkrete Schritte ableiten';
const LABEL_WORD45 = TEXT_WORD45;
const LABEL_MULTI = ['Erste Zeile', 'Zweite Zeile'].join(NL);
const LABEL_EMOJI = '🚀🎉 👨‍👩‍👧‍👦 🇩🇪';
if (LABEL_60.length !== 60) throw new Error('label60 length ' + LABEL_60.length);
if (LABEL_WORD45.length !== 45) throw new Error('label45 length ' + LABEL_WORD45.length);

const SET_C_LABELS = [
  ['short', LABEL_SHORT],
  ['label60', LABEL_60],
  ['word45', LABEL_WORD45],
  ['multiline', LABEL_MULTI],
  ['emoji', LABEL_EMOJI],
];

const FLAG_TYPES = [
  'END_OFF', 'END_INSIDE', 'THROUGH', 'TIP_CRAMPED', 'LABEL_ON_OBJECT',
  'LABEL_HIDES_LINE', 'TEXT_CLIPPED', 'TEXT_OUTSIDE', 'TEXT_TINY',
  'NAN', 'MISSING_NODE', 'PAGE_ERROR',
];

function parseArgs(argv) {
  const out = { set: null, case: null, out: 'test-results/visual-qa' };
  for (let i = 0; i < argv.length; i++) {
    const [, key, inline] = argv[i].match(/^--(set|case|out)(?:=(.*))?$/) ?? [];
    const value = key && (inline ?? argv[++i]);
    if (!value) throw new Error('Unknown option or missing value: ' + (key ? '--' + key : argv[i]));
    out[key] = value;
  }
  if (out.set) out.set = out.set.toUpperCase();
  if (out.set && !['A', 'B', 'C'].includes(out.set)) throw new Error('Unknown set: ' + out.set);
  return out;
}

function buildSpecs() {
  const A = [];
  let aid = 0;
  for (let styleIdx = 0; styleIdx < STYLES.length; styleIdx++) {
    for (let modeIdx = 0; modeIdx < MODES.length; modeIdx++) {
      for (let j = 0; j < 169; j++) {
        const sIdx = Math.floor(j / 13);
        const tIdx = j % 13;
        const placement = PLACEMENTS[j % 6];
        const anchor = ANCHORS[(Math.floor(j / 6) + styleIdx * 2 + modeIdx) % 2];
        aid++;
        A.push({
          id: 'A' + String(aid).padStart(4, '0'),
          set: 'A',
          source: SRC_VARIANTS[sIdx],
          target: SRC_VARIANTS[tIdx],
          style: STYLES[styleIdx],
          textMode: MODES[modeIdx],
          placement,
          anchor,
        });
      }
    }
  }

  const configs = [];
  for (const size of ['default', 'small', 'wide']) configs.push({ carrier: 'note', size, fontSize: 0 });
  for (const carrier of ['text', 'heading']) {
    for (const size of ['default', 'small', 'wide']) configs.push({ carrier, size, fontSize: 22 });
  }
  for (const kind of SHAPE_KINDS) {
    for (const size of ['default', 'small', 'wide']) {
      for (const fontSize of [16, 0]) configs.push({ carrier: 'shape', kind, size, fontSize });
    }
  }
  const B = [];
  let bid = 0;
  for (const cfg of configs) {
    for (const [textKey, text] of SET_B_TEXTS) {
      bid++;
      B.push({
        id: 'B' + String(bid).padStart(3, '0'),
        set: 'B',
        carrier: cfg.carrier,
        ...(cfg.kind ? { kind: cfg.kind } : {}),
        size: cfg.size,
        fontSize: cfg.fontSize,
        textKey,
        text,
      });
    }
  }

  const C = [];
  let cid = 0;
  for (const style of STYLES) {
    for (const [labelKey, label] of SET_C_LABELS) {
      for (const distance of [30, 120, 400]) {
        for (const width of [1, 8]) {
          for (const dashed of [false, true]) {
            cid++;
            C.push({
              id: 'C' + String(cid).padStart(3, '0'),
              set: 'C',
              style,
              labelKey,
              label,
              distance,
              width,
              dashed,
            });
          }
        }
      }
    }
  }
  return { A, B, C };
}

function paramsOf(spec) {
  const { id, set, ...rest } = spec;
  return rest;
}

function summarize(records, flags, sets, meta) {
  const lines = [];
  lines.push('# Visual QA summary (2026-12-21)');
  lines.push('');
  lines.push(`- App: ${APP_URL}`);
  lines.push(`- Viewport: ${VIEW_W}x${VIEW_H}, deviceScaleFactor 1, 4x3 cells of ${CELL_W}x${CELL_H} px`);
  lines.push(`- Sheets: ${meta.sheets} rendered with ${meta.pages} app page(s) in sequence; board cleared between cases/sheets`);
  lines.push(`- Cases: ${records.length}`);
  lines.push('');

  lines.push('## Counts per set');
  lines.push('');
  lines.push('| Set | Cases | Sheets | Files |');
  lines.push('|---|---:|---:|---|');
  for (const s of ['A', 'B', 'C']) {
    const recs = records.filter(r => r.set === s);
    if (!recs.length) continue;
    const sheets = [...new Set(recs.map(r => r.sheet))];
    lines.push(`| ${s} | ${recs.length} | ${sheets.length} | ${sheets.length ? `sheets/${sheets[0].split('/').pop()} ... sheets/${sheets[sheets.length - 1].split('/').pop()}` : '-'} |`);
  }
  lines.push('');

  // Rotation table for Set A
  const aSpecs = sets?.A || [];
  if (aSpecs.length) {
    const cols = [];
    for (const p of PLACEMENTS) for (const a of ANCHORS) cols.push(`${p}/${a}`);
    const table = new Map();
    for (const style of STYLES) for (const mode of MODES) table.set(style + '/' + mode, new Map(cols.map(c => [c, 0])));
    for (const s of aSpecs) {
      const row = table.get(s.style + '/' + s.textMode);
      const key = `${s.placement}/${s.anchor}`;
      row.set(key, (row.get(key) || 0) + 1);
    }
    lines.push('## Set A rotation counts (style x text mode x placement x anchor)');
    lines.push('');
    lines.push('| style/mode | ' + cols.join(' | ') + ' |');
    lines.push('|---|' + cols.map(() => '---:').join('|') + '|');
    for (const [rowKey, row] of table) {
      lines.push('| ' + rowKey + ' | ' + cols.map(c => row.get(c)).join(' | ') + ' |');
    }
    let minCount = Infinity;
    for (const row of table.values()) for (const v of row.values()) minCount = Math.min(minCount, v);
    lines.push('');
    lines.push(`Minimum count in the Set A rotation table: ${minCount}${minCount > 0 ? ' (no empty combination)' : ' (EMPTY COMBINATION)'}`);
    lines.push('');
  }

  // Zoom info
  const zoomAll = records.map(r => r.zoom).filter(v => typeof v === 'number' && Number.isFinite(v));
  const below = records.filter(r => typeof r.zoom === 'number' && r.zoom < 0.6);
  lines.push('## Camera zoom');
  lines.push('');
  if (zoomAll.length) {
    lines.push(`- Sheet case zoom: min ${Math.min(...zoomAll).toFixed(3)}, max ${Math.max(...zoomAll).toFixed(3)}`);
    lines.push(`- Cases fitted at zoom < 0.6: ${below.length}${below.length ? ' — ' + below.slice(0, 20).map(r => `${r.id}(${r.zoom.toFixed(2)})`).join(', ') : ''}`);
  }
  lines.push('- --case renders one case alone at camera zoom 1.5 (viewport enlarged when needed to show the whole case).');
  lines.push('');

  // Flags table
  lines.push('## Flags');
  lines.push('');
  lines.push('Set A placement "overlap" is reported separately because some crossings are unavoidable.');
  lines.push('');
  lines.push('| Flag | Set A non-overlap | Set A overlap | Set B | Set C | Total | Example cases |');
  lines.push('|---|---:|---:|---:|---:|---:|---|');
  const cell = (flag, s) => flags.filter(f => {
    if (f.flag !== flag) return false;
    if (s === 'A-ov') return f.set === 'A' && f.placement === 'overlap';
    if (s === 'A') return f.set === 'A' && f.placement !== 'overlap';
    return f.set === s;
  });
  for (const ft of FLAG_TYPES) {
    const a = cell(ft, 'A'), ao = cell(ft, 'A-ov'), b = cell(ft, 'B'), c = cell(ft, 'C');
    const all = [...a, ...ao, ...b, ...c];
    const uniq = [...new Set(all.map(f => f.case))];
    lines.push(`| ${ft} | ${a.length} | ${ao.length} | ${b.length} | ${c.length} | ${uniq.length} | ${uniq.slice(0, 5).join(', ')} |`);
  }
  lines.push('');
  lines.push('Counts are cases with that flag (one flag row per case and type).');
  lines.push('');

  // Flag counts by cause / set and overlap details maybe
  const overlapCases = records.filter(r => r.set === 'A' && r.params?.placement === 'overlap');
  if (overlapCases.length) {
    const ovFlags = flags.filter(f => f.set === 'A' && f.placement === 'overlap');
    lines.push('## Set A overlap placement');
    lines.push('');
    lines.push(`- Overlap cases: ${overlapCases.length}`);
    lines.push(`- Cases with any flag: ${new Set(ovFlags.map(f => f.case)).size}`);
    const fracs = overlapCases.map(r => r.geometry?.overlapFraction).filter(v => typeof v === 'number');
    if (fracs.length) {
      lines.push(`- Actual target-over-source overlap fraction: min ${(Math.min(...fracs) * 100).toFixed(1)} %, max ${(Math.max(...fracs) * 100).toFixed(1)} %`);
    }
    lines.push('');
  }

  if (meta.notes?.length) {
    lines.push('## Notes');
    lines.push('');
    for (const n of meta.notes) lines.push('- ' + n);
    lines.push('');
  }
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Page-side QA helper (serialized into Chromium). No Node references inside.
// ---------------------------------------------------------------------------
async function INIT_FN() {
  const T = window.tafel;
  const { app, board, renderer } = T;
  await document.fonts.ready;
  const SHAPE_KINDS = ['rect', 'round', 'ellipse', 'triangle', 'diamond', 'hexagon', 'star', 'arrow'];

  const fonts = {
    ui: app.theme.font('--font-ui'),
    display: app.theme.font('--font-display'),
    note: app.theme.font('--font-note'),
  };

  // 160x120 test image
  const imageCanvas = document.createElement('canvas');
  imageCanvas.width = 160;
  imageCanvas.height = 120;
  {
    const g = imageCanvas.getContext('2d');
    g.fillStyle = '#e3edff';
    g.fillRect(0, 0, 160, 120);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 5; x++) {
      g.fillStyle = (x + y) % 2 ? '#6e9fe0' : '#f2c14e';
      g.fillRect(x * 32 + 2, y * 30 + 2, 28, 26);
    }
    g.fillStyle = '#1f2937';
    g.beginPath();
    g.arc(80, 60, 22, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(80, 60, 9, 0, Math.PI * 2);
    g.fill();
  }
  const imageSrc = imageCanvas.toDataURL('image/png');

  // Hide app chrome and style the sheet compositor / captions.
  const style = document.createElement('style');
  style.id = 'qa-style';
  style.textContent = [
    '#app > :not(.board), .board > :not(canvas) { display: none !important; }',
    '.floating, .ctx, .tip, .toasts, .follow-frame, .empty-hint { display: none !important; }',
    'html.qa-sheet-view #app { visibility: hidden !important; }',
    '#qa-sheet-canvas { position: fixed; left: 0; top: 0; width: 1728px; height: 1296px; z-index: 9998; display: none; }',
    '#qa-captions { position: fixed; left: 0; top: 0; width: 1728px; height: 1296px; z-index: 9999; display: none; pointer-events: none; }',
    '#qa-captions .qa-cap { position: absolute; font: 600 13px/1.25 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; color: #111827; background: rgba(255,255,255,0.82); padding: 1px 4px; border-radius: 3px; white-space: nowrap; }',
  ].join('\n');
  document.head.appendChild(style);

  const bgColor = getComputedStyle(document.querySelector('.board') || document.body).backgroundColor || 'rgb(240,248,253)';

  // ---------- Text measurement / layout (independent replica of the documented app rules) ----------
  const graphemeSeg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  const mctx = document.createElement('canvas').getContext('2d');
  const widthCache = new Map();

  function graphemeCount(s) {
    let n = 0;
    for (const _ of graphemeSeg.segment(s)) n++;
    return n;
  }
  function hasNonLatin1(s) {
    for (const ch of s) if (ch.codePointAt(0) > 255) return true;
    return false;
  }
  function measurer(family, weight = 500, letterSpacing = 0) {
    return (text, size) => {
      const key = weight + '|' + size + '|' + family + '|' + letterSpacing + '|' + text;
      let w = widthCache.get(key);
      if (w === undefined) {
        mctx.font = weight + ' ' + size + 'px ' + family;
        w = mctx.measureText(text).width;
        if (letterSpacing && w > 0) {
          const count = hasNonLatin1(text) ? graphemeCount(text) : text.length;
          w += (count - 1) * letterSpacing;
        }
        if (widthCache.size > 50000) widthCache.clear();
        widthCache.set(key, w);
      }
      return w;
    };
  }

  function wrap(text, fontSize, maxWidth, measure) {
    const lines = [];
    for (const para of text.split('\n')) {
      const words = para.split(/(\s+)/).filter(w => w.length);
      let line = '';
      for (const word of words) {
        const candidate = line + word;
        if (measure(candidate.trimEnd(), fontSize) <= maxWidth) {
          line = candidate;
          continue;
        }
        if (line.trim()) lines.push(line.trimEnd());
        line = word.trimStart();
        if (measure(line, fontSize) > maxWidth) {
          let l = '';
          for (const { segment } of graphemeSeg.segment(line)) {
            if (l && measure(l + segment, fontSize) > maxWidth) {
              lines.push(l);
              l = '';
            }
            l += segment;
          }
          line = l;
        }
      }
      lines.push(line.trimEnd());
    }
    return lines;
  }

  function avoidWidow(lines, source, fontSize, maxWidth, measure) {
    if (lines.length < 2) return lines;
    const last = lines[lines.length - 1];
    const prev = lines[lines.length - 2];
    if (!/^\S+$/.test(last)) return lines;
    const pair = prev.match(/^(.+\S|\S)\s+(\S+)$/);
    if (!pair) return lines;
    const nextLast = pair[2] + ' ' + last;
    if (!source.trimEnd().endsWith(nextLast) || measure(nextLast, fontSize) > Math.min(maxWidth, measure(prev, fontSize))) return lines;
    return [...lines.slice(0, -2), pair[1], nextLast];
  }

  const LINE_HEIGHT = 1.3;
  function autoFontMax(boxW, boxH) {
    return Math.max(12, Math.min(96, Math.round(Math.min(boxW, boxH) / 4.5)));
  }
  function fitFontSize(text, boxW, boxH, measure, min = 8, max = 48, preferWords = true) {
    if (!text.trim()) return Math.min(max, Math.max(min, Math.round(boxH / 7)));
    const words = text.split(/\s+/).filter(Boolean);
    const fits = (size, wholeWords) => {
      if (wholeWords && !words.every(w => measure(w, size) <= boxW)) return false;
      const lines = wrap(text, size, boxW, measure);
      if (lines.some(l => /^[?!.,:;…]+$/.test(l) && !text.split('\n').includes(l))) return false;
      return lines.length * Math.round(size * LINE_HEIGHT) <= boxH && lines.every(l => measure(l, size) <= boxW + 0.5);
    };
    const search = (from, wholeWords) => {
      let lo = from, hi = max, best = 0;
      while (lo <= hi) {
        const mid = Math.floor((lo + hi) / 2);
        if (fits(mid, wholeWords)) {
          best = mid;
          lo = mid + 1;
        } else hi = mid - 1;
      }
      return best;
    };
    return (preferWords && search(Math.max(min, 12), true)) || search(min, false) || min;
  }

  const layoutCache = new Map();
  function layoutText(text, boxW, boxH, fontSize, family, weight = 500, balance = false, letterSpacing = 0) {
    const key = [text, boxW, boxH, fontSize, family, weight, balance, letterSpacing].join('\u0001');
    const hit = layoutCache.get(key);
    if (hit) return hit;
    const m = measurer(family, weight, letterSpacing);
    const size = fontSize > 0 ? fontSize : fitFontSize(text, boxW, boxH, m, 8, autoFontMax(boxW, boxH), false);
    const lines = balance ? [] : wrap(text, size, boxW, m);
    if (balance) {
      for (const para of text.split('\n')) {
        lines.push(...avoidWidow(wrap(para, size, boxW, m), para, size, boxW, m));
      }
    }
    const lineHeight = Math.round(size * LINE_HEIGHT);
    const res = { lines, fontSize: size, lineHeight, height: lines.length * lineHeight };
    if (layoutCache.size > 5000) layoutCache.clear();
    layoutCache.set(key, res);
    return res;
  }

  function textHeight(text, width, heading) {
    return layoutText(text || ' ', width, 100000, 22, heading ? fonts.display : fonts.ui, 400, false, 0).height;
  }
  function labelInfo(label) {
    const lay = layoutText(label, 180, 100000, 14, fonts.ui, 400, false, 0);
    const m = measurer(fonts.ui, 400, 0);
    let w = 0;
    for (const l of lay.lines) w = Math.max(w, m(l, 14));
    return { lines: lay.lines, lineHeight: lay.lineHeight, height: lay.height, w, h: lay.height };
  }

  // ---------- Shape geometry ----------
  const round4 = v => Math.round(v * 10000) / 10000;
  function shapePolygon(kind, w, h) {
    switch (kind) {
      case 'triangle':
        return [w / 2, 0, w, h, 0, h];
      case 'diamond':
        return [w / 2, 0, w, h / 2, w / 2, h, 0, h / 2];
      case 'hexagon': {
        const i = Math.min(w * 0.25, h * 0.5);
        return [i, 0, w - i, 0, w, h / 2, w - i, h, i, h, 0, h / 2];
      }
      case 'star': {
        const pts = [];
        for (let k = 0; k < 10; k++) {
          const r = k % 2 === 0 ? 1 : 0.45;
          const a = -Math.PI / 2 + (k * Math.PI) / 5;
          pts.push(w / 2 + (Math.cos(a) * r * w) / 2, h / 2 + (Math.sin(a) * r * h) / 2 + h * 0.04);
        }
        return pts;
      }
      case 'arrow': {
        const head = Math.min(w * 0.4, h);
        return [0, h * 0.28, w - head, h * 0.28, w - head, 0, w, h / 2, w - head, h, w - head, h * 0.72, 0, h * 0.72];
      }
      default:
        return null;
    }
  }
  function shapeTextBox(kind, w, h) {
    switch (kind) {
      case 'ellipse':
        return { x: w * 0.15, y: h * 0.15, w: w * 0.7, h: h * 0.7 };
      case 'triangle':
        return { x: w * 0.25, y: h * 0.45, w: w * 0.5, h: h * 0.5 };
      case 'diamond':
        return { x: w * 0.22, y: h * 0.22, w: w * 0.56, h: h * 0.56 };
      case 'star':
        return { x: w * 0.3, y: h * 0.35, w: w * 0.4, h: h * 0.4 };
      case 'hexagon':
        return { x: w * 0.2, y: h * 0.1, w: w * 0.6, h: h * 0.8 };
      case 'arrow':
        return { x: w * 0.05, y: h * 0.3, w: w * 0.6, h: h * 0.4 };
      default:
        return { x: 10, y: 8, w: w - 20, h: h - 16 };
    }
  }
  function roundRadius(o) {
    return Math.min(16, o.w / 4, o.h / 4);
  }
  function pointInPoly(px, py, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
      const xi = poly[i], yi = poly[i + 1], xj = poly[j], yj = poly[j + 1];
      if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  const contourCache = new Map();
  function contourOf(o) {
    const key = o.id + ':' + o.type + ':' + (o.kind || '') + ':' + o.x + ',' + o.y + ',' + o.w + ',' + o.h;
    const hit = contourCache.get(key);
    if (hit) return hit;
    const pts = [];
    if (o.type === 'shape') {
      if (o.kind === 'ellipse') {
        const n = 128;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          pts.push(o.x + o.w / 2 + Math.cos(a) * o.w / 2, o.y + o.h / 2 + Math.sin(a) * o.h / 2);
        }
      } else if (o.kind === 'round') {
        const r = roundRadius(o);
        const segs = 8;
        pts.push(o.x + r, o.y, o.x + o.w - r, o.y);
        for (let k = 1; k <= segs; k++) {
          const a = -Math.PI / 2 + (Math.PI / 2) * k / segs;
          pts.push(o.x + o.w - r + Math.cos(a) * r, o.y + r + Math.sin(a) * r);
        }
        pts.push(o.x + o.w, o.y + o.h - r);
        for (let k = 1; k <= segs; k++) {
          const a = (Math.PI / 2) * k / segs;
          pts.push(o.x + o.w - r + Math.cos(a) * r, o.y + o.h - r + Math.sin(a) * r);
        }
        pts.push(o.x + r, o.y + o.h);
        for (let k = 1; k <= segs; k++) {
          const a = Math.PI / 2 + (Math.PI / 2) * k / segs;
          pts.push(o.x + r + Math.cos(a) * r, o.y + o.h - r + Math.sin(a) * r);
        }
        pts.push(o.x, o.y + r);
        for (let k = 1; k <= segs; k++) {
          const a = Math.PI + (Math.PI / 2) * k / segs;
          pts.push(o.x + r + Math.cos(a) * r, o.y + r + Math.sin(a) * r);
        }
      } else {
        const poly = shapePolygon(o.kind, o.w, o.h);
        if (poly) {
          for (let i = 0; i < poly.length; i += 2) pts.push(o.x + poly[i], o.y + poly[i + 1]);
        } else {
          pts.push(o.x, o.y, o.x + o.w, o.y, o.x + o.w, o.y + o.h, o.x, o.y + o.h);
        }
      }
    } else {
      pts.push(o.x, o.y, o.x + o.w, o.y, o.x + o.w, o.y + o.h, o.x, o.y + o.h);
    }
    const info = {
      obj: o,
      pts,
      inside(px, py) { return pointInPoly(px, py, pts); },
      dist(px, py) {
        let best = Infinity;
        const n = pts.length / 2;
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          const ax = pts[i * 2], ay = pts[i * 2 + 1], bx = pts[j * 2], by = pts[j * 2 + 1];
          const dx = bx - ax, dy = by - ay;
          const l2 = dx * dx + dy * dy;
          let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
          if (d < best) best = d;
        }
        return best;
      },
    };
    if (contourCache.size > 4000) contourCache.clear();
    contourCache.set(key, info);
    return info;
  }

  function segIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
    const d1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const d2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
    const d3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
    const d4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
    return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
  }
  function rectIntersectsContour(rect, contour) {
    const o = contour.obj;
    if (rect.x > o.x + o.w || rect.x + rect.w < o.x || rect.y > o.y + o.h || rect.y + rect.h < o.y) return false;
    const corners = [
      [rect.x, rect.y], [rect.x + rect.w, rect.y],
      [rect.x + rect.w, rect.y + rect.h], [rect.x, rect.y + rect.h],
    ];
    for (const [x, y] of corners) if (contour.inside(x, y)) return true;
    const pts = contour.pts;
    for (let i = 0; i < pts.length; i += 2) {
      const x = pts[i], y = pts[i + 1];
      if (x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h) return true;
    }
    const n = pts.length / 2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = pts[i * 2], ay = pts[i * 2 + 1], bx = pts[j * 2], by = pts[j * 2 + 1];
      for (let k = 0; k < 4; k++) {
        const c = corners[k], d = corners[(k + 1) % 4];
        if (segIntersect(ax, ay, bx, by, c[0], c[1], d[0], d[1])) return true;
      }
    }
    return false;
  }

  function segRectLength(ax, ay, bx, by, rect) {
    let t0 = 0, t1 = 1;
    const dx = bx - ax, dy = by - ay;
    const clip = (p, q) => {
      if (p === 0) return q >= 0;
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
      return true;
    };
    if (!clip(-dx, ax - rect.x)) return 0;
    if (!clip(dx, rect.x + rect.w - ax)) return 0;
    if (!clip(-dy, ay - rect.y)) return 0;
    if (!clip(dy, rect.y + rect.h - ay)) return 0;
    if (t1 <= t0) return 0;
    return Math.hypot(dx, dy) * (t1 - t0);
  }

  function flattenPath(raw, style) {
    if (style !== 'curve' || !raw || raw.length < 8) return raw ? raw.slice() : [];
    const out = [raw[0], raw[1]];
    for (let j = 0; j + 7 < raw.length; j += 6) {
      const p0x = raw[j], p0y = raw[j + 1], c1x = raw[j + 2], c1y = raw[j + 3];
      const c2x = raw[j + 4], c2y = raw[j + 5], p1x = raw[j + 6], p1y = raw[j + 7];
      const straight = p0x === c1x && p0y === c1y && c2x === p1x && c2y === p1y;
      if (straight) {
        out.push(p1x, p1y);
        continue;
      }
      const N = 64;
      for (let i = 1; i <= N; i++) {
        const t = i / N, u = 1 - t;
        const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
        out.push(a * p0x + b * c1x + c * c2x + d * p1x, a * p0y + b * c1y + c * c2y + d * p1y);
      }
    }
    return out;
  }

  const polyMidpoint = pts => polyPointAt(pts, 0.5);
  function polyPointAt(pts, fraction) {
    if (!pts || pts.length < 2) return { x: 0, y: 0 };
    let total = 0;
    for (let i = 0; i + 3 < pts.length; i += 2) total += Math.hypot(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]);
    let left = total * fraction;
    for (let i = 0; i + 3 < pts.length; i += 2) {
      const len = Math.hypot(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]);
      if (left <= len && len > 0) {
        return { x: pts[i] + ((pts[i + 2] - pts[i]) * left) / len, y: pts[i + 1] + ((pts[i + 3] - pts[i + 1]) * left) / len };
      }
      left -= len;
    }
    return { x: pts[pts.length - 2], y: pts[pts.length - 1] };
  }

  function maxPathDepth(poly, contour) {
    if (!poly || poly.length < 2) return { depth: 0, x: 0, y: 0 };
    const o = contour.obj;
    const rx0 = o.x - 1, ry0 = o.y - 1, rx1 = o.x + o.w + 1, ry1 = o.y + o.h + 1;
    let best = 0, bx = 0, by = 0;
    const checkPoint = (x, y) => {
      if (x < rx0 || x > rx1 || y < ry0 || y > ry1) return;
      if (!contour.inside(x, y)) return;
      const d = contour.dist(x, y);
      if (d > best) {
        best = d;
        bx = x;
        by = y;
      }
    };
    if (poly.length === 2) {
      checkPoint(poly[0], poly[1]);
      return { depth: best, x: bx, y: by };
    }
    for (let i = 0; i + 3 < poly.length; i += 2) {
      const ax = poly[i], ay = poly[i + 1], bx2 = poly[i + 2], by2 = poly[i + 3];
      const dx = bx2 - ax, dy = by2 - ay;
      const len = Math.hypot(dx, dy);
      if (!(len > 0)) {
        checkPoint(ax, ay);
        continue;
      }
      let t0 = 0, t1 = 1;
      const clip = (p, q) => {
        if (p === 0) return q >= 0;
        const r = q / p;
        if (p < 0) {
          if (r > t1) return false;
          if (r > t0) t0 = r;
        } else {
          if (r < t0) return false;
          if (r < t1) t1 = r;
        }
        return true;
      };
      if (!clip(-dx, ax - rx0)) continue;
      if (!clip(dx, rx1 - ax)) continue;
      if (!clip(-dy, ay - ry0)) continue;
      if (!clip(dy, ry1 - ay)) continue;
      if (t1 < t0) continue;
      const span = len * (t1 - t0);
      const n = Math.max(1, Math.min(4000, Math.ceil(span / 0.5)));
      for (let k = 0; k <= n; k++) {
        const t = t0 + ((t1 - t0) * k) / n;
        checkPoint(ax + dx * t, ay + dy * t);
      }
    }
    return { depth: best, x: bx, y: by };
  }


  // ---------- Object creation ----------
  let undoDestroyed = false;
  function clearBoard() {
    try {
      const ids = board.all().map(o => o.id);
      if (ids.length) board.remove(ids);
    } catch (e) {
      /* ignore */
    }
    if (!undoDestroyed) {
      try { board.undo.destroy(); } catch (e) { /* ignore */ }
      undoDestroyed = true;
    }
  }

  function makeVariantObj(variant, role, x, y, textMode) {
    let text = '';
    if (variant === 'note' || SHAPE_KINDS.includes(variant)) text = textMode === 'text' ? 'Kundenfeedback auswerten' : '';
    else if (variant === 'text' || variant === 'heading') text = textMode === 'text' ? 'Kundenfeedback auswerten' : 'Text';
    if (variant === 'note') {
      return { type: 'note', x, y, w: 128, h: 128, color: role === 'source' ? 'pink' : 'yellow', text, fontSize: 0, align: 'left' };
    }
    if (variant === 'text' || variant === 'heading') {
      const heading = variant === 'heading';
      return { type: 'text', x, y, w: 260, h: textHeight(text, 260, heading), text, fontSize: 22, bold: false, color: 'dark', align: 'left', heading };
    }
    if (SHAPE_KINDS.includes(variant)) {
      const ellipse = variant === 'ellipse' || variant === 'star' || variant === 'hexagon';
      const w = ellipse ? 160 : 200;
      const h = ellipse ? 140 : 120;
      return { type: 'shape', x, y, w, h, kind: variant, fill: role === 'source' ? 'green' : 'yellow', stroke: 'dark', strokeWidth: 2, text, fontSize: 16 };
    }
    if (variant === 'image') return { type: 'image', x, y, w: 160, h: 120, src: imageSrc };
    if (variant === 'stamp') return { type: 'stamp', x, y, w: 64, h: 64, emoji: '⭐' };
    throw new Error('unknown variant ' + variant);
  }

  function overlapPosition(sw, sh, tw, th) {
    const desired = 0.3 * sw * sh;
    const vOverlap = Math.min(sh, th);
    const hOverlap = Math.min(Math.min(sw, tw), desired / Math.max(vOverlap, 1e-6));
    return { x: sw - hOverlap, y: (sh - th) / 2 };
  }

  function createSpecObjects(spec) {
    clearBoard();
    const roles = [];
    const ids = {};
    const imageIds = [];
    let lineId = null;
    const add = (role, obj) => {
      const id = board.create(obj);
      roles.push({ role, id, type: obj.type, kind: obj.kind || null });
      ids[role] = id;
      if (obj.type === 'image') imageIds.push(id);
      return id;
    };

    if (spec.set === 'A') {
      const srcProto = makeVariantObj(spec.source, 'source', 0, 0, spec.textMode);
      const tgtProto = makeVariantObj(spec.target, 'target', 0, 0, spec.textMode);
      const sw = srcProto.w, sh = srcProto.h, tw = tgtProto.w, th = tgtProto.h;
      let tx = 0, ty = 0;
      if (spec.placement === 'right') { tx = sw + 60; ty = (sh - th) / 2; }
      else if (spec.placement === 'tight') { tx = sw + 24; ty = (sh - th) / 2; }
      else if (spec.placement === 'below') { tx = (sw - tw) / 2; ty = sh + 60; }
      else if (spec.placement === 'diagonal') { tx = sw + 48; ty = sh + 48; }
      else if (spec.placement === 'left') { tx = -tw - 60; ty = (sh - th) / 2; }
      else if (spec.placement === 'overlap') { const p = overlapPosition(sw, sh, tw, th); tx = p.x; ty = p.y; }
      else throw new Error('unknown placement ' + spec.placement);
      const srcId = add('source', srcProto);
      const tgtId = add('target', { ...tgtProto, x: tx, y: ty });
      const fixed = spec.anchor === 'fixed-right';
      lineId = board.create({
        type: 'line', x: 0, y: 0, w: 0, h: 0,
        style: spec.style,
        from: { id: srcId, x: sw / 2, y: sh / 2, ax: fixed ? 1 : 0.5, ay: 0.5 },
        to: { id: tgtId, x: tx + tw / 2, y: ty + th / 2, ax: 0.5, ay: 0.5 },
        startCap: 'none', endCap: 'arrow', color: 'dark', width: 2, dashed: false,
        ...(spec.textMode === 'text' ? { label: 'führt zu' } : {}),
      });
      roles.push({ role: 'line', id: lineId, type: 'line', kind: null });
      ids.line = lineId;
    } else if (spec.set === 'B') {
      let w, h;
      if (spec.carrier === 'note') {
        if (spec.size === 'default') { w = 128; h = 128; }
        else if (spec.size === 'small') { w = 60; h = 40; }
        else { w = 400; h = 60; }
      } else if (spec.carrier === 'text' || spec.carrier === 'heading') {
        w = spec.size === 'default' ? 260 : spec.size === 'small' ? 60 : 400;
        h = textHeight(spec.text, w, spec.carrier === 'heading');
      } else {
        const ellipse = spec.kind === 'ellipse' || spec.kind === 'star' || spec.kind === 'hexagon';
        if (spec.size === 'default') { w = ellipse ? 160 : 200; h = ellipse ? 140 : 120; }
        else if (spec.size === 'small') { w = 60; h = 40; }
        else { w = 400; h = 60; }
      }
      let obj;
      if (spec.carrier === 'note') {
        obj = { type: 'note', x: 0, y: 0, w, h, color: 'yellow', text: spec.text, fontSize: 0, align: 'left' };
      } else if (spec.carrier === 'text' || spec.carrier === 'heading') {
        obj = { type: 'text', x: 0, y: 0, w, h, text: spec.text, fontSize: 22, bold: false, color: 'dark', align: 'left', heading: spec.carrier === 'heading' };
      } else {
        obj = { type: 'shape', x: 0, y: 0, w, h, kind: spec.kind, fill: 'green', stroke: 'dark', strokeWidth: 0, text: spec.text, fontSize: spec.fontSize };
      }
      add('object', obj);
    } else if (spec.set === 'C') {
      const n1 = add('note1', { type: 'note', x: 0, y: 0, w: 128, h: 128, color: 'pink', text: '', fontSize: 0, align: 'left' });
      const n2x = 128 + spec.distance;
      const n2 = add('note2', { type: 'note', x: n2x, y: 0, w: 128, h: 128, color: 'yellow', text: '', fontSize: 0, align: 'left' });
      lineId = board.create({
        type: 'line', x: 0, y: 0, w: 0, h: 0,
        style: spec.style,
        from: { id: n1, x: 64, y: 64, ax: 0.5, ay: 0.5 },
        to: { id: n2, x: n2x + 64, y: 64, ax: 0.5, ay: 0.5 },
        startCap: 'none', endCap: 'arrow', color: 'dark', width: spec.width, dashed: spec.dashed,
        label: spec.label,
      });
      roles.push({ role: 'line', id: lineId, type: 'line', kind: null });
      ids.line = lineId;
    } else {
      throw new Error('unknown set ' + spec.set);
    }
    return { roles, ids, lineId, imageIds };
  }

  // ---------- Text info ----------
  function buildTextInfo(o) {
    if (!o || (o.type !== 'note' && o.type !== 'shape' && o.type !== 'text')) return null;
    let family, weight, spacing, balance, box, layout, align, lineRects, boxWorld, maskBox, drawnWidth, drawnHeight;
    if (o.type === 'note') {
      family = fonts.note; weight = 350; spacing = -0.4; balance = true; align = o.align || 'left';
      box = { x: 13, y: 13, w: o.w - 26, h: o.h - 26 };
      layout = layoutText(o.text, Math.max(box.w, 4), Math.max(box.h, 4), o.fontSize, family, weight, balance, spacing);
      const m = measurer(family, weight, spacing);
      const widths = layout.lines.map(l => m(l, layout.fontSize));
      drawnWidth = Math.max(0, ...widths);
      drawnHeight = layout.height;
      const blockLeft = align === 'left' ? 13 : align === 'right' ? o.w - 13 - drawnWidth : o.w / 2 - drawnWidth / 2;
      const top = align === 'left' ? 13 : Math.max(13, (o.h - drawnHeight) / 2);
      lineRects = layout.lines.map((line, i) => {
        const lw = widths[i];
        let x0 = blockLeft;
        if (align === 'center') x0 = blockLeft + (drawnWidth - lw) / 2;
        else if (align === 'right') x0 = blockLeft + (drawnWidth - lw);
        return { x: o.x + x0, y: o.y + top + i * layout.lineHeight, w: lw, h: layout.lineHeight };
      });
      boxWorld = { x: o.x + box.x, y: o.y + box.y, w: box.w, h: box.h };
      maskBox = { x: o.x + 13, y: o.y + 13, w: o.w - 26, h: o.h - 26 };
    } else if (o.type === 'shape') {
      family = fonts.note; weight = 350; spacing = -0.4; balance = false; align = 'center';
      box = shapeTextBox(o.kind, o.w, o.h);
      layout = layoutText(o.text, Math.max(box.w, 4), Math.max(box.h, 4), o.fontSize, family, weight, balance, spacing);
      const m = measurer(family, weight, spacing);
      const widths = layout.lines.map(l => m(l, layout.fontSize));
      drawnWidth = Math.max(0, ...widths);
      drawnHeight = layout.height;
      const blockLeft = box.x + box.w / 2 - drawnWidth / 2;
      const top = box.y + Math.max(0, (box.h - drawnHeight) / 2);
      lineRects = layout.lines.map((line, i) => {
        const lw = widths[i];
        return { x: o.x + blockLeft + (drawnWidth - lw) / 2, y: o.y + top + i * layout.lineHeight, w: lw, h: layout.lineHeight };
      });
      boxWorld = { x: o.x + box.x, y: o.y + box.y, w: box.w, h: box.h };
      maskBox = boxWorld;
    } else {
      family = o.heading ? fonts.display : fonts.ui;
      weight = o.bold ? 700 : 400; spacing = 0; balance = false; align = o.align || 'left';
      layout = layoutText(o.text || ' ', o.w, 100000, o.fontSize, family, weight, balance, spacing);
      const m = measurer(family, weight, spacing);
      const widths = layout.lines.map(l => m(l, layout.fontSize));
      drawnWidth = Math.max(0, ...widths);
      drawnHeight = layout.height;
      const blockLeft = align === 'left' ? 0 : align === 'right' ? o.w - drawnWidth : o.w / 2 - drawnWidth / 2;
      lineRects = layout.lines.map((line, i) => {
        const lw = widths[i];
        let x0 = blockLeft;
        if (align === 'center') x0 = blockLeft + (drawnWidth - lw) / 2;
        else if (align === 'right') x0 = blockLeft + (drawnWidth - lw);
        return { x: o.x + x0, y: o.y + i * layout.lineHeight, w: lw, h: layout.lineHeight };
      });
      boxWorld = { x: o.x, y: o.y, w: o.w, h: o.h };
      maskBox = boxWorld;
    }
    const clipped = o.type === 'shape'
      ? (drawnWidth > box.w + 1e-6 || drawnHeight > box.h + 1e-6)
      : o.type === 'text'
        ? (drawnWidth > o.w + 1e-6 || drawnHeight > o.h + 1e-6)
        : (drawnWidth > box.w + 1e-6 || drawnHeight > box.h + 1e-6);
    return {
      layout: { lines: layout.lines, fontSize: layout.fontSize, lineHeight: layout.lineHeight, height: layout.height },
      box: boxWorld,
      maskBox,
      drawnWidth,
      drawnHeight,
      lineRects,
      clipped,
      tiny: layout.fontSize < 9,
      hasGlyphs: typeof o.text === 'string' && o.text.trim().length > 0,
    };
  }

  /** Connectors dock at the visible text of a text object, not at its wider box. */
  function dockContourOf(o) {
    if (o.type !== 'text' || !o.text.trim()) return contourOf(o);
    const ti = buildTextInfo(o);
    const w = ti.drawnWidth + 4;
    const x = o.align === 'right' ? o.x + o.w - w : o.align === 'center' ? o.x + (o.w - w) / 2 : o.x;
    return contourOf({ ...o, x, w, h: ti.drawnHeight });
  }

  // ---------- Geometry snapshot ----------
  function computeGeometry(spec, info) {
    const objects = info.roles.map(r => ({ role: r.role, id: r.id, obj: board.get(r.id) }));
    const lineObj = info.lineId ? board.get(info.lineId) : null;
    let rawLine = null, polyFlat = null, labelPos = null, labelBox = null, labelLayout = null;
    if (info.lineId) {
      rawLine = T.linePoints(info.lineId);
      const style = (lineObj && lineObj.style) || spec.style || 'straight';
      if (Array.isArray(rawLine) && rawLine.every(Number.isFinite)) {
        polyFlat = flattenPath(rawLine, style);
      }
      if (lineObj && typeof lineObj.label === 'string' && lineObj.label.trim()) {
        const li = labelInfo(lineObj.label);
        labelLayout = li;
        let lp;
        const on = lineObj.labelOn;
        if (Array.isArray(on) && on.length === 3 && on.every(Number.isFinite)) {
          // [fraction of the path length, offset x, offset y]
          const p = polyPointAt(style === 'curve' ? (polyFlat || []) : (rawLine || []), on[0]);
          lp = { x: p.x + on[1], y: p.y + on[2] };
        } else if (Array.isArray(lineObj.labelAt) && lineObj.labelAt.length >= 2 && lineObj.labelAt.every(Number.isFinite)) {
          lp = { x: lineObj.labelAt[0], y: lineObj.labelAt[1] };
        } else {
          const pts = style === 'curve' ? (polyFlat || flattenPath(rawLine || [], 'curve')) : (rawLine || []);
          lp = polyMidpoint(pts);
        }
        // Once drawn, the real place counts: labels move beside lines that are too short for them.
        const drawn = renderer.nodes.get(info.lineId)?.text;
        if (drawn) lp = { x: drawn.x, y: drawn.y };
        labelPos = lp;
        if (lp && Number.isFinite(lp.x) && Number.isFinite(lp.y)) {
          labelBox = { x: lp.x - li.w / 2 - 8, y: lp.y - li.h / 2 - 4, w: li.w + 16, h: li.h + 8 };
        }
      }
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const add = (x, y) => {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    };
    for (const { obj: o } of objects) {
      if (!o) continue;
      if (o.type === 'shape' && o.strokeWidth > 0) {
        const s = o.strokeWidth / 2;
        add(o.x - s, o.y - s);
        add(o.x + o.w + s, o.y + o.h + s);
      } else {
        add(o.x, o.y);
        add(o.x + o.w, o.y + o.h);
      }
    }
    if (polyFlat) {
      for (let i = 0; i < polyFlat.length; i += 2) add(polyFlat[i], polyFlat[i + 1]);
      if (lineObj && Number.isFinite(lineObj.width)) {
        const lw = lineObj.width / 2;
        minX -= lw; maxX += lw; minY -= lw; maxY += lw;
      }
    }
    if (labelBox) {
      add(labelBox.x, labelBox.y);
      add(labelBox.x + labelBox.w, labelBox.y + labelBox.h);
    }
    if (!Number.isFinite(minX)) { minX = 0; minY = 0; maxX = 1; maxY = 1; }
    const pad = 2;
    const bbox = { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
    let overlapFraction = null;
    if (spec.set === 'A' && spec.placement === 'overlap') {
      const src = info.roles.find(r => r.role === 'source');
      const tgt = info.roles.find(r => r.role === 'target');
      const so = src && board.get(src.id);
      const to = tgt && board.get(tgt.id);
      if (so && to) {
        const ix = Math.max(0, Math.min(so.x + so.w, to.x + to.w) - Math.max(so.x, to.x));
        const iy = Math.max(0, Math.min(so.y + so.h, to.y + to.h) - Math.max(so.y, to.y));
        overlapFraction = (ix * iy) / (so.w * so.h);
      }
    }
    return { rawLine, polyFlat, labelPos, labelBox, labelLayout, bbox, overlapFraction };
  }

  // ---------- Checks on drawn geometry ----------
  function round(v) {
    return Number.isFinite(v) ? Math.round(v * 100) / 100 : String(v);
  }

  function checkCase(spec, info, pre) {
    const flags = [];
    const hits = {
      END_OFF: [], END_INSIDE: [], THROUGH: [], TIP_CRAMPED: [], LABEL_ON_OBJECT: [],
      LABEL_HIDES_LINE: [], TEXT_CLIPPED: [], TEXT_OUTSIDE: [], TEXT_TINY: [],
      NAN: [], MISSING_NODE: [],
    };
    const finiteCheck = (v, where) => {
      if (typeof v === 'number' && !Number.isFinite(v)) hits.NAN.push({ where, value: String(v) });
    };
    for (const r of info.roles) {
      const o = board.get(r.id);
      if (!o) {
        hits.MISSING_NODE.push({ role: r.role, objectId: r.id, type: r.type, reason: 'board-object-missing' });
        continue;
      }
      for (const k of ['x', 'y', 'w', 'h']) finiteCheck(o[k], r.role + '.' + k);
    }
    if (pre.rawLine) for (let i = 0; i < pre.rawLine.length; i++) finiteCheck(pre.rawLine[i], 'linePoints[' + i + ']');
    if (pre.polyFlat) for (let i = 0; i < pre.polyFlat.length; i++) finiteCheck(pre.polyFlat[i], 'flattened[' + i + ']');
    if (pre.labelPos) { finiteCheck(pre.labelPos.x, 'labelPos.x'); finiteCheck(pre.labelPos.y, 'labelPos.y'); }
    if (pre.labelBox) for (const k of ['x', 'y', 'w', 'h']) finiteCheck(pre.labelBox[k], 'labelBox.' + k);

    for (const r of info.roles) {
      const o = board.get(r.id);
      if (!o) continue;
      const n = renderer.nodes.get(r.id);
      if (!n || !n.c || !n.c.children || n.c.children.length === 0) {
        hits.MISSING_NODE.push({ role: r.role, objectId: r.id, type: o.type, reason: !n ? 'no-render-node' : 'empty-render-node' });
        continue;
      }
      if (!n.c.visible) hits.MISSING_NODE.push({ role: r.role, objectId: r.id, type: o.type, reason: 'node-hidden' });
      if (o.type === 'image' && !renderer.images.has(o.id)) {
        hits.MISSING_NODE.push({ role: r.role, objectId: r.id, type: o.type, reason: 'image-not-loaded' });
      }
      let expectText = false;
      if (o.type === 'note' || o.type === 'stamp' || o.type === 'text') expectText = true;
      else if (o.type === 'shape') expectText = !!o.text;
      else if (o.type === 'line') expectText = !!(o.label && o.label.trim());
      if (expectText) {
        if (!n.text) hits.MISSING_NODE.push({ role: r.role, objectId: r.id, type: o.type, reason: 'no-text-node' });
        else if (!n.text.visible) hits.MISSING_NODE.push({ role: r.role, objectId: r.id, type: o.type, reason: 'text-node-hidden' });
      }
    }

    const endRoles = spec.set === 'A' ? ['source', 'target'] : spec.set === 'C' ? ['note1', 'note2'] : [];
    const lineObj = info.lineId ? board.get(info.lineId) : null;
    const raw = pre.rawLine;
    const poly = pre.polyFlat;
    const contours = {};
    if (lineObj && Array.isArray(raw) && raw.length >= 4 && poly && poly.length >= 4 && Number.isFinite(raw[0])) {
      for (const role of endRoles) {
        const rid = info.ids[role];
        const o = rid ? board.get(rid) : null;
        if (o) contours[role] = dockContourOf(o);
      }
      const roleOfId = id => {
        const r = info.roles.find(x => x.id === id);
        return r ? r.role : 'unknown';
      };
      const ends = [
        { end: 'from', ti: 0, obj: lineObj.from && lineObj.from.id ? board.get(lineObj.from.id) : null, role: lineObj.from && lineObj.from.id ? roleOfId(lineObj.from.id) : 'unknown' },
        { end: 'to', ti: raw.length - 2, obj: lineObj.to && lineObj.to.id ? board.get(lineObj.to.id) : null, role: lineObj.to && lineObj.to.id ? roleOfId(lineObj.to.id) : 'unknown' },
      ];
      for (const e of ends) {
        const px = raw[e.ti], py = raw[e.ti + 1];
        if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
        if (e.obj) {
          const c = dockContourOf(e.obj);
          const insideOwn = c.inside(px, py);
          const d = c.dist(px, py);
          if (d < 3 - 1e-6 || d > 10 + 1e-6) {
            hits.END_OFF.push({
              end: e.end, role: e.role, objectId: e.obj.id, type: e.obj.type,
              kind: e.obj.kind || null, distance: round(d), inside: insideOwn,
            });
          }
        }
        for (const role of endRoles) {
          const c = contours[role];
          if (!c) continue;
          if (c.inside(px, py)) {
            hits.END_INSIDE.push({
              end: e.end, role, objectId: c.obj.id, type: c.obj.type,
              kind: c.obj.kind || null, depth: round(c.dist(px, py)),
            });
          }
        }
      }

      for (const role of endRoles) {
        const c = contours[role];
        if (!c) continue;
        const md = maxPathDepth(poly, c);
        if (md.depth > 1) {
          hits.THROUGH.push({
            role, objectId: c.obj.id, type: c.obj.type, kind: c.obj.kind || null,
            maxDepth: round(md.depth), at: { x: round(md.x), y: round(md.y) },
          });
        }
      }

      const width = lineObj.width || 2;
      const caps = [{ atEnd: false, cap: lineObj.startCap }, { atEnd: true, cap: lineObj.endCap }];
      for (const { atEnd, cap } of caps) {
        if (cap !== 'arrow') continue;
        const n = raw.length;
        const tipI = atEnd ? n - 2 : 0;
        const tx = raw[tipI], ty = raw[tipI + 1];
        const step = atEnd ? -2 : 2;
        let i = tipI + step;
        while (i >= 0 && i < n && Math.hypot(raw[i] - tx, raw[i + 1] - ty) < 1e-8) i += step;
        let segLen = 0;
        if (i >= 0 && i < n) segLen = Math.hypot(raw[i] - tx, raw[i + 1] - ty);
        const arrowLen = 7 + width * 2.6;
        if (segLen < arrowLen - 1e-9) {
          hits.TIP_CRAMPED.push({ atEnd, cap, width, arrowLen: round(arrowLen), segmentLen: round(segLen) });
        }
      }

      if (pre.labelBox && lineObj.label && lineObj.label.trim()) {
        const lb = pre.labelBox;
        const overlaps = [];
        for (const role of endRoles) {
          const c = contours[role];
          if (c && rectIntersectsContour(lb, c)) {
            overlaps.push({ role, objectId: c.obj.id, type: c.obj.type, kind: c.obj.kind || null });
          }
        }
        if (overlaps.length) {
          hits.LABEL_ON_OBJECT.push({
            labelBox: { x: round(lb.x), y: round(lb.y), w: round(lb.w), h: round(lb.h) },
            overlaps,
          });
        }
        let total = 0, covered = 0;
        for (let i = 0; i + 3 < poly.length; i += 2) {
          const ax = poly[i], ay = poly[i + 1], bx = poly[i + 2], by = poly[i + 3];
          const len = Math.hypot(bx - ax, by - ay);
          total += len;
          if (len > 0) covered += segRectLength(ax, ay, bx, by, lb);
        }
        const ratio = total > 0 ? covered / total : 0;
        if (ratio > 0.7 + 1e-9) {
          hits.LABEL_HIDES_LINE.push({
            ratio: round(ratio), coveredLength: round(covered), totalLength: round(total),
            labelBox: { x: round(lb.x), y: round(lb.y), w: round(lb.w), h: round(lb.h) },
          });
        }
      }
    }

    for (const r of info.roles) {
      if (r.role === 'line') continue;
      const o = board.get(r.id);
      if (!o) continue;
      const ti = buildTextInfo(o);
      if (!ti || !ti.hasGlyphs) continue;
      if (ti.clipped) {
        hits.TEXT_CLIPPED.push({
          role: r.role, objectId: o.id, type: o.type, kind: o.kind || null,
          drawnWidth: round(ti.drawnWidth), drawnHeight: round(ti.drawnHeight),
          boxWidth: round(ti.maskBox.w), boxHeight: round(ti.maskBox.h),
        });
      }
      if (ti.tiny) {
        hits.TEXT_TINY.push({ role: r.role, objectId: o.id, type: o.type, kind: o.kind || null, fontSize: ti.layout.fontSize });
      }
      const cont = contourOf(o);
      const outsideLines = [];
      const mb = ti.maskBox;
      ti.lineRects.forEach((lr, idx) => {
        if (lr.w <= 0.01) return;
        let x0 = lr.x, y0 = lr.y, x1 = lr.x + lr.w, y1 = lr.y + lr.h;
        if (ti.clipped) {
          x0 = Math.max(x0, mb.x);
          y0 = Math.max(y0, mb.y);
          x1 = Math.min(x1, mb.x + mb.w);
          y1 = Math.min(y1, mb.y + mb.h);
          if (x1 - x0 <= 0.01 || y1 - y0 <= 0.01) return;
        }
        const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
        let out = 0;
        for (const [x, y] of corners) {
          const ok = cont.inside(x, y) || cont.dist(x, y) <= 0.05;
          if (!ok) out++;
        }
        if (out > 0) outsideLines.push({ line: idx, width: round(x1 - x0), height: round(y1 - y0), cornersOutside: out });
      });
      if (outsideLines.length) {
        hits.TEXT_OUTSIDE.push({
          role: r.role, objectId: o.id, type: o.type, kind: o.kind || null,
          contour: o.type === 'shape' ? o.kind : 'box', lines: outsideLines,
        });
      }
    }

    for (const flag of Object.keys(hits)) {
      if (hits[flag].length) {
        flags.push({ case: spec.id, set: spec.set, placement: spec.placement || null, flag, values: { hits: hits[flag] } });
      }
    }
    return flags;
  }

  // ---------- Rendering helpers ----------
  let sheetCanvas = null, sheetCtx = null;

  function ensureSheetCanvas() {
    if (!sheetCanvas) {
      sheetCanvas = document.createElement('canvas');
      sheetCanvas.id = 'qa-sheet-canvas';
      sheetCanvas.width = 1728;
      sheetCanvas.height = 1296;
      document.body.appendChild(sheetCanvas);
      sheetCtx = sheetCanvas.getContext('2d');
    }
    return sheetCanvas;
  }

  function beginSheet() {
    ensureSheetCanvas();
    sheetCanvas.style.display = 'none';
    const ov = document.getElementById('qa-captions');
    if (ov) ov.style.display = 'none';
    document.documentElement.classList.remove('qa-sheet-view');
    sheetCtx.save();
    sheetCtx.setTransform(1, 0, 0, 1, 0, 0);
    sheetCtx.fillStyle = bgColor;
    sheetCtx.fillRect(0, 0, 1728, 1296);
    sheetCtx.restore();
  }

  function showSheet(captions) {
    ensureSheetCanvas();
    sheetCanvas.style.display = 'block';
    let ov = document.getElementById('qa-captions');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'qa-captions';
      document.body.appendChild(ov);
    }
    ov.replaceChildren();
    ov.style.display = 'block';
    for (const cap of captions) {
      const d = document.createElement('div');
      d.className = 'qa-cap';
      d.textContent = cap.id;
      d.style.left = (cap.cell.x + 6) + 'px';
      d.style.top = (cap.cell.y + 3) + 'px';
      ov.appendChild(d);
    }
    document.documentElement.classList.add('qa-sheet-view');
  }

  function hideSheet() {
    if (sheetCanvas) sheetCanvas.style.display = 'none';
    const ov = document.getElementById('qa-captions');
    if (ov) ov.style.display = 'none';
    document.documentElement.classList.remove('qa-sheet-view');
  }

  function captureCell(cell) {
    if (!sheetCanvas || !sheetCtx) return;
    const gl = renderer.app.canvas;
    const sx = gl.width / Math.max(1, renderer.width);
    const sy = gl.height / Math.max(1, renderer.height);
    sheetCtx.drawImage(gl, cell.x * sx, cell.y * sy, cell.w * sx, cell.h * sy, cell.x, cell.y, cell.w, cell.h);
  }

  function expectedResolution() {
    const dpr = window.devicePixelRatio || 1;
    const density = Math.min(dpr, 2);
    const extra = renderer.smoothLines && renderer.lineEnds && renderer.lineEnds.size
      ? Math.sqrt(8294400 / Math.max(1, renderer.width * renderer.height))
      : 0;
    const lo = Math.max(dpr, 2);
    const hi = Math.min(lo, 3);
    return Math.max(density, Math.min(hi, extra));
  }

  function prepareTextRes(cam) {
    if (renderer.resTimer) {
      clearTimeout(renderer.resTimer);
      renderer.resTimer = 0;
    }
    const res = expectedResolution();
    if (Math.abs(renderer.app.renderer.resolution - res) > 1e-9) {
      try {
        renderer.app.renderer.resize(renderer.width, renderer.height, res);
      } catch (e) {
        /* ignore */
      }
    }
    const want = cam.z * renderer.app.renderer.resolution;
    const steps = [0.25, 0.5, 1, 1.5, 2, 3, 4];
    const textRes = steps.find(s => s >= want) || 4;
    renderer.textRes = textRes;
    if (renderer.nodes && renderer.nodes.values) {
      for (const n of renderer.nodes.values()) {
        if (n.text) n.text.resolution = textRes;
      }
    }
  }

  async function settle(ids, imageIds) {
    const t0 = performance.now();
    while (imageIds.length && !imageIds.every(id => renderer.images.has(id)) && performance.now() - t0 < 3000) {
      await new Promise(r => setTimeout(r, 4));
    }
    prepareTextRes(renderer.cam);
    renderer.renderNow();
    for (let iter = 0; iter < 8; iter++) {
      const pending = renderer.pendingText ? renderer.pendingText.size : 0;
      const resQ = renderer.resQueue ? renderer.resQueue.length : 0;
      const imgsOk = imageIds.every(id => renderer.images.has(id));
      const nodesOk = ids.every(id => {
        const n = renderer.nodes.get(id);
        if (!n || !n.c || !n.c.visible || !n.c.children || !n.c.children.length) return false;
        if (n.text && !n.text.visible) return false;
        return true;
      });
      if (pending === 0 && resQ === 0 && imgsOk && nodesOk) return true;
      if (iter === 0 && imageIds.length && !imgsOk) {
        const t1 = performance.now();
        while (!imageIds.every(id => renderer.images.has(id)) && performance.now() - t1 < 2000) {
          await new Promise(r => setTimeout(r, 4));
        }
      }
      await new Promise(r => requestAnimationFrame(r));
      prepareTextRes(renderer.cam);
      renderer.renderNow();
    }
    return false;
  }

  function geometryRecord(spec, info, pre, cam, zoom, cell) {
    const objects = [];
    for (const r of info.roles) {
      if (r.role === 'line') continue;
      const o = board.get(r.id);
      if (!o) continue;
      const { src, ...rest } = o;
      const safe = { role: r.role, ...rest };
      if (src !== undefined) {
        safe.srcLength = src.length;
        safe.srcPrefix = src.slice(0, 32);
      }
      if (o.type === 'note' || o.type === 'shape' || o.type === 'text') {
        const ti = buildTextInfo(o);
        if (ti) {
          safe.textLayout = {
            fontSize: ti.layout.fontSize,
            lineHeight: ti.layout.lineHeight,
            height: ti.layout.height,
            lines: ti.layout.lines,
            box: {
              x: round(ti.box.x), y: round(ti.box.y),
              w: round(ti.box.w), h: round(ti.box.h),
            },
            drawnWidth: round(ti.drawnWidth),
            drawnHeight: round(ti.drawnHeight),
            clipped: ti.clipped,
          };
        }
      }
      objects.push(safe);
    }
    const lineObj = info.lineId ? board.get(info.lineId) : null;
    let lineGeom = null;
    if (lineObj) {
      lineGeom = {
        id: lineObj.id,
        role: 'line',
        style: lineObj.style,
        width: lineObj.width,
        dashed: !!lineObj.dashed,
        color: lineObj.color,
        startCap: lineObj.startCap,
        endCap: lineObj.endCap,
        from: lineObj.from,
        to: lineObj.to,
        label: lineObj.label !== undefined ? lineObj.label : null,
        points: pre.rawLine,
        ...(lineObj.style === 'curve' ? { flattenedPoints: pre.polyFlat } : {}),
        labelPos: pre.labelPos,
        labelBox: pre.labelBox,
        labelLayout: pre.labelLayout ? {
          w: round(pre.labelLayout.w), h: round(pre.labelLayout.h),
          lines: pre.labelLayout.lines, lineHeight: pre.labelLayout.lineHeight,
        } : null,
      };
    }
    const { id, set, ...params } = spec;
    return {
      id, set,
      sheet: null,
      cell: cell ? { x: cell.x, y: cell.y, w: cell.w, h: cell.h } : null,
      params,
      ids: { ...info.ids },
      zoom: round4(zoom),
      camera: { x: round4(cam.x), y: round4(cam.y), z: round4(cam.z) },
      bbox: { x: round(pre.bbox.x), y: round(pre.bbox.y), w: round(pre.bbox.w), h: round(pre.bbox.h) },
      geometry: {
        objects,
        line: lineGeom,
        overlapFraction: pre.overlapFraction !== null ? round4(pre.overlapFraction) : null,
      },
    };
  }

  // ---------- Error capture ----------
  const state = { currentCase: null, errors: [], active: null };
  const origConsoleError = console.error.bind(console);
  console.error = (...args) => {
    let msg;
    try {
      msg = args.map(a => {
        if (a instanceof Error) return a.stack || a.message;
        if (typeof a === 'object') { try { return JSON.stringify(a); } catch (e) { return String(a); } }
        return String(a);
      }).join(' ');
    } catch (e) {
      msg = String(args);
    }
    state.errors.push({ case: state.currentCase, type: 'console', message: msg });
    origConsoleError(...args);
  };
  window.addEventListener('error', e => {
    state.errors.push({ case: state.currentCase, type: 'pageerror', message: String((e && (e.message || e.error)) || e) });
  });
  window.addEventListener('unhandledrejection', e => {
    const r = e && e.reason;
    state.errors.push({ case: state.currentCase, type: 'unhandledrejection', message: String((r && (r.stack || r.message)) || r) });
  });
  function takeErrors(cid) {
    const mine = state.errors.filter(e => e.case === cid);
    state.errors = state.errors.filter(e => e.case !== cid);
    return mine;
  }
  function drainErrors() {
    const out = state.errors.slice();
    state.errors = [];
    return out;
  }

  // ---------- Public page API ----------
  async function runCell(spec, cell) {
    state.currentCase = spec.id;
    const info = createSpecObjects(spec);
    let pre = computeGeometry(spec, info);
    const inner = { x: cell.x + 5, y: cell.y + 25, w: cell.w - 10, h: cell.h - 30 };
    let zoom, cam, settled;
    const show = async () => {
      zoom = Math.min(1.25, inner.w / pre.bbox.w, inner.h / pre.bbox.h);
      cam = {
        x: inner.x + inner.w / 2 - (pre.bbox.x + pre.bbox.w / 2) * zoom,
        y: inner.y + inner.h / 2 - (pre.bbox.y + pre.bbox.h / 2) * zoom,
        z: zoom,
      };
      app.setCam(cam);
      settled = await settle(info.roles.map(r => r.id), info.imageIds);
    };
    await show();
    const planned = pre.labelPos;
    pre = computeGeometry(spec, info);
    if (planned && Math.hypot(planned.x - pre.labelPos.x, planned.y - pre.labelPos.y) > 0.5) await show();
    const flags = checkCase(spec, info, pre);
    if (!settled) state.errors.push({ case: spec.id, type: 'unsettled', message: 'rendering did not settle' });
    const errs = takeErrors(spec.id);
    if (errs.length) {
      flags.push({ case: spec.id, set: spec.set, placement: spec.placement || null, flag: 'PAGE_ERROR', values: { errors: errs } });
    }
    captureCell(cell);
    const record = geometryRecord(spec, info, pre, cam, zoom, cell);
    return { record, flags };
  }

  function startCase(spec) {
    state.currentCase = spec.id;
    const info = createSpecObjects(spec);
    const pre = computeGeometry(spec, info);
    state.active = { spec, info, pre };
    return { ids: { ...info.ids }, bbox: pre.bbox };
  }

  async function finishSingle(cam, zoom) {
    const { spec, info } = state.active;
    app.setCam(cam);
    const settled = await settle(info.roles.map(r => r.id), info.imageIds);
    const pre = computeGeometry(spec, info);
    const flags = checkCase(spec, info, pre);
    if (!settled) state.errors.push({ case: spec.id, type: 'unsettled', message: 'rendering did not settle' });
    const errs = takeErrors(spec.id);
    if (errs.length) {
      flags.push({ case: spec.id, set: spec.set, placement: spec.placement || null, flag: 'PAGE_ERROR', values: { errors: errs } });
    }
    const record = geometryRecord(spec, info, pre, cam, zoom, null);
    return { ids: { ...info.ids }, bbox: pre.bbox, flags, geometry: record.geometry };
  }

  window.__qa = {
    startCase,
    finishSingle,
    runCell,
    beginSheet,
    showSheet,
    hideSheet,
    drainErrors,
  };
}


// ---------------------------------------------------------------------------

async function main() {
  const { set: onlySet, case: onlyCase } = args;
  fs.mkdirSync(SHEETS, { recursive: true });
  const allSpecs = buildSpecs();

  const browser = await chromium.launch({
    executablePath: process.env.TAFEL_CHROMIUM || undefined,
    headless: true,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
  });
  const context = await browser.newContext({
    viewport: { width: VIEW_W, height: VIEW_H },
    deviceScaleFactor: 1,
  });

  const nodePageErrors = [];
  let currentCase = null;
  async function openPage() {
    const page = await context.newPage();
    page.on('pageerror', e => {
      nodePageErrors.push({ case: currentCase, message: String(e) });
    });
    await page.goto(APP_URL, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForFunction(() => window.tafel, null, { timeout: 45000 });
    await page.evaluate(INIT_FN);
    return page;
  }

  if (onlyCase) {
    const all = [...allSpecs.A, ...allSpecs.B, ...allSpecs.C];
    const spec = all.find(s => s.id === onlyCase);
    if (!spec) throw new Error('Case not found: ' + onlyCase);
    const page = await openPage();
    currentCase = spec.id;
    const info = await page.evaluate(s => window.__qa.startCase(s), spec);
    const pad = 40;
    const vw = Math.max(VIEW_W, Math.ceil(info.bbox.w * 1.5) + pad * 2);
    const vh = Math.max(VIEW_H, Math.ceil(info.bbox.h * 1.5) + pad * 2);
    if (vw !== VIEW_W || vh !== VIEW_H) {
      await page.setViewportSize({ width: vw, height: vh });
      await page.evaluate(async () => {
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      });
    }
    const cx = info.bbox.x + info.bbox.w / 2;
    const cy = info.bbox.y + info.bbox.h / 2;
    const cam = { x: vw / 2 - cx * 1.5, y: vh / 2 - cy * 1.5, z: 1.5 };
    const res = await page.evaluate(({ cam }) => window.__qa.finishSingle(cam, 1.5), { cam });
    const file = path.join(SHEETS, `case-${spec.id}.png`);
    await page.screenshot({ path: file, type: 'png' });
    const out = {
      case: spec.id,
      params: paramsOf(spec),
      viewport: { width: vw, height: vh },
      zoom: 1.5,
      camera: cam,
      ids: res.ids,
      bbox: res.bbox,
      flags: res.flags,
      geometry: res.geometry,
      screenshot: file,
    };
    console.log(JSON.stringify(out, null, 2));
    await page.close();
    await browser.close();
    return;
  }

  const setsToRun = onlySet ? [onlySet] : ['A', 'B', 'C'];
  const records = [];
  const flags = [];
  const meta = { sheets: 0, pages: 0, notes: [] };
  const usedSets = onlySet ? { [onlySet]: allSpecs[onlySet] } : allSpecs;

  let page = await openPage();
  meta.pages++;
  let sheetsOnPage = 0;
  const extraErrors = [];
  // Late errors live in the page, so collect them before it closes.
  const closePage = async () => {
    extraErrors.push(...await page.evaluate(() => window.__qa.drainErrors()));
    await page.close();
  };

  for (const setId of setsToRun) {
    const specs = allSpecs[setId];
    const sheetCount = Math.ceil(specs.length / PER_SHEET);
    for (let s = 0; s < sheetCount; s++) {
      if (sheetsOnPage >= 25) {
        await closePage();
        page = await openPage();
        meta.pages++;
        sheetsOnPage = 0;
      }
      const slice = specs.slice(s * PER_SHEET, (s + 1) * PER_SHEET);
      const sheetName = `${setId}-${String(s + 1).padStart(3, '0')}.png`;
      const sheetRel = `sheets/${sheetName}`;
      await page.evaluate(() => window.__qa.beginSheet());
      const captions = [];
      for (let ci = 0; ci < slice.length; ci++) {
        const spec = slice[ci];
        const col = ci % COLS;
        const row = Math.floor(ci / COLS);
        const cell = { x: col * CELL_W, y: row * CELL_H, w: CELL_W, h: CELL_H };
        currentCase = spec.id;
        let res;
        try {
          res = await page.evaluate(({ spec, cell }) => window.__qa.runCell(spec, cell), { spec, cell });
        } catch (err) {
          const msg = String(err && err.message ? err.message : err);
          console.error(`ERROR ${spec.id}: ${msg}`);
          flags.push({
            case: spec.id,
            set: setId,
            placement: spec.placement || null,
            flag: 'PAGE_ERROR',
            values: { errors: [{ type: 'evaluate', message: msg }] },
          });
          records.push({
            id: spec.id,
            set: setId,
            sheet: sheetRel,
            cell,
            params: paramsOf(spec),
            ids: {},
            geometry: null,
            error: msg,
          });
          captions.push({ id: spec.id, cell });
          continue;
        }
        res.record.sheet = sheetRel;
        res.record.cell = cell;
        records.push(res.record);
        for (const f of res.flags) flags.push(f);
        captions.push({ id: spec.id, cell });
      }
      await page.evaluate(caps => window.__qa.showSheet(caps), captions);
      await page.screenshot({ path: path.join(SHEETS, sheetName), type: 'png' });
      await page.evaluate(() => window.__qa.hideSheet());
      meta.sheets++;
      sheetsOnPage++;
      if ((s + 1) % 10 === 0 || s === sheetCount - 1) {
        console.log(`${setId}: sheet ${s + 1}/${sheetCount}`);
      }
    }
  }

  await closePage();
  await browser.close();

  // Late page-side errors and Node-observed page errors.
  for (const e of [...extraErrors, ...nodePageErrors]) {
    if (!e.case) meta.notes.push(`Page error outside any case: ${e.message}`);
  }
  for (const e of extraErrors) {
    if (!e.case) continue;
    flags.push({
      case: e.case,
      set: e.case[0] || null,
      placement: null,
      flag: 'PAGE_ERROR',
      values: { errors: [{ type: e.type, message: e.message }] },
    });
  }
  for (const e of nodePageErrors) {
    if (!e.case) continue;
    const cid = e.case;
    const exists = flags.some(f => f.case === cid && f.flag === 'PAGE_ERROR' && f.values.errors?.some(x => x.message === e.message));
    if (!exists) {
      flags.push({
        case: cid,
        set: cid[0],
        placement: null,
        flag: 'PAGE_ERROR',
        values: { errors: [{ type: 'node-pageerror', message: e.message }] },
      });
    }
  }

  fs.writeFileSync(path.join(OUT, 'cases.json'), JSON.stringify(records, null, 1));
  fs.writeFileSync(path.join(OUT, 'flags.json'), JSON.stringify(flags, null, 1));
  const summary = summarize(records, flags, usedSets, meta);
  fs.writeFileSync(path.join(OUT, 'summary.md'), summary);

  console.log('DONE', JSON.stringify({
    cases: records.length,
    flags: flags.length,
    sheets: meta.sheets,
    pages: meta.pages,
    bySet: Object.fromEntries(['A', 'B', 'C'].map(s => [s, {
      cases: records.filter(r => r.set === s).length,
      sheets: new Set(records.filter(r => r.set === s).map(r => r.sheet)).size,
      sheetsOnDisk: fs.existsSync(SHEETS) ? fs.readdirSync(SHEETS).filter(f => f.startsWith(s + '-') && f.endsWith('.png')).length : 0,
    }])),
    flagCounts: Object.fromEntries(FLAG_TYPES.map(ft => [ft, flags.filter(f => f.flag === ft).length])),
  }));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
