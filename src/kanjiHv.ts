import { createInitialFsrs } from './srs';
import type { StudyCard } from './types';
import {
  JLPT_PACKS,
  isDuplicateCardEntry,
  loadVocabPack,
  trackCardEntry,
  type CompactVocabRow,
  type PackLevel,
} from './vocabPacks';

/** Compact tuple in public/packs/kanji-hv.json: [hanViet, onyomi, kunyomi, jlptLevelNum]. */
export type KanjiHvTuple = [string, string, string, number];
export type KanjiHvMap = Record<string, KanjiHvTuple>;

export interface KanjiBreakdownItem {
  char: string;
  hanViet: string;
  on: string;
  kun: string;
  jlpt: number;
}

export interface RelatedCompound {
  id: string;
  level: PackLevel;
  front: string;
  reading: string;
  meaning: string;
  hvCompound: string;
  exampleJa: string;
  exampleVi: string;
  exampleReading?: string;
  inDeck: boolean;
}

let hvCache: KanjiHvMap | null = null;
let allPacksPromise: Promise<Record<PackLevel, CompactVocabRow[]>> | null = null;
const decomposedSeqCache = new WeakMap<KanjiBreakdownItem[], KanjiBreakdownItem[]>();

/** Extract Kanji sequence in order of appearance, keeping repetitions and expanding iteration mark 々. */
export function extractKanjiSequence(text: string): string[] {
  const out: string[] = [];
  let prevKanji: string | null = null;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 0x4e00 && code <= 0x9fff) {
      out.push(ch);
      prevKanji = ch;
    } else if (ch === '々' && prevKanji) {
      out.push(prevKanji);
    } else {
      prevKanji = null;
    }
  }
  return out;
}

/** Extract unique Kanji characters (CJK Unified Ideographs) in order of appearance. */
export function extractKanjiChars(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 0x4e00 && code <= 0x9fff && !seen.has(ch)) {
      seen.add(ch);
      out.push(ch);
    }
  }
  return out;
}

export async function loadKanjiHvMap(): Promise<KanjiHvMap> {
  if (hvCache) return hvCache;
  const res = await fetch('./packs/kanji-hv.json');
  if (!res.ok) throw new Error(`Không tải được từ điển Hán-Việt (HTTP ${res.status}).`);
  hvCache = (await res.json()) as KanjiHvMap;
  return hvCache;
}

export function loadAllPacksForKanjiLookup(): Promise<Record<PackLevel, CompactVocabRow[]>> {
  if (!allPacksPromise) {
    allPacksPromise = Promise.all(
      JLPT_PACKS.map(async (p) => [p.level, await loadVocabPack(p.level)] as const),
    )
      .then((pairs) => Object.fromEntries(pairs) as Record<PackLevel, CompactVocabRow[]>)
      .catch((err) => {
        allPacksPromise = null;
        throw err;
      });
  }
  return allPacksPromise;
}

export function decomposeKanji(text: string, hvMap: KanjiHvMap): KanjiBreakdownItem[] {
  const seqChars = extractKanjiSequence(text);
  const seen = new Set<string>();
  const uniqueOut: KanjiBreakdownItem[] = [];
  const seqOut: KanjiBreakdownItem[] = [];
  for (const ch of seqChars) {
    const tuple = hvMap[ch];
    if (!tuple) continue;
    const item: KanjiBreakdownItem = {
      char: ch,
      hanViet: tuple[0],
      on: tuple[1],
      kun: tuple[2],
      jlpt: tuple[3],
    };
    seqOut.push(item);
    if (!seen.has(ch)) {
      seen.add(ch);
      uniqueOut.push(item);
    }
  }
  decomposedSeqCache.set(uniqueOut, seqOut);
  return uniqueOut;
}

export function formatHanVietCompound(items: KanjiBreakdownItem[]): string;
export function formatHanVietCompound(text: string, hvMap: KanjiHvMap): string;
export function formatHanVietCompound(
  itemsOrText: KanjiBreakdownItem[] | string,
  hvMap?: KanjiHvMap,
): string {
  const items: KanjiBreakdownItem[] =
    typeof itemsOrText === 'string'
      ? extractKanjiSequence(itemsOrText)
          .map((ch) => {
            const tuple = hvMap?.[ch];
            return tuple
              ? { char: ch, hanViet: tuple[0], on: tuple[1], kun: tuple[2], jlpt: tuple[3] }
              : null;
          })
          .filter((x): x is KanjiBreakdownItem => x !== null)
      : (decomposedSeqCache.get(itemsOrText) ?? itemsOrText);
  return items
    .filter((i) => i.hanViet)
    .map((i) => i.hanViet.split(/[/,;]/)[0].trim().toUpperCase())
    .join(' ');
}

