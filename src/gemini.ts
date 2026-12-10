import { createInitialFsrs } from './srs';
import type { AiTelemetryPayload } from './weakness';
import type {
  AiAssessment,
  CardKind,
  ConfusionCardDraft,
  Milestone,
  QuizQuestion,
  SkillArea,
  SkillStat,
  StudyCard,
} from './types';

const API_KEY_STORAGE = 'nihongo-path:gemini-api-key';
const MODEL_STORAGE = 'nihongo-path:gemini-model';
export const DEFAULT_GEMINI_MODEL = 'gemini-3.6-flash';
export const GEMINI_MODEL_OPTIONS = [
  'gemini-3.6-flash',
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
] as const;
const LEGACY_MODELS = new Set(['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-2.0-flash', 'gemini-4-argon']);
const COOLDOWN_MS = 3 * 60 * 1000;
const degradedUntil = new Map<string, number>();

export function clearGeminiCooldowns(): void {
  degradedUntil.clear();
}

/** Pick the fastest supported thinking_level per model so JSON tasks avoid high-thinking timeouts. */
export function thinkingLevelForModel(model: string): 'low' | 'minimal' | undefined {
  if (model.includes('flash-lite')) return 'minimal';
  if (model.startsWith('gemini-4-') || model.startsWith('gemini-3.8-') || model.startsWith('gemini-3.6-')) {
    return 'low';
  }
  return undefined;
}

/** Order primary + fallback models, moving models in temporary 503/429 cooldown to the back. */
export function buildModelCandidates(
  primary: string,
  cooldowns: ReadonlyMap<string, number> = degradedUntil,
  nowMs = Date.now(),
): string[] {
  const clean = primary.trim() || DEFAULT_GEMINI_MODEL;
  const all = [clean, ...GEMINI_MODEL_OPTIONS.filter((m) => m !== clean)];
  const healthy: string[] = [];
  const cooled: string[] = [];
  for (const m of all) {
    if ((cooldowns.get(m) ?? 0) > nowMs) cooled.push(m);
    else healthy.push(m);
  }
  return [...healthy, ...cooled];
}

const NATURAL_JP_GUIDELINES =
  'Quy tắc tiếng Nhật tự nhiên & Hán-Việt (bắt buộc): dùng cách diễn đạt tự nhiên như đề JLPT N3–N2 thật, tránh văn dịch máy (tránh lạm dụng 〜することができる khi thể khả năng ngắn gọn hơn), mỗi câu ví dụ ngắn gọn dưới 45 ký tự, thống nhất thể văn trong cùng câu. Với mọi từ có chữ Hán, luôn khai thác âm Hán-Việt ghép từ trong phần notes/explanation để học viên Việt Nam nhớ sâu (VD: 把握 = BÁ + ÁC → nắm giữ, phân biệt 影響 Ảnh hưởng vs 営業 Doanh nghiệp).';

export function loadGeminiConfig(): { apiKey: string; model: string } {
  try {
    const savedModel = localStorage.getItem(MODEL_STORAGE);
    const model = !savedModel || LEGACY_MODELS.has(savedModel) ? DEFAULT_GEMINI_MODEL : savedModel;
    return {
      apiKey: localStorage.getItem(API_KEY_STORAGE) ?? '',
      model,
    };
  } catch {
    return { apiKey: '', model: DEFAULT_GEMINI_MODEL };
  }
}

