import { createEmptyCard, fsrs, Rating, State, type Card as FsrsCard, type Grade } from 'ts-fsrs';
import type {
  BacklogSpreadRecord,
  JlptLevel,
  RecallGrade,
  RetentionPreset,
  ReviewLog,
  StudyCard,
} from './types';

export const RETENTION_VALUES: Record<RetentionPreset, number> = {
  light: 0.85,
  balanced: 0.87,
  strict: 0.9,
};

const schedulers: Record<RetentionPreset, ReturnType<typeof fsrs>> = {
  light: fsrs({ enable_fuzz: true, enable_short_term: true, request_retention: 0.85 }),
  balanced: fsrs({ enable_fuzz: true, enable_short_term: true, request_retention: 0.87 }),
  strict: fsrs({ enable_fuzz: true, enable_short_term: true, request_retention: 0.9 }),
};

function getScheduler(preset: RetentionPreset = 'balanced') {
  return schedulers[preset] ?? schedulers.balanced;
}

export function createInitialFsrs(now = new Date()): FsrsCard {
  return createEmptyCard(now);
}

/** Normalize Date fields after JSON deserialization. */
export function hydrateFsrs(raw: FsrsCard): FsrsCard {
  return {
    ...raw,
    due: new Date(raw.due),
    last_review: raw.last_review ? new Date(raw.last_review) : undefined,
  };
}

function toFsrsGrade(grade: RecallGrade): Grade {
  switch (grade) {
    case 1:
      return Rating.Again;
    case 2:
      return Rating.Hard;
    case 3:
      return Rating.Good;
    case 4:
      return Rating.Easy;
  }
}

export function formatInterval(from: Date, to: Date): string {
  const diffMin = Math.max(1, Math.round((to.getTime() - from.getTime()) / 60000));
  if (diffMin < 60) return `${diffMin} phút`;
  const diffHours = Math.round(diffMin / 60);
  if (diffHours < 24) return `${diffHours} giờ`;
  const diffDays = Math.round(diffHours / 24);
  if (diffDays < 30) return `${diffDays} ngày`;
  const diffMonths = Math.round((diffDays / 30) * 10) / 10;
  if (diffMonths < 12) return `${diffMonths} tháng`;
  const diffYears = Math.round((diffDays / 365) * 10) / 10;
  return `${diffYears} năm`;
}

export function previewIntervals(
  card: StudyCard,
  now = new Date(),
  preset: RetentionPreset = 'balanced',
): Record<RecallGrade, string> {
  const result = getScheduler(preset).repeat(hydrateFsrs(card.fsrs), now);
  return {
    1: formatInterval(now, result[Rating.Again].card.due),
    2: formatInterval(now, result[Rating.Hard].card.due),
    3: formatInterval(now, result[Rating.Good].card.due),
    4: formatInterval(now, result[Rating.Easy].card.due),
  };
}

export function reviewCard(
  card: StudyCard,
  grade: RecallGrade,
  now = new Date(),
  preset: RetentionPreset = 'balanced',
): { card: StudyCard; log: ReviewLog } {
  const wasNew = card.fsrs.state === State.New;
  const next = getScheduler(preset).next(hydrateFsrs(card.fsrs), now, toFsrsGrade(grade));
  const ts = now.getTime();
  return {
    card: {
      ...card,
      fsrs: next.card,
      updatedAt: ts,
    },
    log: {
      id: `${card.id}-${ts}-${Math.random().toString(36).slice(2, 7)}`,
      cardId: card.id,
      grade,
      reviewedAt: ts,
      isFirstReview: wasNew,
    },
  };
}

export function isNewCard(card: StudyCard): boolean {
  return card.fsrs.state === State.New;
}

export function isMastered(card: StudyCard): boolean {
  return card.fsrs.state === State.Review && card.fsrs.scheduled_days >= 14;
}

export const STUDY_DAY_ROLLOVER_HOUR = 4;

