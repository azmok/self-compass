import type { BiText } from '../data/framework';

export interface ConnectorPlugin {
  id: 'linkedin' | 'x' | 'instagram';
  name: string;
  importFormats: string[];
  importGuide: BiText;
  oauthStatus: 'slot-ready';
  oauthNote: BiText;
}

/**
 * Modular SNS connector plugin registry.
 * Primary path works zero-cost with NO external OAuth apps or API subscriptions.
 * OAuth slots are kept cleanly decoupled so providers can be plugged in later.
 */
export const CONNECTOR_PLUGINS: ConnectorPlugin[] = [
  {
    id: 'linkedin',
    name: 'LinkedIn',
    importFormats: ['PDF', 'TXT'],
    importGuide: {
      ja: 'プロフィール →「その他」→「PDFに保存」したファイルをそのままアップロード。',
      en: 'Profile → More → "Save to PDF", then upload directly.',
    },
    oauthStatus: 'slot-ready',
    oauthNote: {
      ja: 'OAuth 連携枠（未接続）：将来、投稿履歴・経歴APIをプラグイン接続可能。',
      en: 'OAuth plugin slot (inactive): ready to attach profile/post API later.',
    },
  },
  {
    id: 'x',
    name: 'X (Twitter)',
    importFormats: ['JSON', 'TXT', 'PNG/JPG'],
    importGuide: {
      ja: 'アーカイブ書き出し（tweets.js / JSON）、投稿テキスト貼り付け、またはスクショ画像。',
      en: 'Upload exported archive JSON/TXT, paste recent posts, or attach screenshots.',
    },
    oauthStatus: 'slot-ready',
    oauthNote: {
      ja: 'OAuth 連携枠（未接続）：APIプラン契約時に接続モジュールを差し替え可能。',
      en: 'OAuth plugin slot (inactive): ready for X API v2 connector when needed.',
    },
  },
  {
    id: 'instagram',
    name: 'Instagram',
    importFormats: ['JSON', 'PNG/JPG', 'TXT'],
    importGuide: {
      ja: 'アカウントセンターのデータ書き出し JSON、プロフィール/キャプションのスクショ画像。',
      en: 'Upload JSON export from Accounts Center or profile/caption screenshots.',
    },
    oauthStatus: 'slot-ready',
    oauthNote: {
      ja: 'OAuth 連携枠（未接続）：Meta審査完了後に Graph API アダプターを接続可能。',
      en: 'OAuth plugin slot (inactive): ready for Meta Graph API adapter later.',
    },
  },
];
