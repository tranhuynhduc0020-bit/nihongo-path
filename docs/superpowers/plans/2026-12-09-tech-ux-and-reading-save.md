# Tech/UX Optimization & 1-Tap Reading-to-Flashcard Implementation Plan

> **For agentic workers:** Follow TDD (`test-driven-development`): write failing tests first, verify failure, implement minimal code, verify green, then verify full build + live MuMu APK (`verification-before-completion`).

**Goal:** Reduce initial boot JS by lazy-loading quiz banks, modularize `App.tsx`, persist unfinished `quizSession` to IndexedDB with native Android Back handling, add Dark Mode + ≥44px touch targets (without font-size buttons), and add 1-tap `+ Lưu thẻ` inside Reading tap-to-gloss.

**Architecture:** Extract pure testable helpers (`src/readingSave.ts`, `src/quizBankLoader.ts`, `src/theme.ts`, `src/backNav.ts`) + IndexedDB quiz-draft storage in `src/sync.ts`. Split `src/App.tsx` views cleanly into `src/components/` (`TopBar.tsx`, `LimitsPanel.tsx`, `QuizView.tsx`, `CardsView.tsx`) keeping centralized React state in `App.tsx`.

**Tech Stack:** React 19, TypeScript 5.8, Vite 6, Vitest 3, Capacitor 7 (`@capacitor/app`), IndexedDB.

**Spec:** `docs/superpowers/specs/2026-12-09-tech-ux-and-reading-save-design.md`

## Global Constraints
- Explicitly NO font-size adjuster (`A- / A+`) UI.
- Preserve all existing 31 Vitest tests and existing MuMu IndexedDB user data.
- Keep 100% offline behavior (lazy chunks bundled inside APK `assets/`).
- Dedupe saved cards by `front + reading` (preserving N1 alternate readings).
- Never touch physical phone `f96f089e`; test strictly on MuMu `127.0.0.1:16384`.

## Review Focus
1. Tapping a word in a Reading passage with inline ruby markup (`延長[えんちょう]`) must extract a clean plain-Japanese sentence (no `[rt]` brackets) for `example` and never crash on empty/single-sentence passages.
2. Tapping `+ Lưu thẻ` on a word already present with the same `front + reading` must refuse duplicate insertion, while allowing an alternate reading of the same Kanji.
3. Restoring a corrupt, finished, or empty `quizSession` draft from IndexedDB must safely return `null` instead of crashing boot.
4. Android Back button pressed while `tappedGloss` popover or a modal is open must close the overlay first without kicking the user out of their quiz or app.
5. Dark Mode initial load must apply `data-theme="dark"` synchronously before React mounts so Android WebView shows zero white flash.

---

### Task 1: Pure Helpers with TDD (`readingSave`, `backNav`, `theme`, `quizBankLoader`, `sync` quiz draft)
**Files:**
- Create: `src/readingSave.ts`, `src/backNav.ts`, `src/theme.ts`, `src/quizBankLoader.ts`
- Modify: `src/sync.ts` (add `saveQuizSessionDraft`, `loadQuizSessionDraft`, `clearQuizSessionDraft`)
- Test: `src/uxUpgrades.test.ts`

**Interfaces:**
- `extractSentenceForWord(passage: string, word: string): string`
- `hasCardFrontReading(cards: Pick<StudyCard, 'front' | 'reading' | 'deletedAt'>[], front: string, reading: string): boolean`
- `buildCardFromReadingGloss(params: { gloss: ReadingGlossItem; passage: string; level: JlptLevel; now?: Date }): StudyCard`
- `resolveBackAction(ctx: BackNavContext): BackAction`
- `resolveInitialTheme(saved: string | null, prefersDark: boolean): ThemeMode`
- `loadBuiltinQuestions(): Promise<QuizQuestion[]>` & `loadSynonymQuestions(): Promise<QuizQuestion[]>` & `SYNONYM_PACK_TOTAL = 200`
- `saveQuizSessionDraft<T>(draft: T | null): Promise<void>` & `loadQuizSessionDraft<T>(): Promise<T | null>`

- [ ] Step 1: Write failing tests in `src/uxUpgrades.test.ts` covering all 5 Review Focus cases.
- [ ] Step 2: Run `npx vitest run src/uxUpgrades.test.ts` and confirm RED failure.
- [ ] Step 3: Implement minimal modules (`src/readingSave.ts`, `src/backNav.ts`, `src/theme.ts`, `src/quizBankLoader.ts`) and `sync.ts` draft helpers.
- [ ] Step 4: Run `npx vitest run` and verify all tests GREEN.

### Task 2: Dark Mode Palette, No-Flash Boot & ≥44px Touch Targets
**Files:**
- Modify: `index.html`, `src/styles.css`
- [ ] Add synchronous theme boot script in `index.html`.
- [ ] Add full `[data-theme="dark"]` CSS variable overrides + surface/tag/rating/popover dark styles in `src/styles.css`.
- [ ] Upgrade `.preset-btn`, `.gloss-popover button`, `.topbar` icon toggle, and action buttons to `min-height: 44px` touch targets.

### Task 3: Lazy-Load Banks, Persist `quizSession`, Android Back & 1-Tap Reading `+ Lưu thẻ` + Modular Views
**Files:**
- Create: `src/components/TopBar.tsx`, `src/components/LimitsPanel.tsx`, `src/components/QuizView.tsx`, `src/components/CardsView.tsx`
- Modify: `src/App.tsx`, `package.json` (`@capacitor/app`)
- [ ] Replace eager `BUILTIN_QUESTIONS` & `SYNONYM_QUESTIONS` imports with `loadBuiltinQuestions()` & `loadSynonymQuestions()` + `SYNONYM_PACK_TOTAL`.
- [ ] Hydrate & auto-save unfinished `quizSession` via `loadQuizSessionDraft` / `saveQuizSessionDraft`; clear on finish/reset.
- [ ] Register Capacitor `App.addListener('backButton', ...)` routed through `resolveBackAction`.
- [ ] Wire `+ Lưu thẻ` / `✓ Đã lưu` button in Reading `.gloss-popover` using `buildCardFromReadingGloss` + `hasCardFrontReading`.
- [ ] Extract `TopBar`, `LimitsPanel`, `QuizView`, `CardsView` from `App.tsx`.

### Task 4: Build, Bundle Split Verification, Full Test Suite & Live MuMu APK Verification
- [ ] Run `npm test` (all old + new tests pass).
- [ ] Run `npm run build` and verify initial `dist/assets/index-*.js` shrank drastically and `quizBank-*.js` is a separate lazy chunk.
- [ ] Run `npx cap sync android` + Gradle `assembleDebug` + install APK on MuMu (`127.0.0.1:16384`).
- [ ] Verify LIVE on MuMu with screenshots (`read_file`): Light mode, Dark mode toggle, Reading `+ Lưu thẻ`, mid-quiz draft resume & Android Back button, 0 console/WebView errors.