/** Local 04:00 AM rollover start of the active study day (00:00-03:59 belongs to previous calendar day). */
function startOfStudyDay(date = new Date()): Date {
  const start = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    STUDY_DAY_ROLLOVER_HOUR,
    0,
    0,
    0,
  );
  if (date.getHours() < STUDY_DAY_ROLLOVER_HOUR) {
    start.setDate(start.getDate() - 1);
  }
  return start;
}

/** Next Anki-style 04:00 AM local study-day boundary strictly after `date`. */
export function nextStudyDayBoundary(date = new Date()): Date {
  const start = startOfStudyDay(date);
  return new Date(
    start.getFullYear(),
    start.getMonth(),
    start.getDate() + 1,
    STUDY_DAY_ROLLOVER_HOUR,
    0,
    0,
    0,
  );
}

/** YYYY-MM-DD key for the active study day (rolls over at 04:00 AM local time). */
export function getStudyDayKey(date = new Date()): string {
  const start = startOfStudyDay(date);
  const y = start.getFullYear();
  const m = String(start.getMonth() + 1).padStart(2, '0');
  const day = String(start.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function isDueWithBoundary(card: StudyCard, nowMs: number, boundaryMs: number): boolean {
  if (card.deletedAt) return false;
  if (card.fsrs.state === State.New) return true;
  const dueMs =
    card.fsrs.due instanceof Date ? card.fsrs.due.getTime() : new Date(card.fsrs.due).getTime();
  if (card.fsrs.state === State.Review) {
    return dueMs < boundaryMs;
  }
  return dueMs <= nowMs;
}

export function isDue(card: StudyCard, now = new Date()): boolean {
  if (card.deletedAt) return false;
  if (card.fsrs.state === State.New) return true;
  const dueMs =
    card.fsrs.due instanceof Date ? card.fsrs.due.getTime() : new Date(card.fsrs.due).getTime();
  if (card.fsrs.state === State.Review) {
    return dueMs < nextStudyDayBoundary(now).getTime();
  }
  return dueMs <= now.getTime();
}

export interface QueueFilter {
  milestoneId?: string;
  level?: JlptLevel | 'ALL';
}

const JLPT_LEVEL_RANK: Partial<Record<JlptLevel, number>> = {
  N5: 1,
  N4: 2,
  N3: 3,
  N2: 4,
  N1: 5,
};

/**
 * Level filter that prevents Month-2 level-up amnesia:
 * - New cards strictly match `filterLevel` (never leaking unseen higher-level starter cards).
 * - Already-studied cards (!isNewCard) stay visible for `filterLevel` AND any lower JLPT level
 *   so promoting from N5 -> N4 -> N3 never hides previously learned cards from FSRS maintenance.
 */
export function matchesDeckLevelFilter(card: StudyCard, filterLevel: JlptLevel | 'ALL' = 'ALL'): boolean {
  if (filterLevel === 'ALL') return true;
  if ((card.priority ?? 0) > 0) return true;
  if (card.level === filterLevel) return true;
  if (isNewCard(card)) return false;
  const cardRank = JLPT_LEVEL_RANK[card.level];
  const filterRank = JLPT_LEVEL_RANK[filterLevel];
  return cardRank !== undefined && filterRank !== undefined && cardRank <= filterRank;
}

/** Due learning/review cards come before unseen new cards, optionally capping daily new and total review cards. */
export function getStudyQueue(
  cards: StudyCard[],
  filter: QueueFilter = {},
  now = new Date(),
  maxNewCards?: number,
  maxTotalCards?: number,
): StudyCard[] {
  const dueIntraday: StudyCard[] = [];
  const dueReviews: StudyCard[] = [];
  const newCards: StudyCard[] = [];
  const filterLevel = filter.level ?? 'ALL';
  const nowMs = now.getTime();
  const boundaryMs = nextStudyDayBoundary(now).getTime();

  for (const c of cards) {
    if (c.deletedAt) continue;
    if (filter.milestoneId && c.milestoneId !== filter.milestoneId) continue;
    if (!matchesDeckLevelFilter(c, filterLevel)) continue;
    if (!isDueWithBoundary(c, nowMs, boundaryMs)) continue;
    if (isNewCard(c)) newCards.push(c);
    else if (c.fsrs.state === State.Learning || c.fsrs.state === State.Relearning) dueIntraday.push(c);
    else dueReviews.push(c);
  }

  // Always serve intraday Learning/Relearning steps without dropping them on daily cap;
  // under normal rhythm (<25) serve oldest-due first, during heavy backlog (>=25) serve freshest/easiest first.
  if (dueIntraday.length >= 25) {
    dueIntraday.sort((a, b) => new Date(b.fsrs.due).getTime() - new Date(a.fsrs.due).getTime());
  } else {
    dueIntraday.sort((a, b) => new Date(a.fsrs.due).getTime() - new Date(b.fsrs.due).getTime());
  }

  // Under normal daily rhythm (<25 due), review oldest-due first; during backlog (>=25), serve freshest/easiest first so queue clears fast.
  if (dueReviews.length >= 25) {
    dueReviews.sort((a, b) => new Date(b.fsrs.due).getTime() - new Date(a.fsrs.due).getTime());
  } else {
    dueReviews.sort((a, b) => new Date(a.fsrs.due).getTime() - new Date(b.fsrs.due).getTime());
  }
  // Prioritize newly added user cards first; tail-end unseen cards naturally roll to tomorrow via maxNewCards
  newCards.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0) || a.createdAt - b.createdAt);

  const cappedNew =
    maxNewCards === undefined ? newCards : newCards.slice(0, Math.max(0, maxNewCards));
  const rest = [...dueReviews, ...cappedNew];
  if (maxTotalCards === undefined) {
    return [...dueIntraday, ...rest];
  }
  const restBudget = Math.max(0, maxTotalCards - dueIntraday.length);
  return [...dueIntraday, ...rest.slice(0, restBudget)];
}

