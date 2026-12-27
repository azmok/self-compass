import './styles/neu-kit.css';
import './styles/app.css';
import {
  AXES,
  DOMAINS,
  QUESTIONS,
  type AxisId,
  type Locale,
} from './data/framework';
import {
  anonymizeGenericText,
  buildAnonymizedLineOutput,
  extractTextFromJsonOrCsv,
  mergeStats,
  parseLineChat,
  type ParsedSource,
} from './lib/anonymizer';
import { CONNECTOR_PLUGINS } from './lib/connectors';
import { runLocalPreviewAnalysis, type AnalysisResult } from './lib/localAnalyzer';
import { renderDomainRadarSvg, renderTrendLineSvg } from './lib/charts';
import {
  checkLocalhostGuard,
  ensureSignedIn,
  getIdToken,
  getStandaloneUrl,
  isEmbeddedIframe,
  loadDraft,
  removeAssessment,
  saveAssessment,
  saveDraft,
  signInWithGoogle,
  SignInFallbackError,
  signOutUser,
  subscribeAssessments,
  watchAuth,
  type SavedAssessment,
} from './lib/firebase';
import { mountIcons, SWISS_PALETTES } from './lib/neuKit';
import type { User } from 'firebase/auth';
import type { Unsubscribe } from 'firebase/firestore';

if (checkLocalhostGuard()) {
  throw new Error('Redirecting from 127.0.0.1 to localhost for sign-in compatibility');
}

type TabId = 'input' | 'result' | 'history';
type ProviderId = 'gemini' | 'openai' | 'anthropic';
type ThinkingLevel = 'MINIMAL' | 'LOW' | 'MEDIUM' | 'HIGH' | 'XHIGH';

const THINKING_LEVELS: ThinkingLevel[] = ['MINIMAL', 'LOW', 'MEDIUM', 'HIGH', 'XHIGH'];

function loadRememberKeyFlag(): boolean {
  try {
    return localStorage.getItem('sc-remember-key') === '1';
  } catch {
    return false;
  }
}

function loadSavedApiKey(provider: ProviderId): string {
  try {
    if (localStorage.getItem('sc-remember-key') !== '1') return '';
    return localStorage.getItem(`sc-api-key-${provider}`) || '';
  } catch {
    return '';
  }
}

function persistApiKey(provider: ProviderId, key: string, remember: boolean): void {
  try {
    if (remember && key.trim()) {
      localStorage.setItem(`sc-api-key-${provider}`, key.trim());
    } else {
      localStorage.removeItem(`sc-api-key-${provider}`);
    }
  } catch {}
}

function clearAllSavedApiKeys(): void {
  try {
    for (const p of ['gemini', 'openai', 'anthropic'] as const) {
      localStorage.removeItem(`sc-api-key-${p}`);
    }
  } catch {}
}

interface AppState {
  locale: Locale;
  tab: TabId;
  tier: 'quick' | 'deep';
  answers: Record<string, number>;
  freeNotes: string;
  sources: ParsedSource[];
  pasteDraft: string;
  result: AnalysisResult | null;
  history: SavedAssessment[];
  user: User | null;
  provider: ProviderId;
  model: string;
  thinkingLevel: ThinkingLevel;
  apiKey: string;
  rememberKey: boolean;
  panelOpen: boolean;
  busy: boolean;
  statusMessage: string;
  statusKind: 'info' | 'error' | 'success';
  showSignInFallback: boolean;
  hasServerKeys: { gemini: boolean; openai: boolean; anthropic: boolean };
}

const DEFAULT_MODELS: Record<ProviderId, string> = {
  gemini: 'gemini-helium',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-5-sonnet-latest',
};

const state: AppState = {
  locale: ((): Locale => {
    try {
      const saved = localStorage.getItem('sc-locale');
      return saved === 'en' ? 'en' : 'ja';
    } catch {
      return 'ja';
    }
  })(),
  tab: 'input',
  tier: 'quick',
  answers: {},
  freeNotes: '',
  sources: [],
  pasteDraft: '',
  result: null,
  history: [],
  user: null,
  provider: 'gemini',
  model: DEFAULT_MODELS.gemini,
  thinkingLevel: 'MEDIUM',
  apiKey: loadSavedApiKey('gemini'),
  rememberKey: loadRememberKeyFlag(),
  panelOpen: typeof window !== 'undefined' ? window.matchMedia('(min-width:961px)').matches : true,
  busy: false,
  statusMessage: '',
  statusKind: 'info',
  showSignInFallback: isEmbeddedIframe(),
  hasServerKeys: { gemini: false, openai: false, anthropic: false },
};

// Pre-seed neutral defaults for quick questions so the user can test immediately if desired
for (const q of QUESTIONS) {
  if (q.tier === 'quick') state.answers[q.id] = 3;
}

