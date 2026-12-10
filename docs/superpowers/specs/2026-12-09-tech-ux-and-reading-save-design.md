# Design Spec: Tech/UX Optimization & 1-Tap Reading-to-Flashcard

**Date:** 2026-12-09
**Project:** `nihongo-path` (Android-first Offline JLPT Study App)
**Status:** Approved

## Intent & Goals
Improve cold-start speed, maintainability, mobile ergonomics, and reading-to-SRS retention without bloating the 3-tab offline experience:
1. **Lazy-load static quiz banks (`quizBank` & `synonymBank`)** so initial boot JS drops from ~1.46 MB to ~300 KB.
2. **Modularize `App.tsx` (3,966 lines)** into clean view modules (`TopBar`, `RecallView`, `QuizView`, `CardsView`, `SettingsModal`) keeping centralized state (zero extra state libraries).
3. **Persist unfinished `quizSession` in IndexedDB + handle Android hardware Back (`@capacitor/app`)** cleanly by priority (popovers/modals → exit quiz keeping saved draft → non-home tab to `Ôn tập` → minimize/exit app).
4. **Dark Mode + ≥44×44 px touch targets** (`☀️/🌙` toggle following OS default, applied before first paint; explicitly **no** font-size `A-/A+` control).
5. **1-tap `+ Lưu thẻ` inside Reading tap-to-gloss popover**: extracts the surrounding Japanese sentence from the passage as example, dedupes by `front + reading`, prioritizes at top of FSRS queue, and shows `✓ Đã lưu` once present.

## Non-Goals
- No font-size adjuster buttons.
- No social/gamification/new top-level tabs.
- No iOS build work (deferred per earlier decision).

## Approach Chosen
- Dynamic `import('./quizBank')` and `import('./synonymBank')` with cached module promises; keep static `SYNONYM_PACK_TOTAL = 200` constant so `Kho thẻ` never eagerly loads `synonymBank.ts`.
- Store unfinished `QuizSession` under separate IndexedDB key `nihongo-path:quiz-session:v1` in `src/sync.ts` (cleared on finish/explicit reset, restored on boot so backgrounded/Back-exited quizzes resume cleanly).
- Install `@capacitor/app@^7` (matching `@capacitor/core@^7.4.3`) and route `backButton` through a pure testable `resolveBackAction()` helper.
- Pure `[data-theme="dark"]` CSS tokens in `src/styles.css` + tiny inline boot script in `index.html` to eliminate white flash on dark Android devices.
- Pure tested helpers `extractSentenceForWord()` and `buildCardFromReadingGloss()` for 1-tap Reading word saving.
