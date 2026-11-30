interface HttpMetricsSnapshot {
  startedAt: string;
  uptimeSeconds: number;
  requests: {
    total: number;
    inFlight: number;
    byStatusClass: Record<string, number>;
    byMethod: Record<string, number>;
    averageDurationMs: number;
  };
  process: {
    rssBytes: number;
    heapUsedBytes: number;
  };
}

class MetricsRegistry {
  private readonly startedAt = new Date();
  private total = 0;
  private inFlight = 0;
  private totalDurationMs = 0;
  private readonly byStatusClass: Record<string, number> = {
    "2xx": 0,
    "3xx": 0,
    "4xx": 0,
    "5xx": 0,
  };
  private readonly byMethod: Record<string, number> = {};

  started(): void {
    this.inFlight += 1;
  }

  finished(method: string, statusCode: number, durationMs: number): void {
    this.inFlight = Math.max(0, this.inFlight - 1);
    this.total += 1;
    this.totalDurationMs += durationMs;

    const statusClass = `${Math.floor(statusCode / 100)}xx`;
    this.byStatusClass[statusClass] =
      (this.byStatusClass[statusClass] ?? 0) + 1;

    const verb = method.toUpperCase();
    this.byMethod[verb] = (this.byMethod[verb] ?? 0) + 1;
  }

  snapshot(): HttpMetricsSnapshot {
    const memory = process.memoryUsage();

    return {
      startedAt: this.startedAt.toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      requests: {
        total: this.total,
        inFlight: this.inFlight,
        byStatusClass: { ...this.byStatusClass },
        byMethod: { ...this.byMethod },
        averageDurationMs:
          this.total === 0
            ? 0
            : Math.round((this.totalDurationMs / this.total) * 100) / 100,
      },
      process: {
        rssBytes: memory.rss,
        heapUsedBytes: memory.heapUsed,
      },
    };
  }
}

export const metrics = new MetricsRegistry();
export type { HttpMetricsSnapshot };
