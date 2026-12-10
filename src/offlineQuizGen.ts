import { decomposeKanji, extractKanjiChars, formatHanVietCompound, type KanjiHvMap } from './kanjiHv';
import { loadVocabPack, type CompactVocabRow } from './vocabPacks';
import {
  ALL_QUIZ_LEVELS,
  ALL_SKILLS,
  SLOW_RESPONSE_MS,
  TRACK_PAIRS,
  getSlowThresholdMs,
  getWeakestSkill,
  selectAdaptiveQuestions,
} from './weakness';
import type { QuizAttempt, QuizLevel, QuizQuestion, ReadinessSummary, SkillArea, SkillStat, StudyTrack } from './types';

export type QuizLevelChoice = QuizLevel;

interface CleanVocabEntry {
  id: string;
  level: QuizLevelChoice;
  front: string;
  reading: string;
  meaning: string;
  shortMeaning: string;
  hanViet: string;
  exampleJa: string;
  exampleVi: string;
  exampleHira: string;
  kanjiChars: string[];
  meaningTokens: Set<string>;
}

const PURE_HIRAGANA_RE = /^[\u3041-\u3096ー]+$/;
const PURE_KATAKANA_RE = /^[\u30A0-\u30FFー・]+$/;
const KANJI_CHAR_RE = /[\u4E00-\u9FFF]/;

export type JapanesePosClass =
  | 'ichidan'
  | 'godan'
  | 'suru-noun'
  | 'i-adj'
  | 'na-adj'
  | 'adverb-onomatopoeia'
  | 'katakana'
  | 'kanji-compound'
  | 'other';

const GODAN_IRU_ERU_EXCEPTIONS = new Set([
  '入る', '走る', '帰る', '切る', '知る', '要る', '減る', '滑る', '握る', '焦る',
  '限る', '散る', '照る', '蹴る', '参る', '混じる', '茂る', '練る', '喋る', '蘇る',
  '覆る', '裏切る', '横切る', '遮る', '罵る', '嘲る', '陥る', '漲る', '毟る',
]);

const TRANSITIVE_VERBS = new Set([
  '済ませる', '済ます', '終える', '閉める', '開ける', '始める', '続ける', '決める', '集める', '進める', '高める',
  '上げる', '下げる', '入れる', '出す', '付ける', '消す', '壊す', '直す', '落とす', '見つける', '並べる',
  '止める', '変える', '増やす', '減らす', '育てる', '伝える', '届ける', '残す', '戻す', '起こす', '覚ます',
  '温める', '冷やす', '乾かす', '濡らす', '汚す', '折る', '割る', '破る', '切る', '焼く', '沸かす', '溶かす',
  '混ぜる', '重ねる', '広げる', '縮める', '伸ばす', '曲げる', '倒す', '建てる', '立てる', '乗せる', '降ろす',
  '通す', '渡す', '越す', '逃がす', '外す', '抜く', '埋める', '沈める', '浮かべる', '傾ける', '近づける',
  '遠ざける', '強める', '弱める', '深める', '早める', '遅らせる', '固める', '緩める', 'まとめる', '整える',
  '助ける', '救う', '殺す', '生かす', '鳴らす', '揺らす', '動かす', '回す', '転がす', '飛ばす', '流す',
  '散らす', '焦がす', '燃やす', '冷ます', '凍らせる', '腐らせる',
]);

const INTRANSITIVE_VERBS = new Set([
  '終る', '終わる', '済む', '閉まる', '開く', '始まる', '続く', '決まる', '集まる', '進む', '高まる',
  '上がる', '下がる', '入る', '出る', '付く', '消える', '壊れる', '直る', '落ちる', '見つかる', '並ぶ',
  '止まる', '変わる', '増える', '減る', '育つ', '伝わる', '届く', '残る', '戻る', '起きる', '覚める', '目覚める',
  '温まる', '冷える', '乾く', '濡れる', '汚れる', '折れる', '割れる', '破れる', '切れる', '焼ける', '沸く', '溶ける',
  '混ざる', '重なる', '広がる', '縮む', '伸びる', '曲がる', '倒れる', '建つ', '立つ', '乗る', '降りる',
  '通る', '渡る', '越える', '逃げる', '外れる', '抜ける', '埋まる', '沈む', '浮かぶ', '傾く', '近づく',
  '遠ざかる', '強まる', '弱まる', '深まる', '早まる', '遅れる', '固まる', '緩む', 'まとまる', '整う',
  '助かる', '死ぬ', '生きる', '鳴る', '揺れる', '動く', '回る', '転がる', '飛ぶ', '流れる', '散る',
  '焦げる', '燃える', '冷める', '凍る', '腐る',
]);

const PURE_KANA_ADVERBS = new Set([
  'いきなり', 'にっこり', 'びっしょり', 'ぴかぴか', 'はっきり', 'すっかり', 'しっかり', 'ゆっくり',
  'うっかり', 'びっくり', 'ぴったり', 'すっきり', 'こっそり', 'ぐっすり', 'ぎっしり', 'たっぷり',
  'あっさり', 'ぼんやり', 'のんびり', 'ふんわり', 'すんなり', 'うんざり', 'ひんやり',
  'たまに', 'すでに', 'ついに', 'すぐに', 'とくに', 'じつに', 'やがて', 'あまり', 'かなり', 'やはり', 'つまり',
  'ばかり', 'ちょっと', 'ずっと', 'きっと', 'そっと', 'もっと', 'ふっと', 'いつも', 'ひとまず', 'いざ',
  'たぶん', 'たくさん', 'もしかして', 'もしかしたら', 'もしかすると', 'そのうえ', 'しかも', 'それほど',
  'あんなに', 'こんなに', 'そんなに', 'どんなに', 'だんだん', 'ぼつぼつ', 'どんどん', 'そろそろ', 'ぎりぎり',
  'たびたび', 'ますます', 'まだまだ', 'しみじみ', 'つくづく', 'いろいろ', 'それぞれ', 'どう', 'いかが',
  'なぜ', 'いつ', 'もし', 'じゃ', 'では', 'じゃあ', 'それでは', 'こう', 'そう', 'ああ', 'こんな', 'そんな',
]);

const KANJI_NA_ADJECTIVES = new Set([
  '明確', '有名', '著名', '危険', '安全', '便利', '便宜', '自由', '特別', '特殊', '格別', '大事', '重要',
  '良好', '善良', '同様', '簡単', '単純', '複雑', '丁寧', '親切', '綺麗', '丈夫', '必要', '可能', '不可能',
  '十分', '新鮮', '正確', '適切', '適当', '迅速', '慎重', '厳重', '冷静', '物騒', '無事', '不安', '健在',
  '達者', '案外', '意外', '曖昧', '快適', '豊富', '盛ん', '立派', '真剣', '熱心', '得意', '苦手', '残念',
  '退屈', '大変', '奇妙', '頑固', '素直', '謙虚', '勇敢', '活発', '深刻', '重大', '莫大', '膨大', '微妙',
  '絶妙', '巧妙', '優秀', '純粋', '率直', '明瞭', '鮮明', '簡潔', '綿密', '緻密', '的確', '妥当', '正当',
  '公平', '平等', '均等', '均一', '一定', '多様', '単調', '平凡', '異常', '正常', '健全', '円滑', '柔軟',
  '強固', '頑丈', '脆弱', '敏感', '鋭敏', '緩慢', '誠実', '忠実', '確実', '着実', '堅実', '切実', '充実',
  '切迫', '大胆', '軽率', '無謀', '懸命', '必死', '熱烈', '強烈', '猛烈', '激烈', '長閑', '新た',
]);

const SURU_NOUN_MEANING_RE =
  /^(mỉm cười|phán quyết|chuẩn bị|kết thúc|bắt đầu|sản xuất|giải thích|liên lạc|hiểu|mua|bán|trả lời|dọn dẹp|nghỉ|chuyển nhà|vận động|thể thao|đăng ký|kiểm tra|xác nhận|giải quyết|tiếp tục|quyết định|tập hợp|tiến hành|nâng cao|cắt giảm|cải thiện|thay đổi|sử dụng|phát triển|nghiên cứu|điều tra|tổng hợp|tham gia|tổ chức|hoàn thành|tiến bộ|xuất phát|khởi hành|hợp tác|thảo luận|báo cáo|đề xuất|phê phán|đánh giá|công nhận|thừa nhận|duy trì|hoãn|chia sẻ|so sánh|phân tích|tập trung|lo lắng|chú ý|cố gắng|chờ đợi|hy vọng|suy nghĩ|trình bày|thông báo|hướng dẫn|giới thiệu|chào hỏi|xếp hàng|mua sắm|trang trí|du lịch|bơi lội)/i;

const MASU_STEM_I_NOUN_RE = /[問違扱願祝払戦使買迷思合会匂臭類]い$/;
const E_ROW_KANA = 'えけせてねへめれげぜでべぺ';
const I_ROW_KANA = 'いきしちにひみりぎじぢびぴ';
const A_ROW_KANA = 'あかさたなはまやらわがざだばぱ';

const POLYSEMOUS_VI_GLOSSES = new Set([
  'cầu', 'kéo', 'góc', 'lịch', 'làm', 'tốt', 'mới', 'nhiều', 'nhỏ', 'lớn', 'cao', 'thấp', 'trẻ', 'gần',
  'nhanh', 'nặng', 'vào', 'ra', 'lên', 'xuống', 'đầu', 'mặt', 'ảnh', 'hộp', 'tên', 'bạn', 'cây', 'cắt',
  'cửa', 'trên', 'dưới', 'trong', 'ngoài', 'mở', 'đóng', 'đọc', 'hiểu', 'thích', 'chạy', 'bán', 'mua',
  'nghỉ', 'đến', 'gọi', 'bàn', 'cân', 'đồng', 'đá', 'đánh', 'bắt', 'người', 'số', 'bên', 'phần', 'chỗ',
  'hàng', 'bộ', 'nhà', 'nước', 'đường', 'một', 'sáu', 'mười', 'chớp', 'động cơ',
]);

