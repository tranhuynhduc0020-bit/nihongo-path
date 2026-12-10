import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildCardFromReadingGloss,
  extractSentenceForWord,
  hasCardFrontReading,
} from './readingSave';
import { resolveBackAction } from './backNav';
import { resolveInitialTheme } from './theme';
import {
  SYNONYM_PACK_TOTAL,
  loadBuiltinQuestions,
  loadSynonymQuestions,
} from './quizBankLoader';
import { loadQuizSessionDraft, saveQuizSessionDraft } from './sync';
import {
  areAllCompoundsRevealed,
  toggleAllCompounds,
  toggleCompoundReveal,
} from './compoundRecall';
import { computeSwipeHint, resolveCardSwipe } from './swipeGesture';
import type { StudyCard } from './types';

describe('Reading 1-tap save to flashcard (readingSave)', () => {
  it('extracts clean Japanese sentence around word and strips ruby markup', () => {
    const passage =
      '市民図書館[しみんとしょかん]では来月[らいげつ]から開館時間[かいかんじかん]の延長[えんちょう]を実施[じっし]します。対象[たいしょう]は市内在住[しないざいじゅう]の利用者[りようしゃ]です。※受付[うけつけ]は19時[じ]まで。';
    expect(extractSentenceForWord(passage, '対象')).toBe('対象は市内在住の利用者です。');
    expect(extractSentenceForWord(passage, '延長')).toBe(
      '市民図書館では来月から開館時間の延長を実施します。',
    );
  });

  it('handles empty passages and fallback when word is absent cleanly', () => {
    expect(extractSentenceForWord('', '対象')).toBe('');
    expect(extractSentenceForWord('今日は良い天気です。明日も晴れ。', '存在しない')).toBe(
      '今日は良い天気です。',
    );
  });

  it('dedupes cards by front + reading, ignoring soft-deleted cards and allowing alternate readings', () => {
    const cards: Pick<StudyCard, 'front' | 'reading' | 'deletedAt'>[] = [
      { front: '認める', reading: 'みとめる' },
      { front: '対象', reading: 'たいしょう', deletedAt: 1700000000000 },
    ];
    expect(hasCardFrontReading(cards, '認める', 'みとめる')).toBe(true);
    expect(hasCardFrontReading(cards, '認める', 'したためる')).toBe(false);
    expect(hasCardFrontReading(cards, '対象', 'たいしょう')).toBe(false);
  });

  it('builds a prioritized FSRS StudyCard from a reading gloss item with context example', () => {
    const now = new Date('2026-12-09T06:00:00Z');
    const card = buildCardFromReadingGloss({
      gloss: {
        word: '対象',
        reading: 'たいしょう',
        hv: 'ĐỐI TƯỢNG',
        meaning: 'đối tượng áp dụng',
      },
      passage: '開館時間を延長[えんちょう]します。対象[たいしょう]は市内在住[しないざいじゅう]です。',
      level: 'N2',
      now,
    });

    expect(card.front).toBe('対象');
    expect(card.reading).toBe('たいしょう');
    expect(card.meaning).toBe('đối tượng áp dụng');
    expect(card.example).toBe('対象は市内在住です。');
    expect(card.notes).toContain('ĐỐI TƯỢNG');
    expect(card.level).toBe('N2');
    expect(card.priority).toBe(now.getTime());
    expect(card.fsrs.state).toBe(0);
  });

  it('falls back to Han-Viet as meaning when gloss has no dictionary meaning', () => {
    const card = buildCardFromReadingGloss({
      gloss: { word: '開館', reading: 'かいかん', hv: 'KHAI QUÁN', meaning: '' },
      passage: '開館[かいかん]は9時です。',
      level: 'N3',
    });
    expect(card.meaning).toBe('Hán Việt: KHAI QUÁN');
  });
});

describe('Android hardware Back priority resolver (backNav)', () => {
  it('closes gloss popover before modals, quiz, tab switch, or app exit', () => {
    expect(
      resolveBackAction({
        hasGlossPopover: true,
        hasOpenModal: true,
        hasActiveQuiz: true,
        tab: 'quiz',
      }),
    ).toBe('close-gloss');

    expect(
      resolveBackAction({
        hasGlossPopover: false,
        hasOpenModal: true,
        hasActiveQuiz: true,
        tab: 'quiz',
      }),
    ).toBe('close-modal');

    expect(
      resolveBackAction({
        hasGlossPopover: false,
        hasOpenModal: false,
        hasActiveQuiz: true,
        tab: 'quiz',
      }),
    ).toBe('exit-quiz-keep-draft');

    expect(
      resolveBackAction({
        hasGlossPopover: false,
        hasOpenModal: false,
        hasActiveQuiz: false,
        tab: 'cards',
      }),
    ).toBe('go-recall');

    expect(
      resolveBackAction({
        hasGlossPopover: false,
        hasOpenModal: false,
        hasActiveQuiz: false,
        tab: 'recall',
      }),
    ).toBe('confirm-exit');
  });
});