/** Summarize upcoming intraday Learning/Relearning cards due within `windowMin` (default 60m). */
export function getPendingIntradayLearningInfo(
  cards: StudyCard[],
  filterLevel: JlptLevel | 'ALL' = 'ALL',
  now = new Date(),
  windowMin = 60,
): { count: number; nextMinutes: number } | null {
  const nowMs = now.getTime();
  const horizonMs = nowMs + windowMin * 60_000;
  let count = 0;
  let earliestDueMs = Infinity;

  for (const c of cards) {
    if (c.deletedAt) continue;
    if (c.fsrs.state !== State.Learning && c.fsrs.state !== State.Relearning) continue;
    if (!matchesDeckLevelFilter(c, filterLevel)) continue;
    const dueMs = new Date(c.fsrs.due).getTime();
    if (dueMs > nowMs && dueMs <= horizonMs) {
      count += 1;
      if (dueMs < earliestDueMs) earliestDueMs = dueMs;
    }
  }
  if (count === 0) return null;
  return {
    count,
    nextMinutes: Math.max(1, Math.ceil((earliestDueMs - nowMs) / 60_000)),
  };
}

export interface SmartThrottleInfo {
  effectiveNewCap: number;
  dailyNewTarget: number;
  rawRemainingNew: number;
  dueReviewCount: number;
  throttled: boolean;
  halfAt?: number;
  brakeAt?: number;
  reason?: string;
}

/**
 * Baseline old-review load for Smart Throttle today:
 * live due pre-existing cards + distinct pre-existing cards already cleared today + cards spread away today.
 * Excludes brand-new cards first studied today so day-1 lapses never falsely trigger backlog throttling,
 * and stays monotonic across reviews, app restarts, and "Rải nợ 5 ngày".
 */