const T = {
  appName: { ja: 'Self Compass', en: 'Self Compass' },
  tabInput: { ja: '入力・データ', en: 'Input & Data' },
  tabResult: { ja: '結果・ギャップ', en: 'Results & Gaps' },
  tabHistory: { ja: '推移履歴', en: 'History' },
  signIn: { ja: 'Googleでサインイン', en: 'Sign in with Google' },
  signOut: { ja: 'サインアウト', en: 'Sign out' },
  openInBrowser: { ja: 'ブラウザで開いてサインイン', en: 'Open in Browser to Sign In' },
  themeToggle: { ja: 'ダークモード切替', en: 'Toggle dark mode' },
  langToggle: { ja: 'English に切替', en: '日本語に切替' },
  settingsToggle: { ja: '設定パネル', en: 'Settings panel' },
  heroKicker: { ja: 'Personal Parameter Compass', en: 'Personal Parameter Compass' },
  heroTitle: { ja: '4領域の自分を、\nデータで測る', en: 'Quantify yourself\nacross 4 domains' },
  heroSub: {
    ja: '質問への自己評価と、ブラウザ側で匿名化したLINE・LinkedIn・SNSデータを掛け合わせ、「思っている自分」と「外に出ている自分」のズレを見える化します。生のファイルや会話履歴は保存されません。',
    en: 'Combine questionnaire self-ratings with client-side anonymized LINE, LinkedIn, and SNS data to see gaps between how you view yourself and what your behavior signals. Raw files are never stored.',
  },
  qSection: { ja: '1. 質問で自己評価する', en: '1. Self-rate via questions' },
  quickBtn: { ja: 'クイック (16問)', en: 'Quick (16)' },
  deepBtn: { ja: '詳細 (32問)', en: 'Deep (32)' },
  saveDraft: { ja: '下書きを保存', en: 'Save Draft' },
  notesLabel: { ja: '自由記述メモ（最近の気づき・振り返り）', en: 'Reflection notes (recent observations)' },
  notesPlaceholder: {
    ja: '最近うまくいった判断、モヤモヤした人間関係、試している事業アイデアなど（任意・最大3000字）',
    en: 'Recent decisions, relational friction, or business experiments (optional, max 3000 chars)',
  },
  dataSection: { ja: '2. 行動データを匿名化して追加', en: '2. Add anonymized behavioral data' },
  dropHint: {
    ja: 'LINEトーク (.txt) / LinkedIn PDF / SNS書き出し (.json, .csv, .txt) / スクショ画像 (.png, .jpg) をここにドロップ、または選択',
    en: 'Drop or pick LINE chat (.txt), LinkedIn PDF, SNS export (.json, .csv, .txt), or screenshot (.png, .jpg)',
  },
  pickFiles: { ja: 'ファイルを選択', en: 'Choose files' },
  pasteLabel: { ja: 'テキストを直接貼り付け（SNS投稿・自己紹介・日記など）', en: 'Paste text directly (posts, bio, journal)' },
  addPaste: { ja: '匿名化して追加', en: 'Anonymize & Add' },
  speakerLabel: { ja: '自分の発言者名', en: 'Your speaker name' },
  privacyNote: {
    ja: '人名・メール・電話・URLはAI送信前にブラウザで伏せ字化します。解析完了後、生データは即座に破棄されます。',
    en: 'Names, emails, phones, and URLs are masked in your browser before analysis. Raw content is discarded immediately after scoring.',
  },
  connSection: { ja: '3. SNS 取り込み方法・外部連携枠', en: '3. SNS import methods & OAuth plugin slots' },
  noOAuthBadge: { ja: '連携なしで使える', en: 'No OAuth needed' },
  slotBadge: { ja: '連携枠（待機中）', en: 'Plugin slot' },
  runPreview: { ja: 'ローカル簡易試算', en: 'Run Local Preview' },
  runAi: { ja: 'AIで精密解析する', en: 'Run AI Analysis' },
  saveResult: { ja: 'この結果を保存', en: 'Save Snapshot' },
  analyzing: { ja: '解析中…（生データは保存しません）', en: 'Analyzing… (raw data is not stored)' },
  noResultYet: {
    ja: 'まだ結果がありません。「入力・データ」タブから質問に答えて試算またはAI解析を実行してください。',
    en: 'No result yet. Answer questions in Input & Data and run Preview or AI Analysis.',
  },
  radarTitle: { ja: '4領域 自己評価 vs 推定バランス', en: '4-Domain Self vs Observed Balance' },
  selfLegend: { ja: '自己評価（質問）', en: 'Self-rating (quiz)' },
  combLegend: { ja: '総合スコア（データ込み）', en: 'Combined (with data)' },
  axesTitle: { ja: '16軸のギャップと根拠', en: '16-Axis Gaps & Evidence' },
  insightsTitle: { ja: '要点・盲点・次の一手', en: 'Summary, Blind Spots & Next Actions' },
  strengths: { ja: '強み', en: 'Strengths' },
  blindSpots: { ja: 'ギャップ・盲点', en: 'Blind Spots & Gaps' },
  nextActions: { ja: '次の一手', en: 'Next Actions' },
  historyTitle: { ja: '保存したスコアの推移', en: 'Saved Snapshot History' },
  historySignedOut: {
    ja: '履歴の確認・保存には Google でサインインしてください（結果は本人専用で保護されます）。',
    en: 'Sign in with Google to save and track your assessment history privately.',
  },
  historyEmpty: {
    ja: '保存済みのスナップショットはまだありません。解析結果画面から「この結果を保存」を押すとここに記録されます。',
    en: 'No saved snapshots yet. Save a result from the Results tab to start tracking trends.',
  },
  settingsTitle: { ja: '設定', en: 'Settings' },
  paletteLabel: { ja: '配色（スイス6配色）', en: 'Palette (Swiss 6)' },
  providerLabel: { ja: 'AI プロバイダー', en: 'AI Provider' },
  modelLabel: { ja: 'モデル名', en: 'Model ID' },
  thinkingLabel: { ja: '思考レベル (Thinking Level)', en: 'Thinking Level' },
  apiKeyLabel: { ja: 'AI API キー', en: 'AI API key' },
  rememberKeyLabel: { ja: 'このブラウザに API キーを保存', en: 'Remember API key in this browser' },
  apiKeyHelp: {
    ja: 'サーバーや履歴 DB には保存されません。チェックを外すとこのタブ内だけ保持します。',
    en: 'Never stored on the server or database. When unchecked, kept in memory for this tab only.',
  },
  clearKey: { ja: 'キーを消去', en: 'Clear key' },
  delete: { ja: '削除', en: 'Delete' },
  open: { ja: '開く', en: 'View' },
};

const tr = (k: keyof typeof T): string => T[k][state.locale];

function escapeHtml(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function setStatus(message: string, kind: 'info' | 'error' | 'success' = 'info'): void {
  state.statusMessage = message;
  state.statusKind = kind;
  render();
}

function isDark(): boolean {
  const dt = document.documentElement.dataset.theme;
  return dt ? dt === 'dark' : window.matchMedia('(prefers-color-scheme:dark)').matches;
}

function activeQuestions() {
  return state.tier === 'deep' ? QUESTIONS : QUESTIONS.filter((q) => q.tier === 'quick');
}

function buildSourcesSummary(): string[] {
  const list = [state.locale === 'ja' ? '質問回答' : 'Questionnaire'];
  for (const s of state.sources.slice(0, 9)) {
    list.push(`${s.kind.toUpperCase()}: ${s.label}`);
  }
  return list;
}

function buildCombinedAnonymizedText(): string {
  return state.sources
    .map((s) => (s.anonymizedText ? `--- ${s.label} ---\n${s.anonymizedText}` : ''))
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 30000);
}

function buildAttachments(): { base64Data: string; mimeType: string }[] {
  return state.sources
    .filter((s) => (s.kind === 'image' || s.kind === 'pdf') && s.base64Data && s.mimeType)
    .slice(0, 4)
    .map((s) => ({ base64Data: s.base64Data!, mimeType: s.mimeType! }));
}