export function saveGeminiConfig(apiKey: string, model: string): void {
  localStorage.setItem(API_KEY_STORAGE, apiKey.trim());
  localStorage.setItem(MODEL_STORAGE, model.trim() || DEFAULT_GEMINI_MODEL);
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function normalizeSkill(v: unknown): SkillArea {
  return v === 'Kanji' || v === 'Từ vựng' || v === 'Đồng nghĩa' || v === 'Ngữ pháp' || v === 'Đọc hiểu'
    ? v
    : 'Từ vựng';
}

function normalizeKind(v: unknown): CardKind {
  return v === 'Kanji' || v === 'Từ vựng' || v === 'Ngữ pháp' ? v : 'Từ vựng';
}

function normalizeLevel(v: unknown): 'N3' | 'N2' {
  return v === 'N2' ? 'N2' : 'N3';
}

function clampPct(v: unknown, fallback = 50): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

/** Extract JSON cleanly even if a model wraps output in markdown code fences. */
export function parseJsonText(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return JSON.parse(fenced ? fenced[1] : trimmed);
}

/** Extract final model text from a Gemini Interactions API v1 response (`steps` schema). */
export function extractInteractionText(data: unknown): string {
  if (!isObj(data)) throw new Error('Phản hồi Gemini không hợp lệ.');
  if (typeof data.output_text === 'string' && data.output_text.trim()) {
    return data.output_text;
  }
  if (Array.isArray(data.steps)) {
    const parts: string[] = [];
    for (let i = data.steps.length - 1; i >= 0; i--) {
      const step = data.steps[i];
      if (!isObj(step) || step.type !== 'model_output' || !Array.isArray(step.content)) continue;
      for (const item of step.content) {
        if (isObj(item) && item.type === 'text' && typeof item.text === 'string') {
          parts.push(item.text);
        }
      }
      if (parts.length > 0) return parts.join('');
    }
  }
  throw new Error('Gemini không trả về nội dung JSON.');
}

const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function callGeminiJson(
  apiKey: string,
  model: string,
  prompt: string,
  systemInstruction?: string,
  options?: { retryDelayMs?: number },
): Promise<{ data: unknown; model: string }> {
  const key = apiKey.trim();
  if (!key) throw new Error('Chưa nhập Gemini API Key trong mục Đồng bộ & AI.');

  const retryDelayMs = options?.retryDelayMs ?? 1800;
  let candidates = buildModelCandidates(model);
  let lastError = 'Không thể kết nối Gemini API.';
  let allTransient = true;
  const attempted = new Set<string>();

  for (let round = 0; round < 2; round++) {
    if (round === 1) {
      if (candidates.length === 0) break;
      await sleep(retryDelayMs);
    }

    const nextRoundCandidates: string[] = [];
    for (const m of candidates) {
      attempted.add(m);
      const url = `https://generativelanguage.googleapis.com/v1/interactions?key=${encodeURIComponent(key)}`;
      const thinkingLevel = thinkingLevelForModel(m);
      const generationConfig: Record<string, unknown> = { temperature: 0.45 };
      if (thinkingLevel) generationConfig.thinking_level = thinkingLevel;

      const body: Record<string, unknown> = {
        model: m,
        store: false,
        input: prompt,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
        },
        generation_config: generationConfig,
      };
      if (systemInstruction) body.system_instruction = systemInstruction;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 35_000);
      let res: Response;
      try {
        res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          degradedUntil.set(m, Date.now() + COOLDOWN_MS);
          nextRoundCandidates.push(m);
          lastError = `Kết nối Gemini (${m}) quá 35 giây.`;
          continue;
        }
        throw err;
      } finally {
        clearTimeout(timer);
      }

      if (res.ok) {
        degradedUntil.delete(m);
        const raw = await res.json();
        return { data: parseJsonText(extractInteractionText(raw)), model: m };
      }

      let detail = `HTTP ${res.status}`;
      try {
        const errJson = await res.json();
        detail = errJson?.error?.message || detail;
      } catch {
        // keep status code
      }
      lastError = `Gemini API (${m}) lỗi: ${detail}`;

      if (res.status === 404) {
        degradedUntil.set(m, Date.now() + COOLDOWN_MS);
        continue;
      }
      if (RETRYABLE_STATUSES.has(res.status)) {
        degradedUntil.set(m, Date.now() + COOLDOWN_MS);
        nextRoundCandidates.push(m);
        continue;
      }
      allTransient = false;
      throw new Error(lastError);
    }

    candidates = nextRoundCandidates;
  }

  if (allTransient && attempted.size > 0) {
    throw new Error(
      `Máy chủ Gemini đang quá tải tạm thời trên cả ${attempted.size} model dự phòng (${lastError}). Hãy đợi 10–15 giây rồi bấm lại, hoặc dùng "Luyện đề offline" trong lúc chờ.`,
    );
  }
  throw new Error(lastError);
}

