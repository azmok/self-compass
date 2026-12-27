import { AXES, DOMAINS, type AxisId, type DomainId, type Locale } from '../data/framework';
import type { TextStats } from './anonymizer';

export interface AxisScore {
  self: number;
  observed: number;
  combined: number;
  gap: number; // observed - self
  evidence: string;
}

export interface AnalysisInsights {
  summary: string;
  strengths: string[];
  blindSpots: string[];
  nextActions: string[];
}

export interface AnalysisResult {
  title: string;
  mode: 'ai' | 'local-preview';
  provider: string;
  model: string;
  sourcesSummary: string[];
  domainScores: Record<DomainId, number>;
  selfDomainScores: Record<DomainId, number>;
  axes: Record<AxisId, AxisScore>;
  insights: AnalysisInsights;
  anonymizationStats: {
    messagesAnalyzed: number;
    redactedItems: number;
    sourcesCount: number;
  };
}

function clamp(n: number, min = 0, max = 100): number {
  if (!Number.isFinite(n)) return 50;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function avg(nums: number[]): number {
  if (nums.length === 0) return 50;
  return Math.round(nums.reduce((a, b) => a + b, 0) / nums.length);
}

/**
 * Deterministic client-side preview scoring so visitors can test the complete
 * Self Compass workflow immediately before adding an AI API key or signing in.
 */
export function runLocalPreviewAnalysis(params: {
  answers: Record<string, number>;
  stats: TextStats;
  sourcesSummary: string[];
  freeNotes: string;
  locale: Locale;
}): AnalysisResult {
  const { answers, stats, sourcesSummary, freeNotes, locale } = params;
  const hasBehaviorData = stats.userMessages > 0;
  const notesLen = freeNotes.trim().length;

  const qByAxis: Record<AxisId, number[]> = {} as Record<AxisId, number[]>;
  for (const ax of AXES) qByAxis[ax.id] = [];
  for (const [qId, val] of Object.entries(answers)) {
    const num = Number(val);
    if (!Number.isFinite(num)) continue;
    const prefixMap: Record<string, AxisId> = {
      q_empathy: 'empathy',
      q_boundaries: 'boundaries',
      q_trust: 'trust',
      q_stability: 'stability',
      q_ent: 'entrepreneurial',
      q_org: 'organizational',
      q_mon: 'monetization',
      q_exe: 'execution',
      q_log: 'logic',
      q_clk: 'clockSpeed',
      q_cmp: 'compression',
      q_cri: 'critical',
      q_meta: 'metacognition',
      q_emo: 'emotionLabeling',
      q_bias: 'biasAwareness',
      q_lrn: 'learningLoop',
    };
    const key = qId.replace(/_\d+$/, '');
    const axId = prefixMap[key];
    if (axId) qByAxis[axId].push(num);
  }

  const axes = {} as Record<AxisId, AxisScore>;
  const uCount = Math.max(1, stats.userMessages);

  for (const ax of AXES) {
    const rawVals = qByAxis[ax.id];
    const selfScore = rawVals.length > 0 ? clamp(((rawVals.reduce((a, b) => a + b, 0) / rawVals.length) - 1) * 25) : 50;

    let observedOffset = 0;
    let evidenceNote =
      locale === 'ja'
        ? `質問 ${rawVals.length}件から算出（ローカル簡易試算）`
        : `Computed from ${rawVals.length} question(s) (local heuristic preview)`;

    if (hasBehaviorData) {
      const logicRate = stats.logicConnectorHits / uCount;
      const empathyRate = stats.empathyHits / uCount;
      const reflRate = stats.reflectionHits / uCount;
      const actRate = stats.actionHits / uCount;

      switch (ax.id) {
        case 'empathy':
          observedOffset = empathyRate > 0.12 ? 9 : empathyRate > 0.04 ? 3 : -4;
          evidenceNote =
            locale === 'ja'
              ? `匿名化テキスト内の共感・労い表現 ${stats.empathyHits}件・質問率 ${Math.round(stats.questionRatio * 100)}%`
              : `${stats.empathyHits} empathy signals, ${Math.round(stats.questionRatio * 100)}% question ratio in anonymized text`;
          break;
        case 'boundaries':
          observedOffset = stats.avgChars < 45 ? 4 : -2;
          evidenceNote =
            locale === 'ja'
              ? `平均文字数 ${stats.avgChars}字（簡潔さと線引きの傾向から簡易推定）`
              : `Avg ${stats.avgChars} chars/msg (conciseness heuristic)`;
          break;
        case 'trust':
          observedOffset = stats.questionRatio > 0.15 ? 6 : 1;
          evidenceNote =
            locale === 'ja'
              ? `対話を促す質問率 ${Math.round(stats.questionRatio * 100)}% から簡易推定`
              : `Derived from ${Math.round(stats.questionRatio * 100)}% dialogue question ratio`;
          break;
        case 'stability':
          observedOffset = empathyRate > 0.06 ? 5 : 0;
          break;
        case 'logic':
          observedOffset = logicRate > 0.1 ? 10 : logicRate > 0.03 ? 4 : -3;
          evidenceNote =
            locale === 'ja'
              ? `論理接続語（だから/つまり/仮説 等）${stats.logicConnectorHits}件を検出`
              : `Detected ${stats.logicConnectorHits} logical connectors in text`;
          break;
        case 'compression':
          observedOffset = stats.avgChars >= 18 && stats.avgChars <= 65 ? 7 : -2;
          evidenceNote =
            locale === 'ja'
              ? `1メッセージ平均 ${stats.avgChars}字の圧縮度合いから簡易推定`
              : `Heuristic from ${stats.avgChars} avg chars/message`;
          break;
        case 'clockSpeed':
          observedOffset = stats.userMessages >= 30 && stats.avgChars <= 70 ? 6 : 2;
          evidenceNote =
            locale === 'ja'
              ? `分析発言数 ${stats.userMessages}件・ピーク時間帯 ${stats.activeHourPeak ?? '--'}時`
              : `${stats.userMessages} user messages analyzed; peak hour ${stats.activeHourPeak ?? '--'}:00`;
          break;
        case 'critical':
          observedOffset = logicRate > 0.08 && stats.questionRatio > 0.12 ? 7 : 0;
          break;
        case 'metacognition':
        case 'emotionLabeling':
        case 'biasAwareness':
        case 'learningLoop':
          observedOffset = reflRate > 0.08 || notesLen > 80 ? 8 : reflRate > 0.02 ? 2 : -3;
          evidenceNote =
            locale === 'ja'
              ? `内省語 ${stats.reflectionHits}件＋振り返りメモ ${notesLen}字から簡易推定`
              : `${stats.reflectionHits} reflection signals + ${notesLen} chars in notes`;
          break;
        case 'entrepreneurial':
        case 'execution':
        case 'monetization':
          observedOffset = actRate > 0.08 ? 9 : actRate > 0.02 ? 3 : -2;
          evidenceNote =
            locale === 'ja'
              ? `実行・成果系ワード ${stats.actionHits}件を検出`
              : `Detected ${stats.actionHits} action/outcome signals`;
          break;
        default:
          observedOffset = 0;
      }
    } else if (notesLen > 60 && ax.domain === 'introspection') {
      observedOffset = 4;
      evidenceNote =
        locale === 'ja'
          ? `自由記述メモ（${notesLen}字）の記入量から内省習慣を加点`
          : `Boosted slightly from reflection notes (${notesLen} chars)`;
    }

    const observed = clamp(selfScore + observedOffset);
    const combined = hasBehaviorData ? clamp(selfScore * 0.45 + observed * 0.55) : selfScore;
    axes[ax.id] = {
      self: selfScore,
      observed,
      combined,
      gap: observed - selfScore,
      evidence: evidenceNote,
    };
  }

  const domainScores = {} as Record<DomainId, number>;
  const selfDomainScores = {} as Record<DomainId, number>;
  for (const d of DOMAINS) {
    domainScores[d.id] = avg(d.axes.map((id) => axes[id].combined));
    selfDomainScores[d.id] = avg(d.axes.map((id) => axes[id].self));
  }

  const sortedAxes = [...AXES].sort((a, b) => axes[b.id].combined - axes[a.id].combined);
  const top2 = sortedAxes.slice(0, 2);
  const low2 = sortedAxes.slice(-2).reverse();
  const biggestGap = [...AXES].sort((a, b) => Math.abs(axes[b.id].gap) - Math.abs(axes[a.id].gap))[0];

  const insights: AnalysisInsights =
    locale === 'ja'
      ? {
          summary: hasBehaviorData
            ? `質問回答と匿名化データ（${stats.messagesAnalyzed}件・伏せ字 ${stats.redactedItems}件）を組み合わせた簡易試算です。より深い文脈・裏読みを含む解析は、右パネルで AI API キーを設定すると実行できます。`
            : `質問回答ベースの簡易試算です。LINEトーク履歴や LinkedIn PDF、SNS書き出しデータを追加し、AI API キーを設定すると「自己評価 vs 客観データ」の解像度が一気に上がります。`,
          strengths: top2.map((a) => `${a.label.ja}（${axes[a.id].combined}）：${axes[a.id].evidence}`),
          blindSpots: [
            `${biggestGap.label.ja}：自己評価 ${axes[biggestGap.id].self} / 推定 ${axes[biggestGap.id].observed}（差 ${axes[biggestGap.id].gap >= 0 ? '+' : ''}${axes[biggestGap.id].gap}）`,
            `${low2[0].label.ja}（${axes[low2[0].id].combined}）：優先的に振り返る余地あり`,
          ],
          nextActions: [
            `AI API（Gemini 推奨）を使って、匿名化テキストの意味解析と具体的な根拠抽出を実行する。`,
            `${low2[0].label.ja}が問われた直近の場面を1つ思い出し、次に試す小さな行動を1行メモする。`,
            `2〜4週間後に再計測して、スコア推移の折れ線で変化を確認する。`,
          ],
        }
      : {
          summary: hasBehaviorData
            ? `Local heuristic preview combining your answers with anonymized text stats (${stats.messagesAnalyzed} msgs, ${stats.redactedItems} redacted). Add an AI API key in Settings for deep semantic scoring.`
            : `Local heuristic preview from your questionnaire answers. Upload anonymized LINE/LinkedIn/SNS files and run AI analysis for higher-resolution gap insights.`,
          strengths: top2.map((a) => `${a.label.en} (${axes[a.id].combined}): ${axes[a.id].evidence}`),
          blindSpots: [
            `${biggestGap.label.en}: Self ${axes[biggestGap.id].self} vs Est. ${axes[biggestGap.id].observed} (${axes[biggestGap.id].gap >= 0 ? '+' : ''}${axes[biggestGap.id].gap})`,
            `${low2[0].label.en} (${axes[low2[0].id].combined}): highest leverage area to review next`,
          ],
          nextActions: [
            `Run full AI analysis (Gemini recommended) for deeper contextual evidence from anonymized uploads.`,
            `Write one concrete scenario where ${low2[0].label.en} showed friction and define a small experiment.`,
            `Re-measure in 2–4 weeks to track domain shifts over time.`,
          ],
        };

  const today = new Date().toISOString().slice(0, 10);
  return {
    title: locale === 'ja' ? `簡易スナップショット ${today}` : `Preview Snapshot ${today}`,
    mode: 'local-preview',
    provider: 'local',
    model: 'heuristic-v1',
    sourcesSummary,
    domainScores,
    selfDomainScores,
    axes,
    insights,
    anonymizationStats: {
      messagesAnalyzed: stats.messagesAnalyzed,
      redactedItems: stats.redactedItems,
      sourcesCount: Math.max(1, sourcesSummary.length),
    },
  };
}