const COMPOUND_LEVEL_ORDER: PackLevel[] = ['N3', 'N2', 'N4', 'N1', 'N5'];
const COMPOUND_ORDER_BY_TRACK: Record<PackLevel, PackLevel[]> = {
  N5: ['N5', 'N4', 'N3', 'N2', 'N1'],
  N4: ['N4', 'N3', 'N5', 'N2', 'N1'],
  N3: ['N3', 'N2', 'N4', 'N1', 'N5'],
  N2: ['N2', 'N1', 'N3', 'N4', 'N5'],
  N1: ['N1', 'N2', 'N3', 'N4', 'N5'],
};

/** Find compound words sharing a Kanji character across N5-N1 offline packs so learners build word families. */
export function findRelatedCompounds(params: {
  kanjiChar: string;
  excludeFront: string;
  excludeReading?: string;
  existingCards: StudyCard[];
  packsByLevel: Partial<Record<PackLevel, CompactVocabRow[]>>;
  hvMap: KanjiHvMap;
  preferredLevel?: PackLevel;
  limit?: number;
}): RelatedCompound[] {
  const limit = params.limit ?? 8;
  const exclude = params.excludeFront.trim();
  const excludeReading = (params.excludeReading ?? '').trim();
  const activeFronts = new Set<string>();
  const activeKeys = new Set<string>();
  for (const c of params.existingCards) {
    if (!c.deletedAt) trackCardEntry(c.front, c.reading, activeFronts, activeKeys);
  }
  const seenKeys = new Set<string>();

  const multiKanji: RelatedCompound[] = [];
  const otherWords: RelatedCompound[] = [];
  const levelOrder = params.preferredLevel
    ? COMPOUND_ORDER_BY_TRACK[params.preferredLevel]
    : COMPOUND_LEVEL_ORDER;

  for (const level of levelOrder) {
    const rows = params.packsByLevel[level];
    if (!rows) continue;
    for (const row of rows) {
      const [rawId, frontRaw, readingRaw, meaning, hvPack, exampleJa, exampleVi, exampleHira] = row;
      const front = frontRaw.trim();
      const reading = readingRaw.trim();
      if (!front || !front.includes(params.kanjiChar)) continue;
      if (front === exclude && (!excludeReading || !reading || reading === excludeReading)) continue;
      const dedupKey = reading ? `${front}|${reading}` : front;
      if (seenKeys.has(dedupKey)) continue;
      seenKeys.add(dedupKey);

      const parts = decomposeKanji(front, params.hvMap);
      const hvFromMap = formatHanVietCompound(parts);
      const hvCompound = hvFromMap || (hvPack ? hvPack.toUpperCase() : '');
      const cleanExReading = exampleHira?.trim() || undefined;

      const entry: RelatedCompound = {
        id: `pack-${level.toLowerCase()}-${rawId}`,
        level,
        front,
        reading,
        meaning,
        hvCompound,
        exampleJa,
        exampleVi,
        ...(cleanExReading ? { exampleReading: cleanExReading } : {}),
        inDeck: isDuplicateCardEntry(front, reading, activeFronts, activeKeys),
      };

      // Prioritize multi-Kanji compounds (e.g. 映画, 撮影) because Vietnamese learners leverage Hán-Việt pairing most there.
      if (parts.length >= 2) multiKanji.push(entry);
      else otherWords.push(entry);

      if (multiKanji.length >= limit * 2) break;
    }
  }

  return [...multiKanji, ...otherWords].slice(0, limit);
}

export function createCardFromCompound(
  compound: RelatedCompound,
  milestoneId: string,
  now = new Date(),
): StudyCard {
  const ts = now.getTime();
  return {
    id: compound.id,
    front: compound.front,
    reading: compound.reading,
    meaning: compound.meaning,
    example: compound.exampleJa,
    ...(compound.exampleReading?.trim() ? { exampleReading: compound.exampleReading.trim() } : {}),
    exampleMeaning: compound.exampleVi,
    notes: compound.hvCompound ? `Hán Việt: ${compound.hvCompound}` : '',
    level: compound.level,
    kind: 'Kanji',
    milestoneId,
    fsrs: createInitialFsrs(now),
    createdAt: ts,
    updatedAt: ts,
  };
}
