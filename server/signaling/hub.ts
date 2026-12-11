// Reine Vermittlungslogik nach dem Protokoll von y-webrtc (bin/server.js):
// subscribe/unsubscribe/publish/ping per JSON-Textnachricht, ohne
// Cloudflare- oder Netz-Abhängigkeit, damit sie unit-testbar ist.

export const MAX_MESSAGE_BYTES = 64 * 1024;
export const MAX_TOPICS_PER_CONNECTION = 32;
export const MAX_TOPIC_LENGTH = 200;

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
