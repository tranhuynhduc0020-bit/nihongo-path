import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { State } from 'ts-fsrs';
import {
  DOUBLE_BACK_EXIT_WINDOW_MS,
  evaluateDoubleBackExit,
  resolveBackAction,
} from './backNav';
import {
  assembleAdaptiveOfflineQuiz,
  classifyJapanesePos,
  generateOfflineSynonymQuestions,
  isTransitivityConflict,
} from './offlineQuizGen';
import {
  GRAMMAR_PACK_TOTAL,
  buildGrammarEnrollmentCards,
  loadGrammarQuestions,
} from './quizBankLoader';
import { BUILTIN_QUESTIONS } from './quizBank';
import { EXTRA_READING_CHOUBUN_QUESTIONS } from './extraReadingChoubunBank';
import { stripRuby, tokenizePassageForTap, tokenizeRubyPassageForTap } from './readingRuby';
import type { KanjiHvMap } from './kanjiHv';
import { createSeedState } from './seed';
import {
  computeSmartNewCap,
  createInitialFsrs,
  getStudyDayKey,
  getStudyQueue,
  isDue,
  nextStudyDayBoundary,
} from './srs';
import { upsertEnrolledCards } from './sync';
import type { QuizAttempt, QuizQuestion, StudyCard } from './types';
import type { CompactVocabRow, PackLevel } from './vocabPacks';
import {
  CORE_PROMOTION_SKILLS,
  PROMOTION_SKILL_FLOOR_PCT,
  computeLevelPromotion,
  computeReadinessSummary,
  computeSkillProfile,
  dedupeFirstByQuestion,
} from './weakness';

const PACKS_DIR = path.resolve(process.cwd(), 'public', 'packs');

function readPackJson(level: PackLevel): CompactVocabRow[] {
  return JSON.parse(
    fs.readFileSync(path.join(PACKS_DIR, `${level.toLowerCase()}.json`), 'utf8'),
  ) as CompactVocabRow[];
}

