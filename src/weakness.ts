import { State } from 'ts-fsrs';
import { createInitialFsrs } from './srs';
import type {
  CardKind,
  ConfusionEntry,
  DrillCard,
  JlptLevel,
  LevelPromotionStatus,
  QuizAttempt,
  QuizLevel,
  QuizQuestion,
  ReadinessSummary,
  ReviewLog,
  SkillArea,
  SkillStat,
  StudyCard,
  StudyTrack,
} from './types';

export const ALL_SKILLS: SkillArea[] = [
  'Kanji',
  'Từ vựng',
  'Đồng nghĩa',
  'Ngữ pháp',
  'Ngữ cảnh',
  'Sắp xếp ★',
  'Đọc hiểu',
];
export const ALL_QUIZ_LEVELS: QuizLevel[] = ['N5', 'N4', 'N3', 'N2', 'N1'];
export const CORE_PROMOTION_SKILLS: readonly SkillArea[] = ['Ngữ pháp', 'Đọc hiểu', 'Kanji', 'Từ vựng'];
export const PROMOTION_SKILL_FLOOR_PCT = 65;
export const PROMOTION_SKILL_FLOOR_MIN_ATTEMPTS = 3;

export interface PromotionSkillFloorBlocker {
  skill: SkillArea;
  accuracy: number;
  total: number;
}

export type LevelPromotionResult = LevelPromotionStatus & {
  weakestBlockingSkill: PromotionSkillFloorBlocker | null;
};
export const TRACK_PAIRS: Record<StudyTrack, [StudyTrack, QuizLevel]> = {
  N5: ['N5', 'N4'],
  N4: ['N4', 'N3'],
  N3: ['N3', 'N2'],
  N2: ['N2', 'N1'],
  N1: ['N1', 'N1'],
};
export const NEXT_TRACK: Record<StudyTrack, StudyTrack | null> = {
  N5: 'N4',
  N4: 'N3',
  N3: 'N2',
  N2: 'N1',
  N1: null,
};
export const SLOW_RESPONSE_MS = 25_000;
export const SLOW_STAR_MS = 45_000;
export const SLOW_READING_MS = 75_000;
const RECENT_WINDOW = 30;

/** Per-skill reaction speed threshold: Reading (75s) and Star ordering (45s) naturally take longer than quick recall. */
export function getSlowThresholdMs(skill?: SkillArea): number {
  if (skill === 'Đọc hiểu') return SLOW_READING_MS;
  if (skill === 'Sắp xếp ★') return SLOW_STAR_MS;
  return SLOW_RESPONSE_MS;
}

function cardKindToSkill(kind: CardKind): SkillArea {
  return kind;
}

/** Stable long-term memory based strictly on FSRS stability (>= 14 days at 90% recall). */
export function isStableMastered(card: StudyCard): boolean {
  if (card.deletedAt) return false;
  return card.fsrs.stability >= 14;
}

/** Leech ("thẻ cứng đầu"): unmastered card with >= 2 lapses, or Review card that lapsed with very high difficulty. */
export function isLeechCard(card: StudyCard): boolean {
  if (card.deletedAt) return false;
  if (isStableMastered(card)) return false;
  return (
    card.fsrs.lapses >= 2 ||
    (card.fsrs.state === State.Review && card.fsrs.lapses >= 1 && card.fsrs.difficulty >= 8.5)
  );
}

/** Pre-index latest review log per card in a single O(logs) pass. */
export function buildLatestLogMap(logs: ReviewLog[]): Map<string, ReviewLog> {
  const latestByCard = new Map<string, ReviewLog>();
  for (const l of logs) {
    const prev = latestByCard.get(l.cardId);
    if (!prev || l.reviewedAt > prev.reviewedAt) {
      latestByCard.set(l.cardId, l);
    }
  }
  return latestByCard;
}

/** A card counts as "weak" if it is unmastered and is a leech, has lapses, or its latest review was Again/Hard. */
export function isWeakCard(
  card: StudyCard,
  logsOrMap: ReviewLog[] | Map<string, ReviewLog>,
): boolean {
  if (card.deletedAt) return false;
  if (isStableMastered(card)) return false;
  if (isLeechCard(card) || card.fsrs.lapses > 0) return true;
  const latest =
    logsOrMap instanceof Map
      ? logsOrMap.get(card.id)
      : buildLatestLogMap(logsOrMap).get(card.id);
  return Boolean(latest && (latest.grade === 1 || latest.grade === 2));
}

/** Maintain top-`limit` items sorted newest-first during a backward scan (preserves forward tie order). */
function pushTopRecentBackward<T>(bucket: T[], item: T, getTs: (x: T) => number, limit: number): void {
  const ts = getTs(item);
  if (bucket.length === limit && ts < getTs(bucket[limit - 1])) return;
  let idx = bucket.length;
  while (idx > 0 && getTs(bucket[idx - 1]) <= ts) idx -= 1;
  bucket.splice(idx, 0, item);
  if (bucket.length > limit) bucket.pop();
}

