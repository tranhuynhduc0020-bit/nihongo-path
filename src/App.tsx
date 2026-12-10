import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { toHiragana } from 'wanakana';
import {
  buildOfflineVocabDict,
  type OfflineDictEntry,
} from './readingRuby';
import { speakJapanese, stopJapaneseSpeech, subscribeTtsState } from './tts';
import { createSeedState, mergeBuiltInStarterPack } from './seed';
import {
  buildGrammarEnrollmentCards,
  loadBuiltinQuestions,
  loadGrammarQuestions,
  loadSynonymQuestions,
} from './quizBankLoader';
import {
  buildCardFromReadingGloss,
  hasCardFrontReading,
} from './readingSave';
import { evaluateDoubleBackExit, resolveBackAction } from './backNav';
import { applyTheme, loadSavedTheme, saveTheme, type ThemeMode } from './theme';
import { syncNativeStatusBar } from './nativeUx';
import { computeSwipeHint, resolveCardSwipe, type SwipeOutcome } from './swipeGesture';
import { BottomNav, TopBar } from './components/TopBar';
import { LimitsPanel } from './components/LimitsPanel';
import { QuizActiveCard } from './components/QuizActiveCard';
import { QuizSummaryCard } from './components/QuizSummaryCard';
import { CardsView } from './components/CardsView';
import { KanjiCompoundPanel } from './components/KanjiCompoundPanel';
import {
  levelTagClass,
  primaryHanViet,
  type CardFormState,
  type QuizSession,
} from './uiHelpers';
import {
  buildTodayCramDeck,
  computeSmartNewCap,
  computeStreak,
  countDailyReviewLoad,
  countNewReviewsToday,
  countReviewsToday,
  createInitialFsrs,
  creditFlashcardFromQuiz,
  freezePastRestDayDates,
  getPendingIntradayLearningInfo,
  getStudyQueue,
  isNewCard,
  localDateKey,
  matchesDeckLevelFilter,
  previewIntervals,
  reviewCard,
  spreadOverdueBacklog,
} from './srs';
import {
  exportStateToFile,
  loadLocalState,
  loadPersistedState,
  loadQuizSessionDraft,
  mergeBacklogSpreadRecord,
  mergeStates,
  savePersistedState,
  saveQuizSessionDraft,
  upsertEnrolledCards,
  validateSyncPayload,
} from './sync';
import type {
  AppState,
  CardKind,
  DrillCard,
  JlptLevel,
  QuizAttempt,
  QuizLevel,
  QuizQuestion,
  ReadingGlossItem,
  RecallGrade,
  RetentionPreset,
  SkillArea,
  StudyCard,
  StudyTrack,
} from './types';
import {
  ALL_SKILLS,
  NEXT_TRACK,
  TRACK_PAIRS,
  buildLatestLogMap,
  computeLevelPromotion,
  computeReadinessSummary,
  computeSkillProfile,
  createDrillCardsFromMissed,
  getSlowThresholdMs,
  getWeakestSkill,
  isLeechCard,
  isStableMastered,
  isWeakCard,
  selectAdaptiveQuestions,
  selectPlacementQuestions,
} from './weakness';
import {
  buildAdaptiveOfflineQuizSession,
  computeNextAdaptiveLevel,
  generateOfflineVocabKanjiQuestions,
  type QuizLevelChoice,
} from './offlineQuizGen';
import {
  JLPT_PACKS,
  TOTAL_PACK_WORDS,
  enrollVocabBatch,
  loadVocabPack,
  parseBulkCsvCards,
  type CompactVocabRow,
  type PackLevel,
} from './vocabPacks';
import {
  createCardFromCompound,
  decomposeKanji,
  findRelatedCompounds,
  formatHanVietCompound,
  loadAllPacksForKanjiLookup,
  loadKanjiHvMap,
  type KanjiHvMap,
  type RelatedCompound,
} from './kanjiHv';

type Tab = 'recall' | 'drill' | 'quiz' | 'cards' | 'sync';
type QuizBatchCount = 5 | 10 | 15 | 20 | 30;

const IS_NATIVE = Capacitor.isNativePlatform();

function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

const TRACK_OPTIONS: Array<{ track: StudyTrack; label: string; desc: string }> = [
  { track: 'N5', label: 'N5 → N4', desc: 'Mới bắt đầu (đã biết Hiragana/Katakana)' },
  { track: 'N4', label: 'N4 → N3', desc: 'Sơ trung cấp (đã vững ngữ pháp nền N5)' },
  { track: 'N3', label: 'N3 → N2', desc: 'Trung cấp (đọc hiểu & đồng nghĩa thực chiến)' },
  { track: 'N2', label: 'N2 → N1', desc: 'Nâng cao (nghị luận & văn viết chuyên sâu)' },
  { track: 'N1', label: 'N1 thuần', desc: 'Đã có N2, chuyên sâu từ vựng, ★ và nghị luận JLPT N1' },
];

function formatTrackLabel(baseLvl: QuizLevel, nextLvl: QuizLevel): string {
  return baseLvl === nextLvl ? `${baseLvl} thuần` : `${baseLvl} → ${nextLvl}`;
}

const EMPTY_SKILL_PROFILE: ReturnType<typeof computeSkillProfile> = [];
const EMPTY_STRING_SET = new Set<string>();
const EMPTY_CARDS: StudyCard[] = [];
const EMPTY_VOCAB_DICT = new Map<string, OfflineDictEntry>();
const CARDS_PAGE_SIZE = 50;

function collectSrsDueFronts(cards: StudyCard[]): Set<string> {
  const horizon = Date.now() + 48 * 3600_000;
  const set = new Set<string>();
  for (const c of cards) {
    if (!isNewCard(c) && new Date(c.fsrs.due).getTime() <= horizon) {
      set.add(c.front.trim());
    }
  }
  return set;
}