describe('Upgrade 1: Procedural Đồng nghĩa guards + 7-day Reading passage cooldown', () => {
  it('classifies Japanese POS/script buckets accurately', () => {
    expect(classifyJapanesePos('済ませる', 'すませる', 'kết thúc')).toBe('ichidan');
    expect(classifyJapanesePos('終わる', 'おわる', 'kết thúc')).toBe('godan');
    expect(classifyJapanesePos('開ける', 'あける', 'mở ra')).toBe('ichidan');
    expect(classifyJapanesePos('開く', 'あく', 'mở')).toBe('godan');
    expect(classifyJapanesePos('新しい', 'あたらしい', 'mới')).toBe('i-adj');
    expect(classifyJapanesePos('明らか', 'あきらか', 'rõ ràng')).toBe('na-adj');
    expect(classifyJapanesePos('にっこり', '', 'mỉm cười')).toBe('adverb-onomatopoeia');
    expect(classifyJapanesePos('いきなり', '', 'bất ngờ')).toBe('adverb-onomatopoeia');
    expect(classifyJapanesePos('汗びっしょり', 'あせびっしょり', 'ướt sũng')).toBe('adverb-onomatopoeia');
    expect(classifyJapanesePos('ぴかぴか', '', 'lấp lánh')).toBe('adverb-onomatopoeia');
    expect(classifyJapanesePos('チャンス', '', 'cơ hội')).toBe('katakana');
    expect(classifyJapanesePos('過半数', 'かはんすう', 'đa số')).toBe('kanji-compound');
    expect(classifyJapanesePos('微笑', 'びしょう', 'mỉm cười')).toBe('suru-noun');
  });

  it('detects transitive vs intransitive verb conflicts including -eru/-aru opposites', () => {
    expect(isTransitivityConflict({ front: '済ませる', reading: 'すませる' }, { front: '終る', reading: 'おわる' })).toBe(true);
    expect(isTransitivityConflict({ front: '済ませる', reading: 'すませる' }, { front: '終わる', reading: 'おわる' })).toBe(true);
    expect(isTransitivityConflict({ front: '閉める', reading: 'しめる' }, { front: '閉まる', reading: 'しまる' })).toBe(true);
    expect(isTransitivityConflict({ front: '開ける', reading: 'あける' }, { front: '開く', reading: 'あく' })).toBe(true);
    expect(isTransitivityConflict({ front: '始める', reading: 'はじめる' }, { front: '始まる', reading: 'はじまる' })).toBe(true);
    expect(isTransitivityConflict({ front: '続ける', reading: 'つづける' }, { front: '続く', reading: 'つづく' })).toBe(true);
    expect(isTransitivityConflict({ front: '決める', reading: 'きめる' }, { front: '決まる', reading: 'きまる' })).toBe(true);
    expect(isTransitivityConflict({ front: '集める', reading: 'あつめる' }, { front: '集まる', reading: 'あつまる' })).toBe(true);
    expect(isTransitivityConflict({ front: '進める', reading: 'すすめる' }, { front: '進む', reading: 'すすむ' })).toBe(true);
    expect(isTransitivityConflict({ front: '高める', reading: 'たかめる' }, { front: '高まる', reading: 'たかまる' })).toBe(true);
    // Genuine same-transitivity verbs must NOT conflict
    expect(isTransitivityConflict({ front: '歩く', reading: 'あるく' }, { front: '歩む', reading: 'あゆむ' })).toBe(false);
    expect(isTransitivityConflict({ front: '済ませる', reading: 'すませる' }, { front: '終える', reading: 'おえる' })).toBe(false);
  });

  it('blocks transitivity opposites, POS/script mismatches, weak-sense false friends, and off-script distractors', () => {
    const pack: Partial<Record<PackLevel, CompactVocabRow[]>> = {
      N2: [
        // Transitive vs intransitive trap
        ['t1', '済ませる', 'すませる', 'kết thúc', 'tế', '食事を済ませる。', 'Ăn xong bữa ăn.'],
        ['t2', '終わる', 'おわる', 'kết thúc', 'chung', '授業が終わる。', 'Giờ học kết thúc.'],
        // Adverb/onomatopoeia vs Kanji noun/adj traps
        ['t3', 'にっこり', '', 'mỉm cười', '', '彼女はにっこり笑った。', 'Cô ấy mỉm cười.'],
        ['t4', '微笑', 'びしょう', 'mỉm cười', 'vi tiếu', '静かに微笑した。', 'Mỉm cười nhẹ nhàng.'],
        ['t5', 'いきなり', '', 'bất ngờ', '', 'いきなり雨が降った。', 'Trời đột ngột đổ mưa.'],
        ['t6', '案外', 'あんがい', 'bất ngờ', 'án ngoại', '案外簡単だった。', 'Dễ một cách bất ngờ.'],
        ['t7', '汗びっしょり', 'あせびっしょり', 'ướt sũng', 'hãn', '走って汗びっしょりになった。', 'Chạy nên ướt sũng mồ hôi.'],
        ['t8', 'ずぶ濡れ', 'ずぶぬれ', 'ướt sũng', 'nhu', '雨でずぶ濡れになった。', 'Ướt sũng vì mưa.'],
        // Polysemous / false-friend pair (達者 vs 健在)
        ['t9', '達者', 'たっしゃ', 'với sức khỏe tốt', 'đạt giả', '彼女はフランス語が達者だ。', 'Cô ấy giỏi tiếng Pháp.'],
        ['t10', '健在', 'けんざい', 'với sức khỏe tốt', 'kiện tại', 'お父様は健在ですか。', 'Cha bạn vẫn khỏe mạnh chứ?'],
        ['t11', '達者', 'たっしゃ2', 'khỏe mạnh; thành thạo', 'đạt giả', '英語が達者だ。', 'Giỏi tiếng Anh.'],
        ['t12', '健在', 'けんざい2', 'khỏe mạnh; còn sống', 'kiện tại', '祖父は健在だ。', 'Ông nội vẫn còn sống khỏe.'],
        // Valid Kanji noun pair + off-script noise (ぴかぴか, ねじ) vs valid Kanji noun distractors
        ['g1', '過半数', 'かはんすう', 'đa số', 'quá bán số', '出席者の過半数が賛成した。', 'Quá nửa người tham dự tán thành.'],
        ['g2', '大半', 'たいはん', 'đa số', 'đại bán', '日本の寺院の大半は木造だ。', 'Phần lớn chùa ở Nhật làm bằng gỗ.'],
        ['n1', 'ぴかぴか', '', 'lấp lánh', '', '床がぴかぴかだ。', 'Sàn nhà sáng bóng.'],
        ['n2', 'ねじ', '', 'ốc vít', '', 'ねじを締める。', 'Siết ốc vít.'],
        ['n3', 'チャンス', '', 'cơ hội', '', 'チャンスをつかむ。', 'Nắm bắt cơ hội.'],
        ['d1', '傾向', 'けいこう', 'khuynh hướng', 'khuynh hướng', '最近の傾向を調べる。', 'Tìm hiểu xu hướng gần đây.'],
        ['d2', '資料', 'しりょう', 'tài liệu', 'tư liệu', '資料を配る。', 'Phát tài liệu.'],
        ['d3', '予算', 'よさん', 'ngân sách', 'dự toán', '予算を決める。', 'Quyết định ngân sách.'],
      ],
    };

    const qs = generateOfflineSynonymQuestions({
      packsByLevel: pack,
      hvMap: {},
      level: 'N2',
      count: 20,
      rand: () => 0.15,
    });

    const pairs = qs.map((q) => q.cardDraft.front);
    expect(pairs).not.toContain('済ませる ≈ 終わる');
    expect(pairs).not.toContain('終わる ≈ 済ませる');
    expect(pairs).not.toContain('にっこり ≈ 微笑');
    expect(pairs).not.toContain('微笑 ≈ にっこり');
    expect(pairs).not.toContain('いきなり ≈ 案外');
    expect(pairs).not.toContain('案外 ≈ いきなり');
    expect(pairs).not.toContain('汗びっしょり ≈ ずぶ濡れ');
    expect(pairs).not.toContain('ずぶ濡れ ≈ 汗びっしょり');
    expect(pairs).not.toContain('達者 ≈ 健在');
    expect(pairs).not.toContain('健在 ≈ 達者');

    const kahansuu = qs.find((q) => q.cardDraft.front === '過半数 ≈ 大半');
    expect(kahansuu).toBeDefined();
    expect(kahansuu!.options[kahansuu!.correctIndex]).toBe('大半');
    expect(kahansuu!.options).not.toContain('ぴかぴか');
    expect(kahansuu!.options).not.toContain('ねじ');
    expect(kahansuu!.options).not.toContain('チャンス');
    expect(kahansuu!.options).not.toContain('済ませる');
  });

  it('audits real N3/N2/N1 vocab packs: zero banned pairs and script-matched distractors', () => {
    const packsByLevel: Partial<Record<PackLevel, CompactVocabRow[]>> = {
      N5: readPackJson('N5'),
      N4: readPackJson('N4'),
      N3: readPackJson('N3'),
      N2: readPackJson('N2'),
      N1: readPackJson('N1'),
    };
    let s = 17;
    const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const bannedPairs = [
      '済ませる ≈ 終る',
      '済ませる ≈ 終わる',
      'にっこり ≈ 微笑',
      'いきなり ≈ 案外',
      'びっしょり ≈ ずぶ濡れ',
      '達者 ≈ 健在',
      '健在 ≈ 達者',
    ];
    for (const lvl of ['N3', 'N2', 'N1'] as const) {
      const qs = generateOfflineSynonymQuestions({
        packsByLevel,
        hvMap: {},
        level: lvl,
        count: 60,
        rand,
      });
      expect(qs.length).toBeGreaterThan(0);
      for (const q of qs) {
        expect(bannedPairs).not.toContain(q.cardDraft.front);
        const answer = q.options[q.correctIndex];
        const ansHasKanji = /[\u4E00-\u9FFF]/.test(answer);
        if (ansHasKanji) {
          for (const opt of q.options) {
            expect(opt).not.toBe('ぴかぴか');
            expect(opt).not.toBe('ねじ');
            expect(/[\u4E00-\u9FFF]/.test(opt), `non-Kanji distractor ${opt} for Kanji answer ${answer}`).toBe(true);
          }
        }
      }
    }
  });

  it('applies 7-day Reading passage cooldown in assembleAdaptiveOfflineQuiz and falls back when all passages are hot', () => {
    const now = new Date('2026-12-10T09:00:00Z');
    const twoDaysAgo = now.getTime() - 2 * 86_400_000;
    const tenDaysAgo = now.getTime() - 10 * 86_400_000;

    const makeRead = (id: string, passage: string): QuizQuestion => ({
      id,
      level: 'N2',
      skill: 'Đọc hiểu',
      passage,
      prompt: `Câu hỏi cho ${id}`,
      options: ['A', 'B', 'C', 'D'],
      correctIndex: 0,
      explanation: 'Giải thích chuẩn.',
      cardDraft: {
        front: id,
        reading: '',
        meaning: 'nghĩa',
        example: '',
        exampleMeaning: '',
        notes: '',
        kind: 'Từ vựng',
      },
      createdAt: 1_700_000_000_000,
      source: 'builtin',
    });

    const bank = [
      makeRead('r-hot-1', 'SHARED_PASSAGE_HOT'),
      makeRead('r-hot-2', 'SHARED_PASSAGE_HOT'), // unseen question, SAME passage answered 2 days ago!
      makeRead('r-old-1', 'PASSAGE_10_DAYS_AGO'), // answered 10 days ago (cooldown expired!)
      makeRead('r-fresh-1', 'PASSAGE_FRESH'), // never answered
    ];

    const attempts: QuizAttempt[] = [
      {
        id: 'a-hot',
        questionId: 'r-hot-1',
        level: 'N2',
        skill: 'Đọc hiểu',
        correct: true,
        selectedIndex: 0,
        answeredAt: twoDaysAgo,
        responseMs: 25_000,
      },
      {
        id: 'a-old',
        questionId: 'r-old-1',
        level: 'N2',
        skill: 'Đọc hiểu',
        correct: true,
        selectedIndex: 0,
        answeredAt: tenDaysAgo,
        responseMs: 25_000,
      },
    ];

    const seed = createSeedState(now);
    const profile = computeSkillProfile(seed.cards, [], attempts, ['N3', 'N2']);
    const readiness = computeReadinessSummary(seed.cards, [], attempts, ['N3', 'N2']);

    // Request 2 reading questions: must pick r-fresh-1 and r-old-1, skipping r-hot-2 even though r-hot-2 is unseen!
    const bundle = assembleAdaptiveOfflineQuiz({
      packsByLevel: {},
      bank,
      attempts,
      profile,
      readiness,
      hvMap: {},
      track: 'N3',
      level: 'N2',
      skill: 'Đọc hiểu',
      count: 2,
      now,
      rand: () => 0.1,
    });
    expect(bundle.initialQuestions).toHaveLength(2);
    expect(bundle.initialQuestions.map((q) => q.passage)).not.toContain('SHARED_PASSAGE_HOT');

    // When ALL passages were read within 7 days, gracefully fall back and still return questions
    const allHotAttempts: QuizAttempt[] = [
      ...attempts,
      {
        id: 'a-old-recent',
        questionId: 'r-old-1',
        level: 'N2',
        skill: 'Đọc hiểu',
        correct: true,
        selectedIndex: 0,
        answeredAt: twoDaysAgo + 1000,
        responseMs: 20_000,
      },
      {
        id: 'a-fresh-recent',
        questionId: 'r-fresh-1',
        level: 'N2',
        skill: 'Đọc hiểu',
        correct: true,
        selectedIndex: 0,
        answeredAt: twoDaysAgo + 2000,
        responseMs: 20_000,
      },
    ];
    const fallbackBundle = assembleAdaptiveOfflineQuiz({
      packsByLevel: {},
      bank,
      attempts: allHotAttempts,
      profile,
      readiness,
      hvMap: {},
      track: 'N3',
      level: 'N2',
      skill: 'Đọc hiểu',
      count: 2,
      now,
      rand: () => 0.1,
    });
    expect(fallbackBundle.initialQuestions).toHaveLength(2);
  });
});

