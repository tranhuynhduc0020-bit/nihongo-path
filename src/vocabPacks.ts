import { createInitialFsrs } from './srs';
import type { JlptLevel, StudyCard } from './types';

export type PackLevel = 'N5' | 'N4' | 'N3' | 'N2' | 'N1';

/** Compact tuple stored in public/packs/n*.json: [id, front, reading, meaningVi, hanViet, exampleJa, exampleVi, exampleHira?]. */
export type CompactVocabRow = [string, string, string, string, string, string, string, string?];

export interface VocabPackInfo {
  level: PackLevel;
  count: number;
  defaultMilestoneId: string;
  milestoneTitle: string;
}

export const JLPT_PACKS: VocabPackInfo[] = [
  { level: 'N5', count: 679, defaultMilestoneId: 'ms-n5-n4-core', milestoneTitle: 'Nền tảng · N5–N4 Từ & Mẫu câu thông dụng' },
  { level: 'N4', count: 644, defaultMilestoneId: 'ms-n5-n4-core', milestoneTitle: 'Nền tảng · N5–N4 Từ & Mẫu câu thông dụng' },
  { level: 'N3', count: 1746, defaultMilestoneId: 'ms-n3-n2-vocab', milestoneTitle: 'Chặng 2 · Từ vựng & Kanji chuyển tiếp N3 → N2' },
  { level: 'N2', count: 1835, defaultMilestoneId: 'ms-n2-push', milestoneTitle: 'Chặng 3 · N2 Thực chiến & Văn viết' },
  { level: 'N1', count: 3439, defaultMilestoneId: 'ms-n1-advance', milestoneTitle: 'Chặng 4 · N1 Nâng cao (Học lên)' },
];

export const TOTAL_PACK_WORDS = JLPT_PACKS.reduce((sum, p) => sum + p.count, 0);

const packCache = new Map<PackLevel, CompactVocabRow[]>();
const packInFlight = new Map<PackLevel, Promise<CompactVocabRow[]>>();

/** Normalize front+reading pair so homographs with distinct readings (e.g. 認める みとめる vs したためる) coexist. */
export function isDuplicateCardEntry(
  front: string,
  reading: string,
  activeFronts: Set<string>,
  activeKeys: Set<string>,
): boolean {
  const f = front.trim();
  const r = reading.trim();
  if (!r) return activeFronts.has(f);
  return activeKeys.has(`${f}|${r}`) || activeKeys.has(`${f}|`);
}

export function trackCardEntry(
  front: string,
  reading: string,
  activeFronts: Set<string>,
  activeKeys: Set<string>,
): void {
  const f = front.trim();
  const r = reading.trim();
  activeFronts.add(f);
  activeKeys.add(`${f}|${r}`);
}

export async function loadVocabPack(level: PackLevel): Promise<CompactVocabRow[]> {
  const cached = packCache.get(level);
  if (cached) return cached;
  const pending = packInFlight.get(level);
  if (pending) return pending;

  const req = (async () => {
    const res = await fetch(`./packs/${level.toLowerCase()}.json`);
    if (!res.ok) throw new Error(`Không tải được gói từ ${level} (HTTP ${res.status}).`);
    const data = (await res.json()) as CompactVocabRow[];
    if (!Array.isArray(data)) throw new Error(`Gói từ ${level} không hợp lệ.`);
    packCache.set(level, data);
    return data;
  })().finally(() => {
    packInFlight.delete(level);
  });

  packInFlight.set(level, req);
  return req;
}

