import regular from './roboto-350.ttf.gz?url';
import bold from './roboto-700.ttf.gz?url';
import { fromBase64 } from '../collab/persist';

// Vite serves files in development and embeds both fonts in production.
export async function roboto(isBold = false) {
  const url = isBold ? bold : regular;
  const blob = import.meta.env.DEV ? await (await fetch(url)).blob() : new Blob([fromBase64(url.split(',')[1])]);
  const stream = blob.stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
