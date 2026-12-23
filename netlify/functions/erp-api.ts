import type { Config } from "@netlify/functions";
import { createRemoteJWKSet, jwtVerify } from "jose";
import firebaseConfig from "../../firebase-applet-config.json";
import { runOp } from "./erp-ops.js";

const JWKS = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com")
);

const JSON_HEADERS = { "content-type": "application/json" };

function jsonError(status: number, message: string): Response {
  return new Response(JSON.stringify({ error: message }), { status, headers: JSON_HEADERS });
}

async function verifyIdToken(request: Request): Promise<string | null> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, JWKS, {
      issuer: `https://securetoken.google.com/${firebaseConfig.projectId}`,
      audience: firebaseConfig.projectId,
    });
    return typeof payload.sub === "string" && payload.sub ? payload.sub : null;
  } catch {
    return null;
  }
}

export default async (req: Request): Promise<Response> => {
  if (req.method !== "POST") {
    return jsonError(405, "Method not allowed");
  }

  const uid = await verifyIdToken(req);
  if (!uid) {
    return jsonError(401, "Unauthorized");
  }

  let body: { op?: unknown; args?: unknown };
  try {
    body = (await req.json()) as { op?: unknown; args?: unknown };
  } catch {
    return jsonError(400, "Invalid JSON body");
  }

  if (typeof body.op !== "string" || !body.op) {
    return jsonError(400, "Missing operation");
  }
  const args = (body.args ?? {}) as Record<string, unknown>;

  try {
    const result = await runOp(uid, body.op, args);
    return new Response(JSON.stringify(result ?? null), { status: 200, headers: JSON_HEADERS });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Operation failed";
    console.error(`erp op ${body.op} failed for ${uid}:`, err);
    return jsonError(500, message);
  }
};

export const config: Config = {
  path: "/api/erp",
};
