import type { Card as FsrsCard } from 'ts-fsrs';

export type JlptLevel = 'N5' | 'N4' | 'N3' | 'N2' | 'N1' | 'Khác';
export type QuizLevel = 'N5' | 'N4' | 'N3' | 'N2' | 'N1';
export type StudyTrack = 'N5' | 'N4' | 'N3' | 'N2' | 'N1';
export type CardKind = 'Từ vựng' | 'Kanji' | 'Ngữ pháp';
export type SkillArea =
  | 'Kanji'
  | 'Từ vựng'
  | 'Đồng nghĩa'
  | 'Ngữ pháp'
  | 'Ngữ cảnh'
  | 'Sắp xếp ★'
  | 'Đọc hiểu';
export type RecallGrade = 1 | 2 | 3 | 4; // 1=Again, 2=Hard, 3=Good, 4=Easy
export type RetentionPreset = 'light' | 'balanced' | 'strict'; // FSRS target recall: 85% / 87% / 90%

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface Milestone {
  id: string;
  title: string;
  level: JlptLevel;
  description: string;
  order: number;
  targetDate?: string;
  tasks: ChecklistItem[];
  updatedAt: number;
  deletedAt?: number;
}

export interface StudyCard {
  id: string;
  front: string;
  reading: string;
  meaning: string;
  example: string;
  exampleReading?: string;
  exampleMeaning: string;
  notes: string;
  level: JlptLevel;
  kind: CardKind;
  milestoneId: string;
  fsrs: FsrsCard;
  /** Optional priority timestamp for user-added New cards so they jump to the front of today's queue. */
  priority?: number;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}

export interface ReviewLog {
  id: string;
  cardId: string;
  grade: RecallGrade;
  reviewedAt: number;
  isFirstReview?: boolean;
}

export interface QuizCardDraft {
  front: string;
  reading: string;
  meaning: string;
  example: string;
  exampleReading?: string;
  exampleMeaning: string;
  notes: string;
  kind: CardKind;
}

export interface ReadingSentence {
  /** Japanese sentence using inline ruby notation: 暗記[あんき]は一度[いちど]に... */
  ruby: string;
  vi: string;
  isEvidence?: boolean;
  signpost?: string;
}

export interface ReadingGlossItem {
  word: string;
  reading: string;
  hv: string;
  meaning: string;
  /** True for curated passage-specific key vocabulary (gets subtle underline cue). */
  isKey?: boolean;
}

export interface ReadingMeta {
  tier: 1 | 2 | 3;
  tierLabel: string;
  sentences: ReadingSentence[];
  glossary: ReadingGlossItem[];
  signpostTip: string;
  trapNotes: string[];
}

export interface StarOrderMeta {
  /** Exact 4 sentence chunks in their uniquely valid grammatical order. */
  ordered: [string, string, string, string];
  /** 0-based index of the ★ position inside `ordered`. */
  starSlot: 0 | 1 | 2 | 3;
  /** Step-by-step Vietnamese grammar breakdown explaining each link in the chain. */
  chainNotes: string[];
}

export interface QuizQuestion {
  id: string;
  level: QuizLevel;
  skill: SkillArea;
  prompt: string;
  passage?: string;
  sentenceReading?: string; // Full Hiragana of the Japanese sentence/passage for Kanji reading practice
  sentenceMeaning?: string; // Full Vietnamese translation of the Japanese sentence/passage
  readingMeta?: ReadingMeta; // Structured ruby sentences, tap-to-gloss vocab, signpost tip & trap breakdown
  optionTraps?: string[]; // Curated per-distractor Vietnamese trap explanations (e.g. Ngữ cảnh)
  starMeta?: StarOrderMeta; // Curated step-by-step ordering chain for Sắp xếp ★ questions
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
  explanation: string;
  cardDraft: QuizCardDraft;
  createdAt: number;
  source: 'builtin' | 'ai';
}

export interface QuizAttempt {
  id: string;
  questionId: string;
  level: QuizLevel;
  skill: SkillArea;
  correct: boolean;
  selectedIndex: number;
  answeredAt: number;
  responseMs?: number;
  chosenOption?: string;
  correctOption?: string;
  itemFront?: string;
  isPlacement?: boolean;
}

export interface ConfusionCardDraft extends QuizCardDraft {
  level: QuizLevel;
}

