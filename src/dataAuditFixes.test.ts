import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { GRAMMAR_QUESTIONS } from './grammarBank';
import {
  createCardFromCompound,
  decomposeKanji,
  findRelatedCompounds,
  formatHanVietCompound,
  loadAllPacksForKanjiLookup,
  type KanjiHvMap,
} from './kanjiHv';
import {
  assembleAdaptiveOfflineQuiz,
  buildAdaptiveOfflineQuizSession,
  generateOfflineSynonymQuestions,
  generateOfflineVocabKanjiQuestions,
  generateReadingDistractors,
} from './offlineQuizGen';
import { BUILTIN_QUESTIONS } from './quizBank';
import { READING_QUESTIONS } from './readingBank';
import {
  buildOfflineVocabDict,
  parseRubySegments,
  rubyToHiragana,
  stripRuby,
  tokenizePassageForTap,
  tokenizeRubyPassageForTap,
} from './readingRuby';
import {
  buildCardFromReadingGloss,
  extractSentenceForWord,
  hasCardFrontReading,
} from './readingSave';
import { SYNONYM_QUESTIONS } from './synonymBank';
import { createSeedState } from './seed';
import { computeReadinessSummary, computeSkillProfile } from './weakness';
import { JLPT_PACKS, type CompactVocabRow, type PackLevel } from './vocabPacks';

const PACKS_DIR = path.resolve(process.cwd(), 'public', 'packs');

function readPackJson(level: PackLevel): CompactVocabRow[] {
  return JSON.parse(
    fs.readFileSync(path.join(PACKS_DIR, `${level.toLowerCase()}.json`), 'utf8'),
  ) as CompactVocabRow[];
}

function readKanjiHvJson(): KanjiHvMap {
  return JSON.parse(fs.readFileSync(path.join(PACKS_DIR, 'kanji-hv.json'), 'utf8')) as KanjiHvMap;
}