export async function testGeminiConnection(apiKey: string, model: string): Promise<string> {
  const { data: raw, model: usedModel } = await callGeminiJson(
    apiKey,
    model,
    'Trả về đúng JSON: {"ok": true}',
  );
  if (!isObj(raw) || raw.ok !== true) {
    throw new Error('Phản hồi từ Gemini không đúng định dạng kiểm tra.');
  }
  return usedModel;
}

export interface AdaptiveCurriculumResult {
  milestone: Milestone;
  cards: StudyCard[];
  questions: QuizQuestion[];
}

export function parseQuizQuestionsResponse(raw: unknown, now = new Date()): QuizQuestion[] {
  const list = Array.isArray(raw) ? raw : isObj(raw) && Array.isArray(raw.questions) ? raw.questions : [];
  const ts = now.getTime();
  const out: QuizQuestion[] = [];

  for (let i = 0; i < list.length; i++) {
    const q = list[i];
    if (!isObj(q) || typeof q.prompt !== 'string' || !Array.isArray(q.options) || q.options.length !== 4) {
      continue;
    }
    const opts = q.options.map((o) => String(o).trim());
    if (opts.some((o) => !o)) continue;
    const idx = Number(q.correctIndex);
    if (idx !== 0 && idx !== 1 && idx !== 2 && idx !== 3) continue;

    const draft = isObj(q.cardDraft) ? q.cardDraft : {};
    const front = typeof draft.front === 'string' && draft.front.trim() ? draft.front.trim() : q.prompt.slice(0, 24);
    const meaning = typeof draft.meaning === 'string' && draft.meaning.trim() ? draft.meaning.trim() : opts[idx];

    out.push({
      id: `q-ai-${ts.toString(36)}-${i}`,
      level: normalizeLevel(q.level),
      skill: normalizeSkill(q.skill),
      prompt: q.prompt.trim(),
      passage: typeof q.passage === 'string' && q.passage.trim() ? q.passage.trim() : undefined,
      sentenceReading:
        typeof q.sentenceReading === 'string' && q.sentenceReading.trim()
          ? q.sentenceReading.trim()
          : undefined,
      sentenceMeaning:
        typeof q.sentenceMeaning === 'string' && q.sentenceMeaning.trim()
          ? q.sentenceMeaning.trim()
          : undefined,
      options: [opts[0], opts[1], opts[2], opts[3]],
      correctIndex: idx,
      explanation: typeof q.explanation === 'string' ? q.explanation.trim() : '',
      cardDraft: {
        front,
        reading: typeof draft.reading === 'string' ? draft.reading.trim() : '',
        meaning,
        example: typeof draft.example === 'string' ? draft.example.trim() : '',
        exampleMeaning: typeof draft.exampleMeaning === 'string' ? draft.exampleMeaning.trim() : '',
        notes: typeof draft.notes === 'string' ? draft.notes.trim() : '',
        kind: normalizeKind(draft.kind),
      },
      createdAt: ts + i,
      source: 'ai',
    });
  }
  return out;
}

