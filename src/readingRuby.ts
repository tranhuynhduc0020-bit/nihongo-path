import { formatHanVietCompound, type KanjiHvMap } from './kanjiHv';
import type { ReadingGlossItem } from './types';
import type { CompactVocabRow, PackLevel } from './vocabPacks';

export interface RubySegment {
  text: string;
  rt?: string;
}

export interface TappablePassageToken {
  text: string;
  gloss?: ReadingGlossItem;
  /** Optional ruby segments when Furigana mode is enabled on Reading passages. */
  segments?: RubySegment[];
}

export interface OfflineDictEntry {
  reading: string;
  meaning: string;
}

const RUBY_TOKEN_RE = /([\u4E00-\u9FFF々〆ヶ0-9A-Za-z-]+)\[([^\]]+)\]/g;
const KANJI_CHAR_RE = /[\u4E00-\u9FFF]/;
const VERB_ENDINGS = [
  'い', 'う', 'く', 'ぐ', 'す', 'つ', 'ぬ', 'ぶ', 'む', 'る',
  'える', 'いる', 'ける', 'げる', 'せる', 'ぜる', 'てる', 'でる', 'ねる', 'べる', 'める', 'れる',
  'しい', 'かい', 'たい', 'ない', 'らい', 'わい', 'まる', 'わる',
];
const PACK_PRIORITY: PackLevel[] = ['N5', 'N4', 'N3', 'N2', 'N1'];

function toHiragana(text: string): string {
  let out = '';
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    out += code >= 0x30a1 && code <= 0x30f6 ? String.fromCodePoint(code - 0x60) : ch;
  }
  return out;
}

/** Build an O(1) lookup map from loaded N5-N1 offline vocab packs (indexed by word AND word|reading for homographs). */
export function buildOfflineVocabDict(
  packsByLevel: Partial<Record<PackLevel, CompactVocabRow[]>>,
): Map<string, OfflineDictEntry> {
  const dict = new Map<string, OfflineDictEntry>();
  for (const lvl of PACK_PRIORITY) {
    const rows = packsByLevel[lvl];
    if (!rows) continue;
    for (const row of rows) {
      const word = row[1]?.trim();
      const reading = row[2]?.trim() || '';
      const meaning = row[3]?.trim() || '';
      if (!word || !meaning) continue;
      if (!dict.has(word)) {
        dict.set(word, { reading, meaning });
      }
      if (reading) {
        const keyWithReading = `${word}|${toHiragana(reading)}`;
        if (!dict.has(keyWithReading)) {
          dict.set(keyWithReading, { reading, meaning });
        }
      }
    }
  }
  return dict;
}

function firstShortMeaning(meaning: string): string {
  return meaning.split(/[;；]/)[0].trim();
}

function hvForText(text: string, hvMap: KanjiHvMap): string {
  return formatHanVietCompound(text, hvMap);
}

/** Pick one clean primary Japanese reading (no slash, okurigana dot, or affix hyphen) for TTS & card save. */
function cleanPrimaryKanjiReading(on: string, kun: string): string {
  const firstClean = (raw: string) =>
    raw
      .split(/[・,、/]/)[0]
      .replace(/[.\-]/g, '')
      .trim();
  return firstClean(on) || firstClean(kun);
}

interface ResolvedWordMeaning {
  word: string;
  reading: string;
  meaning: string;
}

function resolveWordMeaning(
  word: string,
  readingHint: string,
  dict?: Map<string, OfflineDictEntry>,
): ResolvedWordMeaning | null {
  if (!dict || dict.size === 0) return null;
  const hintHira = toHiragana(readingHint.trim());

  // 1. Exact word + readingHint match (disambiguates homographs like 認める みとめる vs したためる)
  if (hintHira) {
    const byReading = dict.get(`${word}|${hintHira}`);
    if (byReading) {
      return { word, reading: byReading.reading || readingHint, meaning: byReading.meaning };
    }
  }

  // 2. Exact word match ONLY when readingHint is absent or matches the entry's reading (blocks 一見[いっけん] -> いちげん)
  const exact = dict.get(word);
  if (exact && (!hintHira || !exact.reading || toHiragana(exact.reading) === hintHira)) {
    return { word, reading: exact.reading || readingHint, meaning: exact.meaning };
  }

  // 3. Resolve inflected Kanji verb / i-adj stems (e.g. 働[はたら] -> 働く, 安[やす] -> 安い, 偏[かたよ] -> 偏る)
  if (hintHira && word.length <= 3) {
    for (const end of VERB_ENDINGS) {
      const candWord = `${word}${end}`;
      const expectedRead = `${hintHira}${end}`;
      const byKey = dict.get(`${candWord}|${expectedRead}`);
      if (byKey) {
        return { word: candWord, reading: byKey.reading || expectedRead, meaning: byKey.meaning };
      }
      const cand = dict.get(candWord);
      if (cand && toHiragana(cand.reading) === expectedRead) {
        return { word: candWord, reading: cand.reading, meaning: cand.meaning };
      }
    }
  }

  // 4. Split 3-5 char Kanji compounds (e.g. 学生寮 -> 学生 + 寮, 自習室 -> 自習 + 室)
  if (word.length >= 3 && word.length <= 5) {
    for (let split = 2; split < word.length; split += 1) {
      const left = dict.get(word.slice(0, split));
      const right = dict.get(word.slice(split));
      if (left && right) {
        return {
          word,
          reading: readingHint || `${left.reading}${right.reading}`,
          meaning: `${firstShortMeaning(left.meaning)} + ${firstShortMeaning(right.meaning)}`,
        };
      }
    }
    const left1 = dict.get(word.slice(0, 1));
    const rightRest = dict.get(word.slice(1));
    if (left1 && rightRest) {
      return {
        word,
        reading: readingHint || `${left1.reading}${rightRest.reading}`,
        meaning: `${firstShortMeaning(left1.meaning)} + ${firstShortMeaning(rightRest.meaning)}`,
      };
    }
  }

  return null;
}

