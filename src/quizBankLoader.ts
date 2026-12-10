import { createInitialFsrs } from './srs';
import type { QuizLevel, QuizQuestion, StudyCard } from './types';

/** Known count of curated synonym pairs in synonymBank.ts so Cards UI never eagerly bundles it. */
export const SYNONYM_PACK_TOTAL = 200;

/** Known count of curated N5–N1 grammar patterns (274 core + 30 long-term + 30 web-expanded). */
export const GRAMMAR_PACK_TOTAL = 334;

let builtinPromise: Promise<QuizQuestion[]> | null = null;
let synonymPromise: Promise<QuizQuestion[]> | null = null;
let grammarPromise: Promise<QuizQuestion[]> | null = null;

/** Lazily load and cache the 1,227 curated JLPT questions only when Luyện đề needs them. */
export function loadBuiltinQuestions(): Promise<QuizQuestion[]> {
  if (!builtinPromise) {
    builtinPromise = import('./quizBank')
      .then((m) => m.BUILTIN_QUESTIONS)
      .catch((err) => {
        builtinPromise = null;
        throw err;
      });
  }
  return builtinPromise;
}

/** Lazily load and cache the 200 curated 言い換え synonym pairs on demand. */
export function loadSynonymQuestions(): Promise<QuizQuestion[]> {
  if (!synonymPromise) {
    synonymPromise = import('./synonymBank')
      .then((m) => m.SYNONYM_QUESTIONS)
      .catch((err) => {
        synonymPromise = null;
        throw err;
      });
  }
  return synonymPromise;
}

/** Lazily load and cache all 334 curated N5–N1 grammar questions without bundling Reading/Synonym banks. */
export function loadGrammarQuestions(): Promise<QuizQuestion[]> {
  if (!grammarPromise) {
    grammarPromise = Promise.all([
      import('./grammarBank').then((m) => m.GRAMMAR_QUESTIONS),
      import('./longTermBank').then((m) => m.LONG_TERM_GRAMMAR_QUESTIONS),
      import('./webExpandedBank').then((m) => m.WEB_GRAMMAR_QUESTIONS),
    ])
      .then(([base, longTerm, web]) => [...base, ...longTerm, ...web])
      .catch((err) => {
        grammarPromise = null;
        throw err;
      });
  }
  return grammarPromise;
}

/** Build a track-prioritized batch of curated Grammar flashcards ready for upsertEnrolledCards. */
export function buildGrammarEnrollmentCards(params: {
  grammarQuestions: ReadonlyArray<QuizQuestion>;
  existingCards: ReadonlyArray<StudyCard>;
  baseLevel: QuizLevel;
  nextLevel: QuizLevel;
  count: number;
  now?: Date;
}): { addedCards: StudyCard[]; remaining: number } {
  const now = params.now ?? new Date();
  const ts = now.getTime();
  const activeFronts = new Set<string>();
  const activeIds = new Set<string>();
  for (const c of params.existingCards) {
    if (c.deletedAt) continue;
    activeFronts.add(c.front.trim());
    activeIds.add(c.id);
  }

  const trackRank = (lvl: QuizLevel) =>
    lvl === params.baseLevel ? 0 : lvl === params.nextLevel ? 1 : 2;
  const ordered = params.grammarQuestions
    .map((q, origIdx) => ({ q, origIdx, rank: trackRank(q.level) }))
    .sort((a, b) => a.rank - b.rank || a.origIdx - b.origIdx);

  const addedCards: StudyCard[] = [];
  let available = 0;

  ordered.forEach(({ q }, idx) => {
    const front = q.cardDraft.front.trim();
    const cardId = `card-gram-${q.id}`;
    if (!front || activeFronts.has(front) || activeIds.has(cardId)) return;
    available += 1;
    if (addedCards.length >= params.count) return;
    activeFronts.add(front);
    activeIds.add(cardId);
    addedCards.push({
      id: cardId,
      front,
      reading: q.cardDraft.reading,
      meaning: q.cardDraft.meaning,
      example: q.cardDraft.example,
      ...(q.sentenceReading?.trim() ? { exampleReading: q.sentenceReading.trim() } : {}),
      exampleMeaning: q.sentenceMeaning?.trim() || q.cardDraft.exampleMeaning,
      notes: q.cardDraft.notes,
      level: q.level,
      kind: 'Ngữ pháp',
      milestoneId: '',
      fsrs: createInitialFsrs(now),
      priority: ts - addedCards.length,
      createdAt: ts + idx,
      updatedAt: ts + idx,
    });
  });

  return {
    addedCards,
    remaining: Math.max(0, available - addedCards.length),
  };
}