/** Pull the next `count` unseen entries from a JLPT pack without duplicating existing/deleted cards. */
export function enrollVocabBatch(params: {
  level: PackLevel;
  entries: CompactVocabRow[];
  existingCards: StudyCard[];
  count: number;
  milestoneId: string;
  now?: Date;
  prioritize?: boolean;
}): { addedCards: StudyCard[]; remainingInPack: number } {
  const now = params.now ?? new Date();
  const ts = now.getTime();

  const existingIds = new Set(params.existingCards.map((c) => c.id));
  const activeFronts = new Set<string>();
  const activeKeys = new Set<string>();
  for (const c of params.existingCards) {
    if (!c.deletedAt) trackCardEntry(c.front, c.reading, activeFronts, activeKeys);
  }

  const addedCards: StudyCard[] = [];
  let available = 0;

  for (const row of params.entries) {
    const [rawId, front, reading, meaning, hanViet, exampleJa, exampleVi, exampleHira] = row;
    const cardId = `pack-${params.level.toLowerCase()}-${rawId}`;
    const normFront = front.trim();
    const normReading = reading.trim();
    if (!normFront || !meaning.trim()) continue;
    if (existingIds.has(cardId) || isDuplicateCardEntry(normFront, normReading, activeFronts, activeKeys)) continue;

    available += 1;
    if (addedCards.length < params.count) {
      trackCardEntry(normFront, normReading, activeFronts, activeKeys);
      addedCards.push({
        id: cardId,
        front: normFront,
        reading: normReading,
        meaning: meaning.trim(),
        example: exampleJa.trim(),
        ...(exampleHira?.trim() ? { exampleReading: exampleHira.trim() } : {}),
        exampleMeaning: exampleVi.trim(),
        notes: hanViet ? `Hán Việt: ${hanViet}` : '',
        level: params.level,
        kind: 'Từ vựng',
        milestoneId: params.milestoneId,
        fsrs: createInitialFsrs(now),
        ...(params.prioritize ? { priority: ts - addedCards.length } : {}),
        createdAt: ts + addedCards.length,
        updatedAt: ts + addedCards.length,
      });
    }
  }

  return {
    addedCards,
    remainingInPack: Math.max(0, available - addedCards.length),
  };
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

/** Parse CSV or TSV rows: front, reading, meaning [, example, exampleMeaning]. */
export function parseBulkCsvCards(params: {
  text: string;
  level: JlptLevel;
  milestoneId: string;
  existingCards: StudyCard[];
  now?: Date;
  prioritize?: boolean;
}): StudyCard[] {
  const now = params.now ?? new Date();
  const ts = now.getTime();
  const lines = params.text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const delimiter = lines[0].includes('\t') ? '\t' : ',';
  const activeFronts = new Set<string>();
  const activeKeys = new Set<string>();
  for (const c of params.existingCards) {
    if (!c.deletedAt) trackCardEntry(c.front, c.reading, activeFronts, activeKeys);
  }

  const created: StudyCard[] = [];
  for (let i = 0; i < lines.length; i++) {
    const cols = splitDelimitedLine(lines[i], delimiter);
    if (cols.length < 2) continue;

    // Skip common header row on line 0
    if (i === 0 && /^(front|word|kanji|expression|từ|tu)$/i.test(cols[0])) continue;

    const front = cols[0];
    // Support both 2-column (front, meaning) and 3+ columns (front, reading, meaning, example, exampleMeaning)
    const hasReading = cols.length >= 3;
    const reading = hasReading ? cols[1] : '';
    const meaning = hasReading ? cols[2] : cols[1];
    const example = cols[3] ?? '';
    const exampleMeaning = cols[4] ?? '';

    if (!front || !meaning || isDuplicateCardEntry(front, reading, activeFronts, activeKeys)) continue;
    trackCardEntry(front, reading, activeFronts, activeKeys);

    created.push({
      id: `card-csv-${ts.toString(36)}-${created.length}`,
      front,
      reading,
      meaning,
      example,
      exampleMeaning,
      notes: '',
      level: params.level,
      kind: 'Từ vựng',
      milestoneId: params.milestoneId,
      fsrs: createInitialFsrs(now),
      ...(params.prioritize ? { priority: ts - created.length } : {}),
      createdAt: ts + created.length,
      updatedAt: ts + created.length,
    });
  }

  return created;
}
