import { rubyToHiragana, stripRuby } from './readingRuby';
import type { QuizLevel, QuizQuestion, ReadingGlossItem, ReadingMeta, ReadingSentence } from './types';

const WEB_READ_TS = 1765750000000;

interface RawWebReadingItem {
  id: string;
  level: QuizLevel;
  tier: 1 | 2 | 3;
  tierLabel: string;
  prompt: string;
  sentences: ReadingSentence[];
  glossary: ReadingGlossItem[];
  signpostTip: string;
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
  optionTraps: [string, string, string, string];
  explanation: string;
  cardDraft: QuizQuestion['cardDraft'];
}

function buildWebReading(item: RawWebReadingItem, idx: number): QuizQuestion {
  const balancedOptions: [string, string, string, string] = [...item.options];
  const balancedTraps: [string, string, string, string] = [...item.optionTraps];
  const targetSlot = ((idx * 3 + 1) % 4) as 0 | 1 | 2 | 3;

  if (targetSlot !== item.correctIndex) {
    [balancedOptions[targetSlot], balancedOptions[item.correctIndex]] = [
      balancedOptions[item.correctIndex],
      balancedOptions[targetSlot],
    ];
    [balancedTraps[targetSlot], balancedTraps[item.correctIndex]] = [
      balancedTraps[item.correctIndex],
      balancedTraps[targetSlot],
    ];
  }

  const passage = item.sentences.map((s) => stripRuby(s.ruby)).join('');
  const sentenceReading = item.sentences.map((s) => rubyToHiragana(s.ruby)).join('');
  const sentenceMeaning = item.sentences.map((s) => s.vi).join(' ');
  const trapNotes = balancedTraps
    .map((reason, optIdx) => (optIdx === targetSlot || !reason ? null : `Câu ${optIdx + 1}: ${reason}`))
    .filter((x): x is string => Boolean(x));

  const readingMeta: ReadingMeta = {
    tier: item.tier,
    tierLabel: item.tierLabel,
    sentences: item.sentences,
    glossary: item.glossary,
    signpostTip: item.signpostTip,
    trapNotes,
  };

  return {
    id: item.id,
    level: item.level,
    skill: 'Đọc hiểu',
    passage,
    prompt: item.prompt,
    sentenceReading,
    sentenceMeaning,
    readingMeta,
    options: balancedOptions,
    correctIndex: targetSlot,
    explanation: item.explanation,
    cardDraft: item.cardDraft,
    createdAt: WEB_READ_TS + idx,
    source: 'builtin',
  };
}

