import { DemoScenario, ServiceEdgeData, ServiceNodeData } from "../types.js";

export const BASE_SERVICES: ServiceNodeData[] = [
  {
    id: "frontend",
    name: "Frontend",
    type: "frontend",
    status: "healthy",
    latencyMs: 38,
    errorRatePct: 0.04,
    rps: 1420,
    region: "us-east-edge",
    description: "Web application shell serving checkout, account, and telemetry UI.",
    dependencies: ["api-gateway"],
    position3D: [-5.2, 0, -2.4],
    position2D: { x: 14, y: 24 },
  },
  {
    id: "api-gateway",
    name: "API Gateway",
    type: "gateway",
    status: "healthy",
    latencyMs: 52,
    errorRatePct: 0.12,
    rps: 2890,
    region: "us-east-1a",
    description: "Ingress router handling TLS termination, rate limits, and JWT verification.",
    dependencies: ["auth-service", "backend", "payment-service"],
    position3D: [-1.8, 0, 0],
    position2D: { x: 38, y: 50 },
  },
  {
    id: "auth-service",
    name: "Authentication Service",
    type: "auth",
    status: "healthy",
    latencyMs: 29,
    errorRatePct: 0.02,
    rps: 940,
    region: "us-east-1b",
    description: "OAuth2 / OIDC token issuer and JWKS public key rotation service.",
    dependencies: ["cache", "database"],
    position3D: [0.6, 0, -3.2],
    position2D: { x: 58, y: 20 },
  },
  {
    id: "backend",
    name: "Backend",
    type: "backend",
    status: "healthy",
    latencyMs: 84,
    errorRatePct: 0.18,
    rps: 1850,
    region: "us-east-1a",
    description: "Core order orchestration, inventory, and user state microservice.",
    dependencies: ["cache", "database", "payment-service"],
    position3D: [1.8, 0, 0.2],
    position2D: { x: 60, y: 52 },
  },
  {
    id: "payment-service",
    name: "Payment Service",
    type: "payment",
    status: "healthy",
    latencyMs: 112,
    errorRatePct: 0.09,
    rps: 410,
    region: "us-east-1c",
    description: "Idempotent ledger writer and external card processor integration.",
    dependencies: ["database"],
    position3D: [0.6, 0, 3.3],
    position2D: { x: 56, y: 82 },
  },
  {
    id: "cache",
    name: "Cache",
    type: "cache",
    status: "healthy",
    latencyMs: 4,
    errorRatePct: 0.0,
    rps: 6400,
    region: "us-east-1b",
    description: "In-memory Redis cluster storing sessions, rate counters, and hot reads.",
    dependencies: [],
    position3D: [4.8, 0, -2.5],
    position2D: { x: 84, y: 26 },
  },
  {
    id: "database",
    name: "Database",
    type: "database",
    status: "healthy",
    latencyMs: 19,
    errorRatePct: 0.01,
    rps: 1210,
    region: "us-east-1a",
    description: "Primary PostgreSQL cluster handling transactional order and ledger writes.",
    dependencies: [],
    position3D: [5.0, 0, 2.2],
    position2D: { x: 84, y: 74 },
  },
];

export const BASE_EDGES: ServiceEdgeData[] = [
  { from: "frontend", to: "api-gateway", protocol: "HTTPS" },
  { from: "api-gateway", to: "auth-service", protocol: "gRPC" },
  { from: "api-gateway", to: "backend", protocol: "HTTP/2" },
  { from: "api-gateway", to: "payment-service", protocol: "gRPC" },
  { from: "auth-service", to: "cache", protocol: "RESP" },
  { from: "auth-service", to: "database", protocol: "TCP/5432" },
  { from: "backend", to: "cache", protocol: "RESP" },
  { from: "backend", to: "database", protocol: "TCP/5432" },
  { from: "backend", to: "payment-service", protocol: "gRPC" },
  { from: "payment-service", to: "database", protocol: "TCP/5432" },
];