describe('Upgrade 2: First-attempt promotion & per-core-skill floor (weakness)', () => {
  it('dedupeFirstByQuestion keeps the earliest attempt per questionId so retries cannot inflate scores', () => {
    const attempts: QuizAttempt[] = [
      { id: 'a1', questionId: 'q1', level: 'N5', skill: 'Kanji', correct: false, selectedIndex: 1, answeredAt: 1000, responseMs: 12_000 },
      { id: 'a2', questionId: 'q1', level: 'N5', skill: 'Kanji', correct: true, selectedIndex: 0, answeredAt: 5000, responseMs: 3_000 },
      { id: 'a3', questionId: 'q2', level: 'N5', skill: 'Từ vựng', correct: true, selectedIndex: 0, answeredAt: 3000, responseMs: 8_000 },
      { id: 'a4', questionId: 'q2', level: 'N5', skill: 'Từ vựng', correct: false, selectedIndex: 2, answeredAt: 6000, responseMs: 9_000 },
    ];
    const firsts = dedupeFirstByQuestion(attempts);
    expect(firsts).toHaveLength(2);
    expect(firsts.find((a) => a.questionId === 'q1')?.correct).toBe(false);
    expect(firsts.find((a) => a.questionId === 'q2')?.correct).toBe(true);
  });

  it('blocks promotion when user only passes by re-answering previously failed questions', () => {
    const firstPass: QuizAttempt[] = Array.from({ length: 30 }, (_, i) => ({
      id: `f-${i}`,
      questionId: `q-${i}`,
      level: 'N5',
      skill: CORE_PROMOTION_SKILLS[i % 4],
      correct: i < 18, // 60% genuine first-attempt accuracy
      selectedIndex: 0,
      answeredAt: 1_000 + i * 100,
      responseMs: 10_000,
    }));
    // Learner memorizes & re-answers all 30 questions 100% right later
    const retries: QuizAttempt[] = firstPass.map((a, i) => ({
      ...a,
      id: `retry-${i}`,
      correct: true,
      answeredAt: 100_000 + i * 100,
      responseMs: 4_000,
    }));

    const promo = computeLevelPromotion('N5', [...firstPass, ...retries]);
    expect(promo.attemptsCount).toBe(30);
    expect(promo.accuracyPct).toBe(60);
    expect(promo.readyToPromote).toBe(false);
  });

  it('enforces >= 65% floor on every core skill with >= 3 first-attempt questions and exposes weakestBlockingSkill', () => {
    expect(PROMOTION_SKILL_FLOOR_PCT).toBe(65);
    expect(CORE_PROMOTION_SKILLS).toEqual(['Ngữ pháp', 'Đọc hiểu', 'Kanji', 'Từ vựng']);

    // Overall 26/30 = 87% (>= 80%), 4 skills covered, fast speed,
    // BUT Ngữ pháp has 2/5 = 40% (< 65%)!
    const attempts: QuizAttempt[] = [
      ...Array.from({ length: 10 }, (_, i) => ({
        id: `k-${i}`,
        questionId: `qk-${i}`,
        level: 'N5' as const,
        skill: 'Kanji' as const,
        correct: true,
        selectedIndex: 0,
        answeredAt: 1000 + i,
        responseMs: 8_000,
      })),
      ...Array.from({ length: 10 }, (_, i) => ({
        id: `v-${i}`,
        questionId: `qv-${i}`,
        level: 'N5' as const,
        skill: 'Từ vựng' as const,
        correct: i < 9, // 90%
        selectedIndex: 0,
        answeredAt: 2000 + i,
        responseMs: 9_000,
      })),
      ...Array.from({ length: 5 }, (_, i) => ({
        id: `r-${i}`,
        questionId: `qr-${i}`,
        level: 'N5' as const,
        skill: 'Đọc hiểu' as const,
        correct: true, // 100%
        selectedIndex: 0,
        answeredAt: 3000 + i,
        responseMs: 25_000,
      })),
      ...Array.from({ length: 5 }, (_, i) => ({
        id: `g-${i}`,
        questionId: `qg-${i}`,
        level: 'N5' as const,
        skill: 'Ngữ pháp' as const,
        correct: i < 2, // 40% (< 65%)
        selectedIndex: 0,
        answeredAt: 4000 + i,
        responseMs: 11_000,
      })),
    ];

    const promo = computeLevelPromotion('N5', attempts);
    expect(promo.accuracyPct).toBe(87);
    expect(promo.readyToPromote).toBe(false);
    expect(promo.weakestBlockingSkill).toEqual({
      skill: 'Ngữ pháp',
      accuracy: 40,
      total: 5,
    });
    expect(promo.missingReasons.some((r) => r.includes('Ngữ pháp N5') && r.includes('40%') && r.includes('65%'))).toBe(true);
  });

  it('ignores core skills with < 3 first-attempt questions for the floor check', () => {
    // 28/30 = 93% overall; Ngữ pháp has only 2 attempts (1/2 = 50% -> below 3 min sample)
    const attempts: QuizAttempt[] = [
      ...Array.from({ length: 10 }, (_, i) => ({
        id: `k-${i}`, questionId: `qk-${i}`, level: 'N5' as const, skill: 'Kanji' as const,
        correct: true, selectedIndex: 0, answeredAt: 1000 + i, responseMs: 8_000,
      })),
      ...Array.from({ length: 10 }, (_, i) => ({
        id: `v-${i}`, questionId: `qv-${i}`, level: 'N5' as const, skill: 'Từ vựng' as const,
        correct: true, selectedIndex: 0, answeredAt: 2000 + i, responseMs: 8_000,
      })),
      ...Array.from({ length: 8 }, (_, i) => ({
        id: `r-${i}`, questionId: `qr-${i}`, level: 'N5' as const, skill: 'Đọc hiểu' as const,
        correct: i < 7, selectedIndex: 0, answeredAt: 3000 + i, responseMs: 20_000,
      })),
      ...Array.from({ length: 2 }, (_, i) => ({
        id: `g-${i}`, questionId: `qg-${i}`, level: 'N5' as const, skill: 'Ngữ pháp' as const,
        correct: i < 1, selectedIndex: 0, answeredAt: 4000 + i, responseMs: 10_000,
      })),
    ];

    const promo = computeLevelPromotion('N5', attempts);
    expect(promo.weakestBlockingSkill).toBeNull();
    expect(promo.readyToPromote).toBe(true);
  });
});