const BANNED_SYNONYM_PAIRS = new Set([
  '達者|健在', '健在|達者',
  '橋|需要', '需要|橋',
  '角度|コーナー', 'コーナー|角度',
  '日程|カレンダー', 'カレンダー|日程',
  'スケジュール|カレンダー', 'カレンダー|スケジュール',
  '科学|理科', '理科|科学',
  '警察|警官', '警官|警察',
]);

const BROKEN_GLOSS_PREFIX_RE = /^(với|bằng|theo|như|cho|của|trong|về)\s+/i;

/** Lightweight Japanese POS & script classifier for synonym pairing and distractor matching. */
export function classifyJapanesePos(
  front: string,
  reading = '',
  meaning = '',
  exampleJa = '',
): JapanesePosClass {
  const w = front.trim();
  const r = reading.trim() || w;
  const m = meaning.trim();
  if (!w) return 'other';

  // 1. Mimetic / onomatopoeia / adverbs (including Kanji+mimetic like 汗びっしょり)
  if (/っ[\u3041-\u3096]{1,2}り$/.test(w) || /ッ[\u30A1-\u30F6]{1,2}リ$/.test(w)) {
    return 'adverb-onomatopoeia';
  }
  if (/^([\u3041-\u3096]{2,3})\1$/.test(w) || /^([\u30A1-\u30F6]{2,3})\1$/.test(w)) {
    return 'adverb-onomatopoeia';
  }
  if (PURE_KATAKANA_RE.test(w)) return 'katakana';
  if (PURE_KANA_ADVERBS.has(w)) return 'adverb-onomatopoeia';
  if (PURE_HIRAGANA_RE.test(w)) {
    if (/^[\u3041-\u3096]+ん[\u3041-\u3096]り$/.test(w)) return 'adverb-onomatopoeia';
    if (w.length >= 4 && w.endsWith('り')) return 'adverb-onomatopoeia';
    if (
      w === 'よい' ||
      w === 'ない' ||
      (!w.endsWith('ください') &&
        w !== 'めまい' &&
        /(しい|かい|がい|さい|たい|ない|ぱい|まい|らい|わい|おい)$/.test(w))
    ) {
      return 'i-adj';
    }
    if (w === 'する' || w === 'こしらえる') return 'ichidan';
    if (w === 'なる' || w === 'おる' || w === 'ある' || w === 'いる') return 'godan';
    return 'other';
  }

  // Kanji+kana adverbs / conjunctions (常に, 更に, 頻りに, 例えば, 絶えず, 必ず, 決して, 極めて, 於いて, 何より, 其れでも)
  if (
    /^[\u4E00-\u9FFF々][\u3041-\u3096]*に$/.test(w) ||
    /^[\u4E00-\u9FFF々]+[\u3041-\u3096]*(ず|ば|て|ても|でも|より)$/.test(w)
  ) {
    return 'adverb-onomatopoeia';
  }

  const hasKanji = KANJI_CHAR_RE.test(w);

  // 2. i-adjectives (excluding masu-stem い nouns like 問い/違い and 嫌い/幸い)
  if (hasKanji && w.endsWith('い') && w.length >= 2 && !MASU_STEM_I_NOUN_RE.test(w) && w !== '嫌い' && w !== '幸い') {
    return 'i-adj';
  }

  // 3. Verbs (Kanji + dictionary-form kana ending in う-row)
  if (
    hasKanji &&
    /[うくぐすつぬぶむる]$/.test(w) &&
    w !== '明くる' &&
    !w.endsWith('ている') &&
    !w.endsWith('である')
  ) {
    if (w.endsWith('する') || w.endsWith('じる') || w.endsWith('ずる')) {
      return 'ichidan';
    }
    if (w.endsWith('る')) {
      if (GODAN_IRU_ERU_EXCEPTIONS.has(w)) return 'godan';
      const prevKana = r.length >= 2 ? r[r.length - 2] : '';
      if (E_ROW_KANA.includes(prevKana) || I_ROW_KANA.includes(prevKana)) {
        return 'ichidan';
      }
      return 'godan';
    }
    return 'godan';
  }

  // 4. na-adjectives (〜か, 〜な, 〜的, or known Kanji na-adj)
  if (
    KANJI_NA_ADJECTIVES.has(w) ||
    (hasKanji && /(らか|やか|か|な|的)$/.test(w) && w.length >= 2 && !w.endsWith('何か'))
  ) {
    return 'na-adj';
  }

  // 5. Pure 2+ Kanji compounds: distinguish suru-noun vs kanji-compound
  if (/^[\u4E00-\u9FFF々]{2,}$/.test(w)) {
    const usedAsSuruInExample =
      exampleJa.includes(`${w}する`) ||
      exampleJa.includes(`${w}し`) ||
      exampleJa.includes(`${w}され`) ||
      exampleJa.includes(`${w}でき`);
    if (usedAsSuruInExample || (m && SURU_NOUN_MEANING_RE.test(m))) {
      return 'suru-noun';
    }
    return 'kanji-compound';
  }

  if (hasKanji) return 'kanji-compound';
  return 'other';
}

function classifyVerbTransitivity(front: string, reading = ''): 'transitive' | 'intransitive' | 'neutral' {
  const w = front.trim();
  const r = reading.trim() || w;
  if (TRANSITIVE_VERBS.has(w)) return 'transitive';
  if (INTRANSITIVE_VERBS.has(w)) return 'intransitive';
  if (r.endsWith('せる') || r.endsWith('させる')) return 'transitive';
  if (r.endsWith('す') && r.length >= 3) return 'transitive';
  if (/[まかわがたさ]る$/.test(r) && r.length >= 3) return 'intransitive';
  if (r.endsWith('める') && r.length >= 3) return 'transitive';
  return 'neutral';
}

function leadingKanjiStem(word: string): string {
  const m = /^[\u4E00-\u9FFF々]+/.exec(word.trim());
  return m ? m[0] : '';
}

/** Return true when two verbs are transitive/intransitive opposites (including -eru/-aru & same-Kanji pairs). */
export function isTransitivityConflict(
  a: { front: string; reading?: string },
  b: { front: string; reading?: string },
): boolean {
  const posA = classifyJapanesePos(a.front, a.reading);
  const posB = classifyJapanesePos(b.front, b.reading);
  const isVerbA = posA === 'ichidan' || posA === 'godan';
  const isVerbB = posB === 'ichidan' || posB === 'godan';
  if (!isVerbA || !isVerbB) return false;

  const tA = classifyVerbTransitivity(a.front, a.reading);
  const tB = classifyVerbTransitivity(b.front, b.reading);
  if ((tA === 'transitive' && tB === 'intransitive') || (tA === 'intransitive' && tB === 'transitive')) {
    return true;
  }

  const rA = (a.reading?.trim() || a.front.trim());
  const rB = (b.reading?.trim() || b.front.trim());
  const isEru = (r: string) => r.endsWith('る') && r.length >= 2 && E_ROW_KANA.includes(r[r.length - 2]);
  const isAru = (r: string) => r.endsWith('る') && r.length >= 2 && A_ROW_KANA.includes(r[r.length - 2]);
  if ((isEru(rA) && isAru(rB)) || (isAru(rA) && isEru(rB))) {
    return true;
  }

  // Same leading Kanji root with opposite verb conjugation class (e.g. 開ける/開く, 続ける/続く, 進める/進む)
  const stemA = leadingKanjiStem(a.front);
  const stemB = leadingKanjiStem(b.front);
  if (stemA && stemA === stemB && posA !== posB) {
    return true;
  }

  return false;
}

function synonymDistractorBucket(pos: JapanesePosClass, front: string): string {
  const hasKanji = KANJI_CHAR_RE.test(front);
  if (pos === 'ichidan' || pos === 'godan') return hasKanji ? 'verb-kanji' : 'verb-kana';
  if (pos === 'i-adj') return hasKanji ? 'iadj-kanji' : 'iadj-kana';
  if (pos === 'adverb-onomatopoeia') return 'adverb-onomatopoeia';
  if (pos === 'katakana') return 'katakana';
  if ((pos === 'kanji-compound' || pos === 'suru-noun' || pos === 'na-adj') && hasKanji) {
    return 'kanji-nominal';
  }
  return 'kana-other';
}

function isTrivialKatakanaVariant(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diffs = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) diffs += 1;
    if (diffs > 1) return false;
  }
  return diffs === 1;
}

function areSynonymPosCompatible(
  a: { front: string; reading: string; pos: JapanesePosClass },
  b: { front: string; reading: string; pos: JapanesePosClass },
): boolean {
  if (a.pos === 'other' || b.pos === 'other') return false;
  if (a.pos === 'adverb-onomatopoeia' || b.pos === 'adverb-onomatopoeia') {
    return (
      a.pos === 'adverb-onomatopoeia' &&
      b.pos === 'adverb-onomatopoeia' &&
      KANJI_CHAR_RE.test(a.front) === KANJI_CHAR_RE.test(b.front)
    );
  }
  if (a.pos === 'katakana' || b.pos === 'katakana') {
    return a.pos === 'katakana' && b.pos === 'katakana' && !isTrivialKatakanaVariant(a.front, b.front);
  }
  if (a.pos === 'i-adj' || b.pos === 'i-adj') {
    return a.pos === 'i-adj' && b.pos === 'i-adj' && KANJI_CHAR_RE.test(a.front) === KANJI_CHAR_RE.test(b.front);
  }
  if (a.pos === 'ichidan' || a.pos === 'godan' || b.pos === 'ichidan' || b.pos === 'godan') {
    const bothVerbs = (a.pos === 'ichidan' || a.pos === 'godan') && (b.pos === 'ichidan' || b.pos === 'godan');
    if (!bothVerbs) return false;
    if (KANJI_CHAR_RE.test(a.front) !== KANJI_CHAR_RE.test(b.front)) return false;
    return !isTransitivityConflict(a, b);
  }
  // Remaining classes: kanji-compound, suru-noun, na-adj (all require Kanji)
  if (!KANJI_CHAR_RE.test(a.front) || !KANJI_CHAR_RE.test(b.front)) return false;
  if ((a.pos === 'na-adj' && b.pos === 'suru-noun') || (a.pos === 'suru-noun' && b.pos === 'na-adj')) {
    return false;
  }
  return true;
}