export interface AiAssessment {
  id: string;
  createdAt: number;
  n3Estimate: number;
  n2Estimate: number;
  summary: string;
  topGaps: string[];
  next7DaysPlan: string[];
  confusionCards: ConfusionCardDraft[];
  followUpQuestions: QuizQuestion[];
  appliedAt?: number;
}

/** Temporary separated card for drilling missed quiz items; disappears once recalled. */
export interface DrillCard extends QuizCardDraft {
  id: string;
  level: QuizLevel;
  skill: SkillArea;
  addedAt: number;
}

export interface BacklogSpreadRecord {
  date: string;
  level: JlptLevel | 'ALL';
  movedCount: number;
  movedByLevel?: Partial<Record<JlptLevel, number>>;
}

export interface AppState {
  schemaVersion: 1;
  dailyGoal: number;
  newCardsPerDay: number;
  maxReviewsPerDay?: number; // 0 or undefined = unlimited
  retentionPreset?: RetentionPreset; // FSRS recall target: light(85%) | balanced(87%) | strict(90%)
  smartThrottleEnabled?: boolean; // default true; allow hardcore learners to opt out of auto new-card throttle
  restDays?: number[]; // JS weekday indices (0=Sun..6=Sat) that preserve streak and are skipped by backlog spread
  restDayDates?: string[]; // Frozen past YYYY-MM-DD rest dates captured when restDays changes so shift workers keep prior streak
  dailyQuizGoal?: number; // target quiz questions per day (default 20)
  studyTrack?: StudyTrack; // active study track: 'N5'(N5->N4) | 'N4'(N4->N3) | 'N3'(N3->N2) | 'N2'(N2->N1) | 'N1'(N1 thuần)
  filterLevel?: JlptLevel | 'ALL'; // persists user's Recall deck level filter across restarts
  backlogSpread?: BacklogSpreadRecord; // remembers today's spread count so Smart Throttle stays locked after spreading
  onboarded?: boolean; // true once user chooses starting level or already has history
  settingsUpdatedAt: number;
  milestones: Milestone[];
  cards: StudyCard[];
  reviewLogs: ReviewLog[];
  questionBank: QuizQuestion[];
  quizAttempts: QuizAttempt[];
  aiAssessments: AiAssessment[];
  drillCards?: DrillCard[];
}

export interface SyncPayload extends AppState {
  exportedAt: string;
}

export interface MergeSummary {
  milestonesAdded: number;
  milestonesUpdated: number;
  cardsAdded: number;
  cardsUpdated: number;
  logsAdded: number;
  questionsAdded: number;
  attemptsAdded: number;
  assessmentsAdded: number;
}

export interface SkillStat {
  skill: SkillArea;
  score: number | null; // null = no data yet
  quizTotal: number;
  quizCorrect: number;
  weakCards: number;
  leechCards: number;
  avgResponseSec: number | null;
  slowCount: number;
  totalSignals: number;
}

export interface ConfusionEntry {
  key: string;
  itemFront: string;
  chosenOption: string;
  correctOption: string;
  skill: SkillArea;
  level: QuizLevel;
  count: number;
  lastSeenAt: number;
}

export type ConfidenceLevel = 'none' | 'low' | 'medium' | 'high';

export interface LevelPromotionStatus {
  baseLevel: StudyTrack;
  nextLevel: QuizLevel;
  attemptsCount: number;
  requiredAttempts: number;
  skillsCovered: number;
  requiredSkills: number;
  accuracyPct: number | null;
  requiredAccuracyPct: number;
  avgResponseSec: number | null;
  maxAvgSec: number;
  nextLevelAttempts: number;
  nextLevelPct: number | null;
  readyToPromote: boolean;
  progressPct: number;
  missingReasons: string[];
}

export interface ReadinessSummary {
  n3Score: number | null;
  n2Score: number | null;
  levelScores: Record<QuizLevel, number | null>;
  masteredCount: number; // FSRS stability >= 14 days
  shortTermCount: number; // reviewed, stability < 14 days
  newCount: number;
  leechCount: number;
  slowAnswerCount: number;
  avgResponseSec: number | null;
  hasPlacement: boolean;
  totalQuizAttempts: number;
  minSkillQuizAttempts: number;
  confidence: ConfidenceLevel;
  topConfusions: ConfusionEntry[];
}
