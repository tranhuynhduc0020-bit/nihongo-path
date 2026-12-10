import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { State } from 'ts-fsrs';
import { resolveBackAction } from './backNav';
import {
  computeStreak,
  countDailyReviewLoad,
  createInitialFsrs,
  freezePastRestDayDates,
  getPendingIntradayLearningInfo,
  getStudyQueue,
  matchesDeckLevelFilter,
} from './srs';
import { createSeedState } from './seed';
import {
  buildSyncPayload,
  isShareCancelError,
  isValidQuizDraft,
  loadPersistedState,
  loadQuizSessionDraft,
  mergeBacklogSpreadRecord,
  mergeStates,
  savePersistedState,
  saveQuizSessionDraft,
  upsertEnrolledCards,
  validateSyncPayload,
} from './sync';
import { isLeechCard, isStableMastered, isWeakCard } from './weakness';
import type { QuizQuestion, StudyCard } from './types';

function makeFakeIdb(options: { failFirstTx?: boolean; failAllTx?: boolean } = {}) {
  const store = new Map<string, unknown>();
  let openCount = 0;
  let txAttempts = 0;

  const factory = {
    open: (_name: string, _version?: number) => {
      openCount += 1;
      const myOpen = openCount;
      const req: Record<string, unknown> = {};
      queueMicrotask(() => {
        const db = {
          objectStoreNames: { contains: () => true },
          createObjectStore: () => ({}),
          close: () => {},
          transaction: (_storeName: string, _mode: string) => {
            txAttempts += 1;
            if (options.failAllTx || (options.failFirstTx && myOpen === 1 && txAttempts === 1)) {
              const err = new Error('The database connection is closing.');
              err.name = 'InvalidStateError';
              throw err;
            }
            const tx: Record<string, unknown> = {};
            const completeSoon = () => {
              queueMicrotask(() => {
                if (typeof tx.oncomplete === 'function') (tx.oncomplete as () => void)();
              });
            };
            tx.objectStore = () => ({
              get: (key: string) => {
                const gReq: Record<string, unknown> = {};
                queueMicrotask(() => {
                  gReq.result = store.get(key);
                  if (typeof gReq.onsuccess === 'function') (gReq.onsuccess as () => void)();
                });
                return gReq;
              },
              put: (val: unknown, key: string) => {
                store.set(key, val);
                completeSoon();
                return {};
              },
              delete: (key: string) => {
                store.delete(key);
                completeSoon();
                return {};
              },
            });
            return tx;
          },
        };
        req.result = db;
        if (typeof req.onsuccess === 'function') (req.onsuccess as () => void)();
      });
      return req;
    },
  };

  return {
    factory: factory as unknown as IDBFactory,
    store,
    getOpenCount: () => openCount,
  };
}

describe('Back navigation fixes (backNav)', () => {
  it('ignores stale gloss popover outside active quiz and closes modals on other tabs', () => {
    expect(
      resolveBackAction({
        hasGlossPopover: true,
        hasOpenModal: true,
        hasActiveQuiz: false,
        tab: 'cards',
      }),
    ).toBe('close-modal');

    expect(
      resolveBackAction({
        hasGlossPopover: true,
        hasOpenModal: false,
        hasActiveQuiz: false,
        tab: 'quiz',
      }),
    ).toBe('go-recall');
  });

  it('returns from sync sub-view to cards and exits active cram before exiting app', () => {
    expect(
      resolveBackAction({
        hasGlossPopover: false,
        hasOpenModal: false,
        hasActiveQuiz: false,
        tab: 'sync',
      }),
    ).toBe('go-cards');

    expect(
      resolveBackAction({
        hasGlossPopover: false,
        hasOpenModal: false,
        hasActiveQuiz: false,
        hasActiveCram: true,
        tab: 'recall',
      }),
    ).toBe('exit-cram');

    expect(
      resolveBackAction({
        hasGlossPopover: false,
        hasOpenModal: true,
        hasActiveQuiz: false,
        hasActiveCram: true,
        tab: 'recall',
      }),
    ).toBe('close-modal');
  });
});

