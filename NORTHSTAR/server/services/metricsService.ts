/**
 * metricsService.ts
 *
 * Computes real incident & investigation metrics from stored records.
 * Never returns fabricated telemetry.
 */

import type { IncidentMetricsSummary, SeverityLevel } from "../types.js";
import { listIncidents } from "./incidentService.js";
import { listUserInvestigations } from "./storageService.js";

export function computeIncidentMetrics(): IncidentMetricsSummary {
  const incidents = listIncidents({ limit: 500 });
  const investigations = listUserInvestigations();

  const severityCounts: Record<SeverityLevel, number> = {
    Critical: 0,
    High: 0,
    Medium: 0,
    Low: 0,
  };

  let openIncidents = 0;
  let investigatingIncidents = 0;
  let resolvedIncidents = 0;
  let escalatedIncidents = 0;
  let totalResolveMinutes = 0;
  let resolvedWithDuration = 0;

  const serviceMap = new Map<
    string,
    { serviceName: string; total: number; open: number; resolved: number }
  >();

  for (const inc of incidents) {
    severityCounts[inc.severity] = (severityCounts[inc.severity] || 0) + 1;

    if (inc.status === "open") openIncidents += 1;
    else if (inc.status === "investigating") investigatingIncidents += 1;
    else if (inc.status === "resolved") resolvedIncidents += 1;

    if (inc.escalated) escalatedIncidents += 1;

    if (inc.status === "resolved" && inc.resolvedAt) {
      const opened = new Date(inc.openedAt).getTime();
      const resolved = new Date(inc.resolvedAt).getTime();
      if (!Number.isNaN(opened) && !Number.isNaN(resolved) && resolved >= opened) {
        totalResolveMinutes += (resolved - opened) / 60000;
        resolvedWithDuration += 1;
      }
    }

    const svcEntry = serviceMap.get(inc.serviceName) ?? {
      serviceName: inc.serviceName,
      total: 0,
      open: 0,
      resolved: 0,
    };
    svcEntry.total += 1;
    if (inc.status === "resolved") svcEntry.resolved += 1;
    else svcEntry.open += 1;
    serviceMap.set(inc.serviceName, svcEntry);
  }

  const mttrMinutes =
    resolvedWithDuration > 0
      ? Math.round((totalResolveMinutes / resolvedWithDuration) * 10) / 10
      : null;

  return {
    generatedAt: new Date().toISOString(),
    totalIncidents: incidents.length,
    openIncidents,
    investigatingIncidents,
    resolvedIncidents,
    escalatedIncidents,
    totalInvestigations: investigations.length,
    mttrMinutes,
    severityCounts,
    byService: Array.from(serviceMap.values()).sort((a, b) => b.total - a.total),
  };
}