describe('Upgrade 3: 04:00 AM Study-Day Boundary & Proportional Smart Throttle (srs)', () => {
  it('rolls study day over at 04:00 AM local time', () => {
    const lateNight = new Date(2026, 11, 10, 2, 30, 0); // Dec 10 02:30 -> still Dec 09 study day
    expect(getStudyDayKey(lateNight)).toBe('2026-12-09');
    expect(nextStudyDayBoundary(lateNight).getTime()).toBe(new Date(2026, 11, 10, 4, 0, 0, 0).getTime());

    const morning = new Date(2026, 11, 10, 7, 45, 0); // Dec 10 07:45 -> Dec 10 study day
    expect(getStudyDayKey(morning)).toBe('2026-12-10');
    expect(nextStudyDayBoundary(morning).getTime()).toBe(new Date(2026, 11, 11, 4, 0, 0, 0).getTime());

    const exactRollover = new Date(2026, 11, 10, 4, 0, 0);
    expect(getStudyDayKey(exactRollover)).toBe('2026-12-10');
    expect(nextStudyDayBoundary(exactRollover).getTime()).toBe(new Date(2026, 11, 11, 4, 0, 0, 0).getTime());
  });

  it('makes State.Review cards due anytime before next 04:00 AM while keeping State.Learning/Relearning on exact timestamps', () => {
    const morningCommute = new Date(2026, 11, 10, 7, 45, 0); // Dec 10 07:45
    const base = createSeedState(morningCommute).cards[0];

    const reviewTonight: StudyCard = {
      ...base,
      id: 'rev-tonight',
      fsrs: {
        ...createInitialFsrs(morningCommute),
        state: State.Review,
        due: new Date(2026, 11, 10, 22, 15, 0), // tonight 22:15
        reps: 3,
        stability: 5,
      },
    };
    const reviewTomorrow: StudyCard = {
      ...base,
      id: 'rev-tomorrow',
      fsrs: {
        ...createInitialFsrs(morningCommute),
        state: State.Review,
        due: new Date(2026, 11, 11, 9, 0, 0), // tomorrow 09:00
        reps: 3,
        stability: 5,
      },
    };
    const learningIn10Min: StudyCard = {
      ...base,
      id: 'learn-10m',
      fsrs: {
        ...createInitialFsrs(morningCommute),
        state: State.Learning,
        due: new Date(morningCommute.getTime() + 10 * 60_000), // 07:55
        reps: 1,
      },
    };
    const relearningIn5Min: StudyCard = {
      ...base,
      id: 'relearn-5m',
      fsrs: {
        ...createInitialFsrs(morningCommute),
        state: State.Relearning,
        due: new Date(morningCommute.getTime() + 5 * 60_000), // 07:50
        reps: 4,
        lapses: 1,
      },
    };
    const brandNew: StudyCard = {
      ...base,
      id: 'new-card',
      fsrs: createInitialFsrs(morningCommute),
    };

    expect(isDue(reviewTonight, morningCommute)).toBe(true);
    expect(isDue(reviewTomorrow, morningCommute)).toBe(false);
    expect(isDue(learningIn10Min, morningCommute)).toBe(false);
    expect(isDue(relearningIn5Min, morningCommute)).toBe(false);
    expect(isDue(brandNew, morningCommute)).toBe(true);

    // Queue at 07:45 includes reviewTonight & brandNew, NOT reviewTomorrow or 10m Learning card
    const q = getStudyQueue(
      [reviewTonight, reviewTomorrow, learningIn10Min, relearningIn5Min, brandNew],
      {},
      morningCommute,
      5,
    );
    expect(q.map((c) => c.id)).toEqual(['rev-tonight', 'new-card']);

    // Once 07:55 arrives, Learning card fires accurately!
    const tenMinLater = new Date(morningCommute.getTime() + 10 * 60_000);
    expect(isDue(learningIn10Min, tenMinLater)).toBe(true);
  });

  it('scales Smart Throttle thresholds proportionally with maxReviewsPerDay while preserving default ~27/42', () => {
    // Default (maxReviewsPerDay omitted or 60) -> halfAt=27, brakeAt=42
    const defaultNoThrottle = computeSmartNewCap({
      dueReviewCount: 26,
      configuredNewPerDay: 20,
      newReviewedToday: 0,
      maxReviewsPerDay: 60,
    });
    expect(defaultNoThrottle.throttled).toBe(false);
    expect(defaultNoThrottle.effectiveNewCap).toBe(20);

    const defaultHalf = computeSmartNewCap({
      dueReviewCount: 27,
      configuredNewPerDay: 20,
      newReviewedToday: 0,
      maxReviewsPerDay: 60,
    });
    expect(defaultHalf.throttled).toBe(true);
    expect(defaultHalf.effectiveNewCap).toBe(10);

    const defaultBrake = computeSmartNewCap({
      dueReviewCount: 42,
      configuredNewPerDay: 20,
      newReviewedToday: 0,
      maxReviewsPerDay: 60,
    });
    expect(defaultBrake.throttled).toBe(true);
    expect(defaultBrake.effectiveNewCap).toBe(0);

    // Heavy learner (maxReviewsPerDay = 120) -> halfAt=54, brakeAt=84
    const heavy50 = computeSmartNewCap({
      dueReviewCount: 50,
      configuredNewPerDay: 20,
      newReviewedToday: 0,
      maxReviewsPerDay: 120,
    });
    expect(heavy50.throttled).toBe(false);
    expect(heavy50.effectiveNewCap).toBe(20);

    const heavy55 = computeSmartNewCap({
      dueReviewCount: 55,
      configuredNewPerDay: 20,
      newReviewedToday: 0,
      maxReviewsPerDay: 120,
    });
    expect(heavy55.throttled).toBe(true);
    expect(heavy55.effectiveNewCap).toBe(10);

    const heavy85 = computeSmartNewCap({
      dueReviewCount: 85,
      configuredNewPerDay: 20,
      newReviewedToday: 0,
      maxReviewsPerDay: 120,
    });
    expect(heavy85.throttled).toBe(true);
    expect(heavy85.effectiveNewCap).toBe(0);

    // Light learner (maxReviewsPerDay = 30) clamps to floors 25 / 40
    const light25 = computeSmartNewCap({
      dueReviewCount: 25,
      configuredNewPerDay: 10,
      newReviewedToday: 0,
      maxReviewsPerDay: 30,
    });
    expect(light25.throttled).toBe(true);
    expect(light25.effectiveNewCap).toBe(5);
  });
});