export default function App() {
  const [state, setState] = useState<AppState>(() => {
    const saved = loadLocalState();
    return saved ? mergeBuiltInStarterPack(saved) : createSeedState();
  });
  const [hydrated, setHydrated] = useState(false);
  const [tab, setTab] = useState<Tab>('recall');
  const [theme, setTheme] = useState<ThemeMode>(() => loadSavedTheme());
  const [speechSlow, setSpeechSlow] = useState<boolean>(() => {
    try {
      return localStorage.getItem('np:speechSlow') === '1';
    } catch {
      return false;
    }
  });
  const speechSlowRef = useRef(speechSlow);
  speechSlowRef.current = speechSlow;
  const [swipeHint, setSwipeHint] = useState<{ dir: SwipeOutcome; progress: number } | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastSwipeHintRef = useRef<{ dir: SwipeOutcome; progress: number } | null>(null);
  const [clockMinute, setClockMinute] = useState(() => Math.floor(Date.now() / 60_000));
  const lastDateKeyRef = useRef(localDateKey(Date.now()));
  const [builtinQuestions, setBuiltinQuestions] = useState<QuizQuestion[]>([]);
  const [savedQuizDraft, setSavedQuizDraft] = useState<QuizSession | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ text: string; isError?: boolean } | null>(null);

  function toggleTheme() {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      saveTheme(next);
      return next;
    });
  }

  function toggleSpeechSpeed() {
    setSpeechSlow((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('np:speechSlow', next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  }

  useEffect(() => {
    applyTheme(theme);
    syncNativeStatusBar(theme);
  }, [theme]);

  // Recall state
  const [filterLevel, setFilterLevelState] = useState<JlptLevel | 'ALL'>(() => state.filterLevel ?? 'ALL');
  function setFilterLevel(next: JlptLevel | 'ALL') {
    setFilterLevelState(next);
    setState((prev) =>
      prev.filterLevel === next ? prev : { ...prev, filterLevel: next, settingsUpdatedAt: Date.now() },
    );
  }
  const [weakOnly, setWeakOnly] = useState(false);
  const [showLimitsPanel, setShowLimitsPanel] = useState(false);
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [quickAddMore, setQuickAddMore] = useState(false);
  const [quickForm, setQuickForm] = useState<{
    front: string;
    reading: string;
    meaning: string;
    example: string;
    exampleReading: string;
    exampleMeaning: string;
    notes: string;
    level: JlptLevel;
    kind: CardKind;
  }>({
    front: '',
    reading: '',
    meaning: '',
    example: '',
    exampleReading: '',
    exampleMeaning: '',
    notes: '',
    level: 'N3',
    kind: 'Từ vựng',
  });
  const [extraNewToday, setExtraNewToday] = useState(0);
  const [extraReviewsToday, setExtraReviewsToday] = useState(0);
  const [cramQueue, setCramQueue] = useState<StudyCard[]>([]);
  const [cramLabel, setCramLabel] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [showHvHint, setShowHvHint] = useState(false);
  const [selectedKanji, setSelectedKanji] = useState<string | null>(null);
  const [kanjiHvMap, setKanjiHvMap] = useState<KanjiHvMap>({});
  const [lookupPacks, setLookupPacks] = useState<Partial<Record<PackLevel, CompactVocabRow[]>>>({});
  const [loadingCompounds, setLoadingCompounds] = useState(false);

  // Vocab pack drawer & CSV import
  const [showPackDrawer, setShowPackDrawer] = useState(false);
  const [packBusy, setPackBusy] = useState<PackLevel | null>(null);
  const [synonymBusy, setSynonymBusy] = useState(false);
  const [grammarBusy, setGrammarBusy] = useState(false);
  const csvInputRef = useRef<HTMLInputElement>(null);

  // Quiz state (empty quizSkills = AUTO_WEAK; non-empty = multi-ticked skill filter)
  const [quizLevel, setQuizLevel] = useState<'ALL' | QuizLevel>('ALL');
  const [quizSkills, setQuizSkills] = useState<SkillArea[]>([]);
  const [quizCount, setQuizCountState] = useState<QuizBatchCount>(() => {
    try {
      const saved = Number(localStorage.getItem('np:quizCount'));
      if (saved === 5 || saved === 10 || saved === 15 || saved === 20 || saved === 30) return saved;
    } catch {
      // ignore storage failure
    }
    return 10;
  });
  function setQuizCount(next: QuizBatchCount) {
    setQuizCountState(next);
    try {
      localStorage.setItem('np:quizCount', String(next));
    } catch {
      // ignore storage failure
    }
  }
  const [showQuizGoalPanel, setShowQuizGoalPanel] = useState(false);
  const [showQuizOptions, setShowQuizOptions] = useState(false);
  const [showConfusions, setShowConfusions] = useState(false);
  const [quizSession, setQuizSession] = useState<QuizSession | null>(null);
  const [tappedGloss, setTappedGloss] = useState<ReadingGlossItem | null>(null);
  const [readingFuriganaOverride, setReadingFuriganaOverrideState] = useState<boolean | null>(() => {
    try {
      const saved = localStorage.getItem('np:readingFurigana');
      if (saved === '1') return true;
      if (saved === '0') return false;
    } catch {
      // ignore storage failure
    }
    return null;
  });
  function setReadingFuriganaOverride(next: boolean | null) {
    setReadingFuriganaOverrideState(next);
    try {
      if (next === null) localStorage.removeItem('np:readingFurigana');
      else localStorage.setItem('np:readingFurigana', next ? '1' : '0');
    } catch {
      // ignore storage failure
    }
  }
  const [audioReflexMode, setAudioReflexMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('np:audioReflex') === '1';
    } catch {
      return false;
    }
  });
  function toggleAudioReflexMode() {
    const next = !audioReflexMode;
    if (!next) void stopJapaneseSpeech();
    setAudioReflexMode(next);
    try {
      localStorage.setItem('np:audioReflex', next ? '1' : '0');
    } catch {
      // ignore storage failure
    }
  }
  const [showIosInstallTip, setShowIosInstallTip] = useState<boolean>(() => {
    if (IS_NATIVE || typeof window === 'undefined') return false;
    try {
      if (localStorage.getItem('np:iosInstallDismissed') === '1') return false;
      const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent);
      const isStandalone =
        window.matchMedia('(display-mode: standalone)').matches ||
        Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
      return isIos && !isStandalone;
    } catch {
      return false;
    }
  });
  const [lastReviewUndo, setLastReviewUndo] = useState<{
    prevCard: StudyCard;
    logId: string;
    front: string;
  } | null>(null);
  const [lastDrillUndo, setLastDrillUndo] = useState<DrillCard | null>(null);
  const [lastCreditedFront, setLastCreditedFront] = useState<string | null>(null);
  const hiddenAtRef = useRef<number | null>(null);
  const pausedMsRef = useRef(0);
  const tabRef = useRef<Tab>(tab);
  tabRef.current = tab;
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);

  // Card library form & filters
  const [cardSearch, setCardSearch] = useState('');
  const [cardFilterLevel, setCardFilterLevel] = useState<JlptLevel | 'ALL'>('ALL');
  const [visibleCardCount, setVisibleCardCount] = useState(CARDS_PAGE_SIZE);
  const [showCardForm, setShowCardForm] = useState(false);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [cardForm, setCardForm] = useState<CardFormState>({
    front: '',
    reading: '',
    meaning: '',
    example: '',
    exampleMeaning: '',
    notes: '',
    level: 'N3' as JlptLevel,
    kind: 'Từ vựng' as CardKind,
  });

  const mergeInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const latestStateRef = useRef(state);
  const lastPersistedRef = useRef<AppState | null>(null);
  const hydratedRef = useRef(false);
  const dirtyRef = useRef(false);
  const saveTimerRef = useRef<number | null>(null);

  function flushPersistedState() {
    if (!hydratedRef.current || !dirtyRef.current) return;
    const snapshot = latestStateRef.current;
    dirtyRef.current = false;
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    void savePersistedState(snapshot).then((res) => {
      if (res.ok) {
        lastPersistedRef.current = snapshot;
      } else {
        dirtyRef.current = true;
        setStatusMsg({
          text: 'Không thể lưu tiến trình vào bộ nhớ máy. Hãy vào Kho thẻ → Sao lưu JSON ngay!',
          isError: true,
        });
      }
    });
  }

  useEffect(() => {
    let alive = true;
    loadPersistedState()
      .then((persisted) => {
        if (!alive) return;
        if (persisted) {
          const merged = mergeBuiltInStarterPack(persisted);
          // Skip redundant IndexedDB write on boot when mergeBuiltInStarterPack made no changes.
          lastPersistedRef.current = merged === persisted ? merged : null;
          latestStateRef.current = merged;
          setState(merged);
          setFilterLevelState(merged.filterLevel ?? 'ALL');
        }
        hydratedRef.current = true;
        setHydrated(true);
        loadQuizSessionDraft<QuizSession>()
          .then((draft) => {
            if (alive && draft) setSavedQuizDraft(draft);
          })
          .catch(() => {});
      })
      .catch(() => {
        if (!alive) return;
        hydratedRef.current = true;
        setHydrated(true);
        loadQuizSessionDraft<QuizSession>()
          .then((draft) => {
            if (alive && draft) setSavedQuizDraft(draft);
          })
          .catch(() => {});
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    latestStateRef.current = state;
    if (!hydrated || state === lastPersistedRef.current) return;
    dirtyRef.current = true;
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      flushPersistedState();
    }, 150);
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [state, hydrated]);

  useEffect(() => {
    const flushNow = () => flushPersistedState();
    const onHidden = () => {
      if (document.hidden) flushPersistedState();
    };
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('pagehide', flushNow);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('pagehide', flushNow);
    };
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [tab]);

  useEffect(() => {
    loadKanjiHvMap()
      .then((map) => setKanjiHvMap(map))
      .catch(() => {});
  }, []);

  useEffect(() => subscribeTtsState(setSpeakingKey), []);

  function syncClockNow() {
    const nowMs = Date.now();
    const nextMin = Math.floor(nowMs / 60_000);
    setClockMinute((prev) => (prev === nextMin ? prev : nextMin));
    const todayKey = localDateKey(nowMs);
    if (todayKey !== lastDateKeyRef.current) {
      lastDateKeyRef.current = todayKey;
      setExtraNewToday(0);
      setExtraReviewsToday(0);
    }
  }

  function pauseQuizTimer() {
    if (hiddenAtRef.current === null) {
      hiddenAtRef.current = Date.now();
    }
  }

  function resumeQuizTimer() {
    if (hiddenAtRef.current !== null) {
      pausedMsRef.current += Math.max(0, Date.now() - hiddenAtRef.current);
      hiddenAtRef.current = null;
    }
  }

  // Pause quiz elapsed-time tracking, stop TTS on background/lock, and refresh midnight/due clock on resume.
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        pauseQuizTimer();
        void stopJapaneseSpeech();
      } else {
        if (tabRef.current === 'quiz') {
          resumeQuizTimer();
        }
        syncClockNow();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // Tick every 60s while on Ôn tập so 1–10m Again cards and midnight rollovers appear automatically.
  useEffect(() => {
    if (tab !== 'recall') return;
    const timer = window.setInterval(syncClockNow, 60_000);
    return () => window.clearInterval(timer);
  }, [tab]);

  const activeCards = useMemo(() => state.cards.filter((c) => !c.deletedAt), [state.cards]);
  const drillCards = state.drillCards ?? [];
  const studyTrack: StudyTrack = state.studyTrack ?? 'N3';
  const [baseLevel, nextLevel] = TRACK_PAIRS[studyTrack];
  const isSingleLevelTrack = baseLevel === nextLevel;
  const trackLabel = formatTrackLabel(baseLevel, nextLevel);
  const nextTrack = NEXT_TRACK[studyTrack];
  const needsOnboarding =
    !state.onboarded && state.reviewLogs.length === 0 && state.quizAttempts.length === 0;

  // Preload all 5 offline vocab packs once when viewing any Reading passage so tap-to-gloss shows real Vietnamese meanings.
  const activeQuizHasPassage = Boolean(
    quizSession && !quizSession.finished && quizSession.questions[quizSession.index]?.passage,
  );
  const offlineVocabDict = useMemo(
    () => (activeQuizHasPassage ? buildOfflineVocabDict(lookupPacks) : EMPTY_VOCAB_DICT),
    [activeQuizHasPassage, lookupPacks],
  );
  useEffect(() => {
    if (!activeQuizHasPassage || Object.keys(lookupPacks).length >= 5) return;
    let alive = true;
    loadAllPacksForKanjiLookup()
      .then((all) => {
        if (alive) setLookupPacks(all);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [activeQuizHasPassage, lookupPacks]);

  // On N5/N4/N3 tracks, preload base pack once so Flashcard example sentences show Hiragana aid.
  useEffect(() => {
    if ((studyTrack === 'N5' || studyTrack === 'N4' || studyTrack === 'N3') && !lookupPacks[studyTrack]) {
      loadVocabPack(studyTrack)
        .then((rows) => setLookupPacks((prev) => ({ ...prev, [studyTrack]: rows })))
        .catch(() => {});
    }
  }, [studyTrack, lookupPacks]);

  // Lazily preload the 1,227 curated JLPT questions only when the user visits Luyện đề.
  useEffect(() => {
    if (tab !== 'quiz' || builtinQuestions.length > 0) return;
    let alive = true;
    loadBuiltinQuestions()
      .then((qs) => {
        if (alive) setBuiltinQuestions(qs);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [tab, builtinQuestions.length]);

  // Persist unfinished quiz session drafts automatically to IndexedDB so closing/backgrounding Android never loses progress.
  useEffect(() => {
    if (!hydrated) return;
    if (quizSession && !quizSession.finished) {
      setSavedQuizDraft(quizSession);
      void saveQuizSessionDraft(quizSession);
    } else if (quizSession?.finished) {
      setSavedQuizDraft(null);
      void saveQuizSessionDraft(null);
    }
  }, [quizSession, hydrated]);

  // Exclude legacy AI-generated questions saved in old localStorage so offline quizzes stay verified & Kanji-clean.
  const buildMergedQuestionBank = (builtin: QuizQuestion[]) => {
    const map = new Map<string, QuizQuestion>(builtin.map((q) => [q.id, q]));
    for (const q of state.questionBank) {
      if (q.source !== 'ai') map.set(q.id, q);
    }
    return [...map.values()];
  };

  async function ensureQuestionBank(): Promise<QuizQuestion[]> {
    if (builtinQuestions.length > 0) return buildMergedQuestionBank(builtinQuestions);
    const loaded = await loadBuiltinQuestions();
    setBuiltinQuestions(loaded);
    return buildMergedQuestionBank(loaded);
  }

  // Native Android hardware Back button handling via @capacitor/app.
  const lastBackExitPressRef = useRef<number | null>(null);
  const backHandlerRef = useRef<() => void>(() => {});
  backHandlerRef.current = () => {
    const hasOpenModal =
      tab === 'recall'
        ? Boolean(selectedKanji || showQuickAdd || showLimitsPanel)
        : tab === 'drill'
          ? Boolean(selectedKanji)
          : tab === 'quiz'
            ? Boolean(!quizSession && (showQuizGoalPanel || showQuizOptions))
            : tab === 'cards'
              ? Boolean(showCardForm || showPackDrawer)
              : false;
    const action = resolveBackAction({
      hasGlossPopover: tab === 'quiz' && Boolean(quizSession && !quizSession.finished && tappedGloss),
      hasOpenModal,
      hasActiveQuiz: tab === 'quiz' && Boolean(quizSession),
      hasActiveCram: tab === 'recall' && isCramMode,
      isCardRevealed: tab === 'recall' && Boolean(currentCard) && revealed,
      tab,
    });
    if (action !== 'confirm-exit') {
      lastBackExitPressRef.current = null;
    }
    if (action === 'close-gloss') {
      setTappedGloss(null);
      return;
    }
    if (action === 'close-modal') {
      if (tab === 'recall' || tab === 'drill') {
        if (selectedKanji) setSelectedKanji(null);
        else if (showQuickAdd) setShowQuickAdd(false);
        else if (showLimitsPanel) setShowLimitsPanel(false);
      } else if (tab === 'cards') {
        if (showCardForm) {
          setShowCardForm(false);
          setEditingCardId(null);
        } else if (showPackDrawer) {
          setShowPackDrawer(false);
        }
      } else if (tab === 'quiz') {
        if (showQuizGoalPanel) setShowQuizGoalPanel(false);
        else if (showQuizOptions) setShowQuizOptions(false);
      }
      return;
    }
    if (action === 'exit-quiz-keep-draft') {
      stopJapaneseSpeech();
      setTappedGloss(null);
      if (quizSession && !quizSession.finished) {
        setSavedQuizDraft(quizSession);
        void saveQuizSessionDraft(quizSession);
        notify('Đã tạm dừng & lưu tiến độ bài luyện đề — bấm Tiếp tục để làm tiếp.');
      }
      setQuizSession(null);
      return;
    }
    if (action === 'exit-cram') {
      exitCramSession();
      return;
    }
    if (action === 'hide-answer') {
      stopJapaneseSpeech();
      setRevealed(false);
      setSelectedKanji(null);
      setSwipeHint(null);
      return;
    }
    if (action === 'go-cards') {
      switchTab('cards');
      return;
    }
    if (action === 'go-recall') {
      switchTab('recall');
      return;
    }
    if (action === 'confirm-exit') {
      const { shouldExit, nextLastPressAt } = evaluateDoubleBackExit(
        lastBackExitPressRef.current,
        Date.now(),
      );
      lastBackExitPressRef.current = nextLastPressAt;
      if (shouldExit) {
        void CapApp.minimizeApp();
      } else {
        notify('Bấm Back lần nữa để thoát ứng dụng');
      }
      return;
    }
    void CapApp.minimizeApp();
  };

  useEffect(() => {
    if (!IS_NATIVE) return;
    const handlePromise = CapApp.addListener('backButton', () => {
      backHandlerRef.current();
    });
    return () => {
      void handlePromise.then((h) => h.remove());
    };
  }, []);

  const isQuizTab = tab === 'quiz';
  const isCardsTab = tab === 'cards';
  const masteredCardsCount = useMemo(
    () => activeCards.reduce((n, c) => (isStableMastered(c) ? n + 1 : n), 0),
    [activeCards],
  );
  const trackLevels = useMemo(
    () => (baseLevel === nextLevel ? ([baseLevel] as const) : ([baseLevel, nextLevel] as const)),
    [baseLevel, nextLevel],
  );
  const skillProfile = useMemo(
    () =>
      isQuizTab
        ? computeSkillProfile(activeCards, state.reviewLogs, state.quizAttempts, trackLevels)
        : EMPTY_SKILL_PROFILE,
    [isQuizTab, activeCards, state.reviewLogs, state.quizAttempts, trackLevels],
  );
  const weakestSkill = useMemo(() => (isQuizTab ? getWeakestSkill(skillProfile) : null), [isQuizTab, skillProfile]);
  const readiness = useMemo(
    () =>
      isQuizTab
        ? computeReadinessSummary(activeCards, state.reviewLogs, state.quizAttempts, trackLevels)
        : null,
    [isQuizTab, activeCards, state.reviewLogs, state.quizAttempts, trackLevels],
  );
  const promotion = useMemo(
    () => (isQuizTab ? computeLevelPromotion(studyTrack, state.quizAttempts) : null),
    [isQuizTab, studyTrack, state.quizAttempts],
  );

  const latestLogMap = useMemo(() => buildLatestLogMap(state.reviewLogs), [state.reviewLogs]);
  const weakCards = useMemo(
    () => activeCards.filter((c) => isWeakCard(c, latestLogMap)),
    [activeCards, latestLogMap],
  );
  const deferredCardSearch = useDeferredValue(cardSearch);

  const reviewedToday = useMemo(() => {
    void clockMinute;
    return countReviewsToday(state.reviewLogs, new Date());
  }, [state.reviewLogs, clockMinute]);
  const newReviewedToday = useMemo(() => {
    void clockMinute;
    return countNewReviewsToday(state.reviewLogs, new Date());
  }, [state.reviewLogs, clockMinute]);
  const quizAnsweredToday = useMemo(() => {
    void clockMinute;
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const startTs = start.getTime();
    return state.quizAttempts.filter((a) => a.answeredAt >= startTs).length;
  }, [state.quizAttempts, clockMinute]);
  const dailyQuizGoal = state.dailyQuizGoal ?? 20;
  const quizGoalPct = Math.min(100, Math.round((quizAnsweredToday / Math.max(1, dailyQuizGoal)) * 100));
  const retentionPreset: RetentionPreset = state.retentionPreset ?? 'balanced';
  const smartThrottleEnabled = state.smartThrottleEnabled ?? true;
  const restDays = state.restDays ?? [];
  const restDayDates = state.restDayDates ?? [];
  const streak = useMemo(() => {
    void clockMinute;
    return computeStreak(state.reviewLogs, new Date(), state.quizAttempts, restDays, restDayDates);
  }, [state.reviewLogs, state.quizAttempts, restDays, restDayDates, clockMinute]);
  const { liveDueCount: dueReviewCount, effectiveDueLoad } = useMemo(() => {
    void clockMinute;
    return countDailyReviewLoad({
      cards: activeCards,
      reviewLogs: state.reviewLogs,
      filterLevel,
      now: new Date(),
      backlogSpread: state.backlogSpread,
    });
  }, [activeCards, state.reviewLogs, filterLevel, state.backlogSpread, clockMinute]);
  const hasPrioritizedNew = useMemo(
    () =>
      activeCards.some(
        (c) =>
          isNewCard(c) &&
          (c.priority ?? 0) > 0 &&
          matchesDeckLevelFilter(c, filterLevel),
      ),
    [activeCards, filterLevel],
  );
  const maxReviewsSetting = state.maxReviewsPerDay ?? 0;
  const smartNew = useMemo(
    () =>
      computeSmartNewCap({
        dueReviewCount: effectiveDueLoad,
        liveDueCount: dueReviewCount,
        configuredNewPerDay: state.newCardsPerDay,
        newReviewedToday,
        extraNewToday,
        hasPrioritizedNew,
        enabled: smartThrottleEnabled,
        maxReviewsPerDay: maxReviewsSetting,
      }),
    [
      effectiveDueLoad,
      dueReviewCount,
      state.newCardsPerDay,
      newReviewedToday,
      extraNewToday,
      hasPrioritizedNew,
      smartThrottleEnabled,
      maxReviewsSetting,
    ],
  );
  const seenQuestionIds = useMemo(
    () => (isQuizTab ? new Set(state.quizAttempts.map((a) => a.questionId)) : EMPTY_STRING_SET),
    [isQuizTab, state.quizAttempts],
  );
  const srsDueFronts = useMemo(
    () => (isQuizTab ? collectSrsDueFronts(activeCards) : EMPTY_STRING_SET),
    [isQuizTab, activeCards],
  );
  const remainingNewToday = smartNew.effectiveNewCap;
  const effectiveReviewCap = maxReviewsSetting > 0 ? maxReviewsSetting + extraReviewsToday : undefined;
  const remainingReviewsToday =
    effectiveReviewCap === undefined ? undefined : Math.max(0, effectiveReviewCap - reviewedToday);

  const queue = useMemo(() => {
    void clockMinute;
    const source = weakOnly ? weakCards : activeCards;
    return getStudyQueue(
      source,
      { level: filterLevel },
      new Date(),
      weakOnly ? undefined : remainingNewToday,
      weakOnly ? undefined : remainingReviewsToday,
    );
  }, [activeCards, weakCards, weakOnly, filterLevel, remainingNewToday, remainingReviewsToday, clockMinute]);

  const unseenTotal = useMemo(
    () =>
      activeCards.filter(
        (c) => isNewCard(c) && matchesDeckLevelFilter(c, filterLevel),
      ).length,
    [activeCards, filterLevel],
  );
  const pendingIntraday = useMemo(() => {
    void clockMinute;
    return getPendingIntradayLearningInfo(activeCards, filterLevel, new Date());
  }, [activeCards, filterLevel, clockMinute]);
  const totalDue = useMemo(() => {
    void clockMinute;
    return weakOnly
      ? getStudyQueue(
          activeCards,
          { level: filterLevel },
          new Date(),
          remainingNewToday,
          remainingReviewsToday,
        ).length
      : queue.length;
  }, [weakOnly, queue.length, activeCards, filterLevel, remainingNewToday, remainingReviewsToday, clockMinute]);
  const uncappedDueTotal = useMemo(() => {
    void clockMinute;
    return remainingReviewsToday === 0
      ? getStudyQueue(activeCards, { level: filterLevel }, new Date(), remainingNewToday).length
      : totalDue;
  }, [remainingReviewsToday, activeCards, filterLevel, remainingNewToday, totalDue, clockMinute]);
  const todayReviewedCards = useMemo(() => {
    void clockMinute;
    return buildTodayCramDeck(activeCards, state.reviewLogs, new Date());
  }, [activeCards, state.reviewLogs, clockMinute]);
  const isDrillTab = tab === 'drill';
  const isCramMode = !isDrillTab && cramQueue.length > 0;
  const activeDrillCard: DrillCard | null = isDrillTab ? (drillCards[0] ?? null) : null;
  const currentStudyCard: StudyCard | null = !isDrillTab
    ? isCramMode
      ? cramQueue[0]
      : (queue[0] ?? null)
    : null;
  const currentCard = isDrillTab ? activeDrillCard : currentStudyCard;
  const intervals = useMemo(() => {
    void clockMinute;
    return currentStudyCard && !isCramMode && !isDrillTab
      ? previewIntervals(currentStudyCard, new Date(), retentionPreset)
      : null;
  }, [currentStudyCard, isCramMode, isDrillTab, retentionPreset, clockMinute]);
  const currentKanjiParts = useMemo(
    () => (currentCard ? decomposeKanji(currentCard.front, kanjiHvMap) : []),
    [currentCard, kanjiHvMap],
  );
  const currentHvHint = useMemo(
    () => (currentCard ? formatHanVietCompound(currentCard.front, kanjiHvMap) : ''),
    [currentCard, kanjiHvMap],
  );
  const selectedKanjiInfo = useMemo(
    () => currentKanjiParts.find((k) => k.char === selectedKanji) ?? null,
    [currentKanjiParts, selectedKanji],
  );
  const relatedCompounds = useMemo(() => {
    if (!selectedKanji || !currentCard) return [];
    return findRelatedCompounds({
      kanjiChar: selectedKanji,
      excludeFront: currentCard.front,
      existingCards: state.cards,
      packsByLevel: lookupPacks,
      hvMap: kanjiHvMap,
      preferredLevel: baseLevel,
      limit: 6,
    });
  }, [selectedKanji, currentCard, state.cards, lookupPacks, kanjiHvMap, baseLevel]);
  const formKanjiHv = useMemo(
    () => formatHanVietCompound(decomposeKanji(cardForm.front, kanjiHvMap)),
    [cardForm.front, kanjiHvMap],
  );
  const quickKanjiHv = useMemo(
    () => formatHanVietCompound(decomposeKanji(quickForm.front, kanjiHvMap)),
    [quickForm.front, kanjiHvMap],
  );
  const quickSuggestions = useMemo(() => {
    const q = quickForm.front.trim();
    if (!showQuickAdd || !q) return [];
    const exact: Array<{ level: PackLevel; row: CompactVocabRow }> = [];
    const partial: Array<{ level: PackLevel; row: CompactVocabRow }> = [];
    const seen = new Set<string>();
    const levels: PackLevel[] = ['N5', 'N4', 'N3', 'N2', 'N1'];
    for (const lvl of levels) {
      const rows = lookupPacks[lvl];
      if (!rows) continue;
      for (const r of rows) {
        const front = r[1]?.trim() ?? '';
        const reading = r[2]?.trim() ?? '';
        if (!front || seen.has(`${front}|${reading}`)) continue;
        if (front === q || reading === q) {
          seen.add(`${front}|${reading}`);
          exact.push({ level: lvl, row: r });
        } else if (
          partial.length < 4 &&
          (front.startsWith(q) || (reading && reading.startsWith(q)))
        ) {
          seen.add(`${front}|${reading}`);
          partial.push({ level: lvl, row: r });
        }
        if (exact.length >= 4) break;
      }
    }
    return [...exact, ...partial].slice(0, 4);
  }, [showQuickAdd, quickForm.front, lookupPacks]);

  // Preload all 5 JLPT packs once when Quick-Add opens so 8,348-word offline auto-fill works instantly
  useEffect(() => {
    if (!showQuickAdd) return;
    const levels: PackLevel[] = ['N5', 'N4', 'N3', 'N2', 'N1'];
    const missing = levels.filter((lvl) => !lookupPacks[lvl]);
    if (missing.length === 0) return;
    let alive = true;
    Promise.all(missing.map((lvl) => loadVocabPack(lvl).then((rows) => [lvl, rows] as const)))
      .then((loaded) => {
        if (!alive) return;
        setLookupPacks((prev) => {
          const next = { ...prev };
          for (const [lvl, rows] of loaded) next[lvl] = rows;
          return next;
        });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [showQuickAdd, lookupPacks]);

  const currentExampleHira = useMemo(() => {
    if (!currentCard?.example || (studyTrack !== 'N5' && studyTrack !== 'N4' && studyTrack !== 'N3')) return '';
    if ('exampleReading' in currentCard && currentCard.exampleReading) return currentCard.exampleReading;
    const ex = currentCard.example.trim();
    const packRows = lookupPacks[currentCard.level as PackLevel] ?? lookupPacks[studyTrack];
    if (!packRows) return '';
    const match = packRows.find((r) => r[5]?.trim() === ex && r[7]);
    return match?.[7] ?? '';
  }, [currentCard, studyTrack, lookupPacks]);

  // Auto-dismiss non-error toast banners so they don't stay pinned across tabs
  useEffect(() => {
    if (!statusMsg || statusMsg.isError) return;
    const timer = window.setTimeout(() => setStatusMsg(null), 4500);
    return () => window.clearTimeout(timer);
  }, [statusMsg]);

  function notify(text: string, isError = false) {
    setStatusMsg({ text, isError });
  }

  async function handleSelectTrack(
    next: StudyTrack,
    opts?: { enrollStarter?: boolean; applyLevelFilter?: boolean },
  ) {
    const [bLvl, nLvl] = TRACK_PAIRS[next];
    setQuizLevel('ALL');
    setQuizSkills([]);
    if (opts?.applyLevelFilter) setFilterLevelState(bLvl);
    setState((prev) => ({
      ...prev,
      studyTrack: next,
      ...(opts?.applyLevelFilter ? { filterLevel: bLvl } : {}),
      onboarded: true,
      settingsUpdatedAt: Date.now(),
    }));

    if (opts?.enrollStarter) {
      const initialOwned = latestStateRef.current.cards.filter((c) => !c.deletedAt && c.level === bLvl).length;
      if (initialOwned < 30) {
        try {
          const entries = await loadVocabPack(bLvl);
          setLookupPacks((prev) => ({ ...prev, [bLvl]: entries }));
          const freshCards = latestStateRef.current.cards;
          const ownedAtLevel = freshCards.filter((c) => !c.deletedAt && c.level === bLvl).length;
          if (ownedAtLevel < 30) {
            const defaultMsId = JLPT_PACKS.find((p) => p.level === bLvl)?.defaultMilestoneId ?? '';
            const { addedCards } = enrollVocabBatch({
              level: bLvl,
              entries,
              existingCards: freshCards,
              count: 30 - ownedAtLevel,
              milestoneId: defaultMsId,
            });
            if (addedCards.length > 0) {
              setState((prev) => ({
                ...prev,
                studyTrack: next,
                ...(opts?.applyLevelFilter ? { filterLevel: bLvl } : {}),
                onboarded: true,
                cards: upsertEnrolledCards(prev.cards, addedCards),
                settingsUpdatedAt: Date.now(),
              }));
              notify(`Đã chuyển sang chặng ${formatTrackLabel(bLvl, nLvl)} và nạp +${addedCards.length} thẻ nền ${bLvl}.`);
              return;
            }
          }
        } catch {
          // fallback silently to track switch only
        }
      }
    }
    notify(`Đã chuyển sang chặng ${formatTrackLabel(bLvl, nLvl)}.`);
  }

  async function handleSpeak(key: string, text: string) {
    const res = await speakJapanese({ key, text, rate: speechSlow ? 0.78 : 0.96 });
    if (!res.ok && res.message) {
      notify(res.message, true);
    }
  }

  // --- Recall ---
  function resetCardView() {
    stopJapaneseSpeech();
    setRevealed(false);
    setShowHint(false);
    setShowHvHint(false);
    setSelectedKanji(null);
    setSwipeHint(null);
    swipeStartRef.current = null;
    lastSwipeHintRef.current = null;
  }

  function switchTab(next: Tab) {
    if (next !== tab) {
      if (tab === 'quiz') {
        pauseQuizTimer();
      } else if (next === 'quiz' && !document.hidden) {
        resumeQuizTimer();
      }
      resetCardView();
      setTappedGloss(null);
      setShowLimitsPanel(false);
      setShowQuickAdd(false);
      setShowQuizGoalPanel(false);
      setShowQuizOptions(false);
      if (next !== 'cards') {
        setShowPackDrawer(false);
        setShowCardForm(false);
        setEditingCardId(null);
      }
    }
    if (next === 'cards') setVisibleCardCount(CARDS_PAGE_SIZE);
    setTab(next);
  }

  function handleRate(grade: RecallGrade) {
    if (!currentStudyCard || isCramMode || isDrillTab) return;
    const prevSnapshot = currentStudyCard;
    const { card: updated, log } = reviewCard(currentStudyCard, grade, new Date(), retentionPreset);
    setLastReviewUndo({ prevCard: prevSnapshot, logId: log.id, front: prevSnapshot.front });
    setState((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => (c.id === updated.id ? updated : c)),
      reviewLogs: [...prev.reviewLogs, log],
    }));
    resetCardView();
  }

  function handleUndoLastReview() {
    if (!lastReviewUndo) return;
    const { prevCard, logId, front } = lastReviewUndo;
    setState((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => (c.id === prevCard.id ? prevCard : c)),
      reviewLogs: prev.reviewLogs.filter((l) => l.id !== logId),
    }));
    setLastReviewUndo(null);
    resetCardView();
    notify(`Đã hoàn tác chấm thẻ "${front}".`);
  }

  function handleSpreadBacklog() {
    const now = new Date();
    const { cards: nextCards, movedCount, movedByLevel } = spreadOverdueBacklog(
      state.cards,
      5,
      15,
      now,
      filterLevel,
      restDays,
    );
    if (movedCount === 0) {
      return notify('Hiện không có thẻ quá hạn cần rải.');
    }
    const today = localDateKey(now.getTime());
    setState((prev) => ({
      ...prev,
      cards: nextCards,
      backlogSpread: mergeBacklogSpreadRecord(
        prev.backlogSpread,
        movedCount,
        movedByLevel,
        filterLevel,
        today,
      ),
    }));
    resetCardView();
    notify(`Đã rải đều ${movedCount} thẻ quá hạn sang 5 ngày tới (giữ 15 thẻ dễ nhớ nhất + phanh thẻ mới hôm nay).`);
  }

  function handleDrillAction(mastered: boolean) {
    if (!activeDrillCard) return;
    setLastDrillUndo(mastered ? activeDrillCard : null);
    setState((prev) => {
      const list = prev.drillCards ?? [];
      const [head, ...rest] = list;
      if (!head) return prev;
      const next = mastered ? rest : [...rest, head];
      return { ...prev, drillCards: next };
    });
    resetCardView();
  }

  function handleUndoDrillMastered() {
    if (!lastDrillUndo) return;
    const restored = lastDrillUndo;
    setState((prev) => {
      const list = prev.drillCards ?? [];
      if (list.some((d) => d.front === restored.front)) return prev;
      return { ...prev, drillCards: [restored, ...list] };
    });
    setLastDrillUndo(null);
    resetCardView();
    notify(`Đã khôi phục "${restored.front}" vào Hộp câu sai.`);
  }

  function saveDrillCardToDeck(drill: DrillCard) {
    const front = drill.front.trim();
    if (!front) return;
    if (activeCards.some((c) => c.front.trim() === front)) {
      return notify(`"${front}" đã có sẵn trong Kho thẻ FSRS.`);
    }
    const now = new Date();
    const ts = now.getTime();
    const created: StudyCard = {
      id: newId('card'),
      front,
      reading: drill.reading,
      meaning: drill.meaning,
      example: drill.example,
      ...(drill.exampleReading?.trim() ? { exampleReading: drill.exampleReading.trim() } : {}),
      exampleMeaning: drill.exampleMeaning,
      notes: drill.notes,
      level: drill.level,
      kind: drill.kind,
      milestoneId: '',
      fsrs: createInitialFsrs(now),
      priority: ts,
      createdAt: ts,
      updatedAt: ts,
    };
    setState((prev) => ({ ...prev, cards: upsertEnrolledCards(prev.cards, [created]) }));
    notify(`Đã lưu "${front}" vào Kho thẻ FSRS (ưu tiên học trước).`);
  }

  function startCramSession(cardsToPractice: StudyCard[], label: string) {
    if (cardsToPractice.length === 0) {
      return notify('Chưa có thẻ để ôn tập lại.');
    }
    setCramQueue(cardsToPractice);
    setCramLabel(label);
    resetCardView();
  }

  function handleCramAction(remembered: boolean) {
    if (!isCramMode) return;
    const [head, ...rest] = cramQueue;
    if (!head) return;
    const next = remembered ? rest : [...rest, head];
    setCramQueue(next);
    if (next.length === 0) {
      notify(`Đã hoàn thành phiên ôn tập lại (${cramLabel || 'hôm nay'})!`);
    }
    resetCardView();
  }

  function exitCramSession() {
    setCramQueue([]);
    setCramLabel('');
    resetCardView();
  }

  async function handleSelectKanjiChip(char: string) {
    if (selectedKanji === char) {
      setSelectedKanji(null);
      return;
    }
    setSelectedKanji(char);
    if (Object.keys(lookupPacks).length < 5) {
      setLoadingCompounds(true);
      try {
        const packs = await loadAllPacksForKanjiLookup();
        setLookupPacks(packs);
      } catch {
        // fallback gracefully if pack load fails
      } finally {
        setLoadingCompounds(false);
      }
    }
  }

  function handleEnrollCompound(compound: RelatedCompound) {
    const now = Date.now();
    const created: StudyCard = { ...createCardFromCompound(compound, ''), priority: now };
    setState((prev) => {
      const nextCards = upsertEnrolledCards(prev.cards, [created]);
      return nextCards === prev.cards ? prev : { ...prev, cards: nextCards };
    });
    notify(`Đã thêm "${compound.front}" (${compound.hvCompound}) lên đầu hàng chờ ưu tiên.`);
  }

  function applyQuickSuggestion(lvl: PackLevel, row: CompactVocabRow) {
    const [, front, reading, meaning, hanViet, exampleJa, exampleVi, exampleHira] = row;
    setQuickForm({
      front: front.trim(),
      reading: reading.trim(),
      meaning: meaning.trim(),
      example: exampleJa?.trim() ?? '',
      exampleReading: exampleHira?.trim() ?? '',
      exampleMeaning: exampleVi?.trim() ?? '',
      notes: hanViet ? `Hán Việt: ${hanViet}` : '',
      level: lvl,
      kind: 'Từ vựng',
    });
  }

  function handleQuickAddCard() {
    const front = quickForm.front.trim();
    const meaning = quickForm.meaning.trim();
    if (!front || !meaning) {
      return notify('Cần nhập Từ tiếng Nhật và Nghĩa tiếng Việt.', true);
    }
    const now = Date.now();
    const existing = activeCards.find((c) => c.front.trim() === front);
    if (existing) {
      if (isNewCard(existing)) {
        setState((prev) => ({
          ...prev,
          cards: prev.cards.map((c) => (c.id === existing.id ? { ...c, priority: now, updatedAt: now } : c)),
        }));
        if (filterLevel !== 'ALL' && filterLevel !== existing.level) {
          setFilterLevel('ALL');
        }
        setShowQuickAdd(false);
        resetCardView();
        return notify(`"${front}" đã có sẵn — đã đẩy lên vị trí ưu tiên số 1!`);
      }
      return notify(`"${front}" đã có và đang được ôn trong Kho thẻ FSRS.`);
    }

    const created: StudyCard = {
      id: newId('card'),
      front,
      reading: quickForm.reading.trim(),
      meaning,
      example: quickForm.example.trim(),
      ...(quickForm.exampleReading.trim() ? { exampleReading: quickForm.exampleReading.trim() } : {}),
      exampleMeaning: quickForm.exampleMeaning.trim(),
      notes: quickForm.notes.trim() || (quickKanjiHv ? `Hán Việt: ${quickKanjiHv}` : ''),
      level: quickForm.level,
      kind: quickForm.kind,
      milestoneId: '',
      fsrs: createInitialFsrs(new Date(now)),
      priority: now,
      createdAt: now,
      updatedAt: now,
    };

    setState((prev) => ({ ...prev, cards: [created, ...prev.cards] }));
    setQuickForm({
      front: '',
      reading: '',
      meaning: '',
      example: '',
      exampleReading: '',
      exampleMeaning: '',
      notes: '',
      level: baseLevel,
      kind: 'Từ vựng',
    });
    setQuickAddMore(false);
    setShowQuickAdd(false);
    if (filterLevel !== 'ALL' && filterLevel !== created.level) {
      setFilterLevel('ALL');
    }
    resetCardView();
    if (remainingNewToday > 0) {
      notify(`Đã thêm "${front}" lên đầu hàng chờ hôm nay (thẻ cuối tự lùi sang ngày mai).`);
    } else {
      notify(`Đã thêm "${front}" vào vị trí ưu tiên #1 cho ngày mai (hôm nay đã đủ định mức — bấm "Học thêm" nếu muốn học ngay).`);
    }
  }

  const rateHandlerRef = useRef(handleRate);
  rateHandlerRef.current = handleRate;
  const cramHandlerRef = useRef(handleCramAction);
  cramHandlerRef.current = handleCramAction;
  const drillHandlerRef = useRef(handleDrillAction);
  drillHandlerRef.current = handleDrillAction;
  const activeCardId = currentCard?.id ?? null;

  useEffect(() => {
    if (!audioReflexMode || revealed || !currentCard || (tab !== 'recall' && tab !== 'drill')) return;
    const text =
      currentCard.front.length === 1 && currentCard.reading ? currentCard.reading : currentCard.front;
    void speakJapanese({
      key: `card-${currentCard.id}`,
      text,
      rate: speechSlowRef.current ? 0.78 : 0.96,
    }).then((res) => {
      if (!res.ok && res.message) notify(res.message, true);
    });
  }, [audioReflexMode, revealed, activeCardId, tab]);

  const selectQuizOptRef = useRef(selectQuizOption);
  selectQuizOptRef.current = selectQuizOption;
  const nextQuizStepRef = useRef(nextQuizStep);
  nextQuizStepRef.current = nextQuizStep;

  useEffect(() => {
    if (IS_NATIVE) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if ((tab === 'recall' || tab === 'drill') && activeCardId) {
        if (e.code === 'Space' && !revealed) {
          e.preventDefault();
          setRevealed(true);
        } else if (revealed && (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4')) {
          e.preventDefault();
          if (isDrillTab) {
            drillHandlerRef.current(e.key !== '1');
          } else if (isCramMode) {
            cramHandlerRef.current(e.key !== '1');
          } else {
            rateHandlerRef.current(Number(e.key) as RecallGrade);
          }
        }
        return;
      }

      if (tab === 'quiz' && quizSession && !quizSession.finished) {
        const q = quizSession.questions[quizSession.index];
        if (!q) return;
        const hasAnswered = quizSession.answers[q.id] !== undefined;
        if (!hasAnswered && (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4')) {
          e.preventDefault();
          selectQuizOptRef.current(q, Number(e.key) - 1);
        } else if (hasAnswered && (e.key === 'Enter' || e.code === 'Space')) {
          e.preventDefault();
          nextQuizStepRef.current();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tab, revealed, activeCardId, isCramMode, isDrillTab, quizSession]);

  // --- Quiz & Placement Check ---
  async function startPlacementCheck() {
    let fullQuestionBank: QuizQuestion[];
    try {
      fullQuestionBank = await ensureQuestionBank();
    } catch {
      return notify('Không tải được ngân hàng đề luyện tập. Vui lòng thử lại.', true);
    }
    let picked: QuizQuestion[] = [];
    try {
      const packsByLevel: Partial<Record<QuizLevelChoice, CompactVocabRow[]>> = {};
      if (isSingleLevelTrack) {
        packsByLevel[baseLevel] = await loadVocabPack(baseLevel);
      } else {
        const [basePack, nextPack] = await Promise.all([loadVocabPack(baseLevel), loadVocabPack(nextLevel)]);
        packsByLevel[baseLevel] = basePack;
        packsByLevel[nextLevel] = nextPack;
      }
      const recentCorrect = new Set(
        state.quizAttempts
          .slice(-60)
          .filter((a) => a.correct && a.itemFront)
          .map((a) => a.itemFront!.trim()),
      );
      const kanjiBase = generateOfflineVocabKanjiQuestions({
        packsByLevel,
        hvMap: kanjiHvMap,
        level: baseLevel,
        skill: 'Kanji',
        count: isSingleLevelTrack ? 2 : 1,
        recentCorrectFronts: recentCorrect,
      });
      const kanjiNext = isSingleLevelTrack
        ? []
        : generateOfflineVocabKanjiQuestions({
            packsByLevel,
            hvMap: kanjiHvMap,
            level: nextLevel,
            skill: 'Kanji',
            count: 1,
            recentCorrectFronts: recentCorrect,
          });
      const usedFronts = new Set([...kanjiBase, ...kanjiNext].map((q) => q.cardDraft.front));
      const vocabBase = generateOfflineVocabKanjiQuestions({
        packsByLevel,
        hvMap: kanjiHvMap,
        level: baseLevel,
        skill: 'Từ vựng',
        count: isSingleLevelTrack ? 2 : 1,
        recentCorrectFronts: recentCorrect,
        excludeFronts: usedFronts,
      });
      const vocabNext = isSingleLevelTrack
        ? []
        : generateOfflineVocabKanjiQuestions({
            packsByLevel,
            hvMap: kanjiHvMap,
            level: nextLevel,
            skill: 'Từ vựng',
            count: 1,
            recentCorrectFronts: recentCorrect,
            excludeFronts: usedFronts,
          });
      const curatedPlacement = selectPlacementQuestions(fullQuestionBank, studyTrack).filter(
        (q) => q.skill !== 'Kanji' && q.skill !== 'Từ vựng',
      );
      picked = [...kanjiBase, ...kanjiNext, ...vocabBase, ...vocabNext, ...curatedPlacement].slice(0, 20);
    } catch {
      picked = [];
    }
    if (picked.length < 12) {
      picked = selectPlacementQuestions(fullQuestionBank, studyTrack);
    }
    setTappedGloss(null);
    setLastCreditedFront(null);
    pausedMsRef.current = 0;
    hiddenAtRef.current = null;
    window.scrollTo({ top: 0 });
    setQuizSession({
      title: `Bài định vị chuẩn ${trackLabel} (${picked.length} câu mới)`,
      isPlacement: true,
      targetCount: picked.length,
      questions: picked,
      index: 0,
      questionStartedAt: Date.now(),
      answers: {},
      finished: false,
      pushedToCards: false,
    });
  }

  function toggleQuizSkill(skill: SkillArea) {
    setQuizSkills((prev) => (prev.includes(skill) ? prev.filter((s) => s !== skill) : [...prev, skill]));
  }

  function formatQuizSkillSummary(skills: SkillArea[]): string {
    if (skills.length === 0) return 'Tự động';
    if (skills.length <= 2) return skills.join(' + ');
    return `${skills.length} kỹ năng`;
  }

  async function startOfflineQuiz(
    overrideCount?: QuizBatchCount,
    overrideSkill?: SkillArea | SkillArea[] | 'AUTO_WEAK',
    overrideLevel?: 'ALL' | QuizLevel,
  ) {
    const desiredCount = overrideCount ?? quizCount;
    const effectiveSkills: SkillArea[] =
      overrideSkill === 'AUTO_WEAK'
        ? []
        : Array.isArray(overrideSkill)
          ? overrideSkill
          : overrideSkill
            ? [overrideSkill]
            : quizSkills;
    const effectiveSkillParam: SkillArea | SkillArea[] | 'AUTO_WEAK' =
      effectiveSkills.length === 0 ? 'AUTO_WEAK' : effectiveSkills;
    const effectiveLevel = overrideLevel ?? quizLevel;
    if (overrideCount) setQuizCount(overrideCount);
    const effectiveProfile =
      isQuizTab && skillProfile.length > 0
        ? skillProfile
        : computeSkillProfile(activeCards, state.reviewLogs, state.quizAttempts, trackLevels);
    const effectiveReadiness =
      readiness ?? computeReadinessSummary(activeCards, state.reviewLogs, state.quizAttempts, trackLevels);
    const effectiveDueFronts = isQuizTab ? srsDueFronts : collectSrsDueFronts(activeCards);
    let fullQuestionBank: QuizQuestion[];
    try {
      fullQuestionBank = await ensureQuestionBank();
    } catch {
      return notify('Không tải được ngân hàng đề luyện tập. Vui lòng thử lại.', true);
    }
    try {
      const bundle = await buildAdaptiveOfflineQuizSession({
        bank: fullQuestionBank,
        attempts: state.quizAttempts,
        profile: effectiveProfile,
        readiness: effectiveReadiness,
        hvMap: kanjiHvMap,
        track: studyTrack,
        level: effectiveLevel,
        skill: effectiveSkillParam,
        count: desiredCount,
        srsDueFronts: effectiveDueFronts,
      });
      if (bundle.initialQuestions.length === 0) {
        return notify('Chưa có đủ câu hỏi cho bộ lọc này. Hãy chọn chế độ Tự động.', true);
      }
      const reserveTotal = bundle.reservesByLevel
        ? (bundle.reservesByLevel[bundle.baseLevel]?.length ?? 0) +
          (bundle.reservesByLevel[bundle.nextLevel]?.length ?? 0)
        : 0;
      const plannedCount = bundle.reservesByLevel
        ? Math.min(desiredCount, bundle.initialQuestions.length + reserveTotal)
        : bundle.initialQuestions.length;

      const sessionTitle =
        effectiveSkills.length > 0
          ? `Luyện ${effectiveSkills.join(' · ')} (${plannedCount} câu)`
          : bundle.reservesByLevel
            ? `Luyện đề tự động ${bundle.baseLevel}→${bundle.nextLevel} (${plannedCount} câu)`
            : `Luyện đề ${effectiveLevel === 'ALL' ? formatTrackLabel(bundle.baseLevel, bundle.nextLevel) : effectiveLevel} (${plannedCount} câu)`;

      setTappedGloss(null);
      setLastCreditedFront(null);
      pausedMsRef.current = 0;
      hiddenAtRef.current = null;
      window.scrollTo({ top: 0 });
      setQuizSession({
        title: sessionTitle,
        isPlacement: false,
        targetCount: plannedCount,
        questions: bundle.initialQuestions,
        index: 0,
        questionStartedAt: Date.now(),
        answers: {},
        finished: false,
        pushedToCards: false,
        adaptive: bundle.reservesByLevel
          ? {
              reserves: bundle.reservesByLevel,
              baseLevel: bundle.baseLevel,
              nextLevel: bundle.nextLevel,
              currentLevel: bundle.startLevel,
              fastStreak: 0,
            }
          : undefined,
      });
    } catch {
      const picked = selectAdaptiveQuestions(fullQuestionBank, state.quizAttempts, effectiveProfile, {
        level: effectiveLevel === 'ALL' ? baseLevel : effectiveLevel,
        skill: effectiveSkillParam,
        count: desiredCount,
      });
      if (picked.length === 0) {
        return notify('Chưa có đủ câu hỏi cho bộ lọc này. Hãy chọn chế độ Tự động.', true);
      }
      setQuizSession({
        title: `Luyện đề (${picked.length} câu)`,
        isPlacement: false,
        targetCount: picked.length,
        questions: picked,
        index: 0,
        questionStartedAt: Date.now(),
        answers: {},
        finished: false,
        pushedToCards: false,
      });
    }
  }

  function selectQuizOption(question: QuizQuestion, optionIdx: number) {
    if (!quizSession || quizSession.answers[question.id] !== undefined) return;
    const now = Date.now();
    const activePause = hiddenAtRef.current !== null ? Math.max(0, now - hiddenAtRef.current) : 0;
    const rawElapsed = now - quizSession.questionStartedAt - pausedMsRef.current - activePause;
    const responseMs = Math.max(200, Math.min(300_000, rawElapsed));
    const correct = optionIdx === question.correctIndex;
    const attempt: QuizAttempt = {
      id: newId('qa'),
      questionId: question.id,
      level: question.level,
      skill: question.skill,
      correct,
      selectedIndex: optionIdx,
      answeredAt: now,
      responseMs,
      chosenOption: question.options[optionIdx],
      correctOption: question.options[question.correctIndex],
      itemFront: question.cardDraft.front,
      isPlacement: quizSession.isPlacement,
    };

    // Cross-credit fast correct quiz recall to any matching due Flashcard so commuters don't double-review mastered words
    const canCrossCredit =
      correct &&
      responseMs <= getSlowThresholdMs(question.skill) &&
      question.skill !== 'Đọc hiểu' &&
      question.skill !== 'Sắp xếp ★';
    const previewCredit = canCrossCredit
      ? creditFlashcardFromQuiz({
          cards: state.cards,
          itemFront: question.cardDraft.front,
          now: new Date(now),
          preset: retentionPreset,
        })
      : null;
    setState((prev) => {
      const nextCards = previewCredit?.creditedFront
        ? creditFlashcardFromQuiz({
            cards: prev.cards,
            itemFront: question.cardDraft.front,
            now: new Date(now),
            preset: retentionPreset,
          }).cards
        : prev.cards;
      // Push missed questions straight into Câu sai on tap so mid-quiz interruptions never drop errors.
      const nextDrills = !correct
        ? (() => {
            const added = createDrillCardsFromMissed([question], prev.drillCards ?? [], new Date(now));
            return added.length > 0 ? [...added, ...(prev.drillCards ?? [])] : prev.drillCards;
          })()
        : prev.drillCards;
      return {
        ...prev,
        ...(nextCards !== prev.cards ? { cards: nextCards } : {}),
        ...(nextDrills !== prev.drillCards ? { drillCards: nextDrills } : {}),
        quizAttempts: [...prev.quizAttempts, attempt],
      };
    });
    setLastCreditedFront(previewCredit?.creditedFront ?? null);
    setQuizSession((prev) => {
      if (!prev) return null;
      let nextAdaptive = prev.adaptive;
      if (prev.adaptive) {
        const step = computeNextAdaptiveLevel({
          currentLevel: prev.adaptive.currentLevel,
          baseLevel: prev.adaptive.baseLevel,
          nextLevel: prev.adaptive.nextLevel,
          skill: question.skill,
          correct,
          responseMs,
          prevFastStreak: prev.adaptive.fastStreak,
        });
        nextAdaptive = {
          ...prev.adaptive,
          currentLevel: step.nextLevel,
          fastStreak: step.nextFastStreak,
          shiftNote: step.shiftNote,
        };
      }
      return {
        ...prev,
        answers: { ...prev.answers, [question.id]: { selectedIndex: optionIdx, responseMs } },
        adaptive: nextAdaptive,
      };
    });
  }

  function nextQuizStep() {
    if (!quizSession) return;
    stopJapaneseSpeech();
    setTappedGloss(null);
    setLastCreditedFront(null);
    pausedMsRef.current = 0;
    hiddenAtRef.current = null;
    if (quizSession.index + 1 < quizSession.questions.length) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setQuizSession({ ...quizSession, index: quizSession.index + 1, questionStartedAt: Date.now() });
      return;
    }
    if (quizSession.adaptive && quizSession.questions.length < quizSession.targetCount) {
      const { baseLevel: bLvl, nextLevel: nLvl, currentLevel: targetLvl } = quizSession.adaptive;
      const altLvl: QuizLevelChoice = targetLvl === nLvl ? bLvl : nLvl;
      const primaryPool = [...(quizSession.adaptive.reserves[targetLvl] ?? [])];
      const altPool = [...(quizSession.adaptive.reserves[altLvl] ?? [])];
      const nextQ = primaryPool.shift() ?? altPool.shift();
      if (nextQ) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        setQuizSession({
          ...quizSession,
          questions: [...quizSession.questions, nextQ],
          index: quizSession.index + 1,
          questionStartedAt: Date.now(),
          adaptive: {
            ...quizSession.adaptive,
            reserves: {
              ...quizSession.adaptive.reserves,
              [targetLvl]: primaryPool,
              [altLvl]: altPool,
            },
            shiftNote: undefined,
          },
        });
        return;
      }
    }
    // Missed items are already pushed to Câu sai immediately on tap in selectQuizOption;
    // do not re-add cards the learner intentionally mastered and cleared mid-session.
    setQuizSession({
      ...quizSession,
      finished: true,
      pushedToCards: quizSession.pushedToCards || drillCards.length > 0,
    });
  }

  function pushMissedQuestionsToDrillBox(missed: QuizQuestion[]) {
    if (missed.length === 0) return;
    const created = createDrillCardsFromMissed(missed, drillCards);
    if (created.length > 0) {
      setState((prev) => ({
        ...prev,
        drillCards: [...created, ...(prev.drillCards ?? [])],
      }));
    }
    setQuizSession((prev) => (prev ? { ...prev, pushedToCards: true } : null));
    notify(
      created.length > 0
        ? `Đã thêm ${created.length} thẻ vào tab Câu sai — ôn thuộc hết tab sẽ tự biến mất.`
        : 'Các câu sai này đã nằm sẵn trong tab Câu sai.',
    );
  }

  async function handleEnrollSynonyms(batchSize = 25) {
    if (synonymBusy) return;
    setSynonymBusy(true);
    try {
      const synonymQuestions = await loadSynonymQuestions();
      const now = new Date();
      const ts = now.getTime();
      const existingActiveFronts = new Set(
        latestStateRef.current.cards.filter((c) => !c.deletedAt).map((c) => c.front.trim()),
      );
      const trackRank = (lvl: QuizLevel) => (lvl === baseLevel ? 0 : lvl === nextLevel ? 1 : 2);
      const orderedSynonyms = synonymQuestions
        .map((q, origIdx) => ({ q, origIdx, rank: trackRank(q.level) }))
        .sort((a, b) => a.rank - b.rank || a.origIdx - b.origIdx);
      const added: StudyCard[] = [];
      let available = 0;
      orderedSynonyms.forEach(({ q }, idx) => {
        const front = q.cardDraft.front.trim();
        if (!front || existingActiveFronts.has(front)) return;
        available += 1;
        if (added.length >= batchSize) return;
        existingActiveFronts.add(front);
        added.push({
          id: `card-syn-${q.id}`,
          front,
          reading: q.cardDraft.reading,
          meaning: q.cardDraft.meaning,
          example: q.cardDraft.example,
          ...(q.sentenceReading?.trim() ? { exampleReading: q.sentenceReading.trim() } : {}),
          exampleMeaning: q.cardDraft.exampleMeaning,
          notes: q.cardDraft.notes,
          level: q.level,
          kind: 'Từ vựng',
          milestoneId: '',
          fsrs: createInitialFsrs(now),
          priority: ts - added.length,
          createdAt: ts + idx,
          updatedAt: ts + idx,
        });
      });
      if (added.length === 0) {
        return notify(`Toàn bộ ${synonymQuestions.length} cặp đồng nghĩa N5–N1 đã có sẵn trong Kho thẻ.`);
      }
      setState((prev) => ({ ...prev, cards: upsertEnrolledCards(prev.cards, added) }));
      const remaining = Math.max(0, available - added.length);
      notify(
        `Đã nạp +${added.length} cặp từ đồng nghĩa (言い換え) lên đầu hàng chờ ưu tiên (còn ${remaining} cặp trong gói).`,
      );
    } catch {
      notify('Không tải được gói từ đồng nghĩa. Vui lòng thử lại.', true);
    } finally {
      setSynonymBusy(false);
    }
  }

  async function handleEnrollGrammar(batchSize = 20) {
    if (grammarBusy) return;
    setGrammarBusy(true);
    try {
      const grammarQuestions = await loadGrammarQuestions();
      const { addedCards, remaining } = buildGrammarEnrollmentCards({
        grammarQuestions,
        existingCards: latestStateRef.current.cards,
        baseLevel,
        nextLevel,
        count: batchSize,
        now: new Date(),
      });
      if (addedCards.length === 0) {
        return notify(`Toàn bộ mẫu ngữ pháp N5–N1 đã có sẵn trong Kho thẻ.`);
      }
      setState((prev) => ({ ...prev, cards: upsertEnrolledCards(prev.cards, addedCards) }));
      notify(
        `Đã nạp +${addedCards.length} mẫu ngữ pháp ưu tiên (${formatTrackLabel(baseLevel, nextLevel)}) vào Kho thẻ (còn ${remaining} mẫu trong gói).`,
      );
    } catch {
      notify('Không tải được gói thẻ ngữ pháp. Vui lòng thử lại.', true);
    } finally {
      setGrammarBusy(false);
    }
  }

  function handleSaveReadingGloss(
    gloss: ReadingGlossItem,
    passage: string,
    level: JlptLevel,
    sentences?: ReadonlyArray<{ ruby?: string; vi?: string }>,
  ) {
    if (hasCardFrontReading(activeCards, gloss.word, gloss.reading ?? '')) {
      return notify(`「${gloss.word}」 đã có sẵn trong Kho thẻ.`);
    }
    const card = buildCardFromReadingGloss({ gloss, passage, level, sentences });
    setState((prev) => ({ ...prev, cards: upsertEnrolledCards(prev.cards, [card]) }));
    notify(`Đã lưu 「${card.front}」 kèm câu ví dụ lên đầu hàng chờ Ôn tập!`);
  }

  // --- Card CRUD ---
  function openNewCardForm() {
    setEditingCardId(null);
    setCardForm({
      front: '',
      reading: '',
      meaning: '',
      example: '',
      exampleMeaning: '',
      notes: '',
      level: 'N3',
      kind: 'Từ vựng',
    });
    setShowCardForm(true);
  }

  function openEditCardForm(c: StudyCard) {
    setEditingCardId(c.id);
    setCardForm({
      front: c.front,
      reading: c.reading,
      meaning: c.meaning,
      example: c.example,
      exampleMeaning: c.exampleMeaning,
      notes: c.notes,
      level: c.level,
      kind: c.kind,
    });
    setShowCardForm(true);
  }

  function saveCard() {
    const front = cardForm.front.trim();
    const meaning = cardForm.meaning.trim();
    if (!front || !meaning) return notify('Cần nhập Mặt trước (tiếng Nhật) và Nghĩa tiếng Việt.', true);
    const now = Date.now();
    if (editingCardId) {
      if (lastReviewUndo?.prevCard.id === editingCardId) {
        setLastReviewUndo(null);
      }
      const nextExample = cardForm.example.trim();
      setState((prev) => ({
        ...prev,
        cards: prev.cards.map((c) => {
          if (c.id !== editingCardId) return c;
          const nextCard: StudyCard = {
            ...c,
            ...cardForm,
            front,
            reading: cardForm.reading.trim(),
            meaning,
            example: nextExample,
            exampleMeaning: cardForm.exampleMeaning.trim(),
            notes: cardForm.notes.trim(),
            updatedAt: now,
          };
          if (nextExample !== c.example.trim()) {
            delete nextCard.exampleReading;
          }
          return nextCard;
        }),
      }));
      notify('Đã lưu thẻ.');
    } else {
      const created: StudyCard = {
        id: newId('card'),
        front,
        reading: cardForm.reading.trim(),
        meaning,
        example: cardForm.example.trim(),
        exampleMeaning: cardForm.exampleMeaning.trim(),
        notes: cardForm.notes.trim(),
        level: cardForm.level,
        kind: cardForm.kind,
        milestoneId: '',
        fsrs: createInitialFsrs(new Date(now)),
        priority: now,
        createdAt: now,
        updatedAt: now,
      };
      setState((prev) => ({ ...prev, cards: [created, ...prev.cards] }));
      notify(
        remainingNewToday > 0
          ? `Đã thêm "${front}" lên đầu hàng chờ hôm nay (thẻ cuối tự lùi sang ngày mai).`
          : `Đã thêm "${front}" vào vị trí ưu tiên #1 cho ngày mai.`,
      );
    }
    setShowCardForm(false);
    setEditingCardId(null);
  }

  function deleteCard(id: string) {
    if (!window.confirm('Xóa thẻ này?')) return;
    const now = Date.now();
    if (lastReviewUndo?.prevCard.id === id) {
      setLastReviewUndo(null);
    }
    setState((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => (c.id === id ? { ...c, deletedAt: now, updatedAt: now } : c)),
    }));
  }

  async function handleEnrollPack(level: PackLevel, count: number) {
    const pack = JLPT_PACKS.find((p) => p.level === level);
    if (!pack) return;
    setPackBusy(level);
    try {
      const entries = await loadVocabPack(level);
      const now = new Date();
      const { addedCards, remainingInPack } = enrollVocabBatch({
        level,
        entries,
        existingCards: latestStateRef.current.cards,
        count,
        milestoneId: '',
        now,
        prioritize: false,
      });
      if (addedCards.length === 0) {
        return notify(`Bạn đã nạp hết toàn bộ gói ${level} vào Kho thẻ.`);
      }
      setState((prev) => ({
        ...prev,
        cards: upsertEnrolledCards(prev.cards, addedCards),
      }));
      notify(`Đã nạp +${addedCards.length} từ ${level} vào Kho thẻ (còn ${remainingInPack} từ trong gói).`);
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), true);
    } finally {
      setPackBusy(null);
    }
  }

  async function handleCsvImport(file: File | undefined) {
    if (!file) return;
    try {
      const text = await file.text();
      const level = cardFilterLevel === 'ALL' ? 'N3' : cardFilterLevel;
      const created = parseBulkCsvCards({
        text,
        level,
        milestoneId: '',
        existingCards: latestStateRef.current.cards,
        prioritize: true,
      });
      if (created.length === 0) {
        return notify('Không tìm thấy thẻ mới hợp lệ trong file CSV/TSV (cần dạng: từ, cách đọc, nghĩa).', true);
      }
      setState((prev) => ({ ...prev, cards: upsertEnrolledCards(prev.cards, created) }));
      notify(`Đã nhập +${created.length} thẻ từ ${file.name} lên đầu hàng chờ ưu tiên.`);
    } catch (err) {
      notify(`Lỗi đọc CSV/TSV: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  }

  const filteredCards = useMemo(() => {
    if (!isCardsTab) return EMPTY_CARDS;
    const q = deferredCardSearch.trim().toLowerCase();
    return activeCards.filter((c) => {
      if (cardFilterLevel !== 'ALL' && c.level !== cardFilterLevel) return false;
      if (!q) return true;
      return (
        c.front.toLowerCase().includes(q) ||
        c.reading.toLowerCase().includes(q) ||
        c.meaning.toLowerCase().includes(q)
      );
    });
  }, [isCardsTab, activeCards, deferredCardSearch, cardFilterLevel]);

  const visibleCards = useMemo(
    () => filteredCards.slice(0, visibleCardCount),
    [filteredCards, visibleCardCount],
  );

  function updateDailyQuizGoal(val: number) {
    const clamped = Math.max(5, Math.min(200, Math.round(val)));
    setState((prev) => ({
      ...prev,
      dailyQuizGoal: clamped,
      settingsUpdatedAt: Date.now(),
    }));
  }

  function toggleRestDay(day: number) {
    setState((prev) => {
      const curr = prev.restDays ?? [];
      if (!curr.includes(day) && curr.length >= 6) return prev; // keep at least 1 active day per week
      const nextRestDays = curr.includes(day) ? curr.filter((d) => d !== day) : [...curr, day];
      const frozenDates = freezePastRestDayDates({
        logs: prev.reviewLogs,
        quizAttempts: prev.quizAttempts,
        prevRestDays: curr,
        existingRestDayDates: prev.restDayDates,
        now: new Date(),
      });
      return {
        ...prev,
        restDays: nextRestDays,
        ...(frozenDates.length > 0 ? { restDayDates: frozenDates } : {}),
        settingsUpdatedAt: Date.now(),
      };
    });
  }

  function updateReviewLimits(
    patch: Partial<
      Pick<AppState, 'newCardsPerDay' | 'maxReviewsPerDay' | 'retentionPreset' | 'smartThrottleEnabled'>
    >,
  ) {
    setState((prev) => ({
      ...prev,
      ...patch,
      settingsUpdatedAt: Date.now(),
    }));
  }

  // --- Sync Settings ---
  async function handleExport() {
    try {
      const fileName = await exportStateToFile(state);
      if (fileName) {
        notify(`Đã xuất file đồng bộ: ${fileName}.`);
      }
    } catch (err) {
      notify(`Không thể xuất file: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  }

  async function handleImportFile(file: File | undefined, mode: 'merge' | 'replace') {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = validateSyncPayload(JSON.parse(text));
      if (mode === 'replace') {
        if (!window.confirm('Ghi đè toàn bộ dữ liệu hiện tại bằng file này?')) return;
        const { exportedAt: _, ...rest } = parsed;
        setState(rest);
        setFilterLevelState(rest.filterLevel ?? 'ALL');
        setLastReviewUndo(null);
        setLastDrillUndo(null);
        setQuizSession(null);
        setSavedQuizDraft(null);
        void saveQuizSessionDraft(null);
        setCramQueue([]);
        setCramLabel('');
        setTappedGloss(null);
        resetCardView();
        notify(`Đã khôi phục dữ liệu từ ${file.name}.`);
      } else {
        const { next, summary } = mergeStates(latestStateRef.current, parsed);
        setState(next);
        setFilterLevelState(next.filterLevel ?? 'ALL');
        setLastReviewUndo(null);
        setLastDrillUndo(null);
        notify(
          `Đã gộp ${file.name}: +${summary.cardsAdded} thẻ mới (${summary.cardsUpdated} cập nhật), +${summary.logsAdded} lượt ôn, +${summary.attemptsAdded} câu đề.`,
        );
      }
    } catch (err) {
      notify(`Lỗi đọc file đồng bộ: ${err instanceof Error ? err.message : String(err)}`, true);
    }
  }

  const todayWorkload = reviewedToday + totalDue;
  const todayTargetDisplay = todayWorkload > 0 ? todayWorkload : Math.max(1, state.newCardsPerDay);
  const goalPct =
    todayWorkload > 0 ? Math.min(100, Math.round((reviewedToday / todayWorkload) * 100)) : 0;

  if (!hydrated) {
    return <div className="app-shell" aria-busy="true" />;
  }

  return (
    <div className="app-shell">
      <TopBar
        tab={tab}
        totalDue={totalDue}
        drillCount={drillCards.length}
        activeCardsCount={activeCards.length}
        reviewedToday={reviewedToday}
        quizAnsweredToday={quizAnsweredToday}
        todayTargetDisplay={todayTargetDisplay}
        streak={streak}
        theme={theme}
        onSwitchTab={switchTab}
        onToggleTheme={toggleTheme}
      />

      <main className="main-content stack">
        {needsOnboarding && (
          <div className="card-box stack onboarding-card">
            <div>
              <strong style={{ fontSize: '1.08rem' }}>Chào mừng đến với Nihongo Path! Chọn trình độ hiện tại của bạn:</strong>
              <div className="muted" style={{ fontSize: '0.86rem' }}>
                App sẽ tự nạp từ vựng nền đúng cấp và tự động báo khi bạn đủ lực lên cấp tiếp theo (N5 → N4 → N3 → N2 → N1).
              </div>
            </div>
            <div className="form-grid two">
              {TRACK_OPTIONS.map((opt) => (
                <button
                  key={opt.track}
                  type="button"
                  className="onboarding-option"
                  onClick={() => handleSelectTrack(opt.track, { enrollStarter: true, applyLevelFilter: true })}
                >
                  <div className="row" style={{ gap: 6 }}>
                    <span className={`tag ${levelTagClass(opt.track)}`}>{opt.label}</span>
                  </div>
                  <small className="muted">{opt.desc}</small>
                </button>
              ))}
            </div>
          </div>
        )}

        {showIosInstallTip && (
          <div className="commuter-guard" style={{ justifyContent: 'space-between' }}>
            <span>
              Cài lên iPhone dùng 100% offline: bấm <strong>Chia sẻ (□↑)</strong> → <strong>Thêm vào MH chính</strong>.
            </span>
            <button
              type="button"
              className="ghost"
              aria-label="Ẩn hướng dẫn cài iPhone"
              onClick={() => {
                setShowIosInstallTip(false);
                try {
                  localStorage.setItem('np:iosInstallDismissed', '1');
                } catch {
                  // ignore
                }
              }}
              style={{ padding: '2px 7px', fontSize: '0.82rem' }}
            >
              ✕
            </button>
          </div>
        )}

        {statusMsg && (
          <div className={`toast ${statusMsg.isError ? 'error' : ''}`} role="status">
            <div className="row-between toast-row">
              <span>{statusMsg.text}</span>
              <button className="ghost toast-close-btn" onClick={() => setStatusMsg(null)} aria-label="Đóng">
                ✕
              </button>
            </div>
          </div>
        )}

        {/* TAB 1: RECALL & DEDICATED AUTO-CLEARING DRILL TAB */}
        {!needsOnboarding && (tab === 'recall' || tab === 'drill') && (
          <section className="stack">
            {isDrillTab ? (
              <div className="recall-toolbar">
                <div className="row-between">
                  <strong style={{ fontSize: '0.96rem' }}>
                    Ôn câu sai (thuộc tự xóa) · Còn {drillCards.length} thẻ
                  </strong>
                  <div className="row" style={{ gap: 6 }}>
                    {lastDrillUndo && (
                      <button
                        type="button"
                        className="undo-btn"
                        onClick={handleUndoDrillMastered}
                      >
                        ↩ Hoàn tác
                      </button>
                    )}
                    <span className="muted" style={{ fontSize: '0.8rem' }}>
                      Thuộc hết tab tự ẩn
                    </span>
                  </div>
                </div>
              </div>
            ) : (
            <div className="recall-toolbar">
              <div className="recall-filters">
                <select
                  aria-label="Lọc theo cấp độ"
                  value={filterLevel}
                  onChange={(e) => {
                    setFilterLevel(e.target.value as JlptLevel | 'ALL');
                    resetCardView();
                  }}
                >
                  <option value="ALL">Mọi cấp ({queue.length} cần ôn)</option>
                  <option value="N5">N5</option>
                  <option value="N4">N4 (+ ôn N5 cũ)</option>
                  <option value="N3">N3 (+ ôn cấp dưới)</option>
                  <option value="N2">N2 (+ ôn cấp dưới)</option>
                  <option value="N1">N1 (+ ôn cấp dưới)</option>
                  <option value="Khác">Khác</option>
                </select>
                <button
                  className={weakOnly ? 'primary' : ''}
                  onClick={() => {
                    setWeakOnly((v) => !v);
                    resetCardView();
                  }}
                  style={{ padding: '6px 10px', fontSize: '0.84rem', whiteSpace: 'nowrap' }}
                >
                  Điểm yếu ({weakCards.length})
                </button>
                <button
                  className={showQuickAdd ? 'primary' : ''}
                  onClick={() => {
                    const next = !showQuickAdd;
                    setShowQuickAdd(next);
                    if (next) {
                      setShowLimitsPanel(false);
                      setQuickForm((f) => ({ ...f, level: baseLevel }));
                    }
                  }}
                  aria-expanded={showQuickAdd}
                  style={{ padding: '6px 10px', fontSize: '0.84rem', whiteSpace: 'nowrap' }}
                >
                  + Thêm thẻ
                </button>
                <button
                  className={showLimitsPanel ? 'primary' : ''}
                  onClick={() => {
                    const next = !showLimitsPanel;
                    setShowLimitsPanel(next);
                    if (next) setShowQuickAdd(false);
                  }}
                  aria-expanded={showLimitsPanel}
                  style={{ padding: '6px 10px', fontSize: '0.84rem', whiteSpace: 'nowrap' }}
                >
                  Giới hạn
                </button>
              </div>
              {showQuickAdd && (
                <div className="limits-strip">
                  <div className="row-between">
                    <strong style={{ fontSize: '0.88rem' }}>Thêm thẻ nhanh (ưu tiên học trước)</strong>
                    <button
                      type="button"
                      className="ghost"
                      onClick={() => setShowQuickAdd(false)}
                      style={{ padding: '2px 7px', fontSize: '0.82rem' }}
                    >
                      ✕
                    </button>
                  </div>
                  <div className="form-grid two">
                    <div>
                      <input
                        placeholder="Từ tiếng Nhật / Kanji / Ngữ pháp *"
                        value={quickForm.front}
                        onChange={(e) => setQuickForm({ ...quickForm, front: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleQuickAddCard();
                        }}
                      />
                      {quickKanjiHv && (
                        <div className="muted" style={{ fontSize: '0.78rem', marginTop: 3 }}>
                          Hán-Việt: <strong style={{ color: 'var(--accent)' }}>{quickKanjiHv}</strong>
                        </div>
                      )}
                    </div>
                    <input
                      placeholder="Nghĩa tiếng Việt *"
                      value={quickForm.meaning}
                      onChange={(e) => setQuickForm({ ...quickForm, meaning: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleQuickAddCard();
                      }}
                    />
                  </div>
                  {quickSuggestions.length > 0 && (
                    <div className="quick-suggest-list">
                      {quickSuggestions.map(({ level: sLvl, row: sRow }) => (
                        <button
                          key={`${sLvl}-${sRow[0]}`}
                          type="button"
                          className="quick-suggest-item"
                          onClick={() => applyQuickSuggestion(sLvl, sRow)}
                        >
                          <span className={`tag ${levelTagClass(sLvl)}`}>{sLvl}</span>
                          <strong style={{ fontFamily: 'var(--jp-font)' }}>{sRow[1]}</strong>
                          {sRow[2] && <span className="muted">({sRow[2]})</span>}
                          <span>— {sRow[3]}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="row" style={{ flexWrap: 'wrap' }}>
                    <div className="row" style={{ flex: '1 1 180px', flexWrap: 'nowrap' }}>
                      <input
                        placeholder="Cách đọc (Hiragana / romaji)"
                        value={quickForm.reading}
                        onChange={(e) => setQuickForm({ ...quickForm, reading: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleQuickAddCard();
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => setQuickForm((f) => ({ ...f, reading: toHiragana(f.reading) }))}
                        title="Đổi Romaji sang Hiragana"
                        style={{ flex: '0 0 auto', padding: '7px 10px' }}
                      >
                        あ
                      </button>
                    </div>
                    <select
                      aria-label="Cấp độ thẻ mới"
                      value={quickForm.level}
                      onChange={(e) => setQuickForm({ ...quickForm, level: e.target.value as JlptLevel })}
                      style={{ flex: '0 0 auto', width: 90, padding: '7px 8px' }}
                    >
                      <option value="N5">N5</option>
                      <option value="N4">N4</option>
                      <option value="N3">N3</option>
                      <option value="N2">N2</option>
                      <option value="N1">N1</option>
                      <option value="Khác">Khác</option>
                    </select>
                  </div>
                  {quickAddMore && (
                    <div className="stack-sm">
                      <input
                        placeholder="Câu ví dụ tiếng Nhật (tùy chọn)"
                        value={quickForm.example}
                        onChange={(e) => setQuickForm({ ...quickForm, example: e.target.value })}
                      />
                      <input
                        placeholder="Dịch câu ví dụ (tùy chọn)"
                        value={quickForm.exampleMeaning}
                        onChange={(e) => setQuickForm({ ...quickForm, exampleMeaning: e.target.value })}
                      />
                      <input
                        placeholder="Ghi chú (tùy chọn)"
                        value={quickForm.notes}
                        onChange={(e) => setQuickForm({ ...quickForm, notes: e.target.value })}
                      />
                    </div>
                  )}
                  <div className="row-between">
                    <button
                      type="button"
                      className="ghost"
                      onClick={() => setQuickAddMore((v) => !v)}
                      style={{ fontSize: '0.8rem', padding: '4px 6px' }}
                    >
                      {quickAddMore ? 'Ẩn ví dụ & ghi chú' : '+ Thêm ví dụ / ghi chú'}
                    </button>
                    <button
                      type="button"
                      className="primary"
                      onClick={handleQuickAddCard}
                      style={{ padding: '7px 14px', fontSize: '0.86rem' }}
                    >
                      + Thêm & học ưu tiên
                    </button>
                  </div>
                  <div className="muted" style={{ fontSize: '0.77rem' }}>
                    Thẻ vừa thêm sẽ nhảy lên đầu danh sách học mới hôm nay; thẻ cuối danh sách tự lùi sang ngày hôm sau.
                  </div>
                </div>
              )}
              {showLimitsPanel && (
                <LimitsPanel
                  reviewedToday={reviewedToday}
                  newReviewedToday={newReviewedToday}
                  newCardsPerDay={state.newCardsPerDay}
                  maxReviewsSetting={maxReviewsSetting}
                  retentionPreset={retentionPreset}
                  restDays={restDays}
                  smartThrottleEnabled={smartThrottleEnabled}
                  onUpdateLimits={updateReviewLimits}
                  onToggleRestDay={toggleRestDay}
                  onClose={() => setShowLimitsPanel(false)}
                />
              )}
              {(smartNew.throttled || dueReviewCount >= (smartNew.halfAt ?? 25)) && !isCramMode && (
                <div className="commuter-guard">
                  <span>
                    {smartNew.reason ?? `Đang có ${dueReviewCount} thẻ cũ đến hạn — đang ưu tiên thẻ dễ nhớ trước.`}
                  </span>
                  {dueReviewCount >= (smartNew.halfAt ?? 25) && (
                    <button
                      type="button"
                      className="preset-btn"
                      onClick={handleSpreadBacklog}
                      style={{ whiteSpace: 'nowrap', background: 'var(--surface)' }}
                    >
                      Rải nợ 5 ngày
                    </button>
                  )}
                </div>
              )}
              <div className="row-between" style={{ fontSize: '0.78rem' }}>
                <span className="muted">
                  Tiến độ hôm nay: <strong>{reviewedToday}/{todayTargetDisplay}</strong> ({goalPct}%) · Thẻ mới:{' '}
                  <strong>{newReviewedToday}/{newReviewedToday + smartNew.effectiveNewCap}</strong>
                  {masteredCardsCount > 0 ? ` · Đã vững: ${masteredCardsCount}` : ''}
                </span>
                <div className="row" style={{ gap: 6 }}>
                  {!isCramMode && lastReviewUndo && (
                    <button
                      type="button"
                      className="undo-btn"
                      onClick={handleUndoLastReview}
                    >
                      ↩ Hoàn tác
                    </button>
                  )}
                  {!isCramMode && todayReviewedCards.length > 0 && (
                    <button
                      className="ghost"
                      onClick={() => startCramSession(todayReviewedCards, `${todayReviewedCards.length} thẻ vừa học hôm nay`)}
                      style={{ padding: '2px 7px', fontSize: '0.78rem', color: 'var(--accent)' }}
                    >
                      Ôn lại {todayReviewedCards.length} thẻ hôm nay
                    </button>
                  )}
                </div>
              </div>
              <div className="progress-track">
                <div className="progress-fill good" style={{ width: `${goalPct}%` }} />
              </div>
            </div>
            )}

            {currentCard ? (
              <div
                key={currentCard.id}
                className="flashcard"
                onTouchStart={(e) => {
                  if (!revealed || e.touches.length !== 1) return;
                  const target = e.target as HTMLElement | null;
                  if (target?.closest('.compound-panel, button, input, select')) return;
                  swipeStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
                }}
                onTouchMove={(e) => {
                  if (!revealed || !swipeStartRef.current || e.touches.length !== 1) return;
                  const dx = e.touches[0].clientX - swipeStartRef.current.x;
                  const dy = e.touches[0].clientY - swipeStartRef.current.y;
                  const rawHint = computeSwipeHint({ dx, dy, revealed });
                  const quantized = rawHint
                    ? { dir: rawHint.dir, progress: Math.round(rawHint.progress * 20) / 20 }
                    : null;
                  const prev = lastSwipeHintRef.current;
                  if (prev?.dir !== quantized?.dir || prev?.progress !== quantized?.progress) {
                    lastSwipeHintRef.current = quantized;
                    setSwipeHint(quantized);
                  }
                }}
                onTouchEnd={(e) => {
                  if (!swipeStartRef.current) return;
                  const touch = e.changedTouches[0];
                  const dx = touch.clientX - swipeStartRef.current.x;
                  const dy = touch.clientY - swipeStartRef.current.y;
                  swipeStartRef.current = null;
                  lastSwipeHintRef.current = null;
                  setSwipeHint(null);
                  const outcome = resolveCardSwipe({ dx, dy, revealed });
                  if (!outcome) return;
                  if (isDrillTab) handleDrillAction(outcome === 'good');
                  else if (isCramMode) handleCramAction(outcome === 'good');
                  else handleRate(outcome === 'good' ? 3 : 1);
                }}
                onTouchCancel={() => {
                  swipeStartRef.current = null;
                  lastSwipeHintRef.current = null;
                  setSwipeHint(null);
                }}
              >
                {swipeHint && (
                  <div
                    className={`swipe-pill ${swipeHint.dir}`}
                    style={{ opacity: 0.35 + swipeHint.progress * 0.65 }}
                  >
                    {swipeHint.dir === 'good' ? 'Tốt →' : '← Quên'}
                  </div>
                )}
                <div className="row-between">
                  <div className="row">
                    {isDrillTab && activeDrillCard && (
                      <span className="tag weak">
                        Câu sai · còn {drillCards.length} thẻ
                      </span>
                    )}
                    {isCramMode && (
                      <span className="tag n2">Ôn tập lại · còn {cramQueue.length} thẻ</span>
                    )}
                    <span className={`tag ${levelTagClass(currentCard.level)}`}>
                      {currentCard.level} · {isDrillTab && activeDrillCard ? activeDrillCard.skill : currentCard.kind}
                    </span>
                    {!isDrillTab && !isCramMode && currentStudyCard && isLeechCard(currentStudyCard) ? (
                      <span className="tag weak">Cứng đầu</span>
                    ) : !isDrillTab && !isCramMode && currentStudyCard && isWeakCard(currentStudyCard, latestLogMap) ? (
                      <span className="tag warn">Hay quên</span>
                    ) : !isDrillTab && !isCramMode && currentStudyCard && isNewCard(currentStudyCard) ? (
                      <span className="tag">Mới</span>
                    ) : null}
                  </div>
                  <div className="row" style={{ gap: 6 }}>
                    <button
                      type="button"
                      className={`tts-btn ${audioReflexMode ? 'active' : ''}`}
                      onClick={toggleAudioReflexMode}
                      title="Ẩn chữ mặt trước để luyện nghe phản xạ bằng giọng đọc offline"
                    >
                      {audioReflexMode ? '🎧 Nghe ẩn: Bật' : '🎧 Nghe'}
                    </button>
                    <button
                      type="button"
                      className={`tts-btn ${speakingKey === `card-${currentCard.id}` ? 'active' : ''}`}
                      onClick={() =>
                        handleSpeak(
                          `card-${currentCard.id}`,
                          currentCard.front.length === 1 && currentCard.reading
                            ? currentCard.reading
                            : currentCard.front,
                        )
                      }
                      aria-label="Nghe phát âm tiếng Nhật"
                    >
                      {speakingKey === `card-${currentCard.id}` ? '■ Dừng' : '🔊 Đọc'}
                    </button>
                    <button
                      type="button"
                      className={`tts-btn tts-speed-btn ${speechSlow ? 'active' : ''}`}
                      onClick={toggleSpeechSpeed}
                      aria-label={speechSlow ? 'Đang đọc chậm 0.8x, chạm để về tốc độ chuẩn' : 'Đang đọc chuẩn 1x, chạm để đọc chậm 0.8x'}
                      title="Đổi tốc độ đọc tiếng Nhật (0.8x / 1x)"
                    >
                      {speechSlow ? '0.8x' : '1x'}
                    </button>
                    {isCramMode ? (
                      <button className="ghost" onClick={exitCramSession} style={{ padding: '2px 8px', fontSize: '0.8rem' }}>
                        Thoát ôn lại
                      </button>
                    ) : null}
                  </div>
                </div>

                <div
                  onClick={() => {
                    if (!revealed) setRevealed(true);
                  }}
                >
                  <div className={`jp-front ${!revealed ? 'tappable' : ''} ${audioReflexMode && !revealed ? 'audio-blur' : ''}`}>
                    {currentCard.front}
                  </div>
                  {audioReflexMode && !revealed && (
                    <div className="muted" style={{ textAlign: 'center', fontSize: '0.78rem', marginTop: 4 }}>
                      Bấm 🔊 Đọc để nghe phản xạ, chạm chữ để hiện đáp án
                    </div>
                  )}
                  {currentCard.reading && (revealed || showHint) && (
                    <div className="jp-reading">{currentCard.reading}</div>
                  )}
                  {!revealed && showHvHint && currentHvHint && (
                    <div className="hv-hint">{currentHvHint}</div>
                  )}
                </div>

                {!revealed ? (
                  <div className="stack-sm">
                    <div className="row" style={{ justifyContent: 'center' }}>
                      {currentKanjiParts.length > 0 && !showHvHint && (
                        <button onClick={() => setShowHvHint(true)}>Gợi ý Hán-Việt</button>
                      )}
                      {currentCard.reading && !showHint && (
                        <button onClick={() => setShowHint(true)}>Gợi ý cách đọc</button>
                      )}
                      <button
                        className="primary"
                        onClick={() => setRevealed(true)}
                        style={{ minWidth: 160 }}
                      >
                        Hiện đáp án
                      </button>
                    </div>
                    {!IS_NATIVE && (
                      <div className="kbd-hint">
                        {isDrillTab
                          ? 'Space lật thẻ · phím 1: Chưa thuộc · phím 2: Đã thuộc'
                          : 'Space lật thẻ · phím 1–4 chấm mức nhớ'}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="answer-box">
                    <div className="meaning">{currentCard.meaning}</div>

                    {currentKanjiParts.length > 0 && (
                      <div className="stack-sm">
                        <div className="hv-chips">
                          {currentKanjiParts.map((k) => (
                            <button
                              key={k.char}
                              type="button"
                              className={`hv-chip ${selectedKanji === k.char ? 'active' : ''}`}
                              onClick={() => handleSelectKanjiChip(k.char)}
                              title="Chạm để xem các từ ghép cùng chữ Hán này"
                            >
                              <span className="hv-chip-char">{k.char}</span>
                              <span>{primaryHanViet(k.hanViet)}</span>
                            </button>
                          ))}
                        </div>

                        {selectedKanjiInfo && (
                          <KanjiCompoundPanel
                            kanjiInfo={selectedKanjiInfo}
                            compounds={relatedCompounds}
                            loading={loadingCompounds}
                            speakingKey={speakingKey}
                            onSpeak={handleSpeak}
                            onEnrollCompound={handleEnrollCompound}
                            onClose={() => setSelectedKanji(null)}
                          />
                        )}
                      </div>
                    )}

                    {currentCard.example && (
                      <div className="example-box">
                        <div className="row-between" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
                          <div>
                            <div>{currentCard.example}</div>
                            {currentExampleHira && (
                              <div className="quiz-hira" style={{ fontSize: '0.84rem', marginTop: 2 }}>
                                {currentExampleHira}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            className={`tts-btn ${speakingKey === `ex-${currentCard.id}` ? 'active' : ''}`}
                            onClick={() => handleSpeak(`ex-${currentCard.id}`, currentCard.example)}
                            aria-label="Nghe câu ví dụ tiếng Nhật"
                          >
                            {speakingKey === `ex-${currentCard.id}` ? '■' : '🔊'}
                          </button>
                        </div>
                        {currentCard.exampleMeaning && (
                          <div className="example-vi">{currentCard.exampleMeaning}</div>
                        )}
                      </div>
                    )}
                    {currentCard.notes &&
                      !(
                        currentKanjiParts.length > 0 &&
                        /^Hán[- ]?Việt\s*:[^.!?\n]*\.?$/i.test(currentCard.notes.trim())
                      ) && (
                        <div className="muted" style={{ fontSize: '0.86rem' }}>
                          Ghi chú: {currentCard.notes}
                        </div>
                      )}

                    {isDrillTab && activeDrillCard ? (
                      <div className="stack-sm">
                        <div className="form-grid two">
                          <button className="rating-btn g1" onClick={() => handleDrillAction(false)}>
                            <span>Chưa thuộc</span>
                            <small>Giữ lại ở cuối tab để ôn tiếp</small>
                          </button>
                          <button className="rating-btn g3" onClick={() => handleDrillAction(true)}>
                            <span>Đã thuộc</span>
                            <small>Xóa thẻ (hết thẻ tab tự biến mất)</small>
                          </button>
                        </div>
                        {!activeCards.some((c) => c.front.trim() === activeDrillCard.front.trim()) && (
                          <div style={{ textAlign: 'center' }}>
                            <button
                              className="ghost"
                              onClick={() => saveDrillCardToDeck(activeDrillCard)}
                              style={{ fontSize: '0.82rem' }}
                            >
                              + Lưu vĩnh viễn thẻ này vào Kho thẻ FSRS
                            </button>
                          </div>
                        )}
                      </div>
                    ) : isCramMode ? (
                      <div className="form-grid two">
                        <button className="rating-btn g1" onClick={() => handleCramAction(false)}>
                          <span>Chưa nhớ</span>
                          <small>Lặp lại ở cuối phiên</small>
                        </button>
                        <button className="rating-btn g3" onClick={() => handleCramAction(true)}>
                          <span>Đã nhớ</span>
                          <small>Qua thẻ tiếp (không đổi lịch FSRS)</small>
                        </button>
                      </div>
                    ) : (
                      intervals && (
                        <div className="rating-grid">
                          <button className="rating-btn g1" onClick={() => handleRate(1)}>
                            <span>Quên</span>
                            <small>{intervals[1]}</small>
                          </button>
                          <button className="rating-btn g2" onClick={() => handleRate(2)}>
                            <span>Khó</span>
                            <small>{intervals[2]}</small>
                          </button>
                          <button className="rating-btn g3" onClick={() => handleRate(3)}>
                            <span>Tốt</span>
                            <small>{intervals[3]}</small>
                          </button>
                          <button className="rating-btn g4" onClick={() => handleRate(4)}>
                            <span>Dễ</span>
                            <small>{intervals[4]}</small>
                          </button>
                        </div>
                      )
                    )}
                  </div>
                )}
              </div>
            ) : isDrillTab ? (
              <div className="card-box stack-sm" style={{ textAlign: 'center', padding: 28 }}>
                <strong style={{ fontSize: '1.12rem' }}>Đã thuộc sạch toàn bộ câu sai!</strong>
                <p className="muted" style={{ margin: 0, fontSize: '0.92rem' }}>
                  Tab Câu sai đã tự biến mất. Sẵn sàng thử sức ngay với {quizCount} câu hỏi mới!
                </p>
                <div className="row" style={{ justifyContent: 'center', marginTop: 6 }}>
                  <button
                    className="primary"
                    onClick={() => {
                      switchTab('quiz');
                      startOfflineQuiz(quizCount, 'AUTO_WEAK', quizLevel);
                    }}
                  >
                    Làm tiếp {quizCount} câu tự động
                  </button>
                  <button onClick={() => switchTab('recall')}>Về Ôn tập Flashcard</button>
                </div>
              </div>
            ) : (
              <div className="card-box stack-sm" style={{ textAlign: 'center', padding: 28 }}>
                <strong style={{ fontSize: '1.1rem' }}>
                  {weakOnly
                    ? 'Không còn thẻ điểm yếu nào đến hạn!'
                    : remainingReviewsToday === 0 && uncappedDueTotal > 0
                      ? `Đã đạt giới hạn ${effectiveReviewCap} lượt ôn hôm nay!`
                      : unseenTotal > 0 && remainingNewToday === 0
                        ? smartNew.throttled
                          ? smartNew.dailyNewTarget === 0
                            ? 'Đã tạm dừng thẻ mới hôm nay để tránh ngộp!'
                            : `Đã xong ${smartNew.dailyNewTarget} thẻ mới hôm nay (đang bật tự phanh)!`
                          : `Đã hoàn thành định mức ${smartNew.dailyNewTarget} thẻ mới hôm nay!`
                        : 'Đã ôn hết thẻ đến hạn hôm nay!'}
                </strong>
                {pendingIntraday && (
                  <div className="muted" style={{ fontSize: '0.84rem', fontWeight: 500 }}>
                    Còn {pendingIntraday.count} thẻ đang chờ ôn lại sau {pendingIntraday.nextMinutes} phút.
                  </div>
                )}
                <p className="muted" style={{ margin: 0, fontSize: '0.92rem' }}>
                  {remainingReviewsToday === 0 && uncappedDueTotal > 0
                    ? `Vẫn còn ${uncappedDueTotal} thẻ chờ cho phiên sau. Bạn có thể ôn tập lại thẻ vừa học hoặc mở thêm lượt ôn.`
                    : unseenTotal > 0 && remainingNewToday === 0
                      ? `Trong Kho thẻ vẫn còn ${unseenTotal} thẻ mới chờ học. Bạn có thể ôn tập lại thẻ hôm nay để khắc sâu ngay.`
                      : 'Bạn có thể ôn tập lại thẻ vừa học (không phá lịch FSRS), làm đề đo phản xạ hoặc nạp thêm từ mới.'}
                </p>
                <div className="row" style={{ justifyContent: 'center', marginTop: 4 }}>
                  {todayReviewedCards.length > 0 && (
                    <button
                      className="primary"
                      onClick={() =>
                        startCramSession(todayReviewedCards, `${todayReviewedCards.length} thẻ vừa học hôm nay`)
                      }
                    >
                      Ôn tập lại {todayReviewedCards.length} thẻ vừa học
                    </button>
                  )}
                  {weakCards.length > 0 && (
                    <button onClick={() => startCramSession(weakCards, `${weakCards.length} thẻ hay quên`)}>
                      Ôn lại {weakCards.length} thẻ hay quên
                    </button>
                  )}
                  {weakOnly && <button onClick={() => setWeakOnly(false)}>Xem tất cả thẻ</button>}
                  {!weakOnly && remainingReviewsToday === 0 && uncappedDueTotal > 0 && (
                    <button onClick={() => setExtraReviewsToday((n) => n + 10)}>
                      Ôn thêm +10 thẻ hôm nay
                    </button>
                  )}
                  {!weakOnly && remainingReviewsToday !== 0 && unseenTotal > 0 && remainingNewToday === 0 && (
                    <button onClick={() => setExtraNewToday((n) => n + 10)}>
                      Học thêm +10 thẻ mới hôm nay
                    </button>
                  )}
                  <button
                    onClick={() => {
                      switchTab('cards');
                      setShowPackDrawer(true);
                    }}
                  >
                    Kho {TOTAL_PACK_WORDS.toLocaleString('vi-VN')} từ JLPT
                  </button>
                  <button
                    className={todayReviewedCards.length === 0 && unseenTotal === 0 ? 'primary' : ''}
                    onClick={() => switchTab('quiz')}
                  >
                    Luyện đề tự động
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {/* TAB 2: AUTO-ADAPTIVE OFFLINE QUIZ & SIMPLIFIED SKILL PROFILE */}
        {tab === 'quiz' && readiness && promotion && (
          <section className="stack">
            {!quizSession ? (
              <>
                {savedQuizDraft && !savedQuizDraft.finished && (
                  <div className="quiz-draft-banner">
                    <div>
                      <strong style={{ fontSize: '0.94rem', color: 'var(--accent)' }}>
                        ▶ Bài đang làm dở: {savedQuizDraft.title}
                      </strong>
                      <div className="muted" style={{ fontSize: '0.82rem' }}>
                        Đang ở câu {savedQuizDraft.index + 1}/{savedQuizDraft.targetCount} · Đã trả lời{' '}
                        {Object.keys(savedQuizDraft.answers).length} câu
                      </div>
                    </div>
                    <div className="row" style={{ gap: 8 }}>
                      <button
                        type="button"
                        className="primary"
                        style={{ minHeight: 44 }}
                        onClick={() => {
                          pausedMsRef.current = 0;
                          hiddenAtRef.current = null;
                          setQuizSession({ ...savedQuizDraft, questionStartedAt: Date.now() });
                        }}
                      >
                        Tiếp tục ngay
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        style={{ minHeight: 44 }}
                        onClick={() => {
                          setSavedQuizDraft(null);
                          void saveQuizSessionDraft(null);
                        }}
                      >
                        Bỏ nháp
                      </button>
                    </div>
                  </div>
                )}
                <div className="card-box stack">
                  <div className="row-between">
                    <div>
                      <strong style={{ fontSize: '1.08rem' }}>
                        Luyện đề tự động ({trackLabel})
                      </strong>
                      <div className="muted" style={{ fontSize: '0.86rem' }}>
                        {quizSkills.length === 0 && quizLevel === 'ALL'
                          ? isSingleLevelTrack
                            ? weakestSkill
                              ? `Tự chọn câu mới 7 kỹ năng chuẩn ${baseLevel}, ưu tiên ${weakestSkill.skill}.`
                              : `Tự chọn câu mới 7 kỹ năng chuẩn JLPT ${baseLevel} (gồm Ngữ cảnh & Sắp xếp ★).`
                            : weakestSkill
                              ? `Tự chọn câu mới, ưu tiên ${weakestSkill.skill} và tự nâng/hạ ${baseLevel}↔${nextLevel} theo tốc độ.`
                              : `Tự chọn câu mới 7 kỹ năng và tự nâng/hạ ${baseLevel}↔${nextLevel} theo tốc độ làm bài.`
                          : `Đang lọc: ${quizSkills.length === 0 ? 'Tự động điểm yếu' : quizSkills.join(' · ')} · ${
                              quizLevel === 'ALL'
                                ? isSingleLevelTrack
                                  ? `Chỉ ${baseLevel}`
                                  : `Tự động ${baseLevel}↔${nextLevel}`
                                : `Chỉ ${quizLevel}`
                            }.`}
                      </div>
                    </div>
                    <div className="segmented track-switcher" aria-label="Chặng trình độ">
                      {TRACK_OPTIONS.map((opt) => (
                        <button
                          key={opt.track}
                          type="button"
                          className={studyTrack === opt.track ? 'active' : ''}
                          onClick={() => handleSelectTrack(opt.track)}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="stack-sm">
                    <div className="row-between" style={{ fontSize: '0.8rem' }}>
                      <span className="muted">
                        Mục tiêu đề hôm nay:{' '}
                        <strong>
                          {quizAnsweredToday}/{dailyQuizGoal} câu
                        </strong>{' '}
                        ({quizGoalPct}%)
                        {quizAnsweredToday >= dailyQuizGoal && (
                          <span className="tag good" style={{ marginLeft: 6 }}>Đạt mục tiêu</span>
                        )}
                      </span>
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => setShowQuizGoalPanel((v) => !v)}
                        aria-expanded={showQuizGoalPanel}
                        style={{ padding: '2px 7px', fontSize: '0.78rem', color: 'var(--accent)' }}
                      >
                        {showQuizGoalPanel ? 'Thu gọn' : 'Đổi mục tiêu'}
                      </button>
                    </div>
                    <div className="progress-track">
                      <div
                        className={`progress-fill ${quizGoalPct >= 100 ? 'good' : ''}`}
                        style={{ width: `${quizGoalPct}%` }}
                      />
                    </div>
                    {showQuizGoalPanel && (
                      <div className="limits-strip">
                        <div className="row-between">
                          <span className="muted" style={{ fontSize: '0.8rem' }}>
                            Số câu đề mục tiêu mỗi ngày (5–200)
                          </span>
                          <input
                            type="number"
                            min={5}
                            max={200}
                            value={dailyQuizGoal}
                            onChange={(e) => {
                              const parsed = Number(e.target.value);
                              if (Number.isFinite(parsed)) updateDailyQuizGoal(parsed);
                            }}
                            style={{ width: 84, padding: '4px 8px', fontSize: '0.84rem' }}
                          />
                        </div>
                        <div className="preset-row" style={{ marginTop: 0 }}>
                          {[10, 15, 20, 30, 50].map((g) => (
                            <button
                              key={g}
                              type="button"
                              className={`preset-btn ${dailyQuizGoal === g ? 'active' : ''}`}
                              onClick={() => updateDailyQuizGoal(g)}
                            >
                              {g} câu/ngày
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="quiz-cta-row">
                    <div className="segmented" aria-label="Số câu mỗi phiên">
                      {([5, 10, 15, 20, 30] as const).map((cnt) => (
                        <button
                          key={cnt}
                          className={quizCount === cnt ? 'active' : ''}
                          onClick={() => setQuizCount(cnt)}
                        >
                          {cnt}
                        </button>
                      ))}
                    </div>
                    <button
                      className="primary quiz-start-btn"
                      onClick={() => startOfflineQuiz()}
                    >
                      {quizSkills.length === 0 && quizLevel === 'ALL'
                        ? `Bắt đầu ${quizCount} câu tự động`
                        : `Bắt đầu ${quizCount} câu (${
                            quizSkills.length === 0 ? quizLevel : formatQuizSkillSummary(quizSkills)
                          })`}
                    </button>
                  </div>

                  <div className="row-between" style={{ paddingTop: 2 }}>
                    <button
                      type="button"
                      className="ghost"
                      onClick={() => setShowQuizOptions((v) => !v)}
                      aria-expanded={showQuizOptions}
                      style={{ fontSize: '0.84rem', padding: '4px 8px' }}
                    >
                      {showQuizOptions ? 'Thu gọn tùy chọn ▴' : 'Tùy chọn kỹ năng / cấp độ ▾'}
                      {(quizSkills.length > 0 || quizLevel !== 'ALL') && !showQuizOptions && (
                        <span className="tag n3" style={{ marginLeft: 6 }}>
                          {quizSkills.length > 0 ? `${quizSkills.length} kỹ năng` : 'Đang lọc'}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      className="ghost"
                      onClick={startPlacementCheck}
                      style={{ fontSize: '0.84rem', padding: '4px 8px' }}
                    >
                      {readiness.hasPlacement ? 'Định vị lại (20 câu)' : 'Định vị chuẩn (20 câu)'}
                    </button>
                  </div>

                  {showQuizOptions && (
                    <div className="limits-strip">
                      <div className="stack-sm">
                        <div className="row-between">
                          <span className="muted" style={{ fontSize: '0.8rem' }}>
                            Kỹ năng (tick chọn nhiều mục hoặc chọn Tự động)
                          </span>
                          {(quizSkills.length > 0 || quizLevel !== 'ALL') && (
                            <button
                              type="button"
                              className="ghost"
                              onClick={() => {
                                setQuizSkills([]);
                                setQuizLevel('ALL');
                              }}
                              style={{ fontSize: '0.78rem', padding: '2px 6px', color: 'var(--accent)' }}
                            >
                              Về tự động
                            </button>
                          )}
                        </div>
                        <div className="pill-row">
                          <button
                            type="button"
                            aria-pressed={quizSkills.length === 0}
                            className={`preset-btn ${quizSkills.length === 0 ? 'active' : ''}`}
                            onClick={() => setQuizSkills([])}
                          >
                            {quizSkills.length === 0 ? '✓ ' : ''}Tự động{weakestSkill ? ` (${weakestSkill.skill})` : ''}
                          </button>
                          {ALL_SKILLS.map((s) => {
                            const checked = quizSkills.includes(s);
                            return (
                              <button
                                key={s}
                                type="button"
                                aria-pressed={checked}
                                className={`preset-btn ${checked ? 'active' : ''}`}
                                onClick={() => toggleQuizSkill(s)}
                              >
                                {checked ? '☑ ' : '☐ '}
                                {s}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div className="stack-sm">
                        <span className="muted" style={{ fontSize: '0.8rem' }}>Cấp độ</span>
                        <div className="pill-row">
                          {isSingleLevelTrack ? (
                            <span className="preset-btn active" style={{ cursor: 'default' }}>
                              Chỉ {baseLevel} (thuần)
                            </span>
                          ) : (
                            (
                              [
                                { value: 'ALL' as const, label: `Tự động ${baseLevel}↔${nextLevel}` },
                                { value: baseLevel, label: `Chỉ ${baseLevel}` },
                                { value: nextLevel, label: `Chỉ ${nextLevel}` },
                              ]
                            ).map((opt) => (
                              <button
                                key={opt.value}
                                type="button"
                                className={`preset-btn ${quizLevel === opt.value ? 'active' : ''}`}
                                onClick={() => setQuizLevel(opt.value)}
                              >
                                {opt.label}
                              </button>
                            ))
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Simplified Real Skill Profile + Level-Up Readiness */}
                <div className="card-box stack">
                  <div className="row-between">
                    <div className="row">
                      <strong>Hồ sơ năng lực ({trackLabel})</strong>
                      {readiness.totalQuizAttempts > 0 && (
                        <span className="muted" style={{ fontSize: '0.82rem' }}>
                          {readiness.totalQuizAttempts} câu
                        </span>
                      )}
                    </div>
                    {weakestSkill ? (
                      <span className="tag weak">Ưu tiên: {weakestSkill.skill}</span>
                    ) : (
                      <span className="muted" style={{ fontSize: '0.82rem' }}>Chưa có dữ liệu</span>
                    )}
                  </div>

                  <div className={`metric-grid ${isSingleLevelTrack ? '' : 'three'}`}>
                    <div className="metric-tile">
                      <small className="muted">{baseLevel}</small>
                      <div className="metric-value">
                        {readiness.levelScores[baseLevel] === null ? '—' : `${readiness.levelScores[baseLevel]}%`}
                      </div>
                      <small className="muted">
                        {readiness.levelScores[baseLevel] === null
                          ? 'Chưa đo'
                          : readiness.levelScores[baseLevel]! >= 80
                            ? 'Vững'
                            : readiness.levelScores[baseLevel]! >= 60
                              ? 'Đang lên'
                              : 'Cần ôn'}
                      </small>
                    </div>
                    {!isSingleLevelTrack && (
                      <div className="metric-tile">
                        <small className="muted">{nextLevel}</small>
                        <div className="metric-value">
                          {readiness.levelScores[nextLevel] === null ? '—' : `${readiness.levelScores[nextLevel]}%`}
                        </div>
                        <small className="muted">
                          {readiness.levelScores[nextLevel] === null
                            ? 'Chưa đo'
                            : readiness.levelScores[nextLevel]! >= 80
                              ? 'Sẵn sàng'
                              : readiness.levelScores[nextLevel]! >= 60
                                ? 'Đang lên'
                                : 'Cần ôn'}
                        </small>
                      </div>
                    )}
                    <div className="metric-tile">
                      <small className="muted">Tốc độ</small>
                      <div className="metric-value">
                        {readiness.avgResponseSec === null ? '—' : `${readiness.avgResponseSec}s`}
                      </div>
                      <small className="muted">
                        {readiness.avgResponseSec === null
                          ? `Mục tiêu ≤${promotion.maxAvgSec}s`
                          : readiness.avgResponseSec <= promotion.maxAvgSec
                            ? 'Đạt chuẩn'
                            : 'Hơi chậm'}
                      </small>
                    </div>
                  </div>

                  {/* Transparent Level-Up Detection Bar */}
                  <div className={`promotion-box ${promotion.readyToPromote ? 'ready' : ''}`}>
                    <div className="row-between">
                      <strong style={{ fontSize: '0.88rem' }}>
                        {promotion.readyToPromote
                          ? isSingleLevelTrack
                            ? `Đã vững chuẩn JLPT ${baseLevel} (${promotion.accuracyPct}%${
                                promotion.avgResponseSec !== null ? ` · ${promotion.avgResponseSec}s` : ''
                              })!`
                            : `Đã vững ${baseLevel} (${promotion.accuracyPct}%${
                                promotion.avgResponseSec !== null ? ` · ${promotion.avgResponseSec}s` : ''
                              }) — Sẵn sàng lên ${nextLevel}!`
                          : isSingleLevelTrack
                            ? `Điều kiện đạt chuẩn JLPT ${baseLevel}`
                            : `Điều kiện tự nhận biết lên ${nextLevel}`}
                      </strong>
                      <span className={`tag ${promotion.readyToPromote ? 'good' : 'n3'}`}>
                        {promotion.progressPct}%
                      </span>
                    </div>
                    <div className="progress-track">
                      <div
                        className={`progress-fill ${promotion.readyToPromote ? 'good' : ''}`}
                        style={{ width: `${promotion.progressPct}%` }}
                      />
                    </div>
                    {promotion.readyToPromote ? (
                      nextTrack ? (
                        <div className="row-between" style={{ marginTop: 2 }}>
                          <span className="muted" style={{ fontSize: '0.8rem' }}>
                            Đạt đủ 4 tiêu chí: ≥{promotion.requiredAttempts} câu {baseLevel}, ≥{promotion.requiredSkills} kỹ năng, ≥{promotion.requiredAccuracyPct}%, ≤{promotion.maxAvgSec}s.
                          </span>
                          <button
                            type="button"
                            className="primary"
                            style={{ padding: '5px 11px', fontSize: '0.82rem' }}
                            onClick={() => handleSelectTrack(nextTrack, { enrollStarter: true, applyLevelFilter: true })}
                          >
                            Lên chặng {formatTrackLabel(TRACK_PAIRS[nextTrack][0], TRACK_PAIRS[nextTrack][1])}
                          </button>
                        </div>
                      ) : (
                        <div className="muted" style={{ fontSize: '0.8rem' }}>
                          Bạn đã đạt chuẩn vững JLPT N1 — tiếp tục giữ nhịp luyện đề thực chiến mỗi ngày!
                        </div>
                      )
                    ) : (
                      <div className="muted" style={{ fontSize: '0.8rem' }}>
                        {promotion.missingReasons.slice(0, 2).join(' · ')}
                        {!isSingleLevelTrack && promotion.nextLevelPct !== null
                          ? ` · Thử sức ${nextLevel}: ${promotion.nextLevelPct}%`
                          : ''}
                      </div>
                    )}
                  </div>

                  <div className="skill-bar-list">
                    {skillProfile.map((s) => {
                      const isPriority = weakestSkill?.skill === s.skill;
                      return (
                        <div key={s.skill} className={`skill-bar-row ${isPriority ? 'priority' : ''}`}>
                          <div className="skill-bar-name">
                            <strong>{s.skill}</strong>
                            {s.quizTotal > 0 && (
                              <small className="muted">
                                {s.quizCorrect}/{s.quizTotal}
                              </small>
                            )}
                          </div>
                          <div className="progress-track">
                            <div
                              className={`progress-fill ${
                                s.score === null ? '' : s.score >= 80 ? 'good' : s.score >= 60 ? 'warn' : 'weak'
                              }`}
                              style={{ width: `${s.score ?? 0}%` }}
                            />
                          </div>
                          <span className="skill-bar-score">
                            {s.score === null ? '—' : `${s.score}%`}
                          </span>
                          <button
                            type="button"
                            className="skill-bar-btn"
                            onClick={() => startOfflineQuiz(quizCount, s.skill, quizLevel)}
                          >
                            Luyện
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {readiness.topConfusions.length > 0 && (
                    <div className="stack-sm">
                      <button
                        type="button"
                        className="ghost row-between"
                        onClick={() => setShowConfusions((v) => !v)}
                        aria-expanded={showConfusions}
                        style={{ width: '100%', padding: '6px 8px', fontSize: '0.86rem' }}
                      >
                        <strong>Hay nhầm gần đây ({Math.min(5, readiness.topConfusions.length)})</strong>
                        <span className="muted">{showConfusions ? 'Thu gọn ▴' : 'Xem ▾'}</span>
                      </button>
                      {showConfusions &&
                        readiness.topConfusions.slice(0, 5).map((c) => (
                          <div key={c.key} className="confusion-row">
                            <div>
                              <span className={`tag ${levelTagClass(c.level)}`} style={{ marginRight: 6 }}>
                                {c.level}
                              </span>
                              <strong style={{ fontFamily: 'var(--jp-font)' }}>{c.itemFront}</strong>:{' '}
                              <span style={{ color: 'var(--again)' }}>{c.chosenOption}</span> →{' '}
                              <span style={{ color: 'var(--good)', fontWeight: 600 }}>{c.correctOption}</span>
                            </div>
                            <span className="tag weak">×{c.count}</span>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              </>
            ) : quizSession.finished ? (
              <QuizSummaryCard
                quizSession={quizSession}
                drillCount={drillCards.length}
                quizCount={quizCount}
                onPushMissed={pushMissedQuestionsToDrillBox}
                onOpenDrillTab={() => {
                  setQuizSession(null);
                  setCramQueue([]);
                  switchTab('drill');
                }}
                onStartNextAuto={() => startOfflineQuiz(quizCount, 'AUTO_WEAK', quizLevel)}
                onBackToProfile={() => setQuizSession(null)}
              />
            ) : (
              <QuizActiveCard
                quizSession={quizSession}
                seenQuestionIds={seenQuestionIds}
                readingFuriganaOverride={readingFuriganaOverride}
                kanjiHvMap={kanjiHvMap}
                offlineVocabDict={offlineVocabDict}
                speakingKey={speakingKey}
                speechSlow={speechSlow}
                tappedGloss={tappedGloss}
                activeCards={activeCards}
                lastCreditedFront={lastCreditedFront}
                onSetReadingFuriganaOverride={(next) => setReadingFuriganaOverride(next)}
                onSpeak={handleSpeak}
                onToggleSpeechSlow={toggleSpeechSpeed}
                onSetTappedGloss={setTappedGloss}
                onSaveReadingGloss={handleSaveReadingGloss}
                onSelectOption={selectQuizOption}
                onPauseExit={() => {
                  stopJapaneseSpeech();
                  setTappedGloss(null);
                  if (quizSession && !quizSession.finished) {
                    setSavedQuizDraft(quizSession);
                    void saveQuizSessionDraft(quizSession);
                    notify('Đã tạm dừng & lưu tiến độ bài luyện đề — bấm Tiếp tục để làm tiếp.');
                  }
                  setQuizSession(null);
                }}
                onNextStep={nextQuizStep}
              />
            )}
          </section>
        )}

        {/* TAB 3 & 4: CARD LIBRARY (KHO THẺ) & BACKUP (SAO LƯU) */}
        {(tab === 'cards' || tab === 'sync') && (
          <CardsView
            mode={tab === 'sync' ? 'sync' : 'cards'}
            activeCards={activeCards}
            filteredCards={filteredCards}
            visibleCards={visibleCards}
            visibleCardCount={visibleCardCount}
            pageSize={CARDS_PAGE_SIZE}
            showPackDrawer={showPackDrawer}
            packBusy={packBusy}
            synonymBusy={synonymBusy}
            grammarBusy={grammarBusy}
            showCardForm={showCardForm}
            editingCardId={editingCardId}
            cardForm={cardForm}
            formKanjiHv={formKanjiHv}
            cardSearch={cardSearch}
            cardFilterLevel={cardFilterLevel}
            newCardsPerDay={state.newCardsPerDay}
            maxReviewsSetting={maxReviewsSetting}
            newReviewedToday={newReviewedToday}
            csvInputRef={csvInputRef}
            mergeInputRef={mergeInputRef}
            replaceInputRef={replaceInputRef}
            onTogglePackDrawer={() => setShowPackDrawer((v) => !v)}
            onClosePackDrawer={() => setShowPackDrawer(false)}
            onSwitchToSync={() => switchTab('sync')}
            onSwitchToCards={() => switchTab('cards')}
            onOpenNewCardForm={openNewCardForm}
            onOpenEditCardForm={openEditCardForm}
            onDeleteCard={deleteCard}
            onSaveCard={saveCard}
            onCloseCardForm={() => setShowCardForm(false)}
            onUpdateCardForm={setCardForm}
            onEnrollPack={handleEnrollPack}
            onEnrollSynonyms={handleEnrollSynonyms}
            onEnrollGrammar={handleEnrollGrammar}
            onCsvImport={handleCsvImport}
            onCardSearchChange={(value) => {
              setCardSearch(value);
              setVisibleCardCount(CARDS_PAGE_SIZE);
            }}
            onCardFilterLevelChange={(value) => {
              setCardFilterLevel(value);
              setVisibleCardCount(CARDS_PAGE_SIZE);
            }}
            onLoadMoreCards={() => setVisibleCardCount((n) => n + CARDS_PAGE_SIZE)}
            onExportJson={handleExport}
            onImportJson={handleImportFile}
            onUpdateLimits={updateReviewLimits}
          />
        )}
      </main>

      <BottomNav
        tab={tab}
        totalDue={totalDue}
        drillCount={drillCards.length}
        activeCardsCount={activeCards.length}
        quizAnsweredToday={quizAnsweredToday}
        dailyQuizGoal={dailyQuizGoal}
        onSwitchTab={switchTab}
      />
    </div>
  );
}