/** Deduplicate quiz attempts by questionId (keeping latest) in O(N) + sort only unique questions. */
function dedupeLatestByQuestion(attempts: QuizAttempt[]): QuizAttempt[] {
  const latestByQ = new Map<string, QuizAttempt>();
  for (const a of attempts) {
    const prev = latestByQ.get(a.questionId);
    if (!prev || a.answeredAt > prev.answeredAt) {
      latestByQ.set(a.questionId, a);
    }
  }
  return [...latestByQ.values()].sort((a, b) => b.answeredAt - a.answeredAt);
}

/** Deduplicate quiz attempts by questionId retaining the FIRST attempt (earliest answeredAt) so retries never inflate promotion readiness. */
export function dedupeFirstByQuestion(attempts: QuizAttempt[]): QuizAttempt[] {
  const firstByQ = new Map<string, QuizAttempt>();
  for (const a of attempts) {
    const prev = firstByQ.get(a.questionId);
    if (!prev || a.answeredAt < prev.answeredAt) {
      firstByQ.set(a.questionId, a);
    }
  }
  return [...firstByQ.values()].sort((a, b) => b.answeredAt - a.answeredAt);
}

/** Combine recent quiz accuracy, response speed, and FSRS struggle into per-skill diagnostics. */
export function computeSkillProfile(
  cards: StudyCard[],
  logs: ReviewLog[],
  attempts: QuizAttempt[],
  trackLevels?: readonly QuizLevel[],
): SkillStat[] {
  const levelFilter = trackLevels ? new Set<string>(trackLevels) : null;
  const cardSkillById = new Map<string, SkillArea>();
  const cardsBySkill = new Map<SkillArea, StudyCard[]>();
  const attemptsBySkill = new Map<SkillArea, QuizAttempt[]>();
  const logsBySkill = new Map<SkillArea, ReviewLog[]>();
  for (const skill of ALL_SKILLS) {
    cardsBySkill.set(skill, []);
    attemptsBySkill.set(skill, []);
    logsBySkill.set(skill, []);
  }

  for (const c of cards) {
    if (c.deletedAt || (levelFilter && !levelFilter.has(c.level))) continue;
    const skill = cardKindToSkill(c.kind);
    cardSkillById.set(c.id, skill);
    cardsBySkill.get(skill)!.push(c);
  }

  for (const a of attempts) {
    if (levelFilter && !levelFilter.has(a.level)) continue;
    attemptsBySkill.get(a.skill)?.push(a);
  }

  // Single backward pass over logs computes both latestLogMap and top-RECENT_WINDOW logs per skill.
  const latestLogMap = new Map<string, ReviewLog>();
  const getLogTs = (l: ReviewLog) => l.reviewedAt;
  for (let i = logs.length - 1; i >= 0; i--) {
    const l = logs[i];
    const prev = latestLogMap.get(l.cardId);
    if (!prev || l.reviewedAt >= prev.reviewedAt) {
      latestLogMap.set(l.cardId, l);
    }
    const skill = cardSkillById.get(l.cardId);
    if (skill) {
      pushTopRecentBackward(logsBySkill.get(skill)!, l, getLogTs, RECENT_WINDOW);
    }
  }

  const stats: SkillStat[] = ALL_SKILLS.map((skill) => {
    const skillAttempts = dedupeLatestByQuestion(attemptsBySkill.get(skill)!).slice(0, RECENT_WINDOW);

    const quizTotal = skillAttempts.length;
    const quizCorrect = skillAttempts.filter((a) => a.correct).length;

    const timed = skillAttempts.filter((a) => typeof a.responseMs === 'number' && a.responseMs > 0);
    const avgResponseSec =
      timed.length > 0
        ? Math.round((timed.reduce((sum, a) => sum + (a.responseMs ?? 0), 0) / timed.length / 1000) * 10) / 10
        : null;
    const slowThreshold = getSlowThresholdMs(skill);
    const slowCount = timed.filter((a) => (a.responseMs ?? 0) > slowThreshold).length;

    const skillCards = cardsBySkill.get(skill)!;
    const weakCards = skillCards.filter((c) => isWeakCard(c, latestLogMap)).length;
    const leechCards = skillCards.filter((c) => isLeechCard(c)).length;

    const skillLogs = logsBySkill.get(skill)!;
    const reviewTotal = skillLogs.length;
    const reviewGood = skillLogs.filter((l) => l.grade >= 3).length;

    const totalSignals = quizTotal + reviewTotal;
    const slowRight = skillAttempts.filter(
      (a) => a.correct && typeof a.responseMs === 'number' && a.responseMs > slowThreshold,
    ).length;
    const weightedCorrect = Math.max(0, quizCorrect * 2 + reviewGood - slowRight * 0.4);
    const weightedTotal = quizTotal * 2 + reviewTotal;
    const score = weightedTotal > 0 ? Math.min(100, Math.round((weightedCorrect / weightedTotal) * 100)) : null;

    return {
      skill,
      score,
      quizTotal,
      quizCorrect,
      weakCards,
      leechCards,
      avgResponseSec,
      slowCount,
      totalSignals,
    };
  });

  // Sort measured skills weakest-first; unmeasured skills stay after measured ones.
  return stats.sort((a, b) => {
    if (a.score === null && b.score === null) return 0;
    if (a.score === null) return 1;
    if (b.score === null) return -1;
    return (
      a.score - b.score ||
      b.slowCount - a.slowCount ||
      b.leechCards - a.leechCards ||
      b.weakCards - a.weakCards
    );
  });
}

