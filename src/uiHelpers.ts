import type { QuizLevelChoice } from './offlineQuizGen';
import type { CardKind, JlptLevel, QuizQuestion, StudyTrack } from './types';

export interface QuizSession {
  title: string;
  isPlacement: boolean;
  targetCount: number;
  questions: QuizQuestion[];
  index: number;
  questionStartedAt: number;
  answers: Record<string, { selectedIndex: number; responseMs: number }>;
  finished: boolean;
  pushedToCards: boolean;
  adaptive?: {
    reserves: Partial<Record<QuizLevelChoice, QuizQuestion[]>>;
    baseLevel: StudyTrack;
    nextLevel: QuizLevelChoice;
    currentLevel: QuizLevelChoice;
    fastStreak: number;
    shiftNote?: string;
  };
}

export interface CardFormState {
  front: string;
  reading: string;
  meaning: string;
  example: string;
  exampleMeaning: string;
  notes: string;
  level: JlptLevel;
  kind: CardKind;
}

export function resolveFullSentence(q: QuizQuestion): string {
  if (q.passage) return q.passage;
  if (q.starMeta || q.skill === 'Sắp xếp ★') {
    return q.cardDraft.example || q.cardDraft.front;
  }
  const blankRe = /[（(]\s*[）)]|_{2,}|＿{2,}/;
  if (blankRe.test(q.prompt)) {
    return q.prompt.replace(blankRe, q.options[q.correctIndex]);
  }
  return q.cardDraft.example || q.cardDraft.front;
}

export function primaryHanViet(hv: string): string {
  return hv.split(/[/,;]/)[0].trim().toUpperCase();
}

export function levelTagClass(level: JlptLevel): string {
  switch (level) {
    case 'N5':
      return 'n5';
    case 'N4':
      return 'n4';
    case 'N3':
      return 'n3';
    case 'N2':
      return 'n2';
    case 'N1':
      return 'n1';
    default:
      return '';
  }
}