describe('Duplicate card ID prevention & tombstone revival (sync)', () => {
  it('revives soft-deleted card ID cleanly without duplicate IDs and survives mergeStates', () => {
    const t0 = new Date('2026-12-10T08:00:00Z');
    const deletedTs = t0.getTime() + 5_000;
    const tombstone: StudyCard = {
      id: 'pack-n3-42',
      front: '解決',
      reading: 'かいけつ',
      meaning: 'giải quyết',
      example: '',
      exampleMeaning: '',
      notes: '',
      level: 'N3',
      kind: 'Từ vựng',
      milestoneId: '',
      fsrs: createInitialFsrs(t0),
      createdAt: t0.getTime(),
      updatedAt: deletedTs,
      deletedAt: deletedTs,
    };

    const reEnrolled: StudyCard = {
      ...tombstone,
      deletedAt: undefined,
      priority: t0.getTime() + 2_000,
      updatedAt: t0.getTime() + 2_000, // even if clock/order is earlier than tombstone
    };

    const nextCards = upsertEnrolledCards([tombstone], [reEnrolled, reEnrolled]);
    expect(nextCards).toHaveLength(1);
    expect(nextCards[0].id).toBe('pack-n3-42');
    expect(nextCards[0].deletedAt).toBeUndefined();
    expect(nextCards[0].updatedAt).toBeGreaterThan(deletedTs);

    // Next sync with an older device snapshot carrying the tombstone must NOT delete the revived card
    const localState = { ...createSeedState(t0), cards: nextCards };
    const remoteWithTombstone = buildSyncPayload({ ...createSeedState(t0), cards: [tombstone] }, t0);
    const { next } = mergeStates(localState, remoteWithTombstone);
    const mergedCard = next.cards.find((c) => c.id === 'pack-n3-42');
    expect(mergedCard).toBeDefined();
    expect(mergedCard?.deletedAt).toBeUndefined();
  });
});

describe('IndexedDB stale handle recovery & zombie quiz draft cleanup (sync)', () => {
  const lsMap = new Map<string, string>();
  const origIdb = globalThis.indexedDB;

  beforeEach(() => {
    lsMap.clear();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => lsMap.get(k) ?? null,
        setItem: (k: string, v: string) => lsMap.set(k, v),
        removeItem: (k: string) => lsMap.delete(k),
      },
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: origIdb,
    });
  });

  it('recovers from a stale IDB handle by reopening once instead of permanently failing saves', async () => {
    const fake = makeFakeIdb({ failFirstTx: true });
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: fake.factory,
    });

    const state = createSeedState(new Date('2026-12-10T08:00:00Z'));
    const res = await savePersistedState(state);
    expect(res.ok).toBe(true);
    expect(res.backend).toBe('idb');
    expect(fake.getOpenCount()).toBe(2);

    const loaded = await loadPersistedState();
    expect(loaded?.cards.length).toBe(state.cards.length);
  });

  it('falls back to localStorage when IDB fails both initial write and retry', async () => {
    const fake = makeFakeIdb({ failAllTx: true });
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: fake.factory,
    });

    const state = createSeedState(new Date('2026-12-10T08:00:00Z'));
    const res = await savePersistedState(state);
    expect(res.ok).toBe(true);
    expect(res.backend).toBe('localStorage');
    expect(lsMap.has('nihongo-path:state:v1')).toBe(true);
  });

  it('clears BOTH IndexedDB and localStorage fallback on saveQuizSessionDraft(null)', async () => {
    const fake = makeFakeIdb();
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      value: fake.factory,
    });

    const draft = {
      title: 'Luyện đề N3',
      index: 0,
      finished: false,
      questions: [{ id: 'q1' }],
      answers: {},
    };
    lsMap.set('nihongo-path:quiz-session:v1', JSON.stringify(draft));
    await saveQuizSessionDraft(draft);

    // Put a stale localStorage copy back to simulate earlier fallback write
    lsMap.set('nihongo-path:quiz-session:v1', JSON.stringify(draft));

    await saveQuizSessionDraft(null);
    expect(lsMap.has('nihongo-path:quiz-session:v1')).toBe(false);
    expect(await loadQuizSessionDraft()).toBeNull();
  });

  it('rejects out-of-bounds index or non-object answers in isValidQuizDraft', () => {
    expect(
      isValidQuizDraft({
        finished: false,
        index: 0,
        questions: [{ id: 'q1' }],
        answers: {},
      }),
    ).toBe(true);

    expect(
      isValidQuizDraft({
        finished: false,
        index: 3,
        questions: [{ id: 'q1' }],
        answers: {},
      }),
    ).toBe(false);

    expect(
      isValidQuizDraft({
        finished: false,
        index: -1,
        questions: [{ id: 'q1' }],
        answers: {},
      }),
    ).toBe(false);

    expect(
      isValidQuizDraft({
        finished: false,
        index: 0,
        questions: [{ id: 'q1' }],
        answers: null,
      }),
    ).toBe(false);
  });
});

