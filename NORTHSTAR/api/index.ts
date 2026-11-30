import type { IncomingMessage, ServerResponse } from "node:http";
import type { Express } from "express";
import { createExpressApp } from "../server.js";

let appPromise: Promise<Express> | null = null;

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (!appPromise) {
    appPromise = createExpressApp({ attachFrontend: false });
  }
  const app = await appPromise;
  return app(req, res);
}