async function handleFiles(fileList: FileList | null): Promise<void> {
  if (!fileList || fileList.length === 0) return;
  let added = 0;
  for (const file of Array.from(fileList).slice(0, 8)) {
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    if (['png', 'jpg', 'jpeg', 'webp'].includes(ext) || file.type.startsWith('image/')) {
      if (file.size > 3_500_000) {
        setStatus(
          state.locale === 'ja'
            ? `${file.name} は大きすぎます（3.5MB以下にしてください）。`
            : `${file.name} is too large (max 3.5MB).`,
          'error',
        );
        continue;
      }
      const b64 = await readFileAsBase64(file);
      state.sources.push({
        id,
        kind: 'image',
        label: file.name,
        base64Data: b64,
        mimeType: file.type || 'image/png',
        stats: mergeStats([]),
      });
      added += 1;
      continue;
    }

    if (ext === 'pdf' || file.type === 'application/pdf') {
      if (file.size > 3_500_000) {
        setStatus(
          state.locale === 'ja'
            ? `${file.name} は大きすぎます（3.5MB以下にしてください）。`
            : `${file.name} is too large (max 3.5MB).`,
          'error',
        );
        continue;
      }
      const b64 = await readFileAsBase64(file);
      state.sources.push({
        id,
        kind: 'pdf',
        label: file.name,
        base64Data: b64,
        mimeType: 'application/pdf',
        stats: mergeStats([]),
      });
      added += 1;
      continue;
    }

    const rawText = await file.text();
    if (ext === 'json' || ext === 'js') {
      const extracted = extractTextFromJsonOrCsv(rawText, 'json');
      const { anonymizedText, stats } = anonymizeGenericText(extracted);
      state.sources.push({ id, kind: 'json', label: file.name, anonymizedText, stats });
      added += 1;
    } else if (ext === 'csv') {
      const extracted = extractTextFromJsonOrCsv(rawText, 'csv');
      const { anonymizedText, stats } = anonymizeGenericText(extracted);
      state.sources.push({ id, kind: 'csv', label: file.name, anonymizedText, stats });
      added += 1;
    } else {
      const parsed = parseLineChat(rawText);
      if (parsed.messages.length >= 2 && parsed.speakers.length >= 1) {
        const speaker = parsed.speakers[0];
        const { anonymizedText, stats } = buildAnonymizedLineOutput(
          parsed.messages,
          speaker,
          state.locale,
        );
        state.sources.push({
          id,
          kind: 'line',
          label: file.name,
          speakers: parsed.speakers,
          selectedSpeaker: speaker,
          rawMessages: parsed.messages,
          anonymizedText,
          stats,
        });
      } else {
        const { anonymizedText, stats } = anonymizeGenericText(rawText);
        state.sources.push({ id, kind: 'text', label: file.name, anonymizedText, stats });
      }
      added += 1;
    }
  }
  if (added > 0) {
    setStatus(
      state.locale === 'ja'
        ? `${added}件のデータをブラウザ側で匿名化して読み込みました（生データは保存されません）。`
        : `Anonymized ${added} source(s) locally (raw files are never stored).`,
      'success',
    );
  }
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const comma = res.indexOf(',');
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function handleSignIn(): Promise<void> {
  try {
    await signInWithGoogle();
    state.showSignInFallback = false;
    setStatus(
      state.locale === 'ja' ? 'サインインしました。' : 'Signed in successfully.',
      'success',
    );
  } catch (err) {
    if (err instanceof SignInFallbackError) {
      state.showSignInFallback = true;
      setStatus(
        state.locale === 'ja'
          ? 'ポップアップが開けませんでした。下のリンクから新しいタブで開いてサインインしてください。'
          : 'Popup was blocked or closed. Use the link below to open in a browser tab.',
        'error',
      );
    } else {
      setStatus(err instanceof Error ? err.message : String(err), 'error');
    }
  }
}

async function handleSaveDraft(): Promise<void> {
  try {
    state.busy = true;
    render();
    await saveDraft(state.answers, state.freeNotes);
    state.busy = false;
    setStatus(
      state.locale === 'ja'
        ? '質問の下書きを保存しました（添付ファイルは保存していません）。'
        : 'Draft saved securely (uploaded files are excluded).',
      'success',
    );
  } catch (err) {
    state.busy = false;
    if (err instanceof SignInFallbackError) state.showSignInFallback = true;
    setStatus(err instanceof Error ? err.message : String(err), 'error');
  }
}

function handleLocalPreview(): void {
  const stats = mergeStats(state.sources);
  state.result = runLocalPreviewAnalysis({
    answers: state.answers,
    stats,
    sourcesSummary: buildSourcesSummary(),
    freeNotes: state.freeNotes,
    locale: state.locale,
  });
  state.tab = 'result';
  setStatus(
    state.locale === 'ja'
      ? 'ローカル簡易試算を完了しました。AI API キーを設定すると文脈・根拠の精度が上がります。'
      : 'Local heuristic preview ready. Configure an AI API key for deeper contextual evidence.',
    'info',
  );
}

async function handleAiAnalyze(): Promise<void> {
  const hasServer = state.hasServerKeys[state.provider];
  if (!state.apiKey.trim() && !hasServer) {
    state.panelOpen = true;
    setStatus(
      state.locale === 'ja'
        ? `${state.provider} の API キーを右の設定パネルに入力してください（試すだけなら「ローカル簡易試算」も使えます）。`
        : `Enter your ${state.provider} API key in Settings (or use Local Preview right away).`,
      'error',
    );
    return;
  }

  try {
    state.busy = true;
    setStatus(tr('analyzing'), 'info');
    await ensureSignedIn();
    const idToken = await getIdToken();

    const stats = mergeStats(state.sources);
    const resp = await fetch('/api/analyze', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        answers: state.answers,
        freeNotes: state.freeNotes,
        anonymizedChunks: buildCombinedAnonymizedText(),
        stats,
        attachments: buildAttachments(),
        sourcesSummary: buildSourcesSummary(),
        provider: state.provider,
        model: state.model.trim() || DEFAULT_MODELS[state.provider],
        thinkingLevel: state.thinkingLevel,
        userApiKey: state.apiKey.trim(),
        locale: state.locale,
      }),
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data?.error || `HTTP ${resp.status}`);
    }
    state.result = data as AnalysisResult;
    state.busy = false;
    state.tab = 'result';
    setStatus(
      state.locale === 'ja'
        ? `AI 解析が完了しました（${state.result.provider} / ${state.result.model}）。生データは破棄済みです。`
        : `AI analysis complete (${state.result.provider} / ${state.result.model}). Raw content discarded.`,
      'success',
    );
  } catch (err) {
    state.busy = false;
    if (err instanceof SignInFallbackError) state.showSignInFallback = true;
    setStatus(err instanceof Error ? err.message : String(err), 'error');
  }
}