/** Target weakest measured skill (<80%), then rotate to any unmeasured skill, else lowest overall. */
export function getWeakestSkill(profile: SkillStat[]): SkillStat | null {
  const measured = profile.filter((s) => s.score !== null);
  if (measured.length === 0) return null;
  const belowMastery = measured.find((s) => (s.score as number) < 80);
  if (belowMastery) return belowMastery;
  const unmeasured = profile.find((s) => s.score === null);
  return unmeasured ?? measured[0];
}

/** Separate per-level readiness estimates (N5-N1) + memory stability split + top confusion pairs. */
export function computeReadinessSummary(
  cards: StudyCard[],
  logs: ReviewLog[],
  attempts: QuizAttempt[],
  trackLevels?: readonly QuizLevel[],
): ReadinessSummary {
  const levelFilter = trackLevels ? new Set<string>(trackLevels) : null;
  const cardLevelById = new Map<string, JlptLevel>();
  let masteredCount = 0;
  let shortTermCount = 0;
  let newCount = 0;
  let leechCount = 0;

  for (const c of cards) {
    if (c.deletedAt) continue;
    cardLevelById.set(c.id, c.level);
    if (isLeechCard(c)) leechCount += 1;
    if (c.fsrs.state === State.New) newCount += 1;
    else if (isStableMastered(c)) masteredCount += 1;
    else shortTermCount += 1;
  }

  const attemptsByLevel = new Map<QuizLevel, QuizAttempt[]>();
  const logsByLevel = new Map<QuizLevel, ReviewLog[]>();
  for (const lvl of ALL_QUIZ_LEVELS) {
    attemptsByLevel.set(lvl, []);
    logsByLevel.set(lvl, []);
  }

  const skillCounts = new Map<SkillArea, number>(ALL_SKILLS.map((s) => [s, 0]));
  const recentTimed: QuizAttempt[] = [];
  const confusionMap = new Map<string, ConfusionEntry>();
  const getAttemptTs = (a: QuizAttempt) => a.answeredAt;
  let totalQuizAttempts = 0;
  let hasPlacement = false;

  for (let i = attempts.length - 1; i >= 0; i--) {
    const a = attempts[i];
    attemptsByLevel.get(a.level)?.push(a);
    if (levelFilter && !levelFilter.has(a.level)) continue;

    totalQuizAttempts += 1;
    if (a.isPlacement) hasPlacement = true;
    skillCounts.set(a.skill, (skillCounts.get(a.skill) ?? 0) + 1);
    if (typeof a.responseMs === 'number' && a.responseMs > 0) {
      pushTopRecentBackward(recentTimed, a, getAttemptTs, RECENT_WINDOW);
    }
    if (!a.correct && a.chosenOption && a.correctOption) {
      const front = a.itemFront || a.questionId;
      const key = `${front}|${a.chosenOption}|${a.correctOption}`;
      const prev = confusionMap.get(key);
      if (prev) {
        prev.count += 1;
        prev.lastSeenAt = Math.max(prev.lastSeenAt, a.answeredAt);
      } else {
        confusionMap.set(key, {
          key,
          itemFront: front,
          chosenOption: a.chosenOption,
          correctOption: a.correctOption,
          skill: a.skill,
          level: a.level,
          count: 1,
          lastSeenAt: a.answeredAt,
        });
      }
    }
  }

  // Single backward pass over logs builds top-RECENT_WINDOW logs per JLPT level without sorting all logs.
  const getLogTs = (l: ReviewLog) => l.reviewedAt;
  for (let i = logs.length - 1; i >= 0; i--) {
    const l = logs[i];
    const lvl = cardLevelById.get(l.cardId);
    if (lvl && lvl !== 'Khác') {
      pushTopRecentBackward(logsByLevel.get(lvl)!, l, getLogTs, RECENT_WINDOW);
    }
  }

  const computeLevelScore = (lvl: QuizLevel): number | null => {
    // attemptsByLevel was collected backward; reverse preserves forward tie order for dedupeLatestByQuestion.
    const recentAttempts = dedupeLatestByQuestion(attemptsByLevel.get(lvl)!.reverse()).slice(0, RECENT_WINDOW);
    const recentLogs = logsByLevel.get(lvl)!;

    const weightedTotal = recentAttempts.length * 2 + recentLogs.length;
    if (weightedTotal === 0) return null;

    const quizHits = recentAttempts.filter((a) => a.correct).length;
    const reviewHits = recentLogs.filter((l) => l.grade >= 3).length;
    // Slight penalty for very slow answers (>25s quick skills, >75s Reading) to reflect JLPT time pressure.
    const slowRight = recentAttempts.filter(
      (a) => a.correct && typeof a.responseMs === 'number' && a.responseMs > getSlowThresholdMs(a.skill),
    ).length;
    const adjusted = Math.max(0, quizHits * 2 + reviewHits - slowRight * 0.4);
    return Math.min(100, Math.round((adjusted / weightedTotal) * 100));
  };

  const levelScores: Record<QuizLevel, number | null> = {
    N5: computeLevelScore('N5'),
    N4: computeLevelScore('N4'),
    N3: computeLevelScore('N3'),
    N2: computeLevelScore('N2'),
    N1: computeLevelScore('N1'),
  };

  const slowAnswerCount = recentTimed.filter((a) => (a.responseMs ?? 0) > getSlowThresholdMs(a.skill)).length;
  // Measure quick-reflex average pace excluding Reading (75s) & Star (45s) so dashboard matches the <=25s target fairly.
  const quickDashboardTimed = recentTimed.filter((a) => a.skill !== 'Đọc hiểu' && a.skill !== 'Sắp xếp ★');
  const pacePool = quickDashboardTimed.length > 0 ? quickDashboardTimed : recentTimed;
  const avgResponseSec =
    pacePool.length > 0
      ? Math.round(
          (pacePool.reduce((sum, a) => sum + (a.responseMs ?? 0), 0) / pacePool.length / 1000) * 10,
        ) / 10
      : null;

  const topConfusions = [...confusionMap.values()]
    .sort((a, b) => b.count - a.count || b.lastSeenAt - a.lastSeenAt)
    .slice(0, 8);

  const minSkillQuizAttempts = Math.min(...ALL_SKILLS.map((s) => skillCounts.get(s) ?? 0));
  let confidence: ReadinessSummary['confidence'] = 'none';
  if (totalQuizAttempts >= 24 && minSkillQuizAttempts >= 4) confidence = 'high';
  else if (totalQuizAttempts >= 12) confidence = 'medium';
  else if (totalQuizAttempts > 0) confidence = 'low';

  return {
    n3Score: levelScores.N3,
    n2Score: levelScores.N2,
    levelScores,
    masteredCount,
    shortTermCount,
    newCount,
    leechCount,
    slowAnswerCount,
    avgResponseSec,
    hasPlacement,
    totalQuizAttempts,
    minSkillQuizAttempts,
    confidence,
    topConfusions,
  };
}