describe('P0/P1/P2 Offline quiz generator regressions (offlineQuizGen)', () => {
  it('never emits duplicate options in generateReadingDistractors even with duplicate neighbors', () => {
    const cases = [
      {
        reading: 'うたう',
        forbidden: new Set(['うたう']),
        neighbors: ['うた', 'うた', 'うだ', 'うたう', 'うそ', 'うそ'],
      },
      {
        reading: 'れいぎ',
        forbidden: new Set(['れいぎ']),
        neighbors: ['れつ', 'れい', 'れい', 'れいぎ', 'れき', 'れき'],
      },
      {
        reading: 'せい',
        forbidden: new Set(['せい', 'せ']),
        neighbors: ['せき', 'せき', 'せん', 'せん', 'せつ'],
      },
    ];
    for (const c of cases) {
      for (let seed = 1; seed <= 10; seed++) {
        let s = seed * 97;
        const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
        const dist = generateReadingDistractors({
          reading: c.reading,
          forbiddenReadings: c.forbidden,
          neighborReadings: c.neighbors,
          rand,
        });
        expect(new Set([c.reading, ...dist]).size).toBe(1 + dist.length);
      }
    }
  });

  it('never inserts sokuon っ directly after ん, っ, or ー', () => {
    const readings = ['ぎんこう', 'でんしゃ', 'かんけい', 'しんぱい', 'きっぷ', 'せーたー', 'ぶんか', 'てんき'];
    for (const r of readings) {
      for (let seed = 1; seed <= 8; seed++) {
        let s = seed * 31;
        const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
        const dist = generateReadingDistractors({
          reading: r,
          forbiddenReadings: new Set([r]),
          neighborReadings: ['ぎこう', 'でんわ', 'かんじ', 'ぶんぽう', 'てんさい'],
          rand,
        });
        for (const d of dist) {
          expect(d).not.toMatch(/[んっー]っ/);
        }
      }
    }
  });

  it('forbids cross-level alternate readings as wrong Kanji distractors even on single-level packs', () => {
    const singleN5: CompactVocabRow[] = [
      ['1', '入口', 'いりぐち', 'lối vào', 'nhập khẩu', '入口で待つ。', 'Chờ ở lối vào.'],
      ['2', '丈夫', 'じょうぶ', 'chắc chắn; khỏe mạnh', 'trượng phu', '丈夫な靴だ。', 'Đôi giày bền chắc.'],
      ['3', '背', 'せ', 'lưng; chiều cao', 'bối', '背が高い。', 'Dáng cao.'],
      ['4', '出口', 'でぐち', 'lối ra', 'xuất khẩu', '出口はあちら。', 'Lối ra ở đằng kia.'],
      ['5', '大人', 'おとな', 'người lớn', 'đại nhân', '大人になる。', 'Trở thành người lớn.'],
    ];
    const singleN3: CompactVocabRow[] = [
      ['6', '審判', 'しんぱん', 'trọng tài; phán quyết', 'thẩm phán', '審判が笛を吹く。', 'Trọng tài thổi còi.'],
      ['7', '背', 'せい', 'chiều cao; vóc dáng', 'bối', '背が伸びた。', 'Đã cao thêm.'],
      ['8', '審査', 'しんさ', 'thẩm định', 'thẩm tra', '書類を審査する。', 'Thẩm định hồ sơ.'],
      ['9', '判断', 'はんだん', 'phán đoán', 'phán đoán', '自分で判断する。', 'Tự phán đoán.'],
      ['10', '批判', 'ひはん', 'phê phán', 'phê phán', '計画を批判する。', 'Phê phán kế hoạch.'],
    ];

    for (let seed = 1; seed <= 12; seed++) {
      let s = seed * 131;
      const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      const qN5 = generateOfflineVocabKanjiQuestions({
        packsByLevel: { N5: singleN5 },
        hvMap: {},
        level: 'N5',
        skill: 'Kanji',
        count: 5,
        rand,
      });
      const iriguchi = qN5.find((q) => q.cardDraft.front === '入口');
      if (iriguchi && iriguchi.options[iriguchi.correctIndex] === 'いりぐち') {
        expect(iriguchi.options).not.toContain('いりくち');
      }
      const joubu = qN5.find((q) => q.cardDraft.front === '丈夫');
      if (joubu && joubu.options[joubu.correctIndex] === 'じょうぶ') {
        expect(joubu.options).not.toContain('じょうふ');
      }

      const qN3 = generateOfflineVocabKanjiQuestions({
        packsByLevel: { N3: singleN3 },
        hvMap: {},
        level: 'N3',
        skill: 'Kanji',
        count: 5,
        rand,
      });
      const shinpan = qN3.find((q) => q.cardDraft.front === '審判');
      if (shinpan && shinpan.options[shinpan.correctIndex] === 'しんぱん') {
        expect(shinpan.options).not.toContain('しんばん');
      }
      const sei = qN3.find((q) => q.cardDraft.front === '背');
      if (sei && sei.options[sei.correctIndex] === 'せい') {
        expect(sei.options).not.toContain('せ');
      }
    }
  });

  it('avoids leaking Kanji reading inside example sentence (e.g. 生る/なる, 奴/やっこ)', () => {
    const pack: CompactVocabRow[] = [
      ['1', '生る', 'なる', 'sinh hoa kết quả', 'sinh', '秋になると、この木においしい実が生る。', 'Đến mùa thu, cây này kết trái ngon.'],
      ['2', '奴', 'やっこ', 'kẻ hầu; gã', 'nô', '大名行列等では奴（やっこ）の役を務めた。', 'Đóng vai người hầu trong đoàn rước.'],
      ['3', '夏', 'なつ', 'mùa hè', 'hạ', '夏は海へ行く。', 'Mùa hè đi biển.'],
      ['4', '波', 'なみ', 'sóng biển', 'ba', '波が高い。', 'Sóng cao.'],
      ['5', '鍋', 'なべ', 'cái nồi', 'oa', '鍋で煮る。', 'Nấu bằng nồi.'],
      ['6', '生む', 'うむ', 'sinh ra', 'sinh', '結果を生む。', 'Tạo ra kết quả.'],
      ['7', '野球', 'やきゅう', 'bóng chày', 'dã cầu', '野球を見る。', 'Xem bóng chày.'],
      ['8', '野菜', 'やさい', 'rau củ', 'dã thái', '野菜を食べる。', 'Ăn rau.'],
    ];
    const qs = generateOfflineVocabKanjiQuestions({
      packsByLevel: { N2: pack },
      hvMap: {},
      level: 'N2',
      skill: 'Kanji',
      count: 8,
      rand: () => 0.1,
    });
    const naruQ = qs.find((q) => q.cardDraft.front === '生る');
    expect(naruQ).toBeDefined();
    expect(naruQ!.prompt).not.toContain('なる');
    const yakkoQ = qs.find((q) => q.cardDraft.front === '奴');
    expect(yakkoQ).toBeDefined();
    expect(yakkoQ!.prompt).not.toContain('やっこ');
  });

  it('dedupes homograph fronts in Từ vựng distractors and suppresses redundant reading === front hints', () => {
    const multiLevel: Partial<Record<PackLevel, CompactVocabRow[]>> = {
      N3: [
        ['1', 'おる', 'おる', 'ở; hiện diện', '', '家におる。', 'Ở nhà.'],
        ['2', '認める', 'みとめる', 'công nhận thành tích', 'nhận', '功績を認める。', 'Công nhận thành tích.'],
        ['3', '約束', 'やくそく', 'lời hứa hẹn', 'ước thúc', '約束を守る。', 'Giữ lời hứa.'],
        ['4', '準備', 'じゅんび', 'sửa soạn hành lý', 'chuẩn bị', '旅行の準備をする。', 'Chuẩn bị du lịch.'],
        ['5', '確認', 'かくにん', 'kiểm tra tài liệu', 'xác nhận', '書類を確認する。', 'Kiểm tra tài liệu.'],
      ],
      N1: [
        ['6', '認める', 'したためる', 'viết thư tay trang trọng', 'nhận', '手紙を認める。', 'Viết thư tay.'],
      ],
    };

    for (let seed = 1; seed <= 8; seed++) {
      let s = seed * 53;
      const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      const qs = generateOfflineVocabKanjiQuestions({
        packsByLevel: multiLevel,
        hvMap: {},
        level: 'N3',
        skill: 'Từ vựng',
        count: 5,
        rand,
      });
      for (const q of qs) {
        expect(new Set(q.options).size).toBe(4);
        if (q.cardDraft.front === 'おる') {
          expect(q.prompt).not.toContain('(おる)');
          expect(q.explanation).not.toContain('(おる)');
        }
      }
    }
  });

  it('rejects trivial substring pairs and sentence leaks in procedural Đồng nghĩa', () => {
    const synPack: Partial<Record<PackLevel, CompactVocabRow[]>> = {
      N3: [
        ['1', '金曜日', 'きんようび', 'thứ sáu', 'kim diệu nhật', '金曜日に会いましょう。', 'Gặp nhau vào thứ sáu nhé.'],
        ['2', '金曜', 'きんよう', 'thứ sáu', 'kim diệu', '金曜の夜に飲む。', 'Uống tối thứ sáu.'],
        ['3', 'お菓子', 'おかし', 'bánh kẹo', 'quả tử', 'お菓子を食べる。', 'Ăn bánh kẹo.'],
        ['4', '菓子', 'かし', 'bánh kẹo', 'quả tử', '和菓子が好きだ。', 'Thích bánh Nhật.'],
        ['5', '審判', 'しんぱん', 'phán quyết', 'thẩm phán', '審判の判定に納得する。', 'Chấp nhận phán quyết của trọng tài.'],
        ['6', '判定', 'はんてい', 'phán quyết', 'phán định', '結果を判定する。', 'Đánh giá kết quả.'],
        ['7', '明らか', 'あきらか', 'rõ ràng', 'minh', '明らかに君のミスだ。', 'Rõ ràng là lỗi của bạn.'],
        ['8', '明確', 'めいかく', 'rõ ràng', 'minh xác', '明確に説明する。', 'Giải thích rõ ràng.'],
        ['9', '運動', 'うんどう', 'thể thao', 'vận động', '毎日運動する。', 'Tập thể dục mỗi ngày.'],
        ['10', '資料', 'しりょう', 'tài liệu', 'tư liệu', '資料を配る。', 'Phát tài liệu.'],
        ['11', '傾向', 'けいこう', 'khuynh hướng', 'khuynh hướng', '傾向を調べる。', 'Tìm hiểu khuynh hướng.'],
      ],
    };
    const qs = generateOfflineSynonymQuestions({
      packsByLevel: synPack,
      hvMap: {},
      level: 'N3',
      count: 10,
      rand: () => 0.1,
    });
    const fronts = qs.map((q) => q.cardDraft.front);
    expect(fronts.some((f) => f.includes('金曜日'))).toBe(false);
    expect(fronts.some((f) => f.includes('お菓子'))).toBe(false);
    // Target '審判' whose example leaks '判定' must be rejected; non-leaking '判定 ≈ 審判' is allowed
    expect(fronts).not.toContain('審判 ≈ 判定');
    expect(fronts).toContain('明らか ≈ 明確');
  });

  it('loads params.level pack in buildAdaptiveOfflineQuizSession when level is outside TRACK_PAIRS[track]', async () => {
    const n5Data = readPackJson('N5');
    const n3Data = readPackJson('N3');
    const n2Data = readPackJson('N2');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('n5.json')) return new Response(JSON.stringify(n5Data), { status: 200 });
      if (url.includes('n3.json')) return new Response(JSON.stringify(n3Data), { status: 200 });
      if (url.includes('n2.json')) return new Response(JSON.stringify(n2Data), { status: 200 });
      return new Response('[]', { status: 200 });
    });

    try {
      const seed = createSeedState(new Date('2026-12-10T00:00:00Z'));
      const bundle = await buildAdaptiveOfflineQuizSession({
        bank: BUILTIN_QUESTIONS,
        attempts: [],
        profile: computeSkillProfile(seed.cards, [], []),
        readiness: computeReadinessSummary(seed.cards, [], []),
        hvMap: readKanjiHvJson(),
        track: 'N3',
        level: 'N5',
        skill: 'Kanji',
        count: 5,
        rand: () => 0.2,
      });
      expect(bundle.initialQuestions).toHaveLength(5);
      expect(bundle.initialQuestions.every((q) => q.level === 'N5' && q.skill === 'Kanji')).toBe(true);
    } finally {
      fetchSpy.mockRestore();
    }
  });
});

