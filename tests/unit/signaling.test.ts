import { describe, expect, it } from 'vitest';
import {
  admitConnection,
  MAX_CONNECTIONS,
  MAX_CONNECTIONS_PER_IP,
  newBucket,
  RATE_BURST,
  RATE_PER_SECOND,
  SignalingHub,
  takeToken,
} from '../../server/signaling/hub';

function json(value: unknown): string {
  return JSON.stringify(value);
}

describe('SignalingHub_When_subscribing_and_publishing', () => {
  it('then_delivers_to_all_subscribers_including_the_sender_with_clients_count', () => {
    const hub = new SignalingHub();
    hub.addConnection('a');
    hub.addConnection('b');
    hub.handleMessage('a', json({ type: 'subscribe', topics: ['room1'] }));
    hub.handleMessage('b', json({ type: 'subscribe', topics: ['room1'] }));

    const out = hub.handleMessage('a', json({ type: 'publish', topic: 'room1', data: 'hello' }));

    expect(out).toHaveLength(2);
    expect(out.map(o => o.to).sort()).toEqual(['a', 'b']);
    for (const msg of out) {
      expect(msg.message).toMatchObject({ type: 'publish', topic: 'room1', data: 'hello', clients: 2 });
    }
  });

  it('then_two_topics_stay_separate', () => {
    const hub = new SignalingHub();
    hub.handleMessage('a', json({ type: 'subscribe', topics: ['topic-a'] }));
    hub.handleMessage('b', json({ type: 'subscribe', topics: ['topic-b'] }));

    const outA = hub.handleMessage('a', json({ type: 'publish', topic: 'topic-a', data: 1 }));
    const outB = hub.handleMessage('b', json({ type: 'publish', topic: 'topic-b', data: 2 }));

    expect(outA.map(o => o.to)).toEqual(['a']);
    expect(outB.map(o => o.to)).toEqual(['b']);
  });

  it('then_publishing_without_subscribers_delivers_nothing', () => {
    const hub = new SignalingHub();
    hub.addConnection('a');
    expect(hub.handleMessage('a', json({ type: 'publish', topic: 'nobody', data: 1 }))).toEqual([]);
  });

  it('then_a_publish_from_a_non_subscriber_still_reaches_the_subscribers', () => {
    const hub = new SignalingHub();
    hub.handleMessage('a', json({ type: 'subscribe', topics: ['room1'] }));

    const out = hub.handleMessage('b', json({ type: 'publish', topic: 'room1', data: 'x' }));

    expect(out).toHaveLength(1);
    expect(out[0].to).toBe('a');
    expect(out[0].message).toMatchObject({ clients: 1 });
  });
});

describe('SignalingHub_When_unsubscribing_or_closing', () => {
  it('then_unsubscribe_stops_delivery_to_that_connection', () => {
    const hub = new SignalingHub();
    hub.handleMessage('a', json({ type: 'subscribe', topics: ['room1'] }));
    hub.handleMessage('b', json({ type: 'subscribe', topics: ['room1'] }));
    hub.handleMessage('a', json({ type: 'unsubscribe', topics: ['room1'] }));

    const out = hub.handleMessage('b', json({ type: 'publish', topic: 'room1', data: 'x' }));

    expect(out.map(o => o.to)).toEqual(['b']);
    expect(out[0].message).toMatchObject({ clients: 1 });
  });

  it('then_closing_a_connection_removes_it_from_all_topics', () => {
    const hub = new SignalingHub();
    hub.handleMessage('a', json({ type: 'subscribe', topics: ['room1', 'room2'] }));
    hub.handleMessage('b', json({ type: 'subscribe', topics: ['room1', 'room2'] }));
    hub.removeConnection('a');

    const out = hub.handleMessage('b', json({ type: 'publish', topic: 'room2', data: 'x' }));

    expect(out.map(o => o.to)).toEqual(['b']);
    expect(out[0].message).toMatchObject({ clients: 1 });
    expect(hub.topicsOf('a')).toEqual([]);
  });

  it('then_a_reconnected_id_starts_without_old_subscriptions', () => {
    const hub = new SignalingHub();
    hub.handleMessage('a', json({ type: 'subscribe', topics: ['room1'] }));
    hub.removeConnection('a');
    hub.addConnection('a');

    const out = hub.handleMessage('a', json({ type: 'publish', topic: 'room1', data: 'x' }));

    expect(out).toEqual([]);
  });
});