export const DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: "db-connection-failure",
    title: "Database Connection Pool Exhaustion & Checkout 503 Cascade",
    shortName: "Database Connection Failure",
    serviceName: "Database",
    severity: "Critical",
    description:
      "DEMO Scenario: Primary PostgreSQL pool saturation caused by long-running uncommitted transactions, cascading into Payment Service and API Gateway 503 failures.",
    expectedSymptoms: [
      "PostgreSQL max_connections=100 exhausted on pg-primary-01",
      "Payment Service PgPoolTimeoutError after 5000ms wait",
      "API Gateway returning HTTP 503 on /api/checkout/confirm",
    ],
    affectedNodeIds: ["database", "payment-service", "api-gateway"],
    warningNodeIds: ["backend", "frontend"],
    propagationEdges: [
      ["database", "payment-service"],
      ["payment-service", "api-gateway"],
      ["database", "backend"],
      ["api-gateway", "frontend"],
    ],
    logs: `2026-11-21T03:54:10.112Z INFO  [database] Connection pool stats: active=92/100 idle=8 waiting=0 host=pg-primary-01
2026-11-21T03:54:18.404Z WARN  [database] Slow query detected pid=48192 duration=4820ms sql="UPDATE ledger_entries SET reconciled=true WHERE batch_id=$1"
2026-11-21T03:54:24.918Z WARN  [database] Connection pool saturation at 98% (active=98/100 waiting=14) dsn=postgres://svc_ledger:prod_secret_8821@pg-primary-01:5432/ledger
2026-11-21T03:54:31.005Z ERROR [database] FATAL: remaining connection slots are reserved for non-replication superuser connections (max_connections=100)
2026-11-21T03:54:31.442Z ERROR [payment-service] PgPoolTimeoutError: Timeout acquiring client from connection pool after 5000ms (pending=47)
2026-11-21T03:54:32.119Z ERROR [payment-service] POST /v1/payments/authorize failed: unable to persist idempotency key (upstream=pg-primary-01)
2026-11-21T03:54:33.004Z ERROR [payment-service] PgPoolTimeoutError: Timeout acquiring client from connection pool after 5000ms (pending=63)
2026-11-21T03:54:33.890Z ERROR [api-gateway] upstream connect error or disconnect/reset before headers. service=payment-service status=503 latency=5012ms
2026-11-21T03:54:34.215Z WARN  [backend] Circuit breaker half-open for database-read-pool; fallback cache hit ratio 61%
2026-11-21T03:54:35.102Z ERROR [payment-service] PgPoolTimeoutError: Timeout acquiring client from connection pool after 5000ms (pending=81)
2026-11-21T03:54:36.440Z ERROR [api-gateway] HTTP 503 Service Unavailable returned to client route=/api/checkout/confirm request_id=req_99481a
2026-11-21T03:54:37.901Z WARN  [frontend] Checkout submission failed with 503; retry #1 scheduled in 2000ms
2026-11-21T03:54:40.118Z FATAL [payment-service] Healthcheck /readyz failed: database dependency unreachable (consecutive_failures=3)`,
    recordedReplay: [
      {
        step: 1,
        label: "Initial Pool Saturation Warning",
        timestamp: "03:54:18Z",
        detail: "Slow batch query (4,820ms) held locks while active connections reached 98/100.",
        highlightedLineNumbers: [2, 3],
        affectedNodeIds: ["database"],
      },
      {
        step: 2,
        label: "Connection Slot Exhaustion",
        timestamp: "03:54:31Z",
        detail: "PostgreSQL rejected new clients once max_connections=100 was exhausted.",
        highlightedLineNumbers: [4, 5],
        affectedNodeIds: ["database", "payment-service"],
      },
      {
        step: 3,
        label: "Downstream 503 Cascade",
        timestamp: "03:54:33Z",
        detail: "Payment Service pool timeouts triggered 503 responses at API Gateway and checkout retries.",
        highlightedLineNumbers: [8, 11, 13],
        affectedNodeIds: ["database", "payment-service", "api-gateway", "frontend"],
      },
    ],
  },
  {
    id: "api-latency-spike",
    title: "API Latency Spike from Cache Stampede & Backend Thread Saturation",
    shortName: "API Latency Spike",
    serviceName: "Backend",
    severity: "High",
    description:
      "DEMO Scenario: Mass cache TTL expiration on catalog keys triggered simultaneous cold DB queries, saturating Backend worker threads and spiking API Gateway p99 latency.",
    expectedSymptoms: [
      "Redis cache miss rate surged from 4.2% to 78.6%",
      "Backend worker threads saturated at 200/200 with RequestHandlerTimeout",
      "API Gateway p99 latency exceeded 4,120ms and emitted HTTP 504",
    ],
    affectedNodeIds: ["backend", "cache", "api-gateway"],
    warningNodeIds: ["database", "frontend"],
    propagationEdges: [
      ["cache", "backend"],
      ["backend", "database"],
      ["backend", "api-gateway"],
      ["api-gateway", "frontend"],
    ],
    logs: `2026-11-21T02:12:01.044Z INFO  [cache] Keyspace eviction cycle completed evicted_keys=48210 reason=ttl_expiry_batch
2026-11-21T02:12:03.210Z WARN  [cache] Cache miss rate jumped from 4.2% to 78.6% prefix="catalog:v2:*"
2026-11-21T02:12:04.881Z WARN  [backend] Worker thread pool utilization 89% (active=178/200 queue_depth=94)
2026-11-21T02:12:06.109Z WARN  [database] Read replica CPU reached 94% on concurrent SELECT * FROM catalog_items JOIN pricing_rules
2026-11-21T02:12:08.552Z ERROR [backend] RequestHandlerTimeout: GET /v2/catalog/featured exceeded 3000ms budget (elapsed=3412ms)
2026-11-21T02:12:09.117Z ERROR [backend] RequestHandlerTimeout: GET /v2/catalog/featured exceeded 3000ms budget (elapsed=3890ms)
2026-11-21T02:12:10.304Z WARN  [api-gateway] Upstream latency SLA breach service=backend p99=4120ms threshold=500ms
2026-11-21T02:12:12.715Z ERROR [api-gateway] 504 Gateway Timeout route=/api/v2/catalog/featured upstream=backend-core:8080
2026-11-21T02:12:14.092Z ERROR [backend] Worker thread pool exhausted (active=200/200 rejected=39)
2026-11-21T02:12:15.601Z WARN  [frontend] Hydration stalled on /catalog; fallback skeleton timeout triggered`,
    recordedReplay: [
      {
        step: 1,
        label: "Synchronized Cache Expiration",
        timestamp: "02:12:01Z",
        detail: "48,210 catalog keys expired simultaneously, dropping cache hit rate below 22%.",
        highlightedLineNumbers: [1, 2],
        affectedNodeIds: ["cache"],
      },
      {
        step: 2,
        label: "Backend Worker Saturation",
        timestamp: "02:12:04Z",
        detail: "Unthrottled cold DB queries filled all 200 Backend worker threads.",
        highlightedLineNumbers: [3, 4, 5],
        affectedNodeIds: ["cache", "backend", "database"],
      },
      {
        step: 3,
        label: "Gateway 504 Timeouts",
        timestamp: "02:12:12Z",
        detail: "API Gateway emitted 504 Gateway Timeout once p99 exceeded 4,100ms.",
        highlightedLineNumbers: [7, 8, 9],
        affectedNodeIds: ["backend", "api-gateway", "frontend"],
      },
    ],
  },
  {
    id: "auth-service-failure",
    title: "Authentication Service JWKS Rotation Mismatch & 401 Surge",
    shortName: "Authentication Service Failure",
    serviceName: "Authentication Service",
    severity: "Critical",
    description:
      "DEMO Scenario: Key ID mismatch following signing key rotation caused API Gateway to reject valid user JWTs with 401 Unauthorized across authenticated routes.",
    expectedSymptoms: [
      "Redis READONLY error prevented JWKS keyset cache update",
      "API Gateway JWT verification failing for kid=key-2026-11-b",
      "11x client token refresh retry storm against Authentication Service",
    ],
    affectedNodeIds: ["auth-service", "api-gateway"],
    warningNodeIds: ["frontend", "cache"],
    propagationEdges: [
      ["auth-service", "cache"],
      ["auth-service", "api-gateway"],
      ["api-gateway", "frontend"],
    ],
    logs: `2026-11-21T01:30:00.120Z INFO  [auth-service] Scheduled signing key rotation completed new_kid="key-2026-11-b" previous_kid="key-2026-11-a"
2026-11-21T01:30:02.415Z WARN  [auth-service] Cache write failed for jwks:public_keys: Redis READONLY You can't write against a read only replica
2026-11-21T01:30:05.802Z ERROR [api-gateway] JWT verification failed: kid="key-2026-11-b" not found in cached JWKS set (available=["key-2026-11-a"])
2026-11-21T01:30:06.114Z ERROR [api-gateway] HTTP 401 Unauthorized route=/api/orders auth_header="Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.demoTokenPayload"
2026-11-21T01:30:06.942Z ERROR [api-gateway] JWT verification failed: kid="key-2026-11-b" not found in cached JWKS set (available=["key-2026-11-a"])
2026-11-21T01:30:07.388Z ERROR [api-gateway] HTTP 401 Unauthorized route=/api/profile client_ip=10.42.8.19
2026-11-21T01:30:09.005Z WARN  [auth-service] Token refresh spike detected: 4,210 req/s (baseline=380 req/s) due to client retry loop
2026-11-21T01:30:11.619Z ERROR [auth-service] Upstream JWKS publish check failed: stale keyset served from cache TTL=3600s
2026-11-21T01:30:13.220Z WARN  [frontend] Session invalidated unexpectedly; redirecting user to /login`,
    recordedReplay: [
      {
        step: 1,
        label: "Signing Key Rotated",
        timestamp: "01:30:00Z",
        detail: "Auth Service activated key-2026-11-b, but Redis rejected the JWKS cache update (READONLY).",
        highlightedLineNumbers: [1, 2],
        affectedNodeIds: ["auth-service", "cache"],
      },
      {
        step: 2,
        label: "Gateway Signature Rejection",
        timestamp: "01:30:05Z",
        detail: "API Gateway rejected incoming tokens signed by key-2026-11-b because cached JWKS only held key-2026-11-a.",
        highlightedLineNumbers: [3, 4, 5],
        affectedNodeIds: ["auth-service", "api-gateway"],
      },
      {
        step: 3,
        label: "Client Refresh Storm",
        timestamp: "01:30:09Z",
        detail: "Clients receiving 401 triggered a 11x token refresh spike against Authentication Service.",
        highlightedLineNumbers: [7, 8, 9],
        affectedNodeIds: ["auth-service", "api-gateway", "frontend"],
      },
    ],
  },
];

export const DEMO_INCIDENTS = [
  {
    id: "inc-demo-1",
    title: "Database Connection Pool Exhaustion & Checkout 503 Cascade",
    service: "Database",
    severity: "Critical" as const,
    status: "Investigating" as const,
    startedAt: "16m ago",
    summary: "PostgreSQL max_connections=100 saturated during batch reconciliation; payment-service timing out.",
    scenarioId: "db-connection-failure",
    isSimulated: true,
  },
  {
    id: "inc-demo-2",
    title: "API Latency Spike on /v2/catalog/featured",
    service: "Backend",
    severity: "High" as const,
    status: "Identified" as const,
    startedAt: "1h 42m ago",
    summary: "Simultaneous TTL expiration on 48k Redis keys triggered backend worker thread exhaustion.",
    scenarioId: "api-latency-spike",
    isSimulated: true,
  },
  {
    id: "inc-demo-3",
    title: "JWKS Rotation Mismatch Causing 401 Spike",
    service: "Authentication Service",
    severity: "Critical" as const,
    status: "Monitoring" as const,
    startedAt: "2h 24m ago",
    summary: "Read-only Redis failover blocked new public key propagation after key rotation.",
    scenarioId: "auth-service-failure",
    isSimulated: true,
  },
];
