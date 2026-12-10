import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { parseAiAssessmentResponse } from './gemini';
import { hydrateFsrs } from './srs';
import type {
  AiAssessment,
  AppState,
  BacklogSpreadRecord,
  CardKind,
  DrillCard,
  JlptLevel,
  MergeSummary,
  Milestone,
  QuizAttempt,
  QuizLevel,
  QuizQuestion,
  ReadingGlossItem,
  ReadingMeta,
  ReadingSentence,
  RetentionPreset,
  ReviewLog,
  SkillArea,
  StarOrderMeta,
  StudyCard,
  StudyTrack,
  SyncPayload,
} from './types';

const STORAGE_KEY = 'nihongo-path:state:v1';
const QUIZ_DRAFT_KEY = 'nihongo-path:quiz-session:v1';
const IDB_NAME = 'nihongo-path';
const IDB_STORE = 'kv';

export interface PersistResult {
  ok: boolean;
  backend: 'idb' | 'localStorage';
  error?: string;
}

let cachedDbPromise: Promise<IDBDatabase | null> | null = null;
let cachedIdbFactory: IDBFactory | undefined;
let queuedState: AppState | null = null;
let activeWritePromise: Promise<PersistResult> | null = null;

function openStateDb(): Promise<IDBDatabase | null> {
  const factory = typeof globalThis !== 'undefined' ? globalThis.indexedDB : undefined;
  if (!factory) return Promise.resolve(null);
  if (cachedDbPromise && cachedIdbFactory === factory) return cachedDbPromise;

  cachedIdbFactory = factory;
  cachedDbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = factory.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          cachedDbPromise = null;
        };
        db.onclose = () => {
          cachedDbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        cachedDbPromise = null;
        resolve(null);
      };
    } catch {
      cachedDbPromise = null;
      resolve(null);
    }
  });
  return cachedDbPromise;
}

function idbGet(db: IDBDatabase, key: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('IDB read failed'));
    } catch (err) {
      reject(err);
    }
  });
}

function idbPut(db: IDBDatabase, key: string, value: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IDB write failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IDB write aborted'));
    } catch (err) {
      reject(err);
    }
  });
}

function idbDelete(db: IDBDatabase, key: string): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IDB delete failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IDB delete aborted'));
    } catch (err) {
      reject(err);
    }
  });
}

function resetStateDb(): void {
  const pending = cachedDbPromise;
  cachedDbPromise = null;
  if (pending) {
    void pending
      .then((db) => {
        try {
          db?.close();
        } catch {
          // ignore close error on already-dead handle
        }
      })
      .catch(() => {});
  }
}

async function withStateDb<T>(
  op: (db: IDBDatabase) => Promise<T>,
): Promise<{ ok: true; value: T } | { ok: false; error: unknown }> {
  const db = await openStateDb();
  if (!db) return { ok: false, error: new Error('IndexedDB unavailable') };
  try {
    return { ok: true, value: await op(db) };
  } catch (firstErr) {
    // WebView/Safari can drop an IDB connection in background without firing onclose; reopen once.
    resetStateDb();
    const freshDb = await openStateDb();
    if (freshDb) {
      try {
        return { ok: true, value: await op(freshDb) };
      } catch (retryErr) {
        resetStateDb();
        return { ok: false, error: retryErr };
      }
    }
    return { ok: false, error: firstErr };
  }
}

export function isValidQuizDraft(
  raw: unknown,
): raw is { finished: boolean; questions: unknown[]; index: number; answers: Record<string, unknown> } {
  if (!isObject(raw)) return false;
  if (raw.finished === true) return false;
  if (!Array.isArray(raw.questions) || raw.questions.length === 0) return false;
  if (
    typeof raw.index !== 'number' ||
    !Number.isInteger(raw.index) ||
    raw.index < 0 ||
    raw.index >= raw.questions.length
  ) {
    return false;
  }
  if (!isObject(raw.answers)) return false;
  const current = raw.questions[raw.index];
  return isObject(current) && typeof current.id === 'string';
}

