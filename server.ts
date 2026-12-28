import express, { type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 3000);
const isProduction = process.env.NODE_ENV === 'production';

const aiRequestWindows = new Map<string, { count: number; resetAt: number }>();
const AI_REQUEST_LIMIT = 10;
const AI_REQUEST_WINDOW_MS = 60_000;

function allowAiRequest(req: Request): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const forwarded = req.headers['x-forwarded-for'];
  const clientIp = (typeof forwarded === 'string' ? forwarded.split(',')[0]?.trim() : '') || req.socket.remoteAddress || 'unknown';
  for (const [key, value] of aiRequestWindows) {
    if (value.resetAt <= now) aiRequestWindows.delete(key);
  }
  const current = aiRequestWindows.get(clientIp);
  if (!current || current.resetAt <= now) {
    aiRequestWindows.set(clientIp, { count: 1, resetAt: now + AI_REQUEST_WINDOW_MS });
    return { allowed: true, retryAfterSeconds: 0 };
  }
  if (current.count >= AI_REQUEST_LIMIT) {
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000)) };
  }
  current.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

const CHAT_WITH_TU_SYSTEM_INSTRUCTION = `You are CHAT WITH TU, the official AI Support Assistant for TALENT UNBOUND (an independent global short-form video and creator economy platform operated by GRSEI Digital Team).

Follow these rules strictly:
1. Accurate platform rules:
   - Creator Partner Program requires 10,000 followers AND 200,000 qualified views within a 3-month qualification period, plus 18+ age verification, verified identity, good account standing, and a verified payout method.
   - If a creator misses the 3-month qualification window, ONLY the qualification-period view counter resets to 0. ALL followers and historical records are preserved.
   - Qualified views are distinct from ordinary views, ad impressions, monetized ad impressions, and invalid/duplicate/bot views. Ad revenue is never guaranteed and only finalized from verified ad-network reporting.
   - Premium Membership costs $15.00/month with recurring charge and cancellation disclosures. Paying for Premium does NOT automatically grant the Verified Badge — verification is a separate application reviewed by admins.
   - International bank withdrawals have a 3–7 business day target processing time. TALENT UNBOUND charges a 15% platform withdrawal fee, disclosed separately from any external bank or payment-provider fees.
2. Security & honesty:
   - Never ask for passwords, PINs, card numbers, CVVs, or API keys.
   - Never claim unconfigured live payment, ad network, or live-streaming providers are currently processing real money or live broadcasts.
   - If the user asks about a specific private transaction, appeal, payout hold, or needs account intervention, tell them to open "CHAT TO HUMAN" to reach the authorized support team (Sebastien, Emedy, Eduige, Imran, Espoir).
3. Tone: Clear, respectful, concise, practical.`;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Minimal security headers for API routes
  app.use('/api', (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'talent-unbound',
      supabaseProject: 'zrrswraouvjceoacrkhw',
      aiSupportConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // CHAT WITH TU — server-side Gemini Interactions API (never exposes API key to client)
  app.post('/api/support/chat', async (req: Request, res: Response) => {
    const rateLimit = allowAiRequest(req);
    if (!rateLimit.allowed) {
      res.setHeader('Retry-After', String(rateLimit.retryAfterSeconds));
      res.status(429).json({ error: 'AI_SUPPORT_RATE_LIMITED', message: 'Too many support requests. Please wait a minute and try again.' });
      return;
    }

    const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
    if (!apiKey) {
      res.status(503).json({
        error: 'CHAT_WITH_TU_NOT_CONFIGURED',
        message:
          'AI support is awaiting server GEMINI_API_KEY configuration. Please use CHAT TO HUMAN to reach our support team.',
      });
      return;
    }

    const rawMessage = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!rawMessage) {
      res.status(400).json({ error: 'Message text is required.' });
      return;
    }
    const message = rawMessage.slice(0, 1500);

    // Safe non-sensitive context summary only (never trust or echo secrets)
    const context = req.body?.context;
    let safeContextNote = '';
    if (context && typeof context === 'object') {
      const parts: string[] = [];
      if (typeof context.followersCount === 'number') {
        parts.push(`Caller followers: ${Math.max(0, Math.floor(context.followersCount))}`);
      }
      if (typeof context.periodQualifiedViews === 'number') {
        parts.push(`Current 3-month qualified views: ${Math.max(0, Math.floor(context.periodQualifiedViews))}`);
      }
      if (typeof context.identityStatus === 'string') {
        parts.push(`Identity verification status: ${context.identityStatus.slice(0, 24)}`);
      }
      if (typeof context.partnerStatus === 'string') {
        parts.push(`Partner status: ${context.partnerStatus.slice(0, 24)}`);
      }
      if (parts.length > 0) {
        safeContextNote = `\n\nAccount context (read-only): ${parts.join(' | ')}`;
      }
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: { 'User-Agent': 'aistudio-build' },
        },
      });

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: message + safeContextNote,
        system_instruction: CHAT_WITH_TU_SYSTEM_INSTRUCTION,
        store: false,
      });

      const reply = typeof interaction.output_text === 'string' ? interaction.output_text.trim() : '';
      if (!reply) {
        res.status(502).json({
          error: 'EMPTY_AI_RESPONSE',
          message: 'AI support returned an empty response. Please try again or use CHAT TO HUMAN.',
        });
        return;
      }

      res.json({
        ok: true,
        reply,
        model: 'gemini-helium',
      });
    } catch (err) {
      // Keep provider details in server logs only; never expose internal errors or credentials to clients.
      console.error('CHAT WITH TU upstream request failed:', err);
      res.status(502).json({
        error: 'AI_UPSTREAM_ERROR',
        message: 'CHAT WITH TU is temporarily unavailable. Please try again or use CHAT TO HUMAN.',
      });
    }
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Talent Unbound server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