/** Validate untrusted AI JSON for curriculum updates before writing to user state. */
export function parseAdaptiveCurriculumResponse(
  raw: unknown,
  nextOrder: number,
  now = new Date(),
): AdaptiveCurriculumResult {
  if (!isObj(raw) || !isObj(raw.milestone) || !Array.isArray(raw.cards)) {
    throw new Error('Dữ liệu lộ trình AI trả về thiếu milestone hoặc cards.');
  }
  const ts = now.getTime();
  const msId = `ms-ai-${ts.toString(36)}`;
  const rawTasks = Array.isArray(raw.milestone.tasks) ? raw.milestone.tasks : [];

  const milestone: Milestone = {
    id: msId,
    title:
      typeof raw.milestone.title === 'string' && raw.milestone.title.trim()
        ? raw.milestone.title.trim()
        : 'Chặng củng cố điểm yếu (AI)',
    level: normalizeLevel(raw.milestone.level),
    description: typeof raw.milestone.description === 'string' ? raw.milestone.description.trim() : '',
    order: nextOrder,
    tasks: rawTasks
      .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      .slice(0, 5)
      .map((text, idx) => ({ id: `${msId}-t${idx}`, text: text.trim(), done: false })),
    updatedAt: ts,
  };

  const cards: StudyCard[] = [];
  for (let i = 0; i < raw.cards.length; i++) {
    const c = raw.cards[i];
    if (!isObj(c) || typeof c.front !== 'string' || typeof c.meaning !== 'string') continue;
    const front = c.front.trim();
    const meaning = c.meaning.trim();
    if (!front || !meaning) continue;
    cards.push({
      id: `card-ai-${ts.toString(36)}-${i}`,
      front,
      reading: typeof c.reading === 'string' ? c.reading.trim() : '',
      meaning,
      example: typeof c.example === 'string' ? c.example.trim() : '',
      exampleMeaning: typeof c.exampleMeaning === 'string' ? c.exampleMeaning.trim() : '',
      notes: typeof c.notes === 'string' ? c.notes.trim() : '',
      level: normalizeLevel(c.level),
      kind: normalizeKind(c.kind),
      milestoneId: msId,
      fsrs: createInitialFsrs(now),
      createdAt: ts + i,
      updatedAt: ts + i,
    });
  }

  const questions = parseQuizQuestionsResponse(raw.questions, now);
  if (cards.length === 0 && questions.length === 0) {
    throw new Error('AI không tạo được thẻ hoặc câu hỏi hợp lệ nào.');
  }

  return { milestone, cards, questions };
}

/** Validate untrusted AI JSON for structured Personal Level Report + Confusion-Pair Cards. */
export function parseAiAssessmentResponse(raw: unknown, now = new Date()): AiAssessment {
  if (!isObj(raw) || typeof raw.summary !== 'string' || !raw.summary.trim()) {
    throw new Error('Phản hồi báo cáo năng lực AI thiếu phần tóm tắt.');
  }
  const ts = now.getTime();
  const topGaps = Array.isArray(raw.topGaps)
    ? raw.topGaps
        .filter((g): g is string => typeof g === 'string' && g.trim().length > 0)
        .map((g) => g.trim())
        .slice(0, 4)
    : [];
  const next7DaysPlan = Array.isArray(raw.next7DaysPlan)
    ? raw.next7DaysPlan
        .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
        .map((p) => p.trim())
        .slice(0, 4)
    : [];

  const confusionCards: ConfusionCardDraft[] = [];
  if (Array.isArray(raw.confusionCards)) {
    for (const c of raw.confusionCards) {
      if (!isObj(c) || typeof c.front !== 'string' || typeof c.meaning !== 'string') continue;
      const front = c.front.trim();
      const meaning = c.meaning.trim();
      if (!front || !meaning) continue;
      confusionCards.push({
        front,
        reading: typeof c.reading === 'string' ? c.reading.trim() : '',
        meaning,
        example: typeof c.example === 'string' ? c.example.trim() : '',
        exampleMeaning: typeof c.exampleMeaning === 'string' ? c.exampleMeaning.trim() : '',
        notes: typeof c.notes === 'string' ? c.notes.trim() : '',
        kind: normalizeKind(c.kind),
        level: normalizeLevel(c.level),
      });
    }
  }

  const followUpQuestions = parseQuizQuestionsResponse(raw.followUpQuestions, now);

  return {
    id: `assess-${ts.toString(36)}`,
    createdAt: ts,
    n3Estimate: clampPct(raw.n3Estimate, 60),
    n2Estimate: clampPct(raw.n2Estimate, 30),
    summary: raw.summary.trim(),
    topGaps,
    next7DaysPlan,
    confusionCards,
    followUpQuestions,
  };
}