describe('Upgrade 4: Curated Grammar Flashcard Pack Enrollment (quizBankLoader)', () => {
  it('lazily loads all 334 curated N5-N1 grammar questions and caches the array', async () => {
    expect(GRAMMAR_PACK_TOTAL).toBe(334);
    const first = await loadGrammarQuestions();
    const second = await loadGrammarQuestions();
    expect(first).toHaveLength(GRAMMAR_PACK_TOTAL);
    expect(second).toBe(first);
    expect(first.every((q) => q.skill === 'Ngữ pháp')).toBe(true);
    expect(BUILTIN_QUESTIONS.filter((q) => q.skill === 'Ngữ pháp')).toHaveLength(GRAMMAR_PACK_TOTAL);
  });

  it('builds track-prioritized Grammar StudyCards with card-gram- IDs, timestamp priority outranking older prioritized cards, exampleReading/Meaning, and revives tombstones', async () => {
    const grammarQs = await loadGrammarQuestions();
    const now = new Date('2026-12-10T09:00:00Z');
    const ts = now.getTime();

    // Track N4 -> N3 prioritizes N4 first, then N3
    const { addedCards, remaining } = buildGrammarEnrollmentCards({
      grammarQuestions: grammarQs,
      existingCards: [],
      baseLevel: 'N4',
      nextLevel: 'N3',
      count: 20,
      now,
    });

    expect(addedCards).toHaveLength(20);
    expect(remaining).toBeGreaterThan(200);
    expect(addedCards.every((c) => c.id.startsWith('card-gram-'))).toBe(true);
    expect(addedCards.every((c) => c.kind === 'Ngữ pháp')).toBe(true);
    expect(addedCards.every((c, i) => c.priority === ts - i)).toBe(true);
    expect(addedCards.every((c) => c.level === 'N4')).toBe(true);
    expect(addedCards.every((c) => Boolean(c.exampleReading && c.exampleMeaning))).toBe(true);

    // Newly enrolled Grammar cards must surface ABOVE older prioritized cards (priority = ts - 10_000) in getStudyQueue
    const olderPrioritized: StudyCard = {
      ...createSeedState(now).cards[0],
      id: 'older-syn-prio',
      priority: ts - 10_000,
      createdAt: ts - 10_000,
    };
    const queue = getStudyQueue([olderPrioritized, ...addedCards], { level: 'ALL' }, now, 5);
    expect(queue.map((c) => c.id)).toEqual(addedCards.slice(0, 5).map((c) => c.id));
    expect(queue.some((c) => c.id === olderPrioritized.id)).toBe(false);

    // Tombstone revival + deduplication via upsertEnrolledCards
    const deletedFirst: StudyCard = {
      ...addedCards[0],
      deletedAt: now.getTime() + 1_000,
      updatedAt: now.getTime() + 1_000,
    };
    const existing = [deletedFirst, ...addedCards.slice(1)];
    const secondBatch = buildGrammarEnrollmentCards({
      grammarQuestions: grammarQs,
      existingCards: existing,
      baseLevel: 'N4',
      nextLevel: 'N3',
      count: 5,
      now: new Date(now.getTime() + 5_000),
    });
    expect(secondBatch.addedCards[0].id).toBe(deletedFirst.id);
    const merged = upsertEnrolledCards(existing, secondBatch.addedCards);
    const revived = merged.find((c) => c.id === deletedFirst.id);
    expect(revived).toBeDefined();
    expect(revived?.deletedAt).toBeUndefined();
    expect(new Set(merged.map((c) => c.id)).size).toBe(merged.length);
  });
});