async function handleSaveResult(): Promise<void> {
  if (!state.result) return;
  try {
    state.busy = true;
    render();
    await saveAssessment(state.result);
    state.busy = false;
    setStatus(
      state.locale === 'ja'
        ? 'スナップショットを保存しました（「推移履歴」タブで確認できます）。'
        : 'Snapshot saved. Check the History tab to track trends.',
      'success',
    );
  } catch (err) {
    state.busy = false;
    if (err instanceof SignInFallbackError) state.showSignInFallback = true;
    setStatus(err instanceof Error ? err.message : String(err), 'error');
  }
}

function renderInputTab(): string {
  const qs = activeQuestions();
  const totalStats = mergeStats(state.sources);
  const doneCount = qs.filter((q) => Number.isFinite(state.answers[q.id])).length;

  const domainBlocks = DOMAINS.map((dom) => {
    const domQs = qs.filter((q) => q.domain === dom.id);
    const domDone = domQs.filter((q) => Number.isFinite(state.answers[q.id])).length;
    return `
      <section class="neu-card domain-block">
        <div class="domain-title-row">
          <div>
            <h4>${escapeHtml(dom.label[state.locale])}</h4>
            <div class="small-note">${escapeHtml(dom.desc[state.locale])}</div>
          </div>
          <span class="domain-count">${domDone}/${domQs.length}</span>
        </div>
        ${domQs
          .map((q) => {
            const ax = AXES.find((a) => a.id === q.axis)!;
            const current = state.answers[q.id] || 0;
            return `
              <div class="q-item">
                <div class="q-text">
                  <span class="q-axis-tag">${escapeHtml(ax.label[state.locale])}</span>
                  ${escapeHtml(q.text[state.locale])}
                </div>
                <div class="scale-row" role="radiogroup" aria-label="${escapeHtml(q.text[state.locale])}">
                  ${[1, 2, 3, 4, 5]
                    .map(
                      (n) => `<button type="button" class="neu-btn scale-btn" data-q="${q.id}" data-val="${n}" aria-pressed="${current === n}">${n}</button>`,
                    )
                    .join('')}
                  <span class="scale-hint">${state.locale === 'ja' ? '1=違う / 5=当てはまる' : '1=Low / 5=High'}</span>
                </div>
              </div>`;
          })
          .join('')}
      </section>
    `;
  }).join('');

  const fileChips = state.sources
    .map((s) => {
      const speakerSelect =
        s.kind === 'line' && s.speakers && s.speakers.length > 0
          ? `<label class="neu-row" style="gap:6px"><span class="neu-label">${tr('speakerLabel')}</span>
              <select class="neu-select" data-speaker-source="${s.id}">
                ${s.speakers
                  .map(
                    (sp) =>
                      `<option value="${escapeHtml(sp)}" ${sp === s.selectedSpeaker ? 'selected' : ''}>${escapeHtml(sp)}</option>`,
                  )
                  .join('')}
              </select>
            </label>`
          : '';
      const info =
        s.kind === 'image' || s.kind === 'pdf'
          ? state.locale === 'ja'
            ? 'AI解析時のみ一時送信'
            : 'Ephemeral AI attachment'
          : state.locale === 'ja'
            ? `${s.stats.messagesAnalyzed}件 / 伏せ字 ${s.stats.redactedItems}件 / 相手匿名 ${s.stats.speakersMasked}人`
            : `${s.stats.messagesAnalyzed} msgs / ${s.stats.redactedItems} redacted / ${s.stats.speakersMasked} masked`;
      return `
        <div class="file-chip">
          <div>
            <strong>${escapeHtml(s.kind.toUpperCase())} · ${escapeHtml(s.label)}</strong>
            <div class="small-note">${info}</div>
          </div>
          <div class="neu-row">
            ${speakerSelect}
            <button type="button" class="neu-btn" data-remove-source="${s.id}" data-icon="close" aria-label="${state.locale === 'ja' ? '削除' : 'Remove'}"></button>
          </div>
        </div>`;
    })
    .join('');

  const connectorsHtml = CONNECTOR_PLUGINS.map(
    (c) => `
      <section class="neu-card connector-card">
        <div class="connector-head">
          <strong>${escapeHtml(c.name)}</strong>
          <span class="badge active">${tr('noOAuthBadge')}</span>
        </div>
        <div class="small-note">${escapeHtml(c.importFormats.join(' / '))}</div>
        <div style="font-size:12px;line-height:18px">${escapeHtml(c.importGuide[state.locale])}</div>
        <div class="badge slot">${tr('slotBadge')}</div>
        <div class="small-note">${escapeHtml(c.oauthNote[state.locale])}</div>
      </section>
    `,
  ).join('');

  return `
    <div class="hero">
      <div class="hero-kicker">${tr('heroKicker')}</div>
      <h2>${escapeHtml(tr('heroTitle')).replace('\n', '<br>')}<span class="dot">.</span></h2>
      <p>${escapeHtml(tr('heroSub'))}</p>
    </div>

    ${renderStatusBanner()}

    <section style="display:grid;gap:14px">
      <div class="section-head">
        <h3>${tr('qSection')}</h3>
        <div class="neu-row">
          <span class="meta">${doneCount}/${qs.length}</span>
          <button type="button" class="neu-btn" data-tier="quick" aria-pressed="${state.tier === 'quick'}">${tr('quickBtn')}</button>
          <button type="button" class="neu-btn" data-tier="deep" aria-pressed="${state.tier === 'deep'}">${tr('deepBtn')}</button>
          <button type="button" class="neu-btn" id="btn-save-draft" data-icon="save" ${state.busy ? 'disabled' : ''}>${tr('saveDraft')}</button>
        </div>
      </div>
      <div class="grid-2">${domainBlocks}</div>
      <label class="set-group">
        <span class="neu-label">${tr('notesLabel')}</span>
        <textarea class="neu-textarea" id="free-notes" maxlength="3000" placeholder="${escapeHtml(tr('notesPlaceholder'))}">${escapeHtml(state.freeNotes)}</textarea>
      </label>
    </section>

    <section style="display:grid;gap:14px">
      <div class="section-head">
        <h3>${tr('dataSection')}</h3>
        <span class="meta">${state.sources.length} ${state.locale === 'ja' ? '件読み込み済' : 'loaded'} · ${totalStats.redactedItems} ${state.locale === 'ja' ? '件伏せ字' : 'redacted'}</span>
      </div>
      <div class="dropzone" id="dropzone">
        <div style="font-size:13px;line-height:20px">${escapeHtml(tr('dropHint'))}</div>
        <div class="neu-row">
          <input type="file" id="file-input" multiple accept=".txt,.json,.js,.csv,.pdf,image/png,image/jpeg,image/webp" hidden>
          <button type="button" class="neu-btn primary" id="btn-pick-files" data-icon="upload">${tr('pickFiles')}</button>
          <span class="small-note">${escapeHtml(tr('privacyNote'))}</span>
        </div>
      </div>
      ${fileChips ? `<div class="file-chip-list">${fileChips}</div>` : ''}
      <div class="set-group">
        <label for="paste-input" class="neu-label">${tr('pasteLabel')}</label>
        <textarea class="neu-textarea" id="paste-input" placeholder="${state.locale === 'ja' ? 'Xの投稿まとめ、LinkedInの自己紹介、振り返りログなどを貼り付け…' : 'Paste X posts, LinkedIn summary, or journal entries…'}">${escapeHtml(state.pasteDraft)}</textarea>
        <div class="neu-row">
          <button type="button" class="neu-btn" id="btn-add-paste" data-icon="plus">${tr('addPaste')}</button>
        </div>
      </div>
    </section>

    <section style="display:grid;gap:14px">
      <div class="section-head">
        <h3>${tr('connSection')}</h3>
      </div>
      <div class="connector-grid">${connectorsHtml}</div>
    </section>

    <div class="cta-bar">
      <span class="note">${
        state.locale === 'ja'
          ? 'APIキー無しなら「ローカル簡易試算」、精密分析は「AIで精密解析する」'
          : 'Try Local Preview with zero setup, or run AI Analysis with your key.'
      }</span>
      <button type="button" class="neu-btn" id="btn-preview" data-icon="play" ${state.busy ? 'disabled' : ''}>${tr('runPreview')}</button>
      <button type="button" class="neu-btn primary" id="btn-ai-analyze" data-icon="spark" ${state.busy ? 'disabled' : ''}>${tr('runAi')}</button>
    </div>
  `;
}