export async function generateLevelAssessment(params: {
  apiKey: string;
  model: string;
  telemetry: AiTelemetryPayload;
  existingFronts: string[];
}): Promise<AiAssessment> {
  const prompt = `Diagnose this Vietnamese learner's JLPT N3->N2 level from the exact JSON telemetry below and output Vietnamese feedback + Japanese study items.
TELEMETRY_JSON:
${JSON.stringify(params.telemetry)}

AVOID_DUPLICATE_FRONTS:
${JSON.stringify(params.existingFronts.slice(0, 35))}

ANALYSIS RULES:
- Read recent_attempts ([level, skill, item, ok(1|0), sec, wrong->right]), skills (n3_quiz vs n2_quiz, avg_sec, slow_gt25s), slow_correct_items (>25s hesitation), confusions, and FSRS leeches.
- If confidence.total_quiz_q < 20 (confidence.level is "low" or "none"), explicitly note in "summary" that this is a preliminary estimate and recommend finishing the 20-question placement check.
- All learner-facing text (summary, topGaps, next7DaysPlan, meaning, exampleMeaning, notes, explanation) MUST be concise natural Vietnamese; Japanese text must be natural JLPT N3-N2 Japanese.

Return strict JSON:
{
  "n3Estimate": 0-100,
  "n2Estimate": 0-100,
  "summary": "2-3 câu đánh giá thực chất năng lực hiện tại bằng tiếng Việt",
  "topGaps": ["Lỗ hổng cụ thể 1", "Lỗ hổng cụ thể 2", "Lỗ hổng cụ thể 3"],
  "next7DaysPlan": ["Hành động cụ thể 1", "Hành động cụ thể 2", "Hành động cụ thể 3"],
  "confusionCards": [
    {
      "front": "Cặp phân biệt ngắn gọn, VD: にもかかわらず vs にかかわらず",
      "reading": "hiragana cho cả 2 mục",
      "meaning": "Phân biệt rõ nghĩa 2 mục trong 1 câu ngắn",
      "example": "2 câu ví dụ tiếng Nhật ngắn đặt cạnh nhau",
      "exampleMeaning": "Dịch tiếng Việt ngắn gọn",
      "notes": "Mẹo phân biệt nhanh + Hán-Việt khi thi",
      "level": "N3 hoặc N2",
      "kind": "Từ vựng | Kanji | Ngữ pháp"
    }
  ],
  "followUpQuestions": [
    {
      "level": "N3 hoặc N2",
      "skill": "Kanji | Từ vựng | Ngữ pháp | Đọc hiểu",
      "passage": "Đoạn văn ngắn nếu là Đọc hiểu, không thì chuỗi rỗng",
      "prompt": "Câu hỏi kiểm chứng đúng điểm yếu hoặc mục chậm >25s",
      "options": ["A", "B", "C", "D"],
      "correctIndex": 0,
      "explanation": "Giải thích tiếng Việt ngắn gọn",
      "cardDraft": { "front": "...", "reading": "...", "meaning": "...", "example": "...", "exampleMeaning": "...", "notes": "...", "kind": "Từ vựng | Kanji | Ngữ pháp" }
    }
  ]
}
Generate 4 confusionCards and 5 followUpQuestions directly targeting observed errors and slow_correct_items.`;

  const { data: raw } = await callGeminiJson(
    params.apiKey,
    params.model,
    prompt,
    `You are a precision JLPT N3-N2 diagnostic coach for Vietnamese learners. Ground every judgment strictly in TELEMETRY_JSON without over-extrapolating. ${NATURAL_JP_GUIDELINES}`,
  );
  return parseAiAssessmentResponse(raw);
}

