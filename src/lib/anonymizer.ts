export interface LineMessage {
  speaker: string;
  text: string;
  hour: number | null;
}

export interface TextStats {
  messagesAnalyzed: number;
  userMessages: number;
  avgChars: number;
  questionRatio: number; // 0..1
  logicConnectorHits: number;
  empathyHits: number;
  reflectionHits: number;
  actionHits: number;
  activeHourPeak: number | null;
  redactedItems: number;
  speakersMasked: number;
}

export interface ParsedSource {
  id: string;
  kind: 'line' | 'text' | 'json' | 'csv' | 'pdf' | 'image';
  label: string;
  speakers?: string[];
  selectedSpeaker?: string;
  rawMessages?: LineMessage[];
  anonymizedText?: string;
  base64Data?: string;
  mimeType?: string;
  stats: TextStats;
}

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const URL_RE = /https?:\/\/[^\s"'<>)]+/g;
const PHONE_RE = /(?:\+?\d{1,3}[-\s]?)?\(?\d{2,4}\)?[-\s]\d{2,4}[-\s]\d{3,4}/g;
const POSTAL_RE = /\b\d{3}-\d{4}\b/g;
const LONG_NUM_RE = /\b\d{6,}\b/g;

const LOGIC_TERMS = ['だから', 'なぜなら', 'つまり', '要するに', '前提', '構造', '比較', '仮説', '一方で', 'したがって', '結論', 'because', 'therefore', 'however', 'hypothesis', 'structure', 'conclusion', 'compare'];
const EMPATHY_TERMS = ['ありがとう', '助かる', 'なるほど', 'たしかに', 'わかる', '大変', 'お疲れ', '嬉しい', 'ありがとうね', 'thanks', 'appreciate', 'understand', 'glad', 'sorry', 'hear you'];
const REFLECTION_TERMS = ['振り返る', '反省', '気づい', 'バイアス', '癖', '思い込み', '感情', '不安', 'モヤモヤ', '修正', '改善', 'reflect', 'noticed', 'bias', 'pattern', 'emotion', 'improve', 'lesson'];
const ACTION_TERMS = ['作った', '公開', 'リリース', '完了', '検証', '試した', '進めた', '売り上', '収益', '契約', '顧客', '設計', 'shipped', 'launched', 'tested', 'revenue', 'customer', 'built', 'finished'];

export function maskPii(text: string): { text: string; redacted: number } {
  let count = 0;
  const replace = (input: string, re: RegExp, token: string): string =>
    input.replace(re, () => {
      count += 1;
      return token;
    });
  let out = replace(text, EMAIL_RE, '[EMAIL]');
  out = replace(out, URL_RE, '[URL]');
  out = replace(out, PHONE_RE, '[TEL]');
  out = replace(out, POSTAL_RE, '[ZIP]');
  out = replace(out, LONG_NUM_RE, '[NUM]');
  return { text: out, redacted: count };
}

function countTermHits(text: string, terms: string[]): number {
  const lower = text.toLowerCase();
  let hits = 0;
  for (const term of terms) {
    const idx = lower.indexOf(term.toLowerCase());
    if (idx !== -1) {
      let pos = idx;
      while (pos !== -1) {
        hits += 1;
        pos = lower.indexOf(term.toLowerCase(), pos + term.length);
      }
    }
  }
  return hits;
}

export function computeStats(
  messages: LineMessage[],
  targetSpeaker: string | undefined,
  redactedItems: number,
  speakersMasked: number,
): TextStats {
  const scoped = targetSpeaker ? messages.filter((m) => m.speaker === targetSpeaker) : messages;
  const total = scoped.length;
  if (total === 0) {
    return {
      messagesAnalyzed: messages.length,
      userMessages: 0,
      avgChars: 0,
      questionRatio: 0,
      logicConnectorHits: 0,
      empathyHits: 0,
      reflectionHits: 0,
      actionHits: 0,
      activeHourPeak: null,
      redactedItems,
      speakersMasked,
    };
  }
  let charSum = 0;
  let qCount = 0;
  let logic = 0;
  let empathy = 0;
  let reflection = 0;
  let action = 0;
  const hourBuckets = new Array<number>(24).fill(0);

  for (const m of scoped) {
    charSum += m.text.length;
    if (m.text.includes('?') || m.text.includes('？')) qCount += 1;
    logic += countTermHits(m.text, LOGIC_TERMS);
    empathy += countTermHits(m.text, EMPATHY_TERMS);
    reflection += countTermHits(m.text, REFLECTION_TERMS);
    action += countTermHits(m.text, ACTION_TERMS);
    if (m.hour !== null && m.hour >= 0 && m.hour < 24) hourBuckets[m.hour] += 1;
  }

  let peakHour: number | null = null;
  let peakVal = 0;
  for (let h = 0; h < 24; h += 1) {
    if (hourBuckets[h] > peakVal) {
      peakVal = hourBuckets[h];
      peakHour = h;
    }
  }

  return {
    messagesAnalyzed: messages.length,
    userMessages: total,
    avgChars: Math.round(charSum / total),
    questionRatio: Number((qCount / total).toFixed(3)),
    logicConnectorHits: logic,
    empathyHits: empathy,
    reflectionHits: reflection,
    actionHits: action,
    activeHourPeak: peakHour,
    redactedItems,
    speakersMasked,
  };
}

/**
 * Parse Japanese/English LINE chat .txt exports.
 * Supports: "HH:MM\tSender\tMessage" and "HH:MM Sender Message"
 */
export function parseLineChat(rawText: string): { messages: LineMessage[]; speakers: string[] } {
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  const messages: LineMessage[] = [];
  const counts = new Map<string, number>();

  const tabRe = /^(\d{1,2}):(\d{2})\t([^\t]+)\t(.*)$/;
  const spaceRe = /^(\d{1,2}):(\d{2})\s+([^\s:：]+)\s+(.+)$/;

  let lastMsg: LineMessage | null = null;

  for (const line of lines) {
    if (!line.trim()) continue;
    // Skip date headers like "2026/12/20(Sun)" or "[LINE] ..."
    if (/^\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2}/.test(line) || /^\[LINE\]/.test(line) || /^保存日時[:：]/.test(line)) {
      lastMsg = null;
      continue;
    }
    let m = line.match(tabRe);
    if (!m) m = line.match(spaceRe);
    if (m) {
      const hour = Number(m[1]);
      const speaker = m[3].trim();
      const text = m[4].trim();
      // Ignore system stamps/calls
      if (!text || text === '[スタンプ]' || text === '[写真]' || text === '[動画]' || text === '[Sticker]') {
        lastMsg = null;
        continue;
      }
      const msg: LineMessage = { speaker, text, hour: Number.isFinite(hour) ? hour : null };
      messages.push(msg);
      counts.set(speaker, (counts.get(speaker) || 0) + 1);
      lastMsg = msg;
    } else if (lastMsg) {
      lastMsg.text += ' ' + line.trim();
    }
  }

  const speakers = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([s]) => s);

  return { messages, speakers };
}