function matchDictAt(
  plain: string,
  pos: number,
  dict?: Map<string, OfflineDictEntry>,
): { word: string; entry: OfflineDictEntry } | null {
  if (!dict || dict.size === 0) return null;
  const maxLen = Math.min(6, plain.length - pos);
  for (let len = maxLen; len >= 1; len -= 1) {
    const sub = plain.slice(pos, pos + len);
    if (!KANJI_CHAR_RE.test(sub)) continue;
    const entry = dict.get(sub);
    if (entry) return { word: sub, entry };
  }
  return null;
}

/** Parse compact inline ruby syntax (`暗記[あんき]は...`) into renderable segments. */
export function parseRubySegments(rubyText: string): RubySegment[] {
  const out: RubySegment[] = [];
  let lastIdx = 0;
  for (const match of rubyText.matchAll(RUBY_TOKEN_RE)) {
    const idx = match.index ?? 0;
    if (idx > lastIdx) {
      out.push({ text: rubyText.slice(lastIdx, idx) });
    }
    out.push({ text: match[1], rt: match[2] });
    lastIdx = idx + match[0].length;
  }
  if (lastIdx < rubyText.length) {
    out.push({ text: rubyText.slice(lastIdx) });
  }
  return out;
}

/** Strip `[furigana]` annotations to get clean Japanese Kanji text. */
export function stripRuby(rubyText: string): string {
  return rubyText.replace(RUBY_TOKEN_RE, '$1');
}

/** Replace `Kanji[hiragana]` annotations with Hiragana readings. */
export function rubyToHiragana(rubyText: string): string {
  return rubyText.replace(RUBY_TOKEN_RE, '$2');
}

/**
 * Split a plain Japanese passage into text runs and tappable glossary/dictionary/Kanji tokens
 * so learners can tap any unfamiliar word or Kanji during reading and see real Vietnamese meanings.
 */
export function tokenizePassageForTap(
  passage: string,
  glossary: ReadingGlossItem[],
  hvMap: KanjiHvMap,
  vocabDict?: Map<string, OfflineDictEntry>,
): TappablePassageToken[] {
  const sortedGlossary = [...glossary]
    .filter((g) => g.word.length > 0)
    .sort((a, b) => b.word.length - a.word.length);

  const tokens: TappablePassageToken[] = [];
  let plainBuf = '';
  let i = 0;

  const flushPlain = () => {
    if (plainBuf) {
      tokens.push({ text: plainBuf });
      plainBuf = '';
    }
  };

  while (i < passage.length) {
    let matched: ReadingGlossItem | null = null;
    for (const item of sortedGlossary) {
      if (passage.startsWith(item.word, i)) {
        matched = item;
        break;
      }
    }
    if (matched) {
      flushPlain();
      tokens.push({ text: matched.word, gloss: { ...matched, isKey: true } });
      i += matched.word.length;
      continue;
    }

    const dictHit = matchDictAt(passage, i, vocabDict);
    if (dictHit) {
      flushPlain();
      tokens.push({
        text: dictHit.word,
        gloss: {
          word: dictHit.word,
          reading: dictHit.entry.reading,
          hv: hvForText(dictHit.word, hvMap),
          meaning: dictHit.entry.meaning,
        },
      });
      i += dictHit.word.length;
      continue;
    }

    const ch = passage[i];
    if (KANJI_CHAR_RE.test(ch) && hvMap[ch]) {
      const tuple = hvMap[ch];
      const hv = tuple[0].split(/[/,;]/)[0].trim().toUpperCase();
      const readingBrief = cleanPrimaryKanjiReading(tuple[1], tuple[2]);
      flushPlain();
      tokens.push({
        text: ch,
        gloss: {
          word: ch,
          reading: readingBrief,
          hv,
          meaning: '',
        },
      });
      i += 1;
      continue;
    }

    plainBuf += ch;
    i += 1;
  }

  flushPlain();
  return tokens;
}

