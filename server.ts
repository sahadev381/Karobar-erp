import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { DecodedIdToken } from 'firebase-admin/auth';

const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = process.cwd();
const IS_PROD = process.env.NODE_ENV === 'production';

interface FirebaseAppletConfig {
  projectId?: string;
}

function readFirebaseProjectId(): string | undefined {
  try {
    const raw = fs.readFileSync(path.join(ROOT_DIR, 'firebase-applet-config.json'), 'utf8');
    const parsed = JSON.parse(raw) as FirebaseAppletConfig;
    return typeof parsed.projectId === 'string' && parsed.projectId.trim()
      ? parsed.projectId.trim()
      : undefined;
  } catch {
    return undefined;
  }
}

const firebaseProjectId = readFirebaseProjectId();
const adminApp = getApps().length
  ? getApp()
  : initializeApp(firebaseProjectId ? { projectId: firebaseProjectId } : {});
const adminAuth = getAuth(adminApp);

interface AuthenticatedRequest extends Request {
  authUser?: DecodedIdToken;
}

interface SmsGatewayConfig {
  sparrowToken: string;
  sparrowFrom: string;
  twilioAccountSid: string;
  twilioAuthToken: string;
  twilioFrom: string;
}

function readSmsConfig(): SmsGatewayConfig {
  return {
    sparrowToken: (process.env.SPARROW_SMS_TOKEN || '').trim(),
    sparrowFrom: (process.env.SPARROW_SMS_FROM || 'TheAlert').trim(),
    twilioAccountSid: (process.env.TWILIO_ACCOUNT_SID || '').trim(),
    twilioAuthToken: (process.env.TWILIO_AUTH_TOKEN || '').trim(),
    twilioFrom: (process.env.TWILIO_FROM_NUMBER || '').trim(),
  };
}

function getGatewayStatus() {
  const cfg = readSmsConfig();
  const sparrowConfigured = Boolean(cfg.sparrowToken);
  const twilioConfigured = Boolean(
    cfg.twilioAccountSid && cfg.twilioAuthToken && cfg.twilioFrom
  );
  const defaultProvider: 'sparrow' | 'twilio' | 'none' = sparrowConfigured
    ? 'sparrow'
    : twilioConfigured
      ? 'twilio'
      : 'none';
  return {
    sparrowConfigured,
    twilioConfigured,
    sparrowIdentity: sparrowConfigured ? cfg.sparrowFrom : '',
    twilioFrom: twilioConfigured ? cfg.twilioFrom : '',
    defaultProvider,
  };
}

// Per-UID sliding window rate limit: max 60 SMS attempts per minute
const rateBuckets = new Map<string, number[]>();
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_SMS = 60;