function hasCompatibleSynonymMeaning(
  a: { front: string; normMeaning: string; segments: string[] },
  b: { front: string; normMeaning: string; segments: string[] },
): boolean {
  if (BANNED_SYNONYM_PAIRS.has(`${a.front}|${b.front}`)) return false;
  if (BROKEN_GLOSS_PREFIX_RE.test(a.normMeaning) || BROKEN_GLOSS_PREFIX_RE.test(b.normMeaning)) return false;

  const bSegSet = new Set(b.segments);
  const shared = a.segments.filter((s) => bSegSet.has(s));
  if (shared.length === 0) return false;

  // 1. Exact normalized full-gloss match (excluding polysemous 1-word glosses)
  if (a.normMeaning === b.normMeaning) {
    return !POLYSEMOUS_VI_GLOSSES.has(a.normMeaning);
  }

  // 2. Strong multi-sense match (>= 2 identical meaning segments)
  if (shared.length >= 2) {
    return true;
  }

  // 3. Strict primary-sense match: ONLY when primary senses match identically, at least one has a single sense
  //    (so diverging multi-sense words like 達者 vs 健在 are blocked), and the shared sense has >= 2 content tokens.
  const primaryA = a.segments[0];
  const primaryB = b.segments[0];
  if (
    primaryA &&
    primaryA === primaryB &&
    (a.segments.length === 1 || b.segments.length === 1) &&
    !POLYSEMOUS_VI_GLOSSES.has(primaryA) &&
    normalizeViTokens(primaryA).size >= 2
  ) {
    return true;
  }

  return false;
}
const DAKUTEN_MAP: Record<string, string[]> = {
  か: ['が'], が: ['か'], き: ['ぎ'], ぎ: ['き'], く: ['ぐ'], ぐ: ['く'], け: ['げ'], げ: ['け'], こ: ['ご'], ご: ['こ'],
  さ: ['ざ'], ざ: ['さ'], し: ['じ'], じ: ['し'], す: ['ず'], ず: ['す'], せ: ['ぜ'], ぜ: ['せ'], そ: ['ぞ'], ぞ: ['そ'],
  た: ['だ'], だ: ['た'], ち: ['じ'], つ: ['ず'], て: ['で'], で: ['て'], と: ['ど'], ど: ['と'],
  は: ['ば', 'ぱ'], ば: ['は', 'ぱ'], ぱ: ['は', 'ば'],
  ひ: ['び', 'ぴ'], び: ['ひ', 'ぴ'], ぴ: ['ひ', 'び'],
  ふ: ['ぶ', 'ぷ'], ぶ: ['ふ', 'ぷ'], ぷ: ['ふ', 'ぶ'],
  へ: ['べ', 'ぺ'], べ: ['へ', 'ぺ'], ぺ: ['へ', 'べ'],
  ほ: ['ぼ', 'ぽ'], ぼ: ['ほ', 'ぽ'], ぽ: ['ほ', 'ぼ'],
};

/** Valid alternate readings across non-adjacent JLPT packs so single-pack generation never emits them as wrong options. */
const CROSS_LEVEL_ALT_READINGS: Record<string, string[]> = {
  入口: ['いりぐち', 'いりくち'],
  丈夫: ['じょうぶ', 'じょうふ'],
  審判: ['しんぱん', 'しんばん'],
  背: ['せ', 'せい'],
  上: ['うえ', 'うわ'],
  万: ['まん', 'ばん'],
  入る: ['はいる', 'いる'],
  夜: ['よる', 'よ'],
  空: ['そら', 'から'],
  居る: ['いる', 'おる'],
  角: ['かど', 'すみ', 'かく'],
  甘い: ['あまい', 'うまい'],
  辛い: ['からい', 'つらい'],
  七日: ['なのか', 'なぬか'],
  音: ['おと', 'おん', 'ね'],
  打つ: ['うつ', 'ぶつ'],
  大分: ['だいぶ', 'だいぶん'],
  空く: ['あく', 'すく'],
  不便: ['ふべん', 'ふびん'],
  未だ: ['まだ', 'いまだ'],
  基: ['もと', 'もとい'],
  作物: ['さくもつ', 'さくぶつ'],
  吐く: ['はく', 'つく'],
  鼠: ['ねずみ', 'ねず'],
  突く: ['つく', 'つつく'],
  傾く: ['かたむく', 'かたぶく'],
  気配: ['けはい', 'きはい'],
  擦る: ['こする', 'かする'],
  消耗: ['しょうもう', 'しょうこう'],
  潜る: ['もぐる', 'くぐる'],
  剃る: ['そる', 'する'],
  三日月: ['みかづき', 'みかずき'],
  認める: ['みとめる', 'したためる'],
};

const VI_STOPWORDS = new Set([
  'sự', 'việc', 'cái', 'người', 'làm', 'cho', 'của', 'với', 'trong', 'một', 'các', 'những', 'được', 'bị', 'có', 'không', 'rất', 'từ', 'về', 'đi', 'ra', 'vào', 'lên', 'xuống',
]);