/** Persist or clear an unfinished QuizSession draft so closing/backgrounding Android never loses progress. */
export async function saveQuizSessionDraft<T>(draft: T | null): Promise<void> {
  const clear = !draft || !isValidQuizDraft(draft);
  if (clear) {
    // Always remove BOTH IndexedDB and localStorage fallback copies so dismissed drafts never resurrect.
    try {
      localStorage.removeItem(QUIZ_DRAFT_KEY);
    } catch {
      // ignore
    }
    await withStateDb((db) => idbDelete(db, QUIZ_DRAFT_KEY));
    return;
  }

  const res = await withStateDb((db) => idbPut(db, QUIZ_DRAFT_KEY, draft));
  if (res.ok) {
    try {
      localStorage.removeItem(QUIZ_DRAFT_KEY);
    } catch {
      // ignore
    }
    return;
  }
  try {
    localStorage.setItem(QUIZ_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Ignore best-effort draft persistence failure.
  }
}

/** Restore an unfinished QuizSession draft safely (returns null if missing, finished, or corrupt). */
export async function loadQuizSessionDraft<T>(): Promise<T | null> {
  const res = await withStateDb((db) => idbGet(db, QUIZ_DRAFT_KEY));
  if (res.ok && isValidQuizDraft(res.value)) {
    return res.value as T;
  }
  try {
    const raw = localStorage.getItem(QUIZ_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return isValidQuizDraft(parsed) ? (parsed as T) : null;
  } catch {
    return null;
  }
}

function parseValidatedState(raw: unknown): AppState | null {
  if (!isObject(raw)) return null;
  try {
    const { exportedAt: _, ...state } = validateSyncPayload({
      ...raw,
      exportedAt: new Date().toISOString(),
    });
    return state;
  } catch {
    return null;
  }
}

export function loadLocalState(): AppState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return parseValidatedState(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveLocalState(state: AppState): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/** Load from IndexedDB first; migrate any legacy localStorage state cleanly without losing data. */
export async function loadPersistedState(): Promise<AppState | null> {
  const idbRes = await withStateDb((db) => idbGet(db, STORAGE_KEY));
  if (idbRes.ok) {
    const parsed = parseValidatedState(idbRes.value);
    if (parsed) return parsed;
  }

  const legacy = loadLocalState();
  if (legacy) {
    const migrated = await withStateDb((db) => idbPut(db, STORAGE_KEY, legacy));
    if (migrated.ok) {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Ignore cleanup failure; IDB already holds the authoritative copy.
      }
    }
  }
  return legacy;
}

async function writeOnce(state: AppState): Promise<PersistResult> {
  const idbRes = await withStateDb((db) => idbPut(db, STORAGE_KEY, state));
  if (idbRes.ok) {
    return { ok: true, backend: 'idb' };
  }

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return { ok: true, backend: 'localStorage' };
  } catch (err) {
    return {
      ok: false,
      backend: 'localStorage',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/** Single-flight async persistence so rapid card taps coalesce into the latest IndexedDB write. */
export function savePersistedState(state: AppState): Promise<PersistResult> {
  queuedState = state;
  if (activeWritePromise) return activeWritePromise;

  activeWritePromise = (async () => {
    let lastResult: PersistResult = { ok: true, backend: 'idb' };
    try {
      while (queuedState) {
        const next = queuedState;
        queuedState = null;
        lastResult = await writeOnce(next);
      }
      return lastResult;
    } finally {
      activeWritePromise = null;
    }
  })();
  return activeWritePromise;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function normalizeSkill(v: unknown): SkillArea {
  return v === 'Kanji' ||
    v === 'Từ vựng' ||
    v === 'Đồng nghĩa' ||
    v === 'Ngữ pháp' ||
    v === 'Ngữ cảnh' ||
    v === 'Sắp xếp ★' ||
    v === 'Đọc hiểu'
    ? v
    : 'Từ vựng';
}

function normalizeJlptLevel(v: unknown): JlptLevel {
  return v === 'N5' || v === 'N4' || v === 'N3' || v === 'N2' || v === 'N1' || v === 'Khác'
    ? v
    : 'N3';
}

function normalizeQuizLevel(v: unknown): QuizLevel {
  return v === 'N5' || v === 'N4' || v === 'N3' || v === 'N2' || v === 'N1' ? v : 'N3';
}

function normalizeStudyTrack(v: unknown): StudyTrack {
  return v === 'N5' || v === 'N4' || v === 'N3' || v === 'N2' || v === 'N1' ? v : 'N3';
}

function normalizeCardKind(v: unknown): CardKind {
  return v === 'Kanji' || v === 'Từ vựng' || v === 'Ngữ pháp' ? v : 'Từ vựng';
}

function validateReadingMeta(raw: unknown): ReadingMeta | undefined {
  if (!isObject(raw) || !Array.isArray(raw.sentences)) return undefined;
  const sentences: ReadingSentence[] = raw.sentences
    .filter((s): s is Record<string, unknown> => isObject(s) && typeof s.ruby === 'string' && typeof s.vi === 'string')
    .map((s) => ({
      ruby: s.ruby as string,
      vi: s.vi as string,
      ...(typeof s.isEvidence === 'boolean' ? { isEvidence: s.isEvidence } : {}),
      ...(typeof s.signpost === 'string' && s.signpost ? { signpost: s.signpost } : {}),
    }));
  if (sentences.length === 0) return undefined;
  const glossary: ReadingGlossItem[] = Array.isArray(raw.glossary)
    ? raw.glossary
        .filter((g): g is Record<string, unknown> => isObject(g) && typeof g.word === 'string')
        .map((g) => ({
          word: g.word as string,
          reading: typeof g.reading === 'string' ? g.reading : '',
          hv: typeof g.hv === 'string' ? g.hv : '',
          meaning: typeof g.meaning === 'string' ? g.meaning : '',
          ...(typeof g.isKey === 'boolean' ? { isKey: g.isKey } : {}),
        }))
    : [];
  const trapNotes = Array.isArray(raw.trapNotes)
    ? raw.trapNotes.filter((n): n is string => typeof n === 'string' && n.trim().length > 0)
    : [];
  const tier = raw.tier === 1 || raw.tier === 2 || raw.tier === 3 ? raw.tier : 1;
  return {
    tier,
    tierLabel: typeof raw.tierLabel === 'string' ? raw.tierLabel : '',
    sentences,
    glossary,
    signpostTip: typeof raw.signpostTip === 'string' ? raw.signpostTip : '',
    trapNotes,
  };
}

function validateStarMeta(raw: unknown): StarOrderMeta | undefined {
  if (!isObject(raw) || !Array.isArray(raw.ordered) || raw.ordered.length !== 4) return undefined;
  const ordered = raw.ordered.map((x) => String(x));
  const slot = Number(raw.starSlot);
  if (slot !== 0 && slot !== 1 && slot !== 2 && slot !== 3) return undefined;
  const chainNotes = Array.isArray(raw.chainNotes)
    ? raw.chainNotes.filter((n): n is string => typeof n === 'string' && n.trim().length > 0)
    : [];
  return {
    ordered: [ordered[0], ordered[1], ordered[2], ordered[3]],
    starSlot: slot,
    chainNotes,
  };
}

function validateQuizQuestion(q: unknown): QuizQuestion | null {
  if (!isObject(q) || typeof q.id !== 'string' || typeof q.prompt !== 'string') return null;
  if (!Array.isArray(q.options) || q.options.length !== 4) return null;
  const opts = q.options.map((o) => String(o).trim());
  if (opts.some((o) => !o)) return null;
  const idx = Number(q.correctIndex);
  if (idx !== 0 && idx !== 1 && idx !== 2 && idx !== 3) return null;

  const draft = isObject(q.cardDraft) ? q.cardDraft : {};
  const front = typeof draft.front === 'string' && draft.front.trim() ? draft.front.trim() : q.prompt.slice(0, 24);
  const meaning = typeof draft.meaning === 'string' && draft.meaning.trim() ? draft.meaning.trim() : opts[idx];
  const readingMeta = validateReadingMeta(q.readingMeta);
  const starMeta = validateStarMeta(q.starMeta);
  const optionTraps = Array.isArray(q.optionTraps)
    ? q.optionTraps.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    : undefined;

  return {
    id: q.id,
    level: normalizeQuizLevel(q.level),
    skill: normalizeSkill(q.skill),
    prompt: q.prompt.trim(),
    ...(typeof q.passage === 'string' && q.passage.trim() ? { passage: q.passage.trim() } : {}),
    ...(typeof q.sentenceReading === 'string' && q.sentenceReading.trim()
      ? { sentenceReading: q.sentenceReading.trim() }
      : {}),
    ...(typeof q.sentenceMeaning === 'string' && q.sentenceMeaning.trim()
      ? { sentenceMeaning: q.sentenceMeaning.trim() }
      : {}),
    ...(readingMeta ? { readingMeta } : {}),
    ...(optionTraps && optionTraps.length > 0 ? { optionTraps } : {}),
    ...(starMeta ? { starMeta } : {}),
    options: [opts[0], opts[1], opts[2], opts[3]],
    correctIndex: idx,
    explanation: typeof q.explanation === 'string' ? q.explanation.trim() : '',
    cardDraft: {
      front,
      reading: typeof draft.reading === 'string' ? draft.reading.trim() : '',
      meaning,
      example: typeof draft.example === 'string' ? draft.example.trim() : '',
      ...(typeof draft.exampleReading === 'string' && draft.exampleReading.trim()
        ? { exampleReading: draft.exampleReading.trim() }
        : {}),
      exampleMeaning: typeof draft.exampleMeaning === 'string' ? draft.exampleMeaning.trim() : '',
      notes: typeof draft.notes === 'string' ? draft.notes.trim() : '',
      kind: normalizeCardKind(draft.kind),
    },
    createdAt: typeof q.createdAt === 'number' ? q.createdAt : 0,
    source: q.source === 'builtin' ? 'builtin' : 'ai',
  };
}

/**
 * Insert or revive enrolled cards into `existing` while guaranteeing unique `id`s:
 * - Never creates duplicate IDs (which would let a trailing tombstone overwrite the active card during mergeStates).
 * - If an incoming card matches an existing soft-deleted tombstone by `id`, revives it cleanly with `updatedAt > tombstone.updatedAt`.
 */
export function upsertEnrolledCards(existing: StudyCard[], incoming: StudyCard[]): StudyCard[] {
  if (incoming.length === 0) return existing;

  const existingById = new Map<string, StudyCard>();
  const activeFrontKeys = new Set<string>();
  const activeBareFronts = new Set<string>();
  for (const c of existing) {
    existingById.set(c.id, c);
    if (!c.deletedAt) {
      const f = c.front.trim();
      const r = c.reading.trim();
      activeBareFronts.add(f);
      activeFrontKeys.add(`${f}|${r}`);
    }
  }

  const seenIncomingIds = new Set<string>();
  const revivedIds = new Set<string>();
  const toPrepend: StudyCard[] = [];

  for (const raw of incoming) {
    if (seenIncomingIds.has(raw.id)) continue;
    seenIncomingIds.add(raw.id);

    const existingCard = existingById.get(raw.id);
    if (existingCard && !existingCard.deletedAt) continue;

    const f = raw.front.trim();
    const r = raw.reading.trim();
    const isDupFront = r
      ? activeFrontKeys.has(`${f}|${r}`) || activeFrontKeys.has(`${f}|`)
      : activeBareFronts.has(f);
    if (isDupFront) continue;

    activeBareFronts.add(f);
    activeFrontKeys.add(`${f}|${r}`);

    if (existingCard && existingCard.deletedAt) {
      revivedIds.add(raw.id);
      const revived: StudyCard = {
        ...raw,
        updatedAt: Math.max(raw.updatedAt, existingCard.updatedAt + 1, existingCard.deletedAt + 1),
      };
      delete revived.deletedAt;
      toPrepend.push(revived);
    } else {
      const clean: StudyCard = { ...raw };
      delete clean.deletedAt;
      toPrepend.push(clean);
    }
  }

  if (toPrepend.length === 0) return existing;
  const kept = revivedIds.size > 0 ? existing.filter((c) => !revivedIds.has(c.id)) : existing;
  return [...toPrepend, ...kept];
}

/** Accumulate same-day backlog spreads across multiple level filters without dropping prior levels. */
export function mergeBacklogSpreadRecord(
  prevSpread: BacklogSpreadRecord | undefined,
  movedCount: number,
  movedByLevel: Partial<Record<JlptLevel, number>>,
  filterLevel: JlptLevel | 'ALL',
  today: string,
): BacklogSpreadRecord {
  const isSameDay = Boolean(prevSpread && prevSpread.date === today);
  const mergedByLevel: Partial<Record<JlptLevel, number>> = {
    ...(isSameDay ? prevSpread?.movedByLevel : undefined),
  };
  if (
    isSameDay &&
    prevSpread &&
    !prevSpread.movedByLevel &&
    prevSpread.level !== 'ALL' &&
    prevSpread.movedCount > 0
  ) {
    mergedByLevel[prevSpread.level] = (mergedByLevel[prevSpread.level] ?? 0) + prevSpread.movedCount;
  }
  for (const [lvl, cnt] of Object.entries(movedByLevel) as Array<[JlptLevel, number]>) {
    if (cnt > 0) mergedByLevel[lvl] = (mergedByLevel[lvl] ?? 0) + cnt;
  }
  const byLevelTotal = Object.values(mergedByLevel).reduce((sum, n) => sum + (n ?? 0), 0);
  const fallbackTotal = (isSameDay ? (prevSpread?.movedCount ?? 0) : 0) + movedCount;
  const nextTotal = Math.max(byLevelTotal, fallbackTotal);
  const nextLevel: JlptLevel | 'ALL' =
    isSameDay && prevSpread && prevSpread.level !== filterLevel ? 'ALL' : filterLevel;

  return {
    date: today,
    level: nextLevel,
    movedCount: nextTotal,
    movedByLevel: mergedByLevel,
  };
}

function mergeTwoBacklogSpreads(
  local: BacklogSpreadRecord | undefined,
  incoming: BacklogSpreadRecord | undefined,
): BacklogSpreadRecord | undefined {
  if (!local) return incoming;
  if (!incoming) return local;
  if (incoming.date > local.date) return incoming;
  if (local.date > incoming.date) return local;
  // Same day: merge per-level counts using max so neither device loses protection or double-counts.
  const mergedByLevel: Partial<Record<JlptLevel, number>> = { ...local.movedByLevel };
  if (incoming.movedByLevel) {
    for (const [lvl, cnt] of Object.entries(incoming.movedByLevel) as Array<[JlptLevel, number]>) {
      if (cnt > 0) mergedByLevel[lvl] = Math.max(mergedByLevel[lvl] ?? 0, cnt);
    }
  }
  const byLevelSum = Object.values(mergedByLevel).reduce((sum, n) => sum + (n ?? 0), 0);
  return {
    date: local.date,
    level: local.level === incoming.level ? local.level : 'ALL',
    movedCount: Math.max(local.movedCount, incoming.movedCount, byLevelSum),
    ...(Object.keys(mergedByLevel).length > 0 ? { movedByLevel: mergedByLevel } : {}),
  };
}

export function isShareCancelError(err: unknown): boolean {
  const code = isObject(err) && typeof err.code === 'string' ? err.code : '';
  if (code === 'CANCELED' || code === 'CANCELLED') return true;
  const msg =
    err instanceof Error
      ? err.message
      : isObject(err) && typeof err.message === 'string'
        ? err.message
        : String(err);
  return /cancel/i.test(msg);
}

/** Validate untrusted JSON at the file-import boundary before touching user state. */
export function validateSyncPayload(raw: unknown): SyncPayload {
  if (!isObject(raw)) throw new Error('File JSON không hợp lệ (không phải đối tượng).');
  if (raw.schemaVersion !== 1) {
    throw new Error(`Phiên bản file không được hỗ trợ: ${String(raw.schemaVersion)}`);
  }
  if (!Array.isArray(raw.milestones) || !Array.isArray(raw.cards) || !Array.isArray(raw.reviewLogs)) {
    throw new Error('File thiếu dữ liệu milestones, cards hoặc reviewLogs.');
  }

  const milestones: Milestone[] = raw.milestones.map((m, idx) => {
    if (!isObject(m) || typeof m.id !== 'string' || typeof m.title !== 'string') {
      throw new Error(`Chặng lộ trình ở vị trí ${idx} bị lỗi định dạng.`);
    }
    const tasks = Array.isArray(m.tasks)
      ? m.tasks
          .filter((t): t is Record<string, unknown> => isObject(t) && typeof t.id === 'string' && typeof t.text === 'string')
          .map((t) => ({ id: t.id as string, text: t.text as string, done: Boolean(t.done) }))
      : [];
    return {
      id: m.id,
      title: m.title,
      level: normalizeJlptLevel(m.level),
      description: typeof m.description === 'string' ? m.description : '',
      order: typeof m.order === 'number' ? m.order : idx,
      targetDate: typeof m.targetDate === 'string' ? m.targetDate : undefined,
      tasks,
      updatedAt: typeof m.updatedAt === 'number' ? m.updatedAt : 0,
      deletedAt: typeof m.deletedAt === 'number' ? m.deletedAt : undefined,
    };
  });

  const cards: StudyCard[] = raw.cards.map((c, idx) => {
    if (!isObject(c) || typeof c.id !== 'string' || typeof c.front !== 'string' || !isObject(c.fsrs)) {
      throw new Error(`Thẻ ở vị trí ${idx} bị lỗi định dạng.`);
    }
    const fsrsRaw = c.fsrs as unknown as Record<string, unknown>;
    if (Number.isNaN(new Date(fsrsRaw.due as string | number | Date).getTime())) {
      throw new Error(`Thẻ "${c.front}" có ngày đến hạn không hợp lệ.`);
    }
    const stateVal = fsrsRaw.state;
    const stabilityVal = fsrsRaw.stability;
    const difficultyVal = fsrsRaw.difficulty;
    if (
      typeof stateVal !== 'number' ||
      !Number.isInteger(stateVal) ||
      stateVal < 0 ||
      stateVal > 3 ||
      typeof stabilityVal !== 'number' ||
      !Number.isFinite(stabilityVal) ||
      stabilityVal < 0 ||
      typeof difficultyVal !== 'number' ||
      !Number.isFinite(difficultyVal) ||
      difficultyVal < 0
    ) {
      throw new Error(`Thẻ "${c.front}" có dữ liệu lịch ôn FSRS không hợp lệ.`);
    }
    const safeNonNeg = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
    const hydratedFsrs = hydrateFsrs({
      ...(fsrsRaw as unknown as StudyCard['fsrs']),
      state: stateVal,
      stability: stabilityVal,
      difficulty: difficultyVal,
      reps: Math.round(safeNonNeg(fsrsRaw.reps)),
      lapses: Math.round(safeNonNeg(fsrsRaw.lapses)),
      elapsed_days: safeNonNeg(fsrsRaw.elapsed_days),
      scheduled_days: safeNonNeg(fsrsRaw.scheduled_days),
    });
    return {
      id: c.id,
      front: c.front,
      reading: typeof c.reading === 'string' ? c.reading : '',
      meaning: typeof c.meaning === 'string' ? c.meaning : '',
      example: typeof c.example === 'string' ? c.example : '',
      ...(typeof c.exampleReading === 'string' && c.exampleReading ? { exampleReading: c.exampleReading } : {}),
      exampleMeaning: typeof c.exampleMeaning === 'string' ? c.exampleMeaning : '',
      notes: typeof c.notes === 'string' ? c.notes : '',
      level: normalizeJlptLevel(c.level),
      kind: c.kind === 'Từ vựng' || c.kind === 'Kanji' || c.kind === 'Ngữ pháp' ? c.kind : 'Từ vựng',
      milestoneId: typeof c.milestoneId === 'string' ? c.milestoneId : '',
      fsrs: hydratedFsrs,
      ...(typeof c.priority === 'number' && Number.isFinite(c.priority) ? { priority: c.priority } : {}),
      createdAt: typeof c.createdAt === 'number' ? c.createdAt : 0,
      updatedAt: typeof c.updatedAt === 'number' ? c.updatedAt : 0,
      deletedAt: typeof c.deletedAt === 'number' ? c.deletedAt : undefined,
    };
  });

  const reviewLogs: ReviewLog[] = raw.reviewLogs
    .filter(
      (l): l is Record<string, unknown> =>
        isObject(l) &&
        typeof l.id === 'string' &&
        typeof l.cardId === 'string' &&
        typeof l.reviewedAt === 'number' &&
        (l.grade === 1 || l.grade === 2 || l.grade === 3 || l.grade === 4),
    )
    .map((l) => ({
      id: l.id as string,
      cardId: l.cardId as string,
      grade: l.grade as ReviewLog['grade'],
      reviewedAt: l.reviewedAt as number,
      isFirstReview: typeof l.isFirstReview === 'boolean' ? l.isFirstReview : undefined,
    }));

  const questionBank: QuizQuestion[] = Array.isArray(raw.questionBank)
    ? raw.questionBank
        .map((q) => validateQuizQuestion(q))
        .filter((q): q is QuizQuestion => q !== null)
    : [];

  const quizAttempts: QuizAttempt[] = Array.isArray(raw.quizAttempts)
    ? raw.quizAttempts
        .filter(
          (a): a is Record<string, unknown> =>
            isObject(a) &&
            typeof a.id === 'string' &&
            typeof a.questionId === 'string' &&
            typeof a.correct === 'boolean' &&
            typeof a.answeredAt === 'number',
        )
        .map((a) => ({
          id: a.id as string,
          questionId: a.questionId as string,
          level: normalizeQuizLevel(a.level),
          skill: normalizeSkill(a.skill),
          correct: a.correct as boolean,
          selectedIndex: typeof a.selectedIndex === 'number' ? a.selectedIndex : 0,
          answeredAt: a.answeredAt as number,
          responseMs: typeof a.responseMs === 'number' && a.responseMs >= 0 ? a.responseMs : undefined,
          chosenOption: typeof a.chosenOption === 'string' ? a.chosenOption : undefined,
          correctOption: typeof a.correctOption === 'string' ? a.correctOption : undefined,
          itemFront: typeof a.itemFront === 'string' ? a.itemFront : undefined,
          isPlacement: typeof a.isPlacement === 'boolean' ? a.isPlacement : undefined,
        }))
    : [];

  const aiAssessments: AiAssessment[] = Array.isArray(raw.aiAssessments)
    ? raw.aiAssessments
        .map((item): AiAssessment | null => {
          if (!isObject(item) || typeof item.id !== 'string') return null;
          try {
            const parsed = parseAiAssessmentResponse(item);
            return {
              ...parsed,
              id: item.id,
              createdAt: typeof item.createdAt === 'number' ? item.createdAt : parsed.createdAt,
              appliedAt: typeof item.appliedAt === 'number' ? item.appliedAt : undefined,
            };
          } catch {
            return null;
          }
        })
        .filter((x): x is AiAssessment => x !== null)
    : [];

  const dailyGoal =
    typeof raw.dailyGoal === 'number' && raw.dailyGoal >= 1 && raw.dailyGoal <= 500
      ? Math.round(raw.dailyGoal)
      : 30;
  const newCardsPerDay =
    typeof raw.newCardsPerDay === 'number' && raw.newCardsPerDay >= 0 && raw.newCardsPerDay <= 200
      ? Math.round(raw.newCardsPerDay)
      : 20;
  const maxReviewsPerDay =
    typeof raw.maxReviewsPerDay === 'number' && raw.maxReviewsPerDay >= 0 && raw.maxReviewsPerDay <= 500
      ? Math.round(raw.maxReviewsPerDay)
      : 0;
  const retentionPreset: RetentionPreset | undefined =
    raw.retentionPreset === 'light' || raw.retentionPreset === 'balanced' || raw.retentionPreset === 'strict'
      ? raw.retentionPreset
      : undefined;
  const smartThrottleEnabled =
    typeof raw.smartThrottleEnabled === 'boolean' ? raw.smartThrottleEnabled : undefined;
  const restDays = Array.isArray(raw.restDays)
    ? [...new Set(raw.restDays.filter((d): d is number => typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6))].slice(0, 6)
    : undefined;
  const restDayDates = Array.isArray(raw.restDayDates)
    ? [
        ...new Set(
          raw.restDayDates.filter(
            (d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d),
          ),
        ),
      ]
        .sort()
        .slice(-60)
    : undefined;
  const dailyQuizGoal =
    typeof raw.dailyQuizGoal === 'number' && raw.dailyQuizGoal >= 5 && raw.dailyQuizGoal <= 200
      ? Math.round(raw.dailyQuizGoal)
      : 20;
  const studyTrack = normalizeStudyTrack(raw.studyTrack);
  const filterLevel: JlptLevel | 'ALL' | undefined =
    raw.filterLevel === 'ALL'
      ? 'ALL'
      : raw.filterLevel === 'N5' ||
          raw.filterLevel === 'N4' ||
          raw.filterLevel === 'N3' ||
          raw.filterLevel === 'N2' ||
          raw.filterLevel === 'N1' ||
          raw.filterLevel === 'Khác'
        ? raw.filterLevel
        : undefined;
  const backlogSpread: BacklogSpreadRecord | undefined =
    isObject(raw.backlogSpread) &&
    typeof raw.backlogSpread.date === 'string' &&
    typeof raw.backlogSpread.movedCount === 'number' &&
    raw.backlogSpread.movedCount > 0
      ? {
          date: raw.backlogSpread.date,
          level:
            raw.backlogSpread.level === 'ALL'
              ? 'ALL'
              : normalizeJlptLevel(raw.backlogSpread.level),
          movedCount: Math.round(raw.backlogSpread.movedCount),
          ...(isObject(raw.backlogSpread.movedByLevel)
            ? {
                movedByLevel: Object.fromEntries(
                  Object.entries(raw.backlogSpread.movedByLevel).filter(
                    ([k, v]) =>
                      ['N5', 'N4', 'N3', 'N2', 'N1', 'Khác'].includes(k) &&
                      typeof v === 'number' &&
                      v > 0,
                  ),
                ) as Partial<Record<JlptLevel, number>>,
              }
            : {}),
        }
      : undefined;
  const onboarded = typeof raw.onboarded === 'boolean' ? raw.onboarded : undefined;

  const drillCards: DrillCard[] = Array.isArray(raw.drillCards)
    ? raw.drillCards
        .filter(
          (d): d is Record<string, unknown> =>
            isObject(d) && typeof d.id === 'string' && typeof d.front === 'string' && typeof d.meaning === 'string',
        )
        .map((d) => ({
          id: d.id as string,
          front: (d.front as string).trim(),
          reading: typeof d.reading === 'string' ? d.reading : '',
          meaning: (d.meaning as string).trim(),
          example: typeof d.example === 'string' ? d.example : '',
          ...(typeof d.exampleReading === 'string' && d.exampleReading ? { exampleReading: d.exampleReading } : {}),
          exampleMeaning: typeof d.exampleMeaning === 'string' ? d.exampleMeaning : '',
          notes: typeof d.notes === 'string' ? d.notes : '',
          kind: d.kind === 'Kanji' || d.kind === 'Ngữ pháp' ? d.kind : 'Từ vựng',
          level: normalizeQuizLevel(d.level),
          skill: normalizeSkill(d.skill),
          addedAt: typeof d.addedAt === 'number' ? d.addedAt : 0,
        }))
    : [];

  return {
    schemaVersion: 1,
    dailyGoal,
    newCardsPerDay,
    maxReviewsPerDay,
    ...(retentionPreset ? { retentionPreset } : {}),
    ...(smartThrottleEnabled !== undefined ? { smartThrottleEnabled } : {}),
    ...(restDays ? { restDays } : {}),
    ...(restDayDates && restDayDates.length > 0 ? { restDayDates } : {}),
    dailyQuizGoal,
    studyTrack,
    ...(filterLevel ? { filterLevel } : {}),
    ...(backlogSpread ? { backlogSpread } : {}),
    onboarded,
    settingsUpdatedAt: typeof raw.settingsUpdatedAt === 'number' ? raw.settingsUpdatedAt : 0,
    milestones,
    cards,
    reviewLogs,
    questionBank,
    quizAttempts,
    aiAssessments,
    drillCards,
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : new Date().toISOString(),
  };
}

/** Merge two snapshots using last-write-wins per entity id + append-only log/attempt union. */
export function mergeStates(
  local: AppState,
  incoming: SyncPayload,
): { next: AppState; summary: MergeSummary } {
  const milestoneMap = new Map<string, Milestone>(local.milestones.map((m) => [m.id, m]));
  let milestonesAdded = 0;
  let milestonesUpdated = 0;

  for (const m of incoming.milestones) {
    const existing = milestoneMap.get(m.id);
    if (!existing) {
      milestoneMap.set(m.id, m);
      milestonesAdded += 1;
    } else if (m.updatedAt > existing.updatedAt) {
      milestoneMap.set(m.id, m);
      milestonesUpdated += 1;
    }
  }

  const cardMap = new Map<string, StudyCard>(local.cards.map((c) => [c.id, c]));
  let cardsAdded = 0;
  let cardsUpdated = 0;

  for (const c of incoming.cards) {
    const existing = cardMap.get(c.id);
    if (!existing) {
      cardMap.set(c.id, c);
      cardsAdded += 1;
    } else if (c.updatedAt > existing.updatedAt) {
      cardMap.set(c.id, c);
      cardsUpdated += 1;
    }
  }

  // Deduplicate active cards sharing identical (front, reading) created independently on different devices.
  const activeByKey = new Map<string, StudyCard>();
  const tombstones: StudyCard[] = [];
  for (const c of cardMap.values()) {
    if (c.deletedAt) {
      tombstones.push(c);
      continue;
    }
    const key = `${c.front.trim()}|${c.reading.trim()}`;
    const prev = activeByKey.get(key);
    if (!prev) {
      activeByKey.set(key, c);
    } else {
      const incomingBetter =
        c.fsrs.reps > prev.fsrs.reps ||
        (c.fsrs.reps === prev.fsrs.reps && c.fsrs.stability > prev.fsrs.stability) ||
        (c.fsrs.reps === prev.fsrs.reps &&
          c.fsrs.stability === prev.fsrs.stability &&
          c.updatedAt > prev.updatedAt);
      if (incomingBetter) activeByKey.set(key, c);
    }
  }
  const mergedCards = [...activeByKey.values(), ...tombstones];

  const logMap = new Map<string, ReviewLog>(local.reviewLogs.map((l) => [l.id, l]));
  let logsAdded = 0;
  for (const l of incoming.reviewLogs) {
    if (!logMap.has(l.id)) {
      logMap.set(l.id, l);
      logsAdded += 1;
    }
  }

  const questionMap = new Map<string, QuizQuestion>(local.questionBank.map((q) => [q.id, q]));
  let questionsAdded = 0;
  for (const q of incoming.questionBank) {
    if (!questionMap.has(q.id)) {
      questionMap.set(q.id, q);
      questionsAdded += 1;
    }
  }

  const attemptMap = new Map<string, QuizAttempt>(local.quizAttempts.map((a) => [a.id, a]));
  let attemptsAdded = 0;
  for (const a of incoming.quizAttempts) {
    if (!attemptMap.has(a.id)) {
      attemptMap.set(a.id, a);
      attemptsAdded += 1;
    }
  }

  const assessmentMap = new Map<string, AiAssessment>(local.aiAssessments.map((a) => [a.id, a]));
  let assessmentsAdded = 0;
  for (const a of incoming.aiAssessments) {
    const existing = assessmentMap.get(a.id);
    if (!existing) {
      assessmentMap.set(a.id, a);
      assessmentsAdded += 1;
    } else if ((a.appliedAt ?? 0) > (existing.appliedAt ?? 0)) {
      assessmentMap.set(a.id, a);
    }
  }

  const useIncomingSettings = incoming.settingsUpdatedAt > local.settingsUpdatedAt;

  const drillMap = new Map<string, DrillCard>((local.drillCards ?? []).map((d) => [d.front, d]));
  for (const d of incoming.drillCards ?? []) {
    if (!drillMap.has(d.front)) drillMap.set(d.front, d);
  }

  const mergedBacklogSpread = mergeTwoBacklogSpreads(local.backlogSpread, incoming.backlogSpread);
  const mergedRestDayDates = [
    ...new Set([...(local.restDayDates ?? []), ...(incoming.restDayDates ?? [])]),
  ]
    .sort()
    .slice(-60);

  return {
    next: {
      schemaVersion: 1,
      dailyGoal: useIncomingSettings ? incoming.dailyGoal : local.dailyGoal,
      newCardsPerDay: useIncomingSettings ? incoming.newCardsPerDay : local.newCardsPerDay,
      maxReviewsPerDay: useIncomingSettings
        ? (incoming.maxReviewsPerDay ?? 0)
        : (local.maxReviewsPerDay ?? 0),
      ...((useIncomingSettings
        ? incoming.retentionPreset ?? local.retentionPreset
        : local.retentionPreset ?? incoming.retentionPreset)
        ? {
            retentionPreset: useIncomingSettings
              ? (incoming.retentionPreset ?? local.retentionPreset)
              : (local.retentionPreset ?? incoming.retentionPreset),
          }
        : {}),
      ...((useIncomingSettings
        ? incoming.smartThrottleEnabled ?? local.smartThrottleEnabled
        : local.smartThrottleEnabled ?? incoming.smartThrottleEnabled) !== undefined
        ? {
            smartThrottleEnabled: useIncomingSettings
              ? (incoming.smartThrottleEnabled ?? local.smartThrottleEnabled)
              : (local.smartThrottleEnabled ?? incoming.smartThrottleEnabled),
          }
        : {}),
      ...((useIncomingSettings
        ? incoming.restDays ?? local.restDays
        : local.restDays ?? incoming.restDays)
        ? {
            restDays: useIncomingSettings
              ? (incoming.restDays ?? local.restDays)
              : (local.restDays ?? incoming.restDays),
          }
        : {}),
      ...(mergedRestDayDates.length > 0 ? { restDayDates: mergedRestDayDates } : {}),
      dailyQuizGoal: useIncomingSettings
        ? (incoming.dailyQuizGoal ?? 20)
        : (local.dailyQuizGoal ?? 20),
      studyTrack: useIncomingSettings
        ? (incoming.studyTrack ?? local.studyTrack ?? 'N3')
        : (local.studyTrack ?? incoming.studyTrack ?? 'N3'),
      ...(useIncomingSettings
        ? incoming.filterLevel
          ? { filterLevel: incoming.filterLevel }
          : local.filterLevel
            ? { filterLevel: local.filterLevel }
            : {}
        : local.filterLevel
          ? { filterLevel: local.filterLevel }
          : incoming.filterLevel
            ? { filterLevel: incoming.filterLevel }
            : {}),
      ...(mergedBacklogSpread ? { backlogSpread: mergedBacklogSpread } : {}),
      onboarded: Boolean(local.onboarded || incoming.onboarded),
      settingsUpdatedAt: Math.max(local.settingsUpdatedAt, incoming.settingsUpdatedAt),
      milestones: [...milestoneMap.values()].sort((a, b) => a.order - b.order),
      cards: mergedCards,
      reviewLogs: [...logMap.values()].sort((a, b) => a.reviewedAt - b.reviewedAt),
      questionBank: [...questionMap.values()].sort((a, b) => b.createdAt - a.createdAt),
      quizAttempts: [...attemptMap.values()].sort((a, b) => a.answeredAt - b.answeredAt),
      aiAssessments: [...assessmentMap.values()].sort((a, b) => b.createdAt - a.createdAt),
      drillCards: [...drillMap.values()].sort((a, b) => a.addedAt - b.addedAt),
    },
    summary: {
      milestonesAdded,
      milestonesUpdated,
      cardsAdded,
      cardsUpdated,
      logsAdded,
      questionsAdded,
      attemptsAdded,
      assessmentsAdded,
    },
  };
}

export function buildSyncPayload(state: AppState, now = new Date()): SyncPayload {
  return {
    ...state,
    exportedAt: now.toISOString(),
  };
}

export async function exportStateToFile(state: AppState): Promise<string | null> {
  const payload = buildSyncPayload(state);
  const json = JSON.stringify(payload, null, 2);
  const datePart = new Date().toISOString().slice(0, 10);
  const fileName = `nihongo-path-sync-${datePart}.json`;

  if (
    Capacitor.isNativePlatform() &&
    Capacitor.isPluginAvailable('Filesystem') &&
    Capacitor.isPluginAvailable('Share')
  ) {
    const written = await Filesystem.writeFile({
      path: fileName,
      data: json,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    try {
      await Share.share({
        title: 'Đồng bộ Nihongo Path',
        text: 'File đồng bộ lộ trình, điểm yếu và Flashcard tiếng Nhật (Nihongo Path)',
        url: written.uri,
        dialogTitle: 'Lưu hoặc gửi file đồng bộ sang PC',
      });
      return fileName;
    } catch (err) {
      // Capacitor Share rejects when user dismisses the native sheet; treat cancel cleanly.
      if (isShareCancelError(err)) return null;
      throw err;
    }
  }

  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  // On iOS Safari PWA, Web Share API lets users save straight to iCloud/Files or AirDrop cleanly
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof File === 'function') {
    try {
      const shareFile = new File([blob], fileName, { type: 'application/json' });
      if (!navigator.canShare || navigator.canShare({ files: [shareFile] })) {
        await navigator.share({
          title: 'Sao lưu Nihongo Path',
          files: [shareFile],
        });
        return fileName;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return null;
      // Fall through to standard anchor download
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return fileName;
}