describe('P1/P2 Vocab packs & kanji-hv.json data integrity', () => {
  it('has accurate Hán-Việt for all 21 fixed + 4 parenthetical entries and 0 parentheticals anywhere', () => {
    const hv = readKanjiHvJson();
    const expected: Record<string, string> = {
      戦: 'chiến',
      択: 'trạch',
      芸: 'nghệ',
      犠: 'hy',
      徴: 'trưng',
      属: 'thuộc',
      条: 'điều',
      湿: 'thấp',
      拝: 'bái',
      陥: 'hãm',
      縦: 'túng',
      斎: 'trai',
      鶏: 'kê',
      浜: 'tân',
      摂: 'nhiếp',
      捗: 'trắc',
      巣: 'sào',
      弐: 'nhị',
      醸: 'nhưỡng',
      塁: 'lũy',
      暁: 'hiểu',
      込: 'nhập',
      滝: 'lang',
      畑: 'điền',
      辻: 'thập',
      晩: 'vãn',
    };
    for (const [char, wantHv] of Object.entries(expected)) {
      expect(hv[char], `kanji-hv.json missing ${char}`).toBeDefined();
      expect(hv[char][0]).toBe(wantHv);
    }
    for (const [char, tuple] of Object.entries(hv)) {
      expect(tuple).toHaveLength(4);
      expect(tuple[0], `parenthetical in kanji-hv[${char}]`).not.toMatch(/[()]/);
    }
  });

  it('includes all 12 curated-quiz missing Kanji plus top high-frequency example Kanji in kanji-hv.json', () => {
    const hv = readKanjiHvJson();
    const required = [
      '阪', '孕', '惧', '捉', '緻', '頓', '牽', '撰', '釉', '蔽', '杞', '邁',
      '罠', '龍', '韓', '鞘', '蛙', '禿',
    ];
    for (const ch of required) {
      expect(hv[ch], `kanji-hv.json missing ${ch}`).toBeDefined();
      expect(hv[ch][0].trim().length).toBeGreaterThan(0);
      expect((hv[ch][1] + hv[ch][2]).trim().length).toBeGreaterThan(0);
    }

    // Zero Kanji across all 1,227 curated builtin questions missing from kanji-hv.json
    const missingFromQuiz = new Set<string>();
    for (const q of BUILTIN_QUESTIONS) {
      const texts = [
        q.prompt,
        q.passage ?? '',
        ...q.options,
        ...(q.readingMeta?.sentences.map((s) => s.ruby) ?? []),
      ];
      for (const t of texts) {
        for (const ch of t) {
          const code = ch.codePointAt(0) ?? 0;
          if (code >= 0x4e00 && code <= 0x9fff && !hv[ch]) {
            missingFromQuiz.add(ch);
          }
        }
      }
    }
    expect([...missingFromQuiz]).toEqual([]);
  });

  it('fixes 晩 hv, 貯金 exVi, 21 pure-kana readings, 2 cross-pack duplicates, and syncs JLPT_PACKS counts', () => {
    const levels: PackLevel[] = ['N5', 'N4', 'N3', 'N2', 'N1'];
    const seenPairs = new Map<string, string>();
    const badHvFragments = ['khuyết tranh', 'tuyển mân', 'vân thuật', 'nghé sinh', 'đặc chủy', 'kim chú', 'điêu kiện', 'chập độ', 'bài kiến', 'khiếm hầm'];

    for (const lvl of levels) {
      const rows = readPackJson(lvl);
      const packMeta = JLPT_PACKS.find((p) => p.level === lvl)!;
      expect(rows.length, `JLPT_PACKS count mismatch for ${lvl}`).toBe(packMeta.count);

      for (const row of rows) {
        const [id, front, reading, , hv, , exVi] = row;
        expect(hv, `parenthetical hv in ${lvl}:${id} ${front}`).not.toMatch(/[()]/);
        for (const bad of badHvFragments) {
          expect(hv.toLowerCase(), `corrupted hv in ${lvl}:${id} ${front}`).not.toContain(bad);
        }
        if (front.includes('晩')) {
          expect(hv.toLowerCase()).toContain('vãn');
          expect(hv.toLowerCase()).not.toContain('hào');
        }
        if (id === 'j90e01d14977e') {
          expect(exVi).toBe('Tôi muốn tiết kiệm tiền.');
        }
        // Pure kana rows must not duplicate front into reading
        if (!/[\u4E00-\u9FFF々〆ヶ]/.test(front)) {
          expect(reading, `pure-kana reading === front on ${lvl}:${id} ${front}`).not.toBe(front);
        }
        const pairKey = `${front.trim()}|${reading.trim()}`;
        expect(seenPairs.has(pairKey), `duplicate (front,reading) ${pairKey} in ${lvl}:${id} & ${seenPairs.get(pairKey)}`).toBe(false);
        seenPairs.set(pairKey, `${lvl}:${id}`);
      }
    }
  });
});