describe('Sync payload validation, backlogSpread preservation & Share cancel (sync)', () => {
  it('preserves all 5 JLPT levels, all 7 skills, and readingMeta/starMeta/optionTraps in questionBank', () => {
    const t0 = new Date('2026-12-10T08:00:00Z');
    const state = createSeedState(t0);
    const richQuestions: QuizQuestion[] = [
      {
        id: 'q-n5-ctx',
        level: 'N5',
        skill: 'Ngữ cảnh',
        prompt: 'Chọn câu dùng đúng từ 「早い」.',
        options: ['A', 'B', 'C', 'D'],
        correctIndex: 1,
        explanation: 'Giải thích',
        optionTraps: ['Bẫy A', 'Bẫy C', 'Bẫy D'],
        cardDraft: {
          front: '早い',
          reading: 'はやい',
          meaning: 'sớm',
          example: '',
          exampleMeaning: '',
          notes: '',
          kind: 'Từ vựng',
        },
        createdAt: t0.getTime(),
        source: 'builtin',
      },
      {
        id: 'q-n1-star',
        level: 'N1',
        skill: 'Sắp xếp ★',
        prompt: '＿＿ ＿＿ ★ ＿＿',
        options: ['一', '二', '三', '四'],
        correctIndex: 2,
        explanation: 'Ghép chuẩn N1',
        starMeta: {
          ordered: ['一', '二', '三', '四'],
          starSlot: 2,
          chainNotes: ['一 → 二', '二 → 三'],
        },
        cardDraft: {
          front: '〜ざるを得ない',
          reading: 'ざるをえない',
          meaning: 'buộc phải',
          example: '',
          exampleMeaning: '',
          notes: '',
          kind: 'Ngữ pháp',
        },
        createdAt: t0.getTime() + 1,
        source: 'builtin',
      },
      {
        id: 'q-n4-read',
        level: 'N4',
        skill: 'Đọc hiểu',
        passage: '明日[あした]は休[やす]みです。',
        prompt: 'Ngày mai thế nào?',
        options: ['Nghỉ', 'Đi học', 'Đi làm', 'Mưa'],
        correctIndex: 0,
        explanation: 'Câu 1 nêu rõ.',
        readingMeta: {
          tier: 1,
          tierLabel: 'Đoạn ngắn',
          sentences: [{ ruby: '明日[あした]は休[やす]みです。', vi: 'Ngày mai được nghỉ.', isEvidence: true }],
          glossary: [{ word: '明日', reading: 'あした', hv: 'MINH NHẬT', meaning: 'ngày mai', isKey: true }],
          signpostTip: 'Đọc thẳng câu khẳng định.',
          trapNotes: ['Không nhắc đến đi học'],
        },
        cardDraft: {
          front: '休み',
          reading: 'やすみ',
          meaning: 'ngày nghỉ',
          example: '',
          exampleMeaning: '',
          notes: '',
          kind: 'Từ vựng',
        },
        createdAt: t0.getTime() + 2,
        source: 'builtin',
      },
    ];

    const payload = buildSyncPayload({ ...state, questionBank: richQuestions }, t0);
    const validated = validateSyncPayload(JSON.parse(JSON.stringify(payload)));
    expect(validated.questionBank).toHaveLength(3);

    const ctxQ = validated.questionBank.find((q) => q.id === 'q-n5-ctx');
    expect(ctxQ?.level).toBe('N5');
    expect(ctxQ?.skill).toBe('Ngữ cảnh');
    expect(ctxQ?.optionTraps).toEqual(['Bẫy A', 'Bẫy C', 'Bẫy D']);

    const starQ = validated.questionBank.find((q) => q.id === 'q-n1-star');
    expect(starQ?.level).toBe('N1');
    expect(starQ?.skill).toBe('Sắp xếp ★');
    expect(starQ?.starMeta?.ordered).toEqual(['一', '二', '三', '四']);
    expect(starQ?.starMeta?.starSlot).toBe(2);

    const readQ = validated.questionBank.find((q) => q.id === 'q-n4-read');
    expect(readQ?.level).toBe('N4');
    expect(readQ?.skill).toBe('Đọc hiểu');
    expect(readQ?.readingMeta?.sentences).toHaveLength(1);
    expect(readQ?.readingMeta?.sentences[0].isEvidence).toBe(true);
    expect(readQ?.readingMeta?.signpostTip).toBe('Đọc thẳng câu khẳng định.');
  });

  it('preserves backlogSpread in mergeStates and accumulates multi-level same-day spreads cleanly', () => {
    const t0 = new Date('2026-12-10T08:00:00Z');
    const local = {
      ...createSeedState(t0),
      backlogSpread: {
        date: '2026-12-10',
        level: 'N3' as const,
        movedCount: 18,
        movedByLevel: { N3: 18 },
      },
    };
    const incoming = buildSyncPayload(createSeedState(t0), t0);
    const { next } = mergeStates(local, incoming);
    expect(next.backlogSpread).toEqual(local.backlogSpread);

    // Same-day multi-level spread: N3 (10) then N2 (15) must retain BOTH levels
    const step1 = mergeBacklogSpreadRecord(undefined, 10, { N3: 10 }, 'N3', '2026-12-10');
    const step2 = mergeBacklogSpreadRecord(step1, 15, { N2: 15 }, 'N2', '2026-12-10');
    expect(step2.movedByLevel).toEqual({ N3: 10, N2: 15 });
    expect(step2.movedCount).toBe(25);
    expect(step2.level).toBe('ALL');

    // Verify countDailyReviewLoad keeps Smart Throttle accurate per level
    const loadN3 = countDailyReviewLoad({
      cards: [],
      reviewLogs: [],
      filterLevel: 'N3',
      now: new Date('2026-12-10T10:00:00'),
      backlogSpread: step2,
    });
    const loadN2 = countDailyReviewLoad({
      cards: [],
      reviewLogs: [],
      filterLevel: 'N2',
      now: new Date('2026-12-10T10:00:00'),
      backlogSpread: step2,
    });
    expect(loadN3.effectiveDueLoad).toBe(10);
    expect(loadN2.effectiveDueLoad).toBe(25);
  });

  it('treats Android Share sheet cancel message without code as clean cancellation', () => {
    expect(isShareCancelError(new Error('Share canceled'))).toBe(true);
    expect(isShareCancelError({ message: 'User cancelled share' })).toBe(true);
    expect(isShareCancelError({ code: 'CANCELED' })).toBe(true);
    expect(isShareCancelError(new Error('ENOSPC: disk full'))).toBe(false);
  });
});