/**
 * Evaluate whether a learner on `track` (e.g. N5 -> N4) is genuinely ready to advance to the next level:
 * 1) >= 30 unique first-attempt questions at baseLevel (50 for N1)
 * 2) >= 4 distinct skills practiced at baseLevel (including Ngữ pháp or Đọc hiểu)
 * 3) >= 80% first-attempt accuracy across the 30 most recent unique questions at baseLevel
 * 4) Every core skill (Ngữ pháp, Đọc hiểu, Kanji, Từ vựng) with >= 3 first-attempt questions >= 65%
 * 5) Average response speed <= 20s (N5/N4) or <= 25s (N3/N2/N1)
 */
export function computeLevelPromotion(
  track: StudyTrack,
  attempts: QuizAttempt[],
): LevelPromotionResult {
  const [baseLevel, nextLevel] = TRACK_PAIRS[track];
  const isPureSingleLevel = baseLevel === nextLevel;
  const requiredAttempts = isPureSingleLevel ? 50 : 30;
  const requiredSkills = 4;
  const requiredAccuracyPct = 80;
  const maxAvgSec = baseLevel === 'N5' || baseLevel === 'N4' ? 20 : 25;

  // Retain each questionId's FIRST attempt so repeating exhausted banks never inflates promotion scores
  const baseUnique = dedupeFirstByQuestion(attempts.filter((a) => a.level === baseLevel));
  const baseRecent = baseUnique.slice(0, RECENT_WINDOW);
  const attemptsCount = baseUnique.length;
  const coveredSkillSet = new Set(baseUnique.map((a) => a.skill));
  const skillsCovered = coveredSkillSet.size;
  const hasCoreComprehension = coveredSkillSet.has('Ngữ pháp') || coveredSkillSet.has('Đọc hiểu');
  const accuracyPct =
    baseRecent.length > 0
      ? Math.round((baseRecent.filter((a) => a.correct).length / baseRecent.length) * 100)
      : null;

  // Per-core-skill floor: any core skill with >= 3 first-attempt questions at baseLevel must reach >= 65%
  let weakestBlockingSkill: PromotionSkillFloorBlocker | null = null;
  for (const coreSkill of CORE_PROMOTION_SKILLS) {
    const skFirsts = baseUnique.filter((a) => a.skill === coreSkill).slice(0, RECENT_WINDOW);
    if (skFirsts.length < PROMOTION_SKILL_FLOOR_MIN_ATTEMPTS) continue;
    const skAcc = Math.round((skFirsts.filter((a) => a.correct).length / skFirsts.length) * 100);
    if (
      skAcc < PROMOTION_SKILL_FLOOR_PCT &&
      (!weakestBlockingSkill ||
        skAcc < weakestBlockingSkill.accuracy ||
        (skAcc === weakestBlockingSkill.accuracy && skFirsts.length > weakestBlockingSkill.total))
    ) {
      weakestBlockingSkill = { skill: coreSkill, accuracy: skAcc, total: skFirsts.length };
    }
  }

  // Measure quick-reflex pace excluding Reading passages & multi-chunk Star ordering
  const quickTimed = baseRecent.filter(
    (a) =>
      a.skill !== 'Đọc hiểu' &&
      a.skill !== 'Sắp xếp ★' &&
      typeof a.responseMs === 'number' &&
      a.responseMs > 0,
  );
  const timedFallback = baseRecent.filter((a) => typeof a.responseMs === 'number' && a.responseMs > 0);
  const timed = quickTimed.length > 0 ? quickTimed : timedFallback;
  const avgResponseSec =
    timed.length > 0
      ? Math.round((timed.reduce((sum, a) => sum + (a.responseMs ?? 0), 0) / timed.length / 1000) * 10) / 10
      : null;

  const nextRecent = isPureSingleLevel
    ? []
    : dedupeFirstByQuestion(attempts.filter((a) => a.level === nextLevel)).slice(0, RECENT_WINDOW);
  const nextLevelAttempts = nextRecent.length;
  const nextLevelPct =
    nextRecent.length > 0
      ? Math.round((nextRecent.filter((a) => a.correct).length / nextRecent.length) * 100)
      : null;

  const speedOk = quickTimed.length === 0 || (avgResponseSec !== null && avgResponseSec <= maxAvgSec);
  const missingReasons: string[] = [];
  if (attemptsCount < requiredAttempts) {
    missingReasons.push(`Cần thêm ${requiredAttempts - attemptsCount} câu ${baseLevel}`);
  }
  if (skillsCovered < requiredSkills) {
    missingReasons.push(`Luyện đủ ${requiredSkills} kỹ năng ${baseLevel} (${skillsCovered}/${requiredSkills})`);
  } else if (!hasCoreComprehension) {
    missingReasons.push(`Cần luyện thêm Ngữ pháp hoặc Đọc hiểu ${baseLevel}`);
  }
  if (accuracyPct === null || accuracyPct < requiredAccuracyPct) {
    missingReasons.push(`Độ đúng ${baseLevel} cần ≥${requiredAccuracyPct}%${accuracyPct !== null ? ` (hiện ${accuracyPct}%)` : ''}`);
  }
  if (weakestBlockingSkill) {
    missingReasons.push(
      `${weakestBlockingSkill.skill} ${baseLevel} mới ${weakestBlockingSkill.accuracy}% (cần ≥ ${PROMOTION_SKILL_FLOOR_PCT}%)`,
    );
  }
  if (!speedOk && avgResponseSec !== null) {
    missingReasons.push(`Tốc độ ${baseLevel} cần ≤${maxAvgSec}s (hiện ${avgResponseSec}s)`);
  }

  const readyToPromote = missingReasons.length === 0;
  const volRatio = Math.min(1, attemptsCount / requiredAttempts);
  const accRatio = Math.min(1, (accuracyPct ?? 0) / requiredAccuracyPct);
  const skillRatio = Math.min(1, skillsCovered / requiredSkills);
  const speedRatio =
    attemptsCount === 0
      ? 0
      : quickTimed.length === 0 || avgResponseSec === null || avgResponseSec <= maxAvgSec
        ? 1
        : Math.max(0, maxAvgSec / avgResponseSec);
  const weighted = Math.round(
    accRatio * Math.min(1, attemptsCount / 15) * 50 + volRatio * 25 + skillRatio * 15 + speedRatio * 10,
  );
  // Prevent misleading 80%+ bar when accuracy is still far below the 80% promotion gate.
  const rawProgress = attemptsCount >= 10 ? Math.min(weighted, Math.round(accRatio * 100 + 15)) : weighted;
  const progressPct = readyToPromote ? 100 : Math.min(99, rawProgress);

  return {
    baseLevel,
    nextLevel,
    attemptsCount,
    requiredAttempts,
    skillsCovered,
    requiredSkills,
    accuracyPct,
    requiredAccuracyPct,
    avgResponseSec,
    maxAvgSec,
    nextLevelAttempts,
    nextLevelPct,
    readyToPromote,
    progressPct,
    missingReasons,
    weakestBlockingSkill,
  };
}

