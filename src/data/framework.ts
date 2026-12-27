export type Locale = 'ja' | 'en';
export type DomainId = 'relationships' | 'business' | 'cognition' | 'introspection';
export type AxisId =
  | 'empathy'
  | 'boundaries'
  | 'trust'
  | 'stability'
  | 'entrepreneurial'
  | 'organizational'
  | 'monetization'
  | 'execution'
  | 'logic'
  | 'clockSpeed'
  | 'compression'
  | 'critical'
  | 'metacognition'
  | 'emotionLabeling'
  | 'biasAwareness'
  | 'learningLoop';

export interface BiText {
  ja: string;
  en: string;
}

export interface DomainDef {
  id: DomainId;
  label: BiText;
  short: BiText;
  desc: BiText;
  axes: AxisId[];
}

export interface AxisDef {
  id: AxisId;
  domain: DomainId;
  label: BiText;
  desc: BiText;
}

export interface QuestionDef {
  id: string;
  axis: AxisId;
  domain: DomainId;
  tier: 'quick' | 'deep';
  text: BiText;
}

export const DOMAINS: DomainDef[] = [
  {
    id: 'relationships',
    label: { ja: '人間関係性', en: 'Relationships' },
    short: { ja: '関係性', en: 'Rel' },
    desc: {
      ja: '傾聴・境界線・信頼形成・関係の安定性',
      en: 'Listening, boundaries, trust, and relational stability',
    },
    axes: ['empathy', 'boundaries', 'trust', 'stability'],
  },
  {
    id: 'business',
    label: { ja: 'ビジネス分野', en: 'Business' },
    short: { ja: 'ビジネス', en: 'Biz' },
    desc: {
      ja: '起業適性(0→1)・組織適性(1→10)・収益感覚・やり切り力',
      en: '0-to-1 founder fit, 1-to-10 org fit, monetization, and execution',
    },
    axes: ['entrepreneurial', 'organizational', 'monetization', 'execution'],
  },
  {
    id: 'cognition',
    label: { ja: '情報処理能力', en: 'Cognition' },
    short: { ja: '情報処理', en: 'Cog' },
    desc: {
      ja: '論理構造化・クロックサイクル・言語化圧縮・多角視点',
      en: 'Logic, clock cycle speed, compression, and multi-perspective thinking',
    },
    axes: ['logic', 'clockSpeed', 'compression', 'critical'],
  },
  {
    id: 'introspection',
    label: { ja: '自己内省系能力', en: 'Introspection' },
    short: { ja: '自己内省', en: 'Int' },
    desc: {
      ja: 'メタ認知・感情の言語化・バイアス自覚・修正ループ',
      en: 'Metacognition, emotional labeling, bias awareness, and learning loops',
    },
    axes: ['metacognition', 'emotionLabeling', 'biasAwareness', 'learningLoop'],
  },
];