const RAW_WEB_READINGS: RawWebReadingItem[] = [
  // ==================== N5 (+5 ĐOẠN ĐỘC LẬP) ====================
  {
    id: 'q-web-n5-read-1',
    level: 'N5',
    tier: 1,
    tierLabel: 'Tìm thông tin N5',
    prompt: 'Thông báo thư viện: Hôm nay là Thứ Ba, thư viện mở đến mấy giờ?',
    sentences: [
      {
        ruby: 'さくら図書館[としょかん]の開館[かいかん]時間[じかん]のお知[し]らせです。',
        vi: 'Thông báo giờ mở cửa của Thư viện Sakura.',
      },
      {
        ruby: '火曜日[かようび]から金曜日[きんようび]までは、午前[ごぜん]9時[じ]から午後[ごご]7時[じ]までです。',
        vi: 'Từ Thứ Ba đến Thứ Sáu mở từ 9 giờ sáng đến 7 giờ tối.',
        isEvidence: true,
        signpost: '火曜日から金曜日までは〜午後7時まで',
      },
      {
        ruby: '土曜日[どようび]と日曜日[にちようび]は、午後[ごご]5時[じ]に閉[し]まります。',
        vi: 'Thứ Bảy và Chủ Nhật đóng cửa lúc 5 giờ chiều.',
      },
      {
        ruby: '月曜日[げつようび]は休[やす]みです。',
        vi: 'Thứ Hai nghỉ.',
      },
    ],
    glossary: [
      { word: '図書館', reading: 'としょかん', hv: 'ĐỒ THƯ QUÁN', meaning: 'thư viện', isKey: true },
      { word: '開館時間', reading: 'かいかんじかん', hv: 'KHAI QUÁN THỜI GIAN', meaning: 'giờ mở cửa', isKey: true },
      { word: '閉まります', reading: 'しまります', hv: 'BẾ', meaning: 'đóng cửa' },
    ],
    signpostTip: 'Đề Tìm thông tin N5: dò đúng ngày trong câu hỏi (Thứ Ba → nhóm 火〜金).',
    options: ['7 giờ tối', '5 giờ chiều', '9 giờ tối', 'Thứ Ba đóng cửa'],
    correctIndex: 0,
    optionTraps: [
      '',
      '5 giờ chiều là giờ đóng cửa của Thứ Bảy & Chủ Nhật, không phải Thứ Ba.',
      '9 giờ là giờ mở cửa buổi sáng (午前9時), không phải giờ đóng cửa.',
      'Ngày nghỉ là Thứ Hai (月曜日), không phải Thứ Ba.',
    ],
    explanation: 'Câu 2 ghi rõ: Thứ Ba đến Thứ Sáu (火曜日から金曜日まで) mở đến 7 giờ tối (午後7時).',
    cardDraft: {
      front: '開館時間',
      reading: 'かいかんじかん',
      meaning: 'Giờ mở cửa (thư viện, bảo tàng)',
      example: '火曜日から金曜日までは午後7時までです。',
      exampleMeaning: 'Từ Thứ Ba đến Thứ Sáu mở đến 7 giờ tối.',
      notes: 'Hán Việt: KHAI QUÁN THỜI GIAN.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-web-n5-read-2',
    level: 'N5',
    tier: 1,
    tierLabel: 'Đoản văn N5',
    prompt: 'Tin nhắn đổi hẹn: Hai người sẽ gặp nhau ở đâu lúc 12 giờ rưỡi?',
    sentences: [
      {
        ruby: 'リンさん、こんにちは。',
        vi: 'Chào Linh.',
      },
      {
        ruby: 'きょうの昼[ひる]ごはんのことですが、電車[でんしゃ]が遅[おく]れています。',
        vi: 'Về bữa trưa hôm nay, tàu điện đang bị trễ.',
      },
      {
        ruby: '12時[じ]に駅[えき]の前[まえ]で会[あ]う約束[やくそく]でしたが、12時[じ]半[はん]にレストランの中[なか]で会[あ]いましょう。',
        vi: 'Mình hẹn gặp trước ga lúc 12 giờ, nhưng hãy gặp nhau bên trong nhà hàng lúc 12 giờ rưỡi nhé.',
        isEvidence: true,
        signpost: '12時半にレストランの中で会いましょう',
      },
      {
        ruby: '先[さき]に入[はい]って、待[ま]っていてください。',
        vi: 'Cậu cứ vào trước rồi chờ tớ nhé.',
      },
    ],
    glossary: [
      { word: '遅れています', reading: 'おくれています', hv: 'TRÌ', meaning: 'đang bị trễ', isKey: true },
      { word: '約束', reading: 'やくそく', hv: 'ƯỚC THÚC', meaning: 'lời hẹn', isKey: true },
      { word: '先に', reading: 'さきに', hv: 'TIÊN', meaning: 'trước' },
    ],
    signpostTip: 'Gặp từ nối ですが: thông tin trước ですが là hẹn cũ, thông tin sau mới là hẹn đổi cuối cùng!',
    options: ['Bên trong nhà hàng', 'Trước cửa nhà ga', 'Trên tàu điện', 'Ở nhà của Linh'],
    correctIndex: 0,
    optionTraps: [
      '',
      'Trước nhà ga (駅の前) là hẹn cũ lúc 12 giờ, đã bị hủy vì tàu trễ.',
      'Người gửi đang bị trễ trên tàu chứ không hẹn gặp trên tàu.',
      'Bài không nhắc đến nhà của Linh.',
    ],
    explanation: 'Sau ですが, người gửi đổi địa điểm và giờ hẹn sang 12 giờ rưỡi bên trong nhà hàng (レストランの中).',
    cardDraft: {
      front: '約束',
      reading: 'やくそく',
      meaning: 'Lời hẹn, cuộc hẹn',
      example: '12時に駅の前で会う約束でした。',
      exampleMeaning: 'Đã có hẹn gặp trước nhà ga lúc 12 giờ.',
      notes: 'Hán Việt: ƯỚC THÚC.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-web-n5-read-3',
    level: 'N5',
    tier: 1,
    tierLabel: 'Tìm thông tin N5',
    prompt: 'Nếu muốn đi xe buýt lúc 8 giờ 15 sáng đến bệnh viện, phải đứng ở bến số mấy?',
    sentences: [
      {
        ruby: '駅[えき]のバス乗[の]り場[ば]のご案内[あんない]です。',
        vi: 'Hướng dẫn bến đón xe buýt tại nhà ga.',
      },
      {
        ruby: '1番[ばん]は空港[くうこう]行[ゆ]きで、毎時[まいじ]00分[ふん]に出[で]ます。',
        vi: 'Bến số 1 đi sân bay, xuất phát vào phút 00 mỗi giờ.',
      },
      {
        ruby: '2番[ばん]は市役所[しやくしょ]行[ゆ]き、3番[ばん]は市民[しみん]病院[びょういん]行[ゆ]きです。',
        vi: 'Bến số 2 đi tòa thị chính, bến số 3 đi Bệnh viện Thành phố.',
        isEvidence: true,
        signpost: '3番は市民病院行きです',
      },
      {
        ruby: '3番[ばん]のバスは、朝[あさ]8時[じ]15分[ふん]と8時[じ]45分[ふん]に出発[しゅっぱつ]します。',
        vi: 'Xe buýt bến số 3 xuất phát lúc 8 giờ 15 sáng và 8 giờ 45 sáng.',
        isEvidence: true,
      },
    ],
    glossary: [
      { word: '乗り場', reading: 'のりば', hv: 'THỪA TRƯỜNG', meaning: 'bến đón xe', isKey: true },
      { word: '空港', reading: 'くうこう', hv: 'KHÔNG CẢNG', meaning: 'sân bay' },
      { word: '出発', reading: 'しゅっぱつ', hv: 'XUẤT PHÁT', meaning: 'khởi hành', isKey: true },
    ],
    signpostTip: 'Ghép đúng đích đến (市民病院行き) với số bến ngay phía trước nó (3番).',
    options: ['Bến số 3', 'Bến số 1', 'Bến số 2', 'Không có chuyến 8 giờ 15'],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bến số 1 đi sân bay (空港行き).',
      'Bến số 2 đi tòa thị chính (市役所行き).',
      'Câu 4 ghi rõ bến số 3 có chuyến 8 giờ 15 và 8 giờ 45.',
    ],
    explanation: 'Bến số 3 đi Bệnh viện Thành phố (市民病院行き) và có chuyến lúc 8 giờ 15 sáng.',
    cardDraft: {
      front: '乗り場',
      reading: 'のりば',
      meaning: 'Bến đón xe, nơi lên tàu/xe',
      example: '駅のバス乗り場のご案内です。',
      exampleMeaning: 'Hướng dẫn bến đón xe buýt tại nhà ga.',
      notes: 'Hán Việt: THỪA TRƯỜNG.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-web-n5-read-4',
    level: 'N5',
    tier: 1,
    tierLabel: 'Đoản văn N5',
    prompt: 'Ở tiệm bánh vào Thứ Bảy, khi nào bánh mì được giảm còn nửa giá?',
    sentences: [
      {
        ruby: 'みどりパン屋[や]の週末[しゅうまつ]セール！',
        vi: 'Khuyến mãi cuối tuần của tiệm bánh Midori!',
      },
      {
        ruby: '土曜日[どようび]と日曜日[にちようび]は、コーヒーが100円[えん]になります。',
        vi: 'Thứ Bảy và Chủ Nhật cà phê giảm còn 100 yên.',
      },
      {
        ruby: 'また、夕方[ゆうがた]6時[じ]からは、残[のこ]っているパンが全部[ぜんぶ]半額[はんがく]になります。',
        vi: 'Ngoài ra, từ 6 giờ chiều trở đi, toàn bộ bánh mì còn lại sẽ giảm nửa giá.',
        isEvidence: true,
        signpost: '夕方6時からは〜全部半額になります',
      },
      {
        ruby: 'ぜひ来[き]てください。',
        vi: 'Nhất định hãy ghé qua nhé.',
      },
    ],
    glossary: [
      { word: '週末', reading: 'しゅうまつ', hv: 'CHU MẠT', meaning: 'cuối tuần' },
      { word: '残っている', reading: 'のこっている', hv: 'TÀN', meaning: 'còn lại', isKey: true },
      { word: '半額', reading: 'はんがく', hv: 'BÁN NGẠCH', meaning: 'nửa giá, giảm 50%', isKey: true },
    ],
    signpostTip: 'Chú ý phân biệt khuyến mãi cà phê (cả ngày T7–CN) vs bánh mì nửa giá (chỉ từ 6 giờ chiều).',
    options: ['Từ 6 giờ chiều trở đi', 'Cả ngày Thứ Bảy', 'Chỉ buổi sáng sớm', 'Chỉ ngày Chủ Nhật'],
    correctIndex: 0,
    optionTraps: [
      '',
      'Cả ngày T7–CN là ưu đãi cà phê 100 yên, không phải bánh mì nửa giá.',
      'Tờ rơi không hề nói buổi sáng giảm giá.',
      'Giảm nửa giá áp dụng cho cả Thứ Bảy và Chủ Nhật từ 6 giờ chiều.',
    ],
    explanation: 'Câu 3 ghi rõ: từ 6 giờ chiều (夕方6時から) bánh mì còn lại giảm nửa giá (半額).',
    cardDraft: {
      front: '残る',
      reading: 'のこる',
      meaning: 'Còn lại, dư lại',
      example: '夕方6時からは残っているパンが半額になります。',
      exampleMeaning: 'Từ 6 giờ chiều bánh mì còn lại được giảm nửa giá.',
      notes: 'Hán Việt: TÀN.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-web-n5-read-5',
    level: 'N5',
    tier: 1,
    tierLabel: 'Đoản văn N5',
    prompt: 'Nhật ký: Sau khi ăn tối xong, nhân vật "tôi" đã làm gì?',
    sentences: [
      {
        ruby: 'きのうの夜[よる]、友[とも]だちの山田[やまだ]さんの家[いえ]へ遊[あそ]びに行[い]きました。',
        vi: 'Tối hôm qua tôi đã đến nhà bạn Yamada chơi.',
      },
      {
        ruby: 'ふたりでスーパーへ肉[にく]と野菜[やさい]を買[か]いに行[い]って、カレーを作[つく]りました。',
        vi: 'Hai đứa ra siêu thị mua thịt và rau rồi nấu cà ri.',
      },
      {
        ruby: 'とてもおいしかったです。',
        vi: 'Rất là ngon.',
      },
      {
        ruby: '晩[ばん]ごはんを食[た]べた後[あと]で、一緒[いっしょ]に日本[にほん]の映画[えいが]を見[み]ました。',
        vi: 'Sau khi ăn tối xong, chúng tôi đã cùng nhau xem một bộ phim Nhật.',
        isEvidence: true,
        signpost: '晩ごはんを食べた後で〜映画を見ました',
      },
    ],
    glossary: [
      { word: '野菜', reading: 'やさい', hv: 'DÃ THÁI', meaning: 'rau củ' },
      { word: '晩ごはん', reading: 'ばんごはん', hv: 'VÃN', meaning: 'bữa tối', isKey: true },
      { word: '一緒に', reading: 'いっしょに', hv: 'NHẤT TỰ', meaning: 'cùng nhau' },
    ],
    signpostTip: 'Đọc đúng trình tự thời gian: đi siêu thị → nấu ăn → ăn tối → xem phim (食べた後で).',
    options: ['Cùng bạn xem phim Nhật', 'Ra siêu thị mua rau', 'Nấu món cà ri', 'Về nhà đi ngủ ngay'],
    correctIndex: 0,
    optionTraps: [
      '',
      'Đi siêu thị diễn ra TRƯỚC khi nấu và ăn tối.',
      'Nấu cà ri diễn ra TRƯỚC khi ăn tối.',
      'Bài không nói về nhà ngủ ngay.',
    ],
    explanation: 'Câu cuối ghi rõ 「晩ごはんを食べた後で、一緒に日本の映画を見ました」 (sau bữa tối cùng xem phim Nhật).',
    cardDraft: {
      front: '晩ごはん',
      reading: 'ばんごはん',
      meaning: 'Bữa cơm tối',
      example: '晩ごはんを食べた後で映画を見ました。',
      exampleMeaning: 'Sau khi ăn tối xong tôi đã xem phim.',
      notes: 'Hán Việt: VÃN.',
      kind: 'Từ vựng',
    },
  },

  // ==================== N4 (+5 ĐOẠN ĐỘC LẬP) ====================
  {
    id: 'q-web-n4-read-1',
    level: 'N4',
    tier: 1,
    tierLabel: 'Đời sống Nhật N4',
    prompt: 'Theo quy định rác của khu chung cư, khi vứt chai nhựa (ペットボトル) cần làm gì?',
    sentences: [
      {
        ruby: 'アパートのゴミの出[だ]し方[かた]についてお知[し]らせします。',
        vi: 'Xin thông báo về cách vứt rác của khu chung cư.',
      },
      {
        ruby: '燃[も]えるゴミは火曜日[かようび]と金曜日[きんようび]の朝[あさ]8時[じ]までに出[だ]してください。',
        vi: 'Rác cháy được hãy mang ra trước 8 giờ sáng Thứ Ba và Thứ Sáu.',
      },
      {
        ruby: 'ペットボトルは水曜日[すいようび]です。中[なか]を水[みず]で洗[あら]って、キャップとラベルを外[はず]してから出[だ]してください。',
        vi: 'Chai nhựa vứt vào Thứ Tư. Xin hãy rửa sạch bên trong bằng nước, tháo nắp và nhãn mác rồi mới vứt.',
        isEvidence: true,
        signpost: '中を水で洗って、キャップとラベルを外してから',
      },
      {
        ruby: '前[まえ]の夜[よる]に出[だ]さないでください。',
        vi: 'Xin đừng mang rác ra từ tối hôm trước.',
      },
    ],
    glossary: [
      { word: '燃えるゴミ', reading: 'もえるゴミ', hv: 'NHIÊN', meaning: 'rác cháy được', isKey: true },
      { word: '外して', reading: 'はずして', hv: 'NGOẠI', meaning: 'tháo ra, gỡ ra', isKey: true },
      { word: '洗って', reading: 'あらって', hv: 'TẨY', meaning: 'rửa sạch' },
    ],
    signpostTip: 'Đọc bảng quy định tại Nhật: chú ý động từ thao tác bắt buộc trước 「〜てから」.',
    options: [
      'Rửa bên trong, tháo nắp & nhãn rồi vứt vào sáng Thứ Tư',
      'Vứt chung với rác cháy được vào sáng Thứ Ba',
      'Mang ra sẵn từ tối Thứ Ba cho đỡ quên',
      'Chỉ cần rửa sơ, giữ nguyên nắp chai lại',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Thứ Ba là ngày rác cháy được, chai nhựa vứt riêng vào Thứ Tư.',
      'Câu 4 cấm mang rác ra từ tối hôm trước (前の夜に出さないでください).',
      'Câu 3 bắt buộc tháo cả nắp (キャップ) và nhãn (ラベル).',
    ],
    explanation: 'Câu 3 nêu đủ 3 yêu cầu với chai nhựa: vứt Thứ Tư, rửa trong bằng nước, tháo nắp và nhãn mác.',
    cardDraft: {
      front: '燃えるゴミ',
      reading: 'もえるゴミ',
      meaning: 'Rác cháy được (rác sinh hoạt)',
      example: '燃えるゴミは火曜日と金曜日に出します。',
      exampleMeaning: 'Rác cháy được vứt vào Thứ Ba và Thứ Sáu.',
      notes: 'Cực thiết yếu khi sống tại Nhật.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-web-n4-read-2',
    level: 'N4',
    tier: 1,
    tierLabel: 'Y tế đời sống N4',
    prompt: 'Hướng dẫn dùng thuốc: Cần lưu ý điều gì với gói thuốc màu trắng?',
    sentences: [
      {
        ruby: 'お薬[くすり]の飲[の]み方[かた]をよく読[よ]んでください。',
        vi: 'Xin hãy đọc kỹ cách uống thuốc.',
      },
      {
        ruby: '白[しろ]い薬[くすり]は1日[いちにち]3回[かい]、朝[あさ]・昼[ひる]・夜[よる]の食事[しょくじ]の後[あと]に1錠[じょう]ずつ飲[の]んでください。',
        vi: 'Thuốc màu trắng uống ngày 3 lần, mỗi lần 1 viên sau bữa sáng, trưa, tối.',
        isEvidence: true,
        signpost: '白い薬は〜食事の後に1錠ずつ',
      },
      {
        ruby: '熱[ねつ]が下[さ]がっても、出[だ]された分[ぶん]は全部[ぜんぶ]飲[の]み切[き]ってください。',
        vi: 'Dù hạ sốt rồi cũng xin hãy uống hết toàn bộ số thuốc đã kê.',
        isEvidence: true,
        signpost: '熱が下がっても〜全部飲み切ってください',
      },
      {
        ruby: '黄[き]色[いろ]い薬[くすり]は、頭[あたま]が痛[いた]いときだけ飲[の]んでください。',
        vi: 'Thuốc màu vàng chỉ uống khi nào bị đau đầu thôi.',
      },
    ],
    glossary: [
      { word: '錠', reading: 'じょう', hv: 'ĐĨNH', meaning: 'viên thuốc', isKey: true },
      { word: '飲み切って', reading: 'のみきって', hv: 'ẨM THIẾT', meaning: 'uống hết sạch', isKey: true },
      { word: '下がっても', reading: 'さがっても', hv: 'HẠ', meaning: 'dù có hạ xuống' },
    ],
    signpostTip: 'Đề y tế luôn tách rõ 2 loại thuốc — kiểm tra đúng màu thuốc trong câu hỏi (trắng ≠ vàng).',
    options: [
      'Uống sau 3 bữa ăn và uống hết đơn ngay cả khi đã hạ sốt',
      'Hễ thấy hết sốt thì lập tức ngừng uống ngay',
      'Chỉ uống khi nào thấy đau đầu dữ dội',
      'Uống trước bữa ăn ngày 2 lần',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Ngược hoàn toàn với câu 3 「熱が下がっても全部飲み切ってください」.',
      'Uống khi đau đầu là hướng dẫn của thuốc màu vàng (黄色い薬), không phải thuốc trắng.',
      'Thuốc trắng uống SAU bữa ăn (食事の後) ngày 3 lần, không phải trước ăn 2 lần.',
    ],
    explanation: 'Thuốc trắng uống ngày 3 lần sau bữa ăn và phải uống hết đơn dù đã hạ sốt.',
    cardDraft: {
      front: '飲み切る',
      reading: 'のみきる',
      meaning: 'Uống hết sạch (thuốc, đồ uống)',
      example: '熱が下がっても薬を全部飲み切ってください。',
      exampleMeaning: 'Dù đã hạ sốt xin hãy uống hết toàn bộ thuốc.',
      notes: 'Vます + 切る = làm hết hoàn toàn.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-web-n4-read-3',
    level: 'N4',
    tier: 2,
    tierLabel: 'Trung văn N4',
    prompt: 'Email gửi quản lý quán: Minh viết email này nhằm mục đích chính là gì?',
    sentences: [
      {
        ruby: '店長[てんちょう]、お疲[つか]れ様[さま]です。アルバイトのミンです。',
        vi: 'Chào anh cửa hàng trưởng, em là Minh nhân viên làm thêm ạ.',
      },
      {
        ruby: '来週[らいしゅう]の木曜日[もくようび]ですが、大学[だいがく]の大事[だいじ]なテストが入[はい]ってしまいました。',
        vi: 'Về Thứ Năm tuần tới, em lỡ bị trùng một kỳ thi quan trọng ở trường đại học.',
      },
      {
        ruby: 'それで、木曜日[もくようび]のシフトを休[やす]ませていただけないでしょうか。',
        vi: 'Vì vậy, anh có thể cho em xin nghỉ ca Thứ Năm được không ạ?',
        isEvidence: true,
        signpost: '木曜日のシフトを休ませていただけないでしょうか',
      },
      {
        ruby: '代[か]わりに、土曜日[どようび]の夕方[ゆうがた]に入[はい]ることができます。',
        vi: 'Thay vào đó, em có thể đi làm bù vào chiều Thứ Bảy ạ.',
        isEvidence: true,
      },
      {
        ruby: '急[きゅう]なお願[ねが]いで申[もう]し訳[わけ]ありませんが、よろしくお願[ねが]いいたします。',
        vi: 'Em rất xin lỗi vì nhờ đột xuất, mong anh xem xét giúp em ạ.',
      },
    ],
    glossary: [
      { word: '店長', reading: 'てんちょう', hv: 'ĐIẾM TRƯỞNG', meaning: 'cửa hàng trưởng', isKey: true },
      { word: '休ませていただけないでしょうか', reading: 'やすませていただけないでしょうか', hv: 'HƯU', meaning: 'xin phép cho tôi nghỉ được không ạ', isKey: true },
      { word: '代わりに', reading: 'かわりに', hv: 'ĐẠI', meaning: 'thay vào đó' },
    ],
    signpostTip: 'Trong email công việc, mục đích chính luôn nằm sau từ nối kết luận 「それで」 (vì vậy).',
    options: [
      'Xin nghỉ ca Thứ Năm vì bận thi và đề nghị làm bù chiều Thứ Bảy',
      'Xin nghỉ việc làm thêm hoàn toàn từ tuần sau',
      'Báo rằng Thứ Bảy không thể đi làm được',
      'Nhờ cửa hàng trưởng đổi lịch thi đại học',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Minh chỉ xin nghỉ 1 ca Thứ Năm, không phải nghỉ việc hẳn.',
      'Ngược lại, Minh chủ động đề nghị đi làm bù vào chiều Thứ Bảy.',
      'Không có chuyện nhờ cửa hàng trưởng đổi lịch thi đại học.',
    ],
    explanation: 'Minh xin nghỉ ca Thứ Năm do trùng kỳ thi và đề xuất đi làm thay vào chiều Thứ Bảy.',
    cardDraft: {
      front: '店長',
      reading: 'てんちょう',
      meaning: 'Cửa hàng trưởng, quản lý quán',
      example: '店長にシフトの変更を相談した。',
      exampleMeaning: 'Tôi đã trao đổi với cửa hàng trưởng về việc đổi ca.',
      notes: 'Hán Việt: ĐIẾM TRƯỞNG.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-web-n4-read-4',
    level: 'N4',
    tier: 1,
    tierLabel: 'Thông báo N4',
    prompt: 'Trong khoảng 1 giờ đến 3 giờ chiều ngày 15, người muốn lên tầng 5 phải làm thế nào?',
    sentences: [
      {
        ruby: 'エレベーター点検[てんけん]のお知[し]らせです。',
        vi: 'Thông báo kiểm tra định kỳ thang máy.',
      },
      {
        ruby: '10月[がつ]15日[にち]の午後[ごご]1時[じ]から3時[じ]まで、点検[てんけん]のためエレベーターが使[つか]えません。',
        vi: 'Từ 1 giờ đến 3 giờ chiều ngày 15 tháng 10, do kiểm tra nên không thể dùng thang máy.',
      },
      {
        ruby: 'その間[あいだ]は、東側[ひがしがわ]の階段[かいだん]をご利用[りよう]ください。',
        vi: 'Trong thời gian đó, xin vui lòng sử dụng cầu thang bộ phía Đông.',
        isEvidence: true,
        signpost: 'その間は、東側の階段をご利用ください',
      },
      {
        ruby: 'なお、西側[にしがわ]の階段[かいだん]は工事[こうじ]中[ちゅう]で通[とお]れません。',
        vi: 'Ngoài ra, cầu thang bộ phía Tây đang thi công nên không thể đi qua.',
      },
    ],
    glossary: [
      { word: '点検', reading: 'てんけん', hv: 'ĐIỂM KIỂM', meaning: 'kiểm tra định kỳ', isKey: true },
      { word: '階段', reading: 'かいだん', hv: 'GIAI ĐOẠN', meaning: 'cầu thang bộ', isKey: true },
      { word: '工事中', reading: 'こうじちゅう', hv: 'CÔNG SỰ TRUNG', meaning: 'đang thi công' },
    ],
    signpostTip: 'Chú ý chi tiết bẫy ở câu cuối bắt đầu bằng 「なお」 (ngoài ra): cầu thang phía Tây bị đóng!',
    options: [
      'Đi cầu thang bộ phía Đông',
      'Đi cầu thang bộ phía Tây',
      'Vẫn bấm thang máy bình thường được',
      'Toàn bộ tòa nhà đóng cửa không vào được',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Câu 4 ghi cầu thang phía Tây đang thi công không đi qua được.',
      'Từ 1h–3h chiều thang máy ngừng chạy để kiểm tra.',
      'Thông báo không đóng tòa nhà, vẫn lên bằng thang bộ phía Đông.',
    ],
    explanation: 'Trong lúc thang máy bảo trì, đi cầu thang bộ phía Đông (東側の階段); phía Tây đang thi công.',
    cardDraft: {
      front: '点検',
      reading: 'てんけん',
      meaning: 'Kiểm tra định kỳ, bảo dưỡng',
      example: 'エレベーターの点検のため使えません。',
      exampleMeaning: 'Do kiểm tra định kỳ thang máy nên không dùng được.',
      notes: 'Hán Việt: ĐIỂM KIỂM.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-web-n4-read-5',
    level: 'N4',
    tier: 2,
    tierLabel: 'Tìm thông tin N4',
    prompt: 'Chị Lan sống ở quận này, chỉ rảnh buổi tối và muốn học lớp tiếng Nhật. Chị cần trả bao nhiêu tiền?',
    sentences: [
      {
        ruby: '市民[しみん]センター・日本語[にほんご]教室[きょうしつ]のご案内[あんない]です。',
        vi: 'Hướng dẫn lớp học tiếng Nhật tại Trung tâm Công dân.',
      },
      {
        ruby: '昼[ひる]クラス（火曜日[かようび]10時[じ]〜12時[じ]）と夜[よる]クラス（木曜日[もくようび]19時[じ]〜21時[じ]）があります。',
        vi: 'Có lớp ban ngày (Thứ Ba 10h–12h) và lớp buổi tối (Thứ Năm 19h–21h).',
      },
      {
        ruby: '授業料[じゅぎょうりょう]は無料[むりょう]ですが、テキスト代[だい]として最初[さいしょ]に1,000円[えん]かかります。',
        vi: 'Học phí miễn phí, nhưng ban đầu sẽ tốn 1.000 yên tiền giáo trình.',
        isEvidence: true,
        signpost: '授業料は無料ですが、テキスト代として1,000円かかります',
      },
      {
        ruby: '※この市[し]に住[す]んでいる人[ひと]か、働[はたら]いている人[ひと]だけ申[もう]し込[こ]めます。',
        vi: '*Chỉ những người đang sống hoặc làm việc tại thành phố này mới có thể đăng ký.',
      },
    ],
    glossary: [
      { word: '授業料', reading: 'じゅぎょうりょう', hv: 'THỤ NGHIỆP LIỆU', meaning: 'học phí', isKey: true },
      { word: '無料', reading: 'むりょう', hv: 'VÔ LIỆU', meaning: 'miễn phí', isKey: true },
      { word: '申し込めます', reading: 'もうしこめます', hv: 'THÂN NHẬP', meaning: 'có thể đăng ký' },
    ],
    signpostTip: 'Bẫy kinh điển của đề Tìm thông tin: "miễn học phí" nhưng vẫn tốn tiền giáo trình sau 「〜ですが」!',
    options: ['1.000 yên tiền giáo trình', 'Hoàn toàn 0 yên không tốn gì', '2.000 yên cả học phí lẫn sách', 'Chị Lan không đủ điều kiện đăng ký'],
    correctIndex: 0,
    optionTraps: [
      '',
      'Mắc bẫy chỉ đọc 「無料」 mà bỏ qua vế sau 「ですが、テキスト代として1,000円」.',
      'Học phí là miễn phí, chỉ tốn 1.000 yên tiền sách.',
      'Chị Lan sống trong thành phố nên đáp ứng điều kiện dấu ※.',
    ],
    explanation: 'Học phí miễn phí nhưng vẫn cần đóng 1.000 yên tiền giáo trình ban đầu (テキスト代).',
    cardDraft: {
      front: '授業料',
      reading: 'じゅぎょうりょう',
      meaning: 'Học phí',
      example: '授業料は無料ですが、テキスト代がかかります。',
      exampleMeaning: 'Học phí miễn phí nhưng tốn tiền giáo trình.',
      notes: 'Hán Việt: THỤ NGHIỆP LIỆU.',
      kind: 'Từ vựng',
    },
  },

  // ==================== N3 (+7 ĐOẠN ĐỘC LẬP: 3 Trung văn · 2 Trường văn · 2 Tìm thông tin) ====================
  {
    id: 'q-web-n3-read-1',
    level: 'N3',
    tier: 2,
    tierLabel: 'Trung văn N3',
    prompt: 'Theo tác giả, cách ghi chép (メモ) hiệu quả nhất khi nghe sếp giao việc là gì?',
    sentences: [
      {
        ruby: '仕事[しごと]で上司[じょうし]から指示[しじ]を受[う]けるとき、メモを取[と]るのはとても大切[たいせつ]です。',
        vi: 'Trong công việc, khi nhận chỉ thị từ cấp trên thì việc ghi chép lại là rất quan trọng.',
      },
      {
        ruby: 'しかし、相手[あいて]の言葉[ことば]を一字[いちじ]一句[いっく]すべて書[か]き写[うつ]そうとすると、話[はなし]の途中[とちゅう]で追[お]いつけなくなってしまいます。',
        vi: 'Tuy nhiên, nếu cố chép lại từng chữ từng câu lời đối phương thì giữa chừng sẽ không theo kịp mạch nói.',
      },
      {
        ruby: '大事[だいじ]なのは、「いつまでに」「何[なに]を」「どうするか」という要点[ようてん]だけを短[みじか]く書[か]くことです。',
        vi: 'Điều quan trọng là chỉ viết ngắn gọn các điểm cốt lõi như "khi nào xong", "làm cái gì", "làm thế nào".',
        isEvidence: true,
        signpost: '大事なのは〜要点だけを短く書くことです',
      },
      {
        ruby: 'そして、話[はなし]が終[お]わったらすぐメモを見[み]ながら復唱[ふくしょう]して、認識[にんしき]のずれがないか確認[かくにん]するとミスを防[ふせ]げます。',
        vi: 'Và sau khi nghe xong, nhìn ghi chú nhắc lại ngay để xác nhận không lệch hiểu biết sẽ ngăn được sai sót.',
        isEvidence: true,
      },
    ],
    glossary: [
      { word: '指示', reading: 'しじ', hv: 'CHỈ THỊ', meaning: 'chỉ thị, hướng dẫn', isKey: true },
      { word: '要点', reading: 'ようてん', hv: 'YẾU ĐIỂM', meaning: 'điểm cốt lõi', isKey: true },
      { word: '復唱', reading: 'ふくしょう', hv: 'PHỤC XƯỚNG', meaning: 'nhắc lại xác nhận' },
    ],
    signpostTip: 'Gặp khung 「しかし〜大事なのは〜」: ý tác giả luôn nằm ngay sau 「大事なのは」.',
    options: [
      'Ghi ngắn gọn các ý cốt lõi rồi nhắc lại ngay để kiểm tra độ khớp',
      'Cố gắng chép nguyên văn từng câu từng chữ của cấp trên',
      'Không cần ghi chép để tập trung nhìn mắt cấp trên',
      'Ghi xong cất đi, cuối ngày mới mở ra xem lại',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Câu 2 bác bỏ việc chép từng chữ vì dễ bị bỏ lỡ đoạn sau.',
      'Câu 1 khẳng định ghi chép rất quan trọng.',
      'Câu 4 khuyên nhắc lại NGAY sau khi nghe xong (終わったらすぐ).',
    ],
    explanation: 'Tác giả khuyên ghi ngắn gọn điểm cốt lõi (khi nào, làm gì, ra sao) và nhắc lại ngay để tránh lệch hiểu.',
    cardDraft: {
      front: '要点',
      reading: 'ようてん',
      meaning: 'Điểm cốt lõi, trọng tâm',
      example: '要点だけを短くメモに書く。',
      exampleMeaning: 'Chỉ viết ngắn gọn những điểm cốt lõi vào ghi chú.',
      notes: 'Hán Việt: YẾU ĐIỂM.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-web-n3-read-2',
    level: 'N3',
    tier: 2,
    tierLabel: 'Trung văn N3',
    prompt: 'Về quầy tự thanh toán (セルフレジ), bài viết nêu điểm còn gây khó khăn là gì?',
    sentences: [
      {
        ruby: '最近[さいきん]、スーパーやコンビニでセルフレジが増[ふ]えている。',
        vi: 'Gần đây, quầy tự thanh toán ở siêu thị và cửa hàng tiện lợi đang tăng lên.',
      },
      {
        ruby: '店員[てんいん]と会話[かいわ]せずにすむ点[てん]や、買[か]う品物[しなもの]が少[すく]ないときに並[なら]ぶ時間[じかん]が短[みじか]くてすむ点[てん]が好評[こうひょう]だ。',
        vi: 'Điểm không cần trò chuyện với nhân viên và ít phải xếp hàng khi mua ít món đang được đánh giá tốt.',
      },
      {
        ruby: '一方[いっぽう]で、バーコードのない野菜[やさい]の操作[そうさ]やエラーが出[で]たときの対応[たいおう]に戸惑[とまど]う高齢者[こうれいしゃ]も少[すく]なくない。',
        vi: 'Mặt khác, không ít người cao tuổi lúng túng khi thao tác rau củ không mã vạch hoặc khi máy báo lỗi.',
        isEvidence: true,
        signpost: '一方で〜操作やエラーが出たときの対応に戸惑う',
      },
      {
        ruby: 'そのため、有人[ゆうじん]レジも残[のこ]して選[えら]べるようにする店[みせ]が増[ふ]えている。',
        vi: 'Vì thế, số cửa hàng giữ lại cả quầy có nhân viên để khách tùy chọn đang tăng lên.',
      },
    ],
    glossary: [
      { word: '好評', reading: 'こうひょう', hv: 'HẢO BÌNH', meaning: 'được đánh giá tốt' },
      { word: '戸惑う', reading: 'とまどう', hv: 'HỘ HOẶC', meaning: 'lúng túng, bối rối', isKey: true },
      { word: '有人', reading: 'ゆうじん', hv: 'HỮU NHÂN', meaning: 'có nhân viên trực', isKey: true },
    ],
    signpostTip: 'Tìm từ chuyển hướng 「一方で」 (mặt khác) — nơi tác giả đặt mặt hạn chế/khó khăn.',
    options: [
      'Người lớn tuổi dễ lúng túng với hàng không mã vạch hoặc lúc máy báo lỗi',
      'Mua ít đồ vẫn phải xếp hàng lâu hơn quầy thường',
      'Tất cả các cửa hàng đã xóa bỏ hoàn toàn quầy có nhân viên',
      'Khách hàng bị bắt buộc phải nói chuyện với nhân viên',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Câu 2 nói ngược lại: mua ít đồ thì xếp hàng ngắn hơn.',
      'Câu 4 nói ngược lại: các cửa hàng đang giữ cả quầy có nhân viên (有人レジも残して).',
      'Câu 2 nói quầy tự thanh toán không cần trò chuyện với nhân viên.',
    ],
    explanation: 'Sau 「一方で」, bài chỉ ra người cao tuổi lúng túng khi chọn rau củ không mã vạch và khi máy báo lỗi.',
    cardDraft: {
      front: '戸惑う',
      reading: 'とまどう',
      meaning: 'Lúng túng, bối rối không biết xử lý sao',
      example: '機械の操作に戸惑う人も少なくない。',
      exampleMeaning: 'Không ít người lúng túng với thao tác máy móc.',
      notes: 'Hán Việt: HỘ HOẶC.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-web-n3-read-3',
    level: 'N3',
    tier: 2,
    tierLabel: 'Trung văn N3',
    prompt: 'Theo bài viết, khi gặp rắc rối trong công việc, điều quan trọng nhất cần làm với 「報連相」 là gì?',
    sentences: [
      {
        ruby: '日本[にほん]の職場[しょくば]では「報告[ほうこく]・連絡[れんらく]・相談[そうだん]」、略[りゃく]して「報連相[ほうれんそう]」が重視[じゅうし]される。',
        vi: 'Tại nơi làm việc ở Nhật, "Báo cáo · Liên lạc · Thảo luận", viết tắt là "Hōrensō", rất được coi trọng.',
      },
      {
        ruby: '良[よ]い結果[けっか]はすぐ報告[ほうこく]できても、ミスや遅[おく]れなど悪[わる]い情報[じょうほう]ほど言[い]い出[だ]しにくいものだ。',
        vi: 'Kết quả tốt thì dễ báo cáo ngay, nhưng những thông tin xấu như sai sót hay chậm trễ lại càng khó mở lời.',
      },
      {
        ruby: 'だが、問題[もんだい]を隠[かく]して自分[じぶん]だけで抱[かか]え込[こ]むと、後[あと]から大[おお]きな損害[そんがい]につながりやすい。',
        vi: 'Thế nhưng, nếu giấu vấn đề rồi tự ôm một mình thì về sau rất dễ dẫn đến thiệt hại lớn.',
      },
      {
        ruby: '悪[わる]い話[はなし]こそ早[はや]めに共有[きょうゆう]し、チームで対策[たいさく]を考[かんが]える姿勢[しせい]が信頼[しんらい]を生[う]む。',
        vi: 'Chính những tin xấu mới càng cần chia sẻ sớm để cả nhóm cùng nghĩ cách xử lý — thái độ đó mới tạo ra sự tin cậy.',
        isEvidence: true,
        signpost: '悪い話こそ早めに共有し〜信頼を生む',
      },
    ],
    glossary: [
      { word: '重視', reading: 'じゅうし', hv: 'TRỌNG THỊ', meaning: 'coi trọng' },
      { word: '抱え込む', reading: 'かかえこむ', hv: 'BÃO NHẬP', meaning: 'ôm đồm một mình', isKey: true },
      { word: '損害', reading: 'そんがい', hv: 'TỔN HẠI', meaning: 'thiệt hại', isKey: true },
    ],
    signpostTip: 'Nhận diện cấu trúc nhấn mạnh 「〜こそ」 (chính X mới càng...) ở câu kết bài.',
    options: [
      'Càng là tin xấu/sai sót càng phải chia sẻ sớm để cả nhóm cùng tìm giải pháp',
      'Chỉ nên báo cáo khi đã tự mình giải quyết xong hoàn toàn sai sót',
      'Chỉ báo cáo những kết quả tốt để giữ uy tín cá nhân',
      'Giấu sự cố để tránh gây phiền hà cho đồng nghiệp',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Câu 3 cảnh báo tự ôm một mình (抱え込む) rất dễ gây thiệt hại lớn hơn.',
      'Ngược với thông điệp chính 「悪い話こそ早めに共有」.',
      'Giấu vấn đề (隠す) bị tác giả chỉ rõ là nguyên nhân gây tổn hại lớn.',
    ],
    explanation: 'Câu kết nhấn mạnh 「悪い話こそ早めに共有し、チームで対策を考える」 — tin xấu càng cần báo sớm.',
    cardDraft: {
      front: '抱え込む',
      reading: 'かかえこむ',
      meaning: 'Ôm đồm một mình (rắc rối, công việc)',
      example: '問題を自分だけで抱え込まないでください。',
      exampleMeaning: 'Đừng tự ôm vấn đề một mình.',
      notes: 'Từ cực quan trọng trong môi trường công sở Nhật.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-web-n3-read-4',
    level: 'N3',
    tier: 3,
    tierLabel: 'Trường văn N3',
    prompt: 'Trường văn N3: Tác giả muốn khuyên người ôn thi điều gì nhất về giấc ngủ?',
    sentences: [
      {
        ruby: '試験[しけん]の前[まえ]になると、夜[よる]遅[おそ]くまで起[お]きて勉強[べんきょう]する人[ひと]が多[おお]い。',
        vi: 'Cứ đến trước kỳ thi, nhiều người thức rất khuya để học bài.',
      },
      {
        ruby: '私[わたし]も学生[がくせい]のころは、睡眠[すいみん]時間[じかん]を削[けず]れば削[けず]るほど点[てん]が上[あ]がると信[しん]じていた。',
        vi: 'Hồi sinh viên tôi cũng từng tin rằng càng cắt bớt giờ ngủ thì điểm số sẽ càng tăng.',
      },
      {
        ruby: 'ところが、実際[じっさい]に徹夜[てつや]して受[う]けたテストでは、頭[あたま]がぼんやりして普段[ふだん]なら解[と]ける問題[もんだい]まで間違[まちが]えてしまった。',
        vi: 'Thế nhưng, trong bài kiểm tra đi thi sau khi thức trắng đêm, đầu óc lờ mờ khiến tôi làm sai cả những câu bình thường vẫn giải được.',
      },
      {
        ruby: '後[あと]で本[ほん]で読[よ]んだところ、脳[のう]は眠[ねむ]っている間[あいだ]に昼間[ひるま]覚[おぼ]えた情報[じょうほう]を整理[せいり]し、記憶[きおく]として定着[ていちゃく]させるのだという。',
        vi: 'Sau này đọc sách tôi mới biết não bộ sắp xếp thông tin đã học ban ngày và cố định thành trí nhớ trong lúc ta đang ngủ.',
        isEvidence: true,
        signpost: '眠っている間に〜記憶として定着させる',
      },
      {
        ruby: 'つまり、しっかり眠[ねむ]ることも勉強[べんきょう]の大切[たいせつ]な一部[いちぶ]なのだ。',
        vi: 'Nói cách khác, ngủ đủ giấc cũng là một phần quan trọng của việc học.',
        isEvidence: true,
        signpost: 'つまり、しっかり眠ることも勉強の大切な一部',
      },
      {
        ruby: 'それ以来[いらい]、試験[しけん]前[まえ]こそ早[はや]めに休[やす]み、朝[あさ]のすっきりした頭[あたま]で復習[ふくしゅう]するようにしている。',
        vi: 'Kể từ đó, càng sát kỳ thi tôi lại càng đi ngủ sớm và ôn lại bằng cái đầu tỉnh táo vào buổi sáng.',
      },
    ],
    glossary: [
      { word: '削る', reading: 'けずる', hv: 'TƯỚC', meaning: 'cắt bớt, gọt bớt', isKey: true },
      { word: '徹夜', reading: 'てつや', hv: 'TRIỆT DẠ', meaning: 'thức trắng đêm', isKey: true },
      { word: '定着させる', reading: 'ていちゃくさせる', hv: 'ĐỊNH TRƯỚC', meaning: 'làm cố định, khắc sâu' },
    ],
    signpostTip: 'Trong Trường văn N3, chữ 「つまり」 (nói cách khác / tóm lại) luôn dẫn thẳng ra luận điểm trung tâm!',
    options: [
      'Ngủ đủ giấc giúp não củng cố trí nhớ nên trước kỳ thi càng cần ngủ sớm',
      'Trước kỳ thi nên thức trắng đêm để nhồi thêm thật nhiều kiến thức',
      'Chỉ cần học buổi tối, không cần ôn lại vào buổi sáng',
      'Giấc ngủ không có liên hệ gì với kết quả bài kiểm tra',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Thức trắng đêm làm tác giả đầu óc lờ mờ và sai cả câu dễ (câu 3).',
      'Câu cuối tác giả chọn ngủ sớm và ôn lại vào buổi sáng.',
      'Câu 4 khẳng định não cố định trí nhớ trong lúc ngủ.',
    ],
    explanation: 'Tác giả kết luận sau 「つまり」: ngủ đủ là một phần quan trọng của việc học để não củng cố trí nhớ.',
    cardDraft: {
      front: '徹夜',
      reading: 'てつや',
      meaning: 'Thức trắng đêm',
      example: '試験前に徹夜すると頭がぼんやりする。',
      exampleMeaning: 'Thức trắng đêm trước kỳ thi thì đầu óc sẽ lờ mờ.',
      notes: 'Hán Việt: TRIỆT DẠ.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-web-n3-read-5',
    level: 'N3',
    tier: 3,
    tierLabel: 'Trường văn N3',
    prompt: 'Trường văn N3: Tác giả đánh giá thế nào về việc mua hàng trực tuyến và mua tại cửa hàng thật?',
    sentences: [
      {
        ruby: 'ネット通販[つうはん]を使[つか]えば、家[いえ]にいながら好[す]きな商品[しょうひん]を比[くら]べて買[か]うことができる。',
        vi: 'Nếu dùng mua sắm trực tuyến, ta có thể ở nhà mà vẫn so sánh và mua được món đồ mình thích.',
      },
      {
        ruby: '重[おも]い米[こめ]や水[みず]を玄関[げんかん]まで運[はこ]んでもらえるので、忙[いそが]しい人[ひと]には特[とく]に便利[べんり]だ。',
        vi: 'Gạo hay nước nặng được giao tận cửa nên đặc biệt tiện lợi cho người bận rộn.',
      },
      {
        ruby: 'しかし、服[ふく]や靴[くつ]などは写真[しゃしん]だけでは生地[きじ]の触[さわ]り心地[ごこち]や細[こま]かいサイズ感[かん]が分[わ]かりにくい。',
        vi: 'Tuy nhiên, những thứ như quần áo hay giày dép chỉ xem qua ảnh thì khó biết được chất liệu vải hay độ vừa vặn chi tiết.',
      },
      {
        ruby: '届[とど]いてから「思[おも]っていたのと違[ちが]う」と後悔[こうかい]した経験[けいけん]がある人[ひと]も多[おお]いだろう。',
        vi: 'Chắc hẳn nhiều người từng có trải nghiệm hối hận "khác với tưởng tượng" sau khi hàng giao tới.',
      },
      {
        ruby: 'どちらが優[すぐ]れているというよりも、日用品[にちようひん]はネット、身[み]に着[つ]けるものは実店舗[じってんぽ]というように、商品[しょうひん]によって使[つか]い分[わ]けるのが賢[かしこ]い買[か]い方[かた]だ。',
        vi: 'Thay vì nói bên nào hơn, việc phân chia tùy mặt hàng — nhu yếu phẩm mua online, đồ mặc trên người mua ở cửa hàng thật — mới là cách mua sắm thông minh.',
        isEvidence: true,
        signpost: '商品によって使い分けるのが賢い買い方だ',
      },
    ],
    glossary: [
      { word: 'ネット通販', reading: 'ネットつうはん', hv: 'THÔNG PHIẾN', meaning: 'mua sắm trực tuyến', isKey: true },
      { word: '生地', reading: 'きじ', hv: 'SINH ĐỊA', meaning: 'chất liệu vải' },
      { word: '実店舗', reading: 'じってんぽ', hv: 'THỰC ĐIẾM PHỐ', meaning: 'cửa hàng thực tế', isKey: true },
    ],
    signpostTip: 'Gặp mẫu 「どちらが〜というよりも、〜使い分ける」: đáp án đúng luôn là kết hợp linh hoạt cả hai theo mục đích!',
    options: [
      'Nên linh hoạt kết hợp tùy loại hàng: đồ nặng mua online, quần áo/giày mua ở cửa hàng',
      'Mua sắm trực tuyến vượt trội hoàn toàn nên không cần ra cửa hàng nữa',
      'Mua quần áo trên mạng luôn chính xác hơn mua trực tiếp',
      'Không nên mua gạo và nước trên mạng vì bất tiện',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Tác giả phủ định việc tuyệt đối hóa một bên 「どちらが優れているというよりも」.',
      'Câu 3–4 nói rõ quần áo mua mạng dễ khác tưởng tượng và khó cảm nhận chất vải.',
      'Câu 2 khen mua gạo/nước online rất tiện vì giao tận cửa.',
    ],
    explanation: 'Câu cuối tổng kết: nên linh hoạt chọn kênh mua tùy loại sản phẩm (使い分ける).',
    cardDraft: {
      front: '実店舗',
      reading: 'じってんぽ',
      meaning: 'Cửa hàng thực tế (đối lập online)',
      example: '靴は実店舗で試してから買う。',
      exampleMeaning: 'Giày thì thử ở cửa hàng thật rồi mới mua.',
      notes: 'Hán Việt: THỰC ĐIẾM PHỐ.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-web-n3-read-6',
    level: 'N3',
    tier: 3,
    tierLabel: 'Tìm thông tin N3',
    prompt: 'Tìm thông tin N3: Anh Hùng (28 tuổi, lần đầu tập, chỉ rảnh tối Thứ Tư, ngân sách ≤1.500 yên/buổi) chọn lớp nào phù hợp?',
    sentences: [
      {
        ruby: '市民[しみん]体育館[たいいくかん]・スポーツ教室[きょうしつ]一覧[いちらん]です。',
        vi: 'Danh sách các lớp thể thao tại Nhà thi đấu Thành phố.',
      },
      {
        ruby: '①ヨガ入門[にゅうもん]：水曜日[すいようび]19時[じ]〜20時[じ]・参加費[さんかひ]1,000円[えん]・初心者[しょしんしゃ]歓迎[かんげい]。',
        vi: '① Yoga nhập môn: Thứ Tư 19h–20h · Phí 1.000 yên · Hoan nghênh người mới.',
        isEvidence: true,
        signpost: '①ヨガ入門：水曜19時・1,000円・初心者歓迎',
      },
      {
        ruby: '②バドミントン中級[ちゅうきゅう]：水曜日[すいようび]19時[じ]〜21時[じ]・参加費[さんかひ]1,200円[えん]・経験[けいけん]2年[ねん]以上[いじょう]。',
        vi: '② Cầu lông trung cấp: Thứ Tư 19h–21h · Phí 1.200 yên · Kinh nghiệm từ 2 năm trở lên.',
      },
      {
        ruby: '③水泳[すいえい]基礎[きそ]：土曜日[どようび]10時[じ]〜11時[じ]・参加費[さんかひ]800円[えん]・初心者[しょしんしゃ]歓迎[かんげい]。',
        vi: '③ Bơi cơ bản: Thứ Bảy 10h–11h · Phí 800 yên · Hoan nghênh người mới.',
      },
      {
        ruby: '※②と③は別途[べっと]ロッカー代[だい]300円[えん]が必要[ひつよう]です。①はマット無料[むりょう]貸[か]し出[だ]しあり。',
        vi: '*Lớp ② và ③ cần thêm 300 yên tiền tủ đồ. Lớp ① cho mượn thảm miễn phí.',
      },
    ],
    glossary: [
      { word: '入門', reading: 'にゅうもん', hv: 'NHẬP MÔN', meaning: 'nhập môn, sơ cấp', isKey: true },
      { word: '別途', reading: 'べっと', hv: 'BIỆT ĐỒ', meaning: 'riêng, phát sinh thêm', isKey: true },
      { word: '貸し出し', reading: 'かしだし', hv: 'THẢI XUẤT', meaning: 'cho mượn' },
    ],
    signpostTip: 'Chiến thuật Tìm thông tin JLPT: lọc từng điều kiện cứng (tối Thứ Tư → loại ③; lần đầu tập → loại ② cần ≥2 năm kinh nghiệm!).',
    options: ['① Yoga nhập môn', '② Cầu lông trung cấp', '③ Bơi cơ bản', 'Không có lớp nào khớp điều kiện'],
    correctIndex: 0,
    optionTraps: [
      '',
      'Lớp ② yêu cầu kinh nghiệm từ 2 năm trở lên (経験2年以上), Hùng lần đầu tập nên loại.',
      'Lớp ③ học sáng Thứ Bảy, Hùng chỉ rảnh tối Thứ Tư nên loại.',
      'Lớp ① thỏa mãn đủ 4 điều kiện: tối Thứ Tư, người mới, 1.000 yên ≤ 1.500 yên, mượn thảm miễn phí.',
    ],
    explanation: 'Loại ③ (sai ngày) và ② (đòi 2 năm kinh nghiệm) → chỉ còn ① Yoga nhập môn đáp ứng 100% điều kiện.',
    cardDraft: {
      front: '別途',
      reading: 'べっと',
      meaning: 'Riêng biệt, tính riêng thêm ngoài giá gốc',
      example: 'ロッカー代が別途300円必要です。',
      exampleMeaning: 'Cần thêm 300 yên tiền tủ đồ tính riêng.',
      notes: 'Hán Việt: BIỆT ĐỒ. Cực hay xuất hiện trong mục ※ đề Tìm thông tin.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-web-n3-read-7',
    level: 'N3',
    tier: 3,
    tierLabel: 'Tìm thông tin N3',
    prompt: 'Tìm thông tin N3: Khách mua máy sấy tóc 10 ngày trước, đã bóc hộp dùng thử nhưng máy không nóng (hỏng). Trường hợp này xử lý ra sao?',
    sentences: [
      {
        ruby: '家電[かでん]ショップ・返品[へんぴん]と交換[こうかん]のご案内[あんない]です。',
        vi: 'Hướng dẫn trả hàng và đổi hàng của Cửa hàng điện máy.',
      },
      {
        ruby: 'お客様[きゃくさま]のご都合[つごう]による返品[へんぴん]は、購入[こうにゅう]から7日[なのか]以内[いない]で未開封[みかいふう]の場合[ばあい]のみ受[う]け付[つ]けます。',
        vi: 'Trả hàng vì lý do cá nhân của khách chỉ tiếp nhận trong vòng 7 ngày kể từ lúc mua và còn nguyên chưa bóc hộp.',
      },
      {
        ruby: '商品[しょうひん]に故障[こしょう]や不具合[ふぐあい]がある場合[ばあい]は、購入[こうにゅう]から30日[にち]以内[いない]であれば開封[かいふう]後[ご]でも無料[むりょう]で新品[しんぴん]と交換[こうかん]いたします。',
        vi: 'Trường hợp sản phẩm bị hỏng hóc hoặc lỗi kỹ thuật, nếu trong vòng 30 ngày kể từ lúc mua thì dù đã bóc hộp vẫn được đổi mới miễn phí.',
        isEvidence: true,
        signpost: '故障や不具合がある場合〜30日以内であれば開封後でも無料交換',
      },
      {
        ruby: '※いずれの場合[ばあい]もレシートと保証書[ほしょうしょ]をお持[も]ちください。',
        vi: '*Trong mọi trường hợp xin vui lòng mang theo hóa đơn và phiếu bảo hành.',
      },
    ],
    glossary: [
      { word: '不具合', reading: 'ふぐあい', hv: 'BẤT CỤ HỢP', meaning: 'lỗi kỹ thuật, trục trặc', isKey: true },
      { word: '未開封', reading: 'みかいふう', hv: 'VỊ KHAI PHONG', meaning: 'chưa bóc hộp/niêm phong', isKey: true },
      { word: '保証書', reading: 'ほしょうしょ', hv: 'BẢO CHỨNG THƯ', meaning: 'phiếu bảo hành' },
    ],
    signpostTip: 'Tách rõ 2 nhánh quy định: lý do cá nhân (7 ngày + chưa bóc) vs lỗi sản phẩm (30 ngày + bóc rồi vẫn đổi được)!',
    options: [
      'Được đổi mới miễn phí nếu mang kèm hóa đơn và phiếu bảo hành',
      'Không được đổi vì đã quá hạn 7 ngày',
      'Không được đổi vì đã bóc hộp sử dụng rồi',
      'Được đổi mà không cần mang theo hóa đơn',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Hạn 7 ngày chỉ áp dụng cho đổi trả do lý do cá nhân, lỗi máy được tới 30 ngày.',
      'Điều kiện chưa bóc hộp chỉ áp cho lý do cá nhân; lỗi máy đã mở vẫn đổi được.',
      'Chú thích ※ bắt buộc mang theo hóa đơn (レシート) và phiếu bảo hành (保証書).',
    ],
    explanation: 'Máy hỏng thuộc diện lỗi kỹ thuật (不具合), mới 10 ngày (≤30 ngày) nên được đổi mới miễn phí khi mang kèm hóa đơn & phiếu bảo hành.',
    cardDraft: {
      front: '不具合',
      reading: 'ふぐあい',
      meaning: 'Lỗi kỹ thuật, trục trặc thiết bị/phần mềm',
      example: '商品に不具合がある場合は無料で交換します。',
      exampleMeaning: 'Nếu sản phẩm có lỗi kỹ thuật sẽ đổi miễn phí.',
      notes: 'Hán Việt: BẤT CỤ HỢP. Từ vàng cả trong IT lẫn đời sống Nhật.',
      kind: 'Từ vựng',
    },
  },

  // ==================== N2 (+8 ĐOẠN ĐỘC LẬP: 2 Trung văn · 2 Trường văn · 2 So sánh A/B · 2 Tìm thông tin) ====================
  {
    id: 'q-web-n2-read-1',
    level: 'N2',
    tier: 2,
    tierLabel: 'Trung văn N2',
    prompt: 'Theo bài viết về quản lý chất lượng nhà máy, để ngăn lỗi lặp lại cần tập trung vào điều gì?',
    sentences: [
      {
        ruby: '製造[せいぞう]現場[げんば]で不良品[ふりょうひん]が発生[はっせい]した際[さい]、「担当者[たんとうしゃ]の不注意[ふちゅうい]」で片付[かたづ]けてしまう例[れい]は少[すく]なくない。',
        vi: 'Tại hiện trường sản xuất khi phát sinh hàng lỗi, không ít trường hợp lại gạt qua bằng lý do "sự bất cẩn của người phụ trách".',
      },
      {
        ruby: 'しかし、人[ひと]の注意力[ちゅういりょく]だけに頼[たよ]る対策[たいさく]では、別[べつ]の作業員[さぎょういん]に代[か]わった途端[とたん]に同[おな]じミスが再発[さいはつ]する。',
        vi: 'Tuy nhiên, với biện pháp chỉ dựa vào sự tập trung của con người thì ngay khi đổi sang công nhân khác, lỗi tương tự sẽ tái diễn.',
      },
      {
        ruby: '真[しん]の再発[さいはつ]防止[ぼうし]には、誰[だれ]が作業[さぎょう]しても間違[まちが]えにくい工程[こうてい]や確認[かくにん]手順[てじゅん]へと仕組[しく]み自体[じたい]を改[あらた]める必要[ひつよう]がある。',
        vi: 'Để ngăn ngừa tái phát thực sự, cần sửa đổi chính cơ chế sang quy trình và bước kiểm tra mà ai làm cũng khó mắc lỗi.',
        isEvidence: true,
        signpost: '真の再発防止には〜仕組み自体を改める必要がある',
      },
      {
        ruby: '人[ひと]を責[せ]めるのではなく、仕組[しく]みを見直[みなお]す視点[してん]こそ品質[ひんしつ]管理[かんり]の基本[きほん]である。',
        vi: 'Góc nhìn không đổ lỗi cho con người mà rà soát lại hệ thống mới chính là căn bản của quản lý chất lượng.',
        isEvidence: true,
      },
    ],
    glossary: [
      { word: '不良品', reading: 'ふりょうひん', hv: 'BẤT LƯƠNG PHẨM', meaning: 'sản phẩm lỗi', isKey: true },
      { word: '再発防止', reading: 'さいはつぼうし', hv: 'TÁI PHÁT PHÒNG CHỈ', meaning: 'ngăn ngừa tái phát', isKey: true },
      { word: '工程', reading: 'こうてい', hv: 'CÔNG TRÌNH', meaning: 'công đoạn sản xuất' },
    ],
    signpostTip: 'Bài nghị luận công sở/QC N2 rất hay dùng cấu trúc tương phản 「Aではなく、Bこそ基本である」.',
    options: [
      'Cải tiến chính quy trình và hệ thống kiểm tra để ai làm cũng khó sai',
      'Yêu cầu từng công nhân tự chú ý cẩn thận hơn là đủ',
      'Thay thế toàn bộ công nhân đã mắc lỗi sang bộ phận khác',
      'Chấp nhận sai sót vì con người không thể tránh nhầm lẫn',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Câu 2 bác bỏ việc chỉ dựa vào sức tập trung cá nhân.',
      'Câu 2–4 khẳng định đổi người hay trách người không giải quyết tận gốc.',
      'Bài nhấn mạnh phải sửa hệ thống để phòng ngừa, không phải buông xuôi.',
    ],
    explanation: 'Tác giả khẳng định cốt lõi của QC là cải tiến cơ chế/quy trình (仕組みを見直す) thay vì chỉ đổ lỗi cho cá nhân.',
    cardDraft: {
      front: '再発防止',
      reading: 'さいはつぼうし',
      meaning: 'Phòng ngừa tái phát sự cố/lỗi',
      example: '真の再発防止には仕組みの見直しが必要だ。',
      exampleMeaning: 'Để phòng ngừa tái phát thực sự cần rà soát lại cơ chế.',
      notes: 'Hán Việt: TÁI PHÁT PHÒNG CHỈ. Từ cốt lõi trong nhà máy & QA phần mềm.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-web-n2-read-2',
    level: 'N2',
    tier: 2,
    tierLabel: 'Trung văn N2',
    prompt: 'Trong phát triển nhóm phần mềm, tác giả khuyên nên giao tiếp về yêu cầu kỹ thuật theo cách nào?',
    sentences: [
      {
        ruby: '開発[かいはつ]チームでは、経験[けいけん]豊富[ほうふ]な技術者[ぎじゅつしゃ]ほど専門[せんもん]用語[ようご]や略語[りゃくご]を当然[とうぜん]のように使[つか]いがちだ。',
        vi: 'Trong nhóm phát triển, kỹ sư càng giàu kinh nghiệm lại càng hay dùng thuật ngữ chuyên môn và từ viết tắt như lẽ đương nhiên.',
      },
      {
        ruby: 'しかし、背景[はいけい]知識[ちしき]の異[こと]なるメンバー間[かん]では、同[おな]じ言葉[ことば]でも別[べつ]の意味[いみ]に解釈[かいしゃく]される危険[きけん]がある。',
        vi: 'Tuy nhiên, giữa các thành viên có nền tảng kiến thức khác nhau, cùng một từ vẫn có nguy cơ bị hiểu theo nghĩa khác.',
      },
      {
        ruby: '「伝[つた]えたつもり」を防[ふせ]ぐためには、具体例[ぐたいれい]を添[そ]えて図[ず]や文章[ぶんしょう]に残[のこ]し、双方[そうほう]の認識[にんしき]を合[あ]わせる手間[てま]を惜[お]しんではならない。',
        vi: 'Để tránh tình trạng "tưởng là đã truyền đạt xong", không được tiếc công đính kèm ví dụ cụ thể lưu thành sơ đồ/văn bản để đồng bộ nhận thức hai bên.',
        isEvidence: true,
        signpost: '具体例を添えて図や文章に残し、双方の認識を合わせる',
      },
    ],
    glossary: [
      { word: '解釈', reading: 'かいしゃく', hv: 'GIẢI THÍCH', meaning: 'cách hiểu, diễn giải', isKey: true },
      { word: '手間を惜しむ', reading: 'てまをおしむ', hv: 'THỦ GIAN TÍCH', meaning: 'tiếc công sức', isKey: true },
      { word: '略語', reading: 'りゃくご', hv: 'LƯỢC NGỮ', meaning: 'từ viết tắt' },
    ],
    signpostTip: 'Đuôi 「〜てはならない」 (không được phép tiếc công làm X) chính là khuyến nghị trực diện của tác giả.',
    options: [
      'Kèm ví dụ cụ thể, ghi lại bằng văn bản/sơ đồ để hai bên thống nhất cách hiểu',
      'Dùng càng nhiều từ viết tắt càng tiết kiệm thời gian trao đổi',
      'Chỉ trao đổi bằng miệng nhanh gọn mà không cần lưu văn bản',
      'Để thành viên mới tự đoán nghĩa thuật ngữ chuyên ngành',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Câu 1–2 cảnh báo lạm dụng từ viết tắt dễ gây hiểu nhầm giữa người khác nền tảng.',
      'Câu 3 yêu cầu lưu lại bằng sơ đồ hoặc văn bản (図や文章に残し).',
      'Mâu thuẫn với mục tiêu chủ động đồng bộ nhận thức hai bên.',
    ],
    explanation: 'Tác giả khuyên không tiếc công ghi lại bằng văn bản/sơ đồ kèm ví dụ cụ thể để tránh "tưởng là đã hiểu nhau".',
    cardDraft: {
      front: '手間を惜しむ',
      reading: 'てまをおしむ',
      meaning: 'Tiếc công, ngại tốn công sức',
      example: '認識を合わせる手間を惜しんではならない。',
      exampleMeaning: 'Không được tiếc công đồng bộ nhận thức.',
      notes: 'Cụm thành ngữ rất hay ra trong Đọc hiểu N2.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-web-n2-read-3',
    level: 'N2',
    tier: 3,
    tierLabel: 'Trường văn N2',
    prompt: 'Trường văn N2: Vì sao tác giả cho rằng có quá nhiều lựa chọn đôi khi lại làm giảm sự hài lòng?',
    sentences: [
      {
        ruby: '選択肢[せんたくし]が多[おお]いほど、人[ひと]は自分[じぶん]にぴったりのものを選[えら]べて幸[しあわ]せになれると考[かんが]えられがちだ。',
        vi: 'Người ta thường nghĩ rằng càng có nhiều lựa chọn thì càng chọn được thứ vừa ý và hạnh phúc hơn.',
      },
      {
        ruby: '確[たし]かに、種類[しゅるい]が少[すく]なすぎれば不満[ふまん]が残[のこ]る。',
        vi: 'Đúng là nếu chủng loại quá ít thì sẽ để lại sự bất mãn.',
      },
      {
        ruby: 'ところが、心理学[しんりがく]の実験[じっけん]では、24種類[しゅるい]のジャムを並[なら]べた場[ば]よりも、6種類[しゅるい]に絞[しぼ]った場[ば]のほうが購入[こうにゅう]率[りつ]が高[たか]かったという結果[けっか]が報告[ほうこく]されている。',
        vi: 'Thế nhưng, trong thí nghiệm tâm lý học, người ta báo cáo kết quả rằng gian hàng thu gọn còn 6 loại mứt có tỷ lệ mua cao hơn hẳn gian bày 24 loại.',
      },
      {
        ruby: '候補[こうほ]が多[おお]すぎると比較[ひかく]だけで脳[のう]が疲[つか]れ、選[えら]ぶ行為[こうい]自体[じたい]が負担[ふたん]になるからだ。',
        vi: 'Bởi vì khi quá nhiều ứng viên, chỉ riêng việc so sánh đã làm não mệt mỏi và chính hành động lựa chọn trở thành gánh nặng.',
        isEvidence: true,
        signpost: '比較だけで脳が疲れ〜負担になるからだ',
      },
      {
        ruby: 'さらに、ようやく一[ひと]つに決[き]めても「別[べつ]のもののほうが良[よ]かったのではないか」という後悔[こうかい]が生[しょう]じやすく、満足度[まんぞくど]がかえって下[さ]がってしまう。',
        vi: 'Hơn nữa, dù khó khăn lắm mới chốt được một cái thì lại dễ nảy sinh hối tiếc "biết đâu cái khác ngon hơn", khiến mức độ hài lòng ngược lại giảm xuống.',
        isEvidence: true,
        signpost: '後悔が生じやすく、満足度がかえって下がってしまう',
      },
      {
        ruby: '情報[じょうほう]があふれる現代[げんだい]では、まず自分[じぶん]なりの基準[きじゅん]を決[き]めて候補[こうほ]を絞[しぼ]る力[ちから]が求[もと]められている。',
        vi: 'Trong thời đại ngập tràn thông tin, năng lực tự đặt tiêu chí để thu gọn lựa chọn đang được đòi hỏi.',
      },
    ],
    glossary: [
      { word: '選択肢', reading: 'せんたくし', hv: 'TUYỂN TRẠCH CHI', meaning: 'phương án lựa chọn', isKey: true },
      { word: '購入率', reading: 'こうにゅうりつ', hv: 'CẤU NHẬP SUẤT', meaning: 'tỷ lệ mua hàng' },
      { word: 'かえって', reading: 'かえって', hv: '', meaning: 'ngược lại, phản tác dụng', isKey: true },
    ],
    signpostTip: 'Gặp chuỗi nguyên nhân 「〜からだ。さらに〜かえって下がってしまう」: ghép đủ cả hai vế lý do (mệt khi so sánh + dễ tiếc phương án bị bỏ).',
    options: [
      'Việc so sánh quá nhiều gây mệt mỏi và sau khi chọn lại dễ hối tiếc các phương án khác',
      'Hàng hóa nhiều chủng loại thường có chất lượng kém hơn loại ít',
      'Khách hàng thích ít lựa chọn vì giá thành luôn rẻ hơn',
      'Người tiêu dùng hoàn toàn không muốn có bất kỳ lựa chọn nào',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bài không hề bàn về chất lượng hàng kém hơn.',
      'Bài không nhắc tới yếu tố giá rẻ.',
      'Câu 2 thừa nhận quá ít chủng loại cũng gây bất mãn (少なすぎれば不満が残る).',
    ],
    explanation: 'Câu 4–5 chỉ rõ 2 nguyên nhân: so sánh quá nhiều làm não mệt (負担になる) và chọn xong dễ tiếc các lựa chọn khác (後悔が生じやすい).',
    cardDraft: {
      front: '選択肢',
      reading: 'せんたくし',
      meaning: 'Lựa chọn, phương án (cũng là 4 đáp án trắc nghiệm)',
      example: '選択肢が多すぎるとかえって満足度が下がる。',
      exampleMeaning: 'Quá nhiều lựa chọn ngược lại lại làm giảm mức độ hài lòng.',
      notes: 'Hán Việt: TUYỂN TRẠCH CHI.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-web-n2-read-4',
    level: 'N2',
    tier: 3,
    tierLabel: 'Trường văn N2',
    prompt: 'Trường văn N2: Theo tác giả, vì sao việc trải qua "thất bại nhỏ từ sớm" lại có giá trị khi rèn kỹ năng?',
    sentences: [
      {
        ruby: '新[あたら]しい技術[ぎじゅつ]や語学[ごがく]を学[まな]ぶとき、誰[だれ]でもできる限[かぎ]り失敗[しっぱい]を避[さ]けたいと思[おも]うものだ。',
        vi: 'Khi học một kỹ thuật mới hay ngoại ngữ, ai cũng muốn tránh thất bại tối đa có thể.',
      },
      {
        ruby: '完璧[かんぺき]に準備[じゅんび]してから人前[ひとまえ]に出[だ]そうと考[かんが]え、実践[じっせん]を先延[さきの]ばしにしてしまう人[ひと]も多[おお]い。',
        vi: 'Nhiều người nghĩ phải chuẩn bị hoàn hảo rồi mới thể hiện trước mọi người nên cứ trì hoãn thực hành.',
      },
      {
        ruby: 'だが、教科書[きょうかしょ]の上[うえ]だけで積[つ]んだ知識[ちしき]は、実際[じっさい]の場面[ばめん]でどこが弱点[じゃくてん]になるかが見[み]えにくい。',
        vi: 'Thế nhưng, kiến thức chỉ tích lũy trên sách vở rất khó cho thấy đâu là điểm yếu khi bước vào tình huống thực tế.',
      },
      {
        ruby: '早[はや]い段階[だんかい]で小[ちい]さな失敗[しっぱい]を経験[けいけん]すれば、致命的[ちめいてき]な痛手[いたで]を負[お]わずに軌道[きどう]修正[しゅうせい]ができる。',
        vi: 'Nếu trải qua thất bại nhỏ ở giai đoạn sớm, ta có thể điều chỉnh lại quỹ đạo mà không chịu tổn thất chí mạng.',
        isEvidence: true,
        signpost: '致命的な痛手を負わずに軌道修正ができる',
      },
      {
        ruby: '本番[ほんばん]で取[と]り返[かえ]しのつかないミスをしないためにも、練習[れんしゅう]の場[ば]で積極的[せっきょくてき]に試[ため]し、早[はや]くつまずいておくことが成長[せいちょう]への近道[ちかみち]となる。',
        vi: 'Để không mắc lỗi không thể cứu vãn lúc thi thật, việc chủ động thử sức và vấp ngã sớm ở sân luyện tập chính là con đường ngắn nhất dẫn tới trưởng thành.',
        isEvidence: true,
      },
    ],
    glossary: [
      { word: '先延ばし', reading: 'さきのばし', hv: 'TIÊN DIÊN', meaning: 'trì hoãn, kéo dài' },
      { word: '致命的', reading: 'ちめいてき', hv: 'TRÍ MỆNH ĐÍCH', meaning: 'chí mạng, nghiêm trọng', isKey: true },
      { word: '軌道修正', reading: 'きどうしゅうせい', hv: 'QUỸ ĐẠO TU CHÍNH', meaning: 'điều chỉnh lại hướng đi', isKey: true },
    ],
    signpostTip: 'Đọc câu chứa điều kiện tích cực 「〜すれば、〜ができる」 để chốt đúng giá trị tác giả bảo vệ.',
    options: [
      'Giúp phát hiện điểm yếu và chỉnh sửa hướng đi trước khi gặp rủi ro lớn lúc thi/làm thật',
      'Chứng minh rằng việc đọc sách giáo khoa hoàn toàn vô ích',
      'Giúp đạt mức hoàn hảo 100% mà không bao giờ phải sửa chữa',
      'Tránh hoàn toàn mọi sai sót ngay từ lần thử đầu tiên',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Tác giả không phủ nhận sách vở mà chỉ nói sách vở một mình khó lộ điểm yếu thực chiến.',
      'Bài nhấn mạnh quá trình điều chỉnh quỹ đạo (軌道修正), không phải hoàn hảo không cần sửa.',
      'Ngược lại, tác giả khuyến khích vấp ngã sớm (早くつまずいておく) để học từ đó.',
    ],
    explanation: 'Thất bại nhỏ sớm giúp lộ điểm yếu thực tế và điều chỉnh hướng đi (軌道修正) mà không bị tổn thất chí mạng lúc làm thật.',
    cardDraft: {
      front: '軌道修正',
      reading: 'きどうしゅうせい',
      meaning: 'Điều chỉnh lại quỹ đạo, sửa lại hướng đi',
      example: '早い段階で軌道修正ができれば大きな失敗を防げる。',
      exampleMeaning: 'Nếu điều chỉnh hướng đi từ sớm sẽ ngăn được thất bại lớn.',
      notes: 'Hán Việt: QUỸ ĐẠO TU CHÍNH.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-web-n2-read-5',
    level: 'N2',
    tier: 3,
    tierLabel: 'So sánh A/B N2',
    prompt: 'So sánh A/B N2: Điểm KHÁC BIỆT rõ nhất giữa quan điểm của A và B về làm việc từ xa là gì?',
    sentences: [
      {
        ruby: '【A】完全[かんぜん]在宅[ざいたく]勤務[きんむ]を導[どう]入[にゅう]してから、通勤[つうきん]のストレスがなくなり、業務[ぎょうむ]への集中[しゅうちゅう]時間[じかん]が大幅[おおはば]に増[ふ]えた。',
        vi: '[A] Từ khi áp dụng làm việc tại nhà hoàn toàn, áp lực đi lại biến mất và thời gian tập trung cho công việc tăng lên rõ rệt.',
        isEvidence: true,
        signpost: 'A: 完全在宅で集中時間が増加',
      },
      {
        ruby: '連絡[れんらく]もチャットやオンライン会議[かいぎ]で十分[じゅうぶん]事足[ことた]りており、今後[こんご]も出社[しゅっしゃ]の必要[ひつよう]は感[かん]じない。',
        vi: 'Liên lạc qua chat và họp trực tuyến cũng đã đủ đáp ứng, nên sau này tôi cũng không thấy cần lên văn phòng.',
      },
      {
        ruby: '【B】在宅[ざいたく]勤務[きんむ]が個人[こじん]作業[さぎょう]の効率[こうりつ]を上[あ]げる点[てん]には同感[どうかん]だ。',
        vi: '[B] Tôi đồng tình ở điểm làm việc tại nhà nâng cao hiệu suất công việc cá nhân.',
      },
      {
        ruby: 'しかし、新人[しんじん]の育成[いくせい]や偶発的[ぐうはつてき]な雑談[ざつだん]から生[う]まれる新[あたら]しい発想[はっそう]はオンラインだけでは得[え]にくいため、週[しゅう]に数回[すうかい]は対面[たいめん]で集[あつ]まるべきだ。',
        vi: 'Tuy nhiên, việc đào tạo người mới hay ý tưởng mới nảy sinh từ trò chuyện ngẫu nhiên rất khó có nếu chỉ trực tuyến, nên mỗi tuần cần gặp trực tiếp vài buổi.',
        isEvidence: true,
        signpost: 'B: 週に数回は対面で集まるべきだ',
      },
    ],
    glossary: [
      { word: '事足りる', reading: 'ことたりる', hv: 'SỰ TÚC', meaning: 'đủ dùng, đáp ứng đủ', isKey: true },
      { word: '同感', reading: 'どうかん', hv: 'ĐỒNG CẢM', meaning: 'đồng tình, cùng quan điểm' },
      { word: '対面', reading: 'たいめん', hv: 'ĐỐI DIỆN', meaning: 'gặp gỡ trực tiếp', isKey: true },
    ],
    signpostTip: 'Mẹo So sánh A/B: tìm câu đồng tình của B (同感だ) để loại điểm chung, rồi chốt vế sau 「しかし」 của B làm điểm khác biệt!',
    options: [
      'A thấy không cần lên công ty nữa, còn B cho rằng vẫn cần gặp trực tiếp vài buổi/tuần',
      'Cả A và B đều phản đối việc làm việc tại nhà vì giảm hiệu suất cá nhân',
      'A ủng hộ gặp trực tiếp để đào tạo người mới, còn B muốn làm tại nhà 100%',
      'B phủ nhận rằng làm việc tại nhà giúp tăng hiệu suất công việc cá nhân',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Cả hai đều công nhận làm tại nhà tăng hiệu suất cá nhân (B nói 「同感だ」).',
      'Đảo ngược vai trò của A và B (bẫy kinh điển đề So sánh A/B!).',
      'B đồng tình với hiệu suất cá nhân (同感だ), chỉ bất đồng về việc bỏ hẳn gặp mặt.',
    ],
    explanation: 'A khẳng định không cần lên công ty (出社の必要は感じない), còn B nhấn mạnh cần kết hợp gặp trực tiếp vài lần/tuần (週に数回は対面で集まるべき).',
    cardDraft: {
      front: '事足りる',
      reading: 'ことたりる',
      meaning: 'Đủ dùng, đủ để giải quyết việc',
      example: '連絡はチャットで十分事足りている。',
      exampleMeaning: 'Liên lạc qua chat đã đủ đáp ứng rồi.',
      notes: 'Cụm hay gặp trong nghị luận công sở N2.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-web-n2-read-6',
    level: 'N2',
    tier: 3,
    tierLabel: 'So sánh A/B N2',
    prompt: 'So sánh A/B N2: Hai tác giả A và B cùng đề cập đến lợi thế nào của việc ghi chép bằng ỨNG DỤNG SỐ?',
    sentences: [
      {
        ruby: '【A】デジタルアプリは過去[かこ]のメモを一瞬[いっしゅん]で検索[けんさく]できる点[てん]が魅力[みりょく]だが、画面[がめん]の通知[つうち]に気[き]を取[と]られやすい。',
        vi: '[A] Ứng dụng số hấp dẫn ở chỗ tìm lại ghi chú cũ trong chớp mắt, nhưng lại dễ bị thông báo màn hình làm phân tâm.',
        isEvidence: true,
        signpost: 'A: 過去のメモを一瞬で検索できる',
      },
      {
        ruby: '思考[しこう]を深[ふか]めたいときは、余計[よけい]な機能[きのう]のない紙[かみ]のノートに手書[てが]きするほうが記憶[きおく]にも残[のこ]る。',
        vi: 'Khi muốn suy nghĩ sâu, viết tay vào sổ giấy không tính năng thừa sẽ đọng lại trong trí nhớ tốt hơn.',
      },
      {
        ruby: '【B】紙[かみ]の手帳[てちょう]は愛着[あいちゃく]が湧[わ]くものの、数年[すうねん]前[まえ]の記録[きろく]を探[さが]し出[だ]すのに手間[てま]がかかる。',
        vi: '[B] Sổ tay giấy tuy tạo cảm giác gắn bó nhưng mất công để lục tìm lại ghi chép từ vài năm trước.',
      },
      {
        ruby: 'その点[てん]、クラウド管理[かんり]できるアプリなら検索性[けんさくせい]が高[たか]く、外出[がいしゅつ]先[さき]でもすぐ必要[ひつよう]な情報[じょうほう]を取[と]り出[だ]せるのが大[おお]きな強[つよ]みだ。',
        vi: 'Về điểm đó, ứng dụng quản lý trên đám mây có khả năng tìm kiếm cao và lấy ra thông tin cần thiết ngay cả khi ra ngoài là thế mạnh lớn.',
        isEvidence: true,
        signpost: 'B: アプリなら検索性が高く',
      },
    ],
    glossary: [
      { word: '検索性', reading: 'けんさくせい', hv: 'KIỂM SÁCH TÍNH', meaning: 'khả năng tìm kiếm nhanh', isKey: true },
      { word: '気を取られる', reading: 'きをとられる', hv: 'KHÍ THỦ', meaning: 'bị phân tâm, mất tập trung', isKey: true },
      { word: '強み', reading: 'つよみ', hv: 'CƯỜNG', meaning: 'điểm mạnh, lợi thế' },
    ],
    signpostTip: 'Đề hỏi ĐIỂM CHUNG (cùng đề cập) → đối chiếu từ khóa xuất hiện ở cả A (一瞬で検索できる) lẫn B (検索性が高い).',
    options: [
      'Có thể tìm kiếm lại ghi chú cũ nhanh chóng',
      'Giúp ghi nhớ sâu hơn khi viết tay',
      'Hoàn toàn không có thông báo gây phân tâm',
      'Tạo cảm giác gắn bó lâu dài hơn sổ giấy',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Ghi nhớ sâu là ưu điểm của sổ giấy mà chỉ A nhắc tới.',
      'Ngược lại, A nói ứng dụng số dễ bị thông báo làm phân tâm.',
      'Cảm giác gắn bó (愛着) là ưu điểm của sổ giấy do B nêu ra.',
    ],
    explanation: 'Cả A (一瞬で検索できる) và B (検索性が高い) đều công nhận lợi thế tìm kiếm nhanh của ứng dụng số.',
    cardDraft: {
      front: '気を取られる',
      reading: 'きをとられる',
      meaning: 'Bị phân tâm, bị cuốn sự chú ý vào việc khác',
      example: 'スマホの通知に気を取られやすい。',
      exampleMeaning: 'Rất dễ bị phân tâm bởi thông báo điện thoại.',
      notes: 'Cụm tự nhiên rất hay gặp trong bài đọc N2.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-web-n2-read-7',
    level: 'N2',
    tier: 3,
    tierLabel: 'Tìm thông tin N2',
    prompt: 'Tìm thông tin N2: Anh Quân là nhân viên văn phòng, chỉ đi tự học được tối ngày thường (19h–21h) và chiều T7, muốn chọn gói RẺ NHẤT phù hợp.',
    sentences: [
      {
        ruby: '自習室[じしゅうしつ]「マナビ」月額[げつがく]プランのご案内[あんない]です。',
        vi: 'Hướng dẫn các gói hội viên hàng tháng của phòng tự học "Manabi".',
      },
      {
        ruby: '①全日[ぜんじつ]プラン：毎日[まいにち]7時[じ]〜23時[じ]・月額[げつがく]12,000円[えん]。',
        vi: '① Gói toàn thời gian: Mỗi ngày 7h–23h · 12.000 yên/tháng.',
      },
      {
        ruby: '②平日[へいじつ]ナイトプラン：月[げつ]〜金[きん]18時[じ]〜23時[じ]・月額[げつがく]7,000円[えん]。',
        vi: '② Gói tối ngày thường: T2–T6 18h–23h · 7.000 yên/tháng.',
      },
      {
        ruby: '③ナイト＆ホリデープラン：平日[へいじつ]18時[じ]〜23時[じ]＋土日[どにち]終日[しゅうじつ]・月額[げつがく]9,500円[えん]。',
        vi: '③ Gói tối & cuối tuần: Ngày thường 18h–23h + T7 & CN cả ngày · 9.500 yên/tháng.',
        isEvidence: true,
        signpost: '③ナイト＆ホリデー：平日18〜23時＋土日終日・9,500円',
      },
      {
        ruby: '④学生[がくせい]フルプラン：毎日[まいにち]7時[じ]〜23時[じ]・月額[げつがく]8,000円[えん]（※学生証[がくせいしょう]の提示[ていじ]が必須[ひっす]）。',
        vi: '④ Gói sinh viên toàn thời gian: Mỗi ngày 7h–23h · 8.000 yên/tháng (*bắt buộc xuất trình thẻ sinh viên).',
      },
    ],
    glossary: [
      { word: '月額', reading: 'げつがく', hv: 'NGUYỆT NGẠCH', meaning: 'mức phí hàng tháng', isKey: true },
      { word: '終日', reading: 'しゅうじつ', hv: 'CHUNG NHẬT', meaning: 'cả ngày', isKey: true },
      { word: '提示', reading: 'ていじ', hv: 'ĐỀ THỊ', meaning: 'xuất trình' },
    ],
    signpostTip: 'Đừng vội chọn giá rẻ nhất! Loại ② (thiếu Thứ Bảy) và ④ (chỉ dành cho sinh viên có thẻ ※) trước, rồi so ① vs ③!',
    options: ['③ Gói tối & cuối tuần (9.500 yên)', '④ Gói sinh viên (8.000 yên)', '② Gói tối ngày thường (7.000 yên)', '① Gói toàn thời gian (12.000 yên)'],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy ghi chú ※: gói ④ rẻ hơn nhưng bắt buộc xuất trình thẻ sinh viên; anh Quân là nhân viên văn phòng nên loại.',
      'Gói ② không bao gồm chiều Thứ Bảy.',
      'Gói ① dùng được nhưng đắt hơn gói ③ (12.000 > 9.500 yên).',
    ],
    explanation: 'Loại ② (không có T7) và ④ (chỉ cho sinh viên); giữa ① (12.000) và ③ (9.500), gói ③ là lựa chọn rẻ nhất đáp ứng đủ.',
    cardDraft: {
      front: '終日',
      reading: 'しゅうじつ',
      meaning: 'Cả ngày, suốt ngày',
      example: '土日は終日利用できます。',
      exampleMeaning: 'Thứ Bảy và Chủ Nhật có thể sử dụng cả ngày.',
      notes: 'Hán Việt: CHUNG NHẬT.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-web-n2-read-8',
    level: 'N2',
    tier: 3,
    tierLabel: 'Tìm thông tin N2',
    prompt: 'Tìm thông tin N2: Chị Trang làm nhân viên chính thức được 2 năm, muốn xin trợ cấp khóa học (học phí 40.000 yên, đã đậu chứng chỉ). Chị được công ty hỗ trợ bao nhiêu và cần nộp hồ sơ khi nào?',
    sentences: [
      {
        ruby: '社員[しゃいん]スキルアップ支援[しえん]制度[せいど]のご案内[あんない]です。',
        vi: 'Thông báo chế độ hỗ trợ nâng cao kỹ năng cho nhân viên.',
      },
      {
        ruby: '対象[たいしょう]：入社[にゅうしゃ]1年[ねん]以上[いじょう]の正社員[せいしゃいん]および契約[けいやく]社員[しゃいん]。',
        vi: 'Đối tượng: Nhân viên chính thức và nhân viên hợp đồng vào công ty từ 1 năm trở lên.',
      },
      {
        ruby: '補助[ほじょ]額[がく]：受講料[じゅこうりょう]の半額[はんがく]（上限[じょうげん]30,000円[えん]）。ただし、指定[してい]資格[しかく]に合格[ごうかく]した場合[ばあい]は全額[ぜんがく]（上限[じょうげん]30,000円[えん]）を支給[しきゅう]します。',
        vi: 'Mức hỗ trợ: Nửa học phí (tối đa 30.000 yên). Tuy nhiên nếu đỗ chứng chỉ chỉ định sẽ chi trả toàn bộ (tối đa 30.000 yên).',
        isEvidence: true,
        signpost: '合格した場合は全額（上限30,000円）を支給',
      },
      {
        ruby: '申請[しんせい]期限[きげん]：受講[じゅこう]終了[しゅうりょう]日[び]から1か月[げつ]以内[いない]に人事部[じんじぶ]へ提出[ていしゅつ]すること（※事前[じぜん]申請[しんせい]が未済[みさい]の場合[ばあい]は対象外[たいしょうがい]）。',
        vi: 'Hạn nộp: Nộp lên phòng Nhân sự trong vòng 1 tháng kể từ ngày kết thúc khóa học (*trường hợp chưa đăng ký trước sẽ không thuộc diện hỗ trợ).',
        isEvidence: true,
        signpost: '受講終了日から1か月以内（※事前申請が必須）',
      },
    ],
    glossary: [
      { word: '上限', reading: 'じょうげん', hv: 'THƯỢNG HẠN', meaning: 'mức trần tối đa', isKey: true },
      { word: '支給', reading: 'しきゅう', hv: 'CHI CẤP', meaning: 'chi trả, cấp phát', isKey: true },
      { word: '未済', reading: 'みさい', hv: 'VỊ TẾ', meaning: 'chưa hoàn tất' },
    ],
    signpostTip: 'Đọc kỹ cả từ khóa 「上限30,000円」 (dù là toàn bộ học phí 40.000 yên vẫn bị chặn trần 30.000 yên!) lẫn dấu ※.',
    options: [
      '30.000 yên (đụng mức trần), nộp trong vòng 1 tháng sau khi học xong (phải có đăng ký trước)',
      '40.000 yên toàn bộ học phí, nộp bất cứ lúc nào sau khi có kết quả',
      '20.000 yên (nửa học phí), nộp trước ngày khai giảng',
      'Không được hỗ trợ vì mới làm 2 năm',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Mắc bẫy bỏ qua 「上限30,000円」 — học phí 40.000 yên vượt trần nên chỉ nhận tối đa 30.000 yên.',
      'Vì đã đậu chứng chỉ nên được mức toàn bộ (đụng trần 30.000 yên), không phải nửa học phí 20.000 yên.',
      'Điều kiện là từ 1 năm trở lên nên 2 năm hoàn toàn hợp lệ.',
    ],
    explanation: 'Đã đỗ chứng chỉ nên hưởng toàn bộ nhưng bị chặn trần 上限30,000円; nộp trong vòng 1 tháng sau ngày kết thúc (và phải đã đăng ký trước).',
    cardDraft: {
      front: '上限',
      reading: 'じょうげん',
      meaning: 'Mức trần, giới hạn tối đa',
      example: '補助額は上限3万円まで支給される。',
      exampleMeaning: 'Khoản hỗ trợ được chi trả tối đa mức trần 3 man yên.',
      notes: 'Hán Việt: THƯỢNG HẠN. Đối lập: 下限 (かげん: mức sàn).',
      kind: 'Từ vựng',
    },
  },

  // ==================== N1 (+7 ĐOẠN ĐỘC LẬP: 2 Trường văn dài · 3 So sánh A/B · 2 Tìm thông tin N1) ====================
  {
    id: 'q-web-n1-read-1',
    level: 'N1',
    tier: 3,
    tierLabel: 'Trường văn N1',
    prompt: 'Trường văn N1: Tác giả cho rằng giá trị cốt lõi nhất của việc bảo tồn kiến trúc lịch sử trong đô thị hiện đại là gì?',
    sentences: [
      {
        ruby: '都市[とし]の老朽化[ろうきゅうか]した歴史的[れきしてき]建造物[けんぞうぶつ]をめぐっては、耐震性[たいしんせい]や維持[いじ]費[ひ]の観点[かんてん]から解体[かいたい]して高層[こうそう]ビルに建[た]て替[か]えるべきだという意見[いけん]が根強[ねづよ]い。',
        vi: 'Xoay quanh các công trình kiến trúc lịch sử đã xuống cấp trong đô thị, ý kiến cho rằng xét về khả năng chống động đất và phí duy trì thì nên phá dỡ để xây cao ốc vẫn rất mạnh mẽ.',
      },
      {
        ruby: '経済[けいざい]効率[こうりつ]や土地[とち]の有効[ゆうこう]活用[かつよう]だけを物差[ものさ]しにすれば、確[たし]かにその主張[しゅちょう]には一理[いちり]ある。',
        vi: 'Nếu chỉ lấy hiệu suất kinh tế và khai thác quỹ đất làm thước đo thì quả thật lập luận đó có phần hợp lý.',
      },
      {
        ruby: 'しかし、街並[まちな]みとは単[たん]なる不動産[ふどうさん]の集合体[しゅうごうたい]ではなく、その地域[ちいき]に暮[く]らしてきた人々[ひとびと]の記憶[きおく]が幾重[いくえ]にも重[かさ]なった器[うつわ]でもある。',
        vi: 'Tuy nhiên, diện mạo phố phường không đơn thuần là tập hợp bất động sản, mà còn là chiếc bình chứa nhiều tầng ký ức của bao thế hệ cư dân từng sinh sống nơi đó.',
      },
      {
        ruby: '古[ふる]い建物[たてもの]が一度[いちど]姿[すがた]を消[け]せば、写真[しゃしん]や模型[もけい]で外観[がいかん]を再現[さいげん]できても、住民[じゅうみん]が肌[はだ]で感[かん]じてきた時間[じかん]の連続性[れんぞくせい]や地域[ちいき]への愛着[あいちゃく]まで取[と]り戻[もど]すことはできない。',
        vi: 'Một khi công trình cũ biến mất, dù có tái hiện vẻ ngoài bằng ảnh hay mô hình, cũng không thể lấy lại cảm giác liền mạch thời gian và sự gắn bó với địa phương mà người dân cảm nhận trực tiếp.',
        isEvidence: true,
        signpost: '時間の連続性や地域への愛着まで取り戻すことはできない',
      },
      {
        ruby: 'もちろん、過去[かこ]のまま凍結[とうけつ]して博物館[はくぶつかん]のように眺[なが]めるだけでは生[い]きた街[まち]にはならない。',
        vi: 'Dĩ nhiên, chỉ đóng băng nguyên như quá khứ rồi ngắm nhìn như bảo tàng thì không thể tạo nên một đô thị sống động.',
      },
      {
        ruby: '内部[ないぶ]を現代[げんだい]の用途[ようと]に合[あ]わせて改修[かいしゅう]しながら使[つか]い継[つ]ぐことで初[はじ]めて、古[ふる]い建築[けんちく]は地域[ちいき]のアイデンティティを支[ささ]える生[い]きた資産[しさん]となるのである。',
        vi: 'Chỉ khi vừa cải tạo bên trong cho phù hợp công năng hiện đại vừa tiếp nối sử dụng, kiến trúc cũ mới thực sự trở thành tài sản sống nâng đỡ bản sắc địa phương.',
        isEvidence: true,
        signpost: '改修しながら使い継ぐことで〜アイデンティティを支える生きた資産',
      },
    ],
    glossary: [
      { word: '老朽化', reading: 'ろうきゅうか', hv: 'LÃO HỦ HÓA', meaning: 'sự xuống cấp, cũ nát theo thời gian', isKey: true },
      { word: '物差し', reading: 'ものさし', hv: 'VẬT SAI', meaning: 'thước đo, tiêu chuẩn đánh giá' },
      { word: '使い継ぐ', reading: 'つかいつぐ', hv: 'SỬ KẾ', meaning: 'tiếp nối sử dụng qua nhiều thế hệ', isKey: true },
    ],
    signpostTip: 'Trường văn N1 luôn đi theo nhịp 3 bước: Nhượng bộ (確かに一理ある) → Phản biện bản chất (しかし) → Cân bằng cuối (もちろん〜ことで初めて).',
    options: [
      'Gìn giữ sự liền mạch ký ức và bản sắc địa phương bằng cách cải tạo, tiếp nối sử dụng',
      'Đóng băng nguyên trạng mọi tòa nhà cũ thành bảo tàng không được đụng vào bên trong',
      'Phá bỏ hoàn toàn rồi làm mô hình thu nhỏ để tối ưu hiệu suất kinh tế',
      'Bỏ qua hoàn toàn vấn đề an toàn động đất để giữ lại chi phí thấp',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Câu 5 bác bỏ cách làm đóng băng như bảo tàng (凍結して眺めるだけでは生きた街にはならない).',
      'Câu 4 khẳng định ảnh hay mô hình không thể thay thế tính liên tục thời gian thực.',
      'Tác giả không hề khuyên bỏ qua an toàn mà đề xuất cải tạo bên trong (内部を改修しながら).',
    ],
    explanation: 'Tác giả kết luận: cải tạo công năng và tiếp nối sử dụng kiến trúc cũ mới giữ được tính liền mạch ký ức và bản sắc địa phương.',
    cardDraft: {
      front: '老朽化',
      reading: 'ろうきゅうか',
      meaning: 'Sự xuống cấp, lão hóa (công trình, hạ tầng)',
      example: '老朽化した建造物を改修しながら使い継ぐ。',
      exampleMeaning: 'Vừa cải tạo công trình xuống cấp vừa tiếp nối sử dụng.',
      notes: 'Hán Việt: LÃO HỦ HÓA.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-web-n1-read-2',
    level: 'N1',
    tier: 3,
    tierLabel: 'Trường văn N1',
    prompt: 'Trường văn N1: Trong môi trường bất định, tác giả đề cao thái độ ra quyết định nào nhất?',
    sentences: [
      {
        ruby: '不確実性[ふかくじつせい]が高[たか]まる現代[げんだい]において、企業[きぎょう]も個人[こじん]も精緻[せいち]な予測[よそく]モデルに頼[たよ]ってリスクを零[ゼロ]にしようと躍起[やっき]になる。',
        vi: 'Trong thời đại độ bất định ngày càng cao, cả doanh nghiệp lẫn cá nhân đều hăng hái dựa vào mô hình dự báo tinh vi để kéo rủi ro về 0.',
      },
      {
        ruby: 'データに基[もと]づく分析[ぶんせき]が判断[はんだん]の精度[せいど]を高[たか]めること自体[じたい]は疑[うたが]いようがない。',
        vi: 'Bản thân việc phân tích dựa trên dữ liệu giúp nâng độ chính xác của phán đoán là điều không thể nghi ngờ.',
      },
      {
        ruby: 'しかし、過去[かこ]の延長線[えんちょうせん]上[じょう]にない突発的[とっぱつてき]な変動[へんどう]が起[お]きた際[さい]、予測[よそく]を絶対視[ぜったいし]していた組織[そしき]ほど初動[しょどう]が遅[おく]れ、致命的[ちめいてき]な打撃[だげき]を受[う]けやすい。',
        vi: 'Tuy nhiên, khi biến động đột xuất không nằm trên đường kéo dài của quá khứ xảy ra, tổ chức càng tuyệt đối hóa dự báo lại càng chậm phản ứng ban đầu và dễ chịu đòn chí mạng.',
      },
      {
        ruby: '完全[かんぜん]な予測[よそく]を追求[ついきゅう]するよりも、想定外[そうていがい]が起[お]こり得[う]ることを前提[ぜんてい]とし、被害[ひがい]を最小限[さいしょうげん]に抑[おさ]えつつ柔軟[じゅうなん]に方針[ほうしん]を転換[てんかん]できる余力[よりょく]を残[のこ]しておくほうが現実的[げんじつてき]だ。',
        vi: 'Thay vì theo đuổi dự báo hoàn hảo, việc coi chuyện ngoài dự kiến có thể xảy ra làm tiền đề và giữ lại dư lực để chuyển hướng linh hoạt trong khi giảm thiểu thiệt hại sẽ thực tế hơn.',
        isEvidence: true,
        signpost: '想定外が起こり得ることを前提とし〜柔軟に方針を転換できる余力を残す',
      },
      {
        ruby: 'つまり、優[すぐ]れた意思[いし]決定[けってい]とは「絶対[ぜったい]に外[はず]れない計画[けいかく]」を立[た]てることではなく、「外[はず]れたときにすぐ立[た]ち直[なお]れる設計[せっけい]」を織[お]り込[こ]むことにある。',
        vi: 'Nói cách khác, ra quyết định xuất sắc không nằm ở việc lập "kế hoạch tuyệt đối không sai", mà ở việc cài sẵn "thiết kế có thể vực dậy ngay khi dự báo sai".',
        isEvidence: true,
        signpost: '外れたときにすぐ立ち直れる設計を織り込む',
      },
    ],
    glossary: [
      { word: '不確実性', reading: 'ふかくじつせい', hv: 'BẤT XÁC THỰC TÍNH', meaning: 'tính bất định, khó lường', isKey: true },
      { word: '躍起になる', reading: 'やっきになる', hv: 'DƯỢC KHỞI', meaning: 'cuống cuồng, dốc sức nóng vội' },
      { word: '織り込む', reading: 'おりこむ', hv: 'CHỨC NHẬP', meaning: 'tích hợp sẵn, cài vào trong kế hoạch', isKey: true },
    ],
    signpostTip: 'Câu cuối dùng công thức vàng N1 「つまり、Aではなく、Bにある」 — vế B chính là đáp án chuẩn 100%!',
    options: [
      'Chấp nhận khả năng sai lệch và thiết kế sẵn dư lực để chuyển hướng, phục hồi nhanh',
      'Loại bỏ hoàn toàn phân tích dữ liệu vì dữ liệu quá khứ luôn vô ích',
      'Đầu tư toàn bộ nguồn lực để xây mô hình dự báo chính xác 100% không bao giờ lệch',
      'Chờ tới khi mọi bất định biến mất hẳn rồi mới bắt đầu hành động',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Câu 2 khẳng định phân tích dữ liệu nâng độ chính xác là điều không thể nghi ngờ (疑いようがない).',
      'Ngược hoàn toàn với câu 4–5 bác bỏ việc theo đuổi dự báo tuyệt đối không sai.',
      'Bài không nói chờ hết bất định mà đòi hỏi thiết kế khả năng ứng biến ngay trong bất định.',
    ],
    explanation: 'Tác giả kết luận: quyết định giỏi là dự phòng khả năng lệch dự báo và thiết kế sẵn dư lực để chuyển hướng, vực dậy nhanh.',
    cardDraft: {
      front: '織り込む',
      reading: 'おりこむ',
      meaning: 'Tính trước và lồng ghép sẵn vào kế hoạch/giá cả',
      example: '外れたときに立ち直れる設計を織り込む。',
      exampleMeaning: 'Lồng ghép sẵn thiết kế có thể vực dậy khi dự báo sai.',
      notes: 'Hán Việt: CHỨC NHẬP. Cực hay gặp trong báo Nikkei & Đọc N1.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-web-n1-read-3',
    level: 'N1',
    tier: 3,
    tierLabel: 'So sánh A/B N1',
    prompt: 'So sánh A/B N1: Về giáo dục chuyên sâu và tư duy liên ngành, A và B CÓ ĐIỂM CHUNG nào?',
    sentences: [
      {
        ruby: '【A】学際的[がくさいてき]な視野[しや]の重要[じゅうよう]性[せい]が叫[さけ]ばれているが、一[ひと]つの専門[せんもん]領域[りょういき]を徹底的[てっていてき]に掘[ほ]り下[さ]げた経験[けいけん]がなければ、他[た]分野[ぶんや]の知見[ちけん]も表層的[ひょうそうてき]な借[か]り物[もの]に終[お]わる。',
        vi: '[A] Tầm quan trọng của tầm nhìn liên ngành đang được hô hào, nhưng nếu thiếu trải nghiệm đào sâu triệt để một lĩnh vực chuyên môn thì tri thức ngành khác cũng chỉ dừng ở thứ vay mượn hời hợt.',
        isEvidence: true,
        signpost: 'A: 一つの専門を掘り下げた経験が土台',
      },
      {
        ruby: '揺[ゆ]るぎない軸足[じくあし]があってこそ、異[い]分野[ぶんや]との協働[きょうどう]が実[み]を結[むす]ぶのだ。',
        vi: 'Chính nhờ có một chân trụ vững chắc thì sự hợp tác liên ngành mới đơm hoa kết trái.',
      },
      {
        ruby: '【B】複雑化[ふくざつか]した現代[げんだい]の課題[かだい]は単一[たんいつ]分野[ぶんや]の論理[ろんり]だけでは解[と]ききれないため、専門[せんもん]の枠[わく]を越[こ]えて結[むす]びつける力[ちから]が不可欠[ふかけつ]である。',
        vi: '[B] Các vấn đề hiện đại phức tạp không thể giải trọn chỉ bằng logic đơn ngành nên năng lực kết nối vượt ranh giới chuyên môn là không thể thiếu.',
      },
      {
        ruby: 'もっとも、何[なん]の専門性[せんもんせい]も持[も]たずに幅広[はばひろ]く手[て]を広[ひろ]げるだけでは議論[ぎろん]が浅[あさ]くなるため、まず核[かく]となる得意[とくい]分野[ぶんや]を築[きず]くことが前提[ぜんてい]となる。',
        vi: 'Dẫu vậy, nếu chẳng có chuyên môn nào mà chỉ dàn trải rộng thì thảo luận sẽ nông cạn, nên trước hết phải xây dựng một lĩnh vực cốt lõi làm nền tảng.',
        isEvidence: true,
        signpost: 'B: まず核となる得意分野を築くことが前提',
      },
    ],
    glossary: [
      { word: '学際的', reading: 'がくさいてき', hv: 'HỌC TẾ ĐÍCH', meaning: 'liên ngành, giao thoa nhiều lĩnh vực', isKey: true },
      { word: '軸足', reading: 'じくあし', hv: 'TRỤC TÚC', meaning: 'chân trụ, nền tảng cốt lõi', isKey: true },
      { word: '表層的', reading: 'ひょうそうてき', hv: 'BIỂU TẦNG ĐÍCH', meaning: 'bề nổi, hời hợt' },
    ],
    signpostTip: 'Đề So sánh N1 rất hay giấu điểm chung của B sau chữ 「もっとも」 (dẫu vậy / tuy nhiên phải thừa nhận rằng)!',
    options: [
      'Cả hai đều cho rằng cần xây dựng một chuyên môn cốt lõi vững chắc trước khi mở rộng liên ngành',
      'A phản đối hoàn toàn việc hợp tác liên ngành, còn B chỉ ủng hộ học rộng không cần chuyên sâu',
      'Cả hai đều cho rằng học rộng ngay từ đầu quan trọng hơn đào sâu một ngành',
      'B phủ nhận vai trò của năng lực kết nối nhiều lĩnh vực khác nhau',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy cực đoan hóa: A vẫn công nhận hợp tác liên ngành có giá trị khi có chân trụ (câu 2), còn B cũng yêu cầu xây chuyên môn cốt lõi (câu 4).',
      'Ngược lại: cả hai đều đặt chuyên môn cốt lõi làm nền tảng trước.',
      'Câu 3 của B khẳng định năng lực kết nối liên ngành là không thể thiếu (不可欠).',
    ],
    explanation: 'A đòi hỏi 「揺るぎない軸足」 còn B đặt điều kiện sau 「もっとも」 là 「まず核となる得意分野を築くことが前提」 — cả hai thống nhất phải có nền chuyên sâu làm gốc.',
    cardDraft: {
      front: '学際的',
      reading: 'がくさいてき',
      meaning: 'Liên ngành (kết hợp nhiều lĩnh vực học thuật)',
      example: '学際的な視野と専門性の両方が求められる。',
      exampleMeaning: 'Cả tầm nhìn liên ngành lẫn tính chuyên sâu đều được đòi hỏi.',
      notes: 'Hán Việt: HỌC TẾ ĐÍCH.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-web-n1-read-4',
    level: 'N1',
    tier: 3,
    tierLabel: 'So sánh A/B N1',
    prompt: 'So sánh A/B N1: Quan điểm của A và B KHÁC NHAU như thế nào về việc số hóa tác phẩm nghệ thuật?',
    sentences: [
      {
        ruby: '【A】絵画[かいが]や彫刻[ちょうこく]の超高精細[ちょうこうせいさい]デジタルアーカイブは、遠方[えんぽう]の人々[ひとびと]にも鑑賞[かんしょう]の機会[きかい]を広[ひろ]げる有意義[ゆういぎ]な試[こころ]みだ。',
        vi: '[A] Kho lưu trữ số siêu nét của hội họa và điêu khắc là nỗ lực ý nghĩa giúp mở rộng cơ hội thưởng lãm cho người ở xa.',
      },
      {
        ruby: 'ただし、画面[がめん]越[ご]しの映像[えいぞう]では空間[くうかん]の空気感[くうきかん]や素材[そざい]の質感[しつかん]までは伝[つた]わらず、実物[じつぶつ]の代替[だいたい]にはなり得[え]ないことを銘記[めいき]すべきである。',
        vi: 'Tuy nhiên, cần khắc ghi rằng hình ảnh qua màn hình không truyền tải nổi không khí không gian hay chất liệu vật thể, nên không thể thay thế bản gốc.',
        isEvidence: true,
        signpost: 'A: 実物の代替にはなり得ない',
      },
      {
        ruby: '【B】原本[げんぽん]の劣化[れっか]を防[ふせ]ぎつつ研究[けんきゅう]や教育[きょういく]に活用[かつよう]できるデジタル化[か]は、単[たん]なる複製品[ふくせいひん]の域[いき]を超[こ]えている。',
        vi: '[B] Số hóa giúp vừa chống hư hại bản gốc vừa phục vụ nghiên cứu, giáo dục đã vượt xa phạm vi một bản sao đơn thuần.',
      },
      {
        ruby: '肉眼[にくがん]では捉[とら]えきれない筆致[ひっち]の拡大[かくだい]表示[ひょうじ]など、デジタルだからこそ可能[かのう]な新[あら]たな鑑賞[かんしょう]体験[たいけん]を積極的[せっきょくてき]に評価[ひょうか]したい。',
        vi: 'Tôi muốn đánh giá tích cực những trải nghiệm thưởng lãm mới mà chính nhờ kỹ thuật số mới làm được, như phóng to từng nét bút mắt thường khó thấy hết.',
        isEvidence: true,
        signpost: 'B: デジタルだからこそ可能な新たな鑑賞体験を評価',
      },
    ],
    glossary: [
      { word: '銘記する', reading: 'めいきする', hv: 'MINH KÝ', meaning: 'khắc ghi, ghi nhớ rõ', isKey: true },
      { word: '劣化', reading: 'れっか', hv: 'LIỆT HÓA', meaning: 'sự xuống cấp, hư hại chất lượng' },
      { word: '筆致', reading: 'ひっち', hv: 'BÚT TRÍ', meaning: 'nét bút, bút pháp', isKey: true },
    ],
    signpostTip: 'Bóc trọng tâm lập trường: A đặt ranh giới giới hạn của bản số (không thay được bản gốc), còn B nhấn mạnh giá trị mới vượt cả mắt thường của bản số!',
    options: [
      'A nhấn mạnh bản số có giới hạn không thay thế được bản gốc, còn B đề cao trải nghiệm mới độc đáo chỉ bản số mới có',
      'A hoàn toàn phản đối việc số hóa nghệ thuật, còn B muốn tiêu hủy bản gốc',
      'A cho rằng màn hình truyền tải chất liệu tốt hơn mắt thường, còn B phản đối',
      'Cả A và B đều cho rằng bản số chỉ là bản sao kém giá trị hơn bản gốc',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'A vẫn gọi số hóa là nỗ lực có ý nghĩa (有意義な試み), không phản đối hoàn toàn; B muốn chống hư hại bản gốc.',
      'Đảo ngược hoàn toàn quan điểm của A và B.',
      'B khẳng định số hóa đã vượt xa phạm vi bản sao đơn thuần (単なる複製品の域を超えている).',
    ],
    explanation: 'A nhấn mạnh giới hạn không thay thế được trải nghiệm bản gốc, trong khi B đề cao các trải nghiệm khám phá mới chỉ kỹ thuật số mới mang lại.',
    cardDraft: {
      front: '劣化',
      reading: 'れっか',
      meaning: 'Sự xuống cấp, giảm sút chất lượng',
      example: 'デジタル化により原本の劣化を防ぐことができる。',
      exampleMeaning: 'Nhờ số hóa có thể ngăn ngừa sự xuống cấp của bản gốc.',
      notes: 'Hán Việt: LIỆT HÓA.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-web-n1-read-5',
    level: 'N1',
    tier: 3,
    tierLabel: 'So sánh A/B N1',
    prompt: 'So sánh A/B N1: Thái độ của A và B đối với "trực giác kinh nghiệm của người thợ lành nghề" khác nhau ra sao?',
    sentences: [
      {
        ruby: '【A】熟練[じゅくれん]職人[しょくにん]の「勘[かん]」に頼[たよ]った生産[せいさん]体制[たいせい]は、担当者[たんとうしゃ]の退職[たいしょく]と同時[どうじ]に技術[ぎじゅつ]が途絶[とだ]える脆弱性[ぜいじゃくせい]を孕[はら]んでいる。',
        vi: '[A] Hệ thống sản xuất dựa vào "trực giác" của người thợ lành nghề tiềm ẩn tính mong manh là kỹ thuật sẽ đứt gãy ngay khi người phụ trách nghỉ hưu.',
      },
      {
        ruby: '曖昧[あいまい]な感覚[かんかく]を可能[かのう]な限[かぎ]り数値[すうち]とマニュアルへ言語化[げんごか]することこそ、組織[そしき]として技術[ぎじゅつ]を継承[けいしょう]する王道[おうどう]である。',
        vi: 'Việc chuyển hóa tối đa cảm giác mơ hồ sang số liệu và quy trình bằng ngôn ngữ mới chính là con đường chính thống để tổ chức kế thừa kỹ thuật.',
        isEvidence: true,
        signpost: 'A: 可能な限り数値とマニュアルへ言語化することが王道',
      },
      {
        ruby: '【B】作業[さぎょう]の標準化[ひょうじゅんか]は一定[いってい]の品質[ひんしつ]を保[たも]つ上[うえ]で有効[ゆうこう]だが、気温[きおん]や素材[そざい]の微妙[びみょう]な差異[さい]すべてを規則[きそく]に落[お]とし込[こ]むことには限界[げんかい]がある。',
        vi: '[B] Chuẩn hóa thao tác tuy hữu ích để giữ chất lượng ổn định, nhưng việc ép toàn bộ sai khác tinh tế của nhiệt độ hay vật liệu vào quy tắc có giới hạn.',
      },
      {
        ruby: 'マニュアルはあくまで出発点[しゅっぱつてん]と位置[いち]づけ、現場[げんば]で培[つちか]われる身体知[しんたいち]を育[そだ]てる余地[よち]を残[のこ]すべきだ。',
        vi: 'Hãy xem quy trình chỉ là điểm xuất phát và cần chừa lại khoảng trống để nuôi dưỡng tri thức thực cảm tích lũy tại hiện trường.',
        isEvidence: true,
        signpost: 'B: マニュアルは出発点とし、身体知を育てる余地を残すべき',
      },
    ],
    glossary: [
      { word: '脆弱性', reading: 'ぜいじゃくせい', hv: 'TUYẾT NHƯỢC TÍNH', meaning: 'tính mong manh, lỗ hổng dễ tổn thương', isKey: true },
      { word: '言語化', reading: 'げんごか', hv: 'NGÔN NGỮ HÓA', meaning: 'diễn đạt hóa thành ngôn từ/quy tắc', isKey: true },
      { word: '身体知', reading: 'しんたいち', hv: 'THÂN THỂ TRI', meaning: 'tri thức cảm nhận qua trải nghiệm cơ thể' },
    ],
    signpostTip: 'Nhận diện vị trí đặt quy trình (マニュアル): A xem là con đường chính thống để chuyển hóa trực giác, B xem chỉ là điểm khởi đầu và vẫn cần nuôi trực giác thực cảm.',
    options: [
      'A chủ trương số hóa/chuẩn hóa tối đa trực giác để tránh đứt gãy, còn B cho rằng chuẩn hóa có giới hạn và vẫn cần không gian nuôi tri thức thực cảm',
      'A muốn giữ bí mật trực giác cá nhân, còn B đòi xóa bỏ hoàn toàn quy trình chuẩn',
      'Cả A và B đều cho rằng quy trình chuẩn hoàn toàn thay thế được kinh nghiệm thực tế',
      'B phủ nhận mọi tác dụng của việc chuẩn hóa thao tác trong sản xuất',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Đảo ngược ý A và cực đoan hóa ý B (B vẫn gọi chuẩn hóa là hữu hiệu 「有効」).',
      'B chỉ rõ chuẩn hóa có giới hạn (限界がある) nên không thay thế hết được.',
      'Câu 3 của B thừa nhận chuẩn hóa hữu hiệu để giữ chất lượng ổn định.',
    ],
    explanation: 'A nhấn mạnh ngôn ngữ hóa & số hóa trực giác để kế thừa bền vững, còn B chỉ ra giới hạn của quy tắc và coi quy trình chỉ là điểm xuất phát để nuôi dưỡng tri thức thực cảm.',
    cardDraft: {
      front: '脆弱性',
      reading: 'ぜいじゃくせい',
      meaning: 'Tính dễ tổn thương, lỗ hổng (hệ thống, bảo mật)',
      example: '個人の勘に頼る体制には脆弱性がある。',
      exampleMeaning: 'Cơ chế dựa vào trực giác cá nhân tiềm ẩn tính mong manh.',
      notes: 'Hán Việt: TUYẾT NHƯỢC TÍNH. Dùng cực nhiều trong IT & kinh tế N1.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-web-n1-read-6',
    level: 'N1',
    tier: 3,
    tierLabel: 'Tìm thông tin N1',
    prompt: 'Tìm thông tin N1: Trong 4 ứng viên cao học dưới đây, AI đủ điều kiện nộp đơn xin học bổng Quỹ Mirai năm nay?',
    sentences: [
      {
        ruby: 'みらい学術[がくじゅつ]財団[ざいだん]・大学院生[だいがくいんせい]奨学金[しょうがくきん]募集[ぼしゅう]要項[ようこう]。',
        vi: 'Thông báo tuyển sinh học bổng nghiên cứu sinh cao học của Quỹ học thuật Mirai.',
      },
      {
        ruby: '応募[おうぼ]資格[しかく]：①日本[にほん]国内[こくない]の大学院[だいがくいん]修士[しゅうし]・博士[はかせ]課程[かてい]に正規[せいき]生[せい]として在籍[ざいせき]する者[もの]（研究生[けんきゅうせい]・聴講生[ちょうこうせい]は除[のぞ]く）。',
        vi: 'Điều kiện: ① Đang theo học hệ chính quy Thạc sĩ/Tiến sĩ tại trường sau đại học ở Nhật (trừ nghiên cứu sinh dự bị và sinh viên dự thính).',
      },
      {
        ruby: '②今年度[こんねんど]4月[がつ]1日[ついたち]時点[じてん]で満[まん]30歳[さい]未満[みまん]であること。③指導[しどう]教員[きょういん]の推薦書[すいせんしょ]を提出[ていしゅつ]できること。',
        vi: '② Dưới 30 tuổi tròn tính đến ngày 1/4 năm học này. ③ Có thể nộp thư giới thiệu của giảng viên hướng dẫn.',
      },
      {
        ruby: '※他[た]の民間[みんかん]財団[ざいだん]から給付型[きゅうふがた]奨学金[しょうがくきん]を受給[じゅきゅう]している者[もの]は併給[へいきゅう]不可[ふか]。ただし、貸与型[たいよがた]（返済[へんさい]義務[ぎむ]あり）の奨学金[しょうがくきん]との併用[へいよう]は認[みと]める。',
        vi: '*Người đang nhận học bổng cấp không hoàn lại từ quỹ tư nhân khác không được nhận song song. Tuy nhiên, cho phép dùng đồng thời với học bổng dạng vay (có nghĩa vụ hoàn trả).',
        isEvidence: true,
        signpost: '給付型は併給不可・貸与型（返済義務あり）との併用は認める',
      },
    ],
    glossary: [
      { word: '募集要項', reading: 'ぼしゅうようこう', hv: 'MỘ TẬP YẾU HẠNG', meaning: 'thông báo điều kiện tuyển sinh', isKey: true },
      { word: '併給不可', reading: 'へいきゅうふか', hv: 'TÍNH CẤP BẤT KHẢ', meaning: 'không được nhận song song 2 học bổng', isKey: true },
      { word: '貸与型', reading: 'たいよがた', hv: 'THẢI DỮ HÌNH', meaning: 'học bổng dạng vay hoàn trả', isKey: true },
    ],
    signpostTip: 'Bẫy kinh điển của Tìm thông tin N1: đọc kỹ chữ 「ただし」 bên trong ghi chú ※ (phân biệt 給付型 cấp đứt vs 貸与型 dạng vay + từ 「未満」 nghĩa là <30, tròn 30 là loại!).',
    options: [
      'Anh A (26 tuổi, chính quy Thạc sĩ, có thư giới thiệu, đang vay học bổng dạng hoàn trả)',
      'Chị B (24 tuổi, đang là nghiên cứu sinh dự bị 研究生, có thư giới thiệu, không nhận học bổng nào)',
      'Anh C (30 tuổi tròn vào 1/4, chính quy Tiến sĩ, có thư giới thiệu, không nhận học bổng nào)',
      'Chị D (25 tuổi, chính quy Thạc sĩ, có thư giới thiệu, đang nhận học bổng cấp không hoàn lại của quỹ tư nhân khác)',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Loại theo điều kiện ①: nghiên cứu sinh dự bị (研究生は除く) không được nộp.',
      'Bẫy toán học N1: 「30歳未満」 nghĩa là DƯỚI 30 (<30), tròn 30 tuổi bị loại!',
      'Loại theo ghi chú ※: đang nhận học bổng cấp không hoàn lại (給付型) của quỹ tư nhân khác nên 併給不可.',
    ],
    explanation: 'Anh A thỏa mọi điều kiện: chính quy, <30 tuổi, có thư giới thiệu, và học bổng dạng vay (貸与型) được phép dùng song song theo ngoại lệ 「ただし」.',
    cardDraft: {
      front: '併給不可',
      reading: 'へいきゅうふか',
      meaning: 'Không được nhận song song cùng học bổng/trợ cấp khác',
      example: '他の給付型奨学金との併給不可。',
      exampleMeaning: 'Không được nhận song song với học bổng cấp không hoàn lại khác.',
      notes: 'Hán Việt: TÍNH CẤP BẤT KHẢ. Từ sống còn trong đề Tìm thông tin N1.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-web-n1-read-7',
    level: 'N1',
    tier: 3,
    tierLabel: 'Tìm thông tin N1',
    prompt: 'Tìm thông tin N1: Anh Khoa không thể tự đến Ủy ban quận nên nhờ vợ (khác hộ khẩu tạm thời trên giấy) đi lấy Giấy chứng nhận cư trú giúp. Vợ anh phải mang giấy tờ gì?',
    sentences: [
      {
        ruby: '区役所[くやくしょ]・住民票[じゅうみんひょう]の写[うつ]し交付[こうふ]手続[てつづ]きのご案内[あんない]。',
        vi: 'Hướng dẫn thủ tục cấp bản sao Giấy chứng nhận cư trú (Jūminhyō) tại Ủy ban quận.',
      },
      {
        ruby: '①本人[ほんにん]または同一[どういつ]世帯[せたい]の家族[かぞく]が申請[しんせい]する場合[ばあい]：窓口[まどぐち]に来[く]る方[かた]の本人[ほんにん]確認[かくにん]書類[しょるい]（在留[ざいりゅう]カード・運転[うんてん]免許証[めんきょしょう]等[など]）のみ。',
        vi: '① Bản thân hoặc người nhà cùng hộ khẩu đi làm: chỉ cần giấy tờ tùy thân của người đến quầy (thẻ ngoại kiều, bằng lái...).',
      },
      {
        ruby: '②別[べつ]世帯[せたい]の代理人[だいりにん]が申請[しんせい]する場合[ばあい]：代理人[だいりにん]の本人[ほんにん]確認[かくにん]書類[しょるい]に加[くわ]え、本人[ほんにん]自筆[じひつ]の委任状[いにんじょう]（署名[しょめい]または記名[きめい]押印[おういん]）が必要[ひつよう]。',
        vi: '② Người đại diện khác hộ khẩu đi làm: ngoài giấy tờ tùy thân của người đại diện, cần thêm giấy ủy quyền do chính chủ tự tay viết (ký tên hoặc ghi tên đóng dấu).',
        isEvidence: true,
        signpost: '別世帯の代理人：代理人の本人確認書類＋本人自筆の委任状',
      },
      {
        ruby: '※手数料[てすうりょう]は1通[つう]300円[えん]。マイナンバー記載[きさい]ありの住民票[じゅうみんひょう]を代理人[だいりにん]が申請[しんせい]した場合[ばあい]、窓口[まどぐち]では手渡[てわた]しできず、後日[ごじつ]本人[ほんにん]宛[あ]てに郵送[ゆうそう]（切手[きって]代[だい]別途[べっと]）となる。',
        vi: '*Lệ phí 300 yên/bản. Nếu người đại diện xin bản có ghi mã số My Number thì không giao trực tiếp tại quầy mà gửi bưu điện về cho chính chủ sau (tiền tem tính riêng).',
      },
    ],
    glossary: [
      { word: '同一世帯', reading: 'どういつせたい', hv: 'ĐỒNG NHẤT THẾ ĐẠI', meaning: 'cùng một hộ khẩu', isKey: true },
      { word: '委任状', reading: 'いにんじょう', hv: 'ỦY NHIỆM TRẠNG', meaning: 'giấy ủy quyền', isKey: true },
      { word: '交付', reading: 'こうふ', hv: 'GIAO PHÓ', meaning: 'cấp phát giấy tờ hành chính' },
    ],
    signpostTip: 'Đọc đúng bẫy quan hệ trong đề hành chính N1: dù là vợ nhưng "khác hộ khẩu" (別世帯) nên rơi vào nhánh ② (người đại diện), bắt buộc có 委任状!',
    options: [
      'Giấy tờ tùy thân của người vợ + Giấy ủy quyền do anh Khoa tự viết (và 300 yên lệ phí)',
      'Chỉ cần mang thẻ ngoại kiều của người vợ là đủ vì là vợ chồng',
      'Chỉ cần mang giấy ủy quyền của anh Khoa, không cần giấy tờ tùy thân của vợ',
      'Vợ anh không được phép nộp thay dù có giấy ủy quyền',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Mắc bẫy "vợ chồng": nhánh ① chỉ áp cho người nhà CÙNG hộ khẩu (同一世帯); khác hộ khẩu buộc theo nhánh ②.',
      'Nhánh ② yêu cầu CẢ giấy tờ tùy thân của người đại diện (代理人の本人確認書類) lẫn giấy ủy quyền.',
      'Nhánh ② cho phép người đại diện nộp thay hợp lệ khi đủ giấy tờ.',
    ],
    explanation: 'Vì khác hộ khẩu (別世帯), vợ anh rơi vào mục ② Người đại diện: cần giấy tờ tùy thân của vợ + Giấy ủy quyền anh Khoa tự viết + 300 yên lệ phí.',
    cardDraft: {
      front: '委任状',
      reading: 'いにんじょう',
      meaning: 'Giấy ủy quyền',
      example: '別世帯の代理人が申請する場合は委任状が必要だ。',
      exampleMeaning: 'Trường hợp người đại diện khác hộ khẩu đi nộp thì cần giấy ủy quyền.',
      notes: 'Hán Việt: ỦY NHIỆM TRẠNG. Thủ tục hành chính thực tế tại Nhật.',
      kind: 'Từ vựng',
    },
  },
];

export const WEB_READING_QUESTIONS: QuizQuestion[] = RAW_WEB_READINGS.map(buildWebReading);
