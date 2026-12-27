import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initializeApp as initAdminApp, getApps } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Zero-dependency .env loader (only sets keys not already present in process.env)
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

const VALID_THINKING_LEVELS = new Set(['MINIMAL', 'LOW', 'MEDIUM', 'HIGH', 'XHIGH']);
const DEFAULT_GEMINI_MODEL = (process.env.GEMINI_MODEL || 'gemini-helium').trim() || 'gemini-helium';
const envThinking = String(process.env.GEMINI_THINKING_LEVEL || '').trim().toUpperCase();
const DEFAULT_GEMINI_THINKING = VALID_THINKING_LEVELS.has(envThinking) ? envThinking : 'MEDIUM';

const configPath = path.join(__dirname, 'firebase-applet-config.json');
const firebaseConfig = fs.existsSync(configPath)
  ? JSON.parse(fs.readFileSync(configPath, 'utf8'))
  : {};

const adminApp =
  getApps().length > 0
    ? getApps()[0]
    : initAdminApp(firebaseConfig.projectId ? { projectId: firebaseConfig.projectId } : undefined);
const adminAuth = getAdminAuth(adminApp);
// Keep named Firestore Enterprise DB initialized for any future server-side writes/checks
const _adminDb = firebaseConfig.firestoreDatabaseId
  ? getAdminFirestore(adminApp, firebaseConfig.firestoreDatabaseId)
  : null;
void _adminDb;

const app = express();
app.use(express.json({ limit: '8mb' }));

const AXIS_IDS = [
  'empathy',
  'boundaries',
  'trust',
  'stability',
  'entrepreneurial',
  'organizational',
  'monetization',
  'execution',
  'logic',
  'clockSpeed',
  'compression',
  'critical',
  'metacognition',
  'emotionLabeling',
  'biasAwareness',
  'learningLoop',
];

const DOMAIN_AXES = {
  relationships: ['empathy', 'boundaries', 'trust', 'stability'],
  business: ['entrepreneurial', 'organizational', 'monetization', 'execution'],
  cognition: ['logic', 'clockSpeed', 'compression', 'critical'],
  introspection: ['metacognition', 'emotionLabeling', 'biasAwareness', 'learningLoop'],
};

function clampScore(v, fallback = 50) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function clampGap(v, fallback = 0) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(-100, Math.min(100, Math.round(n)));
}

function extractJson(text) {
  const cleaned = String(text || '').trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : cleaned;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('Model response did not contain valid JSON object.');
  }
  return JSON.parse(candidate.slice(start, end + 1));
}

async function callGemini({
  apiKey,
  model,
  prompt,
  attachments = [],
  jsonMode = false,
  thinkingLevel = DEFAULT_GEMINI_THINKING,
}) {
  const parts = [{ text: prompt }];
  for (const att of attachments.slice(0, 4)) {
    if (!att?.base64Data || !att?.mimeType) continue;
    parts.push({
      inline_data: {
        mime_type: att.mimeType,
        data: att.base64Data,
      },
    });
  }
  const generationConfig = {
    temperature: 0.25,
    ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
  };
  const level = String(thinkingLevel || '').trim().toUpperCase();
  // Never pass thinkingBudget on Gemini 4/Helium (400 INVALID_ARGUMENT), and omit thinkingLevel on legacy gemini-2.5 models.
  if (VALID_THINKING_LEVELS.has(level) && !/^gemini-2\.5/i.test(model)) {
    generationConfig.thinkingConfig = { thinkingLevel: level };
  }
  const body = {
    contents: [{ role: 'user', parts }],
    generationConfig,
  };
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini API HTTP ${res.status}: ${errText.slice(0, 240)}`);
  }
  const data = await res.json();
  return data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
}

async function callOpenAI({ apiKey, model, prompt, jsonMode = false }) {
  const body = {
    model,
    temperature: 0.25,
    ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
    messages: [{ role: 'user', content: prompt }],
  };
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`OpenAI API HTTP ${res.status}: ${errText.slice(0, 240)}`);
  }
  const data = await res.json();
  return data?.choices?.[0]?.message?.content || '';
}

async function callAnthropic({ apiKey, model, prompt }) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: 2600,
      temperature: 0.25,
      messages: [{ role: 'user', content: prompt }],
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Anthropic API HTTP ${res.status}: ${errText.slice(0, 240)}`);
  }
  const data = await res.json();
  return Array.isArray(data?.content) ? data.content.map((c) => c.text || '').join('') : '';
}

async function invokeProvider({ provider, apiKey, model, prompt, attachments, jsonMode, thinkingLevel }) {
  if (provider === 'openai') return callOpenAI({ apiKey, model, prompt, jsonMode });
  if (provider === 'anthropic') return callAnthropic({ apiKey, model, prompt });
  return callGemini({ apiKey, model, prompt, attachments, jsonMode, thinkingLevel });
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    defaultGeminiModel: DEFAULT_GEMINI_MODEL,
    defaultThinkingLevel: DEFAULT_GEMINI_THINKING,
    hasServerGeminiKey: Boolean(process.env.GEMINI_API_KEY),
    hasServerOpenAIKey: Boolean(process.env.OPENAI_API_KEY),
    hasServerAnthropicKey: Boolean(process.env.ANTHROPIC_API_KEY),
  });
});

