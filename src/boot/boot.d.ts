/** What the bootstrap (vite.config.ts) unpacks for the app besides its code. Absent on the dev server. */
interface Window {
  tafelBoot?: { licenses: string; fonts: Array<Uint8Array<ArrayBuffer>> };
}