describe('SignalingHub_When_receiving_ping', () => {
  it('then_it_answers_with_pong_to_the_sender_only', () => {
    const hub = new SignalingHub();
    hub.handleMessage('a', json({ type: 'subscribe', topics: ['room1'] }));
    hub.handleMessage('b', json({ type: 'subscribe', topics: ['room1'] }));

    const out = hub.handleMessage('a', json({ type: 'ping' }));

    expect(out).toEqual([{ to: 'a', message: { type: 'pong' } }]);
  });
});

describe('SignalingHub_When_receiving_messages_past_the_limits', () => {
  it('then_an_oversized_message_is_discarded', () => {
    const hub = new SignalingHub();
    hub.handleMessage('a', json({ type: 'subscribe', topics: ['room1'] }));
    const big = json({ type: 'publish', topic: 'room1', data: 'x'.repeat(70 * 1024) });

    expect(hub.handleMessage('a', big)).toEqual([]);
  });

  it('then_at_most_32_topics_per_connection_are_accepted', () => {
    const hub = new SignalingHub();
    const topics = Array.from({ length: 40 }, (_, i) => `topic-${i}`);
    hub.handleMessage('a', json({ type: 'subscribe', topics }));
    hub.handleMessage('b', json({ type: 'subscribe', topics: ['topic-39'] }));

    expect(hub.topicsOf('a')).toHaveLength(32);
    const out32 = hub.handleMessage('a', json({ type: 'publish', topic: 'topic-31', data: 1 }));
    const out40 = hub.handleMessage('b', json({ type: 'publish', topic: 'topic-39', data: 1 }));
    expect(out32.map(o => o.to)).toEqual(['a']);
    expect(out40.map(o => o.to)).toEqual(['b']);
  });

  it('then_duplicate_subscriptions_do_not_use_up_topic_slots', () => {
    const hub = new SignalingHub();
    hub.handleMessage('a', json({ type: 'subscribe', topics: ['room1', 'room1'] }));
    const rest = Array.from({ length: 31 }, (_, i) => `topic-${i}`);
    hub.handleMessage('a', json({ type: 'subscribe', topics: rest }));

    expect(hub.topicsOf('a')).toHaveLength(32);
  });

  it('then_a_topic_longer_than_200_characters_is_ignored', () => {
    const hub = new SignalingHub();
    const longTopic = 'x'.repeat(201);
    hub.handleMessage('a', json({ type: 'subscribe', topics: [longTopic, 'room1'] }));
    hub.handleMessage('b', json({ type: 'subscribe', topics: [longTopic] }));

    expect(hub.topicsOf('a')).toEqual(['room1']);
    expect(hub.topicsOf('b')).toEqual([]);
    expect(hub.handleMessage('a', json({ type: 'publish', topic: longTopic, data: 1 }))).toEqual([]);
  });

  it('then_non_string_topics_are_ignored', () => {
    const hub = new SignalingHub();
    hub.handleMessage('a', json({ type: 'subscribe', topics: [42, null, 'room1', { x: 1 }] }));

    expect(hub.topicsOf('a')).toEqual(['room1']);
    expect(hub.handleMessage('a', json({ type: 'publish', topic: 42, data: 1 }))).toEqual([]);
  });

  it('then_invalid_json_is_discarded_without_throwing', () => {
    const hub = new SignalingHub();
    hub.handleMessage('a', json({ type: 'subscribe', topics: ['room1'] }));

    expect(() => hub.handleMessage('a', '{kaputt')).not.toThrow();
    expect(hub.handleMessage('a', '{kaputt')).toEqual([]);
    expect(hub.handleMessage('a', json({ type: 'publish', topic: 'room1', data: 1 }))).toHaveLength(1);
  });

  it('then_unknown_message_types_are_ignored', () => {
    const hub = new SignalingHub();
    hub.handleMessage('a', json({ type: 'subscribe', topics: ['room1'] }));

    expect(hub.handleMessage('a', json({ type: 'wasauchimmer', topic: 'room1' }))).toEqual([]);
    expect(hub.handleMessage('a', json({ topic: 'room1' }))).toEqual([]);
    expect(hub.handleMessage('a', json(['ping']))).toEqual([]);
    expect(hub.handleMessage('a', json(null))).toEqual([]);
  });
});

describe('SignalingHub_When_restoring_state_after_hibernation', () => {
  it('then_topics_survive_a_snapshot_roundtrip', () => {
    const hub = new SignalingHub();
    hub.handleMessage('a', json({ type: 'subscribe', topics: ['room1', 'room2'] }));

    const restored = new SignalingHub();
    restored.restoreConnection('a', hub.topicsOf('a'));
    restored.handleMessage('b', json({ type: 'subscribe', topics: ['room1'] }));
    const out = restored.handleMessage('b', json({ type: 'publish', topic: 'room1', data: 1 }));

    expect(out.map(o => o.to).sort()).toEqual(['a', 'b']);
    expect(out[0].message).toMatchObject({ clients: 2 });
  });
});