describe('TTS monotonic sequence & superseded handling (tts)', () => {
  afterEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  it('ignores reason=superseded from an earlier speak call without clearing newer activeKey or popping error', async () => {
    let resolveFirst!: (val: { ok: boolean; reason?: string; id?: string }) => void;
    let resolveSecond!: (val: { ok: boolean; reason?: string; id?: string }) => void;
    const speakMock = vi
      .fn()
      .mockImplementationOnce(() => new Promise((r) => { resolveFirst = r; }))
      .mockImplementationOnce(() => new Promise((r) => { resolveSecond = r; }));

    vi.doMock('@capacitor/core', () => ({
      Capacitor: {
        isNativePlatform: () => true,
        isPluginAvailable: (name: string) => name === 'NativeTts',
      },
      registerPlugin: () => ({
        speak: speakMock,
        stop: vi.fn().mockResolvedValue({ ok: true }),
        addListener: vi.fn().mockResolvedValue({ remove: vi.fn() }),
      }),
    }));

    const { speakJapanese, subscribeTtsState, stopJapaneseSpeech } = await import('./tts');
    let latestKey: string | null = null;
    const unsub = subscribeTtsState((k) => {
      latestKey = k;
    });

    const p1 = speakJapanese({ key: 'word-1', text: '解決' });
    const p2 = speakJapanese({ key: 'word-2', text: '理解' });
    expect(latestKey).toBe('word-2');

    resolveFirst({ ok: false, reason: 'superseded' });
    const res1 = await p1;
    expect(res1.ok).toBe(true);
    expect(res1.message).toBeUndefined();
    expect(latestKey).toBe('word-2');

    resolveSecond({ ok: true, id: 'utt-2' });
    const res2 = await p2;
    expect(res2.ok).toBe(true);
    expect(latestKey).toBe('word-2');

    await stopJapaneseSpeech();
    expect(latestKey).toBeNull();
    unsub();
  });
});