export const AXES: AxisDef[] = [
  { id: 'empathy', domain: 'relationships', label: { ja: '傾聴・共感', en: 'Empathy & Listening' }, desc: { ja: '相手の意図や感情を先入観なく受け取れるか', en: 'Grasping others intent and feelings without jumping ahead' } },
  { id: 'boundaries', domain: 'relationships', label: { ja: '境界線・主張', en: 'Boundaries & Assertion' }, desc: { ja: '無理な要求を断り、自分の軸を保てるか', en: 'Saying no clearly while maintaining respect' } },
  { id: 'trust', domain: 'relationships', label: { ja: '信頼・巻き込み', en: 'Trust & Alignment' }, desc: { ja: '周囲と協力し、約束と期待を積み上げられるか', en: 'Building durable trust and mobilizing collaborators' } },
  { id: 'stability', domain: 'relationships', label: { ja: '関係の安定度', en: 'Relational Stability' }, desc: { ja: '摩擦や感情の波があっても関係を保てるか', en: 'Keeping relationships steady through conflict' } },

  { id: 'entrepreneurial', domain: 'business', label: { ja: '起業適性 (0→1)', en: 'Founder Fit (0→1)' }, desc: { ja: '不確実な状況で仮説を立て、新しい価値を作れるか', en: 'Creating new value under high uncertainty' } },
  { id: 'organizational', domain: 'business', label: { ja: '組織適性 (1→10)', en: 'Org Fit (1→10)' }, desc: { ja: '仕組みや役割の中で再現性ある成果を出せるか', en: 'Scaling repeatable outcomes inside a team structure' } },
  { id: 'monetization', domain: 'business', label: { ja: '価値・収益感覚', en: 'Value & Monetization' }, desc: { ja: '誰が何に対価を払うかを現実的に見抜けるか', en: 'Seeing what people truly pay for and why' } },
  { id: 'execution', domain: 'business', label: { ja: 'やり切り力', en: 'Execution Grit' }, desc: { ja: '計画を最後まで形にし、公開・完了まで運べるか', en: 'Shipping plans through friction to completion' } },

  { id: 'logic', domain: 'cognition', label: { ja: '論理構造化', en: 'Logical Structuring' }, desc: { ja: '前提・根拠・結論の筋道を整理して考え抜けるか', en: 'Separating premises, evidence, and conclusions cleanly' } },
  { id: 'clockSpeed', domain: 'cognition', label: { ja: 'クロックサイクル', en: 'Clock Cycle Speed' }, desc: { ja: '新しい情報を受け取ってから判断・返答までの速さ', en: 'Speed from new signal to coherent judgment' } },
  { id: 'compression', domain: 'cognition', label: { ja: '言語化・圧縮', en: 'Synthesis & Compression' }, desc: { ja: '複雑な話を短く構造的に要約・伝達できるか', en: 'Distilling complex ideas into crisp language' } },
  { id: 'critical', domain: 'cognition', label: { ja: '多角視点', en: 'Multi-Perspective' }, desc: { ja: '反対意見や別モデルを同時に保持して比較できるか', en: 'Holding competing mental models without rigidity' } },

  { id: 'metacognition', domain: 'introspection', label: { ja: 'メタ認知', en: 'Metacognition' }, desc: { ja: '自分の思考の癖や状態を一段上から観察できるか', en: 'Observing your own thought patterns from above' } },
  { id: 'emotionLabeling', domain: 'introspection', label: { ja: '感情の言語化', en: 'Emotion Labeling' }, desc: { ja: 'モヤモヤを具体的な感情名や原因に言い換えられるか', en: 'Naming exact emotions and triggers before reacting' } },
  { id: 'biasAwareness', domain: 'introspection', label: { ja: 'バイアス自覚', en: 'Bias Awareness' }, desc: { ja: '自分の思い込みや都合のいい解釈に気づけるか', en: 'Catching confirmation bias and blind spots early' } },
  { id: 'learningLoop', domain: 'introspection', label: { ja: '学習・修正ループ', en: 'Learning Loop' }, desc: { ja: '失敗やフィードバックから行動をすぐ更新できるか', en: 'Updating behavior quickly from feedback and errors' } },
];

export const AXIS_MAP: Record<AxisId, AxisDef> = AXES.reduce((acc, a) => {
  acc[a.id] = a;
  return acc;
}, {} as Record<AxisId, AxisDef>);