describe('Dark Mode theme resolution (theme)', () => {
  it('respects saved preference and falls back to OS preference', () => {
    expect(resolveInitialTheme('dark', false)).toBe('dark');
    expect(resolveInitialTheme('light', true)).toBe('light');
    expect(resolveInitialTheme(null, true)).toBe('dark');
    expect(resolveInitialTheme(null, false)).toBe('light');
    expect(resolveInitialTheme('invalid', true)).toBe('dark');
  });
});

describe('Lazy quiz bank loader (quizBankLoader)', () => {
  it('loads curated builtin questions lazily and caches the array', async () => {
    const first = await loadBuiltinQuestions();
    const second = await loadBuiltinQuestions();
    expect(first.length).toBe(1227);
    expect(second).toBe(first);
  });

  it('loads synonym bank lazily matching SYNONYM_PACK_TOTAL', async () => {
    const syns = await loadSynonymQuestions();
    expect(syns.length).toBe(SYNONYM_PACK_TOTAL);
  });
});

describe('Quiz session draft persistence (sync)', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
    });
  });

  it('saves, restores, and clears an unfinished quiz session draft', async () => {
    const draft = {
      title: 'Luyện đề N3',
      index: 3,
      finished: false,
      questions: [{ id: 'q1' }, { id: 'q2' }, { id: 'q3' }, { id: 'q4' }],
      answers: { q1: { selectedIndex: 1, responseMs: 3200 } },
    };
    await saveQuizSessionDraft(draft);
    const loaded = await loadQuizSessionDraft<typeof draft>();
    expect(loaded).toEqual(draft);

    await saveQuizSessionDraft(null);
    expect(await loadQuizSessionDraft()).toBeNull();
  });

  it('safely returns null for corrupt or already-finished drafts', async () => {
    store.set('nihongo-path:quiz-session:v1', '{not-valid-json');
    expect(await loadQuizSessionDraft()).toBeNull();

    await saveQuizSessionDraft({ finished: true, questions: [{ id: 'q1' }] });
    expect(await loadQuizSessionDraft()).toBeNull();
  });
});

describe('Kanji companion compound hidden-meaning recall (compoundRecall)', () => {
  it('starts hidden and toggles individual compound reveal cleanly without mutating input set', () => {
    const initial = new Set<string>();
    const afterReveal = toggleCompoundReveal(initial, 'c1');
    expect(initial.size).toBe(0);
    expect(afterReveal.has('c1')).toBe(true);

    const afterHide = toggleCompoundReveal(afterReveal, 'c1');
    expect(afterHide.has('c1')).toBe(false);
  });

  it('toggles reveal-all and hide-all accurately for a compound list', () => {
    const ids = ['c1', 'c2', 'c3'];
    expect(areAllCompoundsRevealed(new Set(), ids)).toBe(false);
    expect(areAllCompoundsRevealed(new Set(['c1']), ids)).toBe(false);
    expect(areAllCompoundsRevealed(new Set(), [])).toBe(false);

    const allOpen = toggleAllCompounds(new Set(['c1']), ids);
    expect(areAllCompoundsRevealed(allOpen, ids)).toBe(true);
    expect(allOpen.size).toBe(3);

    const allHidden = toggleAllCompounds(allOpen, ids);
    expect(allHidden.size).toBe(0);
    expect(areAllCompoundsRevealed(allHidden, ids)).toBe(false);
  });
});

describe('1-hand flashcard swipe gesture (swipeGesture)', () => {
  it('never triggers on unflipped cards, short drags, or vertical scrolls', () => {
    expect(resolveCardSwipe({ dx: 120, dy: 0, revealed: false })).toBeNull();
    expect(resolveCardSwipe({ dx: 45, dy: 0, revealed: true })).toBeNull();
    expect(resolveCardSwipe({ dx: 90, dy: 80, revealed: true })).toBeNull();
    expect(computeSwipeHint({ dx: 10, dy: 0, revealed: true })).toBeNull();
    expect(computeSwipeHint({ dx: 40, dy: 50, revealed: true })).toBeNull();
  });

  it('maps clean horizontal swipes on revealed cards to good (right) and again (left)', () => {
    expect(resolveCardSwipe({ dx: 92, dy: 12, revealed: true })).toBe('good');
    expect(resolveCardSwipe({ dx: -88, dy: -15, revealed: true })).toBe('again');

    const rightHint = computeSwipeHint({ dx: 50, dy: 5, revealed: true });
    expect(rightHint?.dir).toBe('good');
    expect(rightHint?.progress).toBeGreaterThan(0.5);

    const leftHint = computeSwipeHint({ dx: -80, dy: 0, revealed: true });
    expect(leftHint?.dir).toBe('again');
    expect(leftHint?.progress).toBe(1);
  });
});
