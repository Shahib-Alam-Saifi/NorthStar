import { Router } from "express";
import type { Request, Response } from "express";
import { BASE_EDGES, BASE_SERVICES, DEMO_SCENARIOS } from "../data/demoScenarios.js";
import type { IncidentStatus, InvestigationAnalysis } from "../types.js";
import {
  extractAndValidateInvestigationRequest,
  validateExplanationMode,
  validateLogsContent,
} from "../middleware/requestValidation.js";
import { verifyFollowUpAnswer } from "../services/evidenceValidator.js";
import { isGeminiConfigured, runGeminiFollowUpQuestion } from "../services/geminiService.js";
import {
  escalateIncident,
  getIncidentById as getLiveIncidentById,
  linkInvestigationToIncident,
  listIncidents as listLiveIncidents,
  reopenIncident,
  transitionIncident,
} from "../services/incidentService.js";
import { executeInvestigationPipeline } from "../services/investigationService.js";
import { preprocessLogs } from "../services/logPreprocessor.js";
import { sendNotification } from "../services/notificationService.js";
import { computeIncidentMetrics } from "../services/metricsService.js";
import {
  correlateDeployments,
  formatDeploymentContextForPrompt,
  listDeployments,
  recordDeployment,
} from "../services/deploymentCorrelator.js";
import {
  listRunbooks,
  matchRunbooks,
  registerSuppliedRunbook,
} from "../services/runbookService.js";
import { runMultiServiceCorrelation } from "../services/multiServiceCorrelator.js";
import {
  buildIncidentPostmortemMarkdown,
  buildMarkdownReport,
  buildReportBundle,
  buildTxtReport,
} from "../services/reportService.js";
import {
  getIncidentOrScenarioById,
  getIncidentsDirectory,
  getInvestigationById,
  getSimulationById,
  getStorageStatus,
  startDemoSimulation,
  updateInvestigationNotes,
} from "../services/storageService.js";
import { NotFoundError, ValidationError, sendError, sendSuccess, toApiErrorPayload } from "../utils/errors.js";
import { createRateLimiter, redactSensitiveLogs, sanitizeMetadataText } from "../utils/security.js";