describe('Upgrade 5: Double-Back Exit Confirmation + Fold Revealed Card (backNav)', () => {
  it('folds a revealed flashcard on root recall tab before prompting confirm-exit', () => {
    expect(
      resolveBackAction({
        hasGlossPopover: false,
        hasOpenModal: false,
        hasActiveQuiz: false,
        hasActiveCram: false,
        isCardRevealed: true,
        tab: 'recall',
      }),
    ).toBe('hide-answer');

    // Modals and cram still take precedence over folding card
    expect(
      resolveBackAction({
        hasGlossPopover: false,
        hasOpenModal: true,
        hasActiveQuiz: false,
        isCardRevealed: true,
        tab: 'recall',
      }),
    ).toBe('close-modal');

    expect(
      resolveBackAction({
        hasGlossPopover: false,
        hasOpenModal: false,
        hasActiveQuiz: false,
        hasActiveCram: true,
        isCardRevealed: true,
        tab: 'recall',
      }),
    ).toBe('exit-cram');

    // Unrevealed root recall tab triggers confirm-exit
    expect(
      resolveBackAction({
        hasGlossPopover: false,
        hasOpenModal: false,
        hasActiveQuiz: false,
        isCardRevealed: false,
        tab: 'recall',
      }),
    ).toBe('confirm-exit');
  });

  it('requires two Back presses within 2.2s to exit and resets cleanly after expiry', () => {
    expect(DOUBLE_BACK_EXIT_WINDOW_MS).toBe(2200);

    const first = evaluateDoubleBackExit(null, 10_000);
    expect(first).toEqual({ shouldExit: false, nextLastPressAt: 10_000 });

    // Second press within 2.2s exits!
    const quickSecond = evaluateDoubleBackExit(first.nextLastPressAt, 11_800);
    expect(quickSecond).toEqual({ shouldExit: true, nextLastPressAt: null });

    // Second press after 2.2s does NOT exit and re-arms timer
    const slowSecond = evaluateDoubleBackExit(first.nextLastPressAt, 12_500);
    expect(slowSecond).toEqual({ shouldExit: false, nextLastPressAt: 12_500 });
  });
});

