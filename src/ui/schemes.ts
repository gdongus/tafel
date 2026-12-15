import { closePopover } from './dom';
import { NOTE_COLORS, type NoteColor } from '../model/types';

// Wada combinations, each row runs from pale to deep. Keep the three
// retro columns in the light slots and retain stable IDs in shared boards.
const schemes: Record<string, string> = {
  Porzellan: 'E7EBF2 C5CFE0 A2B2CD 7B879C 535B69 EFE7E6 D9C5C3 C1A19E 937A78 625251 FDFCF1 FBF7DD F8F2C8 BCB898 7E7B66 CCCFCB 858C83 253121 1C2519 131911', // 321
  Lagune: 'E6F3E8 C4E3C9 A0D2A8 7AA080 526B56 BDE2E0 61BAB5 009087 006D67 004945 FFFCEB FFF8CF FFF3B2 C2B987 827C5B C3DDE6 70AEC3 006E93 005470 00384B', // 281
  Aprikose: 'FCEEEF F9D6D9 F6BDC1 BB9093 7D6062 FDFCF1 FBF7DD F8F2C8 BCB898 7E7B66 FEF2DD FDDFAD FBCC7A BF9B5D 80683E EDD2C8 D3937D B03F16 863011 5A200B', // 246
  Dämmerung: 'FEF0D5 FCDB9C FAC55F BE9648 806430 F0EAED DCCED3 C7B0B8 97868C 655A5E C8CED0 7C8A8F 2C424A 213238 162226 D6C6D3 9E7897 520E45 3E0B34 2A0723', // 329
  Sonne: 'F4D8DB E5A3A9 D56A75 A25159 6D363C FFF7BD FFEC61 FFE100 C2AB00 827300 E9E8D1 CAC891 AAA64D 817E3B 575527 C3C9D3 717F97 011B45 011534 010E23', // 265
  Plakat: 'F7BEC3 EB656F DF0716 A90511 72040B FDEDBD FBD461 F9B900 BD8D00 7F5E00 E9D7E7 CAA0C5 A966A2 804E7B 563453 C3DBED 70A9D4 0065B3 004D88 00345B', // 257
  Herbst: 'ECD2C2 D2936E B65115 8A3E10 5D290B FCE7BD F9C561 F5A100 BA7A00 7D5200 DADCCC A7AB85 71773A 565A2C 3A3D1E D0D2DB 8F93AA 373F68 2A304F 1C2035', // 297
  Sorbet: 'FEF2E5 FCE1C2 FACE9D BE9D77 806950 FDFAC7 FBF47A F9EE28 BDB51E 7F7914 EFF7F2 D8ECE1 C0E1CE 92AB9D 627369 F3EFE7 E2D8C5 CCB998 9B8D74 685E4E', // 317
};
const slots: NoteColor[] = [
  'teal', 'green', 'lime', 'p0', 'p1',
  'violet', 'pink', 'orange', 'p2', 'p3',
  'gray', 'blue', 'ochre', 'p4', 'p5',
  'p6', 'yellow', 'p7', 'p8', 'p9',
];
const key = 'tafel.scheme';
const defaultScheme = 'Porzellan';
let current = defaultScheme;

export function papers(): NoteColor[] {
  return schemes[current] ? slots : NOTE_COLORS;
}

export function defaultPaper(): NoteColor {
  return schemes[current] ? 'green' : 'yellow';
}

function apply(name: string) {
  current = name;
  const colors = schemes[name]?.split(' ');
  const style = document.documentElement.style;
  slots.forEach((slot, i) => {
    // Extended slots stay readable for collaborators using Classic.
    const fallback = !NOTE_COLORS.includes(slot) ? 'var(--note-' + NOTE_COLORS[Number(slot[1])] + ')' : '';
    style.setProperty('--note-' + slot, colors ? '#' + colors[i] : fallback);
  });
  document.documentElement.toggleAttribute('data-scheme', !!colors);
}

export function initScheme() {
  let name = defaultScheme;
  try {
    const saved = localStorage.getItem(key);
    if (saved === 'Klassisch' || (saved && Object.hasOwn(schemes, saved))) name = saved;
  } catch { /* private browsing */ }
  apply(name);
}

// Original swatches from each row, independent of the currently applied theme.
function preview(name: string) {
  const tones = schemes[name]?.split(' ');
  const colors = tones ? [2, 7, 12, 17].map(i => tones[i]) : ['57BEA8', 'F1A7BE', '5DBBE6', '3C8DB6'];
  return `<span>${name}</span><span class="scheme-colors" aria-hidden="true">${colors.map(c =>
    `<i style="background:#${c}"></i>`).join('')}</span>`;
}

export function schemePicker(refresh: () => void) {
  const names = ['Klassisch', ...Object.keys(schemes)];
  const choose = (name: string) => {
    apply(name);
    try { localStorage.setItem(key, current); } catch { /* session only */ }
    refresh();
  };
  if (CSS.supports('appearance', 'base-select') && 'HTMLSelectedContentElement' in window) {
    const select = document.createElement('select');
    select.setAttribute('aria-label', 'Farbschema');
    select.className = 'scheme-picker';
    select.innerHTML = '<button type="button"><selectedcontent></selectedcontent></button>';
    for (const name of names) {
      const option = new Option(name, name);
      option.innerHTML = preview(name);
      select.add(option);
    }
    select.value = current;
    select.onchange = () => choose(select.value);
    return select;
  }

  // Older browsers only render plain text inside native options.
  const button = document.createElement('button');
  button.className = 'scheme-picker';
  button.innerHTML = preview(current);
  button.onclick = () => {
    const menu = button.closest('.menu')!;
    menu.replaceChildren(...names.map(name => {
      const item = document.createElement('button');
      item.className = 'menu-item scheme-option';
      item.setAttribute('aria-pressed', String(current === name));
      item.innerHTML = preview(name);
      item.onclick = () => { choose(name); closePopover(); };
      return item;
    }));
    menu.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus();
  };
  return button;
}
