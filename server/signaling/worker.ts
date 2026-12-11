// Cloudflare-Worker als y-webrtc-Vermittlungsdienst (Ersatz für
// wss://y-webrtc-eu.fly.dev). Protokoll und Grenzen: siehe hub.ts.
// Der gesamte Zustand liegt in einem globalen Durable Object in Westeuropa
// (locationHint 'weur'); WebSocket-Hibernation hält die Kosten im Gratis-Tarif klein.

import { admitConnection, newBucket, SignalingHub, takeToken } from './hub';
import type { Bucket } from './hub';

interface AttachmentState {
  id: string;
  topics: string[];
  ip: string | null;
  bucket: Bucket;
}

function isValidBucket(bucket: unknown): bucket is Bucket {
  if (typeof bucket !== 'object' || bucket === null) return false;
  const candidate = bucket as { tokens?: unknown; at?: unknown };
  return (
    typeof candidate.tokens === 'number' &&
    Number.isFinite(candidate.tokens) &&
    candidate.tokens >= 0 &&
    typeof candidate.at === 'number' &&
    Number.isFinite(candidate.at)
  );
}

function isWebSocketUpgrade(request: CfRequest): boolean {
  return request.headers.get('Upgrade')?.toLowerCase() === 'websocket';
}

function isAllowedOrigin(request: CfRequest, env: SignalingEnv): boolean {
  const origin = request.headers.get('Origin');
  if (origin === null) return false;
  return env.ALLOWED_ORIGINS.split(',')
    .map(entry => entry.trim())
    .filter(entry => entry.length > 0)
    .includes(origin);
}

export default {
  async fetch(request: CfRequest, env: SignalingEnv): Promise<Response> {
    if (!isWebSocketUpgrade(request)) {
      return new Response('okay');
    }
    if (!isAllowedOrigin(request, env)) {
      return new Response('Forbidden', { status: 403 });
    }
    // Standort-Hinweis Westeuropa: funktioniert im kostenlosen Tarif und lokal; gespeichert wird nichts.
    const stub = env.ROOM.get(env.ROOM.idFromName('global'), { locationHint: 'weur' });
    return stub.fetch(request);
  },
};

export class SignalingRoom {
  private hub: SignalingHub | null = null;
  private readonly sockets = new Map<string, CfWebSocket>();

  constructor(private readonly ctx: CfDurableObjectCtx) {
    // lib0/websocket serialisiert Pings per JSON.stringify({type:'ping'}),
    // also exakt '{"type":"ping"}'. Die Auto-Response beantwortet sie, ohne
    // das Objekt aus der Hibernation zu wecken. Der Hub behandelt Pings
    // zusätzlich, falls ein Client anders serialisiert.
    this.ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}'),
    );
  }

  async fetch(request: CfRequest): Promise<Response> {
    const ip = request.headers.get('CF-Connecting-IP');
    const existingIps = this.ctx.getWebSockets().map(ws => {
      try {
        return ws.deserializeAttachment<AttachmentState | null>()?.ip ?? null;
      } catch {
        return null;
      }
    });
    const admission = admitConnection(existingIps, ip);
    if (admission === 'too-many-from-ip') {
      return new Response('Too Many Connections', { status: 429 });
    }
    if (admission === 'too-many-total') {
      return new Response('Service Unavailable', { status: 503 });
    }
    const pair = new WebSocketPair();
    const server = pair[1];
    this.ctx.acceptWebSocket(server);
    const id = crypto.randomUUID();
    server.serializeAttachment({
      id,
      topics: [],
      ip,
      bucket: newBucket(Date.now()),
    } satisfies AttachmentState);
    this.ensureState().addConnection(id);
    this.sockets.set(id, server);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(ws: CfWebSocket, message: string | ArrayBuffer): Promise<void> {
    const hub = this.ensureState();
    let attachment = ws.deserializeAttachment<AttachmentState | null>();
    if (!attachment || typeof attachment.id !== 'string') {
      attachment = {
        id: crypto.randomUUID(),
        topics: [],
        ip: null,
        bucket: newBucket(Date.now()),
      };
      ws.serializeAttachment(attachment);
      hub.addConnection(attachment.id);
    }
    if (typeof attachment.ip !== 'string') {
      attachment.ip = null;
    }
    if (!isValidBucket(attachment.bucket)) {
      attachment.bucket = newBucket(Date.now());
    }
    const taken = takeToken(attachment.bucket, Date.now());
    if (!taken.allowed) {
      this.forget(ws);
      try {
        ws.close(1008, 'rate limit');
      } catch {
        // Socket ist bereits geschlossen.
      }
      return;
    }
    attachment.bucket = taken.bucket;
    if (typeof message !== 'string') {
      // Binärnachrichten werden wie bisher ignoriert, aber der neue Bucket wird gespeichert.
      ws.serializeAttachment(attachment);
      return;
    }
    this.sockets.set(attachment.id, ws);
    const outgoing = hub.handleMessage(attachment.id, message);
    // Themen am Socket persistieren, damit sie die Hibernation überleben.
    ws.serializeAttachment({
      id: attachment.id,
      topics: hub.topicsOf(attachment.id),
      ip: attachment.ip,
      bucket: attachment.bucket,
    });
    for (const { to, message: outgoingMessage } of outgoing) {
      const target = this.sockets.get(to);
      if (!target) continue;
      try {
        target.send(JSON.stringify(outgoingMessage));
      } catch {
        // Empfänger ist weg; webSocketClose räumt ihn auf.
      }
    }
  }

  async webSocketClose(ws: CfWebSocket): Promise<void> {
    this.forget(ws);
    try {
      ws.close();
    } catch {
      // Socket ist bereits geschlossen.
    }
  }

  async webSocketError(ws: CfWebSocket): Promise<void> {
    this.forget(ws);
  }

  private forget(ws: CfWebSocket): void {
    const hub = this.ensureState();
    const attachment = ws.deserializeAttachment<AttachmentState | null>();
    if (attachment && typeof attachment.id === 'string') {
      hub.removeConnection(attachment.id);
      this.sockets.delete(attachment.id);
    }
  }

  /** Nach dem Aufwachen aus der Hibernation den Hub aus den Attachments neu aufbauen. */
  private ensureState(): SignalingHub {
    if (!this.hub) {
      this.hub = new SignalingHub();
      this.sockets.clear();
      for (const ws of this.ctx.getWebSockets()) {
        const attachment = ws.deserializeAttachment<AttachmentState | null>();
        if (attachment && typeof attachment.id === 'string') {
          this.sockets.set(attachment.id, ws);
          this.hub.restoreConnection(
            attachment.id,
            Array.isArray(attachment.topics) ? attachment.topics : [],
          );
        }
      }
    }
    return this.hub;
  }
}
