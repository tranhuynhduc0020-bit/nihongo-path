import { describe, expect, it, vi } from 'vitest';
import {
  buildModelCandidates,
  callGeminiJson,
  clearGeminiCooldowns,
  extractInteractionText,
  parseAdaptiveCurriculumResponse,
  parseAiAssessmentResponse,
  parseJsonText,
  thinkingLevelForModel,
} from './gemini';
import { BUILTIN_QUESTIONS } from './quizBank';
import { createSeedState, mergeBuiltInStarterPack } from './seed';
import {
  buildTodayCramDeck,
  computeSmartNewCap,
  computeStreak,
  countDailyReviewLoad,
  countNewReviewsToday,
  countReviewsToday,
  creditFlashcardFromQuiz,
  getStudyQueue,
  localDateKey,
  previewIntervals,
  reviewCard,
  spreadOverdueBacklog,
} from './srs';
import {
  buildSyncPayload,
  loadPersistedState,
  mergeStates,
  saveLocalState,
  savePersistedState,
  validateSyncPayload,
} from './sync';
import { enrollVocabBatch, parseBulkCsvCards, type CompactVocabRow } from './vocabPacks';
import {
  decomposeKanji,
  extractKanjiChars,
  findRelatedCompounds,
  formatHanVietCompound,
  type KanjiHvMap,
} from './kanjiHv';
import {
  assembleAdaptiveOfflineQuiz,
  computeNextAdaptiveLevel,
  generateOfflineSynonymQuestions,
  generateOfflineVocabKanjiQuestions,
  generateReadingDistractors,
} from './offlineQuizGen';
import { CONTEXT_QUESTIONS, STAR_QUESTIONS } from './contextStarBank';
import { GRAMMAR_QUESTIONS } from './grammarBank';
import {
  LONG_TERM_CONTEXT_QUESTIONS,
  LONG_TERM_GRAMMAR_QUESTIONS,
  LONG_TERM_STAR_QUESTIONS,
} from './longTermBank';
import { LONG_TERM_READING_QUESTIONS } from './longTermReadingBank';
import { READING_QUESTIONS } from './readingBank';
import {
  WEB_CONTEXT_QUESTIONS,
  WEB_GRAMMAR_QUESTIONS,
  WEB_STAR_QUESTIONS,
} from './webExpandedBank';
import { WEB_READING_QUESTIONS } from './webExpandedReadingBank';
import {
  buildOfflineVocabDict,
  parseRubySegments,
  rubyToHiragana,
  stripRuby,
  tokenizePassageForTap,
  tokenizeRubyPassageForTap,
} from './readingRuby';
import { SYNONYM_QUESTIONS } from './synonymBank';
import { prepareJapaneseSpeechText } from './tts';
import {
  NEXT_TRACK,
  TRACK_PAIRS,
  buildAiTelemetryPayload,
  computeLevelPromotion,
  computeReadinessSummary,
  computeSkillProfile,
  createCardFromQuestion,
  createDrillCardsFromMissed,
  getSlowThresholdMs,
  getWeakestSkill,
  isLeechCard,
  selectAdaptiveQuestions,
  selectPlacementQuestions,
} from './weakness';

describe('FSRS recall scheduling', () => {
  it('advances due date on Good/Easy and prioritizes overdue reviews before new cards', () => {
    const t0 = new Date('2026-12-03T08:00:00Z');
    const state = createSeedState(t0);
    const first = state.cards[0];

    const previews = previewIntervals(first, t0);
    expect(previews[1]).toBeTruthy();
    expect(previews[4]).toBeTruthy();

    const { card: reviewedGood, log } = reviewCard(first, 3, t0);
    expect(log.grade).toBe(3);
    expect(new Date(reviewedGood.fsrs.due).getTime()).toBeGreaterThan(t0.getTime());

    const future = new Date(new Date(reviewedGood.fsrs.due).getTime() + 60_000);
    const queue = getStudyQueue([state.cards[1], reviewedGood], {}, future);
    expect(queue[0].id).toBe(reviewedGood.id);
  });

  it('computes consecutive daily streak correctly', () => {
    const now = new Date('2026-12-03T12:00:00');
    const logs = [
      { id: '1', cardId: 'c1', grade: 3 as const, reviewedAt: new Date('2026-12-01T09:00:00').getTime() },
      { id: '2', cardId: 'c1', grade: 3 as const, reviewedAt: new Date('2026-12-02T18:00:00').getTime() },
      { id: '3', cardId: 'c1', grade: 4 as const, reviewedAt: new Date('2026-12-03T08:00:00').getTime() },
    ];
    expect(computeStreak(logs, now)).toBe(3);
  });
});

describe('3-layer level tracking, placement check & confusion log', () => {
  it('returns null (unmeasured) before any signals exist and builds a balanced 20-question placement check (10 N3 + 10 N2)', () => {
    const state = createSeedState(new Date('2026-12-03T08:00:00Z'));
    const profile = computeSkillProfile(state.cards, [], []);
    expect(profile.every((s) => s.score === null)).toBe(true);
    expect(getWeakestSkill(profile)).toBeNull();
    expect(computeReadinessSummary(state.cards, [], []).confidence).toBe('none');

    const placement = selectPlacementQuestions(BUILTIN_QUESTIONS);
    expect(placement).toHaveLength(20);
    expect(placement.filter((q) => q.level === 'N3')).toHaveLength(10);
    expect(placement.filter((q) => q.level === 'N2')).toHaveLength(10);
    expect(placement.filter((q) => q.skill === 'Kanji')).toHaveLength(2);
    expect(placement.filter((q) => q.skill === 'Ngữ cảnh')).toHaveLength(4);
    expect(placement.filter((q) => q.skill === 'Sắp xếp ★')).toHaveLength(4);
    expect(placement.filter((q) => q.skill === 'Đọc hiểu')).toHaveLength(2);
  });

  it('tracks reaction speed, separate N3/N2 readiness, leech cards, and confusion pairs', () => {
    const t0 = new Date('2026-12-03T08:00:00Z');
    const state = createSeedState(t0);
    // Mark card 0 as a leech (2 lapses)
    state.cards[0] = { ...state.cards[0], fsrs: { ...state.cards[0].fsrs, lapses: 2, reps: 4 } };
    expect(isLeechCard(state.cards[0])).toBe(true);

    const missedQ = BUILTIN_QUESTIONS.find((q) => q.id === 'q-n2-gram-1')!;
    const passedQ = BUILTIN_QUESTIONS.find((q) => q.id === 'q-n3-kanji-1')!;

    const attempts = [
      {
        id: 'a1',
        questionId: missedQ.id,
        level: missedQ.level,
        skill: missedQ.skill,
        correct: false,
        selectedIndex: 2,
        answeredAt: 100,
        responseMs: 31_000,
        chosenOption: missedQ.options[2],
        correctOption: missedQ.options[missedQ.correctIndex],
        itemFront: missedQ.cardDraft.front,
        isPlacement: true,
      },
      {
        id: 'a2',
        questionId: passedQ.id,
        level: passedQ.level,
        skill: passedQ.skill,
        correct: true,
        selectedIndex: passedQ.correctIndex,
        answeredAt: 200,
        responseMs: 6_000,
        chosenOption: passedQ.options[passedQ.correctIndex],
        correctOption: passedQ.options[passedQ.correctIndex],
        itemFront: passedQ.cardDraft.front,
        isPlacement: true,
      },
    ];

    const profile = computeSkillProfile(state.cards, [], attempts);
    expect(getWeakestSkill(profile)?.skill).toBe('Ngữ pháp');
    expect(profile[0].slowCount).toBe(1);

    const readiness = computeReadinessSummary(state.cards, [], attempts);
    expect(readiness.n3Score).toBe(100);
    expect(readiness.n2Score).toBe(0);
    expect(readiness.leechCount).toBe(1);
    expect(readiness.slowAnswerCount).toBe(1);
    expect(readiness.hasPlacement).toBe(true);
    expect(readiness.topConfusions).toHaveLength(1);
    expect(readiness.topConfusions[0].chosenOption).toBe(missedQ.options[2]);

    const nextQuiz = selectAdaptiveQuestions(BUILTIN_QUESTIONS, attempts, profile, {
      level: 'ALL',
      skill: 'AUTO_WEAK',
      count: 3,
      rand: () => 0.4,
    });
    // Weakest skill (Ngữ pháp) is still targeted, with fresh UNSEEN questions ahead of answered ones
    expect(nextQuiz[0].skill).toBe('Ngữ pháp');
    expect(nextQuiz.every((q) => q.id !== missedQ.id && q.id !== passedQ.id)).toBe(true);
  });

  it('creates an FSRS flashcard from a missed quiz question and avoids duplicates', () => {
    const t0 = new Date('2026-12-03T08:00:00Z');
    const q = BUILTIN_QUESTIONS.find((item) => item.id === 'q-n3-vocab-1')!;
    const state = createSeedState(t0);

    const created = createCardFromQuestion(q, state.cards, 'ms-weak-reinforce', t0);
    expect(created).not.toBeNull();
    expect(created?.front).toBe('単純');

    const duplicate = createCardFromQuestion(q, [...state.cards, created!], 'ms-weak-reinforce', t0);
    expect(duplicate).toBeNull();
  });
});

