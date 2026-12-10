// Liest die CSS-Variablen aus theme.css und wandelt sie in Farben für WebGL um.
// So steuert theme.css auch alles, was auf der Fläche gezeichnet wird.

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
  const hit = cache.get(key);
  if (hit) return hit;
  const ctx = probe();
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillStyle = '#000';
  ctx.fillStyle = key;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  // Vormultipliziertes Alpha rückgängig machen.
  const alpha = a / 255;
  const un = (v: number) => (alpha > 0 ? Math.min(255, Math.round(v / alpha)) : 0);
  const res = { color: (un(r) << 16) | (un(g) << 8) | un(b), alpha };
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

  num(name: string, fallback: number): number {
    const v = parseFloat(this.raw(name));
    return Number.isFinite(v) ? v : fallback;
  }

  font(name = '--font-note'): string {
    return this.raw(name) || 'system-ui, sans-serif';
  }
}