export function countDailyReviewLoad(params: {
  cards: StudyCard[];
  reviewLogs: ReviewLog[];
  filterLevel?: JlptLevel | 'ALL';
  now?: Date;
  backlogSpread?: BacklogSpreadRecord;
}): { liveDueCount: number; effectiveDueLoad: number } {
  const now = params.now ?? new Date();
  const filterLevel = params.filterLevel ?? 'ALL';
  const today = localDateKey(now.getTime());
  const [dayStart, dayEnd] = localDayBounds(now);

  const firstReviewedTodayIds = new Set<string>();
  const reviewedTodayIds = new Set<string>();
  for (const l of params.reviewLogs) {
    if (l.reviewedAt < dayStart || l.reviewedAt >= dayEnd) continue;
    reviewedTodayIds.add(l.cardId);
    if (l.isFirstReview) firstReviewedTodayIds.add(l.cardId);
  }

  let liveDueCount = 0;
  let clearedTodayCount = 0;
  const nowMs = now.getTime();
  const boundaryMs = nextStudyDayBoundary(now).getTime();
  for (const c of params.cards) {
    if (c.deletedAt || isNewCard(c)) continue;
    if (!matchesDeckLevelFilter(c, filterLevel)) continue;
    if (firstReviewedTodayIds.has(c.id)) continue;
    if (isDueWithBoundary(c, nowMs, boundaryMs)) {
      liveDueCount += 1;
    } else if (reviewedTodayIds.has(c.id)) {
      clearedTodayCount += 1;
    }
  }

  const spread = params.backlogSpread;
  let spreadMoved = 0;
  if (spread && spread.date === today && spread.movedCount > 0) {
    if (filterLevel === 'ALL' || filterLevel === spread.level) {
      spreadMoved = spread.movedCount;
    } else if (spread.movedByLevel) {
      const filterRank = JLPT_LEVEL_RANK[filterLevel];
      for (const [lvl, cnt] of Object.entries(spread.movedByLevel) as Array<[JlptLevel, number]>) {
        const rank = JLPT_LEVEL_RANK[lvl];
        if (lvl === filterLevel || (rank !== undefined && filterRank !== undefined && rank <= filterRank)) {
          spreadMoved += cnt ?? 0;
        }
      }
    }
  }

  return {
    liveDueCount,
    effectiveDueLoad: liveDueCount + clearedTodayCount + spreadMoved,
  };
}

/**
 * Anti-overwhelm Smart New-Card Throttle:
 * Caps total daily new cards from `configuredNewPerDay` (including explicit `extraNewToday`),
 * then subtracts `newReviewedToday` so neither base cap nor `+ Học thêm` can ever drift infinitely:
 * - When enabled & daily old-review load >= 40: pause library new cards (keep up to 3 manually prioritized cards + extraNewToday).
 * - When enabled & daily old-review load 25..39: halve daily library new-card cap so commute stays comfortable.
 * - Otherwise (or when disabled by hardcore learner): full configured daily new-card cap + extraNewToday.
 */
export function computeSmartNewCap(params: {
  dueReviewCount: number;
  liveDueCount?: number;
  configuredNewPerDay: number;
  newReviewedToday: number;
  extraNewToday?: number;
  hasPrioritizedNew?: boolean;
  enabled?: boolean;
  maxReviewsPerDay?: number;
}): SmartThrottleInfo {
  const extra = Math.max(0, params.extraNewToday ?? 0);
  const configured = Math.max(0, params.configuredNewPerDay);
  const reviewed = Math.max(0, params.newReviewedToday);
  const rawDailyTarget = configured + extra;
  const rawRemainingNew = Math.max(0, rawDailyTarget - reviewed);
  const { dueReviewCount } = params;
  const liveDue = params.liveDueCount ?? dueReviewCount;
  const enabled = params.enabled ?? true;
  const throttleBase =
    typeof params.maxReviewsPerDay === 'number' && params.maxReviewsPerDay > 0
      ? params.maxReviewsPerDay
      : 60;
  const halfAt = Math.max(25, Math.round(throttleBase * 0.45));
  const brakeAt = Math.max(40, Math.round(throttleBase * 0.7));

  if (enabled && dueReviewCount >= brakeAt) {
    const allowedTotal = params.hasPrioritizedNew ? Math.min(configured, 3) : 0;
    const dailyNewTarget = allowedTotal + extra;
    const effectiveNewCap = Math.max(0, dailyNewTarget - reviewed);
    const reason =
      liveDue >= brakeAt
        ? `Đang có ${liveDue} thẻ cũ đến hạn — tự tạm giảm thẻ mới để tránh ngộp.`
        : `Hôm nay có ${dueReviewCount} thẻ cũ (còn ${liveDue}) — giữ phanh thẻ mới đến hết ngày để tránh dội thẻ.`;
    return {
      effectiveNewCap,
      dailyNewTarget,
      rawRemainingNew,
      dueReviewCount,
      throttled: allowedTotal < configured,
      halfAt,
      brakeAt,
      reason,
    };
  }
  if (enabled && dueReviewCount >= halfAt) {
    const allowedTotal = Math.ceil(configured / 2);
    const dailyNewTarget = allowedTotal + extra;
    const effectiveNewCap = Math.max(0, dailyNewTarget - reviewed);
    const reason =
      liveDue >= halfAt
        ? `Đang có ${liveDue} thẻ cũ đến hạn — tự giảm một nửa thẻ mới hôm nay.`
        : `Hôm nay có ${dueReviewCount} thẻ cũ (còn ${liveDue}) — giữ giảm nửa thẻ mới đến hết ngày.`;
    return {
      effectiveNewCap,
      dailyNewTarget,
      rawRemainingNew,
      dueReviewCount,
      throttled: allowedTotal < configured,
      halfAt,
      brakeAt,
      reason,
    };
  }
  return {
    effectiveNewCap: rawRemainingNew,
    dailyNewTarget: rawDailyTarget,
    rawRemainingNew,
    dueReviewCount,
    throttled: false,
    halfAt,
    brakeAt,
  };
}