function renderResultTab(): string {
  if (!state.result) {
    return `
      ${renderStatusBanner()}
      <section class="neu-card" style="padding:24px;display:grid;gap:12px">
        <p style="margin:0;color:var(--neu-mute)">${escapeHtml(tr('noResultYet'))}</p>
        <div>
          <button type="button" class="neu-btn primary" data-tab="input">${tr('tabInput')}</button>
        </div>
      </section>
    `;
  }
  const r = state.result;
  const domainCards = DOMAINS.map((d) => {
    const comb = r.domainScores[d.id];
    const self = r.selfDomainScores[d.id];
    const gap = comb - self;
    return `
      <div class="neu-card stat-card">
        <div class="stat-label">${escapeHtml(d.label[state.locale])}</div>
        <div class="stat-value">${comb}</div>
        <div class="stat-sub">${state.locale === 'ja' ? '自己' : 'Self'} ${self} (${gap >= 0 ? '+' : ''}${gap})</div>
      </div>
    `;
  }).join('');

  const axisRows = AXES.map((a) => {
    const s = r.axes[a.id as AxisId];
    const cls = s.gap >= 5 ? 'pos' : s.gap <= -5 ? 'neg' : 'flat';
    const gapTxt = `${s.gap >= 0 ? '+' : ''}${s.gap}`;
    return `
      <div class="neu-card axis-row">
        <div class="axis-row-top">
          <span class="axis-name">${escapeHtml(a.label[state.locale])}</span>
          <div class="axis-nums">
            <span>${state.locale === 'ja' ? '自己' : 'Self'} ${s.self}</span>
            <span>${state.locale === 'ja' ? '推定' : 'Obs'} ${s.observed}</span>
            <strong style="color:var(--neu-text,var(--neu-ink))">${s.combined}</strong>
            <span class="gap-pill ${cls}">Δ ${gapTxt}</span>
          </div>
        </div>
        <div class="dual-bar" aria-hidden="true">
          <div class="dual-bar-self" style="width:${s.self}%"></div>
          <div class="dual-bar-obs" style="width:${s.observed}%"></div>
        </div>
        <div class="axis-evidence">${escapeHtml(s.evidence)}</div>
      </div>
    `;
  }).join('');

  return `
    ${renderStatusBanner()}
    <div class="section-head">
      <div>
        <h3 style="font-size:22px">${escapeHtml(r.title)}</h3>
        <div class="meta">
          ${r.mode === 'ai' ? `AI (${escapeHtml(r.provider)} / ${escapeHtml(r.model)})` : state.locale === 'ja' ? 'ローカル簡易試算' : 'Local Preview'}
          · ${r.anonymizationStats.messagesAnalyzed} ${state.locale === 'ja' ? '件解析' : 'msgs'}
          · ${r.anonymizationStats.redactedItems} ${state.locale === 'ja' ? '件伏せ字' : 'redacted'}
        </div>
      </div>
      <div class="neu-row">
        <button type="button" class="neu-btn" id="btn-export-json" data-icon="download" aria-label="${state.locale === 'ja' ? 'JSON書き出し' : 'Export JSON'}"></button>
        <button type="button" class="neu-btn primary" id="btn-save-result" data-icon="save" ${state.busy ? 'disabled' : ''}>${tr('saveResult')}</button>
      </div>
    </div>

    <div class="grid-4">${domainCards}</div>

    <div class="grid-2">
      <section class="neu-card chart-card">
        <h4 style="margin:0;font-size:15px">${tr('radarTitle')}</h4>
        <div class="chart-wrap">${renderDomainRadarSvg(r.selfDomainScores, r.domainScores, state.locale)}</div>
        <div class="legend">
          <span class="legend-item"><span class="swatch-solid"></span>${tr('combLegend')}</span>
          <span class="legend-item"><span class="swatch-dashed"></span>${tr('selfLegend')}</span>
        </div>
      </section>

      <section class="neu-card chart-card" style="align-content:start">
        <h4 style="margin:0;font-size:15px">${tr('insightsTitle')}</h4>
        <p style="margin:0;font-size:13px;line-height:21px">${escapeHtml(r.insights.summary)}</p>
        <div>
          <div class="neu-label" style="margin-bottom:4px">${tr('strengths')}</div>
          <ul class="insight-list">${r.insights.strengths.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
        </div>
        <div>
          <div class="neu-label" style="margin-bottom:4px">${tr('blindSpots')}</div>
          <ul class="insight-list">${r.insights.blindSpots.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>
        </div>
        <div>
          <div class="neu-label" style="margin-bottom:4px">${tr('nextActions')}</div>
          <ol class="insight-list">${r.insights.nextActions.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ol>
        </div>
      </section>
    </div>

    <section style="display:grid;gap:12px">
      <div class="section-head">
        <h3>${tr('axesTitle')}</h3>
        <span class="meta">${escapeHtml(r.sourcesSummary.join(' · '))}</span>
      </div>
      <div class="axis-table">${axisRows}</div>
    </section>
  `;
}