describe('P1/P2 Curated banks, readingRuby, readingSave & kanjiHv regressions', () => {
  it('fixes q-n3-read-20 hardcoded option number, q-n3-vocab-2 cardDraft, and duplicate curated stems', () => {
    const r20 = READING_QUESTIONS.find((q) => q.id === 'q-n3-read-20')!;
    expect(r20.explanation).not.toContain('đáp án 1');

    const v2 = BUILTIN_QUESTIONS.find((q) => q.id === 'q-n3-vocab-2')!;
    expect(v2.options[v2.correctIndex]).toBe('続ける');
    expect(v2.cardDraft.front).toBe('続ける');
    expect(v2.cardDraft.reading).toBe('つづける');

    const g13 = GRAMMAR_QUESTIONS.find((q) => q.id === 'q-n3-gram-13')!;
    const g43 = GRAMMAR_QUESTIONS.find((q) => q.id === 'q-n3-gram-43')!;
    expect(g13.prompt).not.toBe(g43.prompt);
    expect(g43.sentenceReading).not.toMatch(/[\u4E00-\u9FFF]/);

    const g8 = GRAMMAR_QUESTIONS.find((q) => q.id === 'q-n2-gram-8')!;
    const g53 = GRAMMAR_QUESTIONS.find((q) => q.id === 'q-n2-gram-53')!;
    expect(g8.prompt.slice(0, 10)).not.toBe(g53.prompt.slice(0, 10));
    expect(g53.sentenceReading).not.toMatch(/[\u4E00-\u9FFF]/);

    const s18 = SYNONYM_QUESTIONS.find((q) => q.id === 'q-n2-syn-18')!;
    const s6 = SYNONYM_QUESTIONS.find((q) => q.id === 'q-n1-syn-6')!;
    expect(s18.prompt.slice(0, 12)).not.toBe(s6.prompt.slice(0, 12));
    expect(s6.sentenceReading).not.toMatch(/[\u4E00-\u9FFF]/);
  });

  it('parses hyphenated Wi-Fi[ワイファイ], matches i-adj stems, and sanitizes plain single-Kanji readings', () => {
    const segs = parseRubySegments('4時[よじ]までWi-Fi[ワイファイ]の工事[こうじ]');
    expect(segs).toContainEqual({ text: 'Wi-Fi', rt: 'ワイファイ' });
    expect(rubyToHiragana('Wi-Fi[ワイファイ]の工事[こうじ]')).toBe('ワイファイのこうじ');
    expect(stripRuby('Wi-Fi[ワイファイ]の工事[こうじ]')).toBe('Wi-Fiの工事');

    const r16 = READING_QUESTIONS.find((q) => q.id === 'q-n3-read-16')!;
    expect(r16.sentenceReading).not.toContain('Wi-');
    expect(r16.sentenceReading).toContain('ワイファイ');

    const dict = buildOfflineVocabDict({
      N5: [
        ['a1', '安い', 'やすい', 'rẻ', 'an', '', ''],
        ['a2', '高い', 'たかい', 'cao; đắt', 'cao', '', ''],
      ],
    });
    const hv: KanjiHvMap = {
      安: ['an', 'アン', 'やす.い', 5],
      高: ['cao', 'コウ', 'たか.い', 5],
      切: ['thiết', 'セツ・サイ', 'き.る', 4],
      込: ['nhập', '', '-こ.む・こ.む', 3],
    };
    const rubyTokens = tokenizeRubyPassageForTap('安[やす]くて高[たか]く評価される高[たか]い品質', [], hv, dict);
    expect(rubyTokens.find((t) => t.text === '安')?.gloss?.meaning).toBe('rẻ');
    expect(rubyTokens.find((t) => t.text === '高')?.gloss?.meaning).toBe('cao; đắt');
    expect(rubyTokens.find((t) => t.text === '高い')?.gloss?.meaning).toBe('cao; đắt');

    const plainTokens = tokenizePassageForTap('切込', [], hv);
    const setsu = plainTokens.find((t) => t.text === '切')?.gloss;
    const komu = plainTokens.find((t) => t.text === '込')?.gloss;
    expect(setsu?.reading).toBeTruthy();
    expect(setsu?.reading).not.toMatch(/[\/.\-]/);
    expect(komu?.reading).toBe('こむ');
    expect(komu?.reading).not.toMatch(/[\/.\-]/);
  });

  it('splits multi-line notices on newlines and sanitizes slash/dot readings in readingSave', () => {
    const notice = '開館時間：9時〜17時\n休館日：毎週月曜日\n場所：市民センター';
    expect(extractSentenceForWord(notice, '休館日')).toBe('休館日：毎週月曜日');

    const card = buildCardFromReadingGloss({
      gloss: { word: '切', reading: 'セツ / き.る', hv: 'THIẾT', meaning: '' },
      passage: notice,
      level: 'N3',
    });
    expect(card.reading).toBe('セツ');
    expect(hasCardFrontReading([card], '切', 'セツ / き.る')).toBe(true);
    expect(hasCardFrontReading([card], '切', 'セツ')).toBe(true);
  });

  it('fixes kanjiHv repeated Kanji, 々 expansion, exampleReading passthrough, homograph dedupe, and failed promise retry', async () => {
    const hv: KanjiHvMap = {
      日: ['nhật', 'ニチ', 'ひ', 5],
      曜: ['diệu', 'ヨウ', '', 5],
      一: ['nhất', 'イチ', 'ひと.つ', 5],
      人: ['nhân', 'ジン', 'ひと', 5],
      時: ['thời', 'ジ', 'とき', 5],
      様: ['dạng', 'ヨウ', 'さま', 3],
      認: ['nhận', 'ニン', 'みと.める', 3],
    };

    // Sequence preserved + 々 expanded while decomposeKanji keeps unique chars
    expect(decomposeKanji('日曜日', hv).map((x) => x.char)).toEqual(['日', '曜']);
    expect(formatHanVietCompound(decomposeKanji('日曜日', hv))).toBe('NHẬT DIỆU NHẬT');
    expect(formatHanVietCompound(decomposeKanji('一人一人', hv))).toBe('NHẤT NHÂN NHẤT NHÂN');
    expect(formatHanVietCompound(decomposeKanji('時々', hv))).toBe('THỜI THỜI');
    expect(formatHanVietCompound(decomposeKanji('様々', hv))).toBe('DẠNG DẠNG');

    // Homographs + exampleReading passthrough in findRelatedCompounds & createCardFromCompound
    const t0 = new Date('2026-12-10T00:00:00Z');
    const existing = [
      {
        ...createSeedState(t0).cards[0],
        id: 'card-mitomeru',
        front: '認める',
        reading: 'みとめる',
      },
    ];
    const comps = findRelatedCompounds({
      kanjiChar: '認',
      excludeFront: '確認',
      existingCards: existing,
      packsByLevel: {
        N3: [['1', '認める', 'みとめる', 'công nhận', 'nhận', '功績を認める。', 'Công nhận thành tích.', 'こうせきをみとめる。']],
        N1: [['2', '認める', 'したためる', 'viết thư', 'nhận', '手紙を認める。', 'Viết thư.', 'てがみをしたためる。']],
      },
      hvMap: hv,
      limit: 10,
    });
    expect(comps).toHaveLength(2);
    const mitomeru = comps.find((c) => c.reading === 'みとめる')!;
    const shitatameru = comps.find((c) => c.reading === 'したためる')!;
    expect(mitomeru.inDeck).toBe(true);
    expect(shitatameru.inDeck).toBe(false);
    expect(shitatameru.exampleReading).toBe('てがみをしたためる。');

    const created = createCardFromCompound(shitatameru, '', t0);
    expect(created.exampleReading).toBe('てがみをしたためる。');

    // loadAllPacksForKanjiLookup resets cached promise after failure so next call retries cleanly
    let failFirst = true;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      if (failFirst) {
        return new Response('err', { status: 503 });
      }
      return new Response('[]', { status: 200 });
    });
    try {
      await expect(loadAllPacksForKanjiLookup()).rejects.toThrow();
      failFirst = false;
      const recovered = await loadAllPacksForKanjiLookup();
      expect(Object.keys(recovered).sort()).toEqual(['N1', 'N2', 'N3', 'N4', 'N5']);
    } finally {
      fetchSpy.mockRestore();
    }
  });
});