describe('SignalingRateLimit_When_a_connection_sends_messages', () => {
  function drainedBucket(now: number) {
    let bucket = newBucket(now);
    for (let i = 0; i < RATE_BURST; i++) {
      bucket = takeToken(bucket, now).bucket;
    }
    return bucket;
  }

  it('then_a_burst_up_to_the_limit_is_allowed', () => {
    const now = 10000;
    let bucket = newBucket(now);

    for (let i = 0; i < RATE_BURST; i++) {
      const result = takeToken(bucket, now);
      expect(result.allowed).toBe(true);
      bucket = result.bucket;
    }

    expect(bucket.tokens).toBe(0);
  });

  it('then_the_message_after_the_burst_is_rejected', () => {
    const now = 10000;
    const bucket = drainedBucket(now);

    const result = takeToken(bucket, now);

    expect(result.allowed).toBe(false);
  });

  it('then_tokens_refill_at_the_configured_rate', () => {
    const now = 10000;
    let bucket = drainedBucket(now);

    for (let i = 0; i < RATE_PER_SECOND; i++) {
      const result = takeToken(bucket, now + 1000);
      expect(result.allowed).toBe(true);
      bucket = result.bucket;
    }

    expect(takeToken(bucket, now + 1000).allowed).toBe(false);
  });

  it('then_a_long_pause_refills_no_more_than_the_burst', () => {
    const now = 10000;
    let bucket = drainedBucket(now);
    const later = now + 3600000;

    for (let i = 0; i < RATE_BURST; i++) {
      const result = takeToken(bucket, later);
      expect(result.allowed).toBe(true);
      bucket = result.bucket;
    }

    expect(takeToken(bucket, later).allowed).toBe(false);
  });

  it('then_time_running_backwards_does_not_refill', () => {
    const now = 10000;
    const bucket = drainedBucket(now);

    const result = takeToken(bucket, now - 1000);

    expect(result.allowed).toBe(false);
    expect(result.bucket.tokens).toBe(0);
    expect(takeToken(result.bucket, now).allowed).toBe(false);
  });

  it('then_the_given_bucket_is_not_mutated', () => {
    const now = 10000;
    const bucket = newBucket(now);
    const snapshot = { ...bucket };

    const result = takeToken(bucket, now + 1000);

    expect(bucket).toEqual(snapshot);
    expect(result.bucket).not.toBe(bucket);
  });
});

describe('SignalingAdmission_When_a_connection_arrives', () => {
  it('then_it_is_admitted_below_the_limits', () => {
    expect(admitConnection([], '192.0.2.1')).toBe('ok');
    expect(admitConnection(['192.0.2.1'], '192.0.2.2')).toBe('ok');
    expect(admitConnection([null], null)).toBe('ok');
  });

  it('then_one_more_than_the_per_ip_limit_is_rejected', () => {
    const existingIps = Array.from({ length: MAX_CONNECTIONS_PER_IP }, () => '192.0.2.1');

    expect(admitConnection(existingIps, '192.0.2.1')).toBe('too-many-from-ip');
  });

  it('then_other_ips_are_still_admitted_when_one_ip_is_full', () => {
    const existingIps = Array.from({ length: MAX_CONNECTIONS_PER_IP }, () => '192.0.2.1');

    expect(admitConnection(existingIps, '192.0.2.2')).toBe('ok');
  });

  it('then_one_more_than_the_total_limit_is_rejected', () => {
    const existingIps = Array.from({ length: MAX_CONNECTIONS }, () => '192.0.2.1');

    expect(admitConnection(existingIps, '192.0.2.2')).toBe('too-many-total');
  });

  it('then_the_total_limit_is_checked_before_the_ip_limit', () => {
    const existingIps = Array.from({ length: MAX_CONNECTIONS }, () => '192.0.2.1');

    expect(admitConnection(existingIps, '192.0.2.1')).toBe('too-many-total');
  });

  it('then_an_unknown_ip_counts_only_against_the_total', () => {
    const manyUnknown = Array.from({ length: MAX_CONNECTIONS_PER_IP }, () => null);
    const fullTotal = Array.from({ length: MAX_CONNECTIONS }, () => null);

    expect(admitConnection(manyUnknown, null)).toBe('ok');
    expect(admitConnection(fullTotal, null)).toBe('too-many-total');
  });
});