/**
 * Spread deep overdue review backlog evenly across the next `days` mornings (default 5)
 * while keeping the `keepToday` freshest/highest-recall due cards for today.
 * Preserves FSRS stability, difficulty, and reps so zero memory progress is lost.
 */
export function spreadOverdueBacklog(
  cards: StudyCard[],
  days = 5,
  keepToday = 15,
  now = new Date(),
  filterLevel: JlptLevel | 'ALL' = 'ALL',
  restDays: readonly number[] = [],
): { cards: StudyCard[]; movedCount: number; movedByLevel: Partial<Record<JlptLevel, number>> } {
  const dueReviewCards = cards
    .filter(
      (c) =>
        !c.deletedAt &&
        !isNewCard(c) &&
        isDue(c, now) &&
        matchesDeckLevelFilter(c, filterLevel),
    )
    .sort((a, b) => new Date(b.fsrs.due).getTime() - new Date(a.fsrs.due).getTime());

  if (dueReviewCards.length <= keepToday) {
    return { cards, movedCount: 0, movedByLevel: {} };
  }

  const toMove = dueReviewCards.slice(keepToday);
  const spreadDays = Math.max(1, Math.round(days));
  const restSet = new Set(restDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6));
  if (restSet.size >= 7) restSet.clear();

  // Collect the next `spreadDays` non-rest mornings so overdue cards never pile onto chosen rest days
  const targetDates: Date[] = [];
  let offset = 1;
  while (targetDates.length < spreadDays && offset <= 35) {
    const cand = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 6, 0, 0, 0);
    if (!restSet.has(cand.getDay())) targetDates.push(cand);
    offset += 1;
  }

  const moveDueById = new Map<string, Date>();
  const movedByLevel: Partial<Record<JlptLevel, number>> = {};
  const ts = now.getTime();

  toMove.forEach((c, idx) => {
    const target = targetDates[idx % targetDates.length];
    moveDueById.set(c.id, target);
    movedByLevel[c.level] = (movedByLevel[c.level] ?? 0) + 1;
  });

  const nextCards = cards.map((c) => {
    const targetDue = moveDueById.get(c.id);
    if (!targetDue) return c;
    return {
      ...c,
      fsrs: { ...hydrateFsrs(c.fsrs), due: targetDue },
      updatedAt: ts,
    };
  });

  return { cards: nextCards, movedCount: toMove.length, movedByLevel };
}

/**
 * Cross-credit from Luyện đề -> Flashcard: when a learner answers a word quickly & correctly in a quiz,
 * gently advance any matching active non-New Flashcard due now or within 48h as FSRS Good
 * so they don't waste commute time reviewing the exact same mastered word twice.
 */