export const QUESTIONS: QuestionDef[] = [
  // Quick tier (16 questions — 1 per axis)
  { id: 'q_empathy_1', axis: 'empathy', domain: 'relationships', tier: 'quick', text: { ja: '相手の話を遮らず、結論を急がずに背景まで聞ける。', en: 'I listen to the full context before jumping to conclusions or solutions.' } },
  { id: 'q_boundaries_1', axis: 'boundaries', domain: 'relationships', tier: 'quick', text: { ja: '引き受けられない頼みごとを、罪悪感に流されず断れる。', en: 'I can decline unreasonable requests clearly without excessive guilt.' } },
  { id: 'q_trust_1', axis: 'trust', domain: 'relationships', tier: 'quick', text: { ja: '約束・締切・期待値の変化を早めに相手へ共有している。', en: 'I proactively flag changing expectations and commitments early.' } },
  { id: 'q_stability_1', axis: 'stability', domain: 'relationships', tier: 'quick', text: { ja: '意見がぶつかっても、人間関係そのものを切らずに修復できる。', en: 'After disagreements, I repair the relationship rather than shutting down.' } },

  { id: 'q_ent_1', axis: 'entrepreneurial', domain: 'business', tier: 'quick', text: { ja: '正解が無いテーマでも、小さく試作して仮説検証を始める。', en: 'Even with no clear playbook, I prototype quickly to test hypotheses.' } },
  { id: 'q_org_1', axis: 'organizational', domain: 'business', tier: 'quick', text: { ja: '手順を標準化し、他人が再現できる形でチームを前に進められる。', en: 'I standardize workflows so teams can reproduce results reliably.' } },
  { id: 'q_mon_1', axis: 'monetization', domain: 'business', tier: 'quick', text: { ja: '作る前に「誰が・いくら・なぜ払うか」を具体的に言語化できる。', en: 'Before building, I can articulate who pays, how much, and why.' } },
  { id: 'q_exe_1', axis: 'execution', domain: 'business', tier: 'quick', text: { ja: '思いつきで終わらせず、公開・納品・完了までやり切れる。', en: 'I consistently drive ideas all the way to shipping and completion.' } },

  { id: 'q_log_1', axis: 'logic', domain: 'cognition', tier: 'quick', text: { ja: '議論が散らかった時、事実・推測・意見を分けて整理できる。', en: 'When discussions scatter, I separate facts, assumptions, and opinions.' } },
  { id: 'q_clk_1', axis: 'clockSpeed', domain: 'cognition', tier: 'quick', text: { ja: '未知の論点や長い文章でも、要点を短時間で掴んで即応できる。', en: 'I rapidly digest unfamiliar topics or long texts and respond coherently.' } },
  { id: 'q_cmp_1', axis: 'compression', domain: 'cognition', tier: 'quick', text: { ja: '複雑な仕組みを、1〜2文の結論や身近なたとえに圧縮できる。', en: 'I compress complex systems into 1–2 crisp sentences or analogies.' } },
  { id: 'q_cri_1', axis: 'critical', domain: 'cognition', tier: 'quick', text: { ja: '自分の第一案に反論し、別角度のメリット・欠点を検討する。', en: 'I deliberately argue against my first draft from other perspectives.' } },

  { id: 'q_meta_1', axis: 'metacognition', domain: 'introspection', tier: 'quick', text: { ja: '焦りや疲労で判断力が落ちていることに、その場で気づける。', en: 'I notice in real time when stress or fatigue degrades my judgment.' } },
  { id: 'q_emo_1', axis: 'emotionLabeling', domain: 'introspection', tier: 'quick', text: { ja: 'イライラや不安を「何が怖い・嫌なのか」まで言葉にできる。', en: 'I can translate vague discomfort into specific emotions and causes.' } },
  { id: 'q_bias_1', axis: 'biasAwareness', domain: 'introspection', tier: 'quick', text: { ja: '自分に都合の良い情報ばかり集めていないか点検している。', en: 'I check whether I am cherry-picking information that confirms my view.' } },
  { id: 'q_lrn_1', axis: 'learningLoop', domain: 'introspection', tier: 'quick', text: { ja: '失敗から1週間以内に、やり方や環境を具体的に変えている。', en: 'After mistakes, I change my process or environment within a week.' } },

  // Deep tier (16 extra questions)
  { id: 'q_empathy_2', axis: 'empathy', domain: 'relationships', tier: 'deep', text: { ja: '言葉の表面だけでなく、相手が言わずに残した懸念にも気づきやすい。', en: 'I pick up unspoken concerns behind what people literally say.' } },
  { id: 'q_boundaries_2', axis: 'boundaries', domain: 'relationships', tier: 'deep', text: { ja: '自分の時間や集中を守るための連絡ルールを相手に伝えられる。', en: 'I clearly communicate boundaries around my time and focus.' } },
  { id: 'q_trust_2', axis: 'trust', domain: 'relationships', tier: 'deep', text: { ja: '異なる専門分野の人同士をつなぎ、合意形成をリードできる。', en: 'I bridge people with different backgrounds toward shared decisions.' } },
  { id: 'q_stability_2', axis: 'stability', domain: 'relationships', tier: 'deep', text: { ja: '親しい相手に対しても、不機嫌や沈黙で押し切らず対話できる。', en: 'Even with close ones, I choose dialogue over silence or moodiness.' } },

  { id: 'q_ent_2', axis: 'entrepreneurial', domain: 'business', tier: 'deep', text: { ja: '既存のルールや業界常識を疑い、逆張りの打ち手を構想できる。', en: 'I question industry defaults and design contrarian approaches.' } },
  { id: 'q_org_2', axis: 'organizational', domain: 'business', tier: 'deep', text: { ja: '定例の進行・ドキュメント整備・進捗管理を安定して回せる。', en: 'I reliably run cadences, documentation, and progress tracking.' } },
  { id: 'q_mon_2', axis: 'monetization', domain: 'business', tier: 'deep', text: { ja: '費用対効果や時間単価を意識し、やらないことにも線を引ける。', en: 'I weigh ROI and opportunity cost to cut low-leverage work.' } },
  { id: 'q_exe_2', axis: 'execution', domain: 'business', tier: 'deep', text: { ja: 'モチベーションが低い日でも、最小限の一歩を前に進められる。', en: 'On low-motivation days, I still move a concrete step forward.' } },

  { id: 'q_log_2', axis: 'logic', domain: 'cognition', tier: 'deep', text: { ja: '因果関係と単なる相関を混同しないように意識して推論する。', en: 'I distinguish causation from mere correlation when reasoning.' } },
  { id: 'q_clk_2', axis: 'clockSpeed', domain: 'cognition', tier: 'deep', text: { ja: '複数タスクや論点を切り替えながら、思考の鮮度を保って処理できる。', en: 'I switch between multiple threads quickly without losing sharpness.' } },
  { id: 'q_cmp_2', axis: 'compression', domain: 'cognition', tier: 'deep', text: { ja: '相手のレベルに合わせて、専門用語の言い換えと抽象度を調整できる。', en: 'I adapt abstraction level and jargon cleanly to my audience.' } },
  { id: 'q_cri_2', axis: 'critical', domain: 'cognition', tier: 'deep', text: { ja: '短期の正しさと長期の副作用を並べて意思決定できる。', en: 'I weigh short-term wins against long-term second-order effects.' } },

  { id: 'q_meta_2', axis: 'metacognition', domain: 'introspection', tier: 'deep', text: { ja: '自分の強みが「裏目に出る場面」を具体例つきで言える。', en: 'I can name concrete scenarios where my strengths become liabilities.' } },
  { id: 'q_emo_2', axis: 'emotionLabeling', domain: 'introspection', tier: 'deep', text: { ja: '怒りや焦りの奥にある期待・疲れ・防衛反応を切り分けられる。', en: 'I separate underlying expectations or fatigue behind anger or urgency.' } },
  { id: 'q_bias_2', axis: 'biasAwareness', domain: 'introspection', tier: 'deep', text: { ja: '過去の成功体験が、今の判断を縛っていないか見直せる。', en: 'I check whether past successes are blinding me to current shifts.' } },
  { id: 'q_lrn_2', axis: 'learningLoop', domain: 'introspection', tier: 'deep', text: { ja: '厳しい指摘を受けた時、防衛より先に「使える1点」を拾える。', en: 'When given harsh feedback, I extract usable signal before defending.' } },
];

export const AXIS_IDS: AxisId[] = AXES.map((a) => a.id);
export const DOMAIN_IDS: DomainId[] = DOMAINS.map((d) => d.id);
