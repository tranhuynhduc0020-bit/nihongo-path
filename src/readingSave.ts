import { rubyToHiragana, stripRuby } from './readingRuby';
import { createInitialFsrs } from './srs';
import type { JlptLevel, ReadingGlossItem, StudyCard } from './types';

export interface ReadingSentenceBrief {
  ruby?: string;
  vi?: string;
}

export interface BuildCardFromReadingGlossParams {
  gloss: ReadingGlossItem;
  passage: string;
  level: JlptLevel;
  now?: Date;
  sentences?: ReadonlyArray<ReadingSentenceBrief>;
}

const INLINE_RUBY_RE = /\[[^\]]+\]/g;

/** Strip inline reading brackets like 対象[たいしょう] -> 対象 */
function stripInlineRuby(text: string): string {
  return text.replace(INLINE_RUBY_RE, '');
}

/** Extract leading Kanji stem for inflected verb/adj matching (e.g. 働く -> 働, 安い -> 安). */
function kanjiStemPrefix(word: string): string {
  const stripped = word.replace(/[\u3041-\u3096]+$/, '');
  return stripped && stripped !== word && /[\u4E00-\u9FFF]/.test(stripped) ? stripped : '';
}

function capSentence(text: string): string {
  return text.length > 140 ? `${text.slice(0, 137)}…` : text;
}

/** Sanitize slash/dot single-Kanji readings (e.g. "セツ / き.る" -> "セツ") for clean TTS & flashcards. */
function sanitizeReading(raw?: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  return trimmed.split(/\s*\/\s*/)[0].replace(/[.\-]/g, '').trim();
}

/** Extract the plain Japanese sentence containing `word` from a Reading passage. */
export function extractSentenceForWord(passage: string, word: string): string {
  const clean = stripInlineRuby(passage)
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .trim();
  if (!clean) return '';

  // Split preserving sentence-ending punctuation (。！？) and paragraph linebreaks.
  const sentences = clean
    .split(/(?<=[。！？!?])[ \t]*|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const target = word.trim();
  if (target) {
    const exactMatch = sentences.find((s) => s.includes(target));
    if (exactMatch) return capSentence(exactMatch);
    const stem = kanjiStemPrefix(target);
    if (stem) {
      const stemMatch = sentences.find((s) => s.includes(stem));
      if (stemMatch) return capSentence(stemMatch);
    }
  }

  const first = sentences[0] ?? clean;
  return capSentence(first);
}

/** Dedupe check by front + reading (matching alternate-reading support), ignoring deleted cards. */
export function hasCardFrontReading(
  cards: Pick<StudyCard, 'front' | 'reading' | 'deletedAt'>[],
  front: string,
  reading: string,
): boolean {
  const normFront = front.trim();
  const normReading = sanitizeReading(reading);
  if (!normFront) return false;
  return cards.some((c) => {
    if (c.deletedAt) return false;
    if (c.front.trim() !== normFront) return false;
    // If either side has no reading, match on front alone to avoid silent duplicates.
    const cardReading = sanitizeReading(c.reading);
    if (!normReading || !cardReading) return true;
    return cardReading === normReading;
  });
}

/** Build a prioritized FSRS StudyCard directly from a tapped word inside a Reading passage. */
export function buildCardFromReadingGloss(params: BuildCardFromReadingGlossParams): StudyCard;
export function buildCardFromReadingGloss(
  gloss: ReadingGlossItem,
  passage: string,
  level: JlptLevel,
  now?: Date,
  sentences?: ReadonlyArray<ReadingSentenceBrief>,
): StudyCard;
export function buildCardFromReadingGloss(
  paramsOrGloss: BuildCardFromReadingGlossParams | ReadingGlossItem,
  passageArg?: string,
  levelArg?: JlptLevel,
  nowArg?: Date,
  sentencesArg?: ReadonlyArray<ReadingSentenceBrief>,
): StudyCard {
  const isParamsObj = 'gloss' in paramsOrGloss && 'passage' in paramsOrGloss;
  const gloss = isParamsObj ? paramsOrGloss.gloss : paramsOrGloss;
  const passage = isParamsObj ? paramsOrGloss.passage : (passageArg ?? '');
  const level = isParamsObj ? paramsOrGloss.level : (levelArg ?? 'N3');
  const now = (isParamsObj ? paramsOrGloss.now : nowArg) ?? new Date();
  const sentences = isParamsObj ? paramsOrGloss.sentences : sentencesArg;

  const ts = now.getTime();
  const front = gloss.word.trim();
  const reading = sanitizeReading(gloss.reading);
  const hv = (gloss.hv ?? '').trim();
  const rawMeaning = (gloss.meaning ?? '').trim();
  const meaning = rawMeaning || (hv ? `Hán Việt: ${hv}` : 'Từ lưu từ bài đọc');
  let example = extractSentenceForWord(passage, front);
  let exampleMeaning = '';
  let exampleReading = '';

  if (sentences && sentences.length > 0) {
    const stem = kanjiStemPrefix(front);
    const withPlain = sentences.map((s) => ({
      sent: s,
      plain: s.ruby ? stripRuby(s.ruby).replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').trim() : '',
    }));
    const matched =
      (front ? withPlain.find((x) => x.plain && x.plain.includes(front)) : undefined) ??
      (stem ? withPlain.find((x) => x.plain && x.plain.includes(stem)) : undefined) ??
      (example ? withPlain.find((x) => x.plain && (x.plain.includes(example) || example.includes(x.plain))) : undefined);

    if (matched) {
      if (matched.plain) example = capSentence(matched.plain);
      if (matched.sent.vi?.trim()) exampleMeaning = matched.sent.vi.trim();
      if (matched.sent.ruby?.trim()) exampleReading = rubyToHiragana(matched.sent.ruby).trim();
    }
  }

  const notes = hv ? `Hán Việt: ${hv} · Lưu từ bài đọc ${level}` : `Lưu từ bài đọc ${level}`;

  return {
    id: `card-read-${ts}-${Math.random().toString(36).slice(2, 7)}`,
    front,
    reading,
    meaning,
    example,
    ...(exampleReading ? { exampleReading } : {}),
    exampleMeaning,
    notes,
    level,
    kind: /[\u4E00-\u9FFF]/.test(front) ? 'Kanji' : 'Từ vựng',
    milestoneId: '',
    fsrs: createInitialFsrs(now),
    priority: ts,
    createdAt: ts,
    updatedAt: ts,
  };
}
