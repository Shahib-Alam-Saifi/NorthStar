/**
 * deploymentCorrelator.ts
 *
 * Tracks reliable deployment events and correlates them temporally
 * with incident start times and affected services.
 * Never fabricates deployment events when none are supplied.
 */

import crypto from "crypto";
import type { DeploymentCorrelation, DeploymentEvent } from "../types.js";
import { sanitizeMetadataText } from "../utils/security.js";

const MAX_DEPLOYMENTS = 200;
const deploymentsStore: DeploymentEvent[] = [];

export function recordDeployment(input: {
  serviceName: string;
  version: string;
  commitSha?: string;
  author?: string;
  summary: string;
  deployedAt?: string;
}): DeploymentEvent {
  const parsedDate = input.deployedAt ? new Date(input.deployedAt) : new Date();
  const deployedAt = Number.isNaN(parsedDate.getTime())
    ? new Date().toISOString()
    : parsedDate.toISOString();

  const event: DeploymentEvent = {
    id: `dep-${crypto.randomBytes(6).toString("hex")}`,
    serviceName: sanitizeMetadataText(input.serviceName, 80, "unspecified-service"),
    version: sanitizeMetadataText(input.version, 64, "unknown"),
    commitSha: input.commitSha ? sanitizeMetadataText(input.commitSha, 40, "") : undefined,
    author: input.author ? sanitizeMetadataText(input.author, 80, "") : undefined,
    summary: sanitizeMetadataText(input.summary, 300, "Deployment recorded"),
    deployedAt,
  };

  deploymentsStore.unshift(event);
  if (deploymentsStore.length > MAX_DEPLOYMENTS) {
    deploymentsStore.pop();
  }
  return event;
}

export function listDeployments(serviceName?: string): DeploymentEvent[] {
  if (!serviceName) return [...deploymentsStore];
  const target = serviceName.toLowerCase();
  return deploymentsStore.filter((d) => d.serviceName.toLowerCase() === target);
}

export function clearDeployments(): void {
  deploymentsStore.length = 0;
}

/**
 * Finds deployments that occurred within `lookbackMinutes` BEFORE (or up to 5m after)
 * `incidentTimestamp` for any of `affectedServices`.
 */
export function correlateDeployments(params: {
  affectedServices: string[];
  incidentTimestamp: string;
  lookbackMinutes?: number;
  deployments?: DeploymentEvent[];
}): DeploymentCorrelation[] {
  const lookbackMs = (params.lookbackMinutes ?? 60) * 60 * 1000;
  const postGraceMs = 5 * 60 * 1000;
  const incidentMs = new Date(params.incidentTimestamp).getTime();
  if (Number.isNaN(incidentMs)) return [];

  const pool = params.deployments ?? deploymentsStore;
  const normalizedServices = params.affectedServices
    .map((s) => s.toLowerCase().trim())
    .filter(Boolean);

  const results: DeploymentCorrelation[] = [];

  for (const dep of pool) {
    const depMs = new Date(dep.deployedAt).getTime();
    if (Number.isNaN(depMs)) continue;

    const deltaMs = incidentMs - depMs;
    if (deltaMs < -postGraceMs || deltaMs > lookbackMs) continue;

    const depSvc = dep.serviceName.toLowerCase();
    const exactMatch = normalizedServices.some((s) => s === depSvc);
    const partialMatch =
      !exactMatch &&
      normalizedServices.some((s) => s.includes(depSvc) || depSvc.includes(s));

    if (!exactMatch && !partialMatch) continue;

    const minutesBefore = Math.round(deltaMs / 60000);
    results.push({
      deployment: dep,
      minutesBeforeIncident: minutesBefore,
      serviceMatch: exactMatch ? "exact" : "related",
      confidenceNote:
        minutesBefore >= 0
          ? `Deployed ${minutesBefore}m before incident start on ${dep.serviceName}.`
          : `Deployed ${Math.abs(minutesBefore)}m after incident start (possible concurrent rollout).`,
    });
  }

  return results.sort(
    (a, b) => Math.abs(a.minutesBeforeIncident) - Math.abs(b.minutesBeforeIncident)
  );
}

export function formatDeploymentContextForPrompt(
  correlations: DeploymentCorrelation[]
): string {
  if (correlations.length === 0) return "";
  return correlations
    .slice(0, 5)
    .map(
      (c) =>
        `[DEPLOYMENT] service=${c.deployment.serviceName} version=${c.deployment.version}` +
        `${c.deployment.commitSha ? ` sha=${c.deployment.commitSha}` : ""} ` +
        `(${c.confidenceNote}) summary="${c.deployment.summary}"`
    )
    .join("\n");
}
