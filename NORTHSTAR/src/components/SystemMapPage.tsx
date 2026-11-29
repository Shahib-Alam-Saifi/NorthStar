import { lazy, Suspense, useState } from "react";
import { Activity, ArrowRight, Play, RotateCcw, Server } from "lucide-react";
import { INCIDENT_SCENARIOS } from "../data/demoScenarios";
import {
  IncidentScenario,
  ServiceEdgeData,
  ServiceNodeData,
} from "../types/sentinel";
import { NorthstarLogo } from "./NorthstarLogo";

const Topology3D = lazy(() =>
  import("./Topology3D").then((m) => ({ default: m.Topology3D }))
);

interface SystemMapPageProps {
  services: ServiceNodeData[];
  edges: ServiceEdgeData[];
  activeScenario: IncidentScenario | null;
  onStartScenarioDemo: (scenarioId: string) => void;
  onPreviewScenarioOnMap: (scenarioId: string | null) => void;
}

export function SystemMapPage({
  services,
  edges,
  activeScenario,
  onStartScenarioDemo,
  onPreviewScenarioOnMap,
}: SystemMapPageProps) {
  const [selectedServiceId, setSelectedServiceId] = useState<string>("database");

  const selectedService =
    services.find((s) => s.id === selectedServiceId) || services[0];

  const upstreamCallers = edges
    .filter((e) => e.to === selectedService.id)
    .map((e) => services.find((s) => s.id === e.from)?.name || e.from);

  const downstreamTargets = edges
    .filter((e) => e.from === selectedService.id)
    .map((e) => services.find((s) => s.id === e.to)?.name || e.to);

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <p className="text-xs font-medium text-[var(--ns-accent)]">
            DEMO Infrastructure Graph · Interactive 3D &amp; 2D Topology
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-[var(--ns-text)]">
            System Dependency Map
          </h1>
          <p className="mt-1 text-sm text-[var(--ns-muted)]">
            Click any service node to inspect simulated metrics, dependencies, and incident
            propagation paths.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onPreviewScenarioOnMap(null)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
              !activeScenario
                ? "border-[#22C55E] bg-[#22C55E]/12 text-[#16A34A] dark:text-[#22C55E]"
                : "border-[var(--ns-border)] bg-[var(--ns-surface)] text-[var(--ns-text)]"
            }`}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Healthy Baseline
          </button>

          {INCIDENT_SCENARIOS.map((sc) => (
            <button
              key={sc.id}
              type="button"
              onClick={() => {
                onPreviewScenarioOnMap(sc.id);
                if (sc.affectedNodeIds[0]) {
                  setSelectedServiceId(sc.affectedNodeIds[0]);
                }
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                activeScenario?.id === sc.id
                  ? "border-[#F43F5E] bg-[#F43F5E]/12 text-[#F43F5E]"
                  : "border-[var(--ns-border)] bg-[var(--ns-surface)] text-[var(--ns-text)]"
              }`}
            >
              <Play className="h-3 w-3" />
              {sc.shortName}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <Suspense
            fallback={
              <div className="flex h-[520px] flex-col items-center justify-center gap-3 rounded-xl border border-[var(--ns-border)] bg-[#080D18] text-xs text-slate-400">
                <NorthstarLogo size={36} />
                <span className="font-mono">Loading Interactive System Topology...</span>
              </div>
            }
          >
            <Topology3D
              services={services}
              edges={edges}
              selectedServiceId={selectedServiceId}
              onSelectService={setSelectedServiceId}
              propagationEdges={activeScenario?.propagationEdges || []}
              heightClass="h-[520px]"
            />
          </Suspense>

          <div className="mt-3 flex flex-wrap gap-2">
            {services.map((svc) => {
              const isSelected = svc.id === selectedServiceId;
              return (
                <button
                  key={svc.id}
                  type="button"
                  onClick={() => setSelectedServiceId(svc.id)}
                  className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                    isSelected
                      ? "border-[var(--ns-accent)] bg-[var(--ns-accent-soft)] text-[var(--ns-accent)]"
                      : "border-[var(--ns-border)] bg-[var(--ns-surface)] text-[var(--ns-text)]"
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-xs ${
                      svc.status === "affected"
                        ? "bg-[#F43F5E]"
                        : svc.status === "warning"
                        ? "bg-[#F59E0B]"
                        : "bg-[#22C55E]"
                    }`}
                  />
                  {svc.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* Service Detail Panel */}
        <div className="space-y-5 lg:col-span-4">
          <div className="rounded-xl border border-[var(--ns-border)] bg-[var(--ns-surface)] p-5">
            <div className="flex items-start justify-between gap-2 border-b border-[var(--ns-border)] pb-4">
              <div>
                <div className="flex items-center gap-2 text-xs text-[var(--ns-muted)]">
                  <Server className="h-3.5 w-3.5 text-[var(--ns-accent)]" />
                  <span>{selectedService.region}</span>
                </div>
                <h2 className="mt-1 font-display text-lg font-bold text-[var(--ns-text)]">
                  {selectedService.name}
                </h2>
              </div>
              <span
                className={`font-mono text-xs font-semibold ${
                  selectedService.status === "affected"
                    ? "text-[#F43F5E]"
                    : selectedService.status === "warning"
                    ? "text-[#F59E0B]"
                    : "text-[#22C55E]"
                }`}
              >
                {selectedService.status.toUpperCase()}
              </span>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-[var(--ns-muted)]">
              {selectedService.description}
            </p>

            <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg border border-[var(--ns-border)] bg-[var(--ns-bg-secondary)] p-3 font-mono text-xs tabular-nums">
              <div>
                <div className="text-[10px] text-[var(--ns-muted)]">Latency (DEMO)</div>
                <div className="mt-0.5 font-semibold text-[var(--ns-text)]">
                  {selectedService.latencyMs}ms
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--ns-muted)]">Errors (DEMO)</div>
                <div
                  className={`mt-0.5 font-semibold ${
                    selectedService.errorRatePct > 1 ? "text-[#F43F5E]" : "text-[var(--ns-text)]"
                  }`}
                >
                  {selectedService.errorRatePct}%
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--ns-muted)]">Throughput</div>
                <div className="mt-0.5 font-semibold text-[var(--ns-text)]">
                  {selectedService.rps} rps
                </div>
              </div>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <div>
                <div className="font-semibold text-[var(--ns-text)]">Upstream Callers</div>
                <div className="mt-1 text-[var(--ns-muted)]">
                  {upstreamCallers.length ? upstreamCallers.join(" · ") : "Edge / External Clients"}
                </div>
              </div>
              <div>
                <div className="font-semibold text-[var(--ns-text)]">Downstream Dependencies</div>
                <div className="mt-1 text-[var(--ns-muted)]">
                  {downstreamTargets.length
                    ? downstreamTargets.join(" · ")
                    : "Leaf Storage / Terminal Node"}
                </div>
              </div>
            </div>

            {activeScenario && (
              <div className="mt-5 border-t border-[var(--ns-border)] pt-4">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F43F5E]">
                  <Activity className="h-3.5 w-3.5" />
                  DEMO Propagation: {activeScenario.shortName}
                </div>
                <p className="mt-1 text-xs text-[var(--ns-muted)]">{activeScenario.description}</p>
                <button
                  type="button"
                  onClick={() => onStartScenarioDemo(activeScenario.id)}
                  className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--ns-accent)] px-4 py-2 text-xs font-semibold text-white hover:bg-[var(--ns-accent-hover)]"
                >
                  Investigate This Failure in AI Workspace
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