function consumeRateLimit(uid: string, count: number): boolean {
  const now = Date.now();
  const existing = (rateBuckets.get(uid) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (existing.length + count > RATE_MAX_SMS) {
    rateBuckets.set(uid, existing);
    return false;
  }
  for (let i = 0; i < count; i++) {
    existing.push(now);
  }
  rateBuckets.set(uid, existing);
  return true;
}

async function requireVerifiedAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Authorization Bearer token.' });
    return;
  }
  const idToken = header.slice(7).trim();
  if (!idToken) {
    res.status(401).json({ error: 'Empty Bearer token.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    if (!decoded.email_verified) {
      res.status(403).json({ error: 'Verified email is required to send SMS reminders.' });
      return;
    }
    req.authUser = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

function sanitizeSmsText(raw: string): string {
  // Strip unsafe ASCII control characters while preserving newlines and Unicode (Devanagari)
  return raw.replace(/[\u0000-\u0009\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
}

function normalizeForSparrow(phone: string): string | null {
  const digits = phone.replace(/[^\d]/g, '');
  if (digits.length === 10 && /^9[678]\d{8}$/.test(digits)) {
    return digits;
  }
  if (digits.length === 13 && digits.startsWith('977') && /^9[678]\d{8}$/.test(digits.slice(3))) {
    return digits.slice(3);
  }
  return null;
}

function normalizeForTwilio(phone: string): string | null {
  const trimmed = phone.trim();
  const digits = trimmed.replace(/[^\d]/g, '');
  if (digits.length === 10 && /^9[678]\d{8}$/.test(digits)) {
    return `+977${digits}`;
  }
  if (digits.length === 13 && digits.startsWith('977') && /^9[678]\d{8}$/.test(digits.slice(3))) {
    return `+${digits}`;
  }
  if (trimmed.startsWith('+') && digits.length >= 8 && digits.length <= 15) {
    return `+${digits}`;
  }
  return null;
}

type RequestedProvider = 'sparrow' | 'twilio' | 'auto';

interface RecipientInput {
  customerId: string;
  customerName: string;
  phone: string;
  message: string;
  amountDue: number;
}

interface DeliveryResult {
  customerId: string;
  phone: string;
  provider: 'sparrow' | 'twilio' | 'none';
  status: 'sent' | 'failed' | 'unconfigured';
  providerRef: string;
  error: string;
}

async function sendViaSparrow(
  cfg: SmsGatewayConfig,
  toNepal10: string,
  text: string
): Promise<{ ok: boolean; ref: string; error: string }> {
  const body = new URLSearchParams({
    token: cfg.sparrowToken,
    from: cfg.sparrowFrom,
    to: toNepal10,
    text,
  });
  const response = await fetch('https://api.sparrowsms.com/v2/sms/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(10_000),
  });
  const rawText = await response.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    // Non-JSON response
  }
  const code = Number(parsed.response_code);
  if (response.ok && (Number.isNaN(code) || code === 200)) {
    const refVal = parsed.count !== undefined ? `sparrow_${String(parsed.count)}` : 'sparrow_ok';
    return { ok: true, ref: refVal.slice(0, 80), error: '' };
  }
  const msg =
    typeof parsed.response === 'string' && parsed.response.trim()
      ? parsed.response.trim()
      : `SparrowSMS HTTP ${response.status}`;
  return { ok: false, ref: '', error: msg.slice(0, 180) };
}

async function sendViaTwilio(
  cfg: SmsGatewayConfig,
  toE164: string,
  text: string
): Promise<{ ok: boolean; ref: string; error: string }> {
  if (!/^AC[a-zA-Z0-9]{20,40}$/.test(cfg.twilioAccountSid)) {
    return { ok: false, ref: '', error: 'Invalid TWILIO_ACCOUNT_SID format.' };
  }
  const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
    cfg.twilioAccountSid
  )}/Messages.json`;
  const authHeader = `Basic ${Buffer.from(
    `${cfg.twilioAccountSid}:${cfg.twilioAuthToken}`
  ).toString('base64')}`;
  const body = new URLSearchParams({
    To: toE164,
    From: cfg.twilioFrom,
    Body: text,
  });
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
    signal: AbortSignal.timeout(10_000),
  });
  const rawText = await response.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    // Non-JSON response
  }
  if (response.ok) {
    const sid = typeof parsed.sid === 'string' ? parsed.sid : 'twilio_ok';
    return { ok: true, ref: sid.slice(0, 80), error: '' };
  }
  const errMsg =
    typeof parsed.message === 'string' && parsed.message.trim()
      ? parsed.message.trim()
      : `Twilio HTTP ${response.status}`;
  return { ok: false, ref: '', error: errMsg.slice(0, 180) };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/sms/status', requireVerifiedAuth, (_req: AuthenticatedRequest, res: Response) => {
    res.json(getGatewayStatus());
  });

  app.post(
    '/api/sms/send',
    requireVerifiedAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const uid = req.authUser?.uid || '';
      const payload = req.body as {
        provider?: unknown;
        recipients?: unknown;
      };

      const requestedProvider: RequestedProvider =
        payload?.provider === 'sparrow' ||
        payload?.provider === 'twilio' ||
        payload?.provider === 'auto'
          ? payload.provider
          : 'auto';

      if (!Array.isArray(payload?.recipients) || payload.recipients.length === 0) {
        res.status(400).json({ error: 'Provide at least one recipient.' });
        return;
      }
      if (payload.recipients.length > 25) {
        res.status(400).json({ error: 'Maximum 25 SMS recipients per batch request.' });
        return;
      }

      if (!consumeRateLimit(uid, payload.recipients.length)) {
        res.status(429).json({
          error: 'Rate limit reached (max 60 SMS per minute). Please try again shortly.',
        });
        return;
      }

      const cfg = readSmsConfig();
      const status = getGatewayStatus();
      const resolvedProvider: 'sparrow' | 'twilio' | 'none' =
        requestedProvider === 'sparrow'
          ? status.sparrowConfigured
            ? 'sparrow'
            : 'none'
          : requestedProvider === 'twilio'
            ? status.twilioConfigured
              ? 'twilio'
              : 'none'
            : status.defaultProvider;

      const sanitizedList: RecipientInput[] = [];
      for (const rawItem of payload.recipients) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        const item = rawItem as Record<string, unknown>;
        const customerId =
          typeof item.customerId === 'string' ? item.customerId.slice(0, 128) : '';
        const customerName =
          typeof item.customerName === 'string' ? item.customerName.slice(0, 100) : '';
        const phone = typeof item.phone === 'string' ? item.phone.trim().slice(0, 30) : '';
        const message =
          typeof item.message === 'string' ? sanitizeSmsText(item.message).slice(0, 480) : '';
        const amountDue =
          typeof item.amountDue === 'number' && Number.isFinite(item.amountDue)
            ? Math.max(0, item.amountDue)
            : 0;
        sanitizedList.push({ customerId, customerName, phone, message, amountDue });
      }

      const results: DeliveryResult[] = [];

      if (resolvedProvider === 'none') {
        const missingMsg =
          requestedProvider === 'sparrow'
            ? 'SparrowSMS is not configured. Set SPARROW_SMS_TOKEN (and SPARROW_SMS_FROM) in server Secrets.'
            : requestedProvider === 'twilio'
              ? 'Twilio is not configured. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER in server Secrets.'
              : 'No SMS gateway configured. Add SparrowSMS or Twilio credentials in Settings -> Secrets.';
        for (const r of sanitizedList) {
          results.push({
            customerId: r.customerId,
            phone: r.phone,
            provider: 'none',
            status: 'unconfigured',
            providerRef: '',
            error: missingMsg,
          });
        }
        res.status(200).json({
          provider: 'none',
          configured: false,
          sentCount: 0,
          failedCount: 0,
          unconfiguredCount: results.length,
          results,
        });
        return;
      }

      for (const r of sanitizedList) {
        if (!r.message) {
          results.push({
            customerId: r.customerId,
            phone: r.phone,
            provider: resolvedProvider,
            status: 'failed',
            providerRef: '',
            error: 'SMS message body is empty.',
          });
          continue;
        }
        try {
          if (resolvedProvider === 'sparrow') {
            const to10 = normalizeForSparrow(r.phone);
            if (!to10) {
              results.push({
                customerId: r.customerId,
                phone: r.phone,
                provider: 'sparrow',
                status: 'failed',
                providerRef: '',
                error: 'SparrowSMS requires a valid 10-digit Nepal mobile number (98/97/96...).',
              });
              continue;
            }
            const out = await sendViaSparrow(cfg, to10, r.message);
            results.push({
              customerId: r.customerId,
              phone: to10,
              provider: 'sparrow',
              status: out.ok ? 'sent' : 'failed',
              providerRef: out.ref,
              error: out.error,
            });
          } else {
            const toE164 = normalizeForTwilio(r.phone);
            if (!toE164) {
              results.push({
                customerId: r.customerId,
                phone: r.phone,
                provider: 'twilio',
                status: 'failed',
                providerRef: '',
                error: 'Invalid phone format for Twilio (use 10-digit Nepal or +country code).',
              });
              continue;
            }
            const out = await sendViaTwilio(cfg, toE164, r.message);
            results.push({
              customerId: r.customerId,
              phone: toE164,
              provider: 'twilio',
              status: out.ok ? 'sent' : 'failed',
              providerRef: out.ref,
              error: out.error,
            });
          }
        } catch (err) {
          const msg =
            err instanceof Error && err.name === 'TimeoutError'
              ? 'SMS gateway request timed out.'
              : 'Network error reaching SMS gateway.';
          results.push({
            customerId: r.customerId,
            phone: r.phone,
            provider: resolvedProvider,
            status: 'failed',
            providerRef: '',
            error: msg,
          });
        }
      }

      const sentCount = results.filter((x) => x.status === 'sent').length;
      const failedCount = results.filter((x) => x.status === 'failed').length;
      res.status(200).json({
        provider: resolvedProvider,
        configured: true,
        sentCount,
        failedCount,
        unconfiguredCount: 0,
        results,
      });
    }
  );

  // Unknown API routes return clean JSON 404
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      plugins: [
        {
          name: 'disable-vite-client-ws',
          enforce: 'post',
          transform(code: string, id: string) {
            const cleanId = id.split('?')[0].replace(/\\/g, '/');
            if (cleanId.endsWith('/vite/dist/client/client.mjs')) {
              const startMarker = 'const transport = normalizeModuleRunnerTransport(';
              const endMarker = 'let willUnload = false;';
              const startIdx = code.indexOf(startMarker);
              const endIdx = code.indexOf(endMarker);
              if (startIdx !== -1 && endIdx > startIdx) {
                return {
                  code:
                    code.slice(0, startIdx) +
                    'const transport = { async connect() {}, async disconnect() {}, async send() {}, async invoke() {} };\n' +
                    code.slice(endIdx),
                  map: null,
                };
              }
            }
            return null;
          },
        },
      ],
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LedgerSheet server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
