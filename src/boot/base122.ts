/**
 * Base122-Kodierung (Schema nach Kevin Albertson, MIT): 7 Bit je Zeichen statt 8 Bit
 * bei Base64-Gruppen. Ein legales 7-Bit-Stück wird ein Zeichen mit demselben Code;
 * ein „illegales“ Stück (Index 0–6 in ILLEGAL) wird mit dem folgenden 7-Bit-Stück zu
 * einem Zeichen mit Codepunkt 0x80 + (Index << 7 | folgendes Stück) zusammengefasst –
 * als UTF-8 zwei Byte (110xxxxx 10xxxxxx), als JS-Zeichen ein Codepunkt unter 0x800.
 * Index 7 markiert die verkürzte letzte Gruppe (mit Nullen auf 7 Bit aufgefüllt; die
 * Auffüllbits fallen beim Entpacken weg, weil nur volle Bytes ausgegeben werden).
 * Die illegalen Werte halten das Ergebnis frei von NUL, Zeilenumbrüchen, „, &, \ und <.
 * In der gebauten Datei steht die Kodierung im <script id="tafel-app">; der Bootstrap
 * bettet decode per decode.toString() ein (vite.config.ts), deshalb steht die Liste
 * in decode noch einmal – decode darf keine äußeren Verweise haben.
 */
const ILLEGAL = [0x00, 0x0a, 0x0d, 0x22, 0x26, 0x5c, 0x3c];

export function encode(bytes: Uint8Array): string {
  const groups: number[] = [];
  let acc = 0;
  let accBits = 0;
  for (const b of bytes) {
    acc = (acc << 8) | b;
    accBits += 8;
    while (accBits >= 7) {
      accBits -= 7;
      groups.push((acc >> accBits) & 0x7f);
      acc &= (1 << accBits) - 1;
    }
  }
  const short = accBits > 0;
  if (short) groups.push(acc << (7 - accBits));
  let out = '';
  let i = 0;
  while (i < groups.length) {
    const g = groups[i];
    const idx = ILLEGAL.indexOf(g);
    if (short && i === groups.length - 1) {
      out += String.fromCharCode(idx >= 0 ? 0x80 + ((7 << 7) | g) : g);
      i++;
    } else if (idx >= 0) {
      const next = i + 1 < groups.length ? groups[i + 1] : 0;
      out += String.fromCharCode(0x80 + ((idx << 7) | next));
      i++;
      if (i < groups.length) i++;
    } else {
      out += String.fromCharCode(g);
      i++;
    }
  }
  return out;
}

export function decode(text: string): Uint8Array {
  var illegal = [0x00, 0x0a, 0x0d, 0x22, 0x26, 0x5c, 0x3c];
  var bytes = new Uint8Array(Math.floor((text.length * 14) / 8) + 1);
  var acc = 0;
  var accBits = 0;
  var outIndex = 0;
  var push = function (v: number, count: number): void {
    acc = (acc << count) | v;
    accBits += count;
    while (accBits >= 8) {
      accBits -= 8;
      bytes[outIndex++] = (acc >> accBits) & 0xff;
      acc &= (1 << accBits) - 1;
    }
  };
  for (var i = 0; i < text.length; i++) {
    var c = text.charCodeAt(i);
    if (c < 0x80) {
      push(c, 7);
    } else {
      var idx = (c - 0x80) >> 7;
      var next = (c - 0x80) & 0x7f;
      if (idx === 7) {
        push(next, 7);
      } else {
        push(illegal[idx], 7);
        push(next, 7);
      }
    }
  }
  return bytes.slice(0, outIndex);
}
