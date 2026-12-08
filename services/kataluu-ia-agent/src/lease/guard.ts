// Local, fail-closed authority. The database remains the owner of the lease.
export type Clock = { monotonic: () => number; wall: () => number };
export type Stamp = Readonly<{ mono: number; wall: number }>;
export type Renewal = Readonly<{ epoch: string; validForMs: number }>;
const clock: Clock = { monotonic: () => performance.now(), wall: () => Date.now() };

export class LeaseGuard {
  private deadlineMono = 0;
  private deadlineWall = 0;
  private closed = false;
  private pending: Stamp | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  readonly epoch: string;
  private readonly stopSocket: () => void;
  private readonly marginMs: number;
  private readonly time: Clock;

  constructor(
    epoch: string,
    grant: Renewal,
    started: Stamp,
    stopSocket: () => void,
    marginMs = 10_000,
    time: Clock = clock,
  ) {
    this.epoch = epoch;
    this.stopSocket = stopSocket;
    this.marginMs = marginMs;
    this.time = time;
    if (!Number.isSafeInteger(marginMs) || marginMs < 1000) throw new Error("WA_LEASE_MARGIN");
    this.install(grant, started);
  }

  static stamp(time: Clock = clock): Stamp {
    return Object.freeze({ mono: time.monotonic(), wall: time.wall() });
  }

  private install(grant: Renewal, started: Stamp): boolean {
    if (grant.epoch !== this.epoch || !Number.isSafeInteger(grant.validForMs) ||
        grant.validForMs <= this.marginMs || grant.validForMs > 300_000 ||
        !Number.isFinite(started.mono) || !Number.isFinite(started.wall) ||
        started.mono > this.time.monotonic() || started.wall > this.time.wall()) {
      this.close();
      return false;
    }
    this.deadlineMono = started.mono + grant.validForMs - this.marginMs;
    this.deadlineWall = started.wall + grant.validForMs - this.marginMs;
    if (!this.canSend()) return false;
    this.schedule();
    return true;
  }

  canSend(): boolean {
    if (this.closed) return false;
    if (this.time.monotonic() >= this.deadlineMono || this.time.wall() >= this.deadlineWall) {
      this.close();
      return false;
    }
    return true;
  }

  beginRenewal(): Stamp {
    if (!this.canSend() || this.pending) throw new Error("WA_LEASE_UNAVAILABLE");
    this.pending = LeaseGuard.stamp(this.time);
    return this.pending;
  }

  commitRenewal(request: Stamp, grant: Renewal): boolean {
    if (!this.canSend() || this.pending !== request) return false;
    this.pending = null;
    return this.install(grant, request);
  }

  renewalFailed(request: Stamp): void {
    if (this.pending === request) this.pending = null;
    this.canSend();
  }

  // No await between gate and starting the external send.
  send<T>(start: () => Promise<T>): Promise<T> {
    if (!this.canSend()) return Promise.reject(new Error("WA_LEASE_LOST"));
    return start();
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.pending = null;
    clearTimeout(this.timer);
    this.stopSocket();
  }

  private schedule(): void {
    clearTimeout(this.timer);
    const remaining = Math.min(this.deadlineMono - this.time.monotonic(), this.deadlineWall - this.time.wall());
    this.timer = setTimeout(() => { if (this.canSend()) this.schedule(); }, Math.max(1, remaining));
    this.timer.unref();
  }
}