function renderHistoryTab(): string {
  if (!state.user) {
    return `
      ${renderStatusBanner()}
      <section class="neu-card" style="padding:24px;display:grid;gap:14px">
        <p style="margin:0">${escapeHtml(tr('historySignedOut'))}</p>
        <div class="neu-row">
          <button type="button" class="neu-btn primary" id="btn-signin-history" data-icon="login">${tr('signIn')}</button>
          ${
            state.showSignInFallback
              ? `<a class="neu-btn" href="${escapeHtml(getStandaloneUrl())}" target="_blank" rel="noopener noreferrer">${tr('openInBrowser')}</a>`
              : ''
          }
        </div>
      </section>
    `;
  }

  if (state.history.length === 0) {
    return `
      ${renderStatusBanner()}
      <section class="neu-card" style="padding:24px">
        <p style="margin:0;color:var(--neu-mute)">${escapeHtml(tr('historyEmpty'))}</p>
      </section>
    `;
  }

  const trendPts = [...state.history]
    .reverse()
    .slice(-12)
    .map((item) => {
      const d = new Date(item.createdAtMs);
      return {
        label: `${d.getMonth() + 1}/${d.getDate()}`,
        domainScores: item.domainScores,
      };
    });

  const listHtml = state.history
    .map((item) => {
      const d = new Date(item.createdAtMs);
      const stamp = `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
      return `
        <article class="neu-card history-item">
          <div class="history-head">
            <div>
              <strong>${escapeHtml(item.title)}</strong>
              <div class="small-note">${stamp} · ${item.mode === 'ai' ? escapeHtml(item.model) : 'local-preview'}</div>
            </div>
            <div class="neu-row">
              <button type="button" class="neu-btn" data-open-history="${item.id}">${tr('open')}</button>
              <button type="button" class="neu-btn" data-del-history="${item.id}" data-icon="trash" aria-label="${tr('delete')}"></button>
            </div>
          </div>
          <div class="history-scores">
            ${DOMAINS.map((dom) => `<span>${escapeHtml(dom.short[state.locale])}: <strong>${item.domainScores[dom.id]}</strong></span>`).join('')}
          </div>
        </article>
      `;
    })
    .join('');

  return `
    ${renderStatusBanner()}
    <div class="section-head">
      <h3>${tr('historyTitle')}</h3>
      <span class="meta">${state.history.length} ${state.locale === 'ja' ? '件' : 'items'}</span>
    </div>
    ${
      trendPts.length >= 2
        ? `<section class="neu-card chart-card"><div class="chart-wrap wide">${renderTrendLineSvg(trendPts, state.locale)}</div></section>`
        : ''
    }
    <div style="display:grid;gap:12px">${listHtml}</div>
  `;
}

function renderStatusBanner(): string {
  const parts: string[] = [];
  if (state.statusMessage) {
    parts.push(`
      <div class="status-banner ${state.statusKind}" role="${state.statusKind === 'error' ? 'alert' : 'status'}">
        <div>${escapeHtml(state.statusMessage)}</div>
      </div>
    `);
  }
  if (state.showSignInFallback && !state.user) {
    parts.push(`
      <div class="status-banner">
        <a href="${escapeHtml(getStandaloneUrl())}" target="_blank" rel="noopener noreferrer">${tr('openInBrowser')}</a>
      </div>
    `);
  }
  return parts.join('');
}

function render(): void {
  const root = document.getElementById('app');
  if (!root) return;
  const activeEl = document.activeElement as HTMLElement | null;
  const focusId = activeEl?.id || '';
  const curPalette = document.documentElement.dataset.palette || 'mono-bleu';

  root.innerHTML = `
    <header class="neu-bar">
      <div class="bar-brand">
        <span class="brand-dot" aria-hidden="true"></span>
        <h1>${tr('appName')}</h1>
      </div>
      <nav class="bar-tabs" role="tablist" aria-label="Views">
        <button type="button" class="neu-btn" role="tab" data-tab="input" aria-selected="${state.tab === 'input'}">${tr('tabInput')}</button>
        <button type="button" class="neu-btn" role="tab" data-tab="result" aria-selected="${state.tab === 'result'}">${tr('tabResult')}</button>
        <button type="button" class="neu-btn" role="tab" data-tab="history" aria-selected="${state.tab === 'history'}">${tr('tabHistory')}</button>
      </nav>
      <div class="bar-actions">
        ${
          state.user
            ? `<span class="user-chip">
                 ${state.user.photoURL ? `<img class="user-avatar" src="${escapeHtml(state.user.photoURL)}" alt="">` : ''}
                 <span>${escapeHtml(state.user.displayName || state.user.email || '')}</span>
               </span>
               <button type="button" class="neu-btn" id="btn-signout" data-icon="logout" aria-label="${tr('signOut')}"></button>`
            : `<button type="button" class="neu-btn" id="btn-signin" data-icon="login" aria-label="${tr('signIn')}"></button>`
        }
        <button type="button" class="neu-btn" id="btn-lang" data-icon="language" aria-label="${tr('langToggle')}"></button>
        <button type="button" class="neu-btn" id="btn-theme" data-icon="dark" aria-label="${tr('themeToggle')}" aria-pressed="${isDark()}"></button>
        <button type="button" class="neu-btn" id="btn-panel" data-icon="settings" aria-label="${tr('settingsToggle')}" aria-expanded="${state.panelOpen}"></button>
      </div>
    </header>

    <div class="neu-work" ${state.panelOpen ? '' : 'data-panel-closed'}>
      <main class="neu-sheet sheet">
        ${state.tab === 'input' ? renderInputTab() : state.tab === 'result' ? renderResultTab() : renderHistoryTab()}
      </main>

      <aside class="neu-panel set-panel" id="settings-panel" aria-label="${tr('settingsTitle')}" ${state.panelOpen ? '' : 'hidden'}>
        <div class="neu-row">
          <strong style="font-size:14px">${tr('settingsTitle')}</strong>
          <button type="button" class="neu-btn neu-gap" id="btn-close-panel" data-icon="close" aria-label="${state.locale === 'ja' ? '閉じる' : 'Close'}"></button>
        </div>
        <div class="set-divider"></div>

        <label class="set-group">
          <span class="neu-label">${tr('paletteLabel')}</span>
          <select class="neu-select" id="palette-select">
            ${SWISS_PALETTES.map((p) => `<option value="${p.id}" ${p.id === curPalette ? 'selected' : ''}>${p.label}</option>`).join('')}
          </select>
        </label>

        <div class="set-divider"></div>

        <label class="set-group">
          <span class="neu-label">${tr('providerLabel')}</span>
          <select class="neu-select" id="provider-select">
            <option value="gemini" ${state.provider === 'gemini' ? 'selected' : ''}>Gemini API${state.hasServerKeys.gemini ? ' (server ready)' : ''}</option>
            <option value="openai" ${state.provider === 'openai' ? 'selected' : ''}>OpenAI API${state.hasServerKeys.openai ? ' (server ready)' : ''}</option>
            <option value="anthropic" ${state.provider === 'anthropic' ? 'selected' : ''}>Anthropic Claude API${state.hasServerKeys.anthropic ? ' (server ready)' : ''}</option>
          </select>
        </label>

        <label class="set-group">
          <span class="neu-label">${tr('modelLabel')}</span>
          <input class="neu-input" id="model-input" type="text" value="${escapeHtml(state.model)}" placeholder="${DEFAULT_MODELS[state.provider]}">
        </label>

        ${
          state.provider === 'gemini'
            ? `<label class="set-group">
                <span class="neu-label">${tr('thinkingLabel')}</span>
                <select class="neu-select" id="thinking-select">
                  ${THINKING_LEVELS.map((lvl) => `<option value="${lvl}" ${lvl === state.thinkingLevel ? 'selected' : ''}>${lvl}</option>`).join('')}
                </select>
              </label>`
            : ''
        }

        <div class="set-group">
          <label class="set-group" for="apikey-input">
            <span class="neu-label">${tr('apiKeyLabel')}</span>
            <input class="neu-input" id="apikey-input" type="password" autocomplete="off" value="${escapeHtml(state.apiKey)}" placeholder="AIza... / sk-...">
          </label>
          <label class="neu-row" style="gap:8px;cursor:pointer;font-size:12px">
            <input type="checkbox" id="remember-key-toggle" ${state.rememberKey ? 'checked' : ''} style="accent-color:var(--neu-acc)">
            <span>${tr('rememberKeyLabel')}</span>
          </label>
          <div class="small-note">${escapeHtml(tr('apiKeyHelp'))}</div>
          ${state.apiKey ? `<button type="button" class="neu-btn" id="btn-clear-key">${tr('clearKey')}</button>` : ''}
        </div>

        <div class="set-divider"></div>
        <div class="small-note">
          ${state.locale === 'ja' ? '匿名化ポリシー：生データ（LINE・PDF・画像）はサーバーや履歴へ保存されず、解析結果と件数のみ記録されます。' : 'Privacy: raw uploads stay ephemeral and are never stored in your history; only scores and counts are persisted.'}
        </div>
      </aside>
    </div>
  `;

  mountIcons(root);
  bindEvents(root);

  if (focusId && ['free-notes', 'paste-input', 'model-input', 'apikey-input'].includes(focusId)) {
    const next = document.getElementById(focusId) as HTMLInputElement | HTMLTextAreaElement | null;
    if (next) {
      next.focus();
      const len = next.value.length;
      try {
        next.setSelectionRange(len, len);
      } catch {}
    }
  }
}

function bindEvents(root: HTMLElement): void {
  root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
    btn.onclick = () => {
      state.tab = btn.dataset.tab as TabId;
      render();
    };
  });

  root.querySelectorAll<HTMLButtonElement>('[data-tier]').forEach((btn) => {
    btn.onclick = () => {
      state.tier = btn.dataset.tier as 'quick' | 'deep';
      render();
    };
  });

  root.querySelectorAll<HTMLButtonElement>('[data-q]').forEach((btn) => {
    btn.onclick = () => {
      const qId = btn.dataset.q!;
      const val = Number(btn.dataset.val);
      state.answers[qId] = val;
      render();
    };
  });

  const themeBtn = root.querySelector<HTMLButtonElement>('#btn-theme');
  if (themeBtn) {
    themeBtn.onclick = () => {
      const next = isDark() ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      try {
        localStorage.setItem('app-theme', next);
      } catch {}
      render();
    };
  }

  const langBtn = root.querySelector<HTMLButtonElement>('#btn-lang');
  if (langBtn) {
    langBtn.onclick = () => {
      state.locale = state.locale === 'ja' ? 'en' : 'ja';
      document.documentElement.lang = state.locale;
      try {
        localStorage.setItem('sc-locale', state.locale);
      } catch {}
      render();
    };
  }

  const panelBtn = root.querySelector<HTMLButtonElement>('#btn-panel');
  if (panelBtn) {
    panelBtn.onclick = () => {
      state.panelOpen = !state.panelOpen;
      render();
    };
  }
  const closePanel = root.querySelector<HTMLButtonElement>('#btn-close-panel');
  if (closePanel) {
    closePanel.onclick = () => {
      state.panelOpen = false;
      render();
    };
  }

  const paletteSel = root.querySelector<HTMLSelectElement>('#palette-select');
  if (paletteSel) {
    paletteSel.onchange = () => {
      document.documentElement.dataset.palette = paletteSel.value;
    };
  }

  const provSel = root.querySelector<HTMLSelectElement>('#provider-select');
  if (provSel) {
    provSel.onchange = () => {
      state.provider = provSel.value as ProviderId;
      state.model = DEFAULT_MODELS[state.provider];
      state.apiKey = state.rememberKey ? loadSavedApiKey(state.provider) : '';
      render();
    };
  }

  const thinkingSel = root.querySelector<HTMLSelectElement>('#thinking-select');
  if (thinkingSel) {
    thinkingSel.onchange = () => {
      state.thinkingLevel = thinkingSel.value as ThinkingLevel;
    };
  }

  const modelInput = root.querySelector<HTMLInputElement>('#model-input');
  if (modelInput) modelInput.oninput = () => (state.model = modelInput.value);

  const keyInput = root.querySelector<HTMLInputElement>('#apikey-input');
  if (keyInput) {
    keyInput.oninput = () => {
      state.apiKey = keyInput.value;
      if (state.rememberKey) persistApiKey(state.provider, state.apiKey, true);
    };
  }

  const rememberToggle = root.querySelector<HTMLInputElement>('#remember-key-toggle');
  if (rememberToggle) {
    rememberToggle.onchange = () => {
      state.rememberKey = rememberToggle.checked;
      try {
        localStorage.setItem('sc-remember-key', state.rememberKey ? '1' : '0');
      } catch {}
      if (state.rememberKey) {
        persistApiKey(state.provider, state.apiKey, true);
      } else {
        clearAllSavedApiKeys();
      }
    };
  }

  const clearKey = root.querySelector<HTMLButtonElement>('#btn-clear-key');
  if (clearKey) {
    clearKey.onclick = () => {
      state.apiKey = '';
      clearAllSavedApiKeys();
      render();
    };
  }

  const freeNotes = root.querySelector<HTMLTextAreaElement>('#free-notes');
  if (freeNotes) freeNotes.oninput = () => (state.freeNotes = freeNotes.value);

  const pasteInput = root.querySelector<HTMLTextAreaElement>('#paste-input');
  if (pasteInput) pasteInput.oninput = () => (state.pasteDraft = pasteInput.value);

  const addPaste = root.querySelector<HTMLButtonElement>('#btn-add-paste');
  if (addPaste) {
    addPaste.onclick = () => {
      const txt = state.pasteDraft.trim();
      if (!txt) return;
      const { anonymizedText, stats } = anonymizeGenericText(txt);
      state.sources.push({
        id: `${Date.now()}_paste`,
        kind: 'text',
        label: state.locale === 'ja' ? '貼り付けテキスト' : 'Pasted text',
        anonymizedText,
        stats,
      });
      state.pasteDraft = '';
      setStatus(
        state.locale === 'ja'
          ? `テキストを匿名化して追加しました（伏せ字 ${stats.redactedItems}件）。`
          : `Pasted text anonymized and added (${stats.redactedItems} redacted).`,
        'success',
      );
    };
  }

  const fileInput = root.querySelector<HTMLInputElement>('#file-input');
  const pickBtn = root.querySelector<HTMLButtonElement>('#btn-pick-files');
  if (pickBtn && fileInput) {
    pickBtn.onclick = () => fileInput.click();
    fileInput.onchange = () => {
      void handleFiles(fileInput.files);
      fileInput.value = '';
    };
  }

  const dropzone = root.querySelector<HTMLElement>('#dropzone');
  if (dropzone) {
    dropzone.ondragover = (e) => {
      e.preventDefault();
      dropzone.classList.add('dragover');
    };
    dropzone.ondragleave = () => dropzone.classList.remove('dragover');
    dropzone.ondrop = (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      void handleFiles(e.dataTransfer?.files || null);
    };
  }

  root.querySelectorAll<HTMLSelectElement>('[data-speaker-source]').forEach((sel) => {
    sel.onchange = () => {
      const src = state.sources.find((s) => s.id === sel.dataset.speakerSource);
      if (src && src.rawMessages) {
        src.selectedSpeaker = sel.value;
        const rebuilt = buildAnonymizedLineOutput(src.rawMessages, sel.value, state.locale);
        src.anonymizedText = rebuilt.anonymizedText;
        src.stats = rebuilt.stats;
        render();
      }
    };
  });

  root.querySelectorAll<HTMLButtonElement>('[data-remove-source]').forEach((btn) => {
    btn.onclick = () => {
      state.sources = state.sources.filter((s) => s.id !== btn.dataset.removeSource);
      render();
    };
  });

  root.querySelector<HTMLButtonElement>('#btn-preview')?.addEventListener('click', handleLocalPreview);
  root.querySelector<HTMLButtonElement>('#btn-ai-analyze')?.addEventListener('click', () => void handleAiAnalyze());
  root.querySelector<HTMLButtonElement>('#btn-save-draft')?.addEventListener('click', () => void handleSaveDraft());
  root.querySelector<HTMLButtonElement>('#btn-save-result')?.addEventListener('click', () => void handleSaveResult());
  root.querySelector<HTMLButtonElement>('#btn-signin')?.addEventListener('click', () => void handleSignIn());
  root.querySelector<HTMLButtonElement>('#btn-signin-history')?.addEventListener('click', () => void handleSignIn());
  root.querySelector<HTMLButtonElement>('#btn-signout')?.addEventListener('click', () => {
    void signOutUser();
  });

  root.querySelector<HTMLButtonElement>('#btn-export-json')?.addEventListener('click', () => {
    if (!state.result) return;
    const blob = new Blob([JSON.stringify(state.result, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `self-compass-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  root.querySelectorAll<HTMLButtonElement>('[data-open-history]').forEach((btn) => {
    btn.onclick = () => {
      const found = state.history.find((h) => h.id === btn.dataset.openHistory);
      if (found) {
        state.result = found;
        state.tab = 'result';
        render();
      }
    };
  });

  root.querySelectorAll<HTMLButtonElement>('[data-del-history]').forEach((btn) => {
    btn.onclick = () => {
      const id = btn.dataset.delHistory!;
      void removeAssessment(id).catch((err) => {
        setStatus(err instanceof Error ? err.message : String(err), 'error');
      });
    };
  });
}

// Auth state & owner-scoped listeners
let unsubHistory: Unsubscribe | null = null;
watchAuth(async (user) => {
  unsubHistory?.();
  unsubHistory = null;
  state.user = user;
  state.history = [];
  if (user) {
    unsubHistory = subscribeAssessments(
      user.uid,
      (items) => {
        state.history = items;
        render();
      },
      (msg) => setStatus(msg, 'error'),
    );
    try {
      const draft = await loadDraft(user.uid);
      if (draft) {
        state.answers = { ...state.answers, ...draft.answers };
        if (draft.freeNotes) state.freeNotes = draft.freeNotes;
      }
    } catch {
      // Non-fatal if no draft exists yet
    }
  }
  render();
});

// Check optional server-provided keys (never exposes key values)
fetch('/api/health')
  .then((r) => r.json())
  .then((d: { hasServerGeminiKey?: boolean; hasServerOpenAIKey?: boolean; hasServerAnthropicKey?: boolean }) => {
    state.hasServerKeys = {
      gemini: Boolean(d.hasServerGeminiKey),
      openai: Boolean(d.hasServerOpenAIKey),
      anthropic: Boolean(d.hasServerAnthropicKey),
    };
    render();
  })
  .catch(() => {});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && state.panelOpen && !window.matchMedia('(min-width:961px)').matches) {
    state.panelOpen = false;
    render();
  }
});

render();