describe('Gemini Interactions API v1 parser validation', () => {
  it('extracts model_output text from Interactions v1 steps and validates curriculum/assessment JSON', () => {
    const extracted = extractInteractionText({
      steps: [
        { type: 'thought', summary: 'reasoning' },
        { type: 'model_output', content: [{ type: 'text', text: '{"ok": true}' }] },
      ],
    });
    expect(parseJsonText(extracted)).toEqual({ ok: true });

    const rawCurr = parseJsonText(`\`\`\`json
{
  "milestone": { "title": "Củng cố Ngữ pháp N2", "level": "N2", "description": "Tập trung mẫu chuyển ý", "tasks": ["Ôn 6 thẻ"] },
  "cards": [{ "front": "〜ものの", "reading": "ものの", "meaning": "Tuy ~ nhưng ~", "example": "買ったものの、使っていない。", "exampleMeaning": "Tuy đã mua nhưng không dùng.", "notes": "", "level": "N2", "kind": "Ngữ pháp" }],
  "questions": []
}
\`\`\``);
    expect(parseAdaptiveCurriculumResponse(rawCurr, 3).cards).toHaveLength(1);

    const rawAssess = parseJsonText(`{
      "n3Estimate": 78,
      "n2Estimate": 35,
      "summary": "N3 tương đối vững, N2 đang hổng ngữ pháp tương phản.",
      "topGaps": ["Nhầm にもかかわらず và に伴って"],
      "next7DaysPlan": ["Ôn 4 thẻ phân biệt cặp nhầm mỗi sáng"],
      "confusionCards": [{
        "front": "にもかかわらず vs に伴って",
        "reading": "にもかかわらず / にともなって",
        "meaning": "Mặc dù ~ (tương phản) vs Cùng với sự biến đổi ~ (song hành)",
        "example": "大雨にもかかわらず参加した。 / 進歩に伴って変わった。",
        "exampleMeaning": "Mặc dù mưa lớn vẫn tham gia. / Cùng với tiến bộ thì thay đổi.",
        "notes": "Nhìn vế sau trái ngược hay đi cùng chiều.",
        "level": "N2",
        "kind": "Ngữ pháp"
      }],
      "followUpQuestions": []
    }`);
    const parsed = parseAiAssessmentResponse(rawAssess);
    expect(parsed.n3Estimate).toBe(78);
    expect(parsed.confusionCards).toHaveLength(1);

    expect(() => parseAiAssessmentResponse({ n3Estimate: 50 })).toThrow();
  });

  it('orders fallback models around active 503 cooldowns, picks fast thinking levels, and retries transient high demand', async () => {
    expect(thinkingLevelForModel('gemini-4-hydrogen')).toBe('low');
    expect(thinkingLevelForModel('gemini-3.6-flash')).toBe('low');
    expect(thinkingLevelForModel('gemini-3.5-flash-lite')).toBe('minimal');
    expect(thinkingLevelForModel('custom-model')).toBeUndefined();

    const cooldowns = new Map<string, number>([['gemini-4-hydrogen', 5_000]]);
    const ordered = buildModelCandidates('gemini-4-hydrogen', cooldowns, 1_000);
    expect(ordered[0]).toBe('gemini-3.6-flash');
    expect(ordered[ordered.length - 1]).toBe('gemini-4-hydrogen');
    expect(buildModelCandidates('gemini-4-hydrogen', cooldowns, 6_000)[0]).toBe('gemini-4-hydrogen');

    clearGeminiCooldowns();
    const seenModels: string[] = [];
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const parsedBody = JSON.parse(String(init?.body ?? '{}'));
      seenModels.push(parsedBody.model);
      // Fail all 4 models on round 1 with 503, succeed on round 2 first retry
      if (seenModels.length <= 4) {
        return new Response(JSON.stringify({ error: { message: 'high demand' } }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ output_text: '{"ok": true}' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    try {
      const res = await callGeminiJson('test-key', 'gemini-4-hydrogen', 'ping', undefined, { retryDelayMs: 1 });
      expect(res.data).toEqual({ ok: true });
      expect(seenModels.slice(0, 4)).toEqual([
        'gemini-4-hydrogen',
        'gemini-3.6-flash',
        'gemini-3.5-flash-lite',
        'gemini-3.1-flash-lite',
      ]);
      expect(seenModels).toHaveLength(5);
    } finally {
      fetchSpy.mockRestore();
      clearGeminiCooldowns();
    }
  });
});

describe('PC <-> Android file sync', () => {
  it('merges reviews, timed confusion attempts, and AI assessments while excluding API keys', () => {
    const t0 = new Date('2026-12-03T08:00:00Z');
    const pc = createSeedState(t0);
    const android = validateSyncPayload(JSON.parse(JSON.stringify(buildSyncPayload(pc, t0))));

    pc.milestones[0] = {
      ...pc.milestones[0],
      title: 'Chặng 1 · Đã sửa trên PC',
      updatedAt: t0.getTime() + 10_000,
    };

    const reviewTime = new Date(t0.getTime() + 20_000);
    const { card: reviewedOnAndroid, log } = reviewCard(android.cards[0], 4, reviewTime);
    android.cards[0] = reviewedOnAndroid;
    android.reviewLogs.push(log);
    android.quizAttempts.push({
      id: 'qa-android-1',
      questionId: 'q-n3-kanji-1',
      level: 'N3',
      skill: 'Kanji',
      correct: false,
      selectedIndex: 2,
      answeredAt: reviewTime.getTime(),
      responseMs: 14_500,
      chosenOption: 'きょうこう',
      correctOption: 'けいこう',
      itemFront: '傾向',
    });
    android.aiAssessments.push({
      id: 'assess-1',
      createdAt: reviewTime.getTime(),
      n3Estimate: 72,
      n2Estimate: 38,
      summary: 'Cần củng cố trường âm Kanji N3.',
      topGaps: ['Trường âm 傾向'],
      next7DaysPlan: ['Ôn 15 phút/ngày'],
      confusionCards: [],
      followUpQuestions: [],
    });

    const payload = buildSyncPayload(android, reviewTime);
    expect(JSON.stringify(payload)).not.toContain('apiKey');

    const { next, summary } = mergeStates(pc, payload);
    expect(next.milestones.find((m) => m.id === pc.milestones[0].id)?.title).toBe('Chặng 1 · Đã sửa trên PC');
    expect(next.quizAttempts[0].responseMs).toBe(14_500);
    expect(next.aiAssessments).toHaveLength(1);
    expect(summary.assessmentsAdded).toBe(1);
  });

  it('supports backwards-compatible v1 sync files and rejects corrupt files', () => {
    const t0 = new Date('2026-12-03T08:00:00Z');
    const v1Like = { ...createSeedState(t0) } as Record<string, unknown>;
    delete v1Like.questionBank;
    delete v1Like.quizAttempts;
    delete v1Like.aiAssessments;

    const validated = validateSyncPayload(v1Like);
    expect(validated.questionBank).toEqual([]);
    expect(validated.quizAttempts).toEqual([]);
    expect(validated.aiAssessments).toEqual([]);

    expect(() => validateSyncPayload({ schemaVersion: 99 })).toThrow();
    expect(() => validateSyncPayload('not-json-object')).toThrow();
  });

  it('tops up an older 12-card saved state to 72 N5-N1 cards without losing progress or resurrecting deletes', () => {
    const t0 = new Date('2026-12-03T08:00:00Z');
    const full = createSeedState(t0);
    expect(full.cards).toHaveLength(72);

    // Simulate older install with only 12 cards where card-seed-1 was reviewed and card-seed-2 deleted
    const { card: reviewedCard1 } = reviewCard(full.cards[0], 3, t0);
    const oldState = {
      ...full,
      milestones: full.milestones.filter((m) => ['ms-n3-core', 'ms-n3-n2-vocab', 'ms-n2-push'].includes(m.id)),
      cards: [
        reviewedCard1,
        { ...full.cards[1], deletedAt: t0.getTime() },
        ...full.cards.slice(2, 12),
      ],
    };

    const upgraded = mergeBuiltInStarterPack(oldState, t0);
    expect(upgraded.milestones).toHaveLength(5);
    expect(upgraded.cards).toHaveLength(72);
    expect(upgraded.cards.find((c) => c.id === 'card-seed-1')?.fsrs.reps).toBe(1);
    expect(upgraded.cards.find((c) => c.id === 'card-seed-2')?.deletedAt).toBe(t0.getTime());
    expect(upgraded.cards.some((c) => c.level === 'N5')).toBe(true);
    expect(upgraded.cards.some((c) => c.level === 'N4')).toBe(true);
    expect(upgraded.cards.some((c) => c.level === 'N1')).toBe(true);
  });
});

describe('JLPT vocab packs, CSV import & Anki daily new-card cap', () => {
  it('enrolls batches from JLPT packs with Han-Viet notes and skips duplicates/tombstones', () => {
    const t0 = new Date('2026-12-05T08:00:00Z');
    const state = createSeedState(t0);
    const samplePack: CompactVocabRow[] = [
      ['1', '傾向', 'けいこう', 'khuynh hướng', 'khuynh hướng', '', ''], // duplicate front already in seed
      ['2', '挨拶', 'あいさつ', 'chào hỏi', 'ai · tạt', '笑顔であいさつした。', 'Đã mỉm cười chào.'],
      ['3', '約束', 'やくそく', 'lời hứa', 'ước thúc', '約束を守る。', 'Giữ lời hứa.'],
    ];

    const res = enrollVocabBatch({
      level: 'N3',
      entries: samplePack,
      existingCards: state.cards,
      count: 1,
      milestoneId: 'ms-n3-n2-vocab',
      now: t0,
    });
    expect(res.addedCards).toHaveLength(1);
    expect(res.addedCards[0].front).toBe('挨拶');
    expect(res.addedCards[0].notes).toContain('ai · tạt');
    expect(res.remainingInPack).toBe(1);
  });

  it('caps new cards per day while keeping all due review cards', () => {
    const t0 = new Date('2026-12-05T08:00:00Z');
    const state = createSeedState(t0);
    const { card: reviewed, log } = reviewCard(state.cards[0], 3, t0);
    expect(log.isFirstReview).toBe(true);
    expect(countNewReviewsToday([log], t0)).toBe(1);

    const overdueTime = new Date(new Date(reviewed.fsrs.due).getTime() + 60_000);
    const q = getStudyQueue([reviewed, ...state.cards.slice(1, 10)], {}, overdueTime, 3);
    // 1 overdue review + max 3 new cards = 4 total
    expect(q).toHaveLength(4);
    expect(q[0].id).toBe(reviewed.id);
  });

  it('parses CSV/TSV bulk card imports and skips header & duplicates', () => {
    const t0 = new Date('2026-12-05T08:00:00Z');
    const csv = 'front,reading,meaning,example\n確認,かくにん,xác nhận,確認する\n約束,やくそく,lời hứa,約束を守る';
    const state = createSeedState(t0); // already contains 確認
    const imported = parseBulkCsvCards({
      text: csv,
      level: 'N3',
      milestoneId: 'ms-n3-n2-vocab',
      existingCards: state.cards,
      now: t0,
    });
    expect(imported).toHaveLength(1);
    expect(imported[0].front).toBe('約束');
  });
});

describe('Kanji Hán-Việt decomposition & compound word-family lookup', () => {
  const sampleHv: KanjiHvMap = {
    '影': ['ảnh', 'エイ', 'かげ', 2],
    '響': ['hưởng', 'キョウ', 'ひび.く', 2],
    '映': ['ánh', 'エイ', 'うつ.る', 4],
    '画': ['họa', 'ガ', '', 4],
    '撮': ['nhiếp', 'サツ', 'と.る', 2],
  };

  it('extracts unique Kanji, formats Hán-Việt roots, and finds related compounds prioritizing multi-Kanji words', () => {
    expect(extractKanjiChars('〜に伴って')).toEqual(['伴']);
    const parts = decomposeKanji('影響', sampleHv);
    expect(formatHanVietCompound(parts)).toBe('ẢNH HƯỞNG');

    const t0 = new Date('2026-12-05T08:00:00Z');
    const state = createSeedState(t0);
    const compounds = findRelatedCompounds({
      kanjiChar: '影',
      excludeFront: '影響',
      existingCards: state.cards,
      packsByLevel: {
        N3: [
          ['1', '影響', 'えいきょう', 'ảnh hưởng', 'ảnh hưởng', '', ''],
          ['2', '撮影', 'さつえい', 'chụp ảnh', 'nhiếp ảnh', '写真を撮る', 'Chụp ảnh'],
        ],
        N4: [['3', '映画', 'えいが', 'phim ảnh', 'ánh họa', '', '']],
      },
      hvMap: sampleHv,
      limit: 5,
    });

    expect(compounds).toHaveLength(1); // only 撮影 contains 影 (影響 excluded; 映画 has 映 not 影)
    expect(compounds[0].front).toBe('撮影');
    expect(compounds[0].hvCompound).toBe('NHIẾP ẢNH');
    expect(compounds[0].inDeck).toBe(false);
  });
});

describe('Flashcard total review cap, weakness auto-rotation & AI Markdown report export', () => {
  it('enforces maxTotalCards in getStudyQueue and preserves maxReviewsPerDay / 0 newCardsPerDay across sync', () => {
    const t0 = new Date('2026-12-05T08:00:00Z');
    const state = createSeedState(t0);
    // Cap total queue to 5 even when 20 new cards are allowed
    const capped = getStudyQueue(state.cards, {}, t0, 20, 5);
    expect(capped).toHaveLength(5);

    const modified = {
      ...state,
      newCardsPerDay: 0,
      maxReviewsPerDay: 25,
      settingsUpdatedAt: t0.getTime() + 5_000,
    };
    const payload = validateSyncPayload(JSON.parse(JSON.stringify(buildSyncPayload(modified, t0))));
    expect(payload.newCardsPerDay).toBe(0);
    expect(payload.maxReviewsPerDay).toBe(25);

    const { next } = mergeStates(state, payload);
    expect(next.newCardsPerDay).toBe(0);
    expect(next.maxReviewsPerDay).toBe(25);
  });

  it('dynamically rotates weakest skill as accuracy improves and targets unmeasured skills once measured ones hit >=80%', () => {
    const t0 = new Date('2026-12-05T08:00:00Z');
    const state = createSeedState(t0);

    // Phase 1: Kanji weak (0/2), Grammar better (1/2) -> Kanji targeted first
    const phase1Attempts = [
      { id: 'p1', questionId: 'q1', level: 'N3' as const, skill: 'Kanji' as const, correct: false, selectedIndex: 0, answeredAt: 1000, responseMs: 9000 },
      { id: 'p2', questionId: 'q2', level: 'N3' as const, skill: 'Kanji' as const, correct: false, selectedIndex: 0, answeredAt: 2000, responseMs: 11000 },
      { id: 'p3', questionId: 'q3', level: 'N3' as const, skill: 'Ngữ pháp' as const, correct: true, selectedIndex: 1, answeredAt: 3000, responseMs: 8000 },
      { id: 'p4', questionId: 'q4', level: 'N3' as const, skill: 'Ngữ pháp' as const, correct: false, selectedIndex: 0, answeredAt: 4000, responseMs: 12000 },
    ];
    expect(getWeakestSkill(computeSkillProfile(state.cards, [], phase1Attempts))?.skill).toBe('Kanji');

    // Phase 2: Kanji improves with 6 fast correct answers -> Grammar (50%) becomes weakest
    const phase2Attempts = [
      ...phase1Attempts,
      ...Array.from({ length: 6 }, (_, i) => ({
        id: `p2-k-${i}`,
        questionId: `qk-${i}`,
        level: 'N3' as const,
        skill: 'Kanji' as const,
        correct: true,
        selectedIndex: 1,
        answeredAt: 5000 + i * 1000,
        responseMs: 6000,
      })),
    ];
    expect(getWeakestSkill(computeSkillProfile(state.cards, [], phase2Attempts))?.skill).toBe('Ngữ pháp');

    // Phase 3: Both Kanji and Grammar are >= 80%, Từ vựng / Đọc hiểu unmeasured -> rotates to unmeasured skill
    const masteredTwo = [
      { id: 'm1', questionId: 'qm1', level: 'N3' as const, skill: 'Kanji' as const, correct: true, selectedIndex: 0, answeredAt: 1000, responseMs: 5000 },
      { id: 'm2', questionId: 'qm2', level: 'N3' as const, skill: 'Ngữ pháp' as const, correct: true, selectedIndex: 0, answeredAt: 2000, responseMs: 6000 },
    ];
    const nextTarget = getWeakestSkill(computeSkillProfile(state.cards, [], masteredTwo));
    expect(nextTarget?.score).toBeNull();
    expect(['Từ vựng', 'Đồng nghĩa', 'Đọc hiểu']).toContain(nextTarget?.skill);
  });

  it('builds today cram deck weakest-first and compact silent AI telemetry JSON without leaking keys', () => {
    const t0 = new Date('2026-12-05T08:00:00Z');
    const yesterday = new Date('2026-12-04T08:00:00Z');
    const state = createSeedState(t0);

    const { card: c0, log: logYesterday } = reviewCard(state.cards[0], 3, yesterday);
    const { card: c1, log: logGood } = reviewCard(state.cards[1], 4, t0);
    const { card: c2, log: logAgain } = reviewCard(state.cards[2], 1, new Date(t0.getTime() + 1000));
    const cards = [c0, c1, c2, ...state.cards.slice(3)];
    const cram = buildTodayCramDeck(cards, [logYesterday, logGood, logAgain], t0);
    expect(cram.map((c) => c.id)).toEqual([c2.id, c1.id]); // Again first, yesterday excluded

    const attempts = [
      {
        id: 'rep-1',
        questionId: 'q-n3-kanji-1',
        level: 'N3' as const,
        skill: 'Kanji' as const,
        correct: false,
        selectedIndex: 2,
        answeredAt: t0.getTime() - 60_000,
        responseMs: 14_200,
        chosenOption: 'きょうこう',
        correctOption: 'けいこう',
        itemFront: '傾向',
      },
      {
        id: 'rep-2',
        questionId: 'q-n2-read-1',
        level: 'N2' as const,
        skill: 'Đọc hiểu' as const,
        correct: true,
        selectedIndex: 1,
        answeredAt: t0.getTime() - 10_000,
        responseMs: 80_500,
        chosenOption: 'A',
        correctOption: 'A',
        itemFront: '読解1',
      },
    ];
    const profile = computeSkillProfile(cards, [logGood, logAgain], attempts);
    const readiness = computeReadinessSummary(cards, [logGood, logAgain], attempts);
    const telemetry = buildAiTelemetryPayload({
      profile,
      readiness,
      attempts,
      cards,
      streak: 3,
    });

    expect(telemetry.schema).toBe('nihongo-telemetry-v1');
    expect(telemetry.recent_attempts).toEqual([
      ['N2', 'Đọc hiểu', '読解1', 1, 80.5, ''],
      ['N3', 'Kanji', '傾向', 0, 14.2, 'きょうこう->けいこう'],
    ]);
    expect(telemetry.slow_correct_items).toEqual([
      { lvl: 'N2', skill: 'Đọc hiểu', item: '読解1', sec: 80.5 },
    ]);
    expect(telemetry.skills.find((s) => s.skill === 'Kanji')?.n3_quiz).toBe('0/1');
    expect(JSON.stringify(telemetry).toLowerCase()).not.toContain('apikey');
  });
});

describe('Offline procedural Kanji/Vocab quiz generator & live CAT-lite adaptation', () => {
  const sampleHv: KanjiHvMap = {
    傾: ['khuynh', 'ケイ', 'かたむ.く', 2],
    向: ['hướng', 'コウ', 'む.く', 3],
    方: ['phương', 'ホウ', 'かた', 4],
    意: ['ý', 'イ', '', 4],
    動: ['động', 'ドウ', 'うご.く', 4],
    把: ['bá', 'ハ', '', 1],
    握: ['ác', 'アク', 'にぎ.る', 2],
  };

  const samplePacks: { N3: CompactVocabRow[]; N2: CompactVocabRow[] } = {
    N3: [
      ['1', '傾向', 'けいこう', 'khuynh hướng', 'khuynh hướng', '最近の傾向を調べる。', 'Tìm hiểu xu hướng gần đây.'],
      ['2', '方向', 'ほうこう', 'phương hướng; chiều', 'phương hướng', '', ''],
      ['3', '動向', 'どうこう', 'chuyển biến thị trường', 'động hướng', '', ''],
      ['4', '意向', 'いこう', 'ý định cá nhân', 'ý hướng', '', ''],
      ['5', '運動', 'うんどう', 'thể thao; vận động', 'vận động', '', ''],
    ],
    N2: [
      ['6', '把握', 'はあく', 'nắm bắt toàn diện', 'bá ác', '状況を把握する。', 'Nắm bắt tình hình.'],
      ['7', '向上', 'こうじょう', 'nâng cao năng lực', 'hướng thượng', '', ''],
      ['8', '志向', 'しこう', 'định hướng mục tiêu', 'chí hướng', '', ''],
      ['9', '感動', 'かんどう', 'xúc động sâu sắc', 'cảm động', '', ''],
      ['10', '自動', 'じどう', 'vận hành tự động', 'tự động', '', ''],
    ],
  };

  it('generates realistic phonetic reading distractors and fresh Kanji/Vocab questions avoiding recent correct items', () => {
    const distractors = generateReadingDistractors({
      reading: 'はあく',
      forbiddenReadings: new Set(['はあく']),
      neighborReadings: ['はく', 'ばく', 'はあぐ'],
      rand: () => 0.1,
    });
    expect(distractors).toHaveLength(3);
    expect(new Set(distractors).size).toBe(3);
    expect(distractors).not.toContain('はあく');

    const kanjiQs = generateOfflineVocabKanjiQuestions({
      packsByLevel: samplePacks,
      hvMap: sampleHv,
      level: 'N3',
      skill: 'Kanji',
      count: 3,
      recentCorrectFronts: new Set(['傾向']),
      rand: () => 0.25,
    });
    expect(kanjiQs).toHaveLength(3);
    // Recently answered correctly item ('傾向') is pushed behind unseen items
    expect(kanjiQs.slice(0, 2).map((q) => q.cardDraft.front)).not.toContain('傾向');
    for (const q of kanjiQs) {
      expect(new Set(q.options).size).toBe(4);
      expect(q.explanation.length).toBeGreaterThan(5);
    }

    const vocabQs = generateOfflineVocabKanjiQuestions({
      packsByLevel: samplePacks,
      hvMap: sampleHv,
      level: 'N2',
      skill: 'Từ vựng',
      count: 3,
      rand: () => 0.3,
    });
    expect(vocabQs).toHaveLength(3);
    for (const q of vocabQs) {
      expect(new Set(q.options).size).toBe(4);
      expect(q.skill).toBe('Từ vựng');
    }
  });

  it('assembles N3/N2 reserves for ALL mode and steps difficulty up/down live based on accuracy & speed', () => {
    const state = createSeedState(new Date('2026-12-05T08:00:00Z'));
    const profile = computeSkillProfile(state.cards, [], []);
    const readiness = computeReadinessSummary(state.cards, [], []);
    const bundle = assembleAdaptiveOfflineQuiz({
      packsByLevel: samplePacks,
      bank: BUILTIN_QUESTIONS,
      attempts: [],
      profile,
      readiness,
      hvMap: sampleHv,
      level: 'ALL',
      skill: 'AUTO_WEAK',
      count: 5,
      rand: () => 0.2,
    });
    expect(bundle.startLevel).toBe('N3');
    expect(bundle.initialQuestions).toHaveLength(1);
    expect(bundle.reservesByLevel?.N3?.length ?? 0).toBeGreaterThan(0);
    expect(bundle.reservesByLevel?.N2?.length ?? 0).toBeGreaterThan(0);

    // 1st fast correct keeps N3 (streak=1), 2nd fast correct promotes to N2
    const s1 = computeNextAdaptiveLevel({ currentLevel: 'N3', correct: true, responseMs: 8_000, prevFastStreak: 0 });
    expect(s1).toEqual({ nextLevel: 'N3', nextFastStreak: 1 });
    const s2 = computeNextAdaptiveLevel({ currentLevel: 'N3', correct: true, responseMs: 12_000, prevFastStreak: 1 });
    expect(s2.nextLevel).toBe('N2');
    expect(s2.shiftNote).toContain('N2');

    // Slow or wrong at N2 steps back to N3
    const s3 = computeNextAdaptiveLevel({ currentLevel: 'N2', correct: true, responseMs: 28_000, prevFastStreak: 0 });
    expect(s3.nextLevel).toBe('N3');
    expect(s3.shiftNote).toContain('N3');
  });

  it('validates 200 curated N5-N1 言い換え questions + full Hiragana/translation across all builtin questions and DrillCards', () => {
    expect(SYNONYM_QUESTIONS).toHaveLength(200);
    expect(SYNONYM_QUESTIONS.filter((q) => q.level === 'N5')).toHaveLength(25);
    expect(SYNONYM_QUESTIONS.filter((q) => q.level === 'N4')).toHaveLength(30);
    expect(SYNONYM_QUESTIONS.filter((q) => q.level === 'N3')).toHaveLength(50);
    expect(SYNONYM_QUESTIONS.filter((q) => q.level === 'N2')).toHaveLength(50);
    expect(SYNONYM_QUESTIONS.filter((q) => q.level === 'N1')).toHaveLength(45);
    expect(new Set(SYNONYM_QUESTIONS.map((q) => q.id)).size).toBe(200);

    const kanjiRe = /[\u4E00-\u9FFF]/;
    for (const q of BUILTIN_QUESTIONS) {
      expect(q.sentenceReading && q.sentenceReading.length > 5).toBe(true);
      expect(kanjiRe.test(q.sentenceReading!)).toBe(false);
      expect(q.sentenceMeaning && q.sentenceMeaning.length > 5).toBe(true);
      expect(new Set(q.options).size).toBe(4);
    }
    for (const q of SYNONYM_QUESTIONS) {
      expect(q.skill).toBe('Đồng nghĩa');
      expect(q.prompt).toContain('【');
      expect(q.cardDraft.front.length).toBeGreaterThan(1);
    }

    const synPacks: { N3: CompactVocabRow[]; N2: CompactVocabRow[] } = {
      N3: [
        ['1', '明らか', 'あきらか', 'rõ ràng', 'minh', '明らかに君のミスだ。', 'Rõ ràng là lỗi của bạn.', 'あきらかにきみのミスだ。'],
        ['2', '明確', 'めいかく', 'rõ ràng', 'minh xác', '', ''],
        ['3', '胃', 'い', 'dạ dày', 'vị', '胃が痛い。', 'Đau dạ dày.', 'いがいたい。'],
        ['4', 'い', 'い', 'dạ dày', '', '', ''], // same reading -> must NOT pair as synonym
        ['5', '運動', 'うんどう', 'thể thao', 'vận động', '', ''],
        ['6', '資料', 'しりょう', 'tài liệu', 'tư liệu', '', ''],
        ['7', '傾向', 'けいこう', 'khuynh hướng', 'khuynh hướng', '', ''],
      ],
      N2: [],
    };
    const generated = generateOfflineSynonymQuestions({
      packsByLevel: synPacks,
      hvMap: sampleHv,
      level: 'N3',
      count: 5,
      rand: () => 0.1,
    });
    expect(generated).toHaveLength(1);
    expect(generated[0].skill).toBe('Đồng nghĩa');
    expect(generated[0].prompt).toContain('【明らか】');
    expect(generated[0].sentenceReading).toBe('あきらかにきみのミスだ。');
    expect(generated[0].options[generated[0].correctIndex]).toBe('明確');

    const kanjiGen = generateOfflineVocabKanjiQuestions({
      packsByLevel: synPacks,
      hvMap: sampleHv,
      level: 'N3',
      skill: 'Kanji',
      count: 1,
      rand: () => 0.1,
    });
    expect(kanjiGen[0].sentenceReading && !kanjiRe.test(kanjiGen[0].sentenceReading)).toBe(true);

    // DrillCards stay separated from main FSRS cards, deduplicate, and survive sync round-trip
    const t0 = new Date('2026-12-05T08:00:00Z');
    const state = createSeedState(t0);
    const drills = createDrillCardsFromMissed([SYNONYM_QUESTIONS[0], SYNONYM_QUESTIONS[0], SYNONYM_QUESTIONS[15]], [], t0);
    expect(drills).toHaveLength(2);
    expect(drills[0].skill).toBe('Đồng nghĩa');

    const withDrills = { ...state, drillCards: drills };
    const validated = validateSyncPayload(JSON.parse(JSON.stringify(buildSyncPayload(withDrills, t0))));
    expect(validated.drillCards).toHaveLength(2);
    const { next } = mergeStates(state, validated);
    expect(next.drillCards).toHaveLength(2);
    expect(next.cards).toHaveLength(state.cards.length); // FSRS deck completely untouched
  });

  it('validates 97 progressive N5-N1 reading passages, 274 N5-N1 grammar questions, N5 adaptive quiz, and auto-promotion', () => {
    expect(READING_QUESTIONS).toHaveLength(97);
    expect(READING_QUESTIONS.filter((q) => q.level === 'N5')).toHaveLength(15);
    expect(READING_QUESTIONS.filter((q) => q.level === 'N4')).toHaveLength(15);
    expect(READING_QUESTIONS.filter((q) => q.level === 'N3')).toHaveLength(20);
    expect(READING_QUESTIONS.filter((q) => q.level === 'N2')).toHaveLength(26);
    expect(READING_QUESTIONS.filter((q) => q.level === 'N1')).toHaveLength(21);
    expect(new Set(READING_QUESTIONS.map((q) => q.id)).size).toBe(97);

    const kanjiRe = /[\u4E00-\u9FFF]/;
    const bracketRe = /[\[\]]/;
    const tiers = new Set<number>();

    for (const q of READING_QUESTIONS) {
      expect(q.skill).toBe('Đọc hiểu');
      expect(q.passage && !bracketRe.test(q.passage)).toBe(true);
      expect(q.sentenceReading && !kanjiRe.test(q.sentenceReading)).toBe(true);
      expect(q.sentenceReading && !bracketRe.test(q.sentenceReading)).toBe(true);
      expect(q.readingMeta).toBeTruthy();
      tiers.add(q.readingMeta!.tier);
      expect(q.readingMeta!.sentences.length).toBeGreaterThanOrEqual(2);
      expect(q.readingMeta!.sentences.some((s) => s.isEvidence)).toBe(true);
      expect(q.readingMeta!.glossary.length).toBeGreaterThanOrEqual(4);
      expect(q.readingMeta!.trapNotes).toHaveLength(3);
      expect(q.readingMeta!.signpostTip.length).toBeGreaterThan(10);
    }
    expect(tiers).toEqual(new Set([1, 2, 3]));

    // Ruby helpers & tap-to-gloss tokenizer
    const sample = '暗記[あんき]は大切[たいせつ]だ。';
    expect(stripRuby(sample)).toBe('暗記は大切だ。');
    expect(rubyToHiragana(sample)).toBe('あんきはたいせつだ。');
    expect(parseRubySegments(sample).filter((s) => s.rt)).toHaveLength(2);

    const tokens = tokenizePassageForTap(
      '暗記は大切だ。',
      [{ word: '暗記', reading: 'あんき', hv: 'ÁM KÍ', meaning: 'học thuộc' }],
      { 大: ['đại', 'ダイ', 'おお', 5], 切: ['thiết', 'セツ', 'き.る', 4] },
    );
    expect(tokens.find((t) => t.text === '暗記')?.gloss?.meaning).toBe('học thuộc');
    expect(tokens.find((t) => t.text === '大')?.gloss?.hv).toBe('ĐẠI');

    // Offline Japanese TTS text normalization
    expect(prepareJapaneseSpeechText('暗記[あんき]は【大切】だ。')).toBe('暗記は大切だ。');
    expect(prepareJapaneseSpeechText('開始 ≈ スタート')).toBe('開始、スタート');
    expect(prepareJapaneseSpeechText('〜わけではない')).toBe('わけではない');

    // 274 curated JLPT N5-N1 Grammar questions + dailyQuizGoal & studyTrack sync round-trip
    expect(GRAMMAR_QUESTIONS).toHaveLength(274);
    expect(GRAMMAR_QUESTIONS.filter((q) => q.level === 'N5')).toHaveLength(40);
    expect(GRAMMAR_QUESTIONS.filter((q) => q.level === 'N4')).toHaveLength(69);
    expect(GRAMMAR_QUESTIONS.filter((q) => q.level === 'N3')).toHaveLength(60);
    expect(GRAMMAR_QUESTIONS.filter((q) => q.level === 'N2')).toHaveLength(60);
    expect(GRAMMAR_QUESTIONS.filter((q) => q.level === 'N1')).toHaveLength(45);
    expect(new Set(GRAMMAR_QUESTIONS.map((q) => q.id)).size).toBe(274);
    for (const q of GRAMMAR_QUESTIONS) {
      expect(q.skill).toBe('Ngữ pháp');
      expect(q.sentenceReading && !kanjiRe.test(q.sentenceReading)).toBe(true);
      expect(q.sentenceMeaning && q.sentenceMeaning.length > 5).toBe(true);
      expect(new Set(q.options).size).toBe(4);
    }

    const withTrack = {
      ...createSeedState(new Date('2026-12-05T08:00:00Z')),
      dailyQuizGoal: 30,
      studyTrack: 'N5' as const,
      onboarded: true,
    };
    const syncedGoal = validateSyncPayload(JSON.parse(JSON.stringify(buildSyncPayload(withTrack))));
    expect(syncedGoal.dailyQuizGoal).toBe(30);
    expect(syncedGoal.studyTrack).toBe('N5');

    // Level-up auto-detection (N5 -> N4): blocks until >=30 attempts, >=3 skills, >=80% accuracy, <=20s speed
    const emptyPromo = computeLevelPromotion('N5', []);
    expect(emptyPromo.readyToPromote).toBe(false);
    expect(emptyPromo.progressPct).toBe(0);

    const lowAccAttempts = Array.from({ length: 30 }, (_, i) => ({
      id: `la-${i}`,
      questionId: `q-${i}`,
      level: 'N3' as const,
      skill: (['Kanji', 'Từ vựng', 'Ngữ pháp', 'Đọc hiểu'] as const)[i % 4],
      correct: i < 12, // 40% accuracy (half of 80% gate)
      selectedIndex: 0,
      answeredAt: 500 + i,
      responseMs: 5_000,
    }));
    const lowAccPromo = computeLevelPromotion('N3', lowAccAttempts);
    expect(lowAccPromo.readyToPromote).toBe(false);
    expect(lowAccPromo.progressPct).toBeLessThanOrEqual(65);

    const partialAttempts = Array.from({ length: 15 }, (_, i) => ({
      id: `p-${i}`,
      questionId: `q-${i}`,
      level: 'N5' as const,
      skill: (['Kanji', 'Ngữ pháp'] as const)[i % 2],
      correct: true,
      selectedIndex: 0,
      answeredAt: 1000 + i,
      responseMs: 12_000,
    }));
    const notYet = computeLevelPromotion('N5', partialAttempts);
    expect(notYet.readyToPromote).toBe(false);
    expect(notYet.missingReasons.length).toBeGreaterThanOrEqual(2);

    const readyAttempts = Array.from({ length: 30 }, (_, i) => ({
      id: `r-${i}`,
      questionId: `q-${i}`,
      level: 'N5' as const,
      skill: (['Kanji', 'Từ vựng', 'Ngữ pháp', 'Đọc hiểu'] as const)[i % 4],
      correct: i < 26, // 87% accuracy
      selectedIndex: 0,
      answeredAt: 2000 + i,
      responseMs: 14_000, // 14s <= 20s
    }));
    const ready = computeLevelPromotion('N5', readyAttempts);
    expect(ready.readyToPromote).toBe(true);
    expect(ready.progressPct).toBe(100);
    expect(ready.nextLevel).toBe('N4');

    // N5 -> N4 live adaptive step-up
    const stepUp = computeNextAdaptiveLevel({
      currentLevel: 'N5',
      baseLevel: 'N5',
      nextLevel: 'N4',
      correct: true,
      responseMs: 11_000,
      prevFastStreak: 1,
    });
    expect(stepUp.nextLevel).toBe('N4');
  });

  it('prioritizes newly added flashcards ahead of older unseen cards (pushing tail to tomorrow) and randomizes unseen quiz questions', () => {
    const t0 = new Date('2026-12-06T08:00:00Z');
    const state = createSeedState(t0);
    const oldCards = state.cards.slice(0, 5); // 5 older unseen cards
    const userAdded1 = {
      ...state.cards[10],
      id: 'user-added-1',
      front: '最優先',
      exampleReading: 'さいゆうせんのれいぶん。',
      priority: t0.getTime() + 1000,
      createdAt: t0.getTime() + 1000,
    };
    const userAdded2 = {
      ...state.cards[11],
      id: 'user-added-2',
      front: '新規単語',
      priority: t0.getTime() + 2000,
      createdAt: t0.getTime() + 2000,
    };

    // With daily new-card cap = 3, newest user-added cards jump to slots 1 & 2,
    // old card #1 takes slot 3, and old cards #2..#5 roll over to tomorrow!
    const todayQueue = getStudyQueue([...oldCards, userAdded1, userAdded2], {}, t0, 3);
    expect(todayQueue.map((c) => c.id)).toEqual(['user-added-2', 'user-added-1', oldCards[0].id]);

    // priority & exampleReading survive validateSyncPayload (localStorage reload / sync)
    const synced = validateSyncPayload(
      JSON.parse(JSON.stringify(buildSyncPayload({ ...state, cards: [userAdded1, ...oldCards] }, t0))),
    );
    const reloaded = synced.cards.find((c) => c.id === 'user-added-1');
    expect(reloaded?.priority).toBe(userAdded1.priority);
    expect(reloaded?.exampleReading).toBe('さいゆうせんのれいぶん。');

    // Randomized unseen quiz selection: two different RNG seeds yield different orders and never repeat answered items
    const n3Gram = GRAMMAR_QUESTIONS.filter((q) => q.level === 'N3');
    const seenIds = new Set(n3Gram.slice(0, 5).map((q) => q.id));
    const attempts = [...seenIds].map((qid, i) => ({
      id: `seen-${i}`,
      questionId: qid,
      level: 'N3' as const,
      skill: 'Ngữ pháp' as const,
      correct: i % 2 === 0, // includes both right and wrong answered items
      selectedIndex: 0,
      answeredAt: 1000 + i,
      responseMs: 9000,
    }));
    const profile = computeSkillProfile(state.cards, [], attempts);
    let sA = 1;
    const randA = () => ((sA = (sA * 16807) % 2147483647) / 2147483647);
    let sB = 999;
    const randB = () => ((sB = (sB * 16807) % 2147483647) / 2147483647);

    const pickA = selectAdaptiveQuestions(n3Gram, attempts, profile, { level: 'N3', skill: 'Ngữ pháp', count: 10, rand: randA });
    const pickB = selectAdaptiveQuestions(n3Gram, attempts, profile, { level: 'N3', skill: 'Ngữ pháp', count: 10, rand: randB });
    expect(pickA.every((q) => !seenIds.has(q.id))).toBe(true);
    expect(pickB.every((q) => !seenIds.has(q.id))).toBe(true);
    expect(pickA.map((q) => q.id)).not.toEqual(pickB.map((q) => q.id));

    // Multi-skill tick selection returns ONLY the ticked skills in balanced mix
    const multiBundle = assembleAdaptiveOfflineQuiz({
      packsByLevel: samplePacks,
      bank: BUILTIN_QUESTIONS,
      attempts: [],
      profile,
      readiness: computeReadinessSummary(state.cards, [], []),
      hvMap: sampleHv,
      level: 'N3',
      skill: ['Kanji', 'Từ vựng', 'Đồng nghĩa'],
      count: 9,
      rand: randA,
    });
    expect(multiBundle.initialQuestions).toHaveLength(9);
    const chosenSkills = new Set(multiBundle.initialQuestions.map((q) => q.skill));
    expect(chosenSkills).toEqual(new Set(['Kanji', 'Từ vựng', 'Đồng nghĩa']));

    // Reading at 38s is NOT penalized as slow and does NOT downgrade N2 -> N3
    const readStep = computeNextAdaptiveLevel({
      currentLevel: 'N2',
      baseLevel: 'N3',
      nextLevel: 'N2',
      skill: 'Đọc hiểu',
      correct: true,
      responseMs: 38_000,
      prevFastStreak: 0,
    });
    expect(readStep.nextLevel).toBe('N2');
    expect(readStep.shiftNote).toBeUndefined();

    // Pure-Kana N5 words are included in Từ vựng quiz generation
    const kanaPack: { N5: CompactVocabRow[] } = {
      N5: [
        ['k1', 'とても', '', 'rất; vô cùng', '', 'とてもおいしいです。', 'Rất ngon.', 'とてもおいしいです。'],
        ['k2', 'これ', '', 'cái này', '', 'これは本です。', 'Đây là sách.', 'これはほんです。'],
        ['k3', 'バス', '', 'xe buýt', '', 'バスで行きます。', 'Đi bằng xe buýt.', 'バスでいきます。'],
        ['k4', 'ある', '', 'có; tồn tại', '', '本があります。', 'Có sách.', 'ほんがあります。'],
      ],
    };
    const kanaVocabQs = generateOfflineVocabKanjiQuestions({
      packsByLevel: kanaPack,
      hvMap: sampleHv,
      level: 'N5',
      skill: 'Từ vựng',
      count: 4,
      rand: randA,
    });
    expect(kanaVocabQs).toHaveLength(4);

    // filterLevel persists across sync / localStorage reload
    const filteredSynced = validateSyncPayload(
      JSON.parse(JSON.stringify(buildSyncPayload({ ...state, filterLevel: 'N5' }, t0))),
    );
    expect(filteredSynced.filterLevel).toBe('N5');

    // Legacy seed example upgrade migrates untouched seed cards atomically and preserves custom user edits
    const legacyState = {
      ...state,
      cards: state.cards.map((c) => {
        if (c.id === 'card-seed-16') {
          return {
            ...c,
            example: '体調を崩さないように気をつけている。',
            exampleReading: undefined,
            exampleMeaning: 'Tôi luôn chú ý để không bị ốm.',
          };
        }
        if (c.id === 'card-seed-19') {
          return { ...c, example: '自分で書いた例文です。', exampleReading: undefined };
        }
        return c;
      }),
    };
    const migrated = mergeBuiltInStarterPack(legacyState, t0);
    const mig16 = migrated.cards.find((c) => c.id === 'card-seed-16');
    const mig19 = migrated.cards.find((c) => c.id === 'card-seed-19');
    expect(mig16?.example).toBe('道が暗いですから、車に気をつけてください。');
    expect(mig16?.exampleReading).toBe('みちがくらいですから、くるまにきをつけてください。');
    expect(mig19?.example).toBe('自分で書いた例文です。');
    expect(mig19?.exampleReading).toBeUndefined();
  });

  it('supports pure N1 track, expanded N4 grammar, N2/N1 medium passages with ruby tap, and 100% verified Context + Star banks', () => {
    const t0 = new Date('2026-12-06T09:00:00Z');
    const state = createSeedState(t0);

    // 1) Pure N1 track: never downgrades to N2, syncs cleanly, and graduates cleanly from N2 -> N1
    expect(TRACK_PAIRS.N1).toEqual(['N1', 'N1']);
    expect(NEXT_TRACK.N2).toBe('N1');
    expect(NEXT_TRACK.N1).toBeNull();
    expect(getSlowThresholdMs('Sắp xếp ★')).toBe(45_000);

    const syncedN1 = validateSyncPayload(
      JSON.parse(
        JSON.stringify(
          buildSyncPayload(
            {
              ...state,
              studyTrack: 'N1',
              quizAttempts: [
                {
                  id: 'a-star',
                  questionId: 'q-n1-star-1',
                  level: 'N1',
                  skill: 'Sắp xếp ★',
                  correct: true,
                  selectedIndex: 0,
                  answeredAt: t0.getTime(),
                  responseMs: 18_000,
                },
                {
                  id: 'a-ctx',
                  questionId: 'q-n1-ctx-1',
                  level: 'N1',
                  skill: 'Ngữ cảnh',
                  correct: true,
                  selectedIndex: 0,
                  answeredAt: t0.getTime() + 1,
                  responseMs: 12_000,
                },
              ],
            },
            t0,
          ),
        ),
      ),
    );
    expect(syncedN1.studyTrack).toBe('N1');
    expect(syncedN1.quizAttempts.map((a) => a.skill)).toEqual(['Sắp xếp ★', 'Ngữ cảnh']);

    const n1Step = computeNextAdaptiveLevel({
      currentLevel: 'N1',
      baseLevel: 'N1',
      nextLevel: 'N1',
      skill: 'Đọc hiểu',
      correct: false,
      responseMs: 85_000,
      prevFastStreak: 0,
    });
    expect(n1Step.nextLevel).toBe('N1');
    expect(n1Step.shiftNote).toBeUndefined();

    const n1Placement = selectPlacementQuestions(BUILTIN_QUESTIONS, 'N1');
    expect(n1Placement).toHaveLength(20);
    expect(n1Placement.every((q) => q.level === 'N1')).toBe(true);

    // 2) Expanded N4 grammar (+24 potential/keigo/passive-causative -> 69 N4 questions)
    const n4Gram = GRAMMAR_QUESTIONS.filter((q) => q.level === 'N4');
    expect(n4Gram.length).toBeGreaterThanOrEqual(69);
    expect(n4Gram.some((q) => q.cardDraft.front.includes('見える'))).toBe(true);
    expect(n4Gram.some((q) => q.cardDraft.front.includes('いらっしゃる'))).toBe(true);
    expect(n4Gram.some((q) => q.cardDraft.front.includes('拝見'))).toBe(true);

    // 3) Medium-length Reading passages (6 N2 + 6 N1) + ruby-preserving tap tokenizer
    const mediumReads = READING_QUESTIONS.filter((q) => q.readingMeta?.tierLabel.startsWith('Trung văn'));
    expect(mediumReads.filter((q) => q.level === 'N2')).toHaveLength(6);
    expect(mediumReads.filter((q) => q.level === 'N1')).toHaveLength(6);
    for (const q of mediumReads) {
      expect((q.passage ?? '').length).toBeGreaterThanOrEqual(170);
      expect(q.readingMeta?.trapNotes.length).toBe(3);
    }

    const n5Read = READING_QUESTIONS.find((q) => q.level === 'N5')!;
    const fullRuby = n5Read.readingMeta!.sentences.map((s) => s.ruby).join('');
    const miniDict = buildOfflineVocabDict({
      N5: [
        ['d1', '学生', 'がくせい', 'sinh viên; học sinh', 'HỌC SINH', '', ''],
        ['d2', '速度', 'そくど', 'tốc độ', 'TỐC ĐỘ', '', ''],
        ['d3', '知らせ', 'しらせ', 'tin tức; thông báo', 'TRI', '', ''],
      ],
      N3: [
        ['d4', '寮', 'りょう', 'ký túc xá', 'LIÊU', '', ''],
        ['d5', '行う', 'おこなう', 'thực hiện; tiến hành', 'HÀNH', '', ''],
      ],
    });
    const rubyTokens = tokenizeRubyPassageForTap(fullRuby, n5Read.readingMeta!.glossary, sampleHv, miniDict);
    expect(rubyTokens.map((t) => t.text).join('')).toBe(stripRuby(fullRuby));
    expect(rubyTokens.some((t) => t.segments?.some((seg) => Boolean(seg.rt)))).toBe(true);
    expect(rubyTokens.some((t) => Boolean(t.gloss))).toBe(true);
    expect(rubyTokens.every((t) => t.gloss?.meaning !== 'Chữ Hán trong câu')).toBe(true);

    // Offline dict resolves full compounds (速度), 2-part splits (学生寮), okurigana nouns (知らせ), and verb stems (行う)
    const sampleRuby = '学生寮[がくせいりょう]のお知[し]らせ：速度[そくど]を行[おこな]います。';
    const richTokens = tokenizeRubyPassageForTap(sampleRuby, [], sampleHv, miniDict);
    expect(richTokens.find((t) => t.text === '学生寮')?.gloss?.meaning).toBe('sinh viên + ký túc xá');
    expect(richTokens.find((t) => t.text === '知らせ')?.gloss?.meaning).toBe('tin tức; thông báo');
    expect(richTokens.find((t) => t.text === '速度')?.gloss?.meaning).toBe('tốc độ');
    expect(richTokens.find((t) => t.text === '行')?.gloss?.meaning).toBe('thực hiện; tiến hành');
    // Plain mode (Furigana OFF) also matches multi-Kanji dictionary words cleanly instead of 1-char splits
    const plainRich = tokenizePassageForTap('学生寮のお知らせ：速度を行います。', [], sampleHv, miniDict);
    expect(plainRich.find((t) => t.text === '速度')?.gloss?.meaning).toBe('tốc độ');
    expect(plainRich.find((t) => t.text === '知らせ')?.gloss?.meaning).toBe('tin tức; thông báo');

    // 4) Mathematical & explanation integrity across ALL 50 Context + 50 Star questions
    const KANJI_RE = /[\u4E00-\u9FFF]/;
    expect(CONTEXT_QUESTIONS).toHaveLength(50);
    for (const q of CONTEXT_QUESTIONS) {
      expect(q.skill).toBe('Ngữ cảnh');
      expect(q.prompt).toMatch(/（\s*）/);
      expect(q.explanation.trim().length).toBeGreaterThan(10);
      expect(q.optionTraps).toHaveLength(3);
      expect(q.sentenceReading).toBeTruthy();
      expect(KANJI_RE.test(q.sentenceReading!)).toBe(false);
      expect(q.sentenceMeaning).toBeTruthy();
    }

    expect(STAR_QUESTIONS).toHaveLength(50);
    for (const q of STAR_QUESTIONS) {
      expect(q.skill).toBe('Sắp xếp ★');
      expect(q.starMeta).toBeDefined();
      const meta = q.starMeta!;
      expect(meta.ordered.every((c) => c.trim().length > 0)).toBe(true);
      expect(new Set(meta.ordered).size).toBe(4);
      expect([...q.options].sort()).toEqual([...meta.ordered].sort());
      expect(q.options[q.correctIndex]).toBe(meta.ordered[meta.starSlot]);
      expect(q.cardDraft.example).toContain(meta.ordered.join(''));
      expect(meta.chainNotes.length).toBeGreaterThanOrEqual(2);
      expect(q.sentenceReading).toBeTruthy();
      expect(KANJI_RE.test(q.sentenceReading!)).toBe(false);
    }

    // 5) Selecting Ngữ cảnh + Sắp xếp ★ explicitly delivers 100% curated explained items (zero brittle auto-gen)
    const profile = computeSkillProfile(state.cards, [], [], ['N1']);
    const readiness = computeReadinessSummary(state.cards, [], [], ['N1']);
    let s = 42;
    const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const curatedBundle = assembleAdaptiveOfflineQuiz({
      packsByLevel: {},
      bank: BUILTIN_QUESTIONS,
      attempts: [],
      profile,
      readiness,
      hvMap: sampleHv,
      track: 'N1',
      level: 'ALL',
      skill: ['Ngữ cảnh', 'Sắp xếp ★'],
      count: 10,
      rand,
    });
    expect(curatedBundle.initialQuestions).toHaveLength(10);
    expect(curatedBundle.reservesByLevel).toBeUndefined();
    expect(curatedBundle.initialQuestions.every((q) => q.level === 'N1')).toBe(true);
    expect(
      curatedBundle.initialQuestions.every(
        (q) =>
          (q.skill === 'Ngữ cảnh' && (q.optionTraps?.length ?? 0) === 3) ||
          (q.skill === 'Sắp xếp ★' && Boolean(q.starMeta?.chainNotes.length)),
      ),
    ).toBe(true);
  });

  it('prevents SRS overwhelm (Smart Throttle, 5-day backlog spread, Quiz->Flashcard cross-credit, unified streak, retention presets) and guards compound highlights', () => {
    const t0 = new Date('2026-12-06T08:00:00Z');
    const state = createSeedState(t0);

    // 1) Smart New-Card Throttle
    expect(
      computeSmartNewCap({ dueReviewCount: 10, configuredNewPerDay: 20, newReviewedToday: 0 }).effectiveNewCap,
    ).toBe(20);
    const midThrottle = computeSmartNewCap({ dueReviewCount: 30, configuredNewPerDay: 20, newReviewedToday: 0 });
    expect(midThrottle.throttled).toBe(true);
    expect(midThrottle.effectiveNewCap).toBe(10);
    const heavyThrottle = computeSmartNewCap({
      dueReviewCount: 45,
      configuredNewPerDay: 20,
      newReviewedToday: 0,
      hasPrioritizedNew: true,
    });
    expect(heavyThrottle.throttled).toBe(true);
    expect(heavyThrottle.effectiveNewCap).toBe(3);

    // 2) Backlog ordering (freshest-due first at >=25) + 5-day spread preserving FSRS stability
    const overdueCards = state.cards.slice(0, 30).map((c, idx) => {
      const reviewed = reviewCard(c, 3, new Date(t0.getTime() - (idx + 2) * 86400_000), 'balanced').card;
      return {
        ...reviewed,
        fsrs: { ...reviewed.fsrs, due: new Date(t0.getTime() - (idx + 1) * 86400_000) },
      };
    });
    const backlogQueue = getStudyQueue(overdueCards, {}, t0, 0);
    // idx=0 was due 1 day ago (freshest), idx=29 was due 30 days ago (oldest)
    expect(backlogQueue[0].id).toBe(overdueCards[0].id);

    const spread = spreadOverdueBacklog(overdueCards, 5, 15, t0);
    expect(spread.movedCount).toBe(15);
    expect(getStudyQueue(spread.cards, {}, t0, 0)).toHaveLength(15);
    expect(spread.cards[20].fsrs.stability).toBe(overdueCards[20].fsrs.stability);

    // 3) Cross-credit from fast correct Quiz answer -> matching due Flashcard
    const reviewedTarget = reviewCard(state.cards[0], 3, new Date(t0.getTime() - 2 * 86400_000), 'balanced').card;
    const dueTarget = { ...reviewedTarget, fsrs: { ...reviewedTarget.fsrs, due: new Date(t0.getTime() - 3600_000) } };
    const credited = creditFlashcardFromQuiz({
      cards: [dueTarget, ...state.cards.slice(1)],
      itemFront: dueTarget.front,
      now: t0,
      preset: 'light',
    });
    expect(credited.creditedFront).toBe(dueTarget.front);
    expect(new Date(credited.cards[0].fsrs.due).getTime()).toBeGreaterThan(t0.getTime());

    // 4) Unified daily streak counts Quiz attempts even with zero Flashcard logs
    const quizOnlyStreak = computeStreak([], t0, [
      { answeredAt: t0.getTime() },
      { answeredAt: t0.getTime() - 86400_000 },
    ]);
    expect(quizOnlyStreak).toBe(2);

    // 5) Retention preset sync round-trip & light (85%) produces longer intervals than strict (90%) on mature cards
    const matureBase = reviewCard(
      reviewCard(state.cards[0], 3, new Date(t0.getTime() - 10 * 86400_000), 'balanced').card,
      3,
      new Date(t0.getTime() - 4 * 86400_000),
      'balanced',
    ).card;
    const lightNext = reviewCard(matureBase, 3, t0, 'light').card;
    const strictNext = reviewCard(matureBase, 3, t0, 'strict').card;
    expect(new Date(lightNext.fsrs.due).getTime()).toBeGreaterThanOrEqual(new Date(strictNext.fsrs.due).getTime());

    const syncedRet = validateSyncPayload(
      JSON.parse(JSON.stringify(buildSyncPayload({ ...state, retentionPreset: 'light' }, t0))),
    );
    expect(syncedRet.retentionPreset).toBe('light');

    // 6) Standalone Kanji boundary prevents highlighting 【図書】館 inside compound words
    const compoundPack: { N3: CompactVocabRow[] } = {
      N3: [
        ['c1', '図書', 'としょ', 'sách vở', 'ĐỒ THƯ', '図書館で本を読む。', 'Đọc sách ở thư viện.', 'としょかんでほんをよむ。'],
        ['c2', '資料', 'しりょう', 'tài liệu', 'TƯ LIỆU', '資料を配る。', 'Phát tài liệu.', 'しりょうをくばる。'],
        ['c3', '準備', 'じゅんび', 'chuẩn bị', 'CHUẨN BỊ', '準備をする。', 'Chuẩn bị.', 'じゅんびをする。'],
        ['c4', '確認', 'かくにん', 'xác nhận', 'XÁC NHẬN', '確認する。', 'Xác nhận.', 'かくにんする。'],
      ],
    };
    let seed = 7;
    const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const kQs = generateOfflineVocabKanjiQuestions({
      packsByLevel: compoundPack,
      hvMap: sampleHv,
      level: 'N3',
      skill: 'Kanji',
      count: 4,
      rand: rng,
    });
    const toshoQ = kQs.find((q) => q.cardDraft.front === '図書');
    expect(toshoQ?.prompt.includes('【図書】館')).toBe(false);

    // 7) Promotion check blocks skipping both Grammar & Reading even with 4 other skills
    const noCoreAttempts = Array.from({ length: 30 }, (_, i) => ({
      id: `nc-${i}`,
      questionId: `q-${i}`,
      level: 'N3' as const,
      skill: (['Kanji', 'Từ vựng', 'Đồng nghĩa', 'Ngữ cảnh'] as const)[i % 4],
      correct: true,
      selectedIndex: 0,
      answeredAt: 3000 + i,
      responseMs: 8_000,
    }));
    const blockedPromo = computeLevelPromotion('N3', noCoreAttempts);
    expect(blockedPromo.readyToPromote).toBe(false);
    expect(blockedPromo.missingReasons.some((r) => r.includes('Ngữ pháp hoặc Đọc hiểu'))).toBe(true);
  });

  it('prevents Smart Throttle Zeno drift, mid-session unlock, and post-spread throttle release', () => {
    const t0 = new Date('2026-12-06T08:00:00Z');
    const today = localDateKey(t0.getTime());
    const state = createSeedState(t0);

    // 1) No Zeno leak at >=25: configured=15 -> total cap strictly 8 (not 15)
    let studied = 0;
    while (studied < 20) {
      const cap = computeSmartNewCap({
        dueReviewCount: 30,
        configuredNewPerDay: 15,
        newReviewedToday: studied,
      });
      if (cap.effectiveNewCap <= 0) break;
      studied += 1;
    }
    expect(studied).toBe(8);

    // 2) No Zeno leak at >=40 with prioritized cards: strictly 3 total (not 20)
    let priStudied = 0;
    while (priStudied < 20) {
      const cap = computeSmartNewCap({
        dueReviewCount: 45,
        configuredNewPerDay: 20,
        newReviewedToday: priStudied,
        hasPrioritizedNew: true,
      });
      if (cap.effectiveNewCap <= 0) break;
      priStudied += 1;
    }
    expect(priStudied).toBe(3);
    // Explicit extraNewToday still grants override above throttled cap
    expect(
      computeSmartNewCap({
        dueReviewCount: 45,
        configuredNewPerDay: 20,
        newReviewedToday: 3,
        extraNewToday: 5,
        hasPrioritizedNew: true,
      }).effectiveNewCap,
    ).toBe(5);

    // 3) Mid-session review drain keeps effectiveDueLoad locked at 45 (no progress jump backwards)
    const overdue45 = state.cards.slice(0, 45).map((c, idx) => {
      const rev = reviewCard(c, 3, new Date(t0.getTime() - (idx + 2) * 86400_000), 'balanced').card;
      return { ...rev, fsrs: { ...rev.fsrs, due: new Date(t0.getTime() - (idx + 1) * 3600_000) } };
    });
    const freshNew = state.cards.slice(45, 55);
    const logs = [] as typeof state.reviewLogs;
    const working = [...overdue45, ...freshNew];

    // Review 25 old cards as Good (live due drops 45 -> 20, well below 25)
    for (let i = 0; i < 25; i++) {
      const res = reviewCard(working[i], 3, t0, 'balanced');
      working[i] = res.card;
      logs.push(res.log);
    }
    // Also lapse 3 brand-new cards today (should NOT inflate old-review backlog)
    for (let i = 45; i < 48; i++) {
      const res = reviewCard(working[i], 1, t0, 'balanced');
      working[i] = res.card;
      logs.push(res.log);
    }
    const midSessionLoad = countDailyReviewLoad({
      cards: working,
      reviewLogs: logs,
      filterLevel: 'ALL',
      now: new Date(t0.getTime() + 120_000),
    });
    expect(midSessionLoad.liveDueCount).toBe(20);
    expect(midSessionLoad.effectiveDueLoad).toBe(45);
    const midCap = computeSmartNewCap({
      dueReviewCount: midSessionLoad.effectiveDueLoad,
      liveDueCount: midSessionLoad.liveDueCount,
      configuredNewPerDay: 30,
      newReviewedToday: 0,
    });
    expect(midCap.throttled).toBe(true);
    expect(midCap.effectiveNewCap).toBe(0);
    expect(midCap.reason).toContain('còn 20');

    // 4) Spreading backlog (45 -> 15) keeps Smart Throttle locked all day and resets tomorrow
    const spread = spreadOverdueBacklog([...overdue45, ...freshNew], 5, 15, t0, 'ALL');
    expect(spread.movedCount).toBe(30);
    const backlogSpread = { date: today, level: 'ALL' as const, movedCount: spread.movedCount };
    const postSpreadLoad = countDailyReviewLoad({
      cards: spread.cards,
      reviewLogs: [],
      filterLevel: 'ALL',
      now: t0,
      backlogSpread,
    });
    expect(postSpreadLoad.liveDueCount).toBe(15);
    expect(postSpreadLoad.effectiveDueLoad).toBe(45);
    expect(
      computeSmartNewCap({
        dueReviewCount: postSpreadLoad.effectiveDueLoad,
        liveDueCount: postSpreadLoad.liveDueCount,
        configuredNewPerDay: 20,
        newReviewedToday: 0,
      }).effectiveNewCap,
    ).toBe(0);

    // Persists through validateSyncPayload (localStorage reload)
    const reloaded = validateSyncPayload(
      JSON.parse(JSON.stringify(buildSyncPayload({ ...state, backlogSpread }, t0))),
    );
    expect(reloaded.backlogSpread).toEqual(backlogSpread);

    // Automatically expires tomorrow
    const tomorrow = new Date(t0.getTime() + 26 * 3600_000);
    const tomorrowLoad = countDailyReviewLoad({
      cards: spread.cards,
      reviewLogs: [],
      filterLevel: 'ALL',
      now: tomorrow,
      backlogSpread,
    });
    // 15 kept + 6 scheduled for tomorrow = 21 (NOT 51)
    expect(tomorrowLoad.effectiveDueLoad).toBeLessThan(25);
  });

  it('fixes +extra faucet, level-up filter amnesia, anti-inflation scoring, procedural diversity, and validates +135 N3/N2/N1 long-term questions', () => {
    const t0 = new Date('2026-12-06T08:00:00Z');
    const today = localDateKey(t0.getTime());
    const state = createSeedState(t0);

    // 1) +extraNewToday while throttled grants strictly +10 (NOT an infinite faucet!)
    let extraStudied = 0;
    while (extraStudied < 25) {
      const cap = computeSmartNewCap({
        dueReviewCount: 45,
        configuredNewPerDay: 20,
        newReviewedToday: extraStudied,
        extraNewToday: 10,
      });
      if (cap.effectiveNewCap <= 0) break;
      extraStudied += 1;
    }
    expect(extraStudied).toBe(10);

    // Hardcore toggle disables throttle cleanly
    const hardcoreCap = computeSmartNewCap({
      dueReviewCount: 85,
      configuredNewPerDay: 30,
      newReviewedToday: 5,
      enabled: false,
    });
    expect(hardcoreCap.throttled).toBe(false);
    expect(hardcoreCap.effectiveNewCap).toBe(25);
    expect(hardcoreCap.dailyNewTarget).toBe(30);

    // 2) Level-up filter (N4) keeps due learned N5 reviews alive while hiding unseen N5/N3/N2/N1 cards
    const n5Card = state.cards.find((c) => c.level === 'N5')!;
    const n5Reviewed = reviewCard(n5Card, 3, new Date(t0.getTime() - 4 * 86400_000), 'balanced').card;
    const n5Due = { ...n5Reviewed, fsrs: { ...n5Reviewed.fsrs, due: new Date(t0.getTime() - 3600_000) } };
    const n4Unseen = state.cards.find((c) => c.level === 'N4')!;
    const n3Unseen = state.cards.find((c) => c.level === 'N3')!;
    const n5Unseen = state.cards.filter((c) => c.level === 'N5')[1]!;
    const n4Queue = getStudyQueue([n5Due, n5Unseen, n4Unseen, n3Unseen], { level: 'N4' }, t0, 10);
    expect(n4Queue.map((c) => c.id)).toContain(n5Due.id);
    expect(n4Queue.map((c) => c.id)).toContain(n4Unseen.id);
    expect(n4Queue.map((c) => c.id)).not.toContain(n5Unseen.id);
    expect(n4Queue.map((c) => c.id)).not.toContain(n3Unseen.id);

    // 3) movedByLevel keeps spread load when switching filter ALL -> N2
    const overdueMix = state.cards.slice(0, 40).map((c, idx) => {
      const rev = reviewCard(c, 3, new Date(t0.getTime() - 5 * 86400_000), 'balanced').card;
      return {
        ...rev,
        level: (idx < 25 ? 'N2' : 'N1') as 'N2' | 'N1',
        fsrs: { ...rev.fsrs, due: new Date(t0.getTime() - (idx + 1) * 3600_000) },
      };
    });
    const spreadMix = spreadOverdueBacklog(overdueMix, 5, 15, t0, 'ALL');
    expect(spreadMix.movedCount).toBe(25);
    const n2AfterSwitch = countDailyReviewLoad({
      cards: spreadMix.cards,
      reviewLogs: [],
      filterLevel: 'N2',
      now: t0,
      backlogSpread: {
        date: today,
        level: 'ALL',
        movedCount: spreadMix.movedCount,
        movedByLevel: spreadMix.movedByLevel,
      },
    });
    expect(n2AfterSwitch.effectiveDueLoad).toBe(25);

    // 4) Anti-inflation scoring: repeating 10 memorized N2 questions 5x counts as 10 unique attempts (NOT 50)
    const repeated50 = Array.from({ length: 50 }, (_, i) => ({
      id: `rep-${i}`,
      questionId: `q-n2-mem-${i % 10}`,
      level: 'N2' as const,
      skill: (['Kanji', 'Từ vựng', 'Ngữ pháp', 'Đọc hiểu'] as const)[i % 4],
      correct: true,
      selectedIndex: 0,
      answeredAt: 5000 + i,
      responseMs: 6_000,
    }));
    const antiInflatePromo = computeLevelPromotion('N2', repeated50);
    expect(antiInflatePromo.attemptsCount).toBe(10);
    expect(antiInflatePromo.readyToPromote).toBe(false);
    // Pure N1 requires 50 unique questions
    expect(computeLevelPromotion('N1', []).requiredAttempts).toBe(50);

    // 5) Procedural Vocab variety (Cloze + Reverse + Contextual) + SRS due-card bias
    const miniPacks: { N2: CompactVocabRow[] } = {
      N2: [
        ['p1', '解消', 'かいしょう', 'xóa tan căng thẳng', 'GIẢI TIÊU', '人手不足を解消する。', 'Xóa tan thiếu nhân lực.', 'ひとでぶそくをかいしょうする。'],
        ['p2', '解決', 'かいけつ', 'xử lý vấn đề', 'GIẢI QUYẾT', '問題を解決する。', 'Xử lý vấn đề.', 'もんだいをかいけつする。'],
        ['p3', '解除', 'かいじょ', 'hủy hợp đồng', 'GIẢI TRỪ', '契約を解除する。', 'Hủy hợp đồng.', 'けいやくをかいじょする。'],
        ['p4', '解散', 'かいさん', 'tan rã nhóm họp', 'GIẢI TÁN', '会議後に解散した。', 'Tan rã sau cuộc họp.', 'かいぎごにかいさんした。'],
        ['p5', '削減', 'さくげん', 'cắt giảm chi phí', 'TƯỚC GIẢM', '経費を大幅に削減する。', 'Cắt giảm mạnh kinh phí.', 'けいひをおおはばにさくげんする。'],
        ['p6', '究明', 'きゅうめい', 'điều tra tận gốc', 'CỨU MINH', '原因を究明する。', 'Làm rõ nguyên nhân.', 'げんいんをきゅうめいする。'],
      ],
    };
    const hvMini: KanjiHvMap = {
      解: ['giải', 'カイ', 'と.く', 3],
      消: ['tiêu', 'ショウ', 'け.す', 3],
      決: ['quyết', 'ケツ', 'き.める', 3],
      除: ['trừ', 'ジョ', 'のぞ.く', 3],
      散: ['tán', 'サン', 'ち.る', 3],
      削: ['tước', 'サク', 'けず.る', 2],
      減: ['giảm', 'ゲン', 'へ.る', 2],
      究: ['cứu', 'キュウ', 'きわ.める', 3],
      明: ['minh', 'メイ', 'あか.るい', 4],
    };
    let s = 13;
    const rng = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const vocabMix = generateOfflineVocabKanjiQuestions({
      packsByLevel: miniPacks,
      hvMap: hvMini,
      level: 'N2',
      skill: 'Từ vựng',
      count: 6,
      srsDueFronts: new Set(['削減', '究明']),
      rand: rng,
    });
    expect(vocabMix.slice(0, 2).map((q) => q.cardDraft.front).sort()).toEqual(['削減', '究明']);
    expect(vocabMix.some((q) => q.id.includes('-vcloze-'))).toBe(true);
    expect(vocabMix.some((q) => q.id.includes('-vrev-'))).toBe(true);

    // 6) Validate ALL +135 new curated N3/N2/N1 questions (0 Kanji in sentenceReading, unique IDs, math checks)
    const KANJI_RE = /[\u4E00-\u9FFF]/;
    expect(LONG_TERM_CONTEXT_QUESTIONS).toHaveLength(45);
    expect(LONG_TERM_STAR_QUESTIONS).toHaveLength(45);
    expect(LONG_TERM_GRAMMAR_QUESTIONS).toHaveLength(30);
    expect(LONG_TERM_READING_QUESTIONS).toHaveLength(15);

    const allIds = BUILTIN_QUESTIONS.map((q) => q.id);
    expect(new Set(allIds).size).toBe(allIds.length);

    for (const q of LONG_TERM_CONTEXT_QUESTIONS) {
      expect(q.prompt).toMatch(/（\s*）/);
      expect(q.optionTraps).toHaveLength(3);
      expect(q.sentenceReading).toBeTruthy();
      expect(KANJI_RE.test(q.sentenceReading!)).toBe(false);
    }
    for (const q of LONG_TERM_STAR_QUESTIONS) {
      const meta = q.starMeta!;
      expect(new Set(meta.ordered).size).toBe(4);
      expect([...q.options].sort()).toEqual([...meta.ordered].sort());
      expect(q.options[q.correctIndex]).toBe(meta.ordered[meta.starSlot]);
      expect(q.cardDraft.example).toContain(meta.ordered.join(''));
      expect(meta.chainNotes.length).toBeGreaterThanOrEqual(2);
      expect(KANJI_RE.test(q.sentenceReading!)).toBe(false);
    }
    for (const q of LONG_TERM_GRAMMAR_QUESTIONS) {
      expect(q.prompt).toMatch(/（\s*）/);
      expect(q.sentenceReading).toBeTruthy();
      expect(KANJI_RE.test(q.sentenceReading!)).toBe(false);
    }
    for (const q of LONG_TERM_READING_QUESTIONS) {
      expect(q.readingMeta?.trapNotes).toHaveLength(3);
      expect((q.passage ?? '').length).toBeGreaterThanOrEqual(135);
      expect(KANJI_RE.test(q.sentenceReading!)).toBe(false);
    }
    // Check N1 A/B comparison & N2 Long/Info passages exist with real long-form length
    expect(LONG_TERM_READING_QUESTIONS.filter((q) => q.readingMeta?.tierLabel.includes('So sánh A/B'))).toHaveLength(3);
    const longEssays = LONG_TERM_READING_QUESTIONS.filter((q) => q.readingMeta?.tierLabel.includes('Trường văn'));
    expect(longEssays).toHaveLength(6);
    expect(longEssays.every((q) => (q.passage ?? '').length >= 340)).toBe(true);
    expect(LONG_TERM_READING_QUESTIONS.filter((q) => q.readingMeta?.tierLabel.includes('Tìm thông tin'))).toHaveLength(2);
  });

  it('preserves streak across chosen restDays without adding fake days and skips restDays in backlog spread', () => {
    // 2026-12-07 is Monday (day=1). User studies Mon..Thu (Dec 3..4? Let's construct exact Mon..Thu: Nov 30, Dec 1, Dec 2, Dec 3)
    // Rest days: Fri(5), Sat(6), Sun(0). Checked on Monday Dec 7 morning before studying!
    const monDec7 = new Date(2026, 11, 7, 9, 0, 0); // Monday
    expect(monDec7.getDay()).toBe(1);
    const thuDec3 = new Date(2026, 11, 3, 18, 0, 0); // Thursday
    const wedDec2 = new Date(2026, 11, 2, 18, 0, 0); // Wednesday
    const tueDec1 = new Date(2026, 11, 1, 18, 0, 0); // Tuesday
    const monNov30 = new Date(2026, 10, 30, 18, 0, 0); // Monday
    const restFriSatSun = [5, 6, 0];

    const attempts = [monNov30, tueDec1, wedDec2, thuDec3].map((d) => ({ answeredAt: d.getTime() }));
    // Without restDays: broken (0)
    expect(computeStreak([], monDec7, attempts, [])).toBe(0);
    // With Fri/Sat/Sun restDays: bridged at exact 4 real study days (not 7 fake days!)
    expect(computeStreak([], monDec7, attempts, restFriSatSun)).toBe(4);
    // Missing Monday too (checked on Tuesday Dec 8 before studying): breaks cleanly to 0!
    const tueDec8 = new Date(2026, 11, 8, 9, 0, 0);
    expect(computeStreak([], tueDec8, attempts, restFriSatSun)).toBe(0);

    // Backlog spread skips Fri/Sat/Sun rest days completely
    const state = createSeedState(monDec7);
    const overdue = state.cards.slice(0, 30).map((c, idx) => {
      const rev = reviewCard(c, 3, new Date(monDec7.getTime() - (idx + 3) * 86400_000), 'balanced').card;
      return { ...rev, fsrs: { ...rev.fsrs, due: new Date(monDec7.getTime() - (idx + 1) * 3600_000) } };
    });
    const spread = spreadOverdueBacklog(overdue, 5, 15, monDec7, 'ALL', restFriSatSun);
    expect(spread.movedCount).toBe(15);
    for (const c of spread.cards) {
      const dueDate = new Date(c.fsrs.due);
      if (dueDate.getTime() > monDec7.getTime()) {
        expect(restFriSatSun).not.toContain(dueDate.getDay());
      }
    }

    // restDays persists across validateSyncPayload & mergeStates
    const synced = validateSyncPayload(
      JSON.parse(JSON.stringify(buildSyncPayload({ ...state, restDays: restFriSatSun, smartThrottleEnabled: false }, monDec7))),
    );
    expect(synced.restDays).toEqual(restFriSatSun);
    expect(synced.smartThrottleEnabled).toBe(false);
    const merged = mergeStates(state, { ...synced, settingsUpdatedAt: monDec7.getTime() + 5000 }).next;
    expect(merged.restDays).toEqual(restFriSatSun);
    expect(merged.smartThrottleEnabled).toBe(false);
  });

  it('migrates legacy localStorage to IndexedDB cleanly, coalesces parallel writes, and survives QuotaExceededError', async () => {
    const lsMap = new Map<string, string>();
    const mockLocalStorage = {
      getItem: (k: string) => lsMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        lsMap.set(k, v);
      },
      removeItem: (k: string) => {
        lsMap.delete(k);
      },
    };

    const idbStore = new Map<string, unknown>();
    let putCount = 0;
    const mockIdbFactory = {
      open: () => {
        const req: Record<string, unknown> = {};
        const db = {
          objectStoreNames: { contains: () => true },
          createObjectStore: () => ({}),
          close: () => {},
          transaction: () => {
            const tx: Record<string, unknown> = {};
            const store = {
              get: (k: string) => {
                const gReq: Record<string, unknown> = {};
                queueMicrotask(() => {
                  gReq.result = idbStore.get(k);
                  (gReq.onsuccess as (() => void) | undefined)?.();
                });
                return gReq;
              },
              put: (val: unknown, k: string) => {
                putCount += 1;
                queueMicrotask(() => {
                  idbStore.set(k, val);
                  (tx.oncomplete as (() => void) | undefined)?.();
                });
              },
            };
            tx.objectStore = () => store;
            return tx;
          },
        };
        queueMicrotask(() => {
          req.result = db;
          (req.onsuccess as (() => void) | undefined)?.();
        });
        return req;
      },
    };

    try {
      vi.stubGlobal('localStorage', mockLocalStorage);
      vi.stubGlobal('indexedDB', mockIdbFactory);

      // 1. Legacy user with existing localStorage state upgrades cleanly to IndexedDB without data loss
      const t0 = new Date('2026-12-07T09:00:00Z');
      const legacy = { ...createSeedState(t0), dailyGoal: 37, onboarded: true };
      expect(saveLocalState(legacy)).toBe(true);
      expect(lsMap.size).toBe(1);

      const loaded = await loadPersistedState();
      expect(loaded?.dailyGoal).toBe(37);
      expect(loaded?.onboarded).toBe(true);
      expect(idbStore.size).toBe(1);
      expect(lsMap.size).toBe(0); // Legacy key cleaned ONLY after IDB write succeeded

      // 2. Rapid parallel writes coalesce into latest state without race conditions
      const s1 = { ...legacy, dailyGoal: 41 };
      const s2 = { ...legacy, dailyGoal: 42 };
      const s3 = { ...legacy, dailyGoal: 43 };
      const putsBefore = putCount;
      const results = await Promise.all([
        savePersistedState(s1),
        savePersistedState(s2),
        savePersistedState(s3),
      ]);
      expect(results.every((r) => r.ok && r.backend === 'idb')).toBe(true);
      expect(putCount - putsBefore).toBeLessThanOrEqual(2); // s2 coalesced away by s3
      const reloaded = await loadPersistedState();
      expect(reloaded?.dailyGoal).toBe(43);

      // 3. QuotaExceededError on localStorage fallback never throws unhandled
      vi.stubGlobal('indexedDB', undefined);
      vi.stubGlobal('localStorage', {
        getItem: () => null,
        setItem: () => {
          throw new DOMException('Quota exceeded', 'QuotaExceededError');
        },
        removeItem: () => {},
      });
      expect(saveLocalState(s3)).toBe(false);
      const quotaRes = await savePersistedState(s3);
      expect(quotaRes.ok).toBe(false);
      expect(quotaRes.backend).toBe('localStorage');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('stays accurate and fast on 1-year hardcore scale (5,500 cards, 45,000 review logs, 13,000 quiz attempts)', () => {
    const now = new Date(2026, 11, 7, 12, 0, 0);
    const seed = createSeedState(now);
    const template = seed.cards[0];
    const levels: Array<'N5' | 'N4' | 'N3' | 'N2' | 'N1'> = ['N5', 'N4', 'N3', 'N2', 'N1'];
    const kinds: Array<'Từ vựng' | 'Kanji' | 'Ngữ pháp'> = ['Từ vựng', 'Kanji', 'Ngữ pháp'];
    const skills: Array<'Kanji' | 'Từ vựng' | 'Đồng nghĩa' | 'Ngữ pháp' | 'Ngữ cảnh' | 'Sắp xếp ★' | 'Đọc hiểu'> = [
      'Kanji',
      'Từ vựng',
      'Đồng nghĩa',
      'Ngữ pháp',
      'Ngữ cảnh',
      'Sắp xếp ★',
      'Đọc hiểu',
    ];

    const cards = Array.from({ length: 5500 }, (_, i) => ({
      ...template,
      id: `yr-card-${i}`,
      front: `語${i}`,
      level: levels[i % levels.length],
      kind: kinds[i % kinds.length],
      fsrs: {
        ...template.fsrs,
        state: i < 4500 ? 2 : 0,
        reps: i < 4500 ? 6 : 0,
        stability: i < 4500 ? 21 : 0,
        due: new Date(now.getTime() + (i < 120 ? -3600_000 : 10 * 86400_000)),
      },
    }));

    // 45,000 logs spread across 365 days, with exact 25 reviews today (5 first reviews)
    const dayMs = 86400_000;
    const logs = Array.from({ length: 45_000 }, (_, i) => {
      const isToday = i >= 44_975;
      const daysAgo = isToday ? 0 : Math.floor(((44_974 - i) / 44_975) * 364) + 1;
      return {
        id: `yr-log-${i}`,
        cardId: `yr-card-${i % 4500}`,
        grade: (i % 5 === 0 ? 2 : 3) as 2 | 3,
        reviewedAt: now.getTime() - daysAgo * dayMs - (i % 3600) * 1000,
        isFirstReview: i >= 44_995,
      };
    });

    const attempts = Array.from({ length: 13_000 }, (_, i) => ({
      id: `yr-q-${i}`,
      questionId: `q-${i % 900}`,
      skill: skills[i % skills.length],
      level: levels[i % levels.length],
      correct: i % 4 !== 0,
      selectedIndex: i % 4 === 0 ? 1 : 0,
      responseMs: 6000 + (i % 15) * 1000,
      answeredAt: now.getTime() - Math.floor(((12_999 - i) / 13_000) * 364) * dayMs,
    }));

    const tStart = performance.now();
    const revToday = countReviewsToday(logs, now);
    const newToday = countNewReviewsToday(logs, now);
    const cram = buildTodayCramDeck(cards, logs, now);
    const load = countDailyReviewLoad({ cards, reviewLogs: logs, now });
    const streak = computeStreak(logs, now, attempts, [0]);
    const queue = getStudyQueue(cards, { level: 'ALL' }, now, 10);
    const recallPathMs = performance.now() - tStart;

    const tQuizStart = performance.now();
    const profile = computeSkillProfile(cards, logs, attempts, ['N2', 'N1']);
    const readiness = computeReadinessSummary(cards, logs, attempts, ['N2', 'N1']);
    const quizPathMs = performance.now() - tQuizStart;

    expect(revToday).toBe(25);
    expect(newToday).toBe(5);
    expect(cram.length).toBe(25);
    expect(load.liveDueCount).toBeGreaterThan(0);
    expect(streak).toBeGreaterThanOrEqual(300);
    expect(queue.length).toBeGreaterThan(0);
    expect(profile).toHaveLength(7);
    expect(readiness.masteredCount).toBe(4500);
    // Keep 1-year recall hot path fast (<50ms on Node V8; was ~182ms combined before P0)
    expect(recallPathMs).toBeLessThan(50);
    expect(quizPathMs).toBeLessThan(60);
  });

  it('rescues N1 homographs with distinct readings (front+reading dedupe) while blocking exact duplicates', () => {
    const now = new Date('2026-12-07T10:00:00Z');
    const baseState = createSeedState(now);
    const n3Row: CompactVocabRow = [
      'n3-mitomeru',
      '認める',
      'みとめる',
      'công nhận; thừa nhận',
      'nhận',
      '彼の功績を認める。',
      'Công nhận thành tích của anh ấy.',
    ];
    const n1AltRow: CompactVocabRow = [
      'n1-shitatameru',
      '認める',
      'したためる',
      'viết thư trang trọng',
      'nhận',
      '感謝の手紙を認める。',
      'Viết một bức thư cảm ơn trang trọng.',
    ];
    const exactDupRow: CompactVocabRow = [
      'n1-dup-mitomeru',
      '認める',
      'みとめる',
      'thừa nhận (trùng)',
      'nhận',
      'ミスを認める。',
      'Thừa nhận lỗi.',
    ];

    const first = enrollVocabBatch({
      level: 'N3',
      entries: [n3Row],
      existingCards: baseState.cards,
      count: 5,
      milestoneId: '',
      now,
    });
    expect(first.addedCards).toHaveLength(1);

    const second = enrollVocabBatch({
      level: 'N1',
      entries: [n1AltRow, exactDupRow],
      existingCards: [...baseState.cards, ...first.addedCards],
      count: 5,
      milestoneId: '',
      now,
    });
    // Distinct reading したためる is rescued; exact duplicate みとめる is still blocked!
    expect(second.addedCards.map((c) => `${c.front}|${c.reading}`)).toEqual(['認める|したためる']);

    // Offline Kanji quiz also preserves the N1 alternate reading and forbids みとめる as a distractor
    const extraN1: CompactVocabRow[] = [
      n1AltRow,
      ['n1-b', '払拭', 'ふっしょく', 'xóa tan hoàn toàn', 'phất thức', '不安を払拭する。', 'Xóa tan lo lắng.'],
      ['n1-c', '網羅', 'もうら', 'bao quát toàn bộ', 'võng la', '全項目を網羅する。', 'Bao quát mọi hạng mục.'],
      ['n1-d', '露呈', 'ろてい', 'phơi bày ra', 'lộ trình', '問題が露呈した。', 'Vấn đề bị phơi bày.'],
      ['n1-e', '頓挫', 'とんざ', 'đình trệ; bế tắc', 'đốn tỏa', '計画が頓挫した。', 'Kế hoạch bị đình trệ.'],
    ];
    const generated = generateOfflineVocabKanjiQuestions({
      packsByLevel: { N3: [n3Row], N1: extraN1 },
      hvMap: {},
      level: 'N1',
      skill: 'Kanji',
      count: 5,
    });
    const altQ = generated.find((q) => q.cardDraft.front === '認める');
    expect(altQ).toBeDefined();
    if (altQ) {
      expect(altQ.cardDraft.reading).toBe('したためる');
      if (altQ.options[altQ.correctIndex] === 'したためる') {
        expect(altQ.options).not.toContain('みとめる');
      }
    }
  });

  it('fixes Cloze answer leak, keeps procedural IDs deterministic (anti-inflation), sets default 10 new/day, dedupes passages & validates +132 web-expanded questions', () => {
    // 1. Default newCardsPerDay lowered to 10 for brand-new learners
    expect(createSeedState().newCardsPerDay).toBe(10);

    // 2. Cloze hides Vietnamese meaning, blanks ALL repeated target occurrences, and uses deterministic IDs
    const clozePack: CompactVocabRow[] = [
      ['c1', '集計', 'しゅうけい', 'tổng hợp số liệu', 'tập kế', '集計の結果をもう一度集計する。', 'Tổng hợp lại kết quả tổng hợp.'],
      ['c2', '徹底', 'てってい', 'triệt để', 'triệt để', '安全確認を徹底して事故を防ぐ。', 'Thực hiện triệt để kiểm tra an toàn.'],
      ['c3', '配慮', 'はいりょ', 'quan tâm chu đáo', 'phối lự', '利用者に配慮した設計にする。', 'Thiết kế quan tâm tới người dùng.'],
      ['c4', '把握', 'はあく', 'nắm bắt', 'bả ác', '現状を正確に把握することが大切だ。', 'Nắm bắt chính xác hiện trạng rất quan trọng.'],
      ['c5', '削減', 'さくげん', 'cắt giảm', 'tước giảm', '無駄なコストを削減する計画だ。', 'Kế hoạch cắt giảm chi phí lãng phí.'],
    ];
    const run1 = generateOfflineVocabKanjiQuestions({
      packsByLevel: { N2: clozePack },
      hvMap: {},
      level: 'N2',
      skill: 'Từ vựng',
      count: 5,
      rand: () => 0.1,
    });
    const run2 = generateOfflineVocabKanjiQuestions({
      packsByLevel: { N2: clozePack },
      hvMap: {},
      level: 'N2',
      skill: 'Từ vựng',
      count: 5,
      rand: () => 0.1,
    });
    expect(run1.map((q) => q.id)).toEqual(run2.map((q) => q.id)); // Deterministic IDs (no timestamp)
    const clozeQs = run1.filter((q) => q.id.includes('-vcloze-'));
    expect(clozeQs.length).toBeGreaterThan(0);
    for (const cq of clozeQs) {
      // Never leaks Vietnamese meaning or leaves target word unblanked inside the sentence
      expect(cq.prompt).not.toContain(cq.cardDraft.meaning.split(';')[0].trim());
      expect(cq.prompt).not.toContain(cq.cardDraft.front);
      expect(cq.sentenceMeaning).toBeTruthy();
      expect(cq.explanation).toContain(cq.cardDraft.meaning);
    }

    // 3. selectAdaptiveQuestions avoids picking 2 questions from the same shared passage in one session
    const sharedReadings = BUILTIN_QUESTIONS.filter((q) => q.skill === 'Đọc hiểu' && q.level === 'N2');
    const pickedReadings = selectAdaptiveQuestions(sharedReadings, [], [], {
      level: 'N2',
      skill: 'Đọc hiểu',
      count: 10,
      rand: () => 0.25,
    });
    const uniquePassages = new Set(pickedReadings.map((q) => q.passage?.trim()));
    expect(uniquePassages.size).toBe(10);

    // 4. All +132 web-expanded questions pass 0-Kanji reading, unique ID, and rich annotation checks
    const webAll = [
      ...WEB_CONTEXT_QUESTIONS,
      ...WEB_STAR_QUESTIONS,
      ...WEB_GRAMMAR_QUESTIONS,
      ...WEB_READING_QUESTIONS,
    ];
    expect(WEB_CONTEXT_QUESTIONS).toHaveLength(40);
    expect(WEB_STAR_QUESTIONS).toHaveLength(30);
    expect(WEB_GRAMMAR_QUESTIONS).toHaveLength(30);
    expect(WEB_READING_QUESTIONS).toHaveLength(32);
    expect(webAll).toHaveLength(132);

    const allIds = BUILTIN_QUESTIONS.map((q) => q.id);
    expect(new Set(allIds).size).toBe(allIds.length); // Zero duplicate IDs across entire 1,227-question bank

    const kanjiRe = /[\u4E00-\u9FFF]/;
    for (const q of webAll) {
      expect(q.options).toHaveLength(4);
      expect(q.explanation.length).toBeGreaterThan(10);
      expect(q.sentenceMeaning && q.sentenceMeaning.length > 5).toBe(true);
      expect(q.sentenceReading && !kanjiRe.test(q.sentenceReading), `Kanji in sentenceReading of ${q.id}: ${q.sentenceReading}`).toBe(true);
      if (q.skill === 'Đọc hiểu') {
        expect(q.readingMeta?.sentences.length).toBeGreaterThanOrEqual(3);
        expect(q.readingMeta?.glossary.length).toBeGreaterThanOrEqual(2);
        expect(q.readingMeta?.trapNotes.length).toBe(3);
      }
      if (q.skill === 'Ngữ cảnh') {
        expect(q.optionTraps?.length).toBe(3);
      }
      if (q.skill === 'Sắp xếp ★') {
        expect(q.starMeta?.ordered).toHaveLength(4);
        expect(q.starMeta?.chainNotes.length).toBeGreaterThanOrEqual(2);
      }
    }
    // All 32 web reading passages are strictly independent (32 unique passages)
    expect(new Set(WEB_READING_QUESTIONS.map((q) => q.passage)).size).toBe(32);
  });
});
