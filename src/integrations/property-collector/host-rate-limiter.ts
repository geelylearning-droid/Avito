export interface HostRateLimitLease {
  release(): void;
}

export type HostRateLimitResult =
  | { acquired: true; lease: HostRateLimitLease }
  | { acquired: false; retryAfterMs: number };

interface HostState {
  active: number;
  nextAllowedAt: number;
}

export interface HostRateLimiterOptions {
  minIntervalMs?: number;
  maxConcurrentPerHost?: number;
}

/**
 * In-memory, per-process host throttle. It fails fast with retryAfterMs;
 * callers decide whether/how to schedule a retry.
 */
export class HostRateLimiter {
  private readonly states = new Map<string, HostState>();
  private readonly minIntervalMs: number;
  private readonly maxConcurrentPerHost: number;

  constructor(options: HostRateLimiterOptions = {}) {
    this.minIntervalMs = options.minIntervalMs ?? 1_000;
    this.maxConcurrentPerHost = options.maxConcurrentPerHost ?? 1;
    if (!Number.isSafeInteger(this.minIntervalMs) || this.minIntervalMs < 0 ||
        !Number.isSafeInteger(this.maxConcurrentPerHost) || this.maxConcurrentPerHost < 1) {
      throw new Error("Host throttle limits must be non-negative/positive safe integers.");
    }
  }

  async acquireAsync(hostname: string): Promise<HostRateLimitLease> {
    for (;;) {
      const result = this.acquire(hostname);
      if (result.acquired) return result.lease;
      await new Promise<void>((resolve) => setTimeout(resolve, Math.max(1, result.retryAfterMs)));
    }
  }

  acquire(hostname: string, now = Date.now()): HostRateLimitResult {
    const host = hostname.trim().toLowerCase().replace(/\.$/, "");
    if (!host) throw new Error("A hostname is required for host throttling.");
    if (!Number.isFinite(now)) throw new Error("Host throttle time must be finite.");

    const state = this.states.get(host) ?? { active: 0, nextAllowedAt: 0 };
    if (state.active === 0 && state.nextAllowedAt <= now) state.nextAllowedAt = 0;
    const waitMs = Math.max(0, state.nextAllowedAt - now);
    if (state.active >= this.maxConcurrentPerHost || waitMs > 0) {
      return {
        acquired: false,
        retryAfterMs: Math.max(waitMs, state.active >= this.maxConcurrentPerHost ? 1 : 0),
      };
    }

    state.active += 1;
    state.nextAllowedAt = now + this.minIntervalMs;
    this.states.set(host, state);
    let released = false;
    return {
      acquired: true,
      lease: {
        release: () => {
          if (released) return;
          released = true;
          state.active = Math.max(0, state.active - 1);
        },
      },
    };
  }
}