/**
 * Tokenize inline-ruby passage (`暗記[あんき]は...`) so Furigana stays intact above every Kanji
 * while preserving tap-to-gloss popovers with real Vietnamese meanings from glossary + 8,348-word offline dictionary.
 */
export function tokenizeRubyPassageForTap(
  rubyPassage: string,
  glossary: ReadingGlossItem[],
  hvMap: KanjiHvMap,
  vocabDict?: Map<string, OfflineDictEntry>,
): TappablePassageToken[] {
  const segs = parseRubySegments(rubyPassage);
  const plain = segs.map((s) => s.text).join('');
  const sortedGlossary = [...glossary]
    .filter((g) => g.word.length > 0)
    .sort((a, b) => b.word.length - a.word.length);

  const segBounds: Array<{ seg: RubySegment; start: number; end: number }> = [];
  let cursor = 0;
  for (const seg of segs) {
    segBounds.push({ seg, start: cursor, end: cursor + seg.text.length });
    cursor += seg.text.length;
  }

  const sliceRubyRange = (start: number, end: number): RubySegment[] => {
    const out: RubySegment[] = [];
    for (const b of segBounds) {
      if (b.end <= start) continue;
      if (b.start >= end) break;
      if (b.start >= start && b.end <= end) {
        out.push(b.seg);
      } else {
        const sub = b.seg.text.slice(Math.max(0, start - b.start), Math.min(b.seg.text.length, end - b.start));
        if (sub) out.push({ text: sub });
      }
    }
    return out;
  };

  const tokens: TappablePassageToken[] = [];
  let pos = 0;
  let segIdx = 0;

  while (pos < plain.length) {
    let matched: ReadingGlossItem | null = null;
    for (const item of sortedGlossary) {
      if (plain.startsWith(item.word, pos)) {
        matched = item;
        break;
      }
    }
    if (matched) {
      const end = pos + matched.word.length;
      tokens.push({
        text: matched.word,
        gloss: { ...matched, isKey: true },
        segments: sliceRubyRange(pos, end),
      });
      pos = end;
      while (segIdx < segBounds.length && segBounds[segIdx].end <= pos) segIdx += 1;
      continue;
    }

    while (segIdx < segBounds.length && segBounds[segIdx].end <= pos) segIdx += 1;
    const cur = segBounds[segIdx];
    if (!cur) break;

    // Keep multi-Kanji ruby group intact as a single tappable token with full Furigana + offline Vietnamese meaning
    if (cur.seg.rt && cur.start === pos) {
      const longerHit = matchDictAt(plain, pos, vocabDict);
      const curRtHira = toHiragana(cur.seg.rt);
      if (
        longerHit &&
        longerHit.word.length > cur.seg.text.length &&
        (!longerHit.entry.reading || toHiragana(longerHit.entry.reading).startsWith(curRtHira))
      ) {
        const end = pos + longerHit.word.length;
        tokens.push({
          text: longerHit.word,
          segments: sliceRubyRange(pos, end),
          gloss: {
            word: longerHit.word,
            reading: longerHit.entry.reading,
            hv: hvForText(longerHit.word, hvMap),
            meaning: longerHit.entry.meaning,
          },
        });
        pos = end;
        while (segIdx < segBounds.length && segBounds[segIdx].end <= pos) segIdx += 1;
        continue;
      }

      const dictHit = resolveWordMeaning(cur.seg.text, cur.seg.rt, vocabDict);
      const glossWord = dictHit?.word ?? cur.seg.text;
      const glossReading = dictHit?.reading ?? cur.seg.rt;
      const hv = hvForText(glossWord, hvMap);
      tokens.push({
        text: cur.seg.text,
        segments: [cur.seg],
        gloss:
          dictHit || hv
            ? {
                word: glossWord,
                reading: glossReading,
                hv,
                meaning: dictHit?.meaning ?? '',
              }
            : undefined,
      });
      pos = cur.end;
      segIdx += 1;
      continue;
    }

    const ch = plain[pos];
    const last = tokens[tokens.length - 1];
    if (last && !last.gloss && last.segments && !last.segments[0]?.rt) {
      last.text += ch;
      last.segments[0].text += ch;
    } else {
      tokens.push({ text: ch, segments: [{ text: ch }] });
    }
    pos += 1;
  }

  return tokens;
}