describe('Round 2 learner-reported surgical fixes (#27)', () => {
  it('updates 区 to khu/âu, fixes 一向(ひたすら) meaning, and expands all 々/区 pack hv rows', () => {
    const hv = readKanjiHvJson();
    expect(hv['区'][0]).toBe('khu/âu');
    expect(formatHanVietCompound('区域', hv)).toBe('KHU VỰC');
    expect(formatHanVietCompound('区々', hv)).toBe('KHU KHU');

    const n1 = readPackJson('N1');
    const ikkou = n1.find((r) => r[0] === 'j3c858fa18bf0')!;
    expect(ikkou[1]).toBe('一向');
    expect(ikkou[2]).toBe('ひたすら');
    expect(ikkou[3]).toBe('một mực; chuyên tâm');

    const n2 = readPackJson('N2');
    expect(n2.find((r) => r[1] === '区域')?.[4]).toBe('khu vực');
    expect(n1.find((r) => r[1] === '区々')?.[4]).toBe('khu khu');
    expect(n1.find((r) => r[1] === '堂々')?.[4]).toBe('đường đường');
    expect(n1.find((r) => r[1] === '日々')?.[4]).toBe('nhật nhật');

    // Every 々 row across all 5 packs matches expanded formatHanVietCompound sequence
    for (const lvl of ['N5', 'N4', 'N3', 'N2', 'N1'] as PackLevel[]) {
      for (const row of readPackJson(lvl)) {
        const [, front, , , packHv] = row;
        if (front.includes('々') || front.includes('区')) {
          const expected = formatHanVietCompound(front, hv).toLowerCase();
          expect(packHv, `hv mismatch for ${lvl} ${front}`).toBe(expected);
        }
      }
    }
  });

  it('removes circular answer 虚しい from q-n1-syn-36', () => {
    const q36 = SYNONYM_QUESTIONS.find((q) => q.id === 'q-n1-syn-36')!;
    const correctOpt = q36.options[q36.correctIndex];
    expect(correctOpt).not.toContain('虚しい');
    expect(correctOpt).not.toContain('むなしい');
    expect(new Set(q36.options).size).toBe(4);
    expect(q36.sentenceReading).not.toMatch(/[\u4E00-\u9FFF]/);
  });

  it('eliminates 5-question AUTO_WEAK skill starvation for Ngữ cảnh and Sắp xếp ★', () => {
    const n5Pack = readPackJson('N5');
    const n4Pack = readPackJson('N4');
    const hv = readKanjiHvJson();
    const seed = createSeedState(new Date('2026-12-10T00:00:00Z'));
    const attempts: Parameters<typeof assembleAdaptiveOfflineQuiz>[0]['attempts'] = [];
    let s = 404;
    const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);

    // Run 6 consecutive 5-question sessions at N5 where Đọc hiểu stays weak (0% accuracy)
    for (let day = 0; day < 6; day++) {
      const profile = computeSkillProfile(seed.cards, [], attempts, ['N5', 'N4']);
      const readiness = computeReadinessSummary(seed.cards, [], attempts, ['N5', 'N4']);
      const bundle = assembleAdaptiveOfflineQuiz({
        packsByLevel: { N5: n5Pack, N4: n4Pack },
        bank: BUILTIN_QUESTIONS,
        attempts,
        profile,
        readiness,
        hvMap: hv,
        track: 'N5',
        level: 'N5',
        skill: 'AUTO_WEAK',
        count: 5,
        rand,
      });
      expect(bundle.initialQuestions).toHaveLength(5);
      for (const q of bundle.initialQuestions) {
        attempts.push({
          id: `att-${day}-${q.id}`,
          questionId: q.id,
          level: q.level,
          skill: q.skill,
          correct: q.skill !== 'Đọc hiểu',
          selectedIndex: q.correctIndex,
          answeredAt: 1_700_000_000_000 + day * 86_400_000 + attempts.length * 1000,
          responseMs: 9_000,
          itemFront: q.cardDraft.front,
        });
      }
    }

    const countsBySkill = new Map<string, number>();
    for (const a of attempts) {
      countsBySkill.set(a.skill, (countsBySkill.get(a.skill) ?? 0) + 1);
    }
    expect(countsBySkill.get('Ngữ cảnh') ?? 0).toBeGreaterThanOrEqual(2);
    expect(countsBySkill.get('Sắp xếp ★') ?? 0).toBeGreaterThanOrEqual(2);
    expect(countsBySkill.size).toBe(7);
  });

  it('matches readingHint on homographs and emits dictionary word/reading for inflected stems in readingRuby', () => {
    const dict = buildOfflineVocabDict({
      N5: [
        ['v1', '働く', 'はたらく', 'làm việc', 'động', '', ''],
        ['v2', '安い', 'やすい', 'rẻ', 'an', '', ''],
        ['v3', '重い', 'おもい', 'nặng', 'trọng', '', ''],
      ],
      N3: [
        ['v4', '認める', 'みとめる', 'công nhận', 'nhận', '', ''],
        ['v5', '優れる', 'すぐれる', 'xuất sắc; vượt trội', 'ưu', '', ''],
        ['v6', '偏る', 'かたよる', 'thiên lệch', 'thiên', '', ''],
        ['v12', '市場', 'いちば', 'chợ truyền thống', 'thị trường', '', ''],
      ],
      N1: [
        ['v7', '一見', 'いちげん', 'khách đến lần đầu không qua giới thiệu', 'nhất kiến', '', ''],
        ['v8', '認める', 'したためる', 'viết thư trang trọng', 'nhận', '', ''],
        ['v9', '偏', 'へん', 'bộ thủ bên trái chữ Hán', 'thiên', '', ''],
        ['v10', '重', 'え', 'lớp; tầng (từ đếm)', 'trọng', '', ''],
        ['v11', '優', 'やさ', 'nhẹ nhàng', 'ưu', '', ''],
        ['v13', '市場', 'しじょう', 'thị trường kinh tế', 'thị trường', '', ''],
      ],
    });
    const hv = readKanjiHvJson();

    // 1. 一見[いっけん] must NOT misresolve to いちげん ("khách đến lần đầu...")
    const ikkenTok = tokenizeRubyPassageForTap('一見[いっけん]すると簡単だ。', [], hv, dict).find(
      (t) => t.text === '一見',
    );
    expect(ikkenTok?.gloss?.meaning).toBe('');
    expect(ikkenTok?.gloss?.reading).toBe('いっけん');

    // 2. Homographs disambiguate cleanly by readingHint (both compound 市場 and okurigana verb 認[したた]める)
    const shitatameruTok = tokenizeRubyPassageForTap('手紙を認[したた]める。', [], hv, dict);
    expect(shitatameruTok.map((t) => t.text).join('')).toBe('手紙を認める。');
    expect(shitatameruTok.find((t) => t.text === '認')?.gloss).toMatchObject({
      word: '認める',
      reading: 'したためる',
      meaning: 'viết thư trang trọng',
    });
    const shijouTok = tokenizeRubyPassageForTap('市場[しじょう]と市場[いちば]', [], hv, dict);
    const shijouHits = shijouTok.filter((t) => t.text === '市場');
    expect(shijouHits[0]?.gloss).toMatchObject({ word: '市場', reading: 'しじょう', meaning: 'thị trường kinh tế' });
    expect(shijouHits[1]?.gloss).toMatchObject({ word: '市場', reading: 'いちば', meaning: 'chợ truyền thống' });

    // 3. Inflected stems emit dictionary word & reading instead of truncated stem or wrong 1-char homograph
    const inflected = tokenizeRubyPassageForTap(
      '安[やす]くて働[はたら]いて重[おも]く偏[かたよ]り優[すぐ]れた人',
      [],
      hv,
      dict,
    );
    expect(inflected.map((t) => t.text).join('')).toBe('安くて働いて重く偏り優れた人');
    expect(inflected.find((t) => t.text === '安')?.gloss).toMatchObject({
      word: '安い',
      reading: 'やすい',
      meaning: 'rẻ',
    });
    expect(inflected.find((t) => t.text === '働')?.gloss).toMatchObject({
      word: '働く',
      reading: 'はたらく',
      meaning: 'làm việc',
    });
    expect(inflected.find((t) => t.text === '重')?.gloss).toMatchObject({
      word: '重い',
      reading: 'おもい',
      meaning: 'nặng',
    });
    expect(inflected.find((t) => t.text === '偏')?.gloss).toMatchObject({
      word: '偏る',
      reading: 'かたよる',
      meaning: 'thiên lệch',
    });
    expect(inflected.find((t) => t.text === '優')?.gloss).toMatchObject({
      word: '優れる',
      reading: 'すぐれる',
      meaning: 'xuất sắc; vượt trội',
    });
  });

  it('auto-populates exampleMeaning & exampleReading in buildCardFromReadingGloss for both object and positional signatures', () => {
    const sentences = [
      {
        ruby: '先週[せんしゅう]東京[とうきょう]へ引[ひ]っ越[こ]しました。',
        vi: 'Tuần trước tôi đã chuyển đến Tokyo.',
      },
      {
        ruby: '毎日[まいにち]会社[かいしゃ]で働[はたら]いています。',
        vi: 'Mỗi ngày tôi đều làm việc ở công ty.',
      },
    ];
    const passage = '先週東京へ引っ越しました。毎日会社で働いています。';
    const gloss = { word: '働く', reading: 'はたらく', hv: 'ĐỘNG', meaning: 'làm việc' };
    const now = new Date('2026-12-10T09:00:00Z');

    // Object signature (used by App.tsx & existing tests)
    const cardObj = buildCardFromReadingGloss({ gloss, passage, level: 'N5', now, sentences });
    expect(cardObj.example).toBe('毎日会社で働いています。');
    expect(cardObj.exampleReading).toBe('まいにちかいしゃではたらいています。');
    expect(cardObj.exampleMeaning).toBe('Mỗi ngày tôi đều làm việc ở công ty.');

    // Positional 5-arg signature
    const cardPos = buildCardFromReadingGloss(gloss, passage, 'N5', now, sentences);
    expect(cardPos.example).toBe('毎日会社で働いています。');
    expect(cardPos.exampleReading).toBe('まいにちかいしゃではたらいています。');
    expect(cardPos.exampleMeaning).toBe('Mỗi ngày tôi đều làm việc ở công ty.');
  });
});