function normalizeViTokens(text: string): Set<string> {
  const tokens = text
    .toLowerCase()
    .replace(/[()[\],.;:/!?~–—-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !VI_STOPWORDS.has(w));
  return new Set(tokens);
}

function hasTokenOverlap(a: Set<string>, b: Set<string>): boolean {
  for (const t of a) {
    if (b.has(t)) return true;
  }
  return false;
}

function shortenMeaning(raw: string): string {
  const parts = raw
    .split(/[;；]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const picked = parts.slice(0, 2).join('; ');
  return picked.length > 52 ? `${picked.slice(0, 49).trim()}…` : picked || raw.trim();
}

function shuffleInPlace<T>(arr: T[], rand: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/** Find standalone occurrence of `word` not glued to adjacent Kanji (prevents 【図書】館 or 【日常】茶飯事). */
function findStandaloneMatchIndex(sentence: string, word: string): number {
  if (!word) return -1;
  const wordHasKanji = /[\u4E00-\u9FFF]/.test(word);
  let start = 0;
  while (start <= sentence.length - word.length) {
    const idx = sentence.indexOf(word, start);
    if (idx === -1) return -1;
    if (!wordHasKanji) return idx;
    const prev = idx > 0 ? sentence[idx - 1] : '';
    const next = idx + word.length < sentence.length ? sentence[idx + word.length] : '';
    if (!/[\u4E00-\u9FFF]/.test(prev) && !/[\u4E00-\u9FFF]/.test(next)) return idx;
    start = idx + 1;
  }
  return -1;
}

function highlightStandalone(sentence: string, word: string): string | null {
  const idx = findStandaloneMatchIndex(sentence, word);
  if (idx === -1) return null;
  return `${sentence.slice(0, idx)}【${word}】${sentence.slice(idx + word.length)}`;
}

function replaceStandalone(sentence: string, word: string, replacement: string): string | null {
  let result = sentence;
  let count = 0;
  let cursor = 0;
  while (cursor <= result.length - word.length) {
    const rel = findStandaloneMatchIndex(result.slice(cursor), word);
    if (rel === -1) break;
    const idx = cursor + rel;
    result = `${result.slice(0, idx)}${replacement}${result.slice(idx + word.length)}`;
    cursor = idx + replacement.length;
    count += 1;
  }
  return count > 0 ? result : null;
}

/** Generate realistic JLPT-style near-miss Hiragana distractors (dakuten, long vowel, sokuon, neighbor readings). */
export function generateReadingDistractors(params: {
  reading: string;
  forbiddenReadings: Set<string>;
  neighborReadings: string[];
  rand?: () => number;
}): string[] {
  const rand = params.rand ?? Math.random;
  const { reading, forbiddenReadings, neighborReadings } = params;
  const candidates = new Set<string>();

  const addIfValid = (cand: string) => {
    const clean = cand.trim();
    if (!clean || clean === reading) return;
    if (clean.length < 2 || clean.length > reading.length + 2) return;
    if (!PURE_HIRAGANA_RE.test(clean)) return;
    if (forbiddenReadings.has(clean)) return;
    candidates.add(clean);
  };

  // 1. Dakuten / handakuten swaps (e.g. はあく -> ばあく, ぱあく)
  for (let i = 0; i < reading.length; i++) {
    const alts = DAKUTEN_MAP[reading[i]];
    if (!alts) continue;
    for (const alt of alts) {
      addIfValid(reading.slice(0, i) + alt + reading.slice(i + 1));
    }
  }

  // 2. Long-vowel (chōon) drops & insertions (e.g. けいこう -> けいこ / けこう / きょうこう)
  const vowelSwaps: Array<[RegExp, string]> = [
    [/おう/g, 'お'],
    [/えい/g, 'え'],
    [/ゅう/g, 'ゅ'],
    [/ょう/g, 'ょ'],
    [/うう/g, 'う'],
    [/いい/g, 'い'],
    [/ゅう/g, 'ょう'],
    [/ょう/g, 'ゅう'],
    [/きょう/g, 'けい'],
    [/けい/g, 'きょう'],
    [/しょう/g, 'しゅう'],
    [/しゅう/g, 'しょう'],
    [/こう/g, 'きょう'],
  ];
  for (const [pattern, rep] of vowelSwaps) {
    if (pattern.test(reading)) {
      addIfValid(reading.replace(pattern, rep));
    }
  }

  // Insert a plausible long vowel after o-row or e-row kana when missing
  const oRow = 'こそとのほもよろをごぞどぼぽょ';
  const eRow = 'けせてねへめれげぜでべぺ';
  for (let i = 0; i < reading.length; i++) {
    const ch = reading[i];
    const next = reading[i + 1];
    if (oRow.includes(ch) && next !== 'う') {
      addIfValid(reading.slice(0, i + 1) + 'う' + reading.slice(i + 1));
    } else if (eRow.includes(ch) && next !== 'い') {
      addIfValid(reading.slice(0, i + 1) + 'い' + reading.slice(i + 1));
    }
  }

  // 3. Sokuon (っ) removal or insertion before k/s/t/p (never directly after ん/っ/ー)
  if (reading.includes('っ')) {
    addIfValid(reading.replace('っ', ''));
  } else if (reading.length >= 3) {
    for (let i = 1; i < reading.length - 1; i++) {
      const prev = reading[i - 1];
      if (prev === 'ん' || prev === 'っ' || prev === 'ー') continue;
      if ('かきくけこさしすせそたちつてとぱぴぷぺぽ'.includes(reading[i])) {
        addIfValid(reading.slice(0, i) + 'っ' + reading.slice(i));
        break;
      }
    }
  }

  const picked = shuffleInPlace([...candidates], rand).slice(0, 3);

  // 4. Fill any remaining slots with real unique neighbor readings of similar length
  if (picked.length < 3) {
    const pool = shuffleInPlace(
      [
        ...new Set(
          neighborReadings
            .map((r) => r.trim())
            .filter(
              (r) =>
                r &&
                r !== reading &&
                PURE_HIRAGANA_RE.test(r) &&
                !forbiddenReadings.has(r) &&
                !picked.includes(r) &&
                Math.abs(r.length - reading.length) <= 1,
            ),
        ),
      ],
      rand,
    );
    for (const r of pool) {
      if (!picked.includes(r)) {
        picked.push(r);
        if (picked.length >= 3) break;
      }
    }
  }

  return picked.slice(0, 3);
}

function buildCleanEntries(
  packsByLevel: Partial<Record<QuizLevelChoice, CompactVocabRow[]>>,
  hvMap: KanjiHvMap,
  requireKanji = true,
): CleanVocabEntry[] {
  const entries: CleanVocabEntry[] = [];
  const seenKeys = new Set<string>();

  for (const lvl of ALL_QUIZ_LEVELS) {
    const rows = packsByLevel[lvl] ?? [];
    for (const row of rows) {
      const [id, rawFront, rawReading, rawMeaning, rawHv, rawExJa, rawExVi, rawExHira] = row;
      const front = rawFront.trim();
      const reading = rawReading.trim();
      const meaning = rawMeaning.trim();
      const dedupKey = reading ? `${front}|${reading}` : front;
      if (!front || !meaning || seenKeys.has(dedupKey)) continue;
      const kanjiChars = extractKanjiChars(front);
      if (requireKanji && kanjiChars.length === 0) continue;
      if (!requireKanji && front.length < 2 && kanjiChars.length === 0) continue;
      if (reading && kanjiChars.length > 0 && !PURE_HIRAGANA_RE.test(reading)) continue;

      seenKeys.add(dedupKey);
      const hvFromDict = formatHanVietCompound(decomposeKanji(front, hvMap));
      const shortMeaning = shortenMeaning(meaning);
      entries.push({
        id,
        level: lvl,
        front,
        reading,
        meaning,
        shortMeaning,
        hanViet: hvFromDict || rawHv.trim().toUpperCase(),
        exampleJa: rawExJa.trim(),
        exampleVi: rawExVi.trim(),
        exampleHira: (rawExHira ?? '').trim(),
        kanjiChars,
        meaningTokens: normalizeViTokens(shortMeaning),
      });
    }
  }
  return entries;
}

/** Generate fresh, non-repetitive Kanji & Vocab JLPT questions 100% offline from N3/N2 packs. */
export function generateOfflineVocabKanjiQuestions(params: {
  packsByLevel: Partial<Record<QuizLevelChoice, CompactVocabRow[]>>;
  hvMap: KanjiHvMap;
  level: QuizLevelChoice;
  skill: 'Kanji' | 'Từ vựng';
  count: number;
  recentCorrectFronts?: Set<string>;
  srsDueFronts?: Set<string>;
  excludeFronts?: Set<string>;
  rand?: () => number;
  now?: Date;
}): QuizQuestion[] {
  const rand = params.rand ?? Math.random;
  const now = params.now ?? new Date();
  const ts = now.getTime();
  const recentCorrect = params.recentCorrectFronts ?? new Set<string>();
  const srsDue = params.srsDueFronts ?? new Set<string>();
  const excluded = params.excludeFronts ?? new Set<string>();

  const allEntries = buildCleanEntries(params.packsByLevel, params.hvMap, params.skill === 'Kanji');
  const levelEntries = allEntries.filter((e) => e.level === params.level);
  if (levelEntries.length < 4) return [];

  // Index by front -> all valid readings, and by Kanji char -> sharing compounds
  const readingsByFront = new Map<string, Set<string>>();
  const entriesByKanji = new Map<string, CleanVocabEntry[]>();
  const readingsByFirstKana = new Map<string, string[]>();

  for (const e of allEntries) {
    if (e.reading) {
      let rset = readingsByFront.get(e.front);
      if (!rset) {
        rset = new Set();
        readingsByFront.set(e.front, rset);
      }
      rset.add(e.reading);
      const first = e.reading[0];
      const list = readingsByFirstKana.get(first) ?? [];
      list.push(e.reading);
      readingsByFirstKana.set(first, list);
    }
    for (const ch of e.kanjiChars) {
      const list = entriesByKanji.get(ch) ?? [];
      list.push(e);
      entriesByKanji.set(ch, list);
    }
  }

  // Prioritize unseen / non-recently-mastered entries first, shuffled for freshness
  const eligible = levelEntries.filter((e) => {
    if (excluded.has(e.front)) return false;
    if (params.skill === 'Kanji') return e.reading.length >= 2 && e.reading.length <= 7;
    return e.shortMeaning.length >= 2 && e.meaningTokens.size > 0;
  });

  // Bias up to ~35% toward due/upcoming SRS flashcards so Quiz cross-credits Flashcard load regularly
  const dueCap = srsDue.size > 0 ? Math.max(1, Math.ceil(params.count * 0.35)) : 0;
  const srsDuePool =
    dueCap > 0
      ? shuffleInPlace(
          eligible.filter((e) => srsDue.has(e.front) && !recentCorrect.has(e.front)),
          rand,
        ).slice(0, dueCap)
      : [];
  const srsDuePickedSet = new Set(srsDuePool.map((e) => e.front));
  const freshPool = shuffleInPlace(
    eligible.filter((e) => !recentCorrect.has(e.front) && !srsDuePickedSet.has(e.front)),
    rand,
  );
  const fallbackPool = shuffleInPlace(
    eligible.filter((e) => recentCorrect.has(e.front) && !srsDuePickedSet.has(e.front)),
    rand,
  );
  const ordered = [...srsDuePool, ...freshPool, ...fallbackPool];

  const out: QuizQuestion[] = [];
  const usedFronts = new Set<string>(excluded);

  for (const entry of ordered) {
    if (out.length >= params.count) break;
    if (usedFronts.has(entry.front)) continue;

    // Collect entries sharing at least one Kanji character (great for Hán-Việt compound traps!)
    const sharedKanjiMap = new Map<string, CleanVocabEntry>();
    for (const ch of entry.kanjiChars) {
      for (const peer of entriesByKanji.get(ch) ?? []) {
        if (peer.front !== entry.front && !sharedKanjiMap.has(peer.front)) {
          sharedKanjiMap.set(peer.front, peer);
        }
      }
    }
    const sharedPeers = shuffleInPlace([...sharedKanjiMap.values()], rand);

    if (params.skill === 'Kanji') {
      // Alternate between Mondai 1 (Kanji -> Reading) and Mondai 2 表記 (Contextual Reading+Meaning -> Kanji)
      const canDoReverse = entry.kanjiChars.length >= 2 && sharedPeers.length >= 3 && out.length % 5 >= 3;

      if (canDoReverse) {
        const distractors: CleanVocabEntry[] = [];
        for (const peer of sharedPeers) {
          if (
            peer.kanjiChars.length >= 2 &&
            peer.reading !== entry.reading &&
            !hasTokenOverlap(entry.meaningTokens, peer.meaningTokens)
          ) {
            distractors.push(peer);
            if (distractors.length >= 3) break;
          }
        }
        if (distractors.length === 3) {
          const optsRaw = shuffleInPlace([entry.front, ...distractors.map((d) => d.front)], rand);
          const correctIndex = optsRaw.indexOf(entry.front) as 0 | 1 | 2 | 3;
          const kanaContext =
            entry.exampleJa.length > 0 && entry.exampleJa.length <= 58
              ? replaceStandalone(entry.exampleJa, entry.front, `【${entry.reading}】`)
              : null;
          const revPrompt = kanaContext
            ? `${kanaContext}\nChọn chữ Hán đúng cho 【${entry.reading}】 (${entry.shortMeaning}):`
            : `Chọn chữ Hán đúng cho cách đọc 「${entry.reading}」 (${entry.shortMeaning}):`;
          usedFronts.add(entry.front);
          out.push({
            id: `q-gen-${params.level.toLowerCase()}-krev-${entry.id}`,
            level: params.level,
            skill: 'Kanji',
            prompt: revPrompt,
            sentenceReading: entry.exampleHira || entry.reading,
            sentenceMeaning: entry.exampleVi || `${entry.front}: ${entry.meaning}`,
            options: [optsRaw[0], optsRaw[1], optsRaw[2], optsRaw[3]],
            correctIndex,
            explanation: `「${entry.front}」(${entry.reading}) — ${entry.shortMeaning}.`,
            cardDraft: {
              front: entry.front,
              reading: entry.reading,
              meaning: entry.meaning,
              example: entry.exampleJa,
              exampleMeaning: entry.exampleVi,
              notes: entry.hanViet ? `Hán Việt: ${entry.hanViet}` : '',
              kind: 'Kanji',
            },
            createdAt: ts + out.length,
            source: 'builtin',
          });
          continue;
        }
      }

      // Standard Mondai 1: Kanji -> Hiragana reading with realistic phonetic distractors
      const forbidden = new Set<string>(readingsByFront.get(entry.front) ?? [entry.reading]);
      for (const alt of CROSS_LEVEL_ALT_READINGS[entry.front] ?? []) {
        forbidden.add(alt);
      }
      const neighborPool = [
        ...sharedPeers.map((p) => p.reading).filter(Boolean),
        ...(readingsByFirstKana.get(entry.reading[0]) ?? []),
      ];
      const distractors = generateReadingDistractors({
        reading: entry.reading,
        forbiddenReadings: forbidden,
        neighborReadings: neighborPool,
        rand,
      });
      if (distractors.length < 3) continue;

      const optsRaw = shuffleInPlace([entry.reading, ...distractors], rand);
      const correctIndex = optsRaw.indexOf(entry.reading) as 0 | 1 | 2 | 3;
      const highlightedExRaw =
        entry.exampleJa.length > 0 && entry.exampleJa.length <= 55
          ? highlightStandalone(entry.exampleJa, entry.front)
          : null;
      // Fall back to bare prompt when the example sentence contains the Hiragana reading (e.g. 生る/なる, 奴/やっこ).
      const highlightedEx =
        highlightedExRaw && !highlightedExRaw.includes(entry.reading) ? highlightedExRaw : null;
      const prompt = highlightedEx
        ? `${highlightedEx}\nCách đọc đúng của 【${entry.front}】 là gì?`
        : `Chọn cách đọc đúng của từ 「${entry.front}」:`;

      usedFronts.add(entry.front);
      out.push({
        id: `q-gen-${params.level.toLowerCase()}-kread-${entry.id}`,
        level: params.level,
        skill: 'Kanji',
        prompt,
        sentenceReading: entry.exampleHira || entry.reading,
        sentenceMeaning: entry.exampleVi || `${entry.front}: ${entry.meaning}`,
        options: [optsRaw[0], optsRaw[1], optsRaw[2], optsRaw[3]],
        correctIndex,
        explanation: `「${entry.front}」(${entry.reading}) — ${entry.shortMeaning}.`,
        cardDraft: {
          front: entry.front,
          reading: entry.reading,
          meaning: entry.meaning,
          example: entry.exampleJa,
          exampleMeaning: entry.exampleVi,
          notes: entry.hanViet ? `Hán Việt: ${entry.hanViet}` : '',
          kind: 'Kanji',
        },
        createdAt: ts + out.length,
        source: 'builtin',
      });
    } else {
      // Từ vựng: Meaning discrimination preferring same-Kanji compound distractors
      const distractorPool = [
        ...sharedPeers.filter((p) => p.level === params.level),
        ...sharedPeers.filter((p) => p.level !== params.level),
        ...shuffleInPlace(levelEntries.filter((p) => p.front !== entry.front), rand).slice(0, 40),
      ];
      const distractors: CleanVocabEntry[] = [];
      for (const peer of distractorPool) {
        if (peer.shortMeaning === entry.shortMeaning) continue;
        if (hasTokenOverlap(entry.meaningTokens, peer.meaningTokens)) continue;
        if (
          distractors.some(
            (d) =>
              d.front === peer.front ||
              d.shortMeaning === peer.shortMeaning ||
              hasTokenOverlap(d.meaningTokens, peer.meaningTokens),
          )
        ) {
          continue;
        }
        distractors.push(peer);
        if (distractors.length >= 3) break;
      }
      if (distractors.length < 3) continue;

      // Từ vựng: Rotate 3 authentic formats (Contextual Meaning / Sentence Cloze / Meaning -> JP Word)
      const clozeRaw =
        entry.exampleJa.length > 0 && entry.exampleJa.length <= 60 && entry.exampleVi.length > 0
          ? replaceStandalone(entry.exampleJa, entry.front, '（　　）')
          : null;
      const clozeSentence =
        clozeRaw && clozeRaw.includes(entry.front)
          ? entry.front.length >= 2
            ? clozeRaw.split(entry.front).join('（　　）')
            : null
          : clozeRaw;
      const highlightedEx =
        entry.exampleJa.length > 0 && entry.exampleJa.length <= 60
          ? highlightStandalone(entry.exampleJa, entry.front)
          : null;
      const modeSlot = out.length % 3;
      const useCloze = modeSlot === 1 && Boolean(clozeSentence);
      const useReverseJp = modeSlot === 2 && entry.kanjiChars.length >= 1;

      const hasDistinctReading = Boolean(entry.reading && entry.reading !== entry.front);

      if (useCloze || useReverseJp) {
        const jpOpts = shuffleInPlace([entry.front, ...distractors.map((d) => d.front)], rand);
        const correctIndex = jpOpts.indexOf(entry.front) as 0 | 1 | 2 | 3;
        // Hide Vietnamese meaning in Cloze prompt so learners solve purely from Japanese context (no answer leak).
        const prompt = useCloze
          ? `${clozeSentence}\nChọn từ thích hợp nhất điền vào （　　） theo ngữ cảnh câu trên:`
          : `Từ tiếng Nhật nào mang nghĩa 「${entry.shortMeaning}」?`;
        const tag = useCloze ? 'vcloze' : 'vrev';
        usedFronts.add(entry.front);
        out.push({
          id: `q-gen-${params.level.toLowerCase()}-${tag}-${entry.id}`,
          level: params.level,
          skill: 'Từ vựng',
          prompt,
          sentenceReading: entry.exampleHira || entry.reading || undefined,
          sentenceMeaning: entry.exampleVi || `${entry.front}: ${entry.meaning}`,
          options: [jpOpts[0], jpOpts[1], jpOpts[2], jpOpts[3]],
          correctIndex,
          explanation: `「${entry.front}」${hasDistinctReading ? ` (${entry.reading})` : ''} — ${entry.meaning}.`,
          cardDraft: {
            front: entry.front,
            reading: hasDistinctReading ? entry.reading : '',
            meaning: entry.meaning,
            example: entry.exampleJa,
            exampleMeaning: entry.exampleVi,
            notes: entry.hanViet ? `Hán Việt: ${entry.hanViet}` : '',
            kind: 'Từ vựng',
          },
          createdAt: ts + out.length,
          source: 'builtin',
        });
        continue;
      }

      const optsRaw = shuffleInPlace([entry.shortMeaning, ...distractors.map((d) => d.shortMeaning)], rand);
      const correctIndex = optsRaw.indexOf(entry.shortMeaning) as 0 | 1 | 2 | 3;
      const readingHint = hasDistinctReading ? ` (${entry.reading})` : '';
      const prompt = highlightedEx
        ? `${highlightedEx}\nNghĩa đúng của 【${entry.front}】${readingHint} là gì?`
        : `Chọn nghĩa đúng của từ 「${entry.front}」${readingHint}:`;

      usedFronts.add(entry.front);
      out.push({
        id: `q-gen-${params.level.toLowerCase()}-voc-${entry.id}`,
        level: params.level,
        skill: 'Từ vựng',
        prompt,
        sentenceReading: entry.exampleHira || entry.reading || undefined,
        sentenceMeaning: entry.exampleVi || `${entry.front}: ${entry.meaning}`,
        options: [optsRaw[0], optsRaw[1], optsRaw[2], optsRaw[3]],
        correctIndex,
        explanation: `「${entry.front}」${hasDistinctReading ? ` (${entry.reading})` : ''} — ${entry.meaning}.`,
        cardDraft: {
          front: entry.front,
          reading: hasDistinctReading ? entry.reading : '',
          meaning: entry.meaning,
          example: entry.exampleJa,
          exampleMeaning: entry.exampleVi,
          notes: entry.hanViet ? `Hán Việt: ${entry.hanViet}` : '',
          kind: 'Từ vựng',
        },
        createdAt: ts + out.length,
        source: 'builtin',
      });
    }
  }

  return out;
}

/**
 * Generate fresh contextual JLPT 言い換え (synonym/paraphrase) questions offline by pairing
 * distinct N3/N2 words that share an exact concise Vietnamese meaning and have a context sentence.
 */
export function generateOfflineSynonymQuestions(params: {
  packsByLevel: Partial<Record<QuizLevelChoice, CompactVocabRow[]>>;
  hvMap: KanjiHvMap;
  level: QuizLevelChoice;
  count: number;
  recentCorrectFronts?: Set<string>;
  excludeFronts?: Set<string>;
  rand?: () => number;
  now?: Date;
}): QuizQuestion[] {
  const rand = params.rand ?? Math.random;
  const now = params.now ?? new Date();
  const ts = now.getTime();
  const recentCorrect = params.recentCorrectFronts ?? new Set<string>();
  const excluded = params.excludeFronts ?? new Set<string>();

  interface RawSynRow {
    id: string;
    level: QuizLevelChoice;
    front: string;
    reading: string;
    meaning: string;
    normMeaning: string;
    segments: string[];
    pos: JapanesePosClass;
    distractorBucket: string;
    hanViet: string;
    exampleJa: string;
    exampleVi: string;
    exampleHira: string;
    tokens: Set<string>;
  }

  const allRows: RawSynRow[] = [];
  const bySegment = new Map<string, RawSynRow[]>();
  const seenFront = new Set<string>();

  for (const lvl of ALL_QUIZ_LEVELS) {
    for (const r of params.packsByLevel[lvl] ?? []) {
      const [id, rawFront, rawReading, rawMeaning, rawHv, rawExJa, rawExVi, rawExHira] = r;
      const front = rawFront.trim();
      const reading = rawReading.trim();
      const meaning = rawMeaning.trim();
      const normMeaning = meaning.toLowerCase();
      if (!front || !meaning || seenFront.has(front)) continue;
      const segments = normMeaning
        .split(/[;；]/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 3 && s.length <= 28);
      if (segments.length === 0 || segments.length > 3) continue;
      seenFront.add(front);
      const exJa = rawExJa.trim();
      const hv = formatHanVietCompound(decomposeKanji(front, params.hvMap)) || rawHv.trim().toUpperCase();
      const pos = classifyJapanesePos(front, reading, meaning, exJa);
      const row: RawSynRow = {
        id,
        level: lvl,
        front,
        reading,
        meaning,
        normMeaning,
        segments,
        pos,
        distractorBucket: synonymDistractorBucket(pos, front),
        hanViet: hv,
        exampleJa: exJa,
        exampleVi: rawExVi.trim(),
        exampleHira: (rawExHira ?? '').trim(),
        tokens: normalizeViTokens(meaning),
      };
      allRows.push(row);
      for (const seg of new Set(segments)) {
        const bucket = bySegment.get(seg) ?? [];
        bucket.push(row);
        bySegment.set(seg, bucket);
      }
    }
  }

  const levelDistractorPool = allRows.filter((r) => r.level === params.level && r.front.length <= 8);
  const allDistractorPool = allRows.filter((r) => r.front.length <= 8);
  if (levelDistractorPool.length < 4 && allDistractorPool.length < 4) return [];

  const candidatePairs: Array<{ target: RawSynRow; syn: RawSynRow }> = [];
  const seenPairTargets = new Set<string>();
  for (const group of bySegment.values()) {
    if (group.length < 2) continue;
    for (const target of group) {
      if (target.level !== params.level || seenPairTargets.has(target.front)) continue;
      if (!target.exampleJa || target.exampleJa.length > 60 || findStandaloneMatchIndex(target.exampleJa, target.front) === -1) continue;
      if (target.front.length === 1 && KANJI_CHAR_RE.test(target.front)) continue;
      const targetRead = target.reading || target.front;
      const syn = group.find(
        (p) =>
          p.front !== target.front &&
          (p.reading || p.front) !== targetRead &&
          !target.front.includes(p.front) &&
          !p.front.includes(target.front) &&
          !target.exampleJa.includes(p.front) &&
          !(p.front.length === 1 && KANJI_CHAR_RE.test(p.front)) &&
          areSynonymPosCompatible(target, p) &&
          hasCompatibleSynonymMeaning(target, p),
      );
      if (syn) {
        seenPairTargets.add(target.front);
        candidatePairs.push({ target, syn });
      }
    }
  }

  const pairKey = (t: RawSynRow, s: RawSynRow) => `${t.front} ≈ ${s.front}`;
  const freshPairs = shuffleInPlace(
    candidatePairs.filter(
      ({ target, syn }) =>
        !excluded.has(target.front) &&
        !excluded.has(pairKey(target, syn)) &&
        !recentCorrect.has(target.front) &&
        !recentCorrect.has(pairKey(target, syn)),
    ),
    rand,
  );
  const olderPairs = shuffleInPlace(
    candidatePairs.filter(
      ({ target, syn }) =>
        !excluded.has(target.front) &&
        !excluded.has(pairKey(target, syn)) &&
        (recentCorrect.has(target.front) || recentCorrect.has(pairKey(target, syn))),
    ),
    rand,
  );

  const out: QuizQuestion[] = [];
  const usedTargets = new Set<string>();

  for (const { target, syn } of [...freshPairs, ...olderPairs]) {
    if (out.length >= params.count) break;
    if (usedTargets.has(target.front)) continue;

    // Require distractors to match the answer's POS/script bucket (preferring same level first)
    const requireMultiCharKanji = syn.front.length >= 2 && KANJI_CHAR_RE.test(syn.front);
    const fitsDistractor = (d: RawSynRow) =>
      d.distractorBucket === syn.distractorBucket &&
      (!requireMultiCharKanji || d.front.length >= 2);
    const bucketPool = [
      ...shuffleInPlace(levelDistractorPool.filter(fitsDistractor), rand),
      ...shuffleInPlace(
        allDistractorPool.filter((d) => d.level !== params.level && fitsDistractor(d)),
        rand,
      ),
    ];
    const distractors: RawSynRow[] = [];
    for (const d of bucketPool) {
      if (d.front === target.front || d.front === syn.front) continue;
      if (d.normMeaning === target.normMeaning || hasTokenOverlap(d.tokens, target.tokens)) continue;
      if (distractors.some((x) => x.front === d.front || hasTokenOverlap(x.tokens, d.tokens))) continue;
      distractors.push(d);
      if (distractors.length >= 3) break;
    }
    if (distractors.length < 3) continue;

    const optsRaw = shuffleInPlace([syn.front, ...distractors.map((d) => d.front)], rand);
    const correctIndex = optsRaw.indexOf(syn.front) as 0 | 1 | 2 | 3;
    const frontPair = pairKey(target, syn);
    usedTargets.add(target.front);

    const targetDistinctRead = target.reading && target.reading !== target.front ? target.reading : '';
    const synDistinctRead = syn.reading && syn.reading !== syn.front ? syn.reading : '';

    out.push({
      id: `q-gen-${params.level.toLowerCase()}-syn-${target.id}`,
      level: params.level,
      skill: 'Đồng nghĩa',
      prompt: `${highlightStandalone(target.exampleJa, target.front) ?? target.exampleJa.replace(target.front, `【${target.front}】`)}\nTừ/cụm nào đồng nghĩa với 【${target.front}】 trong câu trên?`,
      sentenceReading:
        target.exampleHira ||
        [targetDistinctRead && `${target.front}: ${targetDistinctRead}`, synDistinctRead && `${syn.front}: ${synDistinctRead}`]
          .filter(Boolean)
          .join(' · ') ||
        undefined,
      sentenceMeaning: target.exampleVi || `${target.front} ≈ ${syn.front}: ${target.meaning}`,
      options: [optsRaw[0], optsRaw[1], optsRaw[2], optsRaw[3]],
      correctIndex,
      explanation: `「${target.front}」${targetDistinctRead ? ` (${targetDistinctRead})` : ''} ≈ 「${syn.front}」${synDistinctRead ? ` (${synDistinctRead})` : ''} — cùng nghĩa: ${target.meaning}.`,
      cardDraft: {
        front: frontPair,
        reading: [targetDistinctRead, synDistinctRead].filter(Boolean).join(' / '),
        meaning: target.meaning,
        example: target.exampleJa,
        exampleMeaning: target.exampleVi,
        notes: target.hanViet ? `Đồng nghĩa (言い換え) · Hán Việt: ${target.hanViet}` : 'Cặp đồng nghĩa (言い換え)',
        kind: 'Từ vựng',
      },
      createdAt: ts + out.length,
      source: 'builtin',
    });
  }

  return out;
}

export interface AdaptiveOfflineQuizBundle {
  initialQuestions: QuizQuestion[];
  /** Reserve pools by level for live in-session CAT-lite step-up / step-down when level === 'ALL'. */
  reservesByLevel?: Partial<Record<QuizLevelChoice, QuizQuestion[]>>;
  startLevel: QuizLevelChoice;
  baseLevel: StudyTrack;
  nextLevel: QuizLevelChoice;
}

/**
 * Build a fresh offline quiz session combining procedural Kanji/Vocab/Synonym questions (from 8,286 N5-N1 words)
 * with curated Grammar/Reading/Synonym banks, calibrated to current track (N5->N4..N2->N1) & skill weaknesses.
 */
export type QuizSkillSelection = SkillArea | SkillArea[] | 'AUTO_WEAK';

export async function buildAdaptiveOfflineQuizSession(params: {
  bank: QuizQuestion[];
  attempts: QuizAttempt[];
  profile: SkillStat[];
  readiness: ReadinessSummary;
  hvMap: KanjiHvMap;
  track?: StudyTrack;
  level: 'ALL' | QuizLevelChoice;
  skill: QuizSkillSelection;
  count: number;
  srsDueFronts?: Set<string>;
  rand?: () => number;
  now?: Date;
}): Promise<AdaptiveOfflineQuizBundle> {
  const rand = params.rand ?? Math.random;
  const track = params.track ?? 'N3';
  const [baseLvl, nextLvl] = TRACK_PAIRS[track];
  const selectedSkills = Array.isArray(params.skill)
    ? params.skill
    : params.skill === 'AUTO_WEAK'
      ? []
      : [params.skill];
  const needPacks =
    selectedSkills.length === 0 ||
    selectedSkills.some((s) => s === 'Kanji' || s === 'Từ vựng' || s === 'Đồng nghĩa');

  const packsByLevel: Partial<Record<QuizLevelChoice, CompactVocabRow[]>> = {};
  if (needPacks) {
    const levelsToLoad = new Set<QuizLevelChoice>([baseLvl, nextLvl]);
    if (params.level !== 'ALL') {
      levelsToLoad.add(params.level);
    }
    const loaded = await Promise.all(
      [...levelsToLoad].map(async (lvl) => [lvl, await loadVocabPack(lvl)] as const),
    );
    for (const [lvl, rows] of loaded) {
      packsByLevel[lvl] = rows;
    }
  }

  return assembleAdaptiveOfflineQuiz({
    ...params,
    track,
    packsByLevel,
    rand,
  });
}

/** Pure synchronous assembly helper (separated for deterministic unit testing). */
export function assembleAdaptiveOfflineQuiz(params: {
  packsByLevel: Partial<Record<QuizLevelChoice, CompactVocabRow[]>>;
  bank: QuizQuestion[];
  attempts: QuizAttempt[];
  profile: SkillStat[];
  readiness: ReadinessSummary;
  hvMap: KanjiHvMap;
  track?: StudyTrack;
  level: 'ALL' | QuizLevelChoice;
  skill: QuizSkillSelection;
  count: number;
  srsDueFronts?: Set<string>;
  rand?: () => number;
  now?: Date;
}): AdaptiveOfflineQuizBundle {
  const rand = params.rand ?? Math.random;
  const nowMs = (params.now ?? new Date()).getTime();
  const READING_PASSAGE_COOLDOWN_MS = 7 * 86_400_000;
  const track = params.track ?? 'N3';
  const [baseLevel, nextLevel] = TRACK_PAIRS[track];
  const seenQuestionIds = new Set(params.attempts.map((a) => a.questionId));

  // Build 7-day cooldown set of Reading passages so multi-question passages don't repeat back-to-back
  const passageByQuestionId = new Map<string, string>();
  for (const q of params.bank) {
    const p = q.passage?.trim();
    if (q.skill === 'Đọc hiểu' && p) {
      passageByQuestionId.set(q.id, p);
    }
  }
  const recentReadingPassages = new Set<string>();
  for (const a of params.attempts) {
    if (nowMs - a.answeredAt <= READING_PASSAGE_COOLDOWN_MS) {
      const p = passageByQuestionId.get(a.questionId);
      if (p) recentReadingPassages.add(p);
    }
  }

  const selectReadingWithCooldown = (lvl: QuizLevelChoice, n: number): QuizQuestion[] => {
    if (n <= 0) return [];
    const levelReading = params.bank.filter((q) => q.level === lvl && q.skill === 'Đọc hiểu');
    if (levelReading.length === 0) return [];
    const coolBank = levelReading.filter((q) => {
      const p = q.passage?.trim();
      return !p || !recentReadingPassages.has(p);
    });
    const picked =
      coolBank.length > 0
        ? selectAdaptiveQuestions(coolBank, params.attempts, params.profile, {
            level: lvl,
            skill: 'Đọc hiểu',
            count: n,
            rand,
          })
        : [];
    if (picked.length >= n) return picked.slice(0, n);
    const pickedIds = new Set(picked.map((q) => q.id));
    const hotBank = levelReading.filter((q) => !pickedIds.has(q.id));
    if (hotBank.length === 0) return picked;
    const fallback = selectAdaptiveQuestions(hotBank, params.attempts, params.profile, {
      level: lvl,
      skill: 'Đọc hiểu',
      count: n - picked.length,
      rand,
    });
    return [...picked, ...fallback].slice(0, n);
  };

  // Deprioritize all recently seen fronts (both right & wrong; missed items go to dedicated Câu sai tab)
  const recentCorrectFronts = new Set<string>();
  const sortedAttempts = [...params.attempts].sort((a, b) => b.answeredAt - a.answeredAt).slice(0, 800);
  for (const a of sortedAttempts) {
    if (a.itemFront) recentCorrectFronts.add(a.itemFront.trim());
  }

  const baseScore =
    params.readiness.levelScores?.[baseLevel] ?? (baseLevel === 'N3' ? params.readiness.n3Score : null);
  const startLevel: QuizLevelChoice =
    params.level !== 'ALL'
      ? params.level
      : baseScore !== null &&
          baseScore >= 75 &&
          (params.readiness.avgResponseSec === null || params.readiness.avgResponseSec <= SLOW_RESPONSE_MS / 1000)
        ? nextLevel
        : baseLevel;

  const weakest = getWeakestSkill(params.profile)?.skill ?? 'Kanji';

  const selectedSkills: SkillArea[] = Array.isArray(params.skill)
    ? [...new Set(params.skill)]
    : params.skill === 'AUTO_WEAK'
      ? []
      : [params.skill];

  // Helper to generate `n` questions for one exact skill + level, deduplicating fronts across mixed skills
  const buildSingleSkill = (
    lvl: QuizLevelChoice,
    sk: SkillArea,
    n: number,
    usedFronts: Set<string>,
  ): QuizQuestion[] => {
    if (n <= 0) return [];
    if (sk === 'Kanji' || sk === 'Từ vựng') {
      const generated = generateOfflineVocabKanjiQuestions({
        packsByLevel: params.packsByLevel,
        hvMap: params.hvMap,
        level: lvl,
        skill: sk,
        count: n,
        recentCorrectFronts,
        srsDueFronts: params.srsDueFronts,
        excludeFronts: usedFronts,
        rand,
      });
      generated.forEach((q) => usedFronts.add(q.cardDraft.front.trim()));
      if (generated.length >= n) return generated.slice(0, n);
      const fallback = selectAdaptiveQuestions(params.bank, params.attempts, params.profile, {
        level: lvl,
        skill: sk,
        count: n - generated.length,
        rand,
      });
      fallback.forEach((q) => usedFronts.add(q.cardDraft.front.trim()));
      return [...generated, ...fallback].slice(0, n);
    }

    if (sk === 'Đồng nghĩa') {
      const bankSyn = selectAdaptiveQuestions(params.bank, params.attempts, params.profile, {
        level: lvl,
        skill: 'Đồng nghĩa',
        count: n,
        rand,
      }).filter((q) => !recentCorrectFronts.has(q.cardDraft.front.trim()) && !usedFronts.has(q.cardDraft.front.trim()));
      bankSyn.forEach((q) => usedFronts.add(q.cardDraft.front.trim()));
      const generatedSyn =
        bankSyn.length < n
          ? generateOfflineSynonymQuestions({
              packsByLevel: params.packsByLevel,
              hvMap: params.hvMap,
              level: lvl,
              count: n - bankSyn.length,
              recentCorrectFronts,
              excludeFronts: usedFronts,
              rand,
            })
          : [];
      generatedSyn.forEach((q) => usedFronts.add(q.cardDraft.front.trim()));
      const merged = [...bankSyn, ...generatedSyn];
      if (merged.length >= n) return merged.slice(0, n);
      const extraBank = selectAdaptiveQuestions(params.bank, params.attempts, params.profile, {
        level: lvl,
        skill: 'Đồng nghĩa',
        count: n,
        rand,
      }).filter((q) => !merged.some((m) => m.id === q.id));
      return [...merged, ...extraBank].slice(0, n);
    }

    if (sk === 'Đọc hiểu') {
      return selectReadingWithCooldown(lvl, n);
    }

    return selectAdaptiveQuestions(params.bank, params.attempts, params.profile, {
      level: lvl,
      skill: sk,
      count: n,
      rand,
    });
  };

  // Helper to produce `want` questions for a given exact level respecting single, multi-tick, or AUTO_WEAK selection
  const buildForLevel = (lvl: QuizLevelChoice, want: number): QuizQuestion[] => {
    if (selectedSkills.length === 1) {
      return buildSingleSkill(lvl, selectedSkills[0], want, new Set());
    }

    if (selectedSkills.length >= 2) {
      const orderedSkills = shuffleInPlace([...selectedSkills], rand);
      const baseQuota = Math.floor(want / orderedSkills.length);
      const remainder = want % orderedSkills.length;
      const usedFronts = new Set<string>();
      const usedIds = new Set<string>();
      const combined: QuizQuestion[] = [];

      orderedSkills.forEach((sk, idx) => {
        const qNeed = baseQuota + (idx < remainder ? 1 : 0);
        const batch = buildSingleSkill(lvl, sk, qNeed, usedFronts).filter((q) => !usedIds.has(q.id));
        batch.forEach((q) => usedIds.add(q.id));
        combined.push(...batch);
      });

      // Top up any shortfall from the other ticked skills so full requested count is delivered
      if (combined.length < want) {
        for (const sk of orderedSkills) {
          if (combined.length >= want) break;
          const extra = buildSingleSkill(lvl, sk, want - combined.length, usedFronts).filter(
            (q) => !usedIds.has(q.id),
          );
          extra.forEach((q) => usedIds.add(q.id));
          combined.push(...extra);
        }
      }

      return shuffleInPlace(combined, rand).slice(0, want);
    }

    // AUTO_WEAK: mix fresh procedural Kanji/Vocab/Synonym + 100% curated Grammar/Context/Star/Reading.
    // Down-weight curated skills with 0 unseen questions left at `lvl` so long-term Month 2-3 learners stop seeing repeats!
    const curatedSkills: ReadonlyArray<SkillArea> = ['Ngữ pháp', 'Ngữ cảnh', 'Sắp xếp ★', 'Đọc hiểu'];
    const unseenCountBySkill = new Map<SkillArea, number>();
    for (const sk of curatedSkills) {
      const cnt = params.bank.filter(
        (q) => q.level === lvl && q.skill === sk && !seenQuestionIds.has(q.id),
      ).length;
      unseenCountBySkill.set(sk, cnt);
    }

    const skillWeights: Record<SkillArea, number> = {
      Kanji: 1,
      'Từ vựng': 1,
      'Đồng nghĩa': 1.05,
      'Ngữ pháp': (unseenCountBySkill.get('Ngữ pháp') ?? 0) > 0 ? 1.05 : 0.22,
      'Ngữ cảnh': (unseenCountBySkill.get('Ngữ cảnh') ?? 0) > 0 ? 0.95 : 0.22,
      'Sắp xếp ★': (unseenCountBySkill.get('Sắp xếp ★') ?? 0) > 0 ? 0.95 : 0.22,
      'Đọc hiểu': (unseenCountBySkill.get('Đọc hiểu') ?? 0) > 0 ? 1.0 : 0.22,
    };
    const effectiveWeakest =
      !curatedSkills.includes(weakest) || (unseenCountBySkill.get(weakest) ?? 0) > 0
        ? weakest
        : (params.profile.find(
            (s) => !curatedSkills.includes(s.skill) || (unseenCountBySkill.get(s.skill) ?? 0) > 0,
          )?.skill ?? 'Từ vựng');

    // Prevent small-session (e.g. 5-question) starvation of lower-weight skills like Ngữ cảnh & Sắp xếp ★:
    // boost skills with 0 attempts or fewer attempts than peers at `lvl` whenever unseen items remain.
    const attemptsAtLvl = new Map<SkillArea, number>();
    for (const a of params.attempts) {
      if (a.level === lvl) {
        attemptsAtLvl.set(a.skill, (attemptsAtLvl.get(a.skill) ?? 0) + 1);
      }
    }
    const maxAttemptsAtLvl = Math.max(0, ...ALL_SKILLS.map((sk) => attemptsAtLvl.get(sk) ?? 0));
    for (const sk of ALL_SKILLS) {
      const hasUnseen = !curatedSkills.includes(sk) || (unseenCountBySkill.get(sk) ?? 0) > 0;
      if (!hasUnseen) continue;
      const cnt = attemptsAtLvl.get(sk) ?? 0;
      if (cnt === 0) {
        skillWeights[sk] += 1.35;
      } else if (maxAttemptsAtLvl > cnt) {
        skillWeights[sk] += ((maxAttemptsAtLvl - cnt) / maxAttemptsAtLvl) * 0.75;
      }
    }
    skillWeights[effectiveWeakest] = Math.max(skillWeights[effectiveWeakest], 2.2);
    const totalWeight = ALL_SKILLS.reduce((s, sk) => s + skillWeights[sk], 0);

    // Allocate exact integer quotas summing cleanly to `want` (even for small 5-question sessions)
    const rawQuotas = ALL_SKILLS.map((sk) => ({
      sk,
      exact: (skillWeights[sk] / totalWeight) * want,
      attempts: attemptsAtLvl.get(sk) ?? 0,
    }));
    const quotas = {} as Record<SkillArea, number>;
    let allocated = 0;
    for (const r of rawQuotas) {
      const q = Math.floor(r.exact);
      quotas[r.sk] = q;
      allocated += q;
    }
    const remainders = [...rawQuotas].sort(
      (a, b) =>
        (b.exact - Math.floor(b.exact)) - (a.exact - Math.floor(a.exact)) ||
        a.attempts - b.attempts ||
        (b.sk === effectiveWeakest ? 1 : 0) - (a.sk === effectiveWeakest ? 1 : 0),
    );
    for (let i = 0; i < remainders.length && allocated < want; i += 1) {
      quotas[remainders[i].sk] += 1;
      allocated += 1;
    }
    if (quotas[effectiveWeakest] === 0 && want > 0) {
      const donor = ALL_SKILLS.find((sk) => sk !== effectiveWeakest && quotas[sk] > 0);
      if (donor) quotas[donor] -= 1;
      quotas[effectiveWeakest] = 1;
    }

    // Curated-only banks (ZERO brittle procedural auto-generation for Grammar, Context, Star-order, Reading)
    const grammarQs =
      quotas['Ngữ pháp'] > 0
        ? selectAdaptiveQuestions(params.bank, params.attempts, params.profile, {
            level: lvl,
            skill: 'Ngữ pháp',
            count: quotas['Ngữ pháp'],
            rand,
          })
        : [];
    const contextQs =
      quotas['Ngữ cảnh'] > 0
        ? selectAdaptiveQuestions(params.bank, params.attempts, params.profile, {
            level: lvl,
            skill: 'Ngữ cảnh',
            count: quotas['Ngữ cảnh'],
            rand,
          })
        : [];
    const starQs =
      quotas['Sắp xếp ★'] > 0
        ? selectAdaptiveQuestions(params.bank, params.attempts, params.profile, {
            level: lvl,
            skill: 'Sắp xếp ★',
            count: quotas['Sắp xếp ★'],
            rand,
          })
        : [];
    const readingQs = quotas['Đọc hiểu'] > 0 ? selectReadingWithCooldown(lvl, quotas['Đọc hiểu']) : [];
    // Filter out already-seen curated Synonyms in AUTO_WEAK so all 582 procedural Synonyms unlock cleanly!
    const synBankQs =
      quotas['Đồng nghĩa'] > 0
        ? selectAdaptiveQuestions(params.bank, params.attempts, params.profile, {
            level: lvl,
            skill: 'Đồng nghĩa',
            count: quotas['Đồng nghĩa'],
            rand,
          }).filter(
            (q) => !seenQuestionIds.has(q.id) && !recentCorrectFronts.has(q.cardDraft.front.trim()),
          )
        : [];
    const synGenerated =
      synBankQs.length < quotas['Đồng nghĩa']
        ? generateOfflineSynonymQuestions({
            packsByLevel: params.packsByLevel,
            hvMap: params.hvMap,
            level: lvl,
            count: quotas['Đồng nghĩa'] - synBankQs.length,
            recentCorrectFronts,
            excludeFronts: new Set(synBankQs.map((q) => q.cardDraft.front.trim())),
            rand,
          })
        : [];
    const synQs =
      synBankQs.length + synGenerated.length >= quotas['Đồng nghĩa']
        ? [...synBankQs, ...synGenerated]
        : [
            ...synBankQs,
            ...synGenerated,
            ...selectAdaptiveQuestions(params.bank, params.attempts, params.profile, {
              level: lvl,
              skill: 'Đồng nghĩa',
              count: quotas['Đồng nghĩa'],
              rand,
            }).filter((q) => !synBankQs.some((m) => m.id === q.id)),
          ].slice(0, quotas['Đồng nghĩa']);

    const remainingSlots = Math.max(
      0,
      want - grammarQs.length - contextQs.length - starQs.length - readingQs.length - synQs.length,
    );
    const baseKanji = Math.min(remainingSlots, quotas['Kanji']);
    const baseVocab = Math.min(remainingSlots - baseKanji, quotas['Từ vựng']);
    const extraSlots = Math.max(0, remainingSlots - baseKanji - baseVocab);
    const extraKanji =
      effectiveWeakest === 'Kanji'
        ? Math.ceil(extraSlots * 0.6)
        : effectiveWeakest === 'Từ vựng'
          ? Math.floor(extraSlots * 0.4)
          : Math.ceil(extraSlots / 2);
    const kanjiTarget = baseKanji + extraKanji;
    const vocabTarget = baseVocab + Math.max(0, extraSlots - extraKanji);

    const kanjiQs =
      kanjiTarget > 0
        ? generateOfflineVocabKanjiQuestions({
            packsByLevel: params.packsByLevel,
            hvMap: params.hvMap,
            level: lvl,
            skill: 'Kanji',
            count: kanjiTarget,
            recentCorrectFronts,
            srsDueFronts: params.srsDueFronts,
            rand,
          })
        : [];
    const usedFronts = new Set(kanjiQs.map((q) => q.cardDraft.front));
    const vocabQs =
      vocabTarget > 0
        ? generateOfflineVocabKanjiQuestions({
            packsByLevel: params.packsByLevel,
            hvMap: params.hvMap,
            level: lvl,
            skill: 'Từ vựng',
            count: vocabTarget,
            recentCorrectFronts,
            srsDueFronts: params.srsDueFronts,
            excludeFronts: usedFronts,
            rand,
          })
        : [];

    // Put weakest-skill questions toward the start while keeping variety
    const combined = [...kanjiQs, ...vocabQs, ...synQs, ...grammarQs, ...contextQs, ...starQs, ...readingQs];
    const priority = shuffleInPlace(
      combined.filter((q) => q.skill === effectiveWeakest),
      rand,
    );
    const others = shuffleInPlace(
      combined.filter((q) => q.skill !== effectiveWeakest),
      rand,
    );
    const interleaved: QuizQuestion[] = [];
    while (priority.length > 0 || others.length > 0) {
      if (priority.length > 0) interleaved.push(priority.shift()!);
      if (others.length > 0) interleaved.push(others.shift()!);
    }
    return interleaved.slice(0, want);
  };

  if (params.level !== 'ALL' || baseLevel === nextLevel) {
    const targetLvl = params.level !== 'ALL' ? params.level : baseLevel;
    return {
      initialQuestions: buildForLevel(targetLvl, params.count),
      startLevel: targetLvl,
      baseLevel,
      nextLevel,
    };
  }

  // For ALL (baseLevel <-> nextLevel): build reserves so live session can dynamically step up/down!
  const basePool = buildForLevel(baseLevel, params.count);
  const nextPool = buildForLevel(nextLevel, params.count);

  const primaryPool = startLevel === nextLevel ? nextPool : basePool;
  const secondaryPool = startLevel === nextLevel ? basePool : nextPool;
  const firstQuestion = primaryPool.shift() ?? secondaryPool.shift();

  return {
    initialQuestions: firstQuestion ? [firstQuestion] : [],
    reservesByLevel: { [baseLevel]: basePool, [nextLevel]: nextPool },
    startLevel,
    baseLevel,
    nextLevel,
  };
}

/**
 * Live CAT-lite adaptive step between questions:
 * - 2 consecutive fast correct answers (<=20s) -> step UP to nextLevel
 * - 1 wrong or slow (>25s) answer -> step DOWN to baseLevel
 */
export function computeNextAdaptiveLevel(params: {
  currentLevel: QuizLevelChoice;
  baseLevel?: QuizLevelChoice;
  nextLevel?: QuizLevelChoice;
  skill?: SkillArea;
  correct: boolean;
  responseMs: number;
  prevFastStreak: number;
}): { nextLevel: QuizLevelChoice; nextFastStreak: number; shiftNote?: string } {
  const baseLvl = params.baseLevel ?? 'N3';
  const nextLvl = params.nextLevel ?? 'N2';
  if (baseLvl === nextLvl) {
    return { nextLevel: baseLvl, nextFastStreak: 0 };
  }
  const slowLimit = getSlowThresholdMs(params.skill);
  const fastLimit =
    params.skill === 'Đọc hiểu' ? 50_000 : params.skill === 'Sắp xếp ★' ? 30_000 : 20_000;
  const isFastCorrect = params.correct && params.responseMs <= fastLimit;
  const isSlow = params.responseMs > slowLimit;

  if (isFastCorrect) {
    const streak = params.prevFastStreak + 1;
    if (streak >= 2 && params.currentLevel === baseLvl) {
      return {
        nextLevel: nextLvl,
        nextFastStreak: 0,
        shiftNote: `↑ Đúng nhanh liên tiếp — tự nâng lên ${nextLvl}`,
      };
    }
    return { nextLevel: params.currentLevel, nextFastStreak: streak };
  }

  if (!params.correct || isSlow) {
    if (params.currentLevel === nextLvl) {
      const slowSec = Math.round(slowLimit / 1000);
      return {
        nextLevel: baseLvl,
        nextFastStreak: 0,
        shiftNote: !params.correct
          ? `↓ Tự hạ về ${baseLvl} củng cố gốc`
          : `↓ Phản xạ >${slowSec}s — củng cố tốc độ ${baseLvl}`,
      };
    }
    return { nextLevel: params.currentLevel, nextFastStreak: 0 };
  }

  // Correct but 20-25s (borderline pace): keep current level, reset fast streak
  return { nextLevel: params.currentLevel, nextFastStreak: 0 };
}