export function buildAnonymizedLineOutput(
  messages: LineMessage[],
  selectedSpeaker: string,
  locale: 'ja' | 'en',
): { anonymizedText: string; stats: TextStats } {
  const speakerMap = new Map<string, string>();
  let otherIdx = 0;
  let redacted = 0;

  // Keep most recent 400 lines for AI summary window (full stats computed on all messages)
  const sample = messages.slice(-400);
  const anonymizedLines: string[] = [];

  for (const m of messages) {
    if (m.speaker !== selectedSpeaker && !speakerMap.has(m.speaker)) {
      const letter = String.fromCharCode(65 + (otherIdx % 26));
      const tag = locale === 'ja' ? `相手${letter}${otherIdx >= 26 ? otherIdx : ''}` : `Person${letter}${otherIdx >= 26 ? otherIdx : ''}`;
      speakerMap.set(m.speaker, tag);
      otherIdx += 1;
    }
  }

  for (const m of sample) {
    const label = m.speaker === selectedSpeaker ? (locale === 'ja' ? '自分' : 'ME') : speakerMap.get(m.speaker) || 'OTHER';
    const masked = maskPii(m.text);
    redacted += masked.redacted;
    anonymizedLines.push(`${label}: ${masked.text}`);
  }

  // Also count PII across older lines without storing raw lines
  if (messages.length > sample.length) {
    for (let i = 0; i < messages.length - sample.length; i += 1) {
      redacted += maskPii(messages[i].text).redacted;
    }
  }

  // Replace literal speaker names inside message bodies too
  let combined = anonymizedLines.join('\n');
  for (const [orig, repl] of speakerMap.entries()) {
    if (orig.length >= 2) {
      combined = combined.split(orig).join(repl);
    }
  }

  const stats = computeStats(messages, selectedSpeaker, redacted, speakerMap.size);
  return { anonymizedText: combined.slice(0, 18000), stats };
}