function shuffleCopy<T>(items: T[], rand: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/** Build a balanced 20-question Placement Check for the active track (10 base + 10 next, or 20 N1 on pure N1). */
export function selectPlacementQuestions(
  bank: QuizQuestion[],
  track: StudyTrack = 'N3',
  rand: () => number = Math.random,
): QuizQuestion[] {
  const [baseLvl, nextLvl] = TRACK_PAIRS[track];
  const isSingle = baseLvl === nextLvl;
  const picked: QuizQuestion[] = [];
  const used = new Set<string>();

  // Target per-side counts sum to 10 (total 20 across all 7 skills)
  const perSideQuota: Record<SkillArea, number> = {
    Kanji: 1,
    'Từ vựng': 1,
    'Đồng nghĩa': 1,
    'Ngữ pháp': 2,
    'Ngữ cảnh': 2,
    'Sắp xếp ★': 2,
    'Đọc hiểu': 1,
  };

  ALL_SKILLS.forEach((skill) => {
    const sideWant = perSideQuota[skill];
    const baseQs = shuffleCopy(
      bank.filter((q) => q.skill === skill && q.level === baseLvl),
      rand,
    );
    if (isSingle) {
      let taken = 0;
      for (const q of baseQs) {
        if (taken >= sideWant * 2) break;
        if (!used.has(q.id)) {
          used.add(q.id);
          picked.push(q);
          taken += 1;
        }
      }
      return;
    }

    const nextQs = shuffleCopy(
      bank.filter((q) => q.skill === skill && q.level === nextLvl),
      rand,
    );
    for (const q of baseQs.slice(0, sideWant)) {
      if (!used.has(q.id)) {
        used.add(q.id);
        picked.push(q);
      }
    }
    for (const q of nextQs.slice(0, sideWant)) {
      if (!used.has(q.id)) {
        used.add(q.id);
        picked.push(q);
      }
    }
  });

  // Top up to 20 if any skill lacked items at a level (e.g. N5/N4/N1 builtin Kanji/Vocab live in vocab packs)
  if (picked.length < 20) {
    const baseTarget = isSingle ? 20 : 10;
    const needBase = Math.max(0, baseTarget - picked.filter((q) => q.level === baseLvl).length);
    const needNext = isSingle ? 0 : Math.max(0, 10 - picked.filter((q) => q.level === nextLvl).length);
    const extraBase = shuffleCopy(
      bank.filter((q) => q.level === baseLvl && !used.has(q.id)),
      rand,
    );
    for (const q of extraBase.slice(0, needBase)) {
      used.add(q.id);
      picked.push(q);
    }
    if (needNext > 0) {
      const extraNext = shuffleCopy(
        bank.filter((q) => q.level === nextLvl && !used.has(q.id)),
        rand,
      );
      for (const q of extraNext.slice(0, needNext)) {
        used.add(q.id);
        picked.push(q);
      }
    }
  }

  return shuffleCopy(picked, rand).slice(0, 20);
}

export interface QuizSelectionOptions {
  level: QuizLevel | 'ALL';
  skill: SkillArea | SkillArea[] | 'AUTO_WEAK';
  count: number;
  rand?: () => number;
}

/**
 * Pick fresh randomized quiz questions targeting weak skills:
 * - Bucket 0: Unseen questions ALWAYS come first (randomly shuffled, weakest skill prioritized in AUTO_WEAK).
 * - Bucket 1: Previously answered questions ONLY appear after unseen questions are exhausted,
 *   randomized in older-first bands so recent questions don't immediately repeat.
 */
export function selectAdaptiveQuestions(
  bank: QuizQuestion[],
  attempts: QuizAttempt[],
  profile: SkillStat[],
  options: QuizSelectionOptions,
): QuizQuestion[] {
  const rand = options.rand ?? Math.random;
  const skillRank = new Map(profile.map((s, idx) => [s.skill, idx]));
  const isAuto = options.skill === 'AUTO_WEAK' || (Array.isArray(options.skill) && options.skill.length === 0);
  const allowedSkills = Array.isArray(options.skill)
    ? new Set(options.skill)
    : options.skill === 'AUTO_WEAK'
      ? null
      : new Set([options.skill]);

  const latestByQ = new Map<string, QuizAttempt>();
  for (const a of attempts) {
    const prev = latestByQ.get(a.questionId);
    if (!prev || a.answeredAt > prev.answeredAt) latestByQ.set(a.questionId, a);
  }

  const pool = bank.filter((q) => {
    if (options.level !== 'ALL' && q.level !== options.level) return false;
    if (allowedSkills && allowedSkills.size > 0 && !allowedSkills.has(q.skill)) return false;
    return true;
  });

  // Unseen questions strictly first, randomized within each skill priority
  const unseen = pool
    .filter((q) => !latestByQ.has(q.id))
    .map((q) => ({
      q,
      weaknessPriority: isAuto ? (skillRank.get(q.skill) ?? 3) : 0,
      tie: rand(),
    }))
    .sort((a, b) => a.weaknessPriority - b.weaknessPriority || a.tie - b.tie)
    .map((x) => x.q);

  // Prefer distinct Reading passages inside the same quiz session before falling back to shared passages.
  const pickDistinctPassages = (candidates: QuizQuestion[], limit: number): QuizQuestion[] => {
    const primary: QuizQuestion[] = [];
    const deferred: QuizQuestion[] = [];
    const usedPassages = new Set<string>();
    for (const q of candidates) {
      const pKey = q.passage?.trim();
      if (pKey && usedPassages.has(pKey)) {
        deferred.push(q);
      } else {
        if (pKey) usedPassages.add(pKey);
        primary.push(q);
      }
    }
    return [...primary, ...deferred].slice(0, limit);
  };

  if (unseen.length >= options.count) {
    return pickDistinctPassages(unseen, options.count);
  }

  // Fallback once all unseen questions are exhausted: oldest half shuffled randomly before recent half
  const seen = pool
    .filter((q) => latestByQ.has(q.id))
    .sort((a, b) => (latestByQ.get(a.id)?.answeredAt ?? 0) - (latestByQ.get(b.id)?.answeredAt ?? 0));

  const splitAt = Math.max(options.count - unseen.length, Math.ceil(seen.length * 0.6));
  const olderBand = shuffleCopy(seen.slice(0, splitAt), rand);
  const recentBand = shuffleCopy(seen.slice(splitAt), rand);

  return pickDistinctPassages([...unseen, ...olderBand, ...recentBand], options.count);
}

/** Convert a missed quiz question into a ready-to-review FSRS StudyCard if not already present. */
export function createCardFromQuestion(
  question: QuizQuestion,
  existingCards: StudyCard[],
  milestoneId: string,
  now = new Date(),
): StudyCard | null {
  const key = question.cardDraft.front.trim();
  if (!key) return null;
  const exists = existingCards.some((c) => !c.deletedAt && c.front.trim() === key);
  if (exists) return null;

  const ts = now.getTime();
  return {
    id: `card-q-${question.id}-${ts.toString(36)}`,
    front: question.cardDraft.front.trim(),
    reading: question.cardDraft.reading.trim(),
    meaning: question.cardDraft.meaning.trim(),
    example: question.cardDraft.example.trim(),
    ...(question.skill !== 'Đọc hiểu' && question.sentenceReading?.trim()
      ? { exampleReading: question.sentenceReading.trim() }
      : {}),
    exampleMeaning: question.cardDraft.exampleMeaning.trim(),
    notes: question.cardDraft.notes.trim(),
    level: question.level,
    kind: question.cardDraft.kind,
    milestoneId,
    fsrs: createInitialFsrs(now),
    createdAt: ts,
    updatedAt: ts,
  };
}

/** Build deduplicated temporary DrillCards from missed quiz questions (kept separate from FSRS cards). */
export function createDrillCardsFromMissed(
  missed: QuizQuestion[],
  existingDrills: DrillCard[],
  now = new Date(),
): DrillCard[] {
  const ts = now.getTime();
  const existingFronts = new Set(existingDrills.map((d) => d.front.trim()));
  const created: DrillCard[] = [];

  for (let i = 0; i < missed.length; i++) {
    const q = missed[i];
    const front = q.cardDraft.front.trim();
    if (!front || existingFronts.has(front)) continue;
    existingFronts.add(front);
    created.push({
      id: `drill-${q.id}-${ts.toString(36)}-${i}`,
      front,
      reading: q.cardDraft.reading.trim(),
      meaning: q.cardDraft.meaning.trim(),
      example: q.cardDraft.example.trim(),
      ...(q.skill !== 'Đọc hiểu' && q.sentenceReading?.trim()
        ? { exampleReading: q.sentenceReading.trim() }
        : {}),
      exampleMeaning: q.cardDraft.exampleMeaning.trim(),
      notes: q.cardDraft.notes.trim() || q.explanation.trim(),
      kind: q.cardDraft.kind,
      level: q.level,
      skill: q.skill,
      addedAt: ts + i,
    });
  }
  return created;
}

export interface AiTelemetryPayload {
  schema: 'nihongo-telemetry-v1';
  learner: {
    native_lang: 'vi';
    kanji_strength: 'han_viet_compounds';
    target: 'JLPT_N3_to_N2';
  };
  confidence: {
    level: ReadinessSummary['confidence'];
    total_quiz_q: number;
    min_skill_q: number;
    has_placement: boolean;
  };
  readiness: {
    n3_pct: number | null;
    n2_pct: number | null;
    avg_sec: number | null;
    slow_gt25s_count: number;
    priority_skill: SkillArea | null;
  };
  fsrs: {
    active: number;
    mastered_14d: number;
    short_term: number;
    unseen: number;
    leeches: number;
    streak_days: number;
  };
  skills: Array<{
    skill: SkillArea;
    score_pct: number | null;
    quiz: string;
    n3_quiz: string;
    n2_quiz: string;
    avg_sec: number | null;
    slow_gt25s: number;
    leeches: number;
    weak_cards: number;
  }>;
  confusions: Array<{
    lvl: QuizLevel;
    skill: SkillArea;
    item: string;
    picked: string;
    correct: string;
    count: number;
  }>;
  slow_correct_items: Array<{
    lvl: QuizLevel;
    skill: SkillArea;
    item: string;
    sec: number;
  }>;
  leeches: Array<{
    lvl: string;
    kind: CardKind;
    front: string;
    lapses: number;
    stability_d: number;
  }>;
  /** Compact newest-first timed quiz log: [lvl, skill, item, ok(1|0), sec, wrong_to_right] */
  recent_attempts: Array<[QuizLevel, SkillArea, string, 0 | 1, number | null, string]>;
}

/**
 * Build a compact, English-keyed JSON telemetry snapshot sent silently to Gemini so the model
 * sees exact per-question accuracy, reaction times, N3/N2 skill splits, confusions, and FSRS state.
 */
export function buildAiTelemetryPayload(params: {
  profile: SkillStat[];
  readiness: ReadinessSummary;
  attempts: QuizAttempt[];
  cards: StudyCard[];
  streak?: number;
  maxAttempts?: number;
}): AiTelemetryPayload {
  const activeCards = params.cards.filter((c) => !c.deletedAt);
  const maxAttempts = params.maxAttempts ?? 40;
  const sortedAttempts = [...params.attempts].sort((a, b) => b.answeredAt - a.answeredAt);

  const countRatio = (skill: SkillArea, lvl: 'N3' | 'N2'): string => {
    const subset = sortedAttempts
      .filter((a) => a.skill === skill && a.level === lvl)
      .slice(0, RECENT_WINDOW);
    if (subset.length === 0) return '0/0';
    return `${subset.filter((a) => a.correct).length}/${subset.length}`;
  };

  const slowCorrectItems: AiTelemetryPayload['slow_correct_items'] = [];
  const seenSlow = new Set<string>();
  for (const a of sortedAttempts) {
    if (!a.correct || typeof a.responseMs !== 'number' || a.responseMs <= getSlowThresholdMs(a.skill)) continue;
    const item = a.itemFront || a.questionId;
    if (seenSlow.has(item)) continue;
    seenSlow.add(item);
    slowCorrectItems.push({
      lvl: a.level,
      skill: a.skill,
      item,
      sec: Math.round((a.responseMs / 1000) * 10) / 10,
    });
    if (slowCorrectItems.length >= 10) break;
  }

  const leeches = activeCards
    .filter((c) => isLeechCard(c))
    .sort((a, b) => b.fsrs.lapses - a.fsrs.lapses || b.fsrs.difficulty - a.fsrs.difficulty)
    .slice(0, 12)
    .map((c) => ({
      lvl: c.level,
      kind: c.kind,
      front: c.front,
      lapses: c.fsrs.lapses,
      stability_d: Math.round(c.fsrs.stability * 10) / 10,
    }));

  const recentAttempts: AiTelemetryPayload['recent_attempts'] = sortedAttempts
    .slice(0, maxAttempts)
    .map((a) => {
      const sec =
        typeof a.responseMs === 'number' && a.responseMs > 0
          ? Math.round((a.responseMs / 1000) * 10) / 10
          : null;
      const mistake =
        !a.correct && a.chosenOption && a.correctOption ? `${a.chosenOption}->${a.correctOption}` : '';
      return [a.level, a.skill, a.itemFront || a.questionId, a.correct ? 1 : 0, sec, mistake];
    });

  const weakest = getWeakestSkill(params.profile);

  return {
    schema: 'nihongo-telemetry-v1',
    learner: {
      native_lang: 'vi',
      kanji_strength: 'han_viet_compounds',
      target: 'JLPT_N3_to_N2',
    },
    confidence: {
      level: params.readiness.confidence,
      total_quiz_q: params.readiness.totalQuizAttempts,
      min_skill_q: params.readiness.minSkillQuizAttempts,
      has_placement: params.readiness.hasPlacement,
    },
    readiness: {
      n3_pct: params.readiness.n3Score,
      n2_pct: params.readiness.n2Score,
      avg_sec: params.readiness.avgResponseSec,
      slow_gt25s_count: params.readiness.slowAnswerCount,
      priority_skill: weakest?.skill ?? null,
    },
    fsrs: {
      active: activeCards.length,
      mastered_14d: params.readiness.masteredCount,
      short_term: params.readiness.shortTermCount,
      unseen: params.readiness.newCount,
      leeches: params.readiness.leechCount,
      streak_days: params.streak ?? 0,
    },
    skills: params.profile.map((s) => ({
      skill: s.skill,
      score_pct: s.score,
      quiz: `${s.quizCorrect}/${s.quizTotal}`,
      n3_quiz: countRatio(s.skill, 'N3'),
      n2_quiz: countRatio(s.skill, 'N2'),
      avg_sec: s.avgResponseSec,
      slow_gt25s: s.slowCount,
      leeches: s.leechCards,
      weak_cards: s.weakCards,
    })),
    confusions: params.readiness.topConfusions.map((c) => ({
      lvl: c.level,
      skill: c.skill,
      item: c.itemFront,
      picked: c.chosenOption,
      correct: c.correctOption,
      count: c.count,
    })),
    slow_correct_items: slowCorrectItems,
    leeches,
    recent_attempts: recentAttempts,
  };
}