describe('Full 1,227-question curated bank integrity & Choubun multi-paragraph rendering', () => {
  it('validates all 1,227 BUILTIN_QUESTIONS (exact level x skill counts, IDs, options, Choubun lengths, Kanji coverage, lossless ruby tap)', () => {
    expect(BUILTIN_QUESTIONS).toHaveLength(1227);

    const expectedCounts: Record<string, Record<string, number>> = {
      N5: { Kanji: 0, 'Từ vựng': 0, 'Đồng nghĩa': 25, 'Ngữ pháp': 40, 'Ngữ cảnh': 35, 'Sắp xếp ★': 33, 'Đọc hiểu': 42 },
      N4: { Kanji: 0, 'Từ vựng': 0, 'Đồng nghĩa': 30, 'Ngữ pháp': 69, 'Ngữ cảnh': 38, 'Sắp xếp ★': 36, 'Đọc hiểu': 42 },
      N3: { Kanji: 4, 'Từ vựng': 3, 'Đồng nghĩa': 50, 'Ngữ pháp': 70, 'Ngữ cảnh': 50, 'Sắp xếp ★': 49, 'Đọc hiểu': 41 },
      N2: { Kanji: 3, 'Từ vựng': 3, 'Đồng nghĩa': 50, 'Ngữ pháp': 85, 'Ngữ cảnh': 55, 'Sắp xếp ★': 53, 'Đọc hiểu': 55 },
      N1: { Kanji: 0, 'Từ vựng': 0, 'Đồng nghĩa': 45, 'Ngữ pháp': 70, 'Ngữ cảnh': 52, 'Sắp xếp ★': 49, 'Đọc hiểu': 50 },
    };

    const actualCounts: Record<string, Record<string, number>> = {};
    for (const lvl of Object.keys(expectedCounts)) {
      actualCounts[lvl] = { Kanji: 0, 'Từ vựng': 0, 'Đồng nghĩa': 0, 'Ngữ pháp': 0, 'Ngữ cảnh': 0, 'Sắp xếp ★': 0, 'Đọc hiểu': 0 };
    }

    const hvMap = JSON.parse(
      fs.readFileSync(path.join(PACKS_DIR, 'kanji-hv.json'), 'utf8'),
    ) as KanjiHvMap;
    const kanjiRe = /[\u4E00-\u9FFF]/;
    const seenIds = new Set<string>();
    const missingKanji = new Set<string>();

    for (const q of BUILTIN_QUESTIONS) {
      actualCounts[q.level][q.skill] += 1;
      expect(seenIds.has(q.id), `duplicate id ${q.id}`).toBe(false);
      seenIds.add(q.id);

      expect([0, 1, 2, 3], `OOB correctIndex on ${q.id}`).toContain(q.correctIndex);
      expect(q.options, `options length on ${q.id}`).toHaveLength(4);
      const trimmedOpts = q.options.map((o) => o.trim());
      expect(trimmedOpts.every((o) => o.length > 0), `empty option on ${q.id}`).toBe(true);
      expect(new Set(trimmedOpts).size, `duplicate option on ${q.id}`).toBe(4);

      expect(Boolean(q.sentenceReading && q.sentenceReading.trim().length > 0), `missing sentenceReading on ${q.id}`).toBe(true);
      expect(kanjiRe.test(q.sentenceReading!), `Kanji in sentenceReading on ${q.id}`).toBe(false);

      const texts = [
        q.prompt,
        q.passage ?? '',
        ...q.options,
        ...(q.readingMeta?.sentences.map((s) => s.ruby) ?? []),
      ];
      for (const text of texts) {
        for (const ch of text) {
          const code = ch.codePointAt(0) ?? 0;
          if (code >= 0x4e00 && code <= 0x9fff && !hvMap[ch]) {
            missingKanji.add(`${ch}(${q.id})`);
          }
        }
      }

      if (q.skill === 'Đọc hiểu' && q.readingMeta) {
        const fullRuby = q.readingMeta.sentences.map((s) => s.ruby).join('');
        const rubyTokens = tokenizeRubyPassageForTap(fullRuby, q.readingMeta.glossary, hvMap);
        expect(rubyTokens.map((t) => t.text).join(''), `lossy ruby tap on ${q.id}`).toBe(stripRuby(fullRuby));
        const plainTokens = tokenizePassageForTap(q.passage ?? '', q.readingMeta.glossary, hvMap);
        expect(plainTokens.map((t) => t.text).join(''), `lossy plain tap on ${q.id}`).toBe(q.passage ?? '');
      }
    }

    expect(actualCounts).toEqual(expectedCounts);
    expect([...missingKanji]).toEqual([]);

    // Verify N2 (>= 700 chars) & N1 (>= 750 chars) Choubun multi-paragraph lengths and \n\n preservation
    const n2Choubun = EXTRA_READING_CHOUBUN_QUESTIONS.filter((q) => q.level === 'N2');
    const n1Choubun = EXTRA_READING_CHOUBUN_QUESTIONS.filter((q) => q.level === 'N1');
    expect(n2Choubun).toHaveLength(16);
    expect(n1Choubun).toHaveLength(16);
    for (const q of n2Choubun) {
      expect((q.passage ?? '').length, `N2 choubun short on ${q.id}`).toBeGreaterThanOrEqual(700);
      expect(q.passage, `N2 choubun missing paragraph breaks on ${q.id}`).toContain('\n\n');
    }
    for (const q of n1Choubun) {
      expect((q.passage ?? '').length, `N1 choubun short on ${q.id}`).toBeGreaterThanOrEqual(750);
      expect(q.passage, `N1 choubun missing paragraph breaks on ${q.id}`).toContain('\n\n');
    }

    // Verify .quiz-passage preserves multi-paragraph \n\n breaks via white-space: pre-line
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src', 'styles.css'), 'utf8');
    const passageRule = /\.quiz-passage\s*\{[^}]*\}/.exec(css)?.[0] ?? '';
    expect(passageRule).toContain('white-space: pre-line');
  });
});
