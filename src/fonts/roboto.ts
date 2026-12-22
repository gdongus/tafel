/** The build ships both fonts in the compressed payload (vite.config.ts); the dev server serves them as files. */
export async function roboto(isBold = false): Promise<Uint8Array<ArrayBuffer>> {
  if (!import.meta.env.DEV) return window.tafelBoot!.fonts[isBold ? 1 : 0];
  const { default: url } = isBold ? await import('./roboto-700.ttf.gz?url') : await import('./roboto-350.ttf.gz?url');
  // The dev server marks .gz files as gzip-encoded, so the browser has already unpacked them.
  return new Uint8Array(await (await fetch(url)).arrayBuffer());
}