export function creditFlashcardFromQuiz(params: {
  cards: StudyCard[];
  itemFront: string;
  now?: Date;
  preset?: RetentionPreset;
}): { cards: StudyCard[]; creditedFront: string | null } {
  const targetFront = params.itemFront.trim();
  if (!targetFront) return { cards: params.cards, creditedFront: null };
  const now = params.now ?? new Date();
  const horizonMs = now.getTime() + 48 * 3600_000;
  const preset = params.preset ?? 'balanced';

  let creditedFront: string | null = null;
  const nextCards = params.cards.map((c) => {
    if (creditedFront || c.deletedAt || isNewCard(c)) return c;
    if (c.front.trim() !== targetFront) return c;
    const dueMs = new Date(c.fsrs.due).getTime();
    if (dueMs > horizonMs) return c;
    const next = getScheduler(preset).next(hydrateFsrs(c.fsrs), now, Rating.Good);
    creditedFront = c.front;
    return {
      ...c,
      fsrs: next.card,
      updatedAt: now.getTime(),
    };
  });

  return { cards: creditedFront ? nextCards : params.cards, creditedFront };
}

export function localDateKey(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function localDayBounds(now: Date): [number, number] {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
  return [start, end];
}

function localDayInt(ts: number, scratch: Date): number {
  scratch.setTime(ts);
  return scratch.getFullYear() * 10000 + (scratch.getMonth() + 1) * 100 + scratch.getDate();
}

export function countReviewsToday(logs: ReviewLog[], now = new Date()): number {
  const [dayStart, dayEnd] = localDayBounds(now);
  let n = 0;
  for (const l of logs) {
    if (l.reviewedAt >= dayStart && l.reviewedAt < dayEnd) n += 1;
  }
  return n;
}

export function countNewReviewsToday(logs: ReviewLog[], now = new Date()): number {
  const [dayStart, dayEnd] = localDayBounds(now);
  let n = 0;
  for (const l of logs) {
    if (l.isFirstReview && l.reviewedAt >= dayStart && l.reviewedAt < dayEnd) n += 1;
  }
  return n;
}

/** Collect unique active cards reviewed today for non-FSRS re-practice, weakest grades first. */
export function buildTodayCramDeck(
  cards: StudyCard[],
  logs: ReviewLog[],
  now = new Date(),
): StudyCard[] {
  const [dayStart, dayEnd] = localDayBounds(now);
  const worstGradeToday = new Map<string, number>();
  const latestToday = new Map<string, number>();

  for (const l of logs) {
    if (l.reviewedAt < dayStart || l.reviewedAt >= dayEnd) continue;
    const prevGrade = worstGradeToday.get(l.cardId);
    if (prevGrade === undefined || l.grade < prevGrade) worstGradeToday.set(l.cardId, l.grade);
    const prevTs = latestToday.get(l.cardId) ?? 0;
    if (l.reviewedAt > prevTs) latestToday.set(l.cardId, l.reviewedAt);
  }

  return cards
    .filter((c) => !c.deletedAt && worstGradeToday.has(c.id))
    .sort(
      (a, b) =>
        (worstGradeToday.get(a.id) ?? 4) - (worstGradeToday.get(b.id) ?? 4) ||
        (latestToday.get(b.id) ?? 0) - (latestToday.get(a.id) ?? 0),
    );
}

function parseDateKeyToInt(dateKey: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return y * 10000 + mo * 100 + d;
}

/**
 * Capture past rest dates covered by `prevRestDays` within the active streak window before changing `restDays`,
 * so shift workers switching weekly schedules never retroactively lose prior streak history (capped to last 60 days).
 */
export function freezePastRestDayDates(params: {
  logs: ReviewLog[];
  quizAttempts?: ReadonlyArray<{ answeredAt: number }>;
  prevRestDays: readonly number[];
  existingRestDayDates?: readonly string[];
  now?: Date;
}): string[] {
  const now = params.now ?? new Date();
  const cutoffDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 60);
  const cutoffKey = localDateKey(cutoffDate.getTime());
  const todayKey = localDateKey(now.getTime());

  const frozen = new Set<string>();
  const existingInts = new Set<number>();
  for (const d of params.existingRestDayDates ?? []) {
    const parsed = parseDateKeyToInt(d);
    if (parsed !== null && d >= cutoffKey) {
      frozen.add(d);
      existingInts.add(parsed);
    }
  }

  const days = new Set<number>();
  const scratch = new Date(0);
  for (const l of params.logs) days.add(localDayInt(l.reviewedAt, scratch));
  for (const a of params.quizAttempts ?? []) days.add(localDayInt(a.answeredAt, scratch));

  const prevRestSet = new Set(params.prevRestDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6));
  if (prevRestSet.size >= 7) prevRestSet.clear();

  if (days.size > 0 && prevRestSet.size > 0) {
    const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const cursorKeyInt = () =>
      cursor.getFullYear() * 10000 + (cursor.getMonth() + 1) * 100 + cursor.getDate();
    const isPrevRest = () => prevRestSet.has(cursor.getDay()) || existingInts.has(cursorKeyInt());

    let canWalk = true;
    if (!days.has(cursorKeyInt())) {
      cursor.setDate(cursor.getDate() - 1);
      let skipped = 0;
      while (!days.has(cursorKeyInt()) && isPrevRest() && skipped < 7) {
        const dk = localDateKey(cursor.getTime());
        if (dk < todayKey && dk >= cutoffKey && prevRestSet.has(cursor.getDay())) {
          frozen.add(dk);
        }
        cursor.setDate(cursor.getDate() - 1);
        skipped += 1;
      }
      if (!days.has(cursorKeyInt())) canWalk = false;
    }

    if (canWalk) {
      let consecutiveRest = 0;
      let steps = 0;
      while (steps < 65) {
        const keyInt = cursorKeyInt();
        const dk = localDateKey(cursor.getTime());
        if (dk < cutoffKey) break;
        if (days.has(keyInt)) {
          consecutiveRest = 0;
        } else if (isPrevRest() && consecutiveRest < 7) {
          if (dk < todayKey && prevRestSet.has(cursor.getDay())) {
            frozen.add(dk);
          }
          consecutiveRest += 1;
        } else {
          break;
        }
        cursor.setDate(cursor.getDate() - 1);
        steps += 1;
      }
    }
  }

  return [...frozen].sort().slice(-60);
}

