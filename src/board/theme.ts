// Liest die CSS-Variablen aus theme.css und wandelt sie in Farben für WebGL um.
// So steuert theme.css auch alles, was auf der Fläche gezeichnet wird.

export const isHex = (value: string) => /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(value);

export interface Rgba {
  color: number;
  alpha: number;
}

const probe = (() => {
  let ctx: CanvasRenderingContext2D | null = null;
  return () => {
    if (!ctx) {
      const c = document.createElement('canvas');
      c.width = c.height = 1;
      ctx = c.getContext('2d', { willReadFrequently: true })!;
    }
    return ctx;
  };
})();

const cache = new Map<string, Rgba>();

/** Wandelt jede CSS-Farbe (auch oklch) in RGB + Alpha um. */
export function parseColor(css: string): Rgba {
  const key = css.trim();
  // Preserve RGB even at zero alpha and avoid caching every slider position.
  if (isHex(key)) return { color: parseInt(key.slice(1, 7), 16), alpha: parseInt(key.slice(7) || 'ff', 16) / 255 };
  const hit = cache.get(key);
  if (hit) return hit;
  const ctx = probe();
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillStyle = '#000';
  ctx.fillStyle = key;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  // getImageData liefert bereits unvormultiplizierte Farbkanäle.
  const res = { color: (r << 16) | (g << 8) | b, alpha: a / 255 };
  cache.set(key, res);
  return res;
}

export class Theme {
  private vars = new Map<string, string>();
  private listeners = new Set<() => void>();
  dark = false;

  constructor() {
    this.refresh();
  }

  refresh(): void {
    this.vars.clear();
    cache.clear();
    this.dark = document.documentElement.dataset.theme === 'dark';
    this.listeners.forEach(l => l());
  }

  onChange(l: () => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  raw(name: string): string {
    const literal = name.slice(name.indexOf('#'));
    if ((name.startsWith('--ink-#') || name.startsWith('--note-#')) && isHex(literal)) return literal;
    let v = this.vars.get(name);
    if (v === undefined) {
      v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      this.vars.set(name, v);
    }
    return v;
  }

  rgba(name: string): Rgba {
    return parseColor(this.raw(name) || '#ff00ff');
  }

  color(name: string): number {
    return this.rgba(name).color;
  }

  paperText(slot: string): string {
    const css = this.raw('--note-' + slot);
    if (!isHex(slot) && !this.raw('--scheme-active')) return '--note-text';
    const { color: rgb, alpha } = parseColor(css);
    const bg = this.color('--canvas');
    const luminance = [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => {
      const shift = 16 - 8 * i;
      const v = (((rgb >> shift) & 255) * alpha + ((bg >> shift) & 255) * (1 - alpha)) / 255;
      return sum + weight * (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    }, 0);
    return luminance > .179 ? '--paper-black' : '--paper-white';
  }

  num(name: string, fallback: number): number {
    const v = parseFloat(this.raw(name));
    return Number.isFinite(v) ? v : fallback;
  }

  font(name = '--font-note'): string {
    return this.raw(name) || 'system-ui, sans-serif';
  }
}
