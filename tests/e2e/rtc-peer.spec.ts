import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';
import { transformWithOxc } from 'vite';

// Older tafel files still connect with simple-peer. y-webrtc keeps it installed, so both can meet here.
const oldPeer = readFileSync(createRequire(createRequire(import.meta.url).resolve('y-webrtc')).resolve('simple-peer/simplepeer.min.js'), 'utf8');

interface Result { connected: boolean[]; got: string[][]; closed: boolean[] }

test.describe('RtcPeer_When_two_browsers_connect', () => {
  for (const [a, b] of [['new', 'new'], ['new', 'old'], ['old', 'new']] as const) {
    for (const both of [false, true]) {
      test(`then_${a}_and_${b}_exchange_data_${both ? 'when_both_call_at_once' : 'when_one_calls'}`, async ({ page }) => {
        const { code } = await transformWithOxc(readFileSync('src/collab/rtc-peer.ts', 'utf8'), 'rtc-peer.ts');
        await page.goto('about:blank');
        await page.addScriptTag({ content: oldPeer });
        await page.addScriptTag({ content: code.replace('export default class Peer', 'window.NewPeer = class Peer') });
        const result = await page.evaluate(async ({ kinds, both }) => {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const w = window as any;
          const r: Result = { connected: [false, false], got: [[], []], closed: [false, false] };
          const peers = kinds.map((k, i) => new (k === 'new' ? w.NewPeer : w.SimplePeer)({ initiator: both || i === 0, config: { iceServers: [] } }));
          const token: Array<number | undefined> = [undefined, undefined];
          const text = (d: Uint8Array) => new TextDecoder().decode(d);
          peers.forEach((p, i) => {
            const other = 1 - i;
            // Same rule as y-webrtc: of two offers that cross, the one with the higher token survives.
            p.on('signal', (s: { type: string }) => {
              token[i] ??= i + 1;
              const sent = token[i]!;
              const copy = JSON.parse(JSON.stringify(s));
              setTimeout(() => {
                if (copy.type === 'offer') {
                  if (token[other] && token[other]! > sent) return;
                  token[other] = undefined;
                }
                if (copy.type === 'answer') token[other] = undefined;
                peers[other].signal(copy);
              }, 20);
            });
            p.on('connect', () => {
              r.connected[i] = true;
              p.send(new TextEncoder().encode('hello'));
            });
            p.on('data', (d: Uint8Array) => {
              r.got[i].push(text(d));
              if (text(d) === 'hello') p.send(new TextEncoder().encode('reply'));
            });
            p.on('error', () => {});
            p.on('close', () => { r.closed[i] = true; });
          });
          const until = async (ok: () => boolean) => { for (let n = 0; n < 100 && !ok(); n++) await new Promise(f => setTimeout(f, 50)); };
          await until(() => r.got.every(g => g.includes('hello') && g.includes('reply')));
          r.got = r.got.map(g => [...new Set(g)].sort());
          peers[0].destroy();
          await until(() => r.closed.every(Boolean));
          return r;
        }, { kinds: [a, b], both });
        expect(result).toEqual({ connected: [true, true], got: [['hello', 'reply'], ['hello', 'reply']], closed: [true, true] });
      });
    }
  }
});