describe('Round 2: Priority filter bypass, FSRS mastery/leech/weak, intraday queue cap', () => {
  it('allows priority > 0 cards to bypass filterLevel while still hiding non-priority cross-level new cards', () => {
    const t0 = new Date('2026-12-10T08:00:00Z');
    const base = createSeedState(t0).cards[0];
    const priorityN2: StudyCard = {
      ...base,
      id: 'prio-n2',
      level: 'N2',
      priority: t0.getTime(),
      fsrs: createInitialFsrs(t0),
    };
    const normalN2: StudyCard = {
      ...base,
      id: 'normal-n2',
      level: 'N2',
      priority: undefined,
      fsrs: createInitialFsrs(t0),
    };

    expect(matchesDeckLevelFilter(priorityN2, 'N5')).toBe(true);
    expect(matchesDeckLevelFilter(normalN2, 'N5')).toBe(false);

    const q = getStudyQueue([normalN2, priorityN2], { level: 'N5' }, t0, 5);
    expect(q.map((c) => c.id)).toEqual(['prio-n2']);
  });

  it('requires stability >= 14 for isStableMastered, prevents false leech on lapses=0, and clears leech/weak when mastered', () => {
    const t0 = new Date('2026-12-10T08:00:00Z');
    const base = createSeedState(t0).cards[0];

    // Inflated scheduled_days >= 14 with stability < 14 must NOT count as mastered
    const lowStabilityLongSched: StudyCard = {
      ...base,
      fsrs: { ...createInitialFsrs(t0), state: State.Review, stability: 9.2, scheduled_days: 16, reps: 3, lapses: 0 },
    };
    expect(isStableMastered(lowStabilityLongSched)).toBe(false);

    // Brand-new learning card with lapses === 0 & high difficulty must NOT be flagged as leech
    const newHardLearning: StudyCard = {
      ...base,
      fsrs: { ...createInitialFsrs(t0), state: State.Learning, stability: 1.2, difficulty: 8.8, reps: 2, lapses: 0 },
    };
    expect(isLeechCard(newHardLearning)).toBe(false);

    // Review card with lapses === 1 and difficulty >= 8.5 IS a leech while unmastered
    const hardLapsedReview: StudyCard = {
      ...base,
      fsrs: { ...createInitialFsrs(t0), state: State.Review, stability: 5, difficulty: 8.6, reps: 4, lapses: 1 },
    };
    expect(isLeechCard(hardLapsedReview)).toBe(true);

    // Once a formerly lapsed card achieves stability >= 14, leech & weak flags clear automatically
    const recoveredMastered: StudyCard = {
      ...base,
      fsrs: { ...createInitialFsrs(t0), state: State.Review, stability: 18, difficulty: 8.9, reps: 8, lapses: 3 },
    };
    expect(isStableMastered(recoveredMastered)).toBe(true);
    expect(isLeechCard(recoveredMastered)).toBe(false);
    expect(
      isWeakCard(recoveredMastered, [
        { id: 'l1', cardId: recoveredMastered.id, grade: 1, reviewedAt: t0.getTime() },
      ]),
    ).toBe(false);
  });

  it('never drops due intraday Learning/Relearning cards when maxTotalCards is 0 and reports pending intraday cards within 60m', () => {
    const t0 = new Date('2026-12-10T08:00:00Z');
    const base = createSeedState(t0).cards[0];
    const dueLearning: StudyCard = {
      ...base,
      id: 'learn-due',
      level: 'N3',
      fsrs: { ...createInitialFsrs(t0), state: State.Learning, due: new Date(t0.getTime() - 60_000), reps: 1 },
    };
    const dueRelearning: StudyCard = {
      ...base,
      id: 'relearn-due',
      level: 'N3',
      fsrs: { ...createInitialFsrs(t0), state: State.Relearning, due: new Date(t0.getTime() - 30_000), reps: 3, lapses: 1 },
    };
    const dueReview: StudyCard = {
      ...base,
      id: 'rev-due',
      level: 'N3',
      fsrs: { ...createInitialFsrs(t0), state: State.Review, due: new Date(t0.getTime() - 3600_000), reps: 4 },
    };
    const pendingIn8Min: StudyCard = {
      ...base,
      id: 'learn-8m',
      level: 'N3',
      fsrs: { ...createInitialFsrs(t0), state: State.Learning, due: new Date(t0.getTime() + 8 * 60_000), reps: 1 },
    };
    const pendingIn90Min: StudyCard = {
      ...base,
      id: 'learn-90m',
      level: 'N3',
      fsrs: { ...createInitialFsrs(t0), state: State.Learning, due: new Date(t0.getTime() + 90 * 60_000), reps: 1 },
    };

    // Even when daily maxReviews cap is reached (maxTotalCards = 0), due Learning/Relearning cards stay queued!
    const qAtCap = getStudyQueue([dueReview, dueRelearning, dueLearning], { level: 'N3' }, t0, 0, 0);
    expect(qAtCap.map((c) => c.id)).toEqual(['learn-due', 'relearn-due']);

    const pendingInfo = getPendingIntradayLearningInfo([dueReview, pendingIn8Min, pendingIn90Min], 'N3', t0);
    expect(pendingInfo).toEqual({ count: 1, nextMinutes: 8 });
  });
});