export async function generateAdaptiveCurriculum(params: {
  apiKey: string;
  model: string;
  telemetry: AiTelemetryPayload;
  existingCardFronts: string[];
  targetLevel: 'N3' | 'N2' | 'ALL';
  nextOrder: number;
}): Promise<AdaptiveCurriculumResult> {
  const levelHint = params.targetLevel === 'ALL' ? 'N3->N2 transition' : params.targetLevel;
  const prompt = `Build 1 adaptive reinforcement milestone + 6 flashcards + 4 JLPT ${levelHint} quiz questions tailored to TELEMETRY_JSON.
TELEMETRY_JSON:
${JSON.stringify(params.telemetry)}

AVOID_DUPLICATE_FRONTS:
${JSON.stringify(params.existingCardFronts.slice(0, 40))}

Target readiness.priority_skill, confusions, slow_correct_items (>25s), and FSRS leeches. Output learner-facing text in concise Vietnamese and natural JLPT Japanese.
Return strict JSON:
{
  "milestone": { "title": "...", "level": "N3 hoặc N2", "description": "...", "tasks": ["...", "..."] },
  "cards": [{ "front": "...", "reading": "...", "meaning": "...", "example": "...", "exampleMeaning": "...", "notes": "...", "level": "N3 hoặc N2", "kind": "Từ vựng | Kanji | Ngữ pháp" }],
  "questions": [{ "level": "N3 hoặc N2", "skill": "Kanji | Từ vựng | Ngữ pháp | Đọc hiểu", "passage": "", "prompt": "...", "options": ["A","B","C","D"], "correctIndex": 0, "explanation": "...", "cardDraft": { "front": "...", "reading": "...", "meaning": "...", "example": "...", "exampleMeaning": "...", "notes": "...", "kind": "Từ vựng | Kanji | Ngữ pháp" } }]
}`;

  const { data: raw } = await callGeminiJson(
    params.apiKey,
    params.model,
    prompt,
    `You are a JLPT N3-N2 curriculum designer for Vietnamese learners. Base every item on TELEMETRY_JSON. ${NATURAL_JP_GUIDELINES}`,
  );
  return parseAdaptiveCurriculumResponse(raw, params.nextOrder);
}

