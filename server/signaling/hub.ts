// Reine Vermittlungslogik nach dem Protokoll von y-webrtc (bin/server.js):
// subscribe/unsubscribe/publish/ping per JSON-Textnachricht, ohne
// Cloudflare- oder Netz-Abhängigkeit, damit sie unit-testbar ist.

export const MAX_MESSAGE_BYTES = 64 * 1024;
export const MAX_TOPICS_PER_CONNECTION = 32;
export const MAX_TOPIC_LENGTH = 200;
/** Höchstens so viele Nachrichten am Stück pro Verbindung (Beitritt zu einem vollen Raum mit 24 Gegenstellen braucht gut 200). */
export const RATE_BURST = 400;
/** Nachfüllrate des Buckets in Nachrichten pro Sekunde. */
export const RATE_PER_SECOND = 20;
/** Höchstzahl gleichzeitiger Verbindungen im Durable Object. */
export const MAX_CONNECTIONS = 2000;
/** Höchstzahl gleichzeitiger Verbindungen pro IP-Adresse (Büros hinter einem NAT). */
export const MAX_CONNECTIONS_PER_IP = 32;

export interface Bucket {
  tokens: number;
  /** Zeitpunkt der letzten Berechnung in ms (Date.now()). */
  at: number;
}

/** Voller Bucket für eine neue Verbindung. */
export function newBucket(now: number): Bucket {
  return { tokens: RATE_BURST, at: now };
}

/**
 * Token-Bucket: füllt seit `bucket.at` mit RATE_PER_SECOND nach (höchstens RATE_BURST),
 * zieht bei mindestens einem Token eines ab. Liefert, ob die Nachricht erlaubt ist,
 * und den neuen Bucket (unveränderlich: das Argument nicht mutieren).
 * Rückwärts laufende Zeit (now < at) füllt nicht nach.
 */
export function takeToken(bucket: Bucket, now: number): { allowed: boolean; bucket: Bucket } {
  let tokens = bucket.tokens;
  let at = bucket.at;
  if (now > at) {
    tokens = Math.min(RATE_BURST, tokens + ((now - at) / 1000) * RATE_PER_SECOND);
    at = now;
  }
  if (tokens >= 1) {
    return { allowed: true, bucket: { tokens: tokens - 1, at } };
  }
  return { allowed: false, bucket: { tokens, at } };
}

export type Admission = 'ok' | 'too-many-total' | 'too-many-from-ip';

/**
 * Ob eine neue Verbindung angenommen wird. `existingIps` enthält für jede bestehende
 * Verbindung deren IP (oder null, wenn unbekannt). Zuerst Gesamtgrenze
 * (existingIps.length >= MAX_CONNECTIONS → 'too-many-total'), dann IP-Grenze
 * (ip !== null und Anzahl gleicher IPs >= MAX_CONNECTIONS_PER_IP → 'too-many-from-ip').
 * ip === null zählt nur gegen die Gesamtgrenze.
 */
export function admitConnection(
  existingIps: readonly (string | null)[],
  ip: string | null,
): Admission {
  if (existingIps.length >= MAX_CONNECTIONS) return 'too-many-total';
  if (ip !== null) {
    let sameIp = 0;
    for (const existingIp of existingIps) {
      if (existingIp === ip) sameIp++;
    }
    if (sameIp >= MAX_CONNECTIONS_PER_IP) return 'too-many-from-ip';
  }
  return 'ok';
}

export interface OutboundMessage {
  /** Verbindungs-id des Empfängers. */
  to: string;
  /** Fertige Nachricht (vom Worker zu serialisieren). */
  message: Record<string, unknown>;
}

function isValidTopic(topic: unknown): topic is string {
  return typeof topic === 'string' && topic.length >= 1 && topic.length <= MAX_TOPIC_LENGTH;
}

/** UTF-8-Byte-Länge ohne TextEncoder (läuft in Node, Browser und Worker gleich). */
function byteLength(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i++;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

export class SignalingHub {
  /** Verbindungs-id → abonnierte Themen. */
  private readonly connTopics = new Map<string, Set<string>>();
  /** Thema → abonnierte Verbindungs-ids. */
  private readonly topicConns = new Map<string, Set<string>>();

  addConnection(id: string): void {
    if (!this.connTopics.has(id)) {
      this.connTopics.set(id, new Set());
    }
  }

  removeConnection(id: string): void {
    const topics = this.connTopics.get(id);
    if (!topics) return;
    for (const topic of topics) {
      this.removeFromTopic(topic, id);
    }
    this.connTopics.delete(id);
  }

  /** Themen einer Verbindung, z. B. zum Persistieren über Hibernation hinweg. */
  topicsOf(id: string): string[] {
    return [...(this.connTopics.get(id) ?? [])];
  }

  /** Verbindung samt Themen wiederherstellen (z. B. nach Hibernation). */
  restoreConnection(id: string, topics: readonly string[]): void {
    this.removeConnection(id);
    this.addConnection(id);
    const valid = topics.filter(isValidTopic).slice(0, MAX_TOPICS_PER_CONNECTION);
    for (const topic of valid) {
      this.subscribe(id, topic);
    }
  }

  /**
   * Verarbeitet eine eingehende Textnachricht und liefert die Nachrichten,
   * die an welche Verbindungen gesendet werden müssen. Ungültige oder zu
   * große Nachrichten werden still verworfen (keine Ausgabe).
   */
  handleMessage(id: string, raw: string): OutboundMessage[] {
    if (byteLength(raw) > MAX_MESSAGE_BYTES) return [];
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return [];
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return [];
    const message = parsed as Record<string, unknown>;
    if (typeof message.type !== 'string') return [];

    this.addConnection(id);

    switch (message.type) {
      case 'subscribe': {
        for (const topic of topicList(message.topics)) {
          this.subscribe(id, topic);
        }
        return [];
      }
      case 'unsubscribe': {
        for (const topic of topicList(message.topics)) {
          this.connTopics.get(id)?.delete(topic);
          this.removeFromTopic(topic, id);
        }
        return [];
      }
      case 'publish': {
        if (!isValidTopic(message.topic)) return [];
        const receivers = this.topicConns.get(message.topic);
        if (!receivers || receivers.size === 0) return [];
        const outgoing: Record<string, unknown> = { ...message, clients: receivers.size };
        return [...receivers].map(to => ({ to, message: outgoing }));
      }
      case 'ping':
        return [{ to: id, message: { type: 'pong' } }];
      default:
        return [];
    }
  }

  private subscribe(id: string, topic: string): void {
    const topics = this.connTopics.get(id);
    if (!topics || topics.has(topic)) return;
    if (topics.size >= MAX_TOPICS_PER_CONNECTION) return;
    topics.add(topic);
    let conns = this.topicConns.get(topic);
    if (!conns) {
      conns = new Set();
      this.topicConns.set(topic, conns);
    }
    conns.add(id);
  }

  private removeFromTopic(topic: string, id: string): void {
    const conns = this.topicConns.get(topic);
    if (!conns) return;
    conns.delete(id);
    if (conns.size === 0) {
      this.topicConns.delete(topic);
    }
  }
}

function topicList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isValidTopic);
}