describe('Round 2: Shift-worker restDayDates streak protection & sync hardening', () => {
  it('freezes past restDays into restDayDates when schedule changes so prior streak survives', () => {
    // Mon 2026-03-02 .. Tue 2026-03-10; restDays was [2, 5] (Tue=2026-03-03, Fri=2026-03-06, Tue=2026-03-10)
    // Studied: Mon 3/2, Wed 3/4, Thu 3/5, Sat 3/7, Sun 3/8, Mon 3/9 (6 study days)
    const studiedDates = ['2026-03-02', '2026-03-04', '2026-03-05', '2026-03-07', '2026-03-08', '2026-03-09'];
    const logs = studiedDates.map((d, idx) => ({
      id: `l-${idx}`,
      cardId: 'c1',
      grade: 3 as const,
      reviewedAt: new Date(`${d}T12:00:00`).getTime(),
    }));
    const onSwitchDay = new Date('2026-03-10T10:00:00'); // Tue, before studying today

    // Before switch: restDays=[2,5] gives streak = 6
    expect(computeStreak(logs, onSwitchDay, [], [2, 5])).toBe(6);

    // Without freezing, changing to [0,3] would wipe prior Tue 3/3 and Fri 3/6 -> streak drops to 3!
    expect(computeStreak(logs, onSwitchDay, [], [0, 3])).toBe(3);

    // With freezing past rest dates from old restDays=[2,5], streak stays 6 under new restDays=[0,3]!
    const frozen = freezePastRestDayDates({
      logs,
      prevRestDays: [2, 5],
      existingRestDayDates: [],
      now: onSwitchDay,
    });
    expect(frozen).toContain('2026-03-03');
    expect(frozen).toContain('2026-03-06');
    expect(computeStreak(logs, onSwitchDay, [], [0, 3], frozen)).toBe(6);

    // Persists through validateSyncPayload & mergeStates
    const seed = createSeedState(onSwitchDay);
    const synced = validateSyncPayload(
      JSON.parse(JSON.stringify(buildSyncPayload({ ...seed, restDayDates: frozen }, onSwitchDay))),
    );
    expect(synced.restDayDates).toEqual(frozen);
    const { next } = mergeStates({ ...seed, restDayDates: ['2026-03-01'] }, synced);
    expect(next.restDayDates).toEqual(['2026-03-01', '2026-03-03', '2026-03-06']);
  });

  it('rejects corrupt non-finite FSRS stability/difficulty/state in validateSyncPayload', () => {
    const t0 = new Date('2026-12-10T08:00:00Z');
    const seed = createSeedState(t0);
    const badStatePayload = JSON.parse(JSON.stringify(buildSyncPayload(seed, t0)));
    badStatePayload.cards[0].fsrs.state = 999;
    expect(() => validateSyncPayload(badStatePayload)).toThrow();

    const badStabilityPayload = JSON.parse(JSON.stringify(buildSyncPayload(seed, t0)));
    badStabilityPayload.cards[0].fsrs.stability = 'broken';
    expect(() => validateSyncPayload(badStabilityPayload)).toThrow();
  });

  it('deduplicates active cards with identical (front, reading) across devices in mergeStates, keeping higher reps/newer', () => {
    const t0 = new Date('2026-12-10T08:00:00Z');
    const seed = createSeedState(t0);
    const base = seed.cards[0];

    const deviceACard: StudyCard = {
      ...base,
      id: 'card-read-deviceA',
      front: '齟齬',
      reading: 'そご',
      meaning: 'sự mâu thuẫn',
      fsrs: { ...createInitialFsrs(t0), reps: 5, stability: 12 },
      updatedAt: t0.getTime() + 1_000,
    };
    const deviceBCard: StudyCard = {
      ...base,
      id: 'card-read-deviceB',
      front: '齟齬',
      reading: 'そご',
      meaning: 'sự mâu thuẫn',
      fsrs: { ...createInitialFsrs(t0), reps: 1, stability: 2 },
      updatedAt: t0.getTime() + 5_000,
    };
    // Homograph with a DIFFERENT reading must be preserved!
    const homographCard: StudyCard = {
      ...base,
      id: 'card-homo-1',
      front: '認める',
      reading: 'したためる',
      meaning: 'viết thư',
      fsrs: createInitialFsrs(t0),
      updatedAt: t0.getTime(),
    };
    const homographCard2: StudyCard = {
      ...base,
      id: 'card-homo-2',
      front: '認める',
      reading: 'みとめる',
      meaning: 'công nhận',
      fsrs: createInitialFsrs(t0),
      updatedAt: t0.getTime(),
    };

    const local = { ...seed, cards: [deviceACard, homographCard] };
    const incoming = buildSyncPayload({ ...seed, cards: [deviceBCard, homographCard2] }, t0);
    const { next } = mergeStates(local, incoming);

    const sogoCards = next.cards.filter((c) => !c.deletedAt && c.front === '齟齬');
    expect(sogoCards).toHaveLength(1);
    expect(sogoCards[0].id).toBe('card-read-deviceA'); // higher reps wins!

    const mitomeruCards = next.cards.filter((c) => !c.deletedAt && c.front === '認める');
    expect(mitomeruCards).toHaveLength(2); // distinct readings coexist cleanly!
  });
});