export function createApiRouter(): Router {
  const router = Router();
  const aiRateLimiter = createRateLimiter({ windowMs: 60 * 1000, maxRequests: 30 });

  // GET /api/health
  router.get("/health", (_req: Request, res: Response) => {
    return sendSuccess(res, {
      status: "ok",
      service: "northstar",
      version: "1.0.0",
      geminiConfigured: isGeminiConfigured(),
      ...getStorageStatus(),
      timestamp: new Date().toISOString(),
    });
  });

  // POST /api/investigations (supports standard JSON or SSE streaming with ?stream=true)
  const handleRunInvestigation = async (req: Request, res: Response, legacyAlias = false) => {
    const wantsStream =
      req.query.stream === "true" ||
      String(req.headers.accept || "").includes("text/event-stream");

    if (wantsStream) {
      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.flushHeaders?.();
    }

    const writeSse = (event: string, data: unknown) => {
      if (!res.writableEnded) {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      }
    };

    const heartbeat = wantsStream
      ? setInterval(() => {
          if (!res.writableEnded) {
            res.write(": keepalive\n\n");
          }
        }, 8000)
      : null;

    try {
      const validated = await extractAndValidateInvestigationRequest(req);
      const record = await executeInvestigationPipeline({
        ...validated,
        isSimulated: false,
        onStage: wantsStream ? (stageEvt) => writeSse("stage", stageEvt) : undefined,
      });

      const responseData = {
        investigationId: record.id,
        id: record.id,
        title: record.title,
        serviceName: record.serviceName,
        explanationMode: record.explanationMode,
        isSimulated: record.isSimulated,
        analysis: record.analysis,
        redaction: record.redaction,
        metadata: record.metadata,
        evidenceVerification: record.evidenceVerification,
        pipelineStages: record.pipelineStages,
        analyzedAt: record.createdAt,
        modelUsed: record.modelUsed,
        source: record.source,
      };

      if (wantsStream) {
        writeSse("result", { success: true, data: responseData, error: null });
        return res.end();
      }

      if (legacyAlias) {
        return res.json(responseData);
      }
      return sendSuccess(res, responseData, 200);
    } catch (err) {
      if (wantsStream) {
        const { payload } = toApiErrorPayload(err);
        writeSse("error", { success: false, data: null, error: payload });
        return res.end();
      }
      if (legacyAlias) {
        const { status, payload } = toApiErrorPayload(err);
        return res.status(status).json({ error: payload.message, code: payload.code });
      }
      return sendError(res, err);
    } finally {
      if (heartbeat) clearInterval(heartbeat);
    }
  };

  router.post("/investigations", aiRateLimiter, (req, res) =>
    handleRunInvestigation(req, res, false)
  );

  // Backward-compatible alias
  router.post("/investigate", aiRateLimiter, (req, res) =>
    handleRunInvestigation(req, res, true)
  );

  // POST /api/investigations/sample
  router.post("/investigations/sample", aiRateLimiter, async (req: Request, res: Response) => {
    try {
      const { scenarioId, explanationMode, context } = req.body ?? {};
      if (typeof scenarioId !== "string" || !scenarioId.trim()) {
        throw new ValidationError("Please provide a valid scenarioId.", "INVALID_SCENARIO");
      }

      const scenario = DEMO_SCENARIOS.find((s) => s.id === scenarioId.trim());
      if (!scenario) {
        throw new NotFoundError(
          `DEMO scenario "${scenarioId}" not found. Available: ${DEMO_SCENARIOS.map((s) => s.id).join(", ")}`,
          "SCENARIO_NOT_FOUND"
        );
      }

      const mode = validateExplanationMode(explanationMode);
      const cleanContext = sanitizeMetadataText(context, 500, "");

      const record = await executeInvestigationPipeline({
        title: scenario.title,
        serviceName: scenario.serviceName,
        logs: scenario.logs,
        context: cleanContext || `Controlled DEMO simulation scenario (${scenario.shortName})`,
        explanationMode: mode,
        isSimulated: true,
        scenarioId: scenario.id,
        autoRedact: true,
      });

      return sendSuccess(res, {
        investigationId: record.id,
        id: record.id,
        scenarioId: scenario.id,
        isSimulated: true,
        title: record.title,
        serviceName: record.serviceName,
        rawLogs: record.redactedLogs,
        analysis: record.analysis,
        redaction: record.redaction,
        metadata: record.metadata,
        evidenceVerification: record.evidenceVerification,
        pipelineStages: record.pipelineStages,
        analyzedAt: record.createdAt,
        modelUsed: record.modelUsed,
        source: record.source,
      });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // GET /api/investigations/:id
  router.get("/investigations/:id", (req: Request, res: Response) => {
    try {
      const record = getInvestigationById(req.params.id);
      if (!record) {
        throw new NotFoundError(`Investigation "${req.params.id}" not found in current session.`);
      }
      return sendSuccess(res, record);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // PATCH /api/investigations/:id/notes
  router.patch("/investigations/:id/notes", (req: Request, res: Response) => {
    try {
      const { notes } = req.body ?? {};
      if (typeof notes !== "string") {
        throw new ValidationError("Notes must be a string.");
      }
      const updated = updateInvestigationNotes(req.params.id, notes);
      if (!updated) {
        throw new NotFoundError(`Investigation "${req.params.id}" not found in current session.`);
      }
      return sendSuccess(res, { id: updated.id, notes: updated.notes });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // Follow-up investigation Q&A handler (supports stored investigation ID or inline context)
  const handleFollowUp = async (req: Request, res: Response, investigationId?: string) => {
    try {
      const {
        investigationId: bodyInvestigationId,
        question,
        explanationMode,
        logs,
        title,
        serviceName,
        analysis,
        history,
      } = req.body ?? {};

      const cleanQuestion = sanitizeMetadataText(question, 600, "");
      if (cleanQuestion.length < 3) {
        throw new ValidationError(
          "Please enter a follow-up question of at least 3 characters.",
          "INVALID_QUESTION"
        );
      }
      const mode = validateExplanationMode(explanationMode);

      const effectiveId =
        investigationId ||
        (typeof bodyInvestigationId === "string" && bodyInvestigationId.trim()
          ? bodyInvestigationId.trim()
          : undefined);
      const stored = effectiveId ? getInvestigationById(effectiveId) : null;
      if (effectiveId && !stored && typeof logs !== "string") {
        throw new NotFoundError(
          `Investigation "${effectiveId}" not found in current session. Re-run investigation or include logs.`
        );
      }

      const rawLogs = stored ? stored.redactedLogs : validateLogsContent(logs);
      const { redactedLogs } = stored ? { redactedLogs: rawLogs } : redactSensitiveLogs(rawLogs);
      const effectiveTitle = stored
        ? stored.title
        : sanitizeMetadataText(title, 140, "Active Investigation");
      const effectiveService = stored
        ? stored.serviceName
        : sanitizeMetadataText(serviceName, 80, "Unspecified");
      const preprocessed = preprocessLogs(redactedLogs, effectiveService);

      const candidateAnalysis = stored
        ? stored.analysis
        : analysis && typeof analysis === "object" && !Array.isArray(analysis)
        ? (analysis as Record<string, unknown>)
        : {};

      // Follow-up requests can include client-side/offline analysis. Treat that
      // payload as untrusted and normalize it before using it in a Gemini prompt.
      const safeStringArray = (value: unknown, maxItems: number, maxLength: number): string[] =>
        Array.isArray(value)
          ? value
              .filter((item): item is string => typeof item === "string")
              .slice(0, maxItems)
              .map((item) => sanitizeMetadataText(item, maxLength, ""))
              .filter(Boolean)
          : [];

      const rawHypotheses = Array.isArray(candidateAnalysis.rootCauseHypotheses)
        ? candidateAnalysis.rootCauseHypotheses.slice(0, 8)
        : [];
      const safeHypotheses = rawHypotheses
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object" && !Array.isArray(item)))
        .map((item) => ({
          id: sanitizeMetadataText(item.id, 80, "hypothesis"),
          title: sanitizeMetadataText(item.title, 180, "Unspecified hypothesis"),
          likelihood: (item.likelihood === "High" || item.likelihood === "Medium" || item.likelihood === "Low"
            ? item.likelihood
            : "Low") as "High" | "Medium" | "Low",
          developerExplanation: sanitizeMetadataText(item.developerExplanation, 1200, ""),
          simpleExplanation: sanitizeMetadataText(item.simpleExplanation, 800, ""),
          supportingEvidence: safeStringArray(item.supportingEvidence, 8, 300),
          contradictingEvidence: safeStringArray(item.contradictingEvidence, 8, 300),
          counterEvidenceOrGaps: sanitizeMetadataText(item.counterEvidenceOrGaps, 600, "Not provided."),
        }));

      const analysisSummary: Pick<
        InvestigationAnalysis,
        "executiveSummaryDeveloper" | "rootCauseHypotheses" | "missingInformation" | "observedSymptoms"
      > = {
        executiveSummaryDeveloper: sanitizeMetadataText(
          candidateAnalysis.executiveSummaryDeveloper,
          1800,
          "Investigation summary unavailable."
        ),
        rootCauseHypotheses: safeHypotheses,
        missingInformation: safeStringArray(candidateAnalysis.missingInformation, 12, 400),
        observedSymptoms: safeStringArray(candidateAnalysis.observedSymptoms, 16, 400),
      };

      const safeHistory = Array.isArray(history)
        ? history
            .filter(
              (h): h is { question: string; answer: string } =>
                Boolean(h && typeof h.question === "string" && typeof h.answer === "string")
            )
            .slice(-4)
            .map((h) => ({
              question: sanitizeMetadataText(h.question, 600, ""),
              answer: sanitizeMetadataText(h.answer, 1800, ""),
            }))
            .filter((h) => h.question.length >= 3 && h.answer.length > 0)
        : [];

      const { parsedJson, modelUsed } = await runGeminiFollowUpQuestion({
        question: cleanQuestion,
        title: effectiveTitle,
        serviceName: effectiveService,
        explanationMode: mode,
        preprocessed,
        analysisSummary,
        history: safeHistory,
      });

      const verified = verifyFollowUpAnswer(parsedJson, preprocessed.lines);

      return sendSuccess(res, {
        question: cleanQuestion,
        answer: verified.answer,
        citedLines: verified.citedLines,
        uncertaintyNote: verified.uncertaintyNote,
        modelUsed,
        answeredAt: new Date().toISOString(),
      });
    } catch (err) {
      return sendError(res, err);
    }
  };

  router.post("/investigations/followup", aiRateLimiter, (req, res) =>
    handleFollowUp(req, res)
  );
  router.post("/investigations/:id/followup", aiRateLimiter, (req, res) =>
    handleFollowUp(req, res, req.params.id)
  );

  // GET /api/incidents
  router.get("/incidents", (_req: Request, res: Response) => {
    const directory = getIncidentsDirectory();
    return sendSuccess(res, {
      persistenceMode: directory.persistenceMode,
      demoIncidents: directory.demoIncidents,
      liveIncidents: listLiveIncidents({ limit: 50 }),
      // User investigation records are intentionally not listed on this unauthenticated endpoint.
      scenarios: DEMO_SCENARIOS.map((s) => ({
        id: s.id,
        title: s.title,
        shortName: s.shortName,
        serviceName: s.serviceName,
        severity: s.severity,
        description: s.description,
        expectedSymptoms: s.expectedSymptoms,
        isSimulated: true,
      })),
    });
  });

  // GET /api/incidents/live
  router.get("/incidents/live", (req: Request, res: Response) => {
    const statusParam = typeof req.query.status === "string" ? req.query.status : undefined;
    const validStatuses: IncidentStatus[] = ["open", "investigating", "resolved"];
    const status =
      statusParam && validStatuses.includes(statusParam as IncidentStatus)
        ? (statusParam as IncidentStatus)
        : undefined;
    const limitRaw = Number(req.query.limit);
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(200, Math.round(limitRaw)) : 50;
    return sendSuccess(res, {
      incidents: listLiveIncidents({ status, limit }),
    });
  });

  // GET /api/incidents/live/:id
  router.get("/incidents/live/:id", (req: Request, res: Response) => {
    try {
      const incident = getLiveIncidentById(req.params.id);
      if (!incident) {
        throw new NotFoundError(`Live incident "${req.params.id}" not found.`);
      }
      const linkedInvestigations = incident.linkedInvestigationIds
        .map((invId) => getInvestigationById(invId))
        .filter((inv): inv is NonNullable<typeof inv> => inv !== null);
      const latest = linkedInvestigations[linkedInvestigations.length - 1];
      const textCorpus = [
        incident.context || "",
        latest?.analysis.executiveSummaryDeveloper || "",
        ...(latest?.analysis.observedSymptoms || []),
        ...(latest?.analysis.rootCauseHypotheses.map((h) => h.title) || []),
      ].join(" ");
      const matchedRunbooks = matchRunbooks({
        title: incident.title,
        serviceName: incident.serviceName,
        textCorpus,
      });
      const affectedServices = Array.from(
        new Set([
          incident.serviceName,
          ...(latest?.analysis.affectedServices.map((s) => s.name) || []),
        ])
      );
      const correlatedDeployments = correlateDeployments({
        affectedServices,
        incidentTimestamp: incident.openedAt,
      });
      return sendSuccess(res, {
        incident,
        linkedInvestigations,
        matchedRunbooks,
        correlatedDeployments,
      });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // GET /api/incidents/live/:id/postmortem
  router.get("/incidents/live/:id/postmortem", (req: Request, res: Response) => {
    try {
      const incident = getLiveIncidentById(req.params.id);
      if (!incident) {
        throw new NotFoundError(`Live incident "${req.params.id}" not found.`);
      }
      const linkedInvestigations = incident.linkedInvestigationIds
        .map((invId) => getInvestigationById(invId))
        .filter((inv): inv is NonNullable<typeof inv> => inv !== null);
      const latest = linkedInvestigations[linkedInvestigations.length - 1];
      const textCorpus = [
        incident.context || "",
        latest?.analysis.executiveSummaryDeveloper || "",
        ...(latest?.analysis.observedSymptoms || []),
      ].join(" ");
      const matchedRunbooks = matchRunbooks({
        title: incident.title,
        serviceName: incident.serviceName,
        textCorpus,
      });
      const affectedServices = Array.from(
        new Set([
          incident.serviceName,
          ...(latest?.analysis.affectedServices.map((s) => s.name) || []),
        ])
      );
      const correlatedDeployments = correlateDeployments({
        affectedServices,
        incidentTimestamp: incident.openedAt,
      });
      const markdown = buildIncidentPostmortemMarkdown({
        incident,
        linkedInvestigations,
        correlatedDeployments,
        matchedRunbooks,
      });
      const format = String(req.query.format || "json").toLowerCase();
      if (format === "md" || format === "markdown") {
        res.setHeader("Content-Type", "text/markdown; charset=utf-8");
        return res.send(markdown);
      }
      return sendSuccess(res, {
        incidentId: incident.id,
        markdown,
        matchedRunbooks,
        correlatedDeployments,
      });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // PATCH /api/incidents/live/:id/status
  router.patch("/incidents/live/:id/status", (req: Request, res: Response) => {
    try {
      const { status, reason } = req.body ?? {};
      const validStatuses: IncidentStatus[] = ["open", "investigating", "resolved"];
      if (typeof status !== "string" || !validStatuses.includes(status as IncidentStatus)) {
        throw new ValidationError(
          `Invalid status "${String(status)}". Expected one of: open, investigating, resolved.`
        );
      }

      const existing = getLiveIncidentById(req.params.id);
      if (!existing) {
        throw new NotFoundError(`Live incident "${req.params.id}" not found.`);
      }

      const cleanReason = sanitizeMetadataText(reason, 300, "");
      if (
        status === "resolved" &&
        existing.linkedInvestigationIds.length === 0 &&
        !cleanReason
      ) {
        throw new ValidationError(
          "Cannot resolve an incident without a linked investigation or a verification reason."
        );
      }

      let updated;
      try {
        updated = transitionIncident(
          req.params.id,
          status as IncidentStatus,
          cleanReason || undefined
        );
      } catch (transitionErr) {
        throw new ValidationError(
          transitionErr instanceof Error ? transitionErr.message : String(transitionErr),
          "INVALID_TRANSITION"
        );
      }

      if (updated.status === "resolved") {
        void sendNotification({ incident: updated, event: "resolved" });
      }
      return sendSuccess(res, updated);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // PATCH /api/incidents/live/:id/escalate
  router.patch("/incidents/live/:id/escalate", (req: Request, res: Response) => {
    try {
      const existing = getLiveIncidentById(req.params.id);
      if (!existing) {
        throw new NotFoundError(`Live incident "${req.params.id}" not found.`);
      }
      let updated;
      try {
        updated = escalateIncident(req.params.id);
      } catch (err) {
        throw new ValidationError(
          err instanceof Error ? err.message : String(err),
          "INVALID_TRANSITION"
        );
      }
      void sendNotification({ incident: updated, event: "escalated" });
      return sendSuccess(res, updated);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // POST /api/incidents/live/:id/reopen
  router.post("/incidents/live/:id/reopen", (req: Request, res: Response) => {
    try {
      const existing = getLiveIncidentById(req.params.id);
      if (!existing) {
        throw new NotFoundError(`Live incident "${req.params.id}" not found.`);
      }
      const cleanReason = sanitizeMetadataText(req.body?.reason, 300, "");
      let updated;
      try {
        updated = reopenIncident(req.params.id, cleanReason || undefined);
      } catch (err) {
        throw new ValidationError(
          err instanceof Error ? err.message : String(err),
          "INVALID_TRANSITION"
        );
      }
      void sendNotification({ incident: updated, event: "opened" });
      return sendSuccess(res, updated);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // POST /api/incidents/live/:id/evidence — Iterative investigation with additional logs
  router.post("/incidents/live/:id/evidence", aiRateLimiter, async (req: Request, res: Response) => {
    try {
      const incident = getLiveIncidentById(req.params.id);
      if (!incident) {
        throw new NotFoundError(`Live incident "${req.params.id}" not found.`);
      }
      if (incident.status === "resolved") {
        throw new ValidationError("Reopen the resolved incident before adding new investigation evidence.");
      }

      const { logs, context, explanationMode } = req.body ?? {};
      const validLogs = validateLogsContent(logs);
      const mode = validateExplanationMode(explanationMode);
      const cleanContext = sanitizeMetadataText(context, 500, "");

      const priorInv = incident.latestInvestigationId
        ? getInvestigationById(incident.latestInvestigationId)
        : null;
      const correlatedDeployments = correlateDeployments({
        affectedServices: [incident.serviceName],
        incidentTimestamp: incident.openedAt,
      });
      const deploymentContext = formatDeploymentContextForPrompt(correlatedDeployments);

      const combinedContext = [
        `Iterative investigation (#${incident.linkedInvestigationIds.length + 1}) for incident ${incident.id}.`,
        priorInv
          ? `Prior summary: ${priorInv.analysis.executiveSummaryDeveloper.slice(0, 400)}`
          : "",
        cleanContext,
        deploymentContext,
      ]
        .filter(Boolean)
        .join(" ");

      if (incident.status === "open") {
        transitionIncident(incident.id, "investigating");
      }

      const investigation = await executeInvestigationPipeline({
        title: `${incident.title} (Follow-up Evidence)`,
        serviceName: incident.serviceName,
        logs: validLogs,
        context: combinedContext,
        explanationMode: mode,
        isSimulated: false,
        autoRedact: true,
      });

      const updatedIncident = linkInvestigationToIncident(incident.id, investigation.id);
      const matchedRunbooks = matchRunbooks({
        title: updatedIncident.title,
        serviceName: updatedIncident.serviceName,
        textCorpus: [
          investigation.analysis.executiveSummaryDeveloper,
          ...investigation.analysis.observedSymptoms,
        ].join(" "),
      });

      return sendSuccess(res, {
        incident: updatedIncident,
        investigation,
        matchedRunbooks,
        correlatedDeployments,
      });
    } catch (err) {
      return sendError(res, err);
    }
  });

  // POST /api/investigations/correlate — Multi-service log correlation
  router.post("/investigations/correlate", aiRateLimiter, async (req: Request, res: Response) => {
    try {
      const { title, services, context, explanationMode, incidentId } = req.body ?? {};
      if (!Array.isArray(services) || services.length === 0) {
        throw new ValidationError("Provide a non-empty services array with { serviceName, logs }.");
      }
      if (services.length > 5) {
        throw new ValidationError("A maximum of 5 services can be correlated in one request.");
      }
      const mode = validateExplanationMode(explanationMode);
      const result = await runMultiServiceCorrelation({
        title: typeof title === "string" ? title : "Multi-Service Correlation",
        services,
        context: typeof context === "string" ? context : undefined,
        explanationMode: mode,
        incidentId: typeof incidentId === "string" ? incidentId : undefined,
      });
      return sendSuccess(res, result);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // GET /api/metrics — Real metrics from stored incidents and investigations
  router.get("/metrics", (_req: Request, res: Response) => {
    return sendSuccess(res, computeIncidentMetrics());
  });

  // GET /api/runbooks & POST /api/runbooks & POST /api/runbooks/match
  router.get("/runbooks", (_req: Request, res: Response) => {
    return sendSuccess(res, { runbooks: listRunbooks() });
  });

  router.post("/runbooks", (req: Request, res: Response) => {
    try {
      const { title, services, keywords, summary, diagnosticSteps, remediationSteps, severityHint } =
        req.body ?? {};
      if (typeof title !== "string" || !title.trim()) {
        throw new ValidationError("Runbook title is required.");
      }
      const created = registerSuppliedRunbook({
        title,
        services: Array.isArray(services) ? services.map(String) : [],
        keywords: Array.isArray(keywords) ? keywords.map(String) : [],
        summary: typeof summary === "string" ? summary : "",
        diagnosticSteps: Array.isArray(diagnosticSteps) ? diagnosticSteps.map(String) : [],
        remediationSteps: Array.isArray(remediationSteps) ? remediationSteps.map(String) : [],
        severityHint:
          severityHint === "Critical" || severityHint === "High" || severityHint === "Medium" || severityHint === "Low"
            ? severityHint
            : undefined,
      });
      return sendSuccess(res, created, 201);
    } catch (err) {
      return sendError(res, err);
    }
  });

  router.post("/runbooks/match", (req: Request, res: Response) => {
    const { title, serviceName, textCorpus, limit } = req.body ?? {};
    const matches = matchRunbooks({
      title: typeof title === "string" ? title : undefined,
      serviceName: typeof serviceName === "string" ? serviceName : undefined,
      textCorpus: typeof textCorpus === "string" ? textCorpus : undefined,
      limit: typeof limit === "number" ? limit : undefined,
    });
    return sendSuccess(res, { matches });
  });

  // GET /api/deployments & POST /api/deployments
  router.get("/deployments", (req: Request, res: Response) => {
    const serviceName = typeof req.query.serviceName === "string" ? req.query.serviceName : undefined;
    return sendSuccess(res, { deployments: listDeployments(serviceName) });
  });

  router.post("/deployments", (req: Request, res: Response) => {
    try {
      const { serviceName, version, commitSha, author, summary, deployedAt } = req.body ?? {};
      if (typeof serviceName !== "string" || !serviceName.trim() || typeof version !== "string" || !version.trim()) {
        throw new ValidationError("Both serviceName and version are required to record a deployment.");
      }
      const created = recordDeployment({
        serviceName,
        version,
        commitSha: typeof commitSha === "string" ? commitSha : undefined,
        author: typeof author === "string" ? author : undefined,
        summary: typeof summary === "string" ? summary : "Deployment recorded",
        deployedAt: typeof deployedAt === "string" ? deployedAt : undefined,
      });
      return sendSuccess(res, created, 201);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // GET /api/incidents/:id
  router.get("/incidents/:id", (req: Request, res: Response) => {
    try {
      const found = getIncidentOrScenarioById(req.params.id);
      if (!found) {
        throw new NotFoundError(`Incident "${req.params.id}" not found.`);
      }
      return sendSuccess(res, found);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // POST /api/simulations/start
  router.post("/simulations/start", (req: Request, res: Response) => {
    try {
      const { scenarioId } = req.body ?? {};
      if (typeof scenarioId !== "string" || !scenarioId.trim()) {
        throw new ValidationError("Please provide a scenarioId to start a DEMO simulation.");
      }

      if (scenarioId === "healthy-baseline") {
        return sendSuccess(res, {
          id: "sim-baseline",
          scenarioId: "healthy-baseline",
          isSimulated: true,
          status: "healthy",
          services: BASE_SERVICES,
          edges: BASE_EDGES,
          timeline: [],
        });
      }

      const sim = startDemoSimulation(scenarioId.trim());
      if (!sim) {
        throw new NotFoundError(
          `Simulation scenario "${scenarioId}" not found.`,
          "SCENARIO_NOT_FOUND"
        );
      }
      return sendSuccess(res, sim, 201);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // GET /api/simulations/:id
  router.get("/simulations/:id", (req: Request, res: Response) => {
    try {
      const sim = getSimulationById(req.params.id);
      if (!sim) {
        throw new NotFoundError(`Simulation "${req.params.id}" not found in current session.`);
      }
      return sendSuccess(res, sim);
    } catch (err) {
      return sendError(res, err);
    }
  });

  // GET /api/reports/:id
  router.get("/reports/:id", (req: Request, res: Response) => {
    try {
      const record = getInvestigationById(req.params.id);
      if (!record) {
        throw new NotFoundError(
          `Report cannot be generated: investigation "${req.params.id}" was not found in this session.`
        );
      }

      const format = String(req.query.format || "json").toLowerCase();
      if (format === "md" || format === "markdown") {
        res.setHeader("Content-Type", "text/markdown; charset=utf-8");
        return res.send(buildMarkdownReport(record));
      }
      if (format === "txt" || format === "text") {
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        return res.send(buildTxtReport(record));
      }

      return sendSuccess(res, buildReportBundle(record));
    } catch (err) {
      return sendError(res, err);
    }
  });

  // Unknown API route handler
  router.use((req: Request, res: Response) => {
    return sendError(res, new NotFoundError(`API endpoint ${req.method} ${req.originalUrl} not found.`));
  });

  return router;
}
