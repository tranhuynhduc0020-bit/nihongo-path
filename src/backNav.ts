export type NavTab = 'recall' | 'drill' | 'quiz' | 'cards' | 'sync';

export interface BackNavContext {
  hasGlossPopover: boolean;
  hasOpenModal: boolean;
  hasActiveQuiz: boolean;
  hasActiveCram?: boolean;
  isCardRevealed?: boolean;
  tab: NavTab;
}

export type BackAction =
  | 'close-gloss'
  | 'close-modal'
  | 'exit-quiz-keep-draft'
  | 'exit-cram'
  | 'hide-answer'
  | 'go-cards'
  | 'go-recall'
  | 'confirm-exit'
  | 'exit-app';

/** Double-back exit confirmation window (ms) on Android root Recall tab. */
export const DOUBLE_BACK_EXIT_WINDOW_MS = 2200;

/** Resolve Android hardware Back button action in strict UX priority order. */
export function resolveBackAction(ctx: BackNavContext): BackAction {
  if (ctx.tab === 'quiz' && ctx.hasActiveQuiz && ctx.hasGlossPopover) return 'close-gloss';
  if (ctx.hasOpenModal) return 'close-modal';
  if (ctx.tab === 'quiz' && ctx.hasActiveQuiz) return 'exit-quiz-keep-draft';
  if (ctx.tab === 'recall' && ctx.hasActiveCram) return 'exit-cram';
  if (ctx.tab === 'sync') return 'go-cards';
  if (ctx.tab !== 'recall') return 'go-recall';
  if (ctx.isCardRevealed) return 'hide-answer';
  return 'confirm-exit';
}

/** Pure double-back exit confirmation evaluator (second press within 2.2s exits). */
export function evaluateDoubleBackExit(
  lastPressAt: number | null,
  nowMs: number,
  windowMs = DOUBLE_BACK_EXIT_WINDOW_MS,
): { shouldExit: boolean; nextLastPressAt: number | null } {
  if (lastPressAt !== null && nowMs - lastPressAt >= 0 && nowMs - lastPressAt <= windowMs) {
    return { shouldExit: true, nextLastPressAt: null };
  }
  return { shouldExit: false, nextLastPressAt: nowMs };
}