export async function generateAdaptiveQuiz(params: {
  apiKey: string;
  model: string;
  profile: SkillStat[];
  telemetry: AiTelemetryPayload;
  level: 'N3' | 'N2' | 'ALL';
  skill: SkillArea | 'AUTO_WEAK';
  count: 5 | 10 | 20;
}): Promise<QuizQuestion[]> {
  const prioritySkill = params.telemetry.readiness.priority_skill ?? params.profile[0]?.skill ?? 'Ngữ pháp';
  const sys = `You are a JLPT N3-N2 exam author for Vietnamese learners. Every question must have exactly 1 unambiguous correct answer and natural distractors calibrated to TELEMETRY_JSON (targeting errors, slow >25s areas, and current N3/N2 readiness). ${NATURAL_JP_GUIDELINES}`;
  const compactTelemetry = JSON.stringify({
    readiness: params.telemetry.readiness,
    skills: params.telemetry.skills,
    confusions: params.telemetry.confusions.slice(0, 6),
    slow_correct_items: params.telemetry.slow_correct_items.slice(0, 6),
    leeches: params.telemetry.leeches.slice(0, 8),
    recent_attempts: params.telemetry.recent_attempts.slice(0, 20),
  });

  const requestBatch = async (
    batchCount: number,
    batchLevel: 'N3' | 'N2' | 'ALL',
    batchNote: string,
  ): Promise<QuizQuestion[]> => {
    const levelText = batchLevel === 'ALL' ? 'N3 and N2 (balanced)' : batchLevel;
    const skillText =
      params.skill === 'AUTO_WEAK'
        ? batchCount >= 10
          ? `prioritize ${prioritySkill}, plus Đồng nghĩa (JLPT 言い換え contextual synonym paraphrase), Ngữ pháp nuance traps, and short Đọc hiểu passages calibrated to TELEMETRY_JSON`
          : `${prioritySkill} (and exact confusions / slow_correct_items >25s from TELEMETRY_JSON)`
        : params.skill === 'Đồng nghĩa'
          ? 'Đồng nghĩa (JLPT 言い換え / 似た意味の言葉): give a natural Japanese sentence with the target word/phrase inside 【...】, and 4 Japanese paraphrase options where exactly 1 matches the contextual meaning'
          : params.skill;

    const prompt = `Generate exactly ${batchCount} JLPT ${levelText} questions. Focus: ${skillText}. ${batchNote}
TELEMETRY_JSON:
${compactTelemetry}

Avoid repeating items already answered fast and right in recent_attempts; probe weak traps, confusions, and slow_correct_items. For skill "Đồng nghĩa", format prompt as "<Japanese sentence with 【target】>\\nTừ/cụm nào đồng nghĩa với 【target】 trong câu trên?" and set cardDraft.front to "<target> ≈ <correct synonym>". Output explanations and cardDraft meanings/notes in concise Vietnamese.
Return strict JSON:
{
  "questions": [{
    "level": "N3 hoặc N2",
    "skill": "Kanji | Từ vựng | Đồng nghĩa | Ngữ pháp | Đọc hiểu",
    "passage": "Đoạn văn ngắn 2-3 câu nếu skill là Đọc hiểu, không thì chuỗi rỗng",
    "prompt": "...",
    "sentenceReading": "Toàn bộ câu hoặc đoạn văn tiếng Nhật viết hoàn toàn bằng Hiragana (không để chữ Hán) để người học nhẩm đọc",
    "sentenceMeaning": "Dịch nghĩa tiếng Việt đầy đủ cả câu/đoạn văn tiếng Nhật",
    "options": ["A", "B", "C", "D"],
    "correctIndex": 0,
    "explanation": "Giải thích tiếng Việt ngắn gọn",
    "cardDraft": { "front": "...", "reading": "...", "meaning": "...", "example": "...", "exampleMeaning": "...", "notes": "...", "kind": "Từ vựng | Kanji | Ngữ pháp" }
  }]
}`;

    const { data: raw } = await callGeminiJson(params.apiKey, params.model, prompt, sys);
    return parseQuizQuestionsResponse(raw);
  };

  if (params.count === 20) {
    const levelA = params.level === 'ALL' ? 'N3' : params.level;
    const levelB = params.level === 'ALL' ? 'N2' : params.level;
    // Run sequentially to avoid Free-Tier concurrent burst 503/429 and preserve batchA if batchB fails.
    const batchA = await requestBatch(10, levelA, 'Phần 1/2: các chủ điểm cốt lõi khác nhau.');
    let batchB: QuizQuestion[] = [];
    try {
      batchB = await requestBatch(10, levelB, 'Phần 2/2: các chủ điểm phân hóa cao, không trùng phần 1.');
    } catch (err) {
      if (batchA.length === 0) throw err;
    }
    const combined = [...batchA, ...batchB];
    if (combined.length === 0) throw new Error('Gemini không trả về câu hỏi trắc nghiệm hợp lệ.');
    return combined;
  }

  const questions = await requestBatch(params.count, params.level, '');
  if (questions.length === 0) throw new Error('Gemini không trả về câu hỏi trắc nghiệm hợp lệ.');
  return questions;
}