export function extractTextFromJsonOrCsv(rawText: string, kind: 'json' | 'csv'): string {
  if (kind === 'json') {
    try {
      const parsed: unknown = JSON.parse(rawText);
      const chunks: string[] = [];
      const walk = (node: unknown, depth: number): void => {
        if (depth > 5 || chunks.length > 250) return;
        if (typeof node === 'string' && node.trim().length > 8) {
          chunks.push(node.trim());
        } else if (Array.isArray(node)) {
          for (const item of node) walk(item, depth + 1);
        } else if (node && typeof node === 'object') {
          for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
            if (/id|token|url|media|hash|secret|email|phone|avatar/i.test(k)) continue;
            walk(v, depth + 1);
          }
        }
      };
      walk(parsed, 0);
      return chunks.join('\n');
    } catch {
      return rawText;
    }
  }
  return rawText;
}

export function anonymizeGenericText(rawText: string): { anonymizedText: string; stats: TextStats } {
  const masked = maskPii(rawText);
  const lines = masked.text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const msgs: LineMessage[] = lines.map((text) => ({ speaker: 'ME', text, hour: null }));
  const stats = computeStats(msgs, 'ME', masked.redacted, 0);
  return { anonymizedText: masked.text.slice(0, 18000), stats };
}

export function mergeStats(sources: ParsedSource[]): TextStats {
  if (sources.length === 0) {
    return {
      messagesAnalyzed: 0,
      userMessages: 0,
      avgChars: 0,
      questionRatio: 0,
      logicConnectorHits: 0,
      empathyHits: 0,
      reflectionHits: 0,
      actionHits: 0,
      activeHourPeak: null,
      redactedItems: 0,
      speakersMasked: 0,
    };
  }
  let messagesAnalyzed = 0;
  let userMessages = 0;
  let weightedChars = 0;
  let weightedQ = 0;
  let logic = 0;
  let empathy = 0;
  let reflection = 0;
  let action = 0;
  let redacted = 0;
  let speakersMasked = 0;
  let activeHourPeak: number | null = null;

  for (const s of sources) {
    messagesAnalyzed += s.stats.messagesAnalyzed;
    userMessages += s.stats.userMessages;
    weightedChars += s.stats.avgChars * Math.max(1, s.stats.userMessages);
    weightedQ += s.stats.questionRatio * Math.max(1, s.stats.userMessages);
    logic += s.stats.logicConnectorHits;
    empathy += s.stats.empathyHits;
    reflection += s.stats.reflectionHits;
    action += s.stats.actionHits;
    redacted += s.stats.redactedItems;
    speakersMasked += s.stats.speakersMasked;
    if (activeHourPeak === null && s.stats.activeHourPeak !== null) activeHourPeak = s.stats.activeHourPeak;
  }

  const denom = Math.max(1, userMessages);
  return {
    messagesAnalyzed,
    userMessages,
    avgChars: Math.round(weightedChars / denom),
    questionRatio: Number((weightedQ / denom).toFixed(3)),
    logicConnectorHits: logic,
    empathyHits: empathy,
    reflectionHits: reflection,
    actionHits: action,
    activeHourPeak,
    redactedItems: redacted,
    speakersMasked,
  };
}