export function computeStreak(
  logs: ReviewLog[],
  now = new Date(),
  quizAttempts: ReadonlyArray<{ answeredAt: number }> = [],
  restDays: readonly number[] = [],
  restDayDates: readonly string[] = [],
): number {
  const days = new Set<number>();
  const scratch = new Date(0);
  for (const l of logs) days.add(localDayInt(l.reviewedAt, scratch));
  for (const a of quizAttempts) days.add(localDayInt(a.answeredAt, scratch));
  if (days.size === 0) return 0;

  const restSet = new Set(restDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6));
  if (restSet.size >= 7) restSet.clear();
  const frozenDateSet = new Set<number>();
  for (const dk of restDayDates) {
    const parsed = parseDateKeyToInt(dk);
    if (parsed !== null) frozenDateSet.add(parsed);
  }

  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const cursorKey = () =>
    cursor.getFullYear() * 10000 + (cursor.getMonth() + 1) * 100 + cursor.getDate();
  const isRestCursor = () => restSet.has(cursor.getDay()) || frozenDateSet.has(cursorKey());

  // Allow streak to continue if user hasn't studied today yet or just came back after chosen/frozen rest days.
  if (!days.has(cursorKey())) {
    cursor.setDate(cursor.getDate() - 1);
    let skipped = 0;
    while (!days.has(cursorKey()) && isRestCursor() && skipped < 7) {
      cursor.setDate(cursor.getDate() - 1);
      skipped += 1;
    }
    if (!days.has(cursorKey())) return 0;
  }

  let streak = 0;
  let consecutiveRest = 0;
  while (true) {
    const key = cursorKey();
    if (days.has(key)) {
      streak += 1;
      consecutiveRest = 0;
    } else if (isRestCursor() && consecutiveRest < 7) {
      consecutiveRest += 1;
    } else {
      break;
    }
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}
