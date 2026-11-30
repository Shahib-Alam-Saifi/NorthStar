import "dotenv/config";
import express, { Express, NextFunction, Request, Response } from "express";
import path from "path";
import { fileURLToPath, pathToFileURL } from "url";
import { createApiRouter } from "./server/routes/api.js";
import { createWebhookRouter } from "./server/routes/webhookRouter.js";
import { PayloadTooLargeError, ValidationError, sendError } from "./server/utils/errors.js";
import { startEscalationScheduler } from "./server/services/escalationPolicyService.js";
import { initializeStorage } from "./server/services/storageService.js";


const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === "production";

export async function createExpressApp(options?: { attachFrontend?: boolean }): Promise<Express> {
  const attachFrontend = options?.attachFrontend ?? true;
  initializeStorage();
  const app = express();

  app.disable("x-powered-by");
  // Only trust forwarded client IP headers when deployment explicitly confirms
  // there is a trusted reverse proxy in front of this process.
  app.set("trust proxy", process.env.TRUST_PROXY === "true" || Boolean(process.env.VERCEL) ? 1 : false);

  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:; object-src 'none'; frame-ancestors 'none'"
    );
    next();
  });

  // Parse JSON requests cleanly (skip multipart streams and webhook raw-body streams)
  app.use((req, res, next) => {
    const contentType = String(req.headers["content-type"] || "").toLowerCase();
    if (contentType.includes("multipart/form-data") || req.path.startsWith("/api/webhooks")) {
      return next();
    }
    return express.json({ limit: "320kb" })(req, res, next);
  });

  // Handle malformed JSON / oversized body errors from body-parser safely
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (!err) return next();
    if (req.path.startsWith("/api")) {
      const e = err as { type?: string; status?: number; message?: string };
      if (e?.type === "entity.too.large" || e?.status === 413) {
        return sendError(
          res,
          new PayloadTooLargeError("Request payload exceeds the 320KB limit.")
        );
      }
      if (err instanceof SyntaxError || e?.type === "entity.parse.failed") {
        return sendError(
          res,
          new ValidationError("Malformed JSON request body.", "MALFORMED_JSON")
        );
      }
      return sendError(res, err);
    }
    return next(err);
  });

  // API responses can contain investigation data; never let browsers or shared
  // intermediaries cache them.
  app.use("/api", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store, max-age=0");
    res.setHeader("Pragma", "no-cache");
    next();
  });

  // Mount NORTHSTAR webhook ingestion & API routes
  app.use("/api/webhooks", createWebhookRouter());
  app.use("/api", createApiRouter());

  if (!process.env.WEBHOOK_SECRET) {
    if (isProduction) {
      console.error("[NORTHSTAR] WEBHOOK_SECRET is not set in production. Webhook endpoints are fail-closed (401).");
    } else {
      console.warn("[NORTHSTAR] WEBHOOK_SECRET is not set. Webhook endpoints accept unauthenticated requests in dev mode.");
    }
  }

  if (attachFrontend) {
    if (!isProduction) {
      const { createServer: createViteServer } = await import("vite");
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: "spa",
      });
      app.use(vite.middlewares);
    } else {
      const distPath = path.resolve(__dirname, "dist");
      app.use(express.static(distPath));
      app.get("*", (_req, res) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  return app;
}

async function startServer() {
  const app = await createExpressApp({ attachFrontend: true });
  startEscalationScheduler();

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`NORTHSTAR server running on http://0.0.0.0:${PORT}`);
  });
}

const isDirectEntry =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirectEntry && !process.env.VERCEL) {
  void startServer();
}
