// Schmale eigene Typdeklarationen für die Cloudflare-Workers-Laufzeit,
// damit keine neue Abhängigkeit (@cloudflare/workers-types) nötig ist.
// Diese Datei wird nur vom tsconfig in diesem Ordner gesehen (ohne DOM-Lib);
// das Projekt-tsconfig schließt server/ nicht ein.

interface CfHeaders {
  get(name: string): string | null;
}

interface CfRequest {
  url: string;
  method: string;
  headers: CfHeaders;
}

interface CfResponseInit {
  status?: number;
  headers?: Record<string, string>;
  webSocket?: CfWebSocket;
}

declare class Response {
  constructor(body?: string | null, init?: CfResponseInit);
}

interface CfWebSocket {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  serializeAttachment(value: unknown): void;
  deserializeAttachment<T>(): T | null;
}

declare class WebSocketPair {
  0: CfWebSocket;
  1: CfWebSocket;
}

declare class WebSocketRequestResponsePair {
  constructor(request: string, response: string);
}

interface CfDurableObjectStub {
  fetch(request: CfRequest): Promise<Response>;
}

interface CfDurableObjectNamespace {
  idFromName(name: string): unknown;
  jurisdiction(jurisdiction: string): CfDurableObjectNamespace;
  get(id: unknown, options?: { locationHint?: string }): CfDurableObjectStub;
}

interface CfDurableObjectCtx {
  acceptWebSocket(ws: CfWebSocket): void;
  getWebSockets(): CfWebSocket[];
  setWebSocketAutoResponse(pair: WebSocketRequestResponsePair): void;
}

interface SignalingEnv {
  ROOM: CfDurableObjectNamespace;
  ALLOWED_ORIGINS: string;
}

declare const crypto: {
  randomUUID(): string;
};
