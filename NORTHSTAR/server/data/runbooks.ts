import type { RunbookEntry } from "../types.js";

export const BUILTIN_RUNBOOKS: RunbookEntry[] = [
  {
    id: "rb-db-pool-exhaustion",
    title: "Database Connection Pool Exhaustion",
    services: ["database", "postgres", "payment-service", "backend", "order-service"],
    keywords: [
      "pool exhausted",
      "max_connections",
      "connection pool",
      "too many clients",
      "remaining connection slots",
      "acquire timeout",
      "deadlock",
    ],
    severityHint: "Critical",
    summary:
      "Application workers cannot acquire DB connections within timeout due to connection leaks, long-running transactions, or traffic spikes.",
    diagnosticSteps: [
      "Check active vs. idle-in-transaction connections in pg_stat_activity (read-only).",
      "Identify long-running queries (>5s) or lock waiters blocking pool release.",
      "Compare current pool max size against recent deployment or replica failover events.",
    ],
    remediationSteps: [
      "Requires human approval: Terminate stuck idle-in-transaction sessions older than threshold.",
      "Requires human approval: Temporarily shed non-critical background workers or raise PgBouncer pool limit.",
      "Requires human approval: Roll back recent query/ORM change if leak started after deploy.",
    ],
    requiresHumanApproval: true,
    source: "built-in",
  },
  {
    id: "rb-auth-jwks-failure",
    title: "JWT / JWKS Key Rotation & Auth Verification Failure",
    services: ["auth-service", "api-gateway", "auth", "gateway"],
    keywords: [
      "jwks",
      "jwt",
      "signature",
      "401",
      "unauthorized",
      "token expired",
      "kid not found",
      "oidc",
    ],
    severityHint: "Critical",
    summary:
      "Gateway or downstream services fail to verify bearer tokens due to stale JWKS cache, missing key ID (kid), or auth service 5xx.",
    diagnosticSteps: [
      "Fetch the auth-service JWKS endpoint (read-only) and verify active kid values.",
      "Check api-gateway JWKS cache TTL and error logs for key-fetch timeouts.",
      "Verify clock skew between auth-service and verification nodes.",
    ],
    remediationSteps: [
      "Requires human approval: Trigger controlled JWKS cache refresh on API Gateway instances.",
      "Requires human approval: Re-publish previous signing key in JWKS during rotation grace window.",
    ],
    requiresHumanApproval: true,
    source: "built-in",
  },
  {
    id: "rb-upstream-cascade-503",
    title: "Upstream Dependency 502/503/504 Cascade & Circuit Breaker Open",
    services: ["api-gateway", "payment-service", "checkout-api", "backend"],
    keywords: [
      "502",
      "503",
      "504",
      "circuit breaker",
      "upstream",
      "econnrefused",
      "econnreset",
      "timed out",
      "timeout",
    ],
    severityHint: "High",
    summary:
      "Upstream latency or unavailability is exhausting downstream request threads and tripping circuit breakers.",
    diagnosticSteps: [
      "Inspect earliest ERROR/WARN timestamps to identify the root upstream service before downstream 503s.",
      "Check upstream pod health, CPU/memory throttling, and retry amplification rates.",
    ],
    remediationSteps: [
      "Requires human approval: Enable fallback/degraded response mode or tighten retry budgets.",
      "Requires human approval: Scale upstream replicas or fail over traffic to healthy region.",
    ],
    requiresHumanApproval: true,
    source: "built-in",
  },
  {
    id: "rb-cache-oom-eviction",
    title: "Redis / Cache Memory Saturation & OOM Eviction",
    services: ["cache", "redis", "session-store"],
    keywords: ["oom", "oomkilled", "maxmemory", "eviction", "redis", "cache miss", "memory limit"],
    severityHint: "High",
    summary:
      "Cache tier reached memory ceiling, causing key evictions, OOMKills, and fallback load spikes onto the primary database.",
    diagnosticSteps: [
      "Run read-only INFO memory and keyspace stats on the cache cluster.",
      "Check for unbounded key TTLs or sudden payload size growth.",
    ],
    remediationSteps: [
      "Requires human approval: Increase cache memory limit or shard keyspace.",
      "Requires human approval: Apply TTLs or rate-limit cache-bypassing endpoints.",
    ],
    requiresHumanApproval: true,
    source: "built-in",
  },
];