app.post('/api/analyze', async (req, res) => {
  try {
    const authHeader = String(req.headers.authorization || '');
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authentication required. Please sign in with Google.' });
    }
    const idToken = authHeader.slice(7).trim();
    if (!idToken) {
      return res.status(401).json({ error: 'Missing authentication token.' });
    }
    try {
      await adminAuth.verifyIdToken(idToken);
    } catch {
      return res.status(401).json({ error: 'Invalid or expired sign-in token.' });
    }

    const {
      answers = {},
      freeNotes = '',
      anonymizedChunks = '',
      stats = {},
      attachments = [],
      sourcesSummary = [],
      provider = 'gemini',
      model: requestedModel = '',
      thinkingLevel: requestedThinking = '',
      userApiKey = '',
      locale = 'ja',
    } = req.body || {};

    const cleanProvider = ['gemini', 'openai', 'anthropic'].includes(provider) ? provider : 'gemini';
    const rawThinking = String(requestedThinking || '').trim().toUpperCase();
    const cleanThinkingLevel = VALID_THINKING_LEVELS.has(rawThinking)
      ? rawThinking
      : DEFAULT_GEMINI_THINKING;
    const envKeyMap = {
      gemini: process.env.GEMINI_API_KEY || '',
      openai: process.env.OPENAI_API_KEY || '',
      anthropic: process.env.ANTHROPIC_API_KEY || '',
    };
    const apiKey = String(userApiKey || '').trim() || envKeyMap[cleanProvider];
    if (!apiKey) {
      return res.status(400).json({
        error:
          locale === 'ja'
            ? `${cleanProvider} の API キーが未設定です。右の設定パネルにキーを入力するか、「ローカル簡易試算」で試してください。`
            : `No API key configured for ${cleanProvider}. Add your key in Settings or use Local Preview.`,
      });
    }

    const defaultModels = {
      gemini: { fast: DEFAULT_GEMINI_MODEL, main: DEFAULT_GEMINI_MODEL },
      openai: { fast: 'gpt-4o-mini', main: 'gpt-4o-mini' },
      anthropic: { fast: 'claude-3-5-haiku-latest', main: 'claude-3-5-sonnet-latest' },
    };
    const mainModel = String(requestedModel || '').trim() || defaultModels[cleanProvider].main;
    const fastModel = defaultModels[cleanProvider].fast;

    // Validate attachment payload size (ephemeral only — never stored or logged)
    const safeAttachments = Array.isArray(attachments) ? attachments.slice(0, 4) : [];
    let totalBytes = 0;
    for (const att of safeAttachments) {
      totalBytes += typeof att?.base64Data === 'string' ? att.base64Data.length : 0;
    }
    if (totalBytes > 5_500_000) {
      return res.status(413).json({
        error:
          locale === 'ja'
            ? '添付データが大きすぎます（合計 4MB 目安以下にしてください）。'
            : 'Attachments exceed the 4MB ephemeral limit.',
      });
    }

    // Stage 1: Cost-control compression for long anonymized logs
    let evidenceText = String(anonymizedChunks || '').slice(0, 30000);
    if (evidenceText.length > 6000) {
      const summaryPrompt = `Summarize the behavioral patterns of speaker "ME" / "自分" from the following anonymized excerpts.
Preserve concrete evidence related to:
1) Relationships (listening, boundaries, trust, conflict stability)
2) Business (0-to-1 founder mindset, 1-to-10 org mindset, monetization, execution)
3) Cognition (logic structure, response speed, compression/synthesis, multi-perspective)
4) Introspection (metacognition, emotion naming, bias awareness, learning loop)
Output plain bullet points under 1800 characters. Do not fabricate names or PII.

EXCERPTS:
${evidenceText}`;
      try {
        evidenceText = await invokeProvider({
          provider: cleanProvider,
          apiKey,
          model: fastModel,
          prompt: summaryPrompt,
          attachments: [],
          jsonMode: false,
          thinkingLevel: 'MINIMAL',
        });
      } catch {
        // Fallback to truncated text if fast compression fails
        evidenceText = evidenceText.slice(0, 6000);
      }
    }

    // Stage 2: Strict 16-axis parameterization
    const langInstr = locale === 'ja' ? 'Japanese (concise, concrete, honest, no fluff)' : 'English (concise, concrete, honest)';
    const scorePrompt = `You are a rigorous behavioral psychologist and executive coach.
Analyze the user across 4 domains and 16 fixed axes using BOTH their self-rated questionnaire answers (1..5 scale) AND objective anonymized behavioral text/statistics/attachments.
Write all textual fields (title, evidence, summary, strengths, blindSpots, nextActions) in ${langInstr}.

Questionnaire answers (JSON):
${JSON.stringify(answers)}

Free reflection notes:
${String(freeNotes || '').slice(0, 3000)}

Behavioral text stats (computed locally, raw files discarded):
${JSON.stringify(stats)}

Anonymized excerpts / summary:
${evidenceText.slice(0, 8000)}

Return ONLY a valid JSON object matching this exact schema:
{
  "title": "short snapshot label <= 60 chars",
  "axes": {
    "empathy": { "self": 0-100, "observed": 0-100, "combined": 0-100, "gap": -100..100, "evidence": "short reason <= 180 chars" },
    "boundaries": { ... },
    "trust": { ... },
    "stability": { ... },
    "entrepreneurial": { ... },
    "organizational": { ... },
    "monetization": { ... },
    "execution": { ... },
    "logic": { ... },
    "clockSpeed": { ... },
    "compression": { ... },
    "critical": { ... },
    "metacognition": { ... },
    "emotionLabeling": { ... },
    "biasAwareness": { ... },
    "learningLoop": { ... }
  },
  "insights": {
    "summary": "2-3 sentence synthesis",
    "strengths": ["up to 3 short items"],
    "blindSpots": ["up to 3 short items highlighting self vs observed gaps"],
    "nextActions": ["up to 3 concrete actions"]
  }
}

Rules:
- All 16 axis keys must be present.
- gap = observed - self.
- If no behavioral text/attachment was provided, keep observed close to self and note that explicitly in evidence.`;

    const rawOutput = await invokeProvider({
      provider: cleanProvider,
      apiKey,
      model: mainModel,
      prompt: scorePrompt,
      attachments: safeAttachments,
      jsonMode: true,
      thinkingLevel: cleanThinkingLevel,
    });

    const parsed = extractJson(rawOutput);
    const cleanAxes = {};
    for (const id of AXIS_IDS) {
      const a = parsed?.axes?.[id] || {};
      const self = clampScore(a.self, 50);
      const observed = clampScore(a.observed, self);
      const combined = clampScore(a.combined, Math.round(self * 0.45 + observed * 0.55));
      cleanAxes[id] = {
        self,
        observed,
        combined,
        gap: clampGap(observed - self),
        evidence: String(a.evidence || '').slice(0, 260),
      };
    }

    const domainScores = {};
    const selfDomainScores = {};
    for (const [dom, ids] of Object.entries(DOMAIN_AXES)) {
      domainScores[dom] = Math.round(ids.reduce((s, id) => s + cleanAxes[id].combined, 0) / ids.length);
      selfDomainScores[dom] = Math.round(ids.reduce((s, id) => s + cleanAxes[id].self, 0) / ids.length);
    }

    const rawInsights = parsed?.insights || {};
    const cleanList = (arr) =>
      Array.isArray(arr) ? arr.slice(0, 4).map((x) => String(x).slice(0, 220)) : [];

    const modelLabel =
      cleanProvider === 'gemini' && !/^gemini-2\.5/i.test(mainModel)
        ? `${mainModel} (${cleanThinkingLevel})`.slice(0, 80)
        : mainModel.slice(0, 80);

    // Raw text & attachments are intentionally discarded right after returning the result
    return res.json({
      title: String(parsed?.title || (locale === 'ja' ? 'AI 分析スナップショット' : 'AI Assessment Snapshot')).slice(0, 110),
      mode: 'ai',
      provider: cleanProvider,
      model: modelLabel,
      sourcesSummary: Array.isArray(sourcesSummary)
        ? sourcesSummary.slice(0, 10).map((s) => String(s).slice(0, 80))
        : [],
      domainScores,
      selfDomainScores,
      axes: cleanAxes,
      insights: {
        summary: String(rawInsights.summary || '').slice(0, 600),
        strengths: cleanList(rawInsights.strengths),
        blindSpots: cleanList(rawInsights.blindSpots),
        nextActions: cleanList(rawInsights.nextActions),
      },
      anonymizationStats: {
        messagesAnalyzed: Math.max(0, Math.round(Number(stats?.messagesAnalyzed) || 0)),
        redactedItems: Math.max(0, Math.round(Number(stats?.redactedItems) || 0)),
        sourcesCount: Array.isArray(sourcesSummary) ? Math.min(20, sourcesSummary.length) : 0,
      },
    });
  } catch (err) {
    console.error('Analyze error:', err instanceof Error ? err.message : String(err));
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Unexpected analysis error',
    });
  }
});

// Serve built static assets
const distDir = path.join(__dirname, 'dist');
app.use(express.static(distDir));
app.get('/{*splat}', (_req, res) => {
  res.sendFile(path.join(distDir, 'index.html'));
});

const port = Number(process.env.PORT) || 8080;
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
app.listen(port, host, () => {
  console.log(`Self Compass listening at http://localhost:${port}`);
});
