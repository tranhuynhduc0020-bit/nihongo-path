import { rubyToHiragana, stripRuby } from './readingRuby';
import type { QuizLevel, QuizQuestion, ReadingGlossItem, ReadingMeta, ReadingSentence } from './types';

const EXT_READ_TS = 1766000000000;

interface BaseSentence {
  ruby: string;
  vi: string;
}

interface RawExtraReadingItem {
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

function withEvidence(
  base: readonly BaseSentence[],
  marks: Record<number, string | true>,
): ReadingSentence[] {
  return base.map((s, idx) => {
    const mark = marks[idx];
    if (!mark) return { ruby: s.ruby, vi: s.vi };
    return mark === true
      ? { ruby: s.ruby, vi: s.vi, isEvidence: true }
      : { ruby: s.ruby, vi: s.vi, isEvidence: true, signpost: mark };
  });
}

function buildExtraReading(item: RawExtraReadingItem, idx: number): QuizQuestion {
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
    createdAt: EXT_READ_TS + idx,
    source: 'builtin',
  };
}

// ============================================================================
// PART 1: 10 N3 INDEPENDENT PASSAGES (240–420 Japanese chars each)
// ============================================================================

const N3_ITEMS: RawExtraReadingItem[] = [
  // N3-1: Office break room coffee maker email
  {
    id: 'q-ext-n3-read-1',
    level: 'N3',
    tier: 2,
    tierLabel: 'Trung văn N3',
    prompt: '来月から休憩室のコーヒーを飲みたい社員は、まず何をすればよいか。',
    sentences: [
      {
        ruby: '社員[しゃいん]の皆[みな]さんへ。',
        vi: 'Gửi toàn thể nhân viên.',
      },
      {
        ruby: '総務部[そうむぶ]の小林[こばやし]です。',
        vi: 'Tôi là Kobayashi thuộc phòng Hành chính tổng hợp.',
      },
      {
        ruby: '来月[らいげつ]1日[ついたち]から、3階[さんがい]休憩室[きゅうけいしつ]のコーヒーメーカーの運用[うんよう]方法[ほうほう]を変更[へんこう]します。',
        vi: 'Từ ngày 1 tháng sau, chúng tôi sẽ thay đổi cách vận hành máy pha cà phê tại phòng nghỉ tầng 3.',
      },
      {
        ruby: 'これまで豆[まめ]や紙[かみ]コップの費用[ひよう]は会社[かいしゃ]が全額[ぜんがく]負担[ふたん]していましたが、利用[りよう]する人[ひと]が増[ふ]えたため、今後[こんご]は月額[げつがく]500円[ごひゃくえん]の登録制[とうろくせい]にします。',
        vi: 'Trước nay công ty chi trả toàn bộ tiền hạt cà phê và cốc giấy, nhưng do số người dùng tăng nên từ nay sẽ chuyển sang hình thức đăng ký 500 yên mỗi tháng.',
      },
      {
        ruby: '引[ひ]き続[つづ]き利用[りよう]したい方[かた]は、今月[こんげつ]25日[にじゅうごにち]までに社内[しゃない]サイトの専用[せんよう]フォームから申[もう]し込[こ]んでください。',
        vi: 'Ai muốn tiếp tục sử dụng vui lòng đăng ký qua biểu mẫu riêng trên trang nội bộ trước ngày 25 tháng này.',
        isEvidence: true,
        signpost: '今月25日までに社内サイトの専用フォームから申し込んでください',
      },
      {
        ruby: 'なお、料金[りょうきん]は毎月末[まいつきまつ]の給料[きゅうりょう]から自動的[じどうてき]に引[ひ]き落[お]とされるため、現金[げんきん]を持[も]ってくる必要[ひつよう]はありません。',
        vi: 'Lưu ý, khoản phí sẽ được tự động khấu trừ từ lương cuối mỗi tháng nên không cần mang tiền mặt.',
      },
      {
        ruby: 'また、以前[いぜん]どおりマイカップを持参[じさん]した方[かた]も料金[りょうきん]は同[おな]じですが、最後[さいご]に使[つか]った人[ひと]が電源[でんげん]を切[き]るルールは変[か]わりませんのでご注意[ちゅうい]ください。',
        vi: 'Ngoài ra, người mang cốc cá nhân như trước đây mức phí vẫn giữ nguyên, và quy định người dùng cuối cùng tắt nguồn điện cũng không đổi nên xin lưu ý.',
      },
    ],
    glossary: [
      { word: '運用', reading: 'うんよう', hv: 'VẬN DỤNG', meaning: 'vận hành, quản lý sử dụng', isKey: true },
      { word: '負担', reading: 'ふたん', hv: 'PHỤ ĐẢM', meaning: 'gánh chịu chi phí/trách nhiệm', isKey: true },
      { word: '登録制', reading: 'とうろくせい', hv: 'ĐĂNG LỤC CHẾ', meaning: 'chế độ đăng ký thành viên', isKey: true },
      { word: '引き落とされる', reading: 'ひきおとされる', hv: 'DẪN LẠC', meaning: 'bị khấu trừ tự động' },
      { word: '持参', reading: 'じさん', hv: 'TRÌ THAM', meaning: 'tự mang theo' },
    ],
    signpostTip: 'Email thông báo thay đổi quy định N3: tìm ngay cụm 「〜たい方は、〜してください」 để bắt đúng hành động đầu tiên và hạn chót.',
    options: [
      '今月25日までに社内サイトの専用フォームから申し込む。',
      '今月25日までに総務部へ現金500円を持って行く。',
      'マイカップを用意して、無料で利用する手続きをする。',
      '来月1日に3階の休憩室で直接名前を記入する。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy sai phương thức thanh toán: câu 6 nêu rõ trừ tự động từ lương, không cần mang tiền mặt (現金を持ってくる必要はありません).',
      'Bẫy ngoại lệ giả: câu 7 nêu rõ mang cốc cá nhân mức phí vẫn giống nhau (料金は同じ), không được miễn phí.',
      'Bẫy nhầm ngày bắt đầu với hạn đăng ký: 1 tháng sau là ngày áp dụng, còn hạn đăng ký là trước ngày 25 tháng này trên trang nội bộ.',
    ],
    explanation: 'Câu 5 yêu cầu người muốn dùng tiếp phải đăng ký qua biểu mẫu trên trang nội bộ trước ngày 25 tháng này; phí sẽ tự trừ vào lương cuối tháng.',
    cardDraft: {
      front: '負担',
      reading: 'ふたん',
      meaning: 'Gánh chịu (chi phí, trách nhiệm, gánh nặng)',
      example: 'これまで費用は会社が全額負担していた。',
      exampleReading: 'これまでひようはかいしゃがぜんがくふたんしていた。',
      exampleMeaning: 'Trước nay công ty gánh chịu toàn bộ chi phí.',
      notes: 'Hán Việt: PHỤ ĐẢM. Cực hay gặp trong email nội bộ và thông báo JLPT N3–N2.',
      kind: 'Từ vựng',
    },
  },

  // N3-2: Ward disaster drill notice
  {
    id: 'q-ext-n3-read-2',
    level: 'N3',
    tier: 2,
    tierLabel: 'Trung văn N3',
    prompt: 'この防災訓練について、お知らせの内容と合っているものはどれか。',
    sentences: [
      {
        ruby: 'みなみ地区[ちく]・秋[あき]の防災[ぼうさい]訓練[くんれん]のお知[し]らせです。',
        vi: 'Thông báo buổi diễn tập phòng chống thiên tai mùa thu khu vực Minami.',
      },
      {
        ruby: '11月[じゅういちがつ]9日[ここのか]（日[にち]）午前[ごぜん]9時[くじ]から、みなみ小学校[しょうがっこう]の校庭[こうてい]で訓練[くんれん]を行[おこな]います。',
        vi: 'Buổi diễn tập diễn ra từ 9 giờ sáng Chủ nhật ngày 9 tháng 11 tại sân trường Tiểu học Minami.',
      },
      {
        ruby: '当日[とうじつ]は、消火器[しょうかき]の使[つか]い方[かた]の体験[たいけん]や、避難[ひなん]所[じょ]で配[くば]られる非常食[ひじょうしょく]の試食[ししょく]を予定[よてい]しています。',
        vi: 'Hôm đó dự kiến có phần trải nghiệm cách dùng bình chữa cháy và nếm thử lương thực dự phòng phát ở nơi lánh nạn.',
      },
      {
        ruby: '事前[じぜん]の予約[よやく]はいりませんが、運動[うんどう]しやすい靴[くつ]と飲[の]み物[もの]を各自[かくじ]でご用意[ようい]ください。',
        vi: 'Không cần đặt chỗ trước, nhưng mỗi người vui lòng tự chuẩn bị giày dễ vận động và nước uống.',
      },
      {
        ruby: '小雨[こさめ]の場合[ばあい]は体育館[たいいくかん]に場所[ばしょ]を移[うつ]して実施[じっし]しますが、大雨[おおあめ]警報[けいほう]が出[で]たときのみ中止[ちゅうし]となります。',
        vi: 'Trường hợp mưa nhỏ sẽ chuyển địa điểm vào nhà thể chất để tiến hành, chỉ hủy khi có cảnh báo mưa lớn.',
        isEvidence: true,
        signpost: '小雨の場合は体育館に場所を移して実施、大雨警報が出たときのみ中止',
      },
      {
        ruby: '体育館[たいいくかん]に入[はい]る可能性[かのうせい]もあるため、室内[しつない]用[よう]の履物[はきもの]も持[も]って来[き]ていただけると安心[あんしん]です。',
        vi: 'Vì cũng có khả năng phải vào nhà thể chất, nếu mang thêm giày đi trong nhà thì sẽ yên tâm hơn.',
        isEvidence: true,
        signpost: '室内用の履物も持って来ていただけると安心',
      },
      {
        ruby: 'あわせて、各[かく]家庭[かてい]の備蓄[びちく]水[すい]や懐中[かいちゅう]電灯[でんとう]の電池[でんち]もこの機会[きかい]に点検[てんけん]しておきましょう。',
        vi: 'Nhân dịp này, mỗi gia đình cũng hãy kiểm tra luôn nước dự trữ và pin đèn pin tại nhà nhé.',
      },
      {
        ruby: '開催[かいさい]の有無[うむ]は当日[とうじつ]午前[ごぜん]7時[しちじ]に地区[ちく]のホームページでお伝[つた]えします。',
        vi: 'Việc có tổ chức hay không sẽ được thông báo lúc 7 giờ sáng hôm đó trên trang web khu vực.',
      },
    ],
    glossary: [
      { word: '防災訓練', reading: 'ぼうさいくんれん', hv: 'PHÒNG TAI HUẤN LUYỆN', meaning: 'diễn tập phòng chống thiên tai', isKey: true },
      { word: '非常食', reading: 'ひじょうしょく', hv: 'PHI THƯỜNG THỰC', meaning: 'lương thực dự phòng khẩn cấp', isKey: true },
      { word: '各自', reading: 'かくじ', hv: 'CÁC TỰ', meaning: 'tự mỗi cá nhân' },
      { word: '実施', reading: 'じっし', hv: 'THỰC THI', meaning: 'tiến hành, tổ chức thực hiện', isKey: true },
      { word: '有無', reading: 'うむ', hv: 'HỮU VÔ', meaning: 'có hay không' },
    ],
    signpostTip: 'Thông báo sự kiện ngoài trời luôn gài bẫy thời tiết: tách rõ 2 mức 小雨 (vẫn làm trong nhà thể chất) vs 大雨警報 (mới hủy)!',
    options: [
      '小雨なら中止にならず、体育館で訓練が行われる。',
      '少しでも雨が降ったら、訓練はすべて中止になる。',
      '参加するためには、前日までにホームページから予約が必要だ。',
      '飲み物や靴はすべて小学校側が用意してくれる。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy cực đoan hóa điều kiện thời tiết: mưa nhỏ vẫn tổ chức tại nhà thể chất, chỉ hủy khi có cảnh báo mưa lớn (大雨警報が出たときのみ).',
      'Bẫy đảo ngược phủ định: câu 4 ghi rõ không cần đặt trước (事前の予約はいりません); trang web chỉ dùng để xem có tổ chức hay không.',
      'Bẫy đổi chủ thể: giày dễ vận động và nước uống do mỗi người tự chuẩn bị (各自でご用意ください).',
    ],
    explanation: 'Câu 5 ghi rõ: mưa nhỏ (小雨) sẽ chuyển vào nhà thể chất để tiếp tục diễn tập, chỉ hủy khi có cảnh báo mưa lớn.',
    cardDraft: {
      front: '実施',
      reading: 'じっし',
      meaning: 'Thực hiện, tiến hành (sự kiện, kế hoạch, khảo sát)',
      example: '小雨の場合は体育館で訓練を実施します。',
      exampleReading: 'こさめのばあいはたいいくかんでくんれんをじっしします。',
      exampleMeaning: 'Trường hợp mưa nhỏ sẽ tiến hành diễn tập trong nhà thể chất.',
      notes: 'Hán Việt: THỰC THI. Rất hay đi với 訓練を実施する / 調査を実施する.',
      kind: 'Từ vựng',
    },
  },

  // N3-3: Weekend meal-prep column
  {
    id: 'q-ext-n3-read-3',
    level: 'N3',
    tier: 2,
    tierLabel: 'Trung văn N3',
    prompt: '作り置きを無理なく続けるために、筆者がすすめている工夫は何か。',
    sentences: [
      {
        ruby: '平日[へいじつ]の夕食[ゆうしょく]づくりを楽[らく]にしようと、週末[しゅうまつ]におかずをまとめて作[つく]る「作[つく]り置[お]き」を始[はじ]めた人[ひと]は多[おお]いだろう。',
        vi: 'Chắc nhiều người đã bắt đầu thói quen "nấu sẵn trữ đồ ăn" vào cuối tuần để việc nấu bữa tối ngày thường nhẹ nhàng hơn.',
      },
      {
        ruby: '私[わたし]も最初[さいしょ]は張[は]り切[き]って、日曜日[にちようび]の午後[ごご]を丸[まる]ごと使[つか]って8品[はっぴん]も用意[ようい]していた。',
        vi: 'Ban đầu tôi cũng hăm hở dùng trọn cả buổi chiều Chủ nhật để làm tới 8 món.',
      },
      {
        ruby: 'ところが、片付[かたづ]けまで含[ふく]めると休日[きゅうじつ]なのにどっと疲[つか]れてしまい、木曜日[もくようび]ごろには同[おな]じ味[あじ]に飽[あ]きて残[のこ]すことも増[ふ]えた。',
        vi: 'Thế nhưng tính cả dọn dẹp thì dù là ngày nghỉ vẫn mệt rã rời, mà tới khoảng thứ Năm lại chán ngấy cùng một vị nên bỏ thừa nhiều hơn.',
      },
      {
        ruby: 'そこで今[いま]は、完成[かんせい]した料理[りょうり]を並[なら]べるのをやめ、野菜[やさい]を切[き]ってゆでておく、肉[にく]に下味[したあじ]だけつけておくといった準備[じゅんび]を2[に]、3[さん]種類[しゅるい]だけ行[おこな]うことにした。',
        vi: 'Vì thế hiện tại tôi bỏ việc bày biện món nấu sẵn hoàn chỉnh, mà chỉ làm 2–3 kiểu sơ chế như cắt luộc sẵn rau hoặc ướp gia vị nền cho thịt.',
        isEvidence: true,
        signpost: 'そこで今は〜2、3種類だけ行うことにした',
      },
      {
        ruby: 'これなら作業[さぎょう]は30分[さんじゅっぷん]ほどで終[お]わり、平日[へいじつ]はその日[ひ]の気分[きぶん]で焼[や]いたり汁物[しるもの]に入[い]れたりして味[あじ]を変[か]えられる。',
        vi: 'Làm vậy thì công đoạn chỉ mất chừng 30 phút, còn ngày thường tùy tâm trạng hôm đó có thể đem nướng hay thả vào canh để đổi vị.',
        isEvidence: true,
        signpost: 'その日の気分で〜味を変えられる',
      },
      {
        ruby: '完璧[かんぺき]を目指[めざ]して気合[きあい]を入[い]れすぎるより、少[すこ]し手[て]を抜[ぬ]ける形[かたち]のほうが結果的[けっかてき]に長続[ながつづ]きする。',
        vi: 'Thay vì cố quá sức để đạt sự hoàn hảo, một cách làm cho phép thả lỏng chút ít cuối cùng lại bền bỉ hơn.',
      },
    ],
    glossary: [
      { word: '作り置き', reading: 'つくりおき', hv: 'TÁC TRÍ', meaning: 'nấu sẵn trữ dùng dần', isKey: true },
      { word: '下味', reading: 'したあじ', hv: 'HẠ VỊ', meaning: 'ướp gia vị sơ trước khi nấu', isKey: true },
      { word: '汁物', reading: 'しるもの', hv: 'TRẤP VẬT', meaning: 'món canh, súp' },
      { word: '手を抜ける', reading: 'てをぬける', hv: 'THỦ BẠT', meaning: 'có thể làm gọn bớt, giảm bớt cầu kỳ' },
      { word: '長続き', reading: 'ながつづき', hv: 'TRƯỜNG TỤC', meaning: 'duy trì lâu dài', isKey: true },
    ],
    signpostTip: 'Nhịp kể trải nghiệm N3 rất rõ: thất bại cũ (最初は〜ところが) → giải pháp mới sau 「そこで今は」!',
    options: [
      '完成品を増やさず、食材の下準備を数種類だけ済ませておくこと。',
      '日曜日の午後をすべて使い、1週間分の完成料理を8品作ること。',
      '平日の気分に合わせず、毎日同じ味付けの料理を食べ続けること。',
      '週末の作り置きを完全にやめ、毎日外食で済ませること。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy nhầm quá khứ với hiện tại: làm 8 món cả chiều Chủ nhật là cách làm CŨ khiến tác giả mệt và bỏ dở (最初は〜ところが).',
      'Bẫy đảo ngược: lợi ích của cách mới là đổi được vị tùy tâm trạng từng ngày (その日の気分で味を変えられる).',
      'Bẫy suy diễn ngoài bài: tác giả không bỏ hẳn việc chuẩn bị cuối tuần và không hề nhắc đến ăn ngoài.',
    ],
    explanation: 'Sau 「そこで今は」, tác giả kể đã chuyển sang chỉ sơ chế 2–3 loại nguyên liệu (luộc rau, ướp thịt) để làm gọn trong 30 phút và dễ đổi vị ngày thường.',
    cardDraft: {
      front: '長続き',
      reading: 'ながつづき',
      meaning: 'Duy trì được lâu dài, bền bỉ',
      example: '無理のない工夫のほうが結果的に長続きする。',
      exampleReading: 'むりのないくふうのほうがけっかてきにながつづきする。',
      exampleMeaning: 'Cách làm nhẹ nhàng không quá sức rốt cuộc lại duy trì được lâu hơn.',
      notes: 'Hán Việt: TRƯỜNG TỤC. Rất hay đi trong cụm 長続きする / 長続きしない.',
      kind: 'Từ vựng',
    },
  },

  // N3-4: Station bicycle parking renovation notice
  {
    id: 'q-ext-n3-read-4',
    level: 'N3',
    tier: 2,
    tierLabel: 'Trung văn N3',
    prompt: '今、北口駐輪場の定期契約をしている人が、工事期間中に仮設駐輪場を使う場合、どうすればよいか。',
    sentences: [
      {
        ruby: 'あおば駅[えき]・北口[きたぐち]駐輪場[ちゅうりんじょう]をご利用[りよう]の皆[みな]様[さま]へ。',
        vi: 'Kính gửi quý khách sử dụng bãi gửi xe đạp cửa Bắc ga Aoba.',
      },
      {
        ruby: '屋根[やね]の修理[しゅうり]と照明[しょうめい]の取[と]り替[か]え工事[こうじ]のため、5月[ごがつ]12日[じゅうににち]から6月[ろくがつ]20日[はつか]まで当[とう]駐輪場[ちゅうりんじょう]を閉鎖[へいさ]いたします。',
        vi: 'Do thi công sửa mái và thay hệ thống đèn, bãi gửi xe sẽ đóng cửa từ 12/5 đến 20/6.',
      },
      {
        ruby: '工事[こうじ]期間[きかん]中[ちゅう]は、北口[きたぐち]から東[ひがし]へ徒歩[とほ]3分[さんぷん]の空[あ]き地[ち]に仮設[かせつ]駐輪場[ちゅうりんじょう]を設[もう]けます。',
        vi: 'Trong thời gian thi công, chúng tôi bố trí bãi gửi xe tạm tại khu đất trống cách cửa Bắc 3 phút đi bộ về phía Đông.',
      },
      {
        ruby: '現在[げんざい]の定期[ていき]契約者[けいやくしゃ]は、新[あら]たな手続[てつづ]きなしでそのまま仮設[かせつ]駐輪場[ちゅうりんじょう]を利用[りよう]できますので、自転車[じてんしゃ]に貼[は]ってあるシールははがさずにお使[つか]いください。',
        vi: 'Người đang có hợp đồng tháng hiện tại có thể dùng luôn bãi tạm mà không cần làm thủ tục mới, nên xin đừng bóc tem đang dán trên xe đạp.',
        isEvidence: true,
        signpost: '新たな手続きなしでそのまま利用〜シールははがさずにお使いください',
      },
      {
        ruby: 'ただし、1日[いちにち]ごとの一時[いちじ]利用[りよう]は仮設[かせつ]駐輪場[ちゅうりんじょう]では扱[あつか]いませんので、南口[みなみぐち]駐輪場[ちゅうりんじょう]へお回[まわ]りください。',
        vi: 'Tuy nhiên, bãi tạm không nhận gửi lẻ theo ngày nên quý khách vui lòng vòng sang bãi cửa Nam.',
      },
      {
        ruby: 'なお、5月[ごがつ]11日[じゅういちにち]の午後[ごご]9時[くじ]までに北口[きたぐち]から自転車[じてんしゃ]を移動[いどう]していただけない場合[ばあい]、管理[かんり]事務所[じむしょ]で保管[ほかん]いたします。',
        vi: 'Lưu ý, nếu quý khách không di chuyển xe khỏi cửa Bắc trước 9 giờ tối ngày 11/5, văn phòng quản lý sẽ đưa về kho bảo quản.',
        isEvidence: true,
        signpost: '5月11日の午後9時までに北口から自転車を移動',
      },
    ],
    glossary: [
      { word: '閉鎖', reading: 'へいさ', hv: 'BẾ TỎA', meaning: 'đóng cửa tạm thời/ngừng hoạt động', isKey: true },
      { word: '仮設', reading: 'かせつ', hv: 'GIẢ THIẾT', meaning: 'lắp dựng tạm thời', isKey: true },
      { word: '定期契約', reading: 'ていきけいやく', hv: 'ĐỊNH KỲ KHẾ ƯỚC', meaning: 'hợp đồng định kỳ (theo tháng/quý)', isKey: true },
      { word: '一時利用', reading: 'いちじりよう', hv: 'NHẤT THỜI LỢI DỤNG', meaning: 'sử dụng lẻ từng lượt/ngày' },
      { word: '保管', reading: 'ほかん', hv: 'BẢO QUẢN', meaning: 'cất giữ, bảo quản' },
    ],
    signpostTip: 'Đọc kỹ đối tượng câu hỏi hỏi AI (定期契約をしている人 — người có vé tháng) để tránh nhầm sang quy định của người gửi lẻ (一時利用)!',
    options: [
      '今のシールを貼ったまま、手続きなしで仮設駐輪場を使える。',
      '管理事務所で新しいシールをもらい、契約をやり直す必要がある。',
      '工事期間中は仮設駐輪場が使えないため、南口駐輪場へ回る。',
      '5月12日の朝まで北口駐輪場に自転車を置いたままにしてよい。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy đảo ngược điều kiện: câu 4 ghi rõ không cần thủ tục mới và giữ nguyên tem cũ (新たな手続きなしで〜シールははがさずに).',
      'Bẫy nhầm đối tượng: sang cửa Nam chỉ áp cho khách gửi lẻ theo ngày (一時利用), không phải người có hợp đồng tháng.',
      'Bẫy sai hạn chót: câu 6 yêu cầu di chuyển xe trước 9 giờ tối ngày 11/5 (5月11日の午後9時まで), không phải sáng 12/5.',
    ],
    explanation: 'Câu 4 nêu rõ người đang có hợp đồng tháng (定期契約者) dùng thẳng bãi tạm mà không cần làm thủ tục mới và giữ nguyên tem dán trên xe.',
    cardDraft: {
      front: '閉鎖',
      reading: 'へいさ',
      meaning: 'Đóng cửa, phong tỏa (cơ sở, đường, bãi xe)',
      example: '工事のため来月まで駐輪場を閉鎖いたします。',
      exampleReading: 'こうじのためらいげつまでちゅうりんじょうをへいさいたします。',
      exampleMeaning: 'Do thi công nên chúng tôi tạm đóng cửa bãi gửi xe đến tháng sau.',
      notes: 'Hán Việt: BẾ TỎA. Rất hay xuất hiện trên biển thông báo ở ga và khu dân cư Nhật.',
      kind: 'Từ vựng',
    },
  },

  // N3-5: Asking questions effectively at work
  {
    id: 'q-ext-n3-read-5',
    level: 'N3',
    tier: 2,
    tierLabel: 'Trung văn N3',
    prompt: '質問するときに自分の考えを先に添えることには、どんな良さがあると筆者は述べているか。',
    sentences: [
      {
        ruby: '新[あたら]しい職場[しょくば]に入[はい]ったばかりのころは、分[わ]からないことがあっても先輩[せんぱい]に質問[しつもん]するのをためらいがちだ。',
        vi: 'Khi mới vào nơi làm việc mới, dù có điều không hiểu ta vẫn thường ngần ngại hỏi tiền bối.',
      },
      {
        ruby: 'だが、そのまま抱[かか]え込[こ]んでミスを大[おお]きくするより、早[はや]めに尋[たず]ねたほうが結果的[けっかてき]に相手[あいて]の負担[ふたん]も軽[かる]くなる。',
        vi: 'Tuy nhiên, thay vì ôm một mình để sai sót phình to, hỏi sớm rốt cuộc còn giúp giảm gánh nặng cho đối phương.',
      },
      {
        ruby: 'その際[さい]、「これはどうすればいいですか」と丸投[まるな]げにするのではなく、「自分[じぶん]はこう進[すす]めようと思[おも]っていますが、合[あ]っていますか」と仮[かり]の案[あん]を添[そ]えるのが効果的[こうかてき]だ。',
        vi: 'Lúc đó, thay vì phó mặc bằng câu "Cái này làm sao ạ?", việc kèm theo một phương án giả định như "Em định làm theo hướng này, liệu có ổn không ạ?" rất hiệu quả.',
      },
      {
        ruby: 'そうすると、教[おし]える側[がわ]もどこまで理解[りかい]していて、どの部分[ぶぶん]でつまずいているのかが一目[ひとめ]で把握[はあく]できる。',
        vi: 'Làm vậy, phía người chỉ dạy cũng nắm bắt được ngay bạn đã hiểu tới đâu và đang vướng ở khâu nào.',
        isEvidence: true,
        signpost: 'どこまで理解していて、どの部分でつまずいているのかが一目で把握できる',
      },
      {
        ruby: '結果[けっか]として、一[いち]から長々[ながなが]と説明[せつめい]する手間[てま]が省[はぶ]け、短時間[たんじかん]で的確[てきかく]な助言[じょげん]をもらいやすくなるのである。',
        vi: 'Kết quả là tiết kiệm được công sức giải thích dài dòng từ đầu và bạn cũng dễ nhận lời khuyên trúng đích trong thời gian ngắn.',
        isEvidence: true,
        signpost: '短時間で的確な助言をもらいやすくなる',
      },
      {
        ruby: '仮[かり]の案[あん]が間違[まちが]っていても構[かま]わない。自分[じぶん]なりに考[かんが]えた跡[あと]を見[み]せることが、信頼[しんらい]を築[きず]く第一歩[だいいっぽ]になる。',
        vi: 'Phương án giả định có sai cũng chẳng sao. Việc cho thấy dấu vết mình đã tự suy nghĩ chính là bước đầu xây dựng sự tin cậy.',
      },
    ],
    glossary: [
      { word: 'ためらいがち', reading: 'ためらいがち', hv: '-', meaning: 'hay chần chừ, hay ngần ngại' },
      { word: '丸投げ', reading: 'まるなげ', hv: 'HOÀN ĐẦU', meaning: 'đẩy trọn gói/phó mặc cho người khác', isKey: true },
      { word: '把握', reading: 'はあく', hv: 'BẢ ÁC', meaning: 'nắm bắt rõ ràng', isKey: true },
      { word: '手間', reading: 'てま', hv: 'THỦ GIAN', meaning: 'công sức, thời gian bỏ ra', isKey: true },
      { word: '的確', reading: 'てきかく', hv: 'ĐÍCH XÁC', meaning: 'chính xác, trúng đích' },
    ],
    signpostTip: 'Tìm từ nối chỉ hệ quả 「そうすると〜」「結果として〜」 ngay sau khi tác giả đề xuất giải pháp (仮の案を添える)!',
    options: [
      '相手がつまずいている点をすぐつかめ、短い時間で適切な助言をもらいやすくなること。',
      '仮の案が必ず正解になるため、先輩に説明してもらう必要がなくなること。',
      '先輩が一からすべて丁寧に説明してくれるので、質問の時間が長くなること。',
      '自分の考えを言わずに済むため、仕事で失敗する心配が完全になくなること。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy trái câu 6: tác giả nói phương án giả định có sai cũng không sao (間違っていても構わない), không phải luôn đúng.',
      'Bẫy đảo ngược câu 5: mục đích là BỚT công giải thích dài dòng từ đầu (一から長々と説明する手間が省け), không phải kéo dài thời gian.',
      'Bẫy đảo ngược chủ đề: bài khuyên NÓI kèm suy nghĩ của mình, không phải im lặng giấu ý kiến.',
    ],
    explanation: 'Câu 4–5 giải thích: khi kèm phương án giả định, người hướng dẫn nhìn ra ngay chỗ vướng để đỡ giải thích từ đầu và cho lời khuyên trúng đích nhanh hơn.',
    cardDraft: {
      front: '把握',
      reading: 'はあく',
      meaning: 'Nắm bắt rõ (tình hình, vấn đề, nội dung)',
      example: 'どこでつまずいているのかを一目で把握できる。',
      exampleReading: 'どこでつまずいているのかをひとめではあくできる。',
      exampleMeaning: 'Có thể nắm bắt ngay trong nháy mắt xem đang vướng ở đâu.',
      notes: 'Hán Việt: BẢ ÁC. Từ công sở cốt lõi N3–N2: 状況を把握する.',
      kind: 'Từ vựng',
    },
  },

  // N3-6: Moderate ambient noise & focus
  {
    id: 'q-ext-n3-read-6',
    level: 'N3',
    tier: 2,
    tierLabel: 'Trung văn N3',
    prompt: '静かすぎる場所より適度な音のあるカフェのほうが集中できる理由として、筆者が挙げていることは何か。',
    sentences: [
      {
        ruby: '勉強[べんきょう]や執筆[しっぴつ]をするときは、音[おと]のない静[しず]かな部屋[へや]が一番[いちばん]だと思[おも]っていた。',
        vi: 'Tôi từng nghĩ khi học bài hay viết lách thì căn phòng yên ắng không tiếng động là tốt nhất.',
      },
      {
        ruby: 'しかし実際[じっさい]に自宅[じたく]で机[つくえ]に向[む]かうと、時計[とけい]の針[はり]の音[おと]や外[そと]を走[はし]る車[くるま]の気配[けはい]など、わずかな物音[ものおと]がかえって気[き]になって集中[しゅうちゅう]が途切[とぎ]れることがある。',
        vi: 'Thế nhưng khi thực sự ngồi vào bàn ở nhà, đôi khi những tiếng động nhỏ xíu như kim đồng hồ hay tiếng xe chạy ngoài đường lại khiến tôi bận tâm và đứt mạch tập trung.',
        isEvidence: true,
        signpost: 'わずかな物音がかえって気になって集中が途切れる',
      },
      {
        ruby: 'それに比[くら]べて、ほどよい音量[おんりょう]の音楽[おんがく]や周囲[しゅうい]の会話[かいわ]が流[なが]れるカフェでは、細[こま]かい雑音[ざつおん]が背景[はいけい]に溶[と]け込[こ]み、作業[さぎょう]に入[はい]り込[こ]みやすい。',
        vi: 'So với đó, ở quán cà phê có nhạc âm lượng vừa phải và tiếng trò chuyện xung quanh, các tạp âm vụn vặt hòa tan vào nền nên rất dễ nhập tâm vào việc.',
        isEvidence: true,
        signpost: '細かい雑音が背景に溶け込み、作業に入り込みやすい',
      },
      {
        ruby: 'もちろん、隣[となり]の席[せき]で誰[だれ]かが大声[おおごえ]で通話[つうわ]していれば別[べつ]だが、意味[いみ]の追[お]えない穏[おだ]やかなざわめきは頭[あたま]の働[はたら]きを邪魔[じゃま]しにくい。',
        vi: 'Dĩ nhiên nếu bàn bên có ai gọi điện oang oang thì lại khác, nhưng tiếng rì rầm êm dịu không rõ nội dung rất ít cản trở hoạt động của đầu óc.',
      },
      {
        ruby: '音[おと]を完全[かんぜん]に消[け]すことばかりを求[もと]めるのではなく、自分[じぶん]にとって心地[ここち]よい環境[かんきょう]音[おん]を見[み]つけておくのも、仕事[しごと]を進[すす]める一[ひと]つの知恵[ちえ]だろう。',
        vi: 'Thay vì chỉ chăm chăm triệt tiêu hoàn toàn âm thanh, tìm sẵn một loại âm nền dễ chịu với bản thân cũng là một mẹo hay để đẩy nhanh công việc.',
      },
    ],
    glossary: [
      { word: '気配', reading: 'けはい', hv: 'KHÍ PHỐI', meaning: 'dấu hiệu, hơi hướng, tiếng động thoáng qua' },
      { word: '途切れる', reading: 'とぎれる', hv: 'ĐỒ THIẾT', meaning: 'bị ngắt quãng, đứt mạch', isKey: true },
      { word: '溶け込み', reading: 'とけこみ', hv: 'DUNG NHẬP', meaning: 'hòa tan, hòa lẫn vào', isKey: true },
      { word: 'ざわめき', reading: 'ざわめき', hv: '-', meaning: 'tiếng xôn xao, rì rầm xung quanh', isKey: true },
      { word: '環境音', reading: 'かんきょうおん', hv: 'HOÀN CẢNH ÂM', meaning: 'âm thanh môi trường/âm nền' },
    ],
    signpostTip: 'Chú ý cặp đối chiếu 「しかし〜かえって気になる」 vs 「それに比べて〜背景に溶け込み」 để nắm chính xác cơ chế tác giả nêu.',
    options: [
      '細かな物音が背景の音に紛れて気になりにくくなるから。',
      '周囲の人の会話の内容を聞きながら考えたほうが発想が広がるから。',
      'カフェでは隣で大声の通話があっても全く影響を受けないから。',
      '自宅の机よりカフェの椅子のほうが体への負担が少ないから。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy đảo ngược chi tiết câu 4: tiếng rì rầm dễ chịu là loại KHÔNG theo dõi được nội dung (意味の追えない穏やかなざわめき), không phải nghe lỏm hội thoại.',
      'Bẫy bỏ qua câu nhượng bộ 「もちろん〜ば別だが」: tác giả công nhận nếu bàn bên nói chuyện điện thoại quá to thì vẫn bị ảnh hưởng.',
      'Bẫy thông tin ngoài bài: bài không hề so sánh bàn ghế hay tư thế ngồi.',
    ],
    explanation: 'Câu 2–3 chỉ rõ: ở nơi quá tĩnh lặng, tiếng động nhỏ dễ gây xao nhãng, còn ở quán cà phê có âm nền vừa phải, tạp âm nhỏ hòa lẫn vào nền giúp dễ nhập tâm hơn.',
    cardDraft: {
      front: '途切れる',
      reading: 'とぎれる',
      meaning: 'Bị gián đoạn, ngắt quãng, đứt mạch',
      example: 'わずかな物音で集中が途切れることがある。',
      exampleReading: 'わずかなものおとでしゅうちゅうがとぎれることがある。',
      exampleMeaning: 'Đôi khi chỉ một tiếng động nhỏ cũng làm đứt mạch tập trung.',
      notes: 'Hán Việt: ĐỒ THIẾT. Hay dùng trong 会話が途切れる / 集中が途切れる.',
      kind: 'Từ vựng',
    },
  },

  // N3-7: Business email switching factory tour to online due to typhoon
  {
    id: 'q-ext-n3-read-7',
    level: 'N3',
    tier: 2,
    tierLabel: 'Trung văn N3',
    prompt: 'このメールを受け取った森田さんは、明日の午前中までに何を連絡すればよいか。',
    sentences: [
      {
        ruby: '株式会社[かぶしきがいしゃ]さくら工業[こうぎょう]・森田[もりた]様[さま]。',
        vi: 'Kính gửi anh/chị Morita, Công ty Cổ phần Công nghiệp Sakura.',
      },
      {
        ruby: 'いつも大変[たいへん]お世話[せわ]になっております。みどり製作所[せいさくじょ]の佐藤[さとう]です。',
        vi: 'Cảm ơn anh/chị đã luôn quan tâm hỗ trợ. Tôi là Sato thuộc Xưởng chế tạo Midori.',
      },
      {
        ruby: '明後日[あさって]18日[じゅうはちにち]（木[もく]）に予定[よてい]しておりました工場[こうじょう]見学[けんがく]の件[けん]でご連絡[れんらく]いたしました。',
        vi: 'Tôi viết thư này liên hệ về buổi tham quan nhà máy dự kiến vào ngày kia, thứ Năm ngày 18.',
      },
      {
        ruby: '大型[おおがた]の台風[たいふう]が接近[せっきん]しており、当日[とうじつ]は新幹線[しんかんせん]の運休[うんきゅう]や大幅[おおはば]な遅[おく]れが見込[みこ]まれております。',
        vi: 'Một cơn bão lớn đang tiến gần và dự kiến hôm đó tàu Shinkansen sẽ ngừng chạy hoặc trễ giờ nghiêm trọng.',
      },
      {
        ruby: '森田[もりた]様[さま]の安全[あんぜん]を第一[だいいち]に考[かんが]え、18日[じゅうはちにち]の現地[げんち]見学[けんがく]は中止[ちゅうし]とし、同[おな]じ時間帯[じかんたい]にオンラインで製造[せいぞう]ラインをご案内[あんない]する形[かたち]に変更[へんこう]させていただけないでしょうか。',
        vi: 'Đặt sự an toàn của anh/chị Morita lên hàng đầu, chúng tôi xin phép hủy tham quan trực tiếp ngày 18 và đổi sang hướng dẫn dây chuyền sản xuất trực tuyến vào đúng khung giờ đó được không ạ?',
        isEvidence: true,
        signpost: 'オンラインでご案内する形に変更させていただけないでしょうか',
      },
      {
        ruby: 'もし直接[ちょくせつ]ご覧[らん]になりたい場合[ばあい]は、来週[らいしゅう]25日[にじゅうごにち]（木[もく]）または26日[にじゅうろくにち]（金[きん]）へ延期[えんき]することも可能[かのう]です。',
        vi: 'Nếu anh/chị muốn trực tiếp tới xem thì cũng có thể hoãn sang thứ Năm 25 hoặc thứ Sáu 26 tuần sau.',
        isEvidence: true,
        signpost: '来週25日または26日へ延期することも可能',
      },
      {
        ruby: '大変[たいへん]恐縮[きょうしゅく]ですが、オンライン開催[かいさい]と日程[にってい]延期[えんき]のどちらをご希望[きぼう]か、明日[あした]の午前中[ごぜんちゅう]までにお返事[へんじ]いただけますと幸[さいわ]いです。',
        vi: 'Rất mong anh/chị thông cảm, xin vui lòng phản hồi trước trưa mai xem anh/chị chọn tổ chức online hay hoãn lịch sang tuần sau.',
        isEvidence: true,
        signpost: 'オンライン開催と日程延期のどちらをご希望か、明日の午前中までにお返事',
      },
    ],
    glossary: [
      { word: '運休', reading: 'うんきゅう', hv: 'VẬN HƯU', meaning: 'ngừng vận hành (tàu/xe)', isKey: true },
      { word: '見込まれて', reading: 'みこまれて', hv: 'KIẾN NHẬP', meaning: 'được dự đoán, dự kiến' },
      { word: '製造ライン', reading: 'せいぞうらいん', hv: 'CHẾ TẠO', meaning: 'dây chuyền sản xuất' },
      { word: '延期', reading: 'えんき', hv: 'DIÊN KỲ', meaning: 'hoãn sang ngày khác', isKey: true },
      { word: '恐縮', reading: 'きょうしゅく', hv: 'KHỦNG SÚC', meaning: 'lấy làm ngại/xin lỗi (kính ngữ thương mại)', isKey: true },
    ],
    signpostTip: 'Trong email thương mại N3, yêu cầu trả lời luôn nằm ở đoạn kết sau 「大変恐縮ですが〜お返事いただけますと幸いです」.',
    options: [
      '18日にオンラインで行うか、来週に延期するかの希望。',
      '18日に新幹線を使って工場へ来られるかどうかの予定。',
      '今月中に見学を完全に中止したいという返事。',
      'オンライン会議用の新しいソフトをいつ購入するかの連絡。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy bỏ qua quyết định ở câu 5: lịch tham quan trực tiếp ngày 18 đã đề nghị hủy vì bão, chỉ còn chọn online ngày 18 hoặc dời sang 25–26.',
      'Bẫy cực đoan hóa: không hề có phương án hủy bỏ hoàn toàn trong tháng này.',
      'Bẫy thông tin ngoài bài: email không nhắc đến việc mua phần mềm họp trực tuyến.',
    ],
    explanation: 'Câu cuối đề nghị Morita phản hồi trước trưa mai xem chọn phương án tổ chức online vào ngày 18 hay dời lịch tham quan trực tiếp sang tuần sau (25 hoặc 26).',
    cardDraft: {
      front: '延期',
      reading: 'えんき',
      meaning: 'Hoãn lịch sang thời điểm sau',
      example: '台風のため工場見学を来週へ延期することも可能です。',
      exampleReading: 'たいふうのためこうじょうけんがくをらいしゅうへえんきすることもかのうです。',
      exampleMeaning: 'Do bão nên cũng có thể hoãn buổi tham quan nhà máy sang tuần sau.',
      notes: 'Hán Việt: DIÊN KỲ. Phân biệt với 中止 (hủy luôn).',
      kind: 'Từ vựng',
    },
  },

  // N3-8: Taking fewer photos on trips
  {
    id: 'q-ext-n3-read-8',
    level: 'N3',
    tier: 2,
    tierLabel: 'Trung văn N3',
    prompt: '旅先で撮る写真の枚数を減らしたことで、筆者にどのような変化があったか。',
    sentences: [
      {
        ruby: '以前[いぜん]の私[わたし]は、旅行[りょこう]に出[で]かけると景色[けしき]や料理[りょうり]を片[かた]っ端[ぱし]からスマートフォンで撮[と]っていた。',
        vi: 'Trước đây, mỗi lần đi du lịch tôi thường lấy điện thoại chụp tuốt từ phong cảnh đến món ăn.',
      },
      {
        ruby: 'ところが帰宅[きたく]して写真[しゃしん]を見返[みかえ]しても、何百枚[なんびゃくまい]も並[なら]んでいる割[わり]に、その場[ば]の風[かぜ]の匂[にお]いや空気[くうき]まではあまり思[おも]い出[だ]せなかった。',
        vi: 'Thế nhưng khi về nhà xem lại ảnh, dù có hàng trăm tấm xếp hàng dài, tôi lại chẳng nhớ nổi mùi gió hay bầu không khí nơi đó.',
      },
      {
        ruby: '画面[がめん]越[ご]しに「うまく撮[と]れる角度[かくど]」ばかり探[さが]していて、肝心[かんじん]の風景[ふうけい]を自分[じぶん]の目[め]でじっくり味[あじ]わっていなかったのだと思[おも]う。',
        vi: 'Tôi nghĩ là do mình cứ mải tìm "góc chụp đẹp" qua màn hình mà không thực sự ngắm nghía phong cảnh cốt lõi bằng chính mắt mình.',
      },
      {
        ruby: 'そこで先月[せんげつ]の旅[たび]では、「一[ひと]つの場所[ばしょ]につき3枚[さんまい]まで」と自分[じぶん]なりの決[き]まりを作[つく]ってみた。',
        vi: 'Vì thế trong chuyến đi tháng trước, tôi thử tự đặt quy tắc "mỗi địa điểm chụp tối đa 3 tấm".',
      },
      {
        ruby: 'すると自然[しぜん]にスマホをポケットにしまう時間[じかん]が増[ふ]え、建物[たてもの]の細[こま]かな装飾[そうしょく]や地元[じもと]の人[ひと]の会話[かいわ]に目[め]や耳[みみ]を向[む]ける余裕[よゆう]が生[う]まれた。',
        vi: 'Thế rồi thời gian cất điện thoại vào túi tăng lên tự nhiên, tạo ra sự thong thả để hướng mắt và tai tới hoa văn nhỏ của công trình hay tiếng trò chuyện của người địa phương.',
        isEvidence: true,
        signpost: 'すると〜建物の細かな装飾や地元の人の会話に目や耳を向ける余裕が生まれた',
      },
      {
        ruby: '残[のこ]った写真[しゃしん]は少[すく]ないが、一枚[いちまい]を見[み]るだけでそのとき感[かん]じた温度[おんど]まで鮮明[せんめい]によみがえるようになった。',
        vi: 'Số ảnh giữ lại tuy ít nhưng chỉ cần nhìn một tấm thôi là cả hơi ấm cảm nhận lúc đó cũng sống lại rõ mồn một.',
        isEvidence: true,
        signpost: '一枚を見るだけでそのとき感じた温度まで鮮明によみがえる',
      },
    ],
    glossary: [
      { word: '片っ端から', reading: 'かたっぱしから', hv: 'PHIẾN ĐOAN', meaning: 'lần lượt hết cái này đến cái khác không chừa' },
      { word: '肝心', reading: 'かんじん', hv: 'CAN TÂM', meaning: 'cốt lõi, quan trọng nhất', isKey: true },
      { word: '装飾', reading: 'そうしょく', hv: 'TRANG SỨC', meaning: 'hoa văn trang trí' },
      { word: '余裕', reading: 'よゆう', hv: 'DƯ DỤ', meaning: 'sự dư dả, thong thả', isKey: true },
      { word: '鮮明', reading: 'せんめい', hv: 'TIÊN MINH', meaning: 'rõ nét, sống động', isKey: true },
    ],
    signpostTip: 'Đọc từ nối chuyển biến 「そこで〜すると〜ようになった」: mọi thay đổi tích cực đều tụ về hai câu cuối.',
    options: [
      '周囲をじっくり観察する余裕ができ、少ない写真でも記憶がはっきり残るようになった。',
      'カメラの技術が上がり、どの場所でも構図のよい写真が撮れるようになった。',
      '写真を一切撮らなくなったため、旅の思い出を後から見返せなくなった。',
      '地元の人に声をかけられることが減り、一人で静かに移動できるようになった。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy suy diễn ngoài bài: bài không nói kỹ thuật chụp ảnh tăng lên mà nói về trải nghiệm quan sát trực tiếp.',
      'Bẫy cực đoan hóa: tác giả giới hạn 3 tấm/địa điểm (3枚まで), không phải không chụp tấm nào; hơn nữa ký ức còn sống động hơn.',
      'Bẫy bóp méo chi tiết: tác giả để ý nghe tiếng trò chuyện của người dân địa phương, không phải né tránh giao tiếp.',
    ],
    explanation: 'Sau 「すると」, tác giả có thêm sự thong thả quan sát chi tiết xung quanh và dù ít ảnh nhưng ký ức cảm giác lúc ấy lại hiện về rõ nét hơn hẳn.',
    cardDraft: {
      front: '鮮明',
      reading: 'せんめい',
      meaning: 'Rõ nét, sống động (ký ức, hình ảnh)',
      example: '一枚の写真を見るだけで旅の記憶が鮮明によみがえる。',
      exampleReading: 'いちまいのしゃしんをみるだけでたびのきおくがせんめいによみがえる。',
      exampleMeaning: 'Chỉ nhìn một tấm ảnh là ký ức chuyến đi sống lại rõ nét.',
      notes: 'Hán Việt: TIÊN MINH. Cụm hay gặp: 鮮明に覚えている / 鮮明によみがえる.',
      kind: 'Từ vựng',
    },
  },

  // N3-9: Community rental garden plot notice
  {
    id: 'q-ext-n3-read-9',
    level: 'N3',
    tier: 2,
    tierLabel: 'Trung văn N3',
    prompt: 'この市民農園の応募や利用のルールについて、正しいものはどれか。',
    sentences: [
      {
        ruby: 'さくら市[し]・市民[しみん]農園[のうえん]の新規[しんき]利用者[りようしゃ]を募集[ぼしゅう]します。',
        vi: 'Thành phố Sakura tuyển người đăng ký mới sử dụng vườn rau cộng đồng.',
      },
      {
        ruby: '対象[たいしょう]は市内[しない]在住[ざいじゅう]の方[かた]で、利用[りよう]期間[きかん]は4月[しがつ]から翌年[よくねん]3月[さんがつ]までの1年間[いちねんかん]（使用料[しようりょう]は年間[ねんかん]6000円[ろくせんえん]）です。',
        vi: 'Đối tượng là cư dân sinh sống trong thành phố, thời hạn sử dụng 1 năm từ tháng 4 đến hết tháng 3 năm sau (phí 6.000 yên/năm).',
      },
      {
        ruby: '1区画[ひとくかく]およそ15[じゅうご]平方[へいほう]メートルあり、野菜[やさい]や草花[くさばな]を自由[じゆう]に育[そだ]てられますが、収穫[しゅうかく]した作物[さくもつ]を販売[はんばい]することは禁止[きんし]しています。',
        vi: 'Mỗi ô rộng khoảng 15 mét vuông, có thể tự do trồng rau hoặc hoa cỏ nhưng nghiêm cấm bán nông sản thu hoạch được.',
      },
      {
        ruby: 'くわやじょうろなどの基本[きほん]的[てき]な農具[のうぐ]は倉庫[そうこ]から無料[むりょう]で借[か]りられますが、種[たね]や苗[なえ]、肥料[ひりょう]は各自[かくじ]でご用意[ようい]ください。',
        vi: 'Nông cụ cơ bản như cuốc hay bình tưới có thể mượn miễn phí từ nhà kho, nhưng hạt giống, cây con và phân bón mỗi người tự chuẩn bị.',
        isEvidence: true,
        signpost: '基本的な農具は無料で借りられるが、種や苗、肥料は各自でご用意',
      },
      {
        ruby: '募集[ぼしゅう]数[すう]は20区画[にじゅっくかく]で、希望者[きぼうしゃ]が多[おお]い場合[ばあい]は先着順[せんちゃくじゅん]ではなく抽選[ちゅうせん]で決定[けってい]します。',
        vi: 'Số lượng tuyển là 20 ô; nếu nhiều người đăng ký sẽ chọn bằng hình thức bốc thăm chứ không theo thứ tự đến trước.',
        isEvidence: true,
        signpost: '先着順ではなく抽選で決定',
      },
      {
        ruby: '応募[おうぼ]は市役所[しやくしょ]の窓口[まどぐち]または郵送[ゆうそう]にて、2月[にがつ]20日[はつか]必着[ひっちゃく]で受[う]け付[つ]けています。',
        vi: 'Nhận hồ sơ tại quầy Tòa thị chính hoặc qua bưu điện, yêu cầu đến nơi chậm nhất ngày 20 tháng 2.',
      },
    ],
    glossary: [
      { word: '在住', reading: 'ざいじゅう', hv: 'TẠI TRÚ', meaning: 'đang cư trú tại', isKey: true },
      { word: '区画', reading: 'くかく', hv: 'KHU HOẠCH', meaning: 'ô đất, phân khu' },
      { word: '農具', reading: 'のうぐ', hv: 'NÔNG CỤ', meaning: 'dụng cụ làm vườn/nông cụ' },
      { word: '抽選', reading: 'ちゅうせん', hv: 'TRỪU TUYỂN', meaning: 'bốc thăm chọn ngẫu nhiên', isKey: true },
      { word: '必着', reading: 'ひっちゃく', hv: 'TẤT TRỨ', meaning: 'phải đến tay/nơi nhận chậm nhất vào ngày', isKey: true },
    ],
    signpostTip: 'Đề thông báo tuyển dụng N3 cực hay gài 2 cặp đối lập: 無料 vs 各自用意 và 先着順 (ai tới trước) vs 抽選 (bốc thăm)!',
    options: [
      '応募者が20区画を超えたときは、申し込んだ順ではなく抽選で選ばれる。',
      '種や苗だけでなく、肥料も農園の倉庫から無料で借りられる。',
      'さくら市の外に住んでいても、市内で働いていれば応募できる。',
      '育てた野菜が多すぎた場合は、近所の人に安く販売してもよい。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy ghép sai danh sách câu 4: chỉ nông cụ cơ bản (cuốc, bình tưới) được mượn miễn phí; hạt giống, cây con, phân bón tự túc.',
      'Bẫy nới rộng đối tượng: câu 2 chỉ ghi đối tượng là người cư trú trong thành phố (市内在住の方), không có điều khoản người làm việc ngoài thành phố.',
      'Bẫy trái quy định cấm: câu 3 cấm rõ việc bán nông sản thu hoạch (販売することは禁止).',
    ],
    explanation: 'Câu 5 nêu rõ nếu số người đăng ký vượt 20 ô sẽ quyết định bằng bốc thăm (抽選) chứ không phải theo thứ tự nộp trước (先着順ではなく).',
    cardDraft: {
      front: '抽選',
      reading: 'ちゅうせん',
      meaning: 'Bốc thăm chọn ngẫu nhiên',
      example: '希望者が多い場合は先着順ではなく抽選で決定します。',
      exampleReading: 'きぼうしゃがおおいばあいはせんちゃくじゅんではなくちゅうせんでけっていします。',
      exampleMeaning: 'Nếu nhiều người đăng ký sẽ quyết định bằng bốc thăm chứ không theo thứ tự nộp trước.',
      notes: 'Hán Việt: TRỪU TUYỂN. Cặp đối lập siêu hay thi Đọc hiểu: 先着順 (đến trước được trước) vs 抽選 (bốc thăm).',
      kind: 'Từ vựng',
    },
  },

  // N3-10: The 5-minute rule for building habits
  {
    id: 'q-ext-n3-read-10',
    level: 'N3',
    tier: 2,
    tierLabel: 'Trung văn N3',
    prompt: '筆者が新しい習慣を身につけるために「5分ルール」をすすめている一番の理由は何か。',
    sentences: [
      {
        ruby: '語学[ごがく]の勉強[べんきょう]や運動[うんどう]など、新[あたら]しい習慣[しゅうかん]を始[はじ]めても三日坊主[みっかぼうず]で終[お]わってしまうことは珍[めずら]しくない。',
        vi: 'Dù bắt đầu thói quen mới như học ngoại ngữ hay tập thể dục, chuyện bỏ dở chỉ sau ba ngày không hề hiếm.',
      },
      {
        ruby: '続[つづ]かない原因[げんいん]の多[おお]くは、意志[いし]の弱[よわ]さよりも「毎日[まいにち]1時間[いちじかん]やる」といった高[たか]すぎる目標[もくひょう]にある。',
        vi: 'Phần lớn nguyên nhân không duy trì được không nằm ở ý chí yếu mà ở mục tiêu quá cao như "mỗi ngày học 1 tiếng".',
      },
      {
        ruby: '仕事[しごと]で疲[つか]れて帰[かえ]った夜[よる]に1時間[いちじかん]の確保[かくほ]は重荷[おもに]になり、一度[いちど]休[やす]むとそのままやる気[き]がしぼんでしまうからだ。',
        vi: 'Bởi những tối đi làm về mệt, việc dành ra 1 tiếng trở thành gánh nặng, hễ nghỉ một hôm là động lực xẹp xuống luôn.',
      },
      {
        ruby: 'そこで試[ため]してほしいのが、最初[さいしょ]の1[いっ]か月[げつ]は「1日[いちにち]5分[ごふん]だけ」と決[き]める方法[ほうほう]である。',
        vi: 'Vì thế điều tôi muốn bạn thử là cách đặt ra trong tháng đầu tiên "mỗi ngày chỉ 5 phút thôi".',
      },
      {
        ruby: '5分[ごふん]ならどんなに忙[いそが]しい日[ひ]でも取[と]り掛[か]かるハードルが低[ひく]く、いざ机[つくえ]に向[む]かってしまえば不思議[ふしぎ]と15分[じゅうごふん]、20分[にじゅっぷん]と続[つづ]くことも多[おお]い。',
        vi: 'Nếu chỉ 5 phút thì dù ngày bận đến đâu rào cản để bắt tay vào cũng thấp, mà một khi đã ngồi vào bàn rồi thì kỳ lạ là thường kéo dài thêm 15 hay 20 phút.',
        isEvidence: true,
        signpost: '取り掛かるハードルが低く、いざ机に向かってしまえば続くことも多い',
      },
      {
        ruby: '大切[たいせつ]なのは初[はじ]めから量[りょう]をこなすことではなく、毎日[まいにち]手[て]を付[つ]ける流[なが]れを途切[とぎ]れさせないことなのである。',
        vi: 'Điều quan trọng không phải cày số lượng ngay từ đầu, mà là giữ không để đứt mạch chạm tay vào việc mỗi ngày.',
        isEvidence: true,
        signpost: '毎日手を付ける流れを途切れさせないこと',
      },
    ],
    glossary: [
      { word: '三日坊主', reading: 'みっかぼうず', hv: 'TAM NHẬT PHƯỜNG CHỦ', meaning: 'cả thèm chóng chán, bỏ dở sau vài ngày', isKey: true },
      { word: '重荷', reading: 'おもに', hv: 'TRỌNG HÀ', meaning: 'gánh nặng tâm lý/vật lý', isKey: true },
      { word: '取り掛かる', reading: 'とりかかる', hv: 'THỦ QUẢI', meaning: 'bắt tay vào làm', isKey: true },
      { word: 'こなす', reading: 'こなす', hv: '-', meaning: 'hoàn thành khối lượng công việc' },
      { word: '途切れさせない', reading: 'とぎれさせない', hv: 'ĐỒ THIẾT', meaning: 'không để bị ngắt quãng' },
    ],
    signpostTip: 'Gặp câu kết công thức 「大切なのはAではなく、Bことなのである」 ở cuối bài — vế B chính là lý do cốt lõi tác giả nhấn mạnh!',
    options: [
      '始める心理的な負担を下げ、毎日続ける流れを保ちやすくするため。',
      '5分以上勉強すると集中力が落ちて逆効果になるため。',
      '意志の弱い人は1か月たっても5分以上は絶対に続けられないため。',
      '忙しい日は休んでも問題ないという安心感を作るため。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy trái câu 5: tác giả nói một khi đã ngồi vào bàn thường tự nhiên học tiếp 15–20 phút, không hề nói quá 5 phút là phản tác dụng.',
      'Bẫy mâu thuẫn câu 2 & 5: tác giả bác bỏ việc đổ lỗi do ý chí yếu và cho thấy 5 phút chỉ là bước khởi động tháng đầu.',
      'Bẫy đảo ngược câu 3 & 6: mục tiêu là giữ mạch đều đặn mỗi ngày không nghỉ đứt quãng, chứ không phải tạo cớ nghỉ.',
    ],
    explanation: 'Câu 5–6 nêu rõ: quy tắc 5 phút hạ thấp rào cản bắt tay vào làm trong những ngày bận rộn, giúp duy trì mạch đều đặn mỗi ngày không bị đứt quãng.',
    cardDraft: {
      front: '取り掛かる',
      reading: 'とりかかる',
      meaning: 'Bắt tay vào làm (công việc, dự án, học tập)',
      example: '5分なら忙しい日でも取り掛かるハードルが低い。',
      exampleReading: 'ごふんならいそがしいひでもとりかかるはーどるがひくい。',
      exampleMeaning: 'Nếu chỉ 5 phút thì dù ngày bận rào cản để bắt tay vào cũng thấp.',
      notes: 'Động từ ghép 〜掛かる (bắt đầu chạm vào làm) cực hữu ích cho N3–N2.',
      kind: 'Từ vựng',
    },
  },
];

// ============================================================================
// PART 2: 8 REAL JLPT N2 CHOUBUN PASSAGES × 2 QUESTIONS = 16 Qs (700–950 chars)
// ============================================================================

// --- N2 CHOUBUN 1: Regional Coworking & Local Bridge Coordinators ---
const N2_CB1_SENTS: readonly BaseSentence[] = [
  {
    ruby: '近年[きんねん]、地方[ちほう]の自治体[じちたい]や商店街[しょうてんがい]が、空[あ]き家[や]や古民家[こみんか]を改装[かいそう]してコワーキングスペースを開設[かいせつ]する事例[じれい]が全国[ぜんこく]で増[ふ]えている。',
    vi: 'Những năm gần đây, các trường hợp chính quyền địa phương và khu phố thương mại cải tạo nhà bỏ trống hay nhà cổ để mở không gian làm việc chung đang tăng lên trên toàn quốc.',
  },
  {
    ruby: '都市部[としぶ]の企業[きぎょう]に勤[つと]めながら自然[しぜん]豊[ゆた]かな土地[とち]で働[はたら]くワーケーションの広[ひろ]がりを受[う]け、関係[かんけい]人口[じんこう]を増[ふ]やす切[き]り札[ふだ]として期待[きたい]されたからだ。',
    vi: 'Đó là bởi trước làn sóng làm việc kết hợp nghỉ dưỡng tại các vùng giàu thiên nhiên của nhân viên đô thị, mô hình này được kỳ vọng là quân bài chủ lực giúp tăng số người gắn kết với địa phương.',
  },
  {
    ruby: '実際[じっさい]、高速[こうそく]回線[かいせん]や個室[こしつ]ブースを整[ととの]えた施設[しせつ]は開業[かいぎょう]直後[ちょくご]こそ話題[わだい]を集[あつ]め、多[おお]くの視察[しさつ]客[きゃく]や利用者[りようしゃ]が訪[おとず]れる。\n\n',
    vi: 'Thực tế, những cơ sở trang bị đường truyền tốc độ cao và buồng làm việc riêng ngay khi mới khai trương thu hút rất nhiều sự chú ý cùng khách tham quan và người sử dụng.',
  },
  {
    ruby: 'ところが、1年[いちねん]ほど経[た]つと平日[へいじつ]の机[つくえ]が空[あ]いたままになり、維持[いじ]費[ひ]の負担[ふたん]に悩[なや]む拠点[きょてん]も少[すく]なくない。',
    vi: 'Thế nhưng, chỉ sau khoảng một năm, không ít cơ sở rơi vào cảnh bàn làm việc ngày thường bỏ trống và chật vật với chi phí duy trì.',
  },
  {
    ruby: '失敗[しっぱい]の背景[はいけい]を探[さぐ]ると、立派[りっぱ]な設備[せつび]さえ用意[ようい]すれば都会[とかい]から人[ひと]が継続[けいぞく]的[てき]に来[き]てくれるという見込[みこ]みの甘[あま]さが浮[う]かび上[あ]がる。',
    vi: 'Tìm hiểu nguyên nhân thất bại, điều nổi lên là sự lạc quan thái quá rằng cứ dựng cơ sở vật chất khang trang thì người từ thành phố sẽ quay lại đều đặn.',
  },
  {
    ruby: '初[はじ]めての土地[とち]を訪[おとず]れた利用者[りようしゃ]は、仕事[しごと]を終[お]えたあと誰[だれ]とどこで過[す]ごせばよいのか分[わ]からず、結局[けっきょく]パソコンに向[む]かって泊[と]まるだけの「いつもと変[か]わらない出張[しゅっちょう]」で終[お]わってしまうのである。',
    vi: 'Người dùng lần đầu đến vùng đất mới không biết sau giờ làm nên gặp ai và sinh hoạt ở đâu, rốt cuộc chỉ ngồi trước máy tính rồi ngủ lại — kết thúc như một chuyến công tác chẳng khác thường ngày.',
  },
  {
    ruby: '場所[ばしょ]の珍[めずら]しさだけでは、二度[にど]、三度[さんど]と足[あし]を運[はこ]ぶ動機[どうき]になりにくい。\n\n',
    vi: 'Chỉ riêng sự mới lạ của địa điểm rất khó trở thành động lực để họ quay lại lần hai, lần ba.',
  },
  {
    ruby: '一方[いっぽう]で、リピーターを着実[ちゃくじつ]に増[ふ]やしている地域[ちいき]には共通[きょうつう]点[てん]がある。',
    vi: 'Mặt khác, những địa phương tăng được lượng khách quay lại một cách bền vững đều có một điểm chung.',
  },
  {
    ruby: 'それは、設備[せつび]の管理[かんり]だけでなく、外[そと]から来[き]た働[はたら]き手[て]と地元[じもと]の住民[じゅうみん]や事業者[じぎょうしゃ]を緩[ゆる]やかにつなぐ案内[あんない]役[やく]を置[お]いていることだ。',
    vi: 'Đó là ngoài việc quản lý cơ sở, họ bố trí một người điều phối đóng vai trò kết nối nhẹ nhàng giữa người làm việc từ bên ngoài với cư dân và doanh nghiệp địa phương.',
  },
  {
    ruby: 'たとえば長野県[ながのけん]のある町[まち]では、常駐[じょうちゅう]の担当[たんとう]者[しゃ]が利用者[りようしゃ]の専門[せんもん]分野[ぶんや]をさりげなく聞[き]き出[だ]し、農産物[のうさんぶつ]の販路[はんろ]に悩[なや]む農家[のうか]や商店街[しょうてんがい]の若手[わかて]との交流[こうりゅう]会[かい]を企画[きかく]している。',
    vi: 'Chẳng hạn tại một thị trấn ở tỉnh Nagano, nhân viên thường trực khéo léo hỏi thăm lĩnh vực chuyên môn của khách đến làm việc, rồi tổ chức buổi giao lưu với nông dân đang băn khoăn đầu ra nông sản hoặc thanh niên khu phố thương mại.',
  },
  {
    ruby: 'そうした偶然[ぐうぜん]の対話[たいわ]から商品[しょうひん]パッケージの相談[そうだん]や共同[きょうどう]企画[きかく]が生[う]まれ、利用者[りようしゃ]に「またあの人[ひと]たちに会[あ]いに行[い]こう」という愛着[あいちゃく]が育[そだ]っていく。\n\n',
    vi: 'Từ những cuộc trò chuyện tình cờ ấy nảy sinh các buổi tư vấn bao bì sản phẩm hay dự án chung, nuôi dưỡng trong lòng người đến làm việc sự gắn bó muốn "quay lại gặp những con người ấy lần nữa".',
  },
  {
    ruby: '地方[ちほう]のコワーキング拠点[きょてん]に求[もと]められているのは、都会[とかい]のオフィスをそのまま移[うつ]したような快適[かいてき]さだけではない。',
    vi: 'Điều mà các không gian làm việc chung ở địa phương cần không chỉ là sự tiện nghi như bê nguyên văn phòng thành thị về.',
  },
  {
    ruby: '人[ひと]と人[ひと]が出会[であ]い、互[たが]いの課題[かだい]や知恵[ちえ]を交換[こうかん]できる関係[かんけい]づくりにこそ、地域[ちいき]を内[うち]側[がわ]から元気[げんき]にする力[ちから]が宿[やど]っている。',
    vi: 'Chính ở việc kiến tạo những mối quan hệ nơi con người gặp gỡ và trao đổi vấn đề cũng như trí tuệ cho nhau mới ẩn chứa sức mạnh vực dậy địa phương từ bên trong.',
  },
  {
    ruby: '箱[はこ]を整[ととの]える段階[だんかい]から、関係[かんけい]を編[あ]む人[ひと]を育[そだ]てる段階[だんかい]へと視点[してん]を移[うつ]す時期[じき]に来[き]ている。',
    vi: 'Đã đến lúc chuyển góc nhìn từ giai đoạn xây dựng "cái vỏ cơ sở" sang giai đoạn bồi dưỡng những con người dệt nên mối kết nối.',
  },
];

// --- N2 CHOUBUN 2: Convenience-Store Food Loss & AI Demand Forecasting ---
const N2_CB2_SENTS: readonly BaseSentence[] = [
  {
    ruby: 'コンビニエンスストアの弁当[べんとう]やおにぎり、総菜[そうざい]といった日配[にっぱい]食品[しょくひん]の廃棄[はいき]を減[へ]らすため、大手[おおて]各社[かくしゃ]はAI[エーアイ]による需要[じゅよう]予測[よそく]の導入[どうにゅう]を進[すす]めている。',
    vi: 'Để giảm lượng bỏ đi của các thực phẩm giao hằng ngày như cơm hộp, cơm nắm và đồ ăn chế biến sẵn tại cửa hàng tiện lợi, các chuỗi lớn đang đẩy mạnh áp dụng dự báo nhu cầu bằng AI.',
  },
  {
    ruby: '過去[かこ]の販売[はんばい]実績[じっせき]に気温[きおん]や降水[こうすい]確率[かくりつ]、近隣[きんりん]のイベント情報[じょうほう]を組[く]み合[あ]わせ、商品[しょうひん]ごとの適正[てきせい]な発注[はっちゅう]数[すう]を弾[はじ]き出[だ]す仕組[しく]みだ。',
    vi: 'Đây là cơ chế kết hợp dữ liệu bán hàng quá khứ với nhiệt độ, xác suất mưa và thông tin sự kiện lân cận để tính ra số lượng đặt hàng hợp lý cho từng mặt hàng.',
  },
  {
    ruby: 'さらに消費[しょうひ]期限[きげん]が近[ちか]づいた商品[しょうひん]にポイント還元[かんげん]や値引[ねび]きシールを貼[は]る取組[とりく]みも広[ひろ]がり、現場[げんば]の負担[ふたん]と廃棄[はいき]量[りょう]は確[たし]かに減少[げんしょう]傾向[けいこう]にある。',
    vi: 'Hơn nữa, cách làm hoàn điểm hoặc dán tem giảm giá cho sản phẩm sắp hết hạn cũng lan rộng, khiến gánh nặng cửa hàng và lượng đồ bỏ đi quả thật đang có xu hướng giảm.',
  },
  {
    ruby: 'かつては店長[てんちょう]の勘[かん]に頼[たよ]っていた発注[はっちゅう]作業[さぎょう]が自動化[じどうか]され、経験[けいけん]の浅[あさ]いスタッフでも一定[いってい]の精度[せいど]を保[たも]てるようになった意義[いぎ]は大[おお]きい。\n\n',
    vi: 'Việc đặt hàng vốn trước đây dựa vào cảm tính cửa hàng trưởng nay được tự động hóa, giúp ngay cả nhân viên ít kinh nghiệm vẫn giữ được độ chính xác nhất định — đó là bước tiến lớn.',
  },
  {
    ruby: 'それでも食品[しょくひん]ロスが思[おも]うようにゼロへ近[ちか]づかないのは、予測[よそく]の精度[せいど]だけの問題[もんだい]ではない。',
    vi: 'Dẫu vậy, việc lượng thực phẩm lãng phí chưa tiến gần về không như kỳ vọng không chỉ là vấn đề độ chính xác của dự báo.',
  },
  {
    ruby: '店舗[てんぽ]側[がわ]には「棚[たな]が空[から]になって売[う]り逃[のが]すくらいなら、少[すこ]し多[おお]めに並[なら]べておきたい」という機会[きかい]損失[そんしつ]への恐[おそ]れが根強[ねづよ]く残[のこ]っている。',
    vi: 'Ở phía cửa hàng vẫn bám rễ sâu nỗi lo mất cơ hội bán hàng theo kiểu "thà bày dư chút ít còn hơn để kệ trống rồi bỏ lỡ khách mua".',
  },
  {
    ruby: '実際[じっさい]、深夜[しんや]に立[た]ち寄[よ]った客[きゃく]が欲[ほ]しい弁当[べんとう]を見[み]つけられないと、次[つぎ]から別[べつ]の店[みせ]へ流[なが]れてしまうという現実[げんじつ]があるからだ。',
    vi: 'Thực tế, nếu khách ghé lúc nửa đêm không thấy hộp cơm mình muốn, họ có thể chuyển sang cửa hàng khác từ lần sau.',
  },
  {
    ruby: 'つまり、「いつでも何[なん]でも全[ぜん]種類[しゅるい]そろっているのが当[あ]たり前[まえ]」という便利[べんり]さの基準[きじゅん]自体[じたい]が、過剰[かじょう]な仕入[しい]れを後押[あとお]ししているのである。\n\n',
    vi: 'Nói cách khác, chính tiêu chuẩn tiện lợi coi việc "lúc nào cũng đủ trọn mọi mặt hàng là đương nhiên" đang tiếp tay cho việc nhập hàng dư thừa.',
  },
  {
    ruby: '最近[さいきん]では、夜[よる]の遅[おそ]い時間帯[じかんたい]は棚[たな]の品数[しなかず]を意図[いと]的[てき]に絞[しぼ]り、冷凍[れいとう]食品[しょくひん]や日持[ひも]ちのするパンを中心[ちゅうしん]に補[おぎな]う運営[うんえい]を試[こころ]みる店[みせ]も現[あらわ]れた。',
    vi: 'Gần đây cũng đã xuất hiện những cửa hàng thử nghiệm cách vận hành chủ động thu gọn số món trên kệ vào khung giờ khuya và bổ sung bằng thực phẩm đông lạnh hoặc bánh mì bảo quản được lâu.',
  },
  {
    ruby: 'また、客[きゃく]が棚[たな]の奥[おく]から新[あたら]しい商品[しょうひん]を取[と]り出[だ]すのではなく、すぐ食[た]べる分[ぶん]は手前[てまえ]から買[か]う「てまえどり」の呼[よ]びかけも定着[ていちゃく]しつつある。',
    vi: 'Bên cạnh đó, lời kêu gọi "lấy từ phía trước" — mua hộp ở hàng ngoài khi ăn ngay thay vì với sâu vào trong tìm hộp mới nhất — cũng dần đi vào thói quen.',
  },
  {
    ruby: '実際[じっさい]、売[う]り場[ば]に分[わ]かりやすい案内[あんない]を掲示[けいじ]したところ、期限[きげん]の近[ちか]いおにぎりから売[う]れる割合[わりあい]が着実[ちゃくじつ]に増[ふ]えたという報告[ほうこく]もある。',
    vi: 'Thực tế cũng có báo cáo cho thấy khi đặt bảng hướng dẫn dễ hiểu ngay tại quầy, tỷ lệ khách chọn mua cơm nắm gần hạn trước đã tăng lên đều đặn.',
  },
  {
    ruby: 'これらは一見[いっけん]地味[じみ]な工夫[くふう]だが、店[みせ]と消費者[しょうひしゃ]の双方[そうほう]が歩[あゆ]み寄[よ]って初[はじ]めて意味[いみ]を持[も]つ。\n\n',
    vi: 'Những cách làm này thoạt nhìn có vẻ giản dị, nhưng chỉ khi cả cửa hàng lẫn người tiêu dùng cùng xích lại gần nhau mới thực sự phát huy ý nghĩa.',
  },
  {
    ruby: '技術[ぎじゅつ]によって発注[はっちゅう]を最適[さいてき]化[か]する努力[どりょく]は今後[こんご]も欠[か]かせない。',
    vi: 'Nỗ lực tối ưu hóa đặt hàng nhờ công nghệ chắc chắn vẫn không thể thiếu trong thời gian tới.',
  },
  {
    ruby: 'しかし、私[わたし]たち消費者[しょうひしゃ]の側[がわ]も、夜中[よなか]に棚[たな]が少[すこ]し空[あ]いていても「無駄[むだ]を減[へ]らしている証拠[しょうこ]だ」と受[う]け止[と]める意識[いしき]の転換[てんかん]が求[もと]められている。',
    vi: 'Tuy nhiên, về phía người tiêu dùng chúng ta cũng cần sự chuyển đổi nhận thức: dù nửa đêm kệ có hơi thưa hàng vẫn đón nhận đó là "bằng chứng của việc giảm lãng phí".',
  },
  {
    ruby: '快適[かいてき]な暮[く]らしと環境[かんきょう]への配慮[はいりょ]を両立[りょうりつ]させる鍵[かぎ]は、システムの中[なか]だけでなく、日常[にちじょう]の買[か]い物[もの]の選[えら]び方[かた]にもあるのだ。',
    vi: 'Chìa khóa dung hòa cuộc sống tiện nghi với sự quan tâm đến môi trường không chỉ nằm trong hệ thống phần mềm, mà còn nằm ở cách lựa chọn khi mua sắm hằng ngày của mỗi người.',
  },
];

// --- N2 CHOUBUN 3: Intergenerational Two-Way Mentoring in Small Factories ---
const N2_CB3_SENTS: readonly BaseSentence[] = [
  {
    ruby: '日本[にほん]の製造[せいぞう]業[ぎょう]を支[ささ]えてきた中小[ちゅうしょう]の町工場[まちこうば]では、熟練[じゅくれん]技能[ぎのう]者[しゃ]の高齢[こうれい]化[か]と若手[わかて]の定着[ていちゃく]不足[ぶそく]が深刻[しんこく]な課題[かだい]となっている。',
    vi: 'Tại các xưởng cơ khí nhỏ và vừa vốn nâng đỡ ngành sản xuất Nhật Bản, tình trạng già hóa thợ lành nghề và thiếu nhân lực trẻ gắn bó lâu dài đang là bài toán nghiêm trọng.',
  },
  {
    ruby: 'かつての現場[げんば]では「技[わざ]は背中[せなか]を見[み]て盗[ぬす]め」という言葉[ことば]に象徴[しょうちょう]されるように、丁寧[ていねい]な説明[せつめい]よりも長年[ながねん]の経験[けいけん]で体[からだ]に染[し]み込[こ]ませる育成[いくせい]が主流[しゅりゅう]だった。',
    vi: 'Ở hiện trường trước đây, như biểu tượng qua câu "hãy nhìn lưng thầy mà học lỏm tay nghề", cách đào tạo rèn bằng kinh nghiệm lâu năm cho ngấm vào thân thể được xem là chủ đạo hơn là giải thích cặn kẽ.',
  },
  {
    ruby: 'しかし、デジタル機器[きき]や効率[こうりつ]的[てき]な学習[がくしゅう]に慣[な]れた現在[げんざい]の若手[わかて]にとって、理由[りゆう]を語[かた]られないまま作業[さぎょう]を繰[く]り返[かえ]す環境[かんきょう]は納得[なっとく]しづらく、早期[そうき]離職[りしょく]の一因[いちいん]になっていた。',
    vi: 'Thế nhưng, với lớp trẻ hiện nay vốn quen thiết bị số và cách học hiệu quả, môi trường phải lặp đi lặp lại thao tác mà không được giải thích lý do rất khó thuyết phục, trở thành một nguyên nhân khiến họ nghỉ việc sớm.',
  },
  {
    ruby: 'せっかく採用[さいよう]しても数年[すうねん]で辞[や]められてしまえば、教[おし]える側[がわ]の気力[きりょく]も削[けず]られ、現場[げんば]の空気[くうき]はますます閉鎖[へいさ]的[てき]になりがちだ。\n\n',
    vi: 'Mất công tuyển dụng mà vài năm lại nghỉ việc thì ngay cả nhiệt huyết của người chỉ dạy cũng bị bào mòn, khiến bầu không khí tại xưởng ngày càng khép kín hơn.',
  },
  {
    ruby: 'こうした世代[せだい]間[かん]の溝[みぞ]を埋[う]めようと、近年[きんねん]一部[いちぶ]の工場[こうじょう]が取[と]り入[い]れているのが、ベテランと若手[わかて]が組[く]んで互[たが]いに教[おし]え合[あ]う双方向[そうほうこう]のメンタリング制度[せいど]だ。',
    vi: 'Nhằm lấp đầy khoảng cách thế hệ ấy, gần đây một số nhà máy đã đưa vào chế độ kèm cặp hai chiều, nơi thợ kỳ cựu và nhân viên trẻ ghép cặp để dạy lẫn nhau.',
  },
  {
    ruby: 'ベテランが金属[きんぞく]加工[かこう]の微調整[びちょうせい]や異常[いじょう]音[おん]の聞[き]き分[わ]け方[かた]を伝授[でんじゅ]する一方[いっぽう]で、若手[わかて]はタブレット端末[たんまつ]の操作[そうさ]や作業[さぎょう]手順[てじゅん]の動画[どうが]編集[へんしゅう]、在庫[ざいこ]データの整理[せいり]を教[おし]える役[やく]を担[にな]う。',
    vi: 'Trong khi thợ lão luyện truyền đạt cách tinh chỉnh gia công kim loại hay phân biệt tiếng máy bất thường, nhân viên trẻ đảm nhận vai trò hướng dẫn thao tác máy tính bảng, biên tập video quy trình và sắp xếp dữ liệu tồn kho.',
  },
  {
    ruby: '最初[さいしょ]は「新入[しんにゅう]社員[しゃいん]に教[おし]わるのは気恥[きは]ずかしい」と戸惑[とまど]っていた60代[ろくじゅうだい]の職人[しょくにん]も、デジタルツールの便利[べんり]さを実感[じっかん]するうちに表情[ひょうじょう]が変[か]わったという。\n\n',
    vi: 'Ngay cả người thợ ngoài 60 tuổi ban đầu lúng túng nghĩ "được nhân viên mới chỉ bảo thật ngại", nghe nói khi tự cảm nhận sự tiện lợi của công cụ số cũng thay đổi hẳn sắc mặt.',
  },
  {
    ruby: '注目[ちゅうもく]すべきは、この「教[おし]え合[あ]う対等[たいとう]な関係[かんけい]」がベテラン側[がわ]の意識[いしき]にも好影響[こうえいきょう]をもたらした点[てん]である。',
    vi: 'Điều đáng chú ý là chính "mối quan hệ bình đẳng cùng dạy nhau" này lại tạo tác động tích cực lên cả nhận thức của phía thợ kỳ cựu.',
  },
  {
    ruby: '自分[じぶん]も新[あたら]しいことを学[まな]ぶ立場[たちば]に立[た]つことで、分[わ]からない人間[にんげん]がどこで詰[つ]まるのかを身[み]をもって思[おも]い出[だ]し、若手[わかて]への説明[せつめい]が自然[しぜん]と具体[ぐたい]的[てき]になったのだ。',
    vi: 'Khi tự đặt mình vào vị thế người học điều mới, họ trực tiếp nhớ lại người chưa biết thường vướng ở đâu, nhờ đó cách giải thích cho lớp trẻ tự nhiên trở nên cụ thể hơn.',
  },
  {
    ruby: 'さらに、若手[わかて]が撮影[さつえい]した映像[えいぞう]を一緒[いっしょ]に見返[みかえ]す過程[かてい]で、ベテラン自身[じしん]が無意識[むいしき]に行[おこな]っていた手元[てもと]の工夫[くふう]が言葉[ことば]になり、工場[こうじょう]全体[ぜんたい]の共有[きょうゆう]財産[ざいさん]へと変[か]わっていった。\n\n',
    vi: 'Hơn nữa, trong quá trình cùng xem lại video do nhân viên trẻ quay, những mẹo xử lý bằng tay mà chính người thợ làm theo phản xạ cũng được diễn đạt thành lời và trở thành tài sản chung của toàn xưởng.',
  },
  {
    ruby: '技術[ぎじゅつ]の継承[けいしょう]というと、上[うえ]の世代[せだい]から下[した]の世代[せだい]へ一方向[いっぽうこう]に手渡[てわた]す姿[すがた]を想像[そうぞう]しがちだ。',
    vi: 'Nói tới kế thừa kỹ thuật, người ta hay hình dung cảnh thế hệ trên trao một chiều xuống thế hệ dưới.',
  },
  {
    ruby: 'しかし、教[おし]える側[がわ]が一方[いっぽう]的[てき]に正解[せいかい]を持[も]つ関係[かんけい]だけでは、新[あたら]しい発想[はっそう]や改善[かいぜん]の芽[め]は育[そだ]ちにくい。',
    vi: 'Tuy nhiên, nếu chỉ giữ mối quan hệ trong đó phía người dạy nắm độc quyền đáp án đúng, những ý tưởng mới và mầm mống cải tiến sẽ khó nảy nở.',
  },
  {
    ruby: 'だが、時代[じだい]とともに現場[げんば]の道具[どうぐ]が変[か]わる今[いま]、互[たが]いの強[つよ]みを尊敬[そんけい]し合[あ]いながら学[まな]び直[なお]す仕組[しく]みこそが、ものづくりの灯[ひ]を次[つぎ]へつなぐ現実[げんじつ]的[てき]な道筋[みちすじ]と言[い]えるだろう。',
    vi: 'Thế nhưng khi công cụ tại xưởng thay đổi theo thời đại như ngày nay, chính cơ chế tôn trọng thế mạnh của nhau và cùng học lại mới là con đường thực tế để nối tiếp ngọn lửa nghề chế tác.',
  },
];

// --- N2 CHOUBUN 4: Public Libraries Reimagined as Community Third Places ---
const N2_CB4_SENTS: readonly BaseSentence[] = [
  {
    ruby: '公共[こうきょう]図書館[としょかん]といえば、かつては私語[しご]厳禁[げんきん]で、静[しず]かに本[ほん]を借[か]りたり調[しら]べ物[もの]をしたりする施設[しせつ]という印象[いんしょう]が強[つよ]かった。',
    vi: 'Nhắc tới thư viện công cộng, trước đây ấn tượng rất mạnh là nơi cấm nói chuyện riêng, chỉ yên lặng mượn sách hoặc tra cứu tài liệu.',
  },
  {
    ruby: 'しかし近年[きんねん]、人口[じんこう]減少[げんしょう]や地域[ちいき]コミュニティの希薄[きはく]化[か]を背景[はいけい]に、図書館[としょかん]を家庭[かてい]でも職場[しょくば]でもない第[だい]三[さん]の居場所[いばしょ]として設計[せっけい]し直[なお]す自治体[じちたい]が増[ふ]えている。',
    vi: 'Tuy nhiên những năm gần đây, trước bối cảnh dân số giảm và gắn kết cộng đồng phai nhạt, ngày càng nhiều địa phương thiết kế lại thư viện thành "chốn thứ ba" nằm ngoài gia đình và công sở.',
  },
  {
    ruby: '館内[かんない]にカフェコーナーを併設[へいせつ]したり、中高生[ちゅうこうせい]が話[はな]し合[あ]いながら勉強[べんきょう]できる空間[くうかん]や、親子[おやこ]で声[こえ]を出[だ]して絵本[えほん]を読[よ]める一角[いっかく]を設[もう]けたりする試[こころ]みはその代表[だいひょう]例[れい]である。\n\n',
    vi: 'Những nỗ lực như bố trí thêm góc cà phê trong tòa nhà, không gian cho học sinh trung học vừa thảo luận vừa học, hay góc cha mẹ đọc to sách tranh cho con là các ví dụ tiêu biểu.',
  },
  {
    ruby: 'もっとも、こうした改革[かいかく]は最初[さいしょ]から歓迎[かんげい]されたわけではない。',
    vi: 'Dẫu vậy, những cải cách này không phải ngay từ đầu đã được đón nhận nồng nhiệt.',
  },
  {
    ruby: '長年[ながねん]通[かよ]い続[つづ]けてきた常連[じょうれん]利用者[りようしゃ]の中[なか]には、「図書館[としょかん]の本質[ほんしつ]は静寂[せいじゃく]の中[なか]で思索[しさく]することだ」「にぎやかになって落[お]ち着[つ]いて本[ほん]が読[よ]めなくなった」と反発[はんぱつ]する声[こえ]も強[つよ]かった。',
    vi: 'Trong số những độc giả quen thuộc gắn bó nhiều năm, có không ít ý kiến phản đối mạnh mẽ rằng "bản chất thư viện là suy tư trong tĩnh lặng" hay "ồn ào lên khiến chẳng thể bình tâm đọc sách".',
  },
  {
    ruby: '会話[かいわ]できる場[ば]を無計画[むけいかく]に広[ひろ]げた結果[けっか]、かえって従来[じゅうらい]の読書[どくしょ]層[そう]が足[あし]を遠[とお]のかせてしまった施設[しせつ]もある。',
    vi: 'Thậm chí có cơ sở do mở rộng khu trò chuyện thiếu quy hoạch nên lại vô tình khiến nhóm độc giả truyền thống rời bỏ.',
  },
  {
    ruby: '新[あたら]しい利用者[りようしゃ]を呼[よ]び込[こ]もうとするあまり、長年[ながねん]図書館[としょかん]を支[ささ]えてきた人々[ひとびと]の居心地[いごこち]を損[そこ]ねてしまっては本末[ほんまつ]転倒[てんとう]である。\n\n',
    vi: 'Nếu quá mải kéo người dùng mới mà làm tổn hại sự thoải mái của những người đã gắn bó nâng đỡ thư viện nhiều năm thì thật là đảo ngược gốc ngọn.',
  },
  {
    ruby: 'そこで成功[せいこう]している図書館[としょかん]が工夫[くふう]したのは、音[おと]の許容[きょよう]度[ど]に応[おう]じてフロアや区域[くいき]を明確[めいかく]に分[わ]けるゾーニングの設計[せっけい]だ。',
    vi: 'Vì thế, điều các thư viện thành công đã cải tiến là thiết kế phân vùng rõ ràng các tầng hoặc khu vực tùy theo mức độ âm thanh cho phép.',
  },
  {
    ruby: '1階[いっかい]を会話[かいわ]や相談[そうだん]、子育[こそだ]て世代[せだい]の交流[こうりゅう]が自然[しぜん]に生[う]まれる活気[かっき]ある広場[ひろば]とする一方[いっぽう]、上層[じょうそう]階[かい]は防音[ぼうおん]扉[とびら]で仕切[しき]られた完全[かんぜん]な静寂[せいじゃく]エリアとして守[まも]り抜[ぬ]く。',
    vi: 'Trong khi tầng 1 là quảng trường sinh động nơi tự nhiên diễn ra trò chuyện, tư vấn và giao lưu của các gia đình trẻ, các tầng trên được ngăn bằng cửa cách âm để bảo vệ trọn vẹn khu vực tĩnh lặng tuyệt đối.',
  },
  {
    ruby: 'さらに利用者[りようしゃ]同士[どうし]が互[たが]いの目的[もくてき]を視界[しかい]で理解[りかい]できるよう、照明[しょうめい]の明[あか]るさや椅子[いす]の配置[はいち]まで変[か]えることで、厳[きび]しい注意[ちゅうい]書[が]きを貼[は]らなくても自然[しぜん]にマナーが保[たも]たれるようになった。\n\n',
    vi: 'Hơn nữa, bằng cách thay đổi cả độ sáng đèn và cách kê ghế để người dùng nhìn qua đã hiểu mục đích không gian, phép lịch sự được giữ gìn tự nhiên mà không cần dán đầy biển nhắc nhở gay gắt.',
  },
  {
    ruby: '高齢[こうれい]化[か]や単身[たんしん]世帯[せたい]の増加[ぞうか]が進[すす]む社会[しゃかい]において、お金[かね]を払[はら]わずに誰[だれ]でも立[た]ち寄[よ]れる公共[こうきょう]空間[くうかん]の価値[かち]はますます重[おも]みを増[ま]している。',
    vi: 'Trong xã hội ngày càng già hóa và tăng hộ độc thân, giá trị của một không gian công cộng mà ai cũng có thể ghé vào không tốn tiền ngày càng trở nên nặng ký hơn.',
  },
  {
    ruby: '孤立[こりつ]を防[ふせ]ぎ、世代[せだい]を超[こ]えたゆるやかな視線[しせん]が行[い]き交[か]う場所[ばしょ]は、商業[しょうぎょう]施設[しせつ]だけでは代替[だいたい]できないからだ。',
    vi: 'Bởi một không gian giúp ngăn ngừa sự cô lập và tạo nên ánh nhìn gắn kết nhẹ nhàng xuyên thế hệ không thể nào chỉ dùng trung tâm thương mại để thay thế.',
  },
  {
    ruby: 'これからの図書館[としょかん]は、「静[しず]かさ」か「にぎわい」かの二者[にしゃ]択一[たくいつ]ではなく、異[こと]なる過[す]ごし方[かた]が心地[ここち]よく共存[きょうぞん]できる地域[ちいき]の器[うつわ]として進化[しんか]していくべきである。',
    vi: 'Thư viện tương lai không nên đứng trước lựa chọn một mất một còn giữa "tĩnh lặng" hay "sôi nổi", mà cần tiến hóa thành chiếc bình chung của địa phương nơi các cách sinh hoạt khác nhau cùng tồn tại dễ chịu.',
  },
];

const N2_PART1_ITEMS: RawExtraReadingItem[] = [
  // N2-1a
  {
    id: 'q-ext-n2-choubun-1a',
    level: 'N2',
    tier: 3,
    tierLabel: 'Trường văn N2 (Chōbun)',
    prompt: '設備を整えた地方のコワーキングスペースが、開業から1年ほどで利用者が減りやすい理由として本文が挙げていることは何か。',
    sentences: withEvidence(N2_CB1_SENTS, {
      4: '立派な設備さえ用意すれば〜という見込みの甘さ',
      5: '誰とどこで過ごせばよいのか分からず〜いつもと変わらない出張で終わる',
      6: '場所の珍しさだけでは二度、三度と足を運ぶ動機になりにくい',
    }),
    glossary: [
      { word: '関係人口', reading: 'かんけいじんこう', hv: 'QUAN HỆ NHÂN KHẨU', meaning: 'nhóm người không định cư hẳn nhưng gắn kết thường xuyên với địa phương', isKey: true },
      { word: '切り札', reading: 'きりふだ', hv: 'THIẾT TRÁC', meaning: 'quân bài chủ lực, giải pháp quyết định', isKey: true },
      { word: '見込みの甘さ', reading: 'みこみのあまさ', hv: 'KIẾN NHẬP CAM', meaning: 'sự dự tính quá lạc quan/ngây thơ', isKey: true },
      { word: '常駐', reading: 'じょうちゅう', hv: 'THƯỜNG TRÚ', meaning: 'trực thường xuyên tại chỗ' },
      { word: '愛着', reading: 'あいちゃく', hv: 'ÁI TRƯỚC', meaning: 'sự gắn bó, yêu mến' },
    ],
    signpostTip: 'Đọc đoạn 2 sau từ chuyển mạch 「ところが」: câu 5–7 giải thích vì sao khách không quay lại dù cơ sở vật chất rất tốt.',
    options: [
      '仕事後に地域とつながるきっかけがなく、通常の出張と変わらない体験で終わるから。',
      '古民家を改装したため、高速回線や個室ブースなどの通信設備が不十分だから。',
      '地元の農家や商店街が都会からの利用者の受け入れを強く拒んでいるから。',
      '利用料金が都市部のオフィスより高く設定され、企業の経費が認められないから。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy trái đoạn 1: bài nói rõ các cơ sở này ĐÃ trang bị đường truyền tốc độ cao và buồng riêng (高速回線や個室ブースを整えた).',
      'Bẫy suy diễn ngược đoạn 3: người dân và nông dân địa phương hoàn toàn sẵn lòng giao lưu khi có người kết nối.',
      'Bẫy thông tin ngoài bài: bài không hề đề cập đến phí thuê chỗ ngồi hay quy định thanh toán công tác phí.',
    ],
    explanation: 'Đoạn 2 chỉ rõ: dù cơ sở vật chất tốt, khách lần đầu đến không biết giao lưu với ai sau giờ làm nên chuyến đi biến thành "chuyến công tác y như thường lệ", thiếu động lực quay lại.',
    cardDraft: {
      front: '切り札',
      reading: 'きりふだ',
      meaning: 'Quân bài chủ lực, giải pháp quyết định',
      example: 'コワーキング拠点は関係人口を増やす切り札として期待された。',
      exampleReading: 'こわーきんぐきょてんはかんけいじんこうをふやすきりふだとしてきたいされた。',
      exampleMeaning: 'Không gian làm việc chung được kỳ vọng là quân bài chủ lực tăng lượng người gắn kết địa phương.',
      notes: 'Hán Việt: THIẾT TRÁC. Rất hay xuất hiện trong báo chí & Đọc hiểu N2.',
      kind: 'Từ vựng',
    },
  },
  // N2-1b
  {
    id: 'q-ext-n2-choubun-1b',
    level: 'N2',
    tier: 3,
    tierLabel: 'Trường văn N2 (Chōbun)',
    prompt: '地方のコワーキング拠点を地域の活性化につなげるために、筆者が最も重視していることは何か。',
    sentences: withEvidence(N2_CB1_SENTS, {
      8: '外の働き手と地元の住民や事業者を緩やかにつなぐ案内役',
      12: '人と人が出会い、互いの課題や知恵を交換できる関係づくり',
      13: '箱を整える段階から、関係を編む人を育てる段階へ',
    }),
    glossary: [
      { word: '案内役', reading: 'あんないやく', hv: 'ÁN NỘI DỊCH', meaning: 'người dẫn dắt, cầu nối kết nối', isKey: true },
      { word: '販路', reading: 'はんろ', hv: 'PHIẾN LỘ', meaning: 'kênh tiêu thụ/đầu ra sản phẩm' },
      { word: '共同企画', reading: 'きょうどうきかく', hv: 'CỘNG ĐỒNG XÍ HOẠCH', meaning: 'dự án cùng lên kế hoạch' },
      { word: '宿っている', reading: 'やどっている', hv: 'TÚC', meaning: 'ẩn chứa, trú ngụ bên trong', isKey: true },
      { word: '視点', reading: 'してん', hv: 'THỊ ĐIỂM', meaning: 'góc nhìn, quan điểm', isKey: true },
    ],
    signpostTip: 'Câu hỏi ý chính Trường văn N2: soi câu cuối đoạn 4 với cấu trúc kinh điển 「〜だけではない。〜にこそ〜力が宿っている。〜段階へと視点を移す時期」.',
    options: [
      '設備を整えるだけでなく、外部の利用者と地域住民を結びつける人材を育てること。',
      '都会のオフィスと全く同じ環境を再現し、地元の人との接触を最小限に抑えること。',
      '古民家の改装をやめ、新しく大型のホテル型施設を駅前に建設すること。',
      '利用者全員に農作業への参加を義務づけ、長期滞在の契約を結ぶこと。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy ngược đoạn 4: bài khẳng định không chỉ bê nguyên sự tiện nghi văn phòng đô thị mà cốt lõi là kết nối con người.',
      'Bẫy "xây vỏ mới": bài khuyên chuyển từ giai đoạn làm "cái vỏ cơ sở" (箱を整える段階) sang nuôi dưỡng người kết nối.',
      'Bẫy cực đoan hóa đoạn 3: ở Nagano là kết nối nhẹ nhàng (緩やかにつなぐ) từ đối thoại tự nhiên, không hề bắt buộc lao động nông nghiệp.',
    ],
    explanation: 'Đoạn 3–4 chốt lập luận: sức sống địa phương nằm ở mối quan hệ trao đổi tri thức giữa người ngoài và dân bản địa, nên cần chuyển trọng tâm sang bồi dưỡng người kết nối.',
    cardDraft: {
      front: '愛着',
      reading: 'あいちゃく',
      meaning: 'Sự gắn bó, tình cảm yêu mến lâu dài',
      example: '偶然の対話から地域への愛着が育っていく。',
      exampleReading: 'ぐうぜんのたいわからちいきへのあいちゃくがそだっていく。',
      exampleMeaning: 'Từ những cuộc trò chuyện tình cờ, sự gắn bó với địa phương lớn dần lên.',
      notes: 'Hán Việt: ÁI TRƯỚC. Cụm hay gặp: 愛着が湧く / 愛着が育つ.',
      kind: 'Từ vựng',
    },
  },

  // N2-2a
  {
    id: 'q-ext-n2-choubun-2a',
    level: 'N2',
    tier: 3,
    tierLabel: 'Trường văn N2 (Chōbun)',
    prompt: 'AIによる需要予測を導入しても食品ロスがなかなか減りきらない背景として、本文が指摘していることは何か。',
    sentences: withEvidence(N2_CB2_SENTS, {
      4: '予測の精度だけの問題ではない',
      5: '売り逃すくらいなら少し多めに並べておきたいという機会損失への恐れ',
      7: 'いつでも何でも全種類そろっているのが当たり前という便利さの基準自体',
    }),
    glossary: [
      { word: '需要予測', reading: 'じゅようよそく', hv: 'NHU YẾU DỰ TRẮC', meaning: 'dự báo nhu cầu', isKey: true },
      { word: '発注', reading: 'はっちゅう', hv: 'PHÁT CHÚ', meaning: 'đặt hàng nhập kho', isKey: true },
      { word: '機会損失', reading: 'きかいそんしつ', hv: 'CƠ HỘI TỔN THẤT', meaning: 'tổn thất cơ hội (bỏ lỡ khách mua)', isKey: true },
      { word: '過剰', reading: 'かじょう', hv: 'QUÁ THẶNG', meaning: 'dư thừa, quá mức' },
      { word: '後押し', reading: 'あとおし', hv: 'HẬU ÁP', meaning: 'thúc đẩy, tiếp tay từ phía sau' },
    ],
    signpostTip: 'Bắt dấu hiệu 「それでも〜精度だけの問題ではない」 → 「つまり、〜自体が過剰な仕入れを後押ししている」 ở đoạn 2!',
    options: [
      '売り逃しを恐れる店側と、常に全品そろう便利さを求める客側の前提が過剰仕入れを生む点。',
      'AIが気温や降水確率のデータを読み込めず、発注数の計算が大きく外れやすい点。',
      'ポイント還元や値引きシールを貼る作業に人手がかかりすぎて、現場が導入を拒んでいる点。',
      '冷凍食品や日持ちのするパンの仕入れ価格が急騰し、店舗の利益が赤字になる点。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy mâu thuẫn đoạn 1–2: AI đã kết hợp dữ liệu thời tiết giúp giảm lãng phí; bài nói rõ đây KHÔNG chỉ là lỗi độ chính xác dự báo.',
      'Bẫy trái đoạn 1: đoạn 1 xác nhận hoàn điểm & tem giảm giá đang lan rộng và gánh nặng hiện trường đang giảm.',
      'Bẫy suy diễn ngoài bài: đoạn 3 nêu thực phẩm đông lạnh/bánh mì lâu hỏng như giải pháp thử nghiệm ban đêm, không hề nói giá tăng gây lỗ.',
    ],
    explanation: 'Đoạn 2 chỉ rõ: nỗi lo mất cơ hội bán hàng của cửa hàng cộng với chuẩn mực tiện lợi "lúc nào cũng phải đủ mọi món" từ phía khách đã thúc đẩy việc nhập dư.',
    cardDraft: {
      front: '機会損失',
      reading: 'きかいそんしつ',
      meaning: 'Tổn thất cơ hội (mất doanh thu vì hết hàng/bỏ lỡ dịp)',
      example: '店舗側には売り逃しによる機会損失への恐れが残っている。',
      exampleReading: 'てんぽがわにはうりのしによるきかいそんしつへのおそれがのこっている。',
      exampleMeaning: 'Phía cửa hàng vẫn còn nỗi lo tổn thất cơ hội do để lỡ khách mua.',
      notes: 'Hán Việt: CƠ HỘI TỔN THẤT. Thuật ngữ kinh doanh kinh điển N2–N1.',
      kind: 'Từ vựng',
    },
  },
  // N2-2b
  {
    id: 'q-ext-n2-choubun-2b',
    level: 'N2',
    tier: 3,
    tierLabel: 'Trường văn N2 (Chōbun)',
    prompt: '食品ロスの削減に向けて、筆者がこの文章で最も訴えたいことは何か。',
    sentences: withEvidence(N2_CB2_SENTS, {
      11: '店と消費者の双方が歩み寄って初めて意味を持つ',
      13: '消費者の側も〜無駄を減らしている証拠だと受け止める意識の転換',
      14: 'システムの中だけでなく、日常の買い物の選び方にもある',
    }),
    glossary: [
      { word: '品数', reading: 'しなかず', hv: 'PHẨM SỐ', meaning: 'số lượng mặt hàng' },
      { word: '定着', reading: 'ていちゃく', hv: 'ĐỊNH TRƯỚC', meaning: 'bén rễ, thành thói quen ổn định', isKey: true },
      { word: '歩み寄って', reading: 'あゆみよって', hv: 'BỘ KÝ', meaning: 'xích lại gần nhau, cùng nhượng bộ', isKey: true },
      { word: '意識の転換', reading: 'いしきのてんかん', hv: 'Ý THỨC CHUYỂN HOÁN', meaning: 'sự chuyển đổi nhận thức', isKey: true },
      { word: '両立', reading: 'りょうりつ', hv: 'LƯỠNG LẬP', meaning: 'dung hòa, đạt được cả hai mặt' },
    ],
    signpostTip: 'Đoạn cuối dùng khung 「〜努力は今後も欠かせない。しかし、〜も求められている」 — vế sau 「しかし」 là lời kêu gọi trọng tâm!',
    options: [
      '技術による発注改善に加え、消費者も欠品を許容し選び方を変える意識転換が必要だ。',
      '消費者の行動は変えられないため、AIの予測精度だけを高め続ける以外に道はない。',
      '食品ロスをなくすには、すべてのコンビニの深夜営業を法律で禁止するべきだ。',
      '値引きシールやポイント還元をやめ、客には必ず棚の奥の商品を選ばせるべきだ。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy bóp méo đoạn 4: tác giả khẳng định công nghệ là chưa đủ, chìa khóa nằm ở CẢ nhận thức và cách mua sắm của người tiêu dùng.',
      'Bẫy cực đoan hóa ngoài bài: bài nêu giải pháp thu gọn món ban đêm chứ không hề đề xuất luật cấm mở cửa đêm.',
      'Bẫy đảo ngược đoạn 3: phong trào 「てまえどり」 khuyến khích lấy món phía NGOÀI ăn ngay, không phải lấy sâu bên trong.',
    ],
    explanation: 'Đoạn 3–4 kết luận: song song với tối ưu hóa hệ thống, cả cửa hàng lẫn người tiêu dùng cần cùng thay đổi thói quen, chấp nhận kệ hàng thưa hơn vào đêm khuya như dấu hiệu tích cực giảm lãng phí.',
    cardDraft: {
      front: '歩み寄る',
      reading: 'あゆみよる',
      meaning: 'Xích lại gần nhau, cùng nhượng bộ để hợp tác',
      example: '店と消費者の双方が歩み寄って初めて意味を持つ。',
      exampleReading: 'みせとしょうひしゃのそうほうがあゆみよってはじめていみをもつ。',
      exampleMeaning: 'Chỉ khi cả cửa hàng và người tiêu dùng cùng xích lại gần nhau thì mới có ý nghĩa.',
      notes: 'Động từ ghép N2 cực hay gặp trong các bài xã luận về đồng thuận xã hội.',
      kind: 'Từ vựng',
    },
  },

  // N2-3a
  {
    id: 'q-ext-n2-choubun-3a',
    level: 'N2',
    tier: 3,
    tierLabel: 'Trường văn N2 (Chōbun)',
    prompt: '本文でいう「教え合う対等な関係」は、ベテラン技能者にどのような変化をもたらしたか。',
    sentences: withEvidence(N2_CB3_SENTS, {
      7: '教え合う対等な関係がベテラン側の意識にも好影響をもたらした',
      8: '学ぶ立場に立つことで〜若手への説明が自然と具体的になった',
      9: '無意識に行っていた手元の工夫が言葉になり、共有財産へ変わった',
    }),
    glossary: [
      { word: '熟練', reading: 'じゅくれん', hv: 'THỤC LUYỆN', meaning: 'lành nghề, dày dạn kinh nghiệm', isKey: true },
      { word: '双方向', reading: 'そうほうこう', hv: 'SONG PHƯƠNG HƯỚNG', meaning: 'hai chiều', isKey: true },
      { word: '伝授', reading: 'でんじゅ', hv: 'TRUYỀN THỤ', meaning: 'truyền dạy bí quyết/tay nghề' },
      { word: '対等', reading: 'たいとう', hv: 'ĐỐI ĐẲNG', meaning: 'bình đẳng, ngang hàng', isKey: true },
      { word: '共有財産', reading: 'きょうゆうざいさん', hv: 'CỘNG HỮU TÀI SẢN', meaning: 'tài sản chung của tập thể' },
    ],
    signpostTip: 'Gặp câu hỏi về cụm trong ngoặc 「教え合う対等な関係」: đọc ngay 2 câu liền sau nó ở đoạn 3!',
    options: [
      '学ぶ側の苦労を思い出し、自分の技を具体的かつ言葉にして伝えられるようになった。',
      '若手に教える手間が完全になくなり、自分の作業だけに集中できるようになった。',
      'デジタル機器への苦手意識が強まり、従来の「見て盗め」という方針に戻した。',
      '若手社員に加工の微調整をすべて任せ、自らは事務作業だけを担当するようになった。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy đảo ngược: thợ kỳ cựu không bỏ việc hướng dẫn mà ngược lại giải thích cụ thể và ngôn ngữ hóa được kỹ năng của mình.',
      'Bẫy ngược câu 6: ban đầu họ hơi ngại nhưng sau khi thấy sự tiện lợi của công cụ số, sắc mặt đã đổi tích cực hơn.',
      'Bẫy tráo đổi vai trò đoạn 2: thợ kỳ cựu vẫn truyền nghề gia công kim loại và nhận biết âm thanh bất thường, không chuyển sang làm bàn giấy.',
    ],
    explanation: 'Đoạn 3 chỉ rõ: nhờ tự đặt mình vào vai người học công cụ số, người thợ nhớ lại cảm giác vướng mắc của người mới, từ đó giải thích cụ thể hơn và gọi tên được cả những mẹo thủ công vô thức.',
    cardDraft: {
      front: '対等',
      reading: 'たいとう',
      meaning: 'Bình đẳng, ngang hàng (quan hệ, vị thế)',
      example: '教え合う対等な関係が双方の意識を変えた。',
      exampleReading: 'おしえあうたいとうなかんけいがそうほうのいしきをかえた。',
      exampleMeaning: 'Mối quan hệ bình đẳng cùng dạy nhau đã làm thay đổi nhận thức cả hai phía.',
      notes: 'Hán Việt: ĐỐI ĐẲNG. Cụm hay gặp: 対等な立場 / 対等な関係.',
      kind: 'Từ vựng',
    },
  },
  // N2-3b
  {
    id: 'q-ext-n2-choubun-3b',
    level: 'N2',
    tier: 3,
    tierLabel: 'Trường văn N2 (Chōbun)',
    prompt: '町工場における技術継承について、筆者がこの文章で最も伝えたいことは何か。',
    sentences: withEvidence(N2_CB3_SENTS, {
      10: '上の世代から下の世代へ一方向に手渡す姿を想像しがちだ',
      12: '互いの強みを尊敬し合いながら学び直す仕組みこそが〜現実的な道筋',
    }),
    glossary: [
      { word: '早期離職', reading: 'そうきりしょく', hv: 'TẢO KỲ LY CHỨC', meaning: 'nghỉ việc sớm', isKey: true },
      { word: '世代間の溝', reading: 'せだいかんのみぞ', hv: 'THẾ ĐẠI GIAN CÂU', meaning: 'khoảng cách/hố ngăn giữa các thế hệ', isKey: true },
      { word: '継承', reading: 'けいしょう', hv: 'KẾ THỪA', meaning: 'kế thừa (kỹ thuật, truyền thống)', isKey: true },
      { word: '一方向', reading: 'いっぽうこう', hv: 'NHẤT PHƯƠNG HƯỚNG', meaning: 'một chiều' },
      { word: '道筋', reading: 'みちすじ', hv: 'ĐẠO CÂN', meaning: 'lộ trình, con đường dẫn tới' },
    ],
    signpostTip: 'Câu cuối dùng công thức vàng N2 「〜を想像しがちだ。だが〜仕組みこそが〜道筋と言えるだろう」 — bám thẳng mệnh đề sau 「だが」!',
    options: [
      '上からの一方向な指導にこだわらず、世代間で強みを認め合い学び合う仕組みが大切だ。',
      '職人の技術は動画にすれば十分なので、ベテランと若手が直接話す必要はない。',
      'デジタル機器に詳しい若手だけを採用し、伝統的な手作業は早めに廃止すべきだ。',
      '若手の早期離職を防ぐには、理由を説明せず同じ作業を厳しく反復させるのが効果的だ。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy bỏ qua quá trình tương tác đoạn 3: video chỉ phát huy tác dụng khi hai thế hệ CÙNG xem lại và đối thoại (一緒に見返す過程で).',
      'Bẫy cực đoan hóa: tác giả đề cao việc kết hợp cả tay nghề gia công của thợ lão luyện lẫn thế mạnh số của lớp trẻ.',
      'Bẫy nhầm nguyên nhân với giải pháp: đoạn 1 chỉ ra cách làm lặp lại không giải thích chính là NGUYÊN NHÂN gây nghỉ việc sớm.',
    ],
    explanation: 'Đoạn kết khẳng định: thay vì nghĩ kế thừa chỉ là truyền một chiều từ trên xuống, xây dựng cơ chế hai thế hệ tôn trọng thế mạnh nhau và cùng học hỏi mới là lối đi thực tế.',
    cardDraft: {
      front: '道筋',
      reading: 'みちすじ',
      meaning: 'Lộ trình, phương hướng rõ ràng',
      example: '学び合う仕組みがものづくりを次へつなぐ道筋になる。',
      exampleReading: 'まなびあうしくみがものづくりをつぎへつなぐみちすじになる。',
      exampleMeaning: 'Cơ chế cùng học hỏi sẽ trở thành lộ trình nối tiếp ngành chế tác sang thế hệ sau.',
      notes: 'Hán Việt: ĐẠO CÂN. Cụm hay gặp: 解決への道筋をつける.',
      kind: 'Từ vựng',
    },
  },

  // N2-4a
  {
    id: 'q-ext-n2-choubun-4a',
    level: 'N2',
    tier: 3,
    tierLabel: 'Trường văn N2 (Chōbun)',
    prompt: '会話できる図書館への改革に対し、従来の常連客から反発が出たあと、成功した施設はどのように対応したか。',
    sentences: withEvidence(N2_CB4_SENTS, {
      7: '音の許容度に応じてフロアや区域を明確に分けるゾーニングの設計',
      8: '1階を活気ある広場、上層階を防音扉で仕切られた完全な静寂エリアとして守り抜く',
      9: '照明の明るさや椅子の配置まで変えることで〜自然にマナーが保たれる',
    }),
    glossary: [
      { word: '希薄化', reading: 'きはくか', hv: 'HI BẠC HÓA', meaning: 'sự phai nhạt, lỏng lẻo dần', isKey: true },
      { word: '私語厳禁', reading: 'しごげんきん', hv: 'TƯ NGỮ NGHIÊM CẤM', meaning: 'nghiêm cấm nói chuyện riêng' },
      { word: '静寂', reading: 'せいじゃく', hv: 'TĨNH TỊCH', meaning: 'sự tĩnh lặng sâu lắng', isKey: true },
      { word: '許容度', reading: 'きょようど', hv: 'HỨA DUNG ĐỘ', meaning: 'mức độ cho phép/chấp nhận', isKey: true },
      { word: '仕切られた', reading: 'しきられた', hv: 'SĨ THIẾT', meaning: 'được ngăn tách riêng biệt' },
    ],
    signpostTip: 'Đọc đoạn 3 sau từ nối 「そこで成功している図書館が工夫したのは」 — mọi giải pháp cụ thể đều nằm trong 3 câu này!',
    options: [
      '音の許される区域と防音の静寂区域を明確に分け、照明や椅子の配置でも雰囲気を区別した。',
      '館内のいたるところに厳しい注意書きを貼り、会話する利用者に罰則を設けた。',
      '反発を受けてカフェや親子向けコーナーをすべて撤去し、元の私語厳禁に戻した。',
      '時間帯によって入館できる年齢層を制限し、常連客と中高生が会わないようにした。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy đảo ngược câu 9: nhờ ánh sáng và cách kê ghế, phép lịch sự giữ được tự nhiên mà KHÔNG cần dán đầy biển cảnh cáo gay gắt.',
      'Bẫy cực đoan hóa: các thư viện thành công vẫn giữ cả khu sôi nổi tầng 1 lẫn khu tĩnh lặng tầng trên.',
      'Bẫy thông tin ngoài bài: bài nói chia theo tầng/khu vực không gian (ゾーニング), không hề nói giới hạn giờ vào cửa theo độ tuổi.',
    ],
    explanation: 'Đoạn 3 nêu rõ giải pháp phân vùng (ゾーニング): tách tầng 1 sôi nổi và tầng trên cách âm tĩnh lặng, đồng thời phân biệt bằng ánh sáng và cách bố trí ghế.',
    cardDraft: {
      front: '希薄化',
      reading: 'きはくか',
      meaning: 'Sự phai nhạt, trở nên lỏng lẻo (quan hệ cộng đồng)',
      example: '地域コミュニティの希薄化が大きな課題になっている。',
      exampleReading: 'ちいきこみゅにてぃのきはくかがおおきなかだいになっている。',
      exampleMeaning: 'Sự lỏng lẻo dần của cộng đồng địa phương đang trở thành vấn đề lớn.',
      notes: 'Hán Việt: HI BẠC HÓA. Từ xã hội học siêu hay gặp trong JLPT N2–N1.',
      kind: 'Từ vựng',
    },
  },
  // N2-4b
  {
    id: 'q-ext-n2-choubun-4b',
    level: 'N2',
    tier: 3,
    tierLabel: 'Trường văn N2 (Chōbun)',
    prompt: 'これからの公共図書館のあり方について、筆者の考えに最も合うものはどれか。',
    sentences: withEvidence(N2_CB4_SENTS, {
      10: 'お金を払わずに誰でも立ち寄れる公共空間の価値はますます重みを増している',
      12: '静かさかにぎわいかの二者択一ではなく、異なる過ごし方が共存できる地域の器',
    }),
    glossary: [
      { word: '併設', reading: 'へいせつ', hv: 'TÍNH THIẾT', meaning: 'bố trí kèm song song trong cùng cơ sở' },
      { word: '単身世帯', reading: 'たんしんせたい', hv: 'ĐƠN THÂN THẾ ĐẠI', meaning: 'hộ gia đình độc thân', isKey: true },
      { word: '重みを増して', reading: 'おもみをまして', hv: 'TRỌNG TĂNG', meaning: 'ngày càng thêm sức nặng/giá trị', isKey: true },
      { word: '二者択一', reading: 'にしゃたくいつ', hv: 'NHỊ GIẢ TRẠCH NHẤT', meaning: 'chọn một bỏ một (lưỡng nan)', isKey: true },
      { word: '共存', reading: 'きょうぞん', hv: 'CỘNG TỒN', meaning: 'cùng tồn tại hài hòa' },
    ],
    signpostTip: 'Nhìn thẳng công thức N2 câu cuối: 「AかBかの二者択一ではなく、共存できる〜」 — tránh mọi đáp án chọn cực đoan 1 trong 2 phía!',
    options: [
      '静かに読む人と交流したい人の多様な過ごし方が、無料で共存できる地域の居場所になるべきだ。',
      '本の貸し出し機能は縮小し、有料のカフェやイベント会場として収益を上げるべきだ。',
      '静かな読書空間だけを守り、子育て世代や学生の交流は別の施設に任せるべきだ。',
      '人口減少の進む地域では、図書館を維持するよりオンライン読書へ完全移行すべきだ。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy trái câu 10: tác giả nhấn mạnh giá trị đặc biệt của không gian công cộng ai cũng ghé được KHÔNG tốn tiền (お金を払わずに誰でも立ち寄れる).',
      'Bẫy mắc vào nhị nguyên 「二者択一」: chính câu cuối bác bỏ việc chỉ giữ một mặt và đẩy mặt kia ra ngoài.',
      'Bẫy thông tin ngoài bài: bài không bàn đến việc đóng cửa thư viện để chuyển sang đọc trực tuyến.',
    ],
    explanation: 'Đoạn cuối khẳng định: trong xã hội già hóa và tăng hộ độc thân, thư viện công cộng miễn phí cần là không gian chung để cả sự tĩnh lặng lẫn sự giao lưu cùng tồn tại hài hòa.',
    cardDraft: {
      front: '二者択一',
      reading: 'にしゃたくいつ',
      meaning: 'Lựa chọn một trong hai (được cái này mất cái kia)',
      example: '静かさかにぎわいかの二者択一ではなく共存を目指すべきだ。',
      exampleReading: 'しずかさかにぎわいかのにしゃたくいつではなくきょうぞんをめざすべきだ。',
      exampleMeaning: 'Không nên chọn một bỏ một giữa tĩnh lặng và sôi nổi mà cần hướng tới sự cùng tồn tại.',
      notes: 'Hán Việt: NHỊ GIẢ TRẠCH NHẤT. Tứ tự thành ngữ cực hay dùng ở câu kết Đọc N2–N1.',
      kind: 'Từ vựng',
    },
  },
];

// --- N2 CHOUBUN 5: Slow Tourism vs Overtourism ---
const N2_CB5_SENTS: readonly BaseSentence[] = [
  {
    ruby: '国内外[こくないがい]から多[おお]くの旅行[りょこう]客[きゃく]が戻[もど]ったことで、観光[かんこう]地[ち]の宿泊[しゅくはく]施設[しせつ]や飲食店[いんしょくてん]には活気[かっき]が戻[もど]りつつある。',
    vi: 'Nhờ lượng lớn du khách trong và ngoài nước quay trở lại, các cơ sở lưu trú và hàng quán tại các điểm du lịch đang dần lấy lại không khí sôi động.',
  },
  {
    ruby: 'しかし人気[にんき]の温泉[おんせん]街[がい]や歴史[れきし]地区[ちく]では、特定[とくてい]の季節[きせつ]や時間帯[じかんたい]に人[ひと]が集中[しゅうちゅう]し、路線[ろせん]バスに乗[の]れない住民[じゅうみん]が増[ふ]えたり、ごみ散乱[さんらん]や騒音[そうおん]が問題[もんだい]化[か]したりするオーバーツーリズムが深刻[しんこく]になっている。',
    vi: 'Tuy nhiên, tại các phố suối nước nóng hay khu phố cổ nổi tiếng, du khách dồn vào một số mùa và khung giờ nhất định khiến tình trạng quá tải du lịch — như người dân không lên nổi xe buýt tuyến, rác vứt bừa bãi hay tiếng ồn — ngày càng nghiêm trọng.',
  },
  {
    ruby: '観光[かんこう]を地域[ちいき]振興[しんこう]の柱[はしら]として歓迎[かんげい]してきたはずの住民[じゅうみん]の間[あいだ]で、かえって日常[にちじょう]生活[せいかつ]が脅[おびや]かされることへの疲弊[ひへい]感[かん]が広[ひろ]がっているのだ。\n\n',
    vi: 'Ngay trong lòng những cư dân vốn chào đón du lịch như trụ cột phát triển địa phương, cảm giác mệt mỏi khi đời sống thường nhật bị xâm lấn lại đang lan rộng.',
  },
  {
    ruby: 'この現象[げんしょう]の背景[はいけい]にあるのが、短時間[たんじかん]で有名[ゆうめい]スポットだけを次々[つぎつぎ]と回[まわ]る「日帰[ひがえ]り周遊[しゅうゆう]型[がた]」の観光[かんこう]スタイルだ。',
    vi: 'Đằng sau hiện tượng này là kiểu du lịch "đi về trong ngày chạy vòng quanh", lướt qua liên tiếp chỉ những điểm nổi tiếng trong thời gian ngắn.',
  },
  {
    ruby: 'SNS[エスエヌエス]で話題[わだい]になった一[ひと]つの景色[けしき]を撮[と]るためだけに大型[おおがた]バスが押[お]し寄[よ]せ、乗客[じょうきゃく]は数十分[すうじゅっぷん]で次[つぎ]の街[まち]へ移動[いどう]してしまう。',
    vi: 'Những chiếc xe buýt lớn ùn ùn kéo đến chỉ để chụp một góc cảnh đang gây sốt trên mạng xã hội, rồi hành khách rời sang thị trấn kế tiếp chỉ sau vài chục phút.',
  },
  {
    ruby: 'その結果[けっか]、道路[どうろ]の渋滞[じゅうたい]や清掃[せいそう]の費用[ひよう]といった負担[ふたん]ばかりが地元[じもと]に残[のこ]る一方[いっぽう]、宿泊[しゅくはく]や地元[じもと]産品[さんぴん]の購入[こうにゅう]による経済[けいざい]効果[こうか]は限定的[げんていてき]にとどまり、住民[じゅうみん]の不満[ふまん]が募[つの]る悪循環[あくじゅんかん]に陥[おちい]りやすい。',
    vi: 'Hệ quả là gánh nặng như ùn tắc giao thông hay chi phí dọn vệ sinh dồn hết lên địa phương, trong khi hiệu quả kinh tế từ lưu trú hay mua đặc sản bản địa lại hạn hẹp, dễ rơi vào vòng luẩn quẩn khiến người dân thêm bức xúc.',
  },
  {
    ruby: '旅行[りょこう]者[しゃ]の側[がわ]も、人混[ひとご]みの中[なか]で予定[よてい]表[ひょう]を消化[しょうか]するだけで精一杯[せいいっぱい]になり、土地[とち]固有[こゆう]の空気[くうき]や人[ひと]との交流[こうりゅう]を味[あじ]わう余白[よはく]を失[うしな]っている。\n\n',
    vi: 'Về phía du khách cũng chỉ mải chạy cho kịp lịch trình giữa đám đông chen chúc, đánh mất khoảng trống để cảm nhận không khí đặc trưng và giao lưu với con người bản địa.',
  },
  {
    ruby: 'こうした状況[じょうきょう]を打開[だかい]しようと、近年[きんねん]注目[ちゅうもく]されているのが、地域[ちいき]に数日[すうじつ]とどまって土地[とち]の暮[く]らしを味[あじ]わう滞在[たいざい]型[がた]のスローツーリズムである。',
    vi: 'Để phá vỡ bế tắc này, mô hình được chú ý gần đây là du lịch chậm dạng lưu trú, dừng chân vài ngày để cảm nhận nhịp sống địa phương.',
  },
  {
    ruby: 'ある港町[みなとまち]では、昼間[ひるま]の混雑[こんざつ]を避[さ]けて早朝[そうちょう]の魚[うお]市場[いちば]を地元[じもと]ガイドと歩[ある]くツアーや、閑散[かんさん]期[き]の冬[ふゆ]に郷土[きょうど]料理[りょうり]を仕込[しこ]む体験[たいけん]を予約制[よやくせい]で整[ととの]えた。',
    vi: 'Tại một thị trấn cảng, người ta tổ chức theo diện đặt trước các tour cùng hướng dẫn viên địa phương đi bộ chợ cá sáng sớm để né đông đúc ban ngày, hay trải nghiệm chế biến món ăn địa phương vào mùa đông vắng khách.',
  },
  {
    ruby: '訪問[ほうもん]客[きゃく]の総数[そうすう]を追[お]うのをやめ、季節[きせつ]と時間帯[じかんたい]を分散[ぶんさん]させながら一人[ひとり]あたりが地域[ちいき]に落[お]とす価値[かち]を高[たか]めたことで、住民[じゅうみん]の生活[せいかつ]の静[しず]けさと観光[かんこう]収入[しゅうにゅう]が両立[りょうりつ]し始[はじ]めたという。',
    vi: 'Ngừng chạy theo tổng lượng khách, thay vào đó phân tán mùa và khung giờ đồng thời nâng cao giá trị mỗi du khách để lại cho địa phương, sự yên bình trong đời sống cư dân và doanh thu du lịch đã bắt đầu dung hòa.',
  },
  {
    ruby: '案内[あんない]役[やく]を務[つと]めた漁師[りょうし]や商店街[しょうてんがい]の店主[てんしゅ]が、客[きゃく]と顔[かお]なじみになることで仕事[しごと]へのやりがいを再発見[さいはっけん]する副次[ふくじ]的[てき]な効果[こうか]も生[う]まれている。\n\n',
    vi: 'Một hiệu quả cộng thêm cũng xuất hiện khi các ngư dân hay chủ tiệm làm hướng dẫn viên trở nên quen mặt với du khách và tìm lại niềm hứng khởi trong công việc.',
  },
  {
    ruby: '観光[かんこう]は、訪[おとず]れる側[がわ]が楽[たの]しむだけでなく、迎[むか]える側[がわ]の誇[ほこ]りと暮[く]らしが守[まも]られてこそ長[なが]く続[つづ]く。',
    vi: 'Du lịch không chỉ để phía người đi tận hưởng, mà chỉ bền vững khi niềm tự hào và đời sống của phía người đón tiếp cũng được bảo vệ.',
  },
  {
    ruby: '「どれだけ多[おお]くの人[ひと]を呼[よ]ぶか」から「どれだけ深[ふか]く土地[とち]に関[かか]わってもらうか」へ、観光[かんこう]の物差[ものさ]しそのものを切[き]り替[か]えるときが来[き]ている。',
    vi: 'Đã tới lúc đổi hẳn thước đo của ngành du lịch: từ "kéo được bao nhiêu người tới" sang "để mỗi người gắn bó sâu sắc với vùng đất này đến đâu".',
  },
];

// --- N2 CHOUBUN 6: AI Translation vs Human Nuance in Multilingual Customer Support ---
const N2_CB6_SENTS: readonly BaseSentence[] = [
  {
    ruby: 'EC[イーシー]サイトや宿泊[しゅくはく]予約[よやく]の国際[こくさい]化[か]に伴[ともな]い、多言語[たげんご]の顧客[こきゃく]対応[たいおう]にAI[エーアイ]翻訳[ほんやく]を導入[どうにゅう]する企業[きぎょう]が急増[きゅうぞう]している。',
    vi: 'Đi cùng với sự quốc tế hóa của các trang thương mại điện tử và đặt phòng, số doanh nghiệp áp dụng dịch thuật AI vào chăm sóc khách hàng đa ngôn ngữ đang tăng vọt.',
  },
  {
    ruby: '配送[はいそう]状況[じょうきょう]の照会[しょうかい]や返品[へんぴん]手順[てじゅん]の案内[あんない]といった定型[ていけい]的[てき]なやり取[と]りであれば、24時間[にじゅうよじかん]即座[そくざ]に返信[へんしん]でき、人手不足[ひとでぶそく]の解消[かいしょう]に大[おお]きく貢献[こうけん]している。',
    vi: 'Với những trao đổi theo mẫu có sẵn như tra cứu trạng thái giao hàng hay hướng dẫn thủ tục trả hàng, AI có thể phản hồi tức thì 24 giờ và đóng góp lớn trong việc giải quyết tình trạng thiếu nhân lực.',
  },
  {
    ruby: '以前[いぜん]は外国語[がいこくご]ができる担当[たんとう]者[しゃ]の出勤[しゅっきん]を待[ま]たねばならなかった中小[ちゅうしょう]事業者[じぎょうしゃ]にとって、導入[どうにゅう]のハードルが下[さ]がった恩恵[おんけい]は確[たし]かに大[おお]きい。\n\n',
    vi: 'Với các doanh nghiệp nhỏ và vừa vốn trước đây phải chờ nhân viên biết ngoại ngữ đi làm mới trả lời được, lợi ích khi rào cản triển khai hạ xuống quả thật rất lớn.',
  },
  {
    ruby: 'ところが、商品[しょうひん]の破損[はそん]や予約[よやく]の二重[にじゅう]請求[せいきゅう]といったトラブルの場面[ばめん]では、機械[きかい]翻訳[ほんやく]だけに頼[たよ]った対応[たいおう]が思[おも]わぬ火種[ひだね]を生[う]むことがある。',
    vi: 'Thế nhưng, trong các tình huống sự cố như hàng bị hỏng hay tính tiền đặt phòng hai lần, cách phản hồi chỉ trông cậy vào dịch máy đôi khi lại châm ngòi mâu thuẫn không ngờ.',
  },
  {
    ruby: '日本語[にほんご]の丁寧[ていねい]な言[い]い回[まわ]しをそのまま直訳[ちょくやく]すると、相手[あいて]の言語[げんご]圏[けん]では責任[せきにん]を曖昧[あいまい]にして逃[に]げているように響[ひび]く場合[ばあい]があるためだ。',
    vi: 'Bởi khi dịch sát nghĩa nguyên văn các cách nói lịch sự vòng vo của tiếng Nhật, trong văn hóa ngôn ngữ của đối phương câu chữ ấy lại dễ mang sắc thái né tránh, lập lờ trách nhiệm.',
  },
  {
    ruby: '逆[ぎゃく]に、怒[いか]りや不安[ふあん]を強[つよ]い表現[ひょうげん]で訴[うった]えてきた海外[かいがい]の顧客[こきゃく]の文面[ぶんめん]が、翻訳[ほんやく]を通[とお]して実際[じっさい]以上[いじょう]に攻撃[こうげき]的[てき]に映[うつ]り、担当[たんとう]者[しゃ]が萎縮[いしゅく]してしまう事例[じれい]も報告[ほうこく]されている。',
    vi: 'Ngược lại, cũng có nhiều trường hợp tin nhắn bày tỏ lo âu hay bức xúc bằng từ ngữ mạnh của khách nước ngoài qua bản dịch lại trở nên gay gắt quá mức thực tế, khiến nhân viên phụ trách bị chùn bước.',
  },
  {
    ruby: '双方[そうほう]に悪意[あくい]がないにもかかわらず、自動[じどう]翻訳[ほんやく]の微細[びさい]な語調[ごちょう]のずれが積[つ]み重[かさ]なり、解決[かいけつ]まで余計[よけい]な時間[じかん]を費[つい]やすのである。\n\n',
    vi: 'Dù đôi bên không có ác ý, những sai lệch tinh vi về sắc thái giọng điệu từ dịch tự động chồng chất lên nhau khiến việc giải quyết tốn thêm thời gian đáng tiếc.',
  },
  {
    ruby: 'ある旅行[りょこう]会社[がいしゃ]のサポート部門[ぶもん]では、こうした失敗[しっぱい]を踏[ふ]まえ、一次[いちじ]受付[うけつけ]と事実[じじつ]確認[かくにん]の整理[せいり]をAI[エーアイ]に任[まか]せる一方[いっぽう]、謝罪[しゃざい]や補償[ほしょう]の交渉[こうしょう]は必[かなら]ず人間[にんげん]が引[ひ]き継[つ]ぐ体制[たいせい]に改[あらた]めた。',
    vi: 'Rút kinh nghiệm từ những va vấp ấy, bộ phận hỗ trợ của một công ty du lịch đã chuyển sang cơ chế giao khâu tiếp nhận ban đầu và sắp xếp thông tin sự việc cho AI, còn phần xin lỗi và thương lượng bồi thường nhất định do con người tiếp quản.',
  },
  {
    ruby: 'また、翻訳[ほんやく]前[まえ]の日本語[にほんご]を「誰[だれ]が・いつ・何[なに]をするか」が明確[めいかく]な短[みじか]い文[ぶん]に整[ととの]える社内[しゃない]研修[けんしゅう]を続[つづ]けたことで、誤解[ごかい]による再[さい]クレームが目立[めだ]って減[へ]ったという。',
    vi: 'Ngoài ra, nhờ duy trì đào tạo nội bộ cách viết gọn câu tiếng Nhật trước khi dịch sao cho rõ "ai, khi nào, làm gì", số khiếu nại lặp lại do hiểu lầm đã giảm đi rõ rệt.',
  },
  {
    ruby: '機械[きかい]に丸投[まるな]げするのではなく、人間[にんげん]側[がわ]が伝[つた]え方[かた]の設計[せっけい]を見直[みなお]した点[てん]が功[こう]を奏[そう]した例[れい]と言[い]える。\n\n',
    vi: 'Đây có thể xem là ví dụ thành công nhờ con người chủ động rà soát lại cách thiết kế diễn đạt thay vì phó mặc toàn bộ cho máy móc.',
  },
  {
    ruby: '顧客[こきゃく]がトラブル時[じ]に求[もと]めているのは、文法[ぶんぽう]的[てき]に正[ただ]しい外国語[がいこくご]そのものではなく、「自分[じぶん]の困[こま]りごとを真剣[しんけん]に受[う]け止[と]めてもらえた」という安心[あんしん]感[かん]である。',
    vi: 'Điều khách hàng mong chờ lúc gặp sự cố không đơn thuần là ngoại ngữ chuẩn ngữ pháp, mà là cảm giác yên tâm rằng "nỗi phiền toái của mình đã được lắng nghe nghiêm túc".',
  },
  {
    ruby: 'どれだけ精度[せいど]が向上[こうじょう]しても、相手[あいて]の立場[たちば]を想像[そうぞう]し責任[せきにん]を引[ひ]き受[う]ける姿勢[しせい]までは技術[ぎじゅつ]に代[か]わらせることはできない。',
    vi: 'Dù độ chính xác có tiến bộ tới đâu, thái độ đặt mình vào hoàn cảnh đối phương và nhận trách nhiệm vẫn là điều công nghệ không thể gánh thay.',
  },
  {
    ruby: 'AI[エーアイ]翻訳[ほんやく]の速[はや]さを生[い]かしつつ、言葉[ことば]の裏[うら]にある感情[かんじょう]や文化[ぶんか]の違[ちが]いをくみ取[と]る人間[にんげん]の役割[やくわり]を丁寧[ていねい]に切[き]り分[わ]けることが、信頼[しんらい]される多言語[たげんご]対応[たいおう]の土台[どだい]になる。',
    vi: 'Vừa tận dụng tốc độ của dịch AI, vừa phân định cẩn thận vai trò của con người trong việc thấu hiểu cảm xúc và khác biệt văn hóa đằng sau câu chữ — đó mới là nền tảng của dịch vụ đa ngôn ngữ đáng tin cậy.',
  },
];

// --- N2 CHOUBUN 7: Urban Micro-Parks (Pocket Parks) & Heat Island Mitigation ---
const N2_CB7_SENTS: readonly BaseSentence[] = [
  {
    ruby: 'コンクリートやアスファルトに覆[おお]われた大都市[だいとし]では、夏[なつ]の昼間[ひるま]に蓄[たくわ]えられた熱[ねつ]が夜間[やかん]も冷[さ]めにくいヒートアイランド現象[げんしょう]が年々[ねんねん]強[つよ]まっている。',
    vi: 'Tại các đô thị lớn phủ kín bê tông và nhựa đường, hiện tượng đảo nhiệt — nơi sức nóng tích tụ ban ngày khó hạ xuống cả vào ban đêm — đang mạnh lên theo từng năm.',
  },
  {
    ruby: '対策[たいさく]として大規模[だいきぼ]な公園[こうえん]を新[あら]たに造[つく]ることが理想[りそう]とされてきたが、建物[たてもの]が密集[みっしゅう]した既成[きせい]市街地[しがいち]ではまとまった土地[とち]の確保[かくほ]も買収[ばいしゅう]費用[ひよう]も現実[げんじつ]的[てき]ではない。',
    vi: 'Việc xây mới các công viên quy mô lớn vốn được coi là giải pháp lý tưởng, nhưng ở các khu nội đô nhà cửa san sát, cả việc gom quỹ đất liền mảnh lẫn chi phí giải tỏa đều không khả thi.',
  },
  {
    ruby: 'その結果[けっか]、住民[じゅうみん]の多[おお]くは自宅[じたく]の近[ちか]くで木陰[こかげ]を得[え]られないまま、エアコンの電力[でんりょく]消費[しょうひ]に頼[たよ]らざるを得[え]ない日々[ひび]を送[おく]っている。\n\n',
    vi: 'Hệ quả là phần đông cư dân phải trải qua những ngày không có bóng cây gần nhà và buộc phải trông cậy vào điện năng điều hòa.',
  },
  {
    ruby: 'そこで近年[きんねん]、建築[けんちく]や都市[とし]計画[けいかく]の分野[ぶんや]で再評価[さいひょうか]されているのが、住宅[じゅうたく]やビルの隙間[すきま]にある小[ちい]さな空[あ]き地[ち]を活用[かつよう]した「ポケットパーク」である。',
    vi: 'Vì vậy những năm gần đây, điều đang được đánh giá lại trong lĩnh vực kiến trúc và quy hoạch đô thị là "công viên bỏ túi" tận dụng những khoảng đất trống nhỏ xen giữa nhà ở và cao ốc.',
  },
  {
    ruby: '一[ひと]つあたりの面積[めんせき]は数十[すうじゅう]平方[へいほう]メートルほどと小[ちい]さいが、地面[じめん]を雨[あめ]が染[し]み込[こ]む舗装[ほそう]に変[か]え、木陰[こかげ]をつくる落葉[らくよう]樹[じゅ]とベンチを置[お]くだけで、周囲[しゅうい]の体感[たいかん]温度[おんど]を下[さ]げる効果[こうか]が確[たし]かめられている。',
    vi: 'Diện tích mỗi điểm chỉ chừng vài chục mét vuông, nhưng chỉ cần thay mặt nền bằng vật liệu thấm nước mưa và đặt thêm cây tán rụng lá tạo bóng râm cùng ghế băng, hiệu quả hạ nhiệt độ cảm nhận xung quanh đã được kiểm chứng.',
  },
  {
    ruby: 'さらに、そうした小[ちい]さな緑地[りょくち]を街[まち]の中[なか]に点々[てんてん]と配置[はいち]すれば、買[か]い物[もの]帰[がえ]りの高齢者[こうれいしゃ]やベビーカーを押[お]す親[おや]が炎天下[えんてんか]にひと息[いき]つける避難[ひなん]場所[ばしょ]としても機能[きのう]する。',
    vi: 'Hơn nữa, nếu bố trí rải rác nhiều mảng xanh nhỏ như vậy trong phố, chúng còn đóng vai trò điểm trú chân giúp người cao tuổi đi chợ về hay cha mẹ đẩy xe nôi nghỉ lấy hơi giữa trời nắng gắt.',
  },
  {
    ruby: '大規模[だいきぼ]な公園[こうえん]が点[てん]の涼[すず]しさだとすれば、数[かず]多[おお]くのポケットパークは街[まち]全体[ぜんたい]に風[かぜ]の通[とお]り道[みち]を編[あ]む仕掛[しか]けとも言[い]える。\n\n',
    vi: 'Nếu công viên lớn là một điểm mát cục bộ, thì nhiều công viên bỏ túi nối nhau có thể ví như mạng lưới dệt nên luồng gió xuyên khắp phố phường.',
  },
  {
    ruby: 'ただし、ポケットパークは整備[せいび]して終[お]わりではない。',
    vi: 'Tuy nhiên, công viên bỏ túi không phải cứ xây dựng xong là hết chuyện.',
  },
  {
    ruby: '規模[きぼ]が小[ちい]さく数[かず]が多[おお]い分[ぶん]、自治体[じちたい]の職員[しょくいん]だけでは落[お]ち葉[ば]の清掃[せいそう]や水[みず]やり、防犯[ぼうはん]の見守[みまも]りに手[て]が回[まわ]りにくく、放置[ほうち]されれば雑草[ざっそう]やごみがたまる迷惑[めいわく]空間[くうかん]へ早変[はやが]わりしてしまう。',
    vi: 'Vì quy mô nhỏ mà số lượng phân tán nhiều, chỉ riêng nhân sự chính quyền rất khó xoay xở việc quét lá rụng, tưới cây và trông coi an ninh; nếu bị bỏ mặc, nơi này sẽ nhanh chóng biến thành điểm cỏ dại và rác thải gây phiền toái.',
  },
  {
    ruby: '実際[じっさい]に心地[ここち]よく保[たも]たれている事例[じれい]を見[み]ると、計画[けいかく]段階[だんかい]から近隣[きんりん]の町内会[ちょうないかい]や商店[しょうてん]と相談[そうだん]し、花壇[かだん]の手入[てい]れやベンチの配置[はいち]を住民[じゅうみん]自身[じしん]が決[き]める仕組[しく]みを持[も]っている。',
    vi: 'Quan sát các trường hợp được duy trì dễ chịu trên thực tế, có thể thấy họ có cơ chế trao đổi với tổ dân phố và cửa hàng lân cận ngay từ giai đoạn quy hoạch, để chính cư dân tự quyết việc chăm bồn hoa hay đặt ghế.',
  },
  {
    ruby: '自[みずか]ら関[かか]わって作[つく]った場[ば]だからこそ愛着[あいちゃく]が湧[わ]き、日々[ひび]のさりげない目配[めくば]りが防犯[ぼうはん]と清潔[せいけつ]さを支[ささ]える循環[じゅんかん]が生[う]まれるのである。\n\n',
    vi: 'Chính vì là nơi tự tay tham gia tạo dựng nên sự gắn bó nảy nở, sinh ra vòng tuần hoàn nơi ánh mắt quan tâm hằng ngày nâng đỡ cả an ninh lẫn sự sạch sẽ.',
  },
  {
    ruby: '猛暑[もうしょ]に強[つよ]い街[まち]をつくるうえで、大[おお]きな再開発[さいかいはつ]だけを待[ま]つ必要[ひつよう]はない。',
    vi: 'Để kiến tạo đô thị vững vàng trước nắng nóng khắc nghiệt, không cần phải ngồi chờ những dự án tái thiết quy mô khổng lồ.',
  },
  {
    ruby: '身近[みぢか]な隙間[すきま]に緑[みどり]を植[う]え、それを地域[ちいき]の人[ひと]たちが自分[じぶん]たちの庭[にわ]のように世話[せわ]し続[つづ]けられる体制[たいせい]を築[きず]くことこそが、都市[とし]の快適[かいてき]さを底上[そこあ]げする確[たし]かな一歩[いっぽ]になる。',
    vi: 'Trồng mảng xanh vào những khoảng trống gần gũi và xây dựng cơ chế để cư dân địa phương tiếp tục chăm sóc như khu vườn của chính mình mới chính là bước đi vững chắc nâng tầm sự dễ chịu cho đô thị.',
  },
];

// --- N2 CHOUBUN 8: Flexible Childcare & Mid-Career Retention ---
const N2_CB8_SENTS: readonly BaseSentence[] = [
  {
    ruby: '育児[いくじ]休業[きゅうぎょう]の取得[しゅとく]率[りつ]や時短[じたん]勤務[きんむ]制度[せいど]の導入[どうにゅう]率[りつ]は年々[ねんねん]上[あ]がり、子育[こそだ]てと仕事[しごと]の両立[りょうりつ]環境[かんきょう]は表面上[ひょうめんじょう]整[ととの]いつつある。',
    vi: 'Tỷ lệ nghỉ thai sản nuôi con và tỷ lệ áp dụng chế độ làm rút ngắn giờ tăng theo từng năm, khiến môi trường cân bằng giữa nuôi con và công việc nhìn bề ngoài có vẻ đang dần hoàn thiện.',
  },
  {
    ruby: 'しかし現場[げんば]の声[こえ]を聞[き]くと、子[こ]どもが保育園[ほいくえん]に通[かよ]い始[はじ]めた直後[ちょくご]の「急[きゅう]な発熱[はつねつ]による呼[よ]び出[だ]し」や「決[き]まった時刻[じこく]までのお迎[むか]え」に追[お]われ、中堅[ちゅうけん]社員[しゃいん]が昇進[しょうしん]や責任[せきにん]ある役割[やくわり]を諦[あきら]めてしまう例[れい]が今[いま]も後[あと]を絶[た]たない。',
    vi: 'Thế nhưng lắng nghe tiếng nói thực tế, những trường hợp nhân viên nòng cốt phải từ bỏ thăng tiến hay vị trí trọng trách vì quay cuồng với "cuộc gọi báo con sốt đột xuất" hay "giờ đón con cố định" ngay khi con bắt đầu đi nhà trẻ vẫn xảy ra liên tiếp.',
  },
  {
    ruby: '復職[ふくしょく]自体[じたい]は実現[じつげん]できても、その先[さき]のキャリアを描[えが]きにくいという「復帰[ふっき]後[ご]の壁[かべ]」が新[あら]たな課題[かだい]として浮[う]かび上[あ]がっているのだ。\n\n',
    vi: 'Dù bản thân việc quay lại làm việc đã khả thi, "bức tường hậu trở lại" khiến họ khó hoạch định lộ trình nghề nghiệp tiếp theo đang nổi lên như một thách thức mới.',
  },
  {
    ruby: '背景[はいけい]には、時短[じたん]勤務[きんむ]を選[えら]んだ社員[しゃいん]に対[たい]し、会社[かいしゃ]側[がわ]が善意[ぜんい]から補助[ほじょ]的[てき]な業務[ぎょうむ]ばかりを割[わ]り当[あ]ててしまう構造[こうぞう]がある。',
    vi: 'Đằng sau đó là một cơ chế mà phía công ty, xuất phát từ thiện ý, lại chỉ phân công các công việc phụ trợ cho nhân viên chọn chế độ làm giảm giờ.',
  },
  {
    ruby: '負担[ふたん]を軽[かる]くしようとした配慮[はいりょ]のはずが、結果[けっか]として重要[じゅうよう]な判断[はんだん]や顧客[こきゃく]折衝[せっしょう]の経験[けいけん]を積[つ]む機会[きかい]を奪[うば]い、本人[ほんにん]の意欲[いよく]と成長[せいちょう]を止[と]めてしまうのである。',
    vi: 'Sự quan tâm vốn nhằm giảm bớt áp lực rốt cuộc lại tước đi cơ hội tích lũy kinh nghiệm ra quyết định quan trọng hay thương lượng với khách hàng, làm chững lại động lực và sự phát triển của chính họ.',
  },
  {
    ruby: 'しかも、特定[とくてい]の個人[こじん]にしか進[すす]められない仕事[しごと]のやり方[かた]が残[のこ]っている職場[しょくば]ほど、急[きゅう]な早退[そうたい]が周囲[しゅうい]への迷惑[めいわく]として意識[いしき]されやすく、当事者[とうじしゃ]を精神[せいしん]的[てき]に追[お]い詰[つ]める。\n\n',
    vi: 'Hơn nữa, nơi làm việc nào còn giữ kiểu làm chỉ một cá nhân cụ thể mới xử lý được thì việc xin về sớm đột xuất càng dễ bị nhìn là gây phiền cho xung quanh, dồn người trong cuộc vào áp lực tinh thần.',
  },
  {
    ruby: '一方[いっぽう]、人材[じんざい]の定着[ていちゃく]に成功[せいこう]している企業[きぎょう]では、勤務[きんむ]時間[じかん]を中抜[なかな]けして夕暮[ゆうぐ]れに子[こ]どもを迎[むか]えに行[い]ける柔軟[じゅうなん]な働[はたら]き方[かた]や、病児[びょうじ]保育[ほいく]の利用[りよう]補助[ほじょ]を組[く]み合[あ]わせている。',
    vi: 'Trong khi đó, những doanh nghiệp giữ chân nhân sự thành công kết hợp hình thức làm việc linh hoạt cho phép tách quãng giờ để đi đón con buổi chiều cùng hỗ trợ chi phí gửi trẻ ốm.',
  },
  {
    ruby: 'それに加[くわ]えて重要[じゅうよう]なのが、業務[ぎょうむ]の進行[しんこう]状況[じょうきょう]を日頃[ひごろ]からチームで可視化[かしか]し、誰[だれ]かが急[きゅう]に抜[ぬ]けても別[べつ]のメンバーが迷[まよ]わず引[ひ]き継[つ]げる体制[たいせい]を整[ととの]えることだ。',
    vi: 'Cộng thêm vào đó, điều quan trọng không kém là thường ngày minh bạch hóa tiến độ công việc trong nhóm để bất kỳ ai rời đi đột xuất cũng có đồng đội tiếp nhận ngay mà không lúng túng.',
  },
  {
    ruby: '実際[じっさい]、こうした属人[ぞくじん]化[か]の解消[かいしょう]は、介護[かいご]や突然[とつぜん]の体調[たいちょう]不良[ふりょう]に見舞[みま]われた他[た]の社員[しゃいん]にも大[おお]きな助[たす]けとなり、組織[そしき]全体[ぜんたい]の対応[たいおう]力[りょく]を高[たか]める結果[けっか]につながっている。',
    vi: 'Thực tế, việc xóa bỏ sự phụ thuộc vào một cá nhân như vậy còn là chỗ dựa lớn cho các nhân viên khác khi gặp chuyện chăm sóc người thân hay ốm đau bất ngờ, giúp nâng cao năng lực ứng biến của toàn tổ chức.',
  },
  {
    ruby: '会議[かいぎ]の終了[しゅうりょう]時刻[じこく]を厳守[げんしゅ]したり、業務[ぎょうむ]の優先[ゆうせん]順位[じゅんい]を明確[めいかく]にしたりする習慣[しゅうかん]が根付[ねづ]けば、残業[ざんぎょう]を前提[ぜんてい]としない生産[せいさん]性[せい]の高[たか]い職場[しょくば]へと自然[しぜん]に変[か]わっていく。\n\n',
    vi: 'Nếu thói quen tuân thủ chặt giờ kết thúc cuộc họp và phân rõ thứ tự ưu tiên công việc bén rễ, nơi làm việc sẽ tự nhiên chuyển mình sang năng suất cao mà không mặc định phải tăng ca.',
  },
  {
    ruby: '子育[こそだ]て支援[しえん]を「一部[いちぶ]の社員[しゃいん]への特別[とくべつ]扱[あつか]い」として捉[とら]えているうちは、本質[ほんしつ]的[てき]な改善[かいぜん]は進[すす]まない。',
    vi: 'Chừng nào hỗ trợ nuôi con vẫn bị xem là "sự ưu ái riêng cho một bộ phận nhân viên", cải thiện thực chất sẽ khó tiến triển.',
  },
  {
    ruby: '長[なが]い職業[しょくぎょう]人生[じんせい]の中[なか]では、誰[だれ]もが時間[じかん]や体力[たいりょく]に制限[せいげん]を抱[かか]える時期[じき]を経験[けいけん]し得[う]るからだ。',
    vi: 'Bởi trong chặng đường nghề nghiệp dài, bất cứ ai cũng có thể trải qua giai đoạn bị giới hạn về thời gian hay sức khỏe.',
  },
  {
    ruby: '制約[せいやく]のある人[ひと]でも力[ちから]を発揮[はっき]できるよう業務[ぎょうむ]の設計[せっけい]そのものを見直[みなお]すことこそ、結果[けっか]的[てき]にすべての働[はたら]き手[て]と企業[きぎょう]の未来[みらい]を守[まも]る投資[とうし]なのである。',
    vi: 'Việc rà soát lại chính cách thiết kế công việc để ngay cả người có ràng buộc thời gian vẫn phát huy được năng lực mới là khoản đầu tư bảo vệ tương lai của mọi người lao động lẫn doanh nghiệp.',
  },
];

const N2_PART2_ITEMS: RawExtraReadingItem[] = [
  // N2-5a
  {
    id: 'q-ext-n2-choubun-5a',
    level: 'N2',
    tier: 3,
    tierLabel: 'Trường văn N2 (Chōbun)',
    prompt: '本文によると、「日帰り周遊型」の観光が地元の不満を生みやすい理由は何か。',
    sentences: withEvidence(N2_CB5_SENTS, {
      4: '一つの景色を撮るためだけに大型バスが押し寄せ、数十分で次の街へ移動',
      5: '渋滞や清掃費用といった負担ばかりが地元に残る一方、経済効果は限定的',
    }),
    glossary: [
      { word: '散乱', reading: 'さんらん', hv: 'TÁN LOẠN', meaning: 'vương vãi bừa bãi' },
      { word: '押し寄せ', reading: 'おしよせ', hv: 'ÁP KÝ', meaning: 'kéo đến ùn ùn, tràn tới', isKey: true },
      { word: '限定的', reading: 'げんていてき', hv: 'HẠN ĐỊNH ĐÍCH', meaning: 'mang tính hạn chế, nhỏ hẹp', isKey: true },
      { word: '募る', reading: 'つのる', hv: 'MỘ', meaning: 'dâng cao, tích tụ thêm (bất mãn, lo âu)' },
      { word: '悪循環', reading: 'あくじゅんかん', hv: 'ÁC TUẦN HOÀN', meaning: 'vòng luẩn quẩn tiêu cực', isKey: true },
    ],
    signpostTip: 'Bám từ nối chỉ kết quả 「その結果、〜負担ばかりが残る一方、〜限定的」 ở câu cuối đoạn 2!',
    options: [
      '渋滞や清掃などの負担が地元に偏る割に、宿泊や消費による経済的な恩恵が小さいから。',
      '大型バスの通行が禁止され、観光客が路線バスしか使えなくなってしまったから。',
      '観光客が地元に何日も滞在しすぎるため、住民が宿や飲食店を利用できなくなるから。',
      'SNSでの写真投稿が減り、有名な歴史地区の知名度が急激に下がってしまったから。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy sai chi tiết đoạn 1–2: xe buýt lớn vẫn kéo tới ùn ùn gây tắc đường, không hề bị cấm.',
      'Bẫy đảo ngược bản chất: đây là kiểu đi về trong ngày chỉ ở lại vài chục phút, không phải lưu trú quá dài ngày.',
      'Bẫy ngược đoạn 2: chính việc đổ xô chụp ảnh điểm hot trên SNS mới gây quá tải cục bộ.',
    ],
    explanation: 'Câu 5 chỉ rõ: du lịch chạy vòng trong ngày để lại ùn tắc và chi phí dọn rác cho địa phương trong khi nguồn thu lưu trú và mua sắm bản địa lại quá ít ỏi.',
    cardDraft: {
      front: '悪循環',
      reading: 'あくじゅんかん',
      meaning: 'Vòng luẩn quẩn tiêu cực (hệ quả xấu nối tiếp nhau)',
      example: '負担ばかりが地元に残り、住民の不満が募る悪循環に陥りやすい。',
      exampleReading: 'ふたんばかりがじもとにのこり、じゅうみんのふまんがつのるあくじゅんかんにおちいりやすい。',
      exampleMeaning: 'Chỉ toàn gánh nặng đọng lại địa phương, dễ rơi vào vòng luẩn quẩn khiến người dân bất mãn.',
      notes: 'Hán Việt: ÁC TUẦN HOÀN. Thường đi với 悪循環に陥る (rơi vào vòng luẩn quẩn).',
      kind: 'Từ vựng',
    },
  },
  // N2-5b
  {
    id: 'q-ext-n2-choubun-5b',
    level: 'N2',
    tier: 3,
    tierLabel: 'Trường văn N2 (Chōbun)',
    prompt: '持続可能な観光を実現するために、筆者が最も重要だと述べていることは何か。',
    sentences: withEvidence(N2_CB5_SENTS, {
      9: '訪問客の総数を追うのをやめ、季節と時間帯を分散させながら一人あたりの価値を高める',
      11: '迎える側の誇りと暮らしが守られてこそ長く続く',
      12: 'どれだけ多くの人を呼ぶかから、どれだけ深く土地に関わってもらうかへ物差しを切り替える',
    }),
    glossary: [
      { word: '打開', reading: 'だかい', hv: 'ĐẢ KHAI', meaning: 'phá vỡ thế bế tắc', isKey: true },
      { word: '閑散期', reading: 'かんさんき', hv: 'NHÀN TÁN KỲ', meaning: 'mùa thấp điểm vắng khách', isKey: true },
      { word: '分散', reading: 'ぶんさん', hv: 'PHÂN TÁN', meaning: 'phân tán, dàn trải đều', isKey: true },
      { word: '誇り', reading: 'ほこり', hv: 'KHOA', meaning: 'niềm tự hào' },
      { word: '切り替える', reading: 'きりかえる', hv: 'THIẾT THẾ', meaning: 'chuyển đổi hẳn sang hướng mới' },
    ],
    signpostTip: 'Đọc câu kết đoạn 4: công thức 「『A』から『B』へ、物差しそのものを切り替える」 gói trọn chủ đề toàn bài!',
    options: [
      '人数を増やす競争をやめ、時期を分散しつつ住民の生活を守り深い滞在体験を育てること。',
      '観光収入を最大化するため、住民に不便を我慢してもらい人気季節の受け入れを倍増すること。',
      'オーバーツーリズムを防ぐため、海外からの旅行客の入国や予約を全面的に制限すること。',
      '早朝や冬期の企画はやめ、最も人気のある有名スポットの駐車場をさらに拡張すること。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy trái câu 9: tác giả khẳng định du lịch chỉ bền khi đời sống và niềm tự hào của cư dân bản địa được bảo vệ.',
      'Bẫy cực đoan hóa: bài không đề xuất cấm khách nước ngoài mà đề xuất điều phối thời điểm và kéo dài chiều sâu lưu trú.',
      'Bẫy ngược đoạn 3: ví dụ thị trấn cảng thành công chính nhờ tổ chức tour sáng sớm và mùa đông thấp điểm.',
    ],
    explanation: 'Đoạn 3–4 chốt lại: cần bỏ cuộc đua số lượng, phân tán mùa và khung giờ để vừa giữ yên bình cho cư dân vừa mang lại trải nghiệm gắn bó sâu sắc.',
    cardDraft: {
      front: '閑散期',
      reading: 'かんさんき',
      meaning: 'Mùa vắng khách, mùa thấp điểm',
      example: '閑散期の冬に郷土料理を仕込む体験を予約制で整えた。',
      exampleReading: 'かんさんきのふゆにきょうどりょうりをしこむたいけんをよやくせいでととのえた。',
      exampleMeaning: 'Họ tổ chức trải nghiệm làm món địa phương theo diện đặt trước vào mùa đông vắng khách.',
      notes: 'Hán Việt: NHÀN TÁN KỲ. Đối lập: 繁忙期 (はんぼうき: mùa cao điểm).',
      kind: 'Từ vựng',
    },
  },

  // N2-6a
  {
    id: 'q-ext-n2-choubun-6a',
    level: 'N2',
    tier: 3,
    tierLabel: 'Trường văn N2 (Chōbun)',
    prompt: 'トラブル対応をAI翻訳だけに頼った場合、どのような問題が起きやすいと述べられているか。',
    sentences: withEvidence(N2_CB6_SENTS, {
      4: '日本語の丁寧な言い回しを直訳すると責任を曖昧にして逃げているように響く',
      5: '海外顧客の文面が実際以上に攻撃的に映り、担当者が萎縮してしまう',
    }),
    glossary: [
      { word: '照会', reading: 'しょうかい', hv: 'CHIẾU HỘI', meaning: 'tra cứu, đối chiếu thông tin' },
      { word: '火種', reading: 'ひだね', hv: 'HỎA CHỦNG', meaning: 'mầm mống xung đột, ngòi nổ', isKey: true },
      { word: '直訳', reading: 'ちょくやく', hv: 'TRỰC DỊCH', meaning: 'dịch sát chữ từng từ', isKey: true },
      { word: '文面', reading: 'ぶんめん', hv: 'VĂN DIỆN', meaning: 'nội dung câu chữ trong thư/tin nhắn' },
      { word: '萎縮', reading: 'いしゅく', hv: 'ỦY SÚC', meaning: 'co rúm, chùn bước vì áp lực', isKey: true },
    ],
    signpostTip: 'Đọc đoạn 2 sau 「ところが」: chú ý cả hai chiều sai lệch (phía tiếng Nhật dịch ra → có vẻ né trách nhiệm; phía ngoại ngữ dịch về → có vẻ quá gay gắt).',
    options: [
      '表現の文化差が直訳で歪み、責任回避に見えたり過度に攻撃的に伝わったりして誤解を深める。',
      'システムが24時間稼働できないため、配送状況の照会さえ返信が数日遅れてしまう。',
      'AI翻訳が勝手に補償金額を決めてしまい、企業に多額の金銭的損害が生じる。',
      '海外の顧客が日本語の文法ミスを指摘し、商品の返品手順が一切通じなくなる。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy trái đoạn 1: với các câu hỏi theo mẫu như kiểm tra giao hàng, AI phản hồi tức thì 24 giờ rất tốt.',
      'Bẫy suy diễn ngoài bài: bài không nói AI tự ý quyết định tiền bồi thường.',
      'Bẫy nhầm nội dung: vấn đề không nằm ở lỗi ngữ pháp của thủ tục trả hàng mà ở sắc thái cảm xúc và văn hóa khi dịch sự cố.',
    ],
    explanation: 'Đoạn 2 nêu hai chiều lệch nghĩa: lời lịch sự tiếng Nhật khi dịch thẳng nghe như né tránh trách nhiệm, còn lời bức xúc của khách nước ngoài dịch ngược lại quá gay gắt làm nhân viên chùn bước.',
    cardDraft: {
      front: '萎縮',
      reading: 'いしゅく',
      meaning: 'Co rúm lại, chùn bước mất tự tin vì áp lực',
      example: '相手が実際以上に攻撃的に映り、担当者が萎縮してしまう。',
      exampleReading: 'あいてがじっさいいじょうにこうげきてきにうつり、たんとうしゃがいしゅくしてしまう。',
      exampleMeaning: 'Đối phương hiện lên gay gắt hơn thực tế khiến nhân viên phụ trách bị chùn bước.',
      notes: 'Hán Việt: ỦY SÚC. Dùng cho cả tâm lý lẫn kinh tế (消費が萎縮する).',
      kind: 'Từ vựng',
    },
  },
  // N2-6b
  {
    id: 'q-ext-n2-choubun-6b',
    level: 'N2',
    tier: 3,
    tierLabel: 'Trường văn N2 (Chōbun)',
    prompt: '多言語カスタマーサポートにおけるAI翻訳の活用について、筆者の主張に最も近いものはどれか。',
    sentences: withEvidence(N2_CB6_SENTS, {
      7: '一次受付と事実確認をAIに任せる一方、謝罪や補償の交渉は必ず人間が引き継ぐ',
      10: '文法的に正しい外国語そのものではなく、真剣に受け止めてもらえたという安心感',
      12: 'AIの速さを生かしつつ、感情や文化の違いをくみ取る人間の役割を丁寧に切り分ける',
    }),
    glossary: [
      { word: '補償', reading: 'ほしょう', hv: 'BỔ THƯỜNG', meaning: 'bồi thường thiệt hại', isKey: true },
      { word: '引き継ぐ', reading: 'ひきつぐ', hv: 'DẪN KẾ', meaning: 'tiếp quản, nhận bàn giao', isKey: true },
      { word: 'くみ取る', reading: 'くみとる', hv: 'CẤP THỦ', meaning: 'thấu hiểu, nắm bắt ý ẩn sau lời nói', isKey: true },
      { word: '切り分ける', reading: 'きりわける', hv: 'THIẾT PHÂN', meaning: 'phân tách rõ ranh giới vai trò' },
      { word: '土台', reading: 'どだい', hv: 'THỔ ĐÀI', meaning: 'nền tảng, móng' },
    ],
    signpostTip: 'Câu cuối dùng công thức 「AIの〜を生かしつつ、人間の役割を切り分ける」 — tránh cả 2 cực đoan "bỏ AI" lẫn "giao hết cho AI"!',
    options: [
      '定型処理や初動の速さはAIに任せ、感情や文化への配慮が要る交渉は人間が担うべきだ。',
      '誤解を防ぐため、多言語の顧客対応からAI翻訳を撤廃しすべてネイティブ社員に戻すべきだ。',
      '翻訳精度が上がれば感情の行き違いも消えるため、謝罪や補償もAIで自動化すべきだ。',
      '社内研修で日本語の表現を複雑に磨き、顧客には敬語のニュアンスを学んでもらうべきだ。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy cực đoan hóa: tác giả vẫn khẳng định cần tận dụng tốc độ của AI cho khâu định dạng và tiếp nhận đầu tiên.',
      'Bẫy trái đoạn 3–4: công ty du lịch giao khâu xin lỗi và bồi thường cho con người; khách cần sự an tâm được lắng nghe thực sự.',
      'Bẫy ngược câu 7: đào tạo nội bộ hướng dẫn viết tiếng Nhật NGẮN, RÕ ai-khi nào-làm gì chứ không viết phức tạp.',
    ],
    explanation: 'Đoạn 3–4 kết luận: cần phân vai rõ ràng — AI lo tốc độ tiếp nhận và việc theo mẫu, còn con người đảm nhận phần thấu hiểu cảm xúc, văn hóa khi xin lỗi và thương lượng.',
    cardDraft: {
      front: 'くみ取る',
      reading: 'くみとる',
      meaning: 'Thấu hiểu, nắm bắt tâm tư/hàm ý ẩn sau câu chữ',
      example: '言葉の裏にある感情や文化の違いをくみ取る役割が重要だ。',
      exampleReading: 'ことばのうらにあるかんじょうやぶんかのちがいをくみとるやくわりがじゅうようだ。',
      exampleMeaning: 'Vai trò thấu hiểu cảm xúc và khác biệt văn hóa sau câu chữ rất quan trọng.',
      notes: 'Cụm kinh điển N2–N1: 相手の気持ちをくみ取る / 意図をくみ取る.',
      kind: 'Từ vựng',
    },
  },

  // N2-7a
  {
    id: 'q-ext-n2-choubun-7a',
    level: 'N2',
    tier: 3,
    tierLabel: 'Trường văn N2 (Chōbun)',
    prompt: '既成市街地の暑さ対策としてポケットパークが注目される理由は何か。',
    sentences: withEvidence(N2_CB7_SENTS, {
      1: '建物が密集した既成市街地ではまとまった土地の確保も買収費用も現実的ではない',
      3: '住宅やビルの隙間にある小さな空き地を活用したポケットパーク',
      4: '雨が染み込む舗装と落葉樹・ベンチを置くだけで体感温度を下げる効果が確かめられている',
    }),
    glossary: [
      { word: '密集', reading: 'みっしゅう', hv: 'MẬT TẬP', meaning: 'san sát, tập trung dày đặc', isKey: true },
      { word: '買収', reading: 'ばいしゅう', hv: 'MÃI THU', meaning: 'mua lại (đất đai, doanh nghiệp)' },
      { word: '舗装', reading: 'ほそう', hv: 'PHỐ TRANG', meaning: 'lát mặt đường, lát nền', isKey: true },
      { word: '落葉樹', reading: 'らくようじゅ', hv: 'LẠC DIỆP THỤ', meaning: 'cây rụng lá theo mùa' },
      { word: '体感温度', reading: 'たいかんおんど', hv: 'THỂ CẢM ÔN ĐỘ', meaning: 'nhiệt độ cảm nhận thực tế', isKey: true },
    ],
    signpostTip: 'Nối câu 2 đoạn 1 (khó khăn của công viên lớn) với đoạn 2 sau 「そこで」 (ưu điểm thực tế của công viên bỏ túi)!',
    options: [
      '広い土地の買収が難しい密集地でも隙間を生かして体感温度を下げ、休憩の場も作れるから。',
      'コンクリートを一切使わずに街全体のビルを建て替えられるから。',
      '面積が小さいため自治体による管理や清掃の必要が全く生じないから。',
      '大規模な公園よりも常に多くの樹木を植えられ、都市全体の気温を一気に下げられるから。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy thổi phồng ngoài bài: công viên bỏ túi tận dụng khoảng đất trống xen giữa nhà và cao ốc hiện hữu, không phải xây lại toàn bộ cao ốc.',
      'Bẫy trái đoạn 3: đoạn 3 cảnh báo rõ vì nhỏ và phân tán nhiều nên công tác dọn dẹp, chăm sóc cực kỳ cần thiết.',
      'Bẫy phóng đại phạm vi: mỗi điểm chỉ rộng vài chục mét vuông để hạ nhiệt độ cảm nhận XUNG QUANH (周囲の体感温度), không phải trồng nhiều cây hơn công viên lớn.',
    ],
    explanation: 'Đoạn 1–2 giải thích: ở nội đô đông đúc khó gom đất xây công viên lớn, tận dụng các khoảng đất nhỏ để làm nền thấm nước, trồng cây bóng mát và đặt ghế vừa khả thi, vừa hạ nhiệt cảm nhận lại tạo chỗ dừng chân.',
    cardDraft: {
      front: '密集',
      reading: 'みっしゅう',
      meaning: 'San sát, tập trung dày đặc',
      example: '建物が密集した市街地では広い土地の確保が難しい。',
      exampleReading: 'たてものがみっしゅうしたしがいちではひろいとちのかくほがむずかしい。',
      exampleMeaning: 'Ở khu nội đô nhà cửa san sát, việc gom quỹ đất rộng rất khó.',
      notes: 'Hán Việt: MẬT TẬP. Thường gặp: 住宅密集地 / 人口が密集する.',
      kind: 'Từ vựng',
    },
  },
  // N2-7b
  {
    id: 'q-ext-n2-choubun-7b',
    level: 'N2',
    tier: 3,
    tierLabel: 'Trường văn N2 (Chōbun)',
    prompt: 'ポケットパークを都市の快適さにつなげるうえで、筆者が欠かせないと主張していることは何か。',
    sentences: withEvidence(N2_CB7_SENTS, {
      8: '自治体の職員だけでは手が回りにくく、放置されれば迷惑空間へ早変わり',
      9: '計画段階から近隣の町内会や商店と相談し、住民自身が決める仕組み',
      12: '地域の人たちが自分たちの庭のように世話し続けられる体制を築くことこそが確かな一歩',
    }),
    glossary: [
      { word: '炎天下', reading: 'えんてんか', hv: 'VIÊM THIÊN HẠ', meaning: 'dưới trời nắng như đổ lửa' },
      { word: '放置', reading: 'ほうち', hv: 'PHÓNG TRÍ', meaning: 'bỏ mặc không trông nom', isKey: true },
      { word: '早変わり', reading: 'はやがわり', hv: 'TẢO BIẾN', meaning: 'biến đổi thoắt một cái sang trạng thái khác' },
      { word: '底上げ', reading: 'そこあげ', hv: 'ĐỂ THƯỢNG', meaning: 'nâng mặt bằng chung lên cao hơn', isKey: true },
      { word: '体制', reading: 'たいせい', hv: 'THỂ CHẾ', meaning: 'cơ chế vận hành, hệ thống tổ chức', isKey: true },
    ],
    signpostTip: 'Đoạn 3 bắt đầu bằng 「ただし」 báo hiệu điều kiện sống còn, rồi câu cuối chốt bằng 「〜体制を築くことこそが」!',
    options: [
      '設計の段階から住民を巻き込み、地域ぐるみで手入れを続けられる管理体制を作ること。',
      '住民の負担を避けるため、維持管理はすべて自治体の専門職員だけで完結させること。',
      '落ち葉やごみの問題を防ぐため、落葉樹やベンチの設置をやめて芝生だけにすること。',
      '小さな緑地づくりはいったん止め、大規模な再開発計画が決まるまで待つこと。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy đảo ngược câu 7: bài nêu rõ chỉ riêng nhân viên chính quyền KHÔNG thể xoay xở xuể với nhiều điểm phân tán.',
      'Bẫy bỏ mất công năng cốt lõi ở đoạn 2: cây tán rụng lá và ghế băng chính là yếu tố tạo bóng mát và chỗ nghỉ.',
      'Bẫy ngược câu 9: tác giả khẳng định không cần ngồi chờ các dự án tái thiết lớn (大きな再開発だけを待つ必要はない).',
    ],
    explanation: 'Đoạn 3–4 nhấn mạnh: vì chính quyền không thể tự chăm hết các điểm nhỏ phân tán, cần kéo tổ dân phố và cửa hàng tham gia từ đầu để duy trì cơ chế chăm sóc lâu dài.',
    cardDraft: {
      front: '底上げ',
      reading: 'そこあげ',
      meaning: 'Nâng mặt bằng chung lên (chất lượng, mức sống, năng lực)',
      example: '身近な緑地を育てることが都市の快適さを底上げする。',
      exampleReading: 'みぢかなりょくちをそだてることがとしのかいてきさをそこあげする。',
      exampleMeaning: 'Nuôi dưỡng các mảng xanh gần gũi sẽ nâng mặt bằng sự dễ chịu của đô thị lên.',
      notes: 'Hán Việt: ĐỂ THƯỢNG. Rất hay dùng trong kinh tế/xã hội: 学力の底上げ / 賃金の底上げ.',
      kind: 'Từ vựng',
    },
  },

  // N2-8a
  {
    id: 'q-ext-n2-choubun-8a',
    level: 'N2',
    tier: 3,
    tierLabel: 'Trường văn N2 (Chōbun)',
    prompt: '時短勤務制度がある職場でも中堅社員のキャリアが止まりやすい理由として、本文が指摘していることは何か。',
    sentences: withEvidence(N2_CB8_SENTS, {
      3: '会社側が善意から補助的な業務ばかりを割り当ててしまう構造',
      4: '重要な判断や顧客折衝の経験を積む機会を奪い、意欲と成長を止めてしまう',
      5: '特定の個人にしか進められないやり方が残る職場ほど急な早退が当事者を追い詰める',
    }),
    glossary: [
      { word: '後を絶たない', reading: 'あとをたたない', hv: 'HẬU TUYỆT', meaning: 'xảy ra liên tiếp không dứt', isKey: true },
      { word: '補助的', reading: 'ほじょてき', hv: 'BỔ TRỢ ĐÍCH', meaning: 'mang tính phụ trợ, việc phụ' },
      { word: '折衝', reading: 'せっしょう', hv: 'CHIẾT XUNG', meaning: 'thương lượng, đàm phán', isKey: true },
      { word: '早退', reading: 'そうたい', hv: 'TẢO THOÁI', meaning: 'về sớm trước giờ tan làm' },
      { word: '追い詰める', reading: 'おいつめる', hv: 'TRUY CẬT', meaning: 'dồn vào chân tường/áp lực nặng nề', isKey: true },
    ],
    signpostTip: 'Đọc đoạn 2: chú ý nghịch lý "xuất phát từ thiện ý" (善意から〜配慮のはずが) lại tước cơ hội trưởng thành + áp lực công việc không ai thế được!',
    options: [
      '善意の配慮で補助業務ばかり任されて成長機会を失い、急な早退もしにくい業務構造だから。',
      '育児休業や時短勤務の制度自体を導入している企業がほとんど存在しないから。',
      '子育て中の社員自身が責任ある仕事を拒み、補助的な業務だけを希望する傾向が強いから。',
      '保育園のお迎え時刻が毎年大きく変わり、企業側が勤務予定を立てられないから。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy trái câu 1: tỷ lệ nghỉ thai sản và áp dụng chế độ rút ngắn giờ đang tăng lên từng năm.',
      'Bẫy đổi chủ thể gây nguyên nhân: là phía CÔNG TY vì thiện ý nên phân việc phụ trợ, còn chính việc đó mới làm tắt động lực nhân viên.',
      'Bẫy bóp méo chi tiết: câu 2 nói về "giờ đón cố định" (決まった時刻までのお迎え) và "sốt đột xuất", không phải giờ đón đổi hằng năm.',
    ],
    explanation: 'Đoạn 2 chỉ ra 2 nút thắt: công ty vì ngại áp lực nên chỉ giao việc phụ trợ làm mất cơ hội phát triển, đồng thời công việc còn phụ thuộc cá nhân khiến người phải về sớm chịu sức ép tâm lý.',
    cardDraft: {
      front: '後を絶たない',
      reading: 'あとをたたない',
      meaning: 'Liên tiếp xảy ra không dứt (thường dùng cho vấn đề tiêu cực)',
      example: '昇進を諦めてしまう例が今も後を絶たない。',
      exampleReading: 'しょうしんをあきらめてしまうれいがいまもあとをたたない。',
      exampleMeaning: 'Những trường hợp phải từ bỏ thăng tiến đến nay vẫn xảy ra liên tiếp.',
      notes: 'Cụm quán dụng kinh điển JLPT N2–N1: 苦情が後を絶たない / 事故が後を絶たない.',
      kind: 'Từ vựng',
    },
  },
  // N2-8b
  {
    id: 'q-ext-n2-choubun-8b',
    level: 'N2',
    tier: 3,
    tierLabel: 'Trường văn N2 (Chōbun)',
    prompt: '子育てとキャリアの両立を支える企業の取り組みについて、筆者が最も伝えたいことは何か。',
    sentences: withEvidence(N2_CB8_SENTS, {
      7: '業務の進行状況をチームで可視化し、別のメンバーが迷わず引き継げる体制',
      8: '属人化の解消は〜他の社員にも助けとなり、組織全体の対応力を高める',
      12: '業務の設計そのものを見直すことこそ、すべての働き手と企業の未来を守る投資',
    }),
    glossary: [
      { word: '中抜け', reading: 'なかなけ', hv: 'TRUNG BẠT', meaning: 'tạm rời giữa ca làm rồi quay lại làm tiếp' },
      { word: '可視化', reading: 'かしか', hv: 'KHẢ THỊ HÓA', meaning: 'hiển thị hóa rõ ràng để ai cũng thấy', isKey: true },
      { word: '属人化', reading: 'ぞくじんか', hv: 'THUỘC NHÂN HÓA', meaning: 'tình trạng việc chỉ 1 người nắm, không ai thay được', isKey: true },
      { word: '特別扱い', reading: 'とくべつあつかい', hv: 'ĐẶC BIỆT ÁP', meaning: 'đối xử ưu ái đặc biệt' },
      { word: '制約', reading: 'せいやく', hv: 'CHẾ ƯỚC', meaning: 'ràng buộc, giới hạn (thời gian, điều kiện)', isKey: true },
    ],
    signpostTip: 'Câu cuối dùng công thức 「〜として捉えているうちは進まない。〜見直すことこそ〜投資なのである」 — để ý lợi ích mở rộng cho TOÀN TỔ CHỨC!',
    options: [
      '一部への優遇とせず、誰でも引き継げるよう業務設計を見直すことが組織全体の強さにつながる。',
      '子育て中の社員だけを集めた専用部署を作り、他の社員と業務を完全に分離すべきだ。',
      '病児保育の補助費を増やせば十分であり、チームの業務分担のやり方は変えなくてよい。',
      '急な早退が起きる社員には責任ある仕事を任せず、介護や体調不良の社員だけを優先支援すべきだ。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy trái đoạn 4: tác giả bác bỏ góc nhìn coi đây là chế độ riêng cho một nhóm; cần thiết kế lại quy trình cho toàn bộ nhóm làm việc.',
      'Bẫy thiếu nửa trọng tâm đoạn 3: câu 7 nêu rõ BÊN CẠNH hỗ trợ gửi trẻ ốm, việc minh bạch hóa và chia sẻ tiến độ trong nhóm mới là cốt lõi.',
      'Bẫy đảo ngược câu 8: xóa bỏ phụ thuộc cá nhân giúp đồng thời CẢ người nuôi con lẫn người chăm sóc người già hay ốm đột xuất, không đối lập hai nhóm.',
    ],
    explanation: 'Đoạn 3–4 khẳng định: đừng coi hỗ trợ nuôi con là đặc quyền riêng; thiết kế lại quy trình minh bạch để dễ bàn giao không chỉ giữ chân nhân sự nuôi con mà còn nâng sức chống chịu của toàn công ty.',
    cardDraft: {
      front: '属人化',
      reading: 'ぞくじんか',
      meaning: 'Tình trạng công việc chỉ phụ thuộc vào một cá nhân duy nhất',
      example: '業務の属人化を解消すると組織全体の対応力が高まる。',
      exampleReading: 'ぎょうむのぞくじんかをかいしょうするとそしきぜんたいのたいおうりょくがたかまる。',
      exampleMeaning: 'Xóa bỏ tình trạng việc phụ thuộc cá nhân sẽ nâng cao năng lực ứng biến của cả tổ chức.',
      notes: 'Hán Việt: THUỘC NHÂN HÓA. Từ khóa kinh doanh hiện đại cực hay gặp ở Nhật.',
      kind: 'Từ vựng',
    },
  },
];

// ============================================================================
// PART 3: 8 REAL JLPT N1 CHOUBUN PASSAGES × 2 QUESTIONS = 16 Qs (750–1,050 chars)
// ============================================================================

// --- N1 CHOUBUN 1: Frictionless Convenience & Loss of Everyday Sensory Judgment ---
const N1_CB1_SENTS: readonly BaseSentence[] = [
  {
    ruby: '現代[げんだい]の生活[せいかつ]機器[きき]やデジタルサービスは、「考[かんが]えなくても使[つか]えること」を至上[しじょう]の設計[せっけい]目標[もくひょう]として磨[みが]かれてきた。',
    vi: 'Các thiết bị gia dụng và dịch vụ số hiện đại được trau chuốt theo mục tiêu thiết kế tối thượng là "không cần suy nghĩ vẫn dùng được".',
  },
  {
    ruby: 'ボタン一[ひと]つで炊飯[すいはん]から洗濯[せんたく]乾燥[かんそう]、決済[けっさい]までが滑[なめ]らかに完了[かんりょう]し、利用者[りようしゃ]が内部[ないぶ]の仕組[しく]みを意識[いしき]する場面[ばめん]はほとんど残[のこ]っていない。',
    vi: 'Chỉ với một nút bấm, mọi việc từ nấu cơm, giặt sấy đến thanh toán đều trôi chảy xong xuôi, hầu như chẳng còn tình huống nào buộc người dùng phải để tâm tới cơ chế bên trong.',
  },
  {
    ruby: 'この「摩擦[まさつ]のない便利[べんり]さ」が家事[かじ]や移動[いどう]の負担[ふたん]を大幅[おおはば]に減[へ]らし、私[わたし]たちの時間[じかん]を解放[かいほう]してきた恩恵[おんけい]は計[はか]り知[し]れない。',
    vi: 'Lợi ích mà sự "tiện lợi không ma sát" này mang lại khi giảm mạnh gánh nặng việc nhà lẫn di chuyển và giải phóng thời gian của chúng ta là vô cùng to lớn.',
  },
  {
    ruby: 'かつて手間[てま]のかかった日常[にちじょう]の動作[どうさ]へ無理[むり]に戻[もど]る必要[ひつよう]はないだろう。\n\n',
    vi: 'Hẳn chẳng ai cần phải quay ngược lại những thao tác thường nhật tốn công sức của ngày xưa.',
  },
  {
    ruby: 'しかし、操作[そうさ]の過程[かてい]から手応[てごた]えや抵抗[ていこう]感[かん]が消[き]え去[さ]るにつれ、見過[みす]ごせない変化[へんか]も進[すす]んでいる。',
    vi: 'Tuy nhiên, khi cảm giác phản hồi và lực cản biến mất khỏi quá trình thao tác, một biến đổi khó thể làm ngơ cũng đang diễn ra.',
  },
  {
    ruby: 'たとえば、旧来[きゅうらい]の機械[きかい]式[しき]の道具[どうぐ]であれば、歯車[はぐるま]のわずかな引[ひ]っ掛[か]かりや異音[いおん]、金属[きんぞく]の熱[ねつ]の伝[つた]わり方[かた]から「そろそろ調子[ちょうし]がおかしい」と使用者[しようしゃ]が肌[はだ]で察知[さっち]できた。',
    vi: 'Chẳng hạn, với những công cụ cơ học truyền thống, chỉ qua độ khựng nhẹ của bánh răng, tiếng kêu lạ hay hơi nóng truyền qua kim loại, người dùng có thể cảm nhận trực tiếp rằng "sắp có trục trặc".',
  },
  {
    ruby: 'ところが、基板[きばん]が密閉[みっぺい]された最新[さいしん]の自動[じどう]機器[きき]は、限界[げんかい]に達[たっ]する直前[ちょくぜん]まで何[なに]事[ごと]もないかのように動作[どうさ]し続[つづ]け、ある日[ひ]突然[とつぜん]エラー表示[ひょうじ]を出[だ]して完全[かんぜん]に沈黙[ちんもく]する。',
    vi: 'Thế nhưng các thiết bị tự động đời mới có bảng mạch đóng kín lại cứ vận hành êm ru như không có gì cho tới sát ngưỡng giới hạn, rồi một ngày bất ngờ báo lỗi và im bặt hoàn toàn.',
  },
  {
    ruby: '道具[どうぐ]から返[かえ]ってくる微細[びさい]な兆候[ちょうこう]を読[よ]み取[と]る回路[かいろ]が断[た]たれた結果[けっか]、私[わたし]たちは「壊[こわ]れるまで異常[いじょう]に気[き]づけない構造[こうぞう]」の中[なか]で暮[く]らすようになったのである。\n\n',
    vi: 'Khi mạch cảm nhận những dấu hiệu tinh vi phản hồi từ đồ vật bị cắt đứt, chúng ta đã sống trong một "cấu trúc không thể nhận ra bất thường cho đến khi nó hỏng hẳn".',
  },
  {
    ruby: 'この構造[こうぞう]は単[たん]に修理[しゅうり]費用[ひよう]がかさむという実務[じつむ]的[てき]な問題[もんだい]にとどまらない。',
    vi: 'Cấu trúc ấy không chỉ dừng ở vấn đề thực tế là tốn thêm chi phí sửa chữa.',
  },
  {
    ruby: '仕組[しく]みが見[み]えないまま恩恵[おんけい]だけを享受[きょうじゅ]し続[つづ]けると、異常[いじょう]が起[お]きたときに自分[じぶん]で原因[げんいん]を切[き]り分[わ]け、応急[おうきゅう]処置[しょち]を試[こころ]みるという生活[せいかつ]上[じょう]の判断[はんだん]力[りょく]そのものが萎[な]えていく。',
    vi: 'Nếu cứ tiếp tục hưởng thụ tiện ích mà không thấy cơ chế vận hành, chính năng lực phán đoán đời sống — tự khoanh vùng nguyên nhân và thử ứng cứu bước đầu khi gặp sự cố — cũng dần teo mòn.',
  },
  {
    ruby: '不具合[ふぐあい]が起[お]これば即座[そくざ]に買[か]い替[か]えるか外部[がいぶ]の窓口[まどぐち]へ委[ゆだ]ねるしかなく、便利[べんり]さを追求[ついきゅう]したはずの生活[せいかつ]は、かえって環境[かんきょう]の急変[きゅうへん]や供給[きょうきゅう]網[もう]の途絶[とぜつ]に対[たい]してもろい依存[いぞん]状態[じょうたい]へと傾[かたむ]く。\n\n',
    vi: 'Hễ trục trặc chỉ còn cách mua mới ngay lập tức hoặc phó thác cho tổng đài bên ngoài; cuộc sống vốn theo đuổi tiện nghi ngược lại nghiêng về trạng thái phụ thuộc mong manh trước biến cố đột ngột hay đứt gãy chuỗi cung ứng.',
  },
  {
    ruby: 'もちろん、文明[ぶんめい]の利器[りき]を拒[こば]んで不便[ふべん]を礼賛[らいさん]したいわけではない。',
    vi: 'Dĩ nhiên, tôi không hề muốn chối bỏ tiện nghi văn minh để ca tụng sự bất tiện.',
  },
  {
    ruby: 'ただ、生活[せいかつ]のすべてを滑[なめ]らかなブラックボックスに委[ゆだ]ねきるのではなく、包丁[ほうちょう]を研[と]ぐ、自転車[じてんしゃ]の空気[くうき]圧[あつ]を確[たし]かめるといったささやかな手触[てざわ]りを日常[にちじょう]に残[のこ]しておくことには大[おお]きな意味[いみ]がある。',
    vi: 'Chỉ là thay vì giao trọn cả đời sống cho những chiếc hộp đen trơn tru, việc giữ lại trong sinh hoạt chút cảm giác tiếp xúc giản dị như mài con dao hay tự kiểm tra hơi lốp xe đạp mang ý nghĩa rất lớn.',
  },
  {
    ruby: '適度[てきど]な手間[てま]と手応[てごた]えを手放[てばな]さずにいることこそが、道具[どうぐ]に使[つか]われる側[がわ]ではなく使[つか]いこなす側[がわ]にとどまり続[つづ]けるための防波堤[ぼうはてい]となるのである。',
    vi: 'Chính việc không buông bỏ một mức độ công sức và cảm giác phản hồi vừa phải mới là con đê chắn sóng giúp ta tiếp tục đứng ở phía làm chủ công cụ thay vì bị công cụ dẫn dắt.',
  },
];

// --- N1 CHOUBUN 2: Attention Economy & the Lost Creative Role of Boredom ---
const N1_CB2_SENTS: readonly BaseSentence[] = [
  {
    ruby: '電車[でんしゃ]を待[ま]つ数分[すうふん]やレジの列[れつ]に並[なら]ぶわずかな隙間[すきま]さえ、現代人[げんだいじん]は迷[まよ]わずスマートフォンに手[て]を伸[の]ばす。',
    vi: 'Ngay cả vài phút chờ tàu hay khoảng trống ngắn ngủi lúc xếp hàng tính tiền, con người hiện đại cũng không chần chừ với tay lấy điện thoại thông minh.',
  },
  {
    ruby: '画面[がめん]を開[ひら]けば、好[この]みに合[あ]わせて次々[つぎつぎ]と流[なが]れてくる短[みじか]い動画[どうが]や最新[さいしん]ニュースが、一秒[いちびょう]の空白[くうはく]も許[ゆる]さず意識[いしき]を満[み]たしてくれる。',
    vi: 'Chỉ cần mở màn hình, những đoạn video ngắn và tin tức mới nhất tuôn ra nối tiếp đúng sở thích sẽ lấp đầy ý thức mà không để lọt một giây trống rỗng nào.',
  },
  {
    ruby: '人[ひと]の注意[ちゅうい]を引[ひ]き留[と]めること自体[じたい]が収益[しゅうえき]を生[う]むアテンション・エコノミーのもとで、「退屈[たいくつ]」は即座[そくざ]に取[と]り除[のぞ]くべき不快[ふかい]な欠陥[けっかん]として扱[あつか]われるようになった。\n\n',
    vi: 'Trong nền kinh tế chú ý nơi bản thân việc níu giữ sự tập trung của con người tạo ra doanh thu, "sự buồn chán" đã bị xem như một khiếm khuyết khó chịu cần loại bỏ ngay lập tức.',
  },
  {
    ruby: '確[たし]かに、単調[たんちょう]な待機[たいき]時間[じかん]を楽[たの]しく紛[まぎ]らわせるのは悪[わる]いことばかりではない。',
    vi: 'Quả thực, giết những khoảng thời gian chờ đợi đơn điệu một cách vui vẻ không hoàn toàn xấu.',
  },
  {
    ruby: 'だが心理学[しんりがく]や脳[のう]科学[かがく]の研究[けんきゅう]は、外部[がいぶ]からの強[つよ]い刺激[しげき]が途絶[とだ]えた「何[なに]もしていない時間[じかん]」にこそ、人間[にんげん]の頭[あたま]が別[べつ]の重要[じゅうよう]な働[はたら]きを始[はじ]めることを示[しめ]している。',
    vi: 'Thế nhưng các nghiên cứu tâm lý học và khoa học não bộ chỉ ra rằng chính trong "quãng thời gian không làm gì" khi kích thích mạnh từ bên ngoài ngừng lại, bộ não con người mới khởi động một hoạt động quan trọng khác.',
  },
  {
    ruby: '特定[とくてい]の課題[かだい]に集中[しゅうちゅう]していないとき、脳[のう]内[ない]ではばらばらにしまわれていた記憶[きおく]や経験[けいけん]が緩[ゆる]やかに結[むす]びつき、普段[ふだん]の論理[ろんり]的[てき]な思考[しこう]では届[とど]かない意外[いがい]な連想[れんそう]が生[う]まれやすい。',
    vi: 'Khi không dồn tâm vào một nhiệm vụ cụ thể, bên trong não bộ những ký ức và trải nghiệm cất giữ rời rạc sẽ kết nối nhẹ nhàng, dễ nảy sinh các liên tưởng bất ngờ mà tư duy logic thường ngày khó chạm tới.',
  },
  {
    ruby: 'シャワーを浴[あ]びている最中[さいちゅう]や散歩[さんぽ]の途中[とちゅう]に不意[ふい]に良案[りょうあん]が浮[う]かぶのは、意識[いしき]が外[そと]からの情報[じょうほう]処理[しょり]から解放[かいほう]されているためである。\n\n',
    vi: 'Sở dĩ ý tưởng hay bất chợt lóe lên lúc đang tắm hay đi dạo chính là vì ý thức lúc đó được giải phóng khỏi guồng xử lý thông tin bên ngoài.',
  },
  {
    ruby: 'これに対[たい]し、退屈[たいくつ]を覚[おぼ]えた瞬間[しゅんかん]に画面[がめん]をスクロールして受動[じゅどう]的[てき]に刺激[しげき]を浴[あ]び続[つづ]けると、頭[あたま]は絶[た]えず外部[がいぶ]入力[にゅうりょく]の反応[はんのう]に追[お]われ、自分[じぶん]の内側[うちがわ]で思考[しこう]を熟成[じゅくせい]させる余地[よち]を失[うしな]う。',
    vi: 'Trái lại, nếu cứ vừa thoáng chán đã lướt màn hình hứng chịu kích thích thụ động liên tục, đầu óc sẽ mãi chạy theo phản ứng trước dữ liệu bên ngoài và đánh mất khoảng trống ủ chín suy nghĩ bên trong.',
  },
  {
    ruby: 'しかも、次[つぎ]の刺激[しげき]を反射[はんしゃ]的[てき]に探[さが]す癖[くせ]が染[し]み付[つ]くほど、わずかな無音[むおん]や停滞[ていたい]にも耐[た]えられなくなり、かえって心[こころ]の焦[あせ]りや疲労[ひろう]が深[ふか]まっていく。',
    vi: 'Hơn nữa, thói quen phản xạ đi tìm kích thích kế tiếp càng ngấm sâu, ta càng khó chịu đựng nổi chút tĩnh lặng hay chậm nhịp nhỏ nhoi, ngược lại càng thêm bồn chồn và mệt mỏi.',
  },
  {
    ruby: '退屈[たいくつ]から逃[に]げ続[つづ]ける行為[こうい]が、皮肉[ひにく]にも自[みずか]ら面白[おもしろ]さを見[み]いだす力[ちから]を痩[や]せ細[ほそ]らせているのだ。\n\n',
    vi: 'Hành động không ngừng trốn chạy nỗi buồn chán trớ trêu thay lại đang làm gầy mòn chính năng lực tự khám phá điều thú vị của con người.',
  },
  {
    ruby: '退屈[たいくつ]とは単[たん]なる時間[じかん]の浪費[ろうひ]ではなく、新[あら]しい興味[きょうみ]や発想[はっそう]が芽生[めば]える前[まえ]の静[しず]かな準備[じゅんび]段階[だんかい]にほかならない。',
    vi: 'Buồn chán không đơn thuần là sự lãng phí thời gian, mà chính là giai đoạn chuẩn bị tĩnh lặng trước khi mối quan tâm và ý tưởng mới nảy mầm.',
  },
  {
    ruby: 'デジタル機器[きき]を完全[かんぜん]に断[た]つ必要[ひつよう]はないが、一日[いちにち]の中[なか]で意識[いしき]的[てき]に画面[がめん]を伏[ふ]せ、あえて何[なに]も入力[にゅうりょく]しない空白[くうはく]を味[あじ]わう習慣[しゅうかん]を取[と]り戻[もど]すべきだ。',
    vi: 'Không cần phải cắt đứt hoàn toàn thiết bị số, nhưng ta nên khôi phục thói quen chủ động úp màn hình xuống trong ngày để nếm trải khoảng trống cố ý không nạp thêm thông tin.',
  },
  {
    ruby: '外[そと]から与[あた]えられる娯楽[ごらく]に隙間[すきま]を譲[ゆず]り渡[わた]さず、退屈[たいくつ]と向[む]き合[あ]える余白[よはく]を守[まも]ることこそ、創造[そうぞう]的[てき]な思考[しこう]を枯[か]らさないための確[たし]かな条件[じょうけん]なのである。',
    vi: 'Không nhường hết mọi khoảng trống cho giải trí từ bên ngoài mà giữ lại khoảng lặng dám đối diện với sự buồn chán chính là điều kiện vững chắc để không làm cạn kiệt tư duy sáng tạo.',
  },
];

// --- N1 CHOUBUN 3: Scientific Consensus vs Public Risk Perception ---
const N1_CB3_SENTS: readonly BaseSentence[] = [
  {
    ruby: '新型[しんがた]感染[かんせん]症[しょう]への対策[たいさく]や原子力[げんしりょく]、食品[しょくひん]添加[てんか]物[ぶつ]の安全[あんぜん]性[せい]をめぐる議論[ぎろん]では、専門[せんもん]家[か]の側[がわ]と一般[いっぱん]市民[しみん]の受[う]け止[と]め方[かた]が鋭[するど]く対立[たいりつ]することが少[すく]なくない。',
    vi: 'Trong các cuộc tranh luận xoay quanh biện pháp ứng phó dịch bệnh mới, điện hạt nhân hay an toàn phụ gia thực phẩm, không ít lần cách nhìn của giới chuyên gia và sự đón nhận của người dân đối lập gay gắt.',
  },
  {
    ruby: '科学[かがく]的[てき]な調査[ちょうさ]で「統計[とうけい]上[じょう]の危険[きけん]性[せい]はきわめて低[ひく]い」と示[しめ]されても、市民[しみん]の不安[ふあん]が容易[ようい]に払拭[ふっしょく]されない光景[こうけい]は繰[く]り返[かえ]し起[お]きてきた。',
    vi: 'Cảnh tượng nỗi lo của công chúng không dễ bị xua tan ngay cả khi khảo sát khoa học đã chỉ ra "mức nguy hiểm theo thống kê là cực kỳ thấp" cứ lặp đi lặp lại.',
  },
  {
    ruby: 'こうしたすれ違[ちが]いを目[め]にすると、専門[せんもん]家[か]や行政[ぎょうせい]はつい「市民[しみん]の知識[ちしき]が不足[ふそく]しているから誤解[ごかい]が生[しょう]じるのだ」と捉[とら]え、正確[せいかく]な数値[すうち]や資料[しりょう]を一方[いっぽう]的[てき]に説明[せつめい]すれば納得[なっとく]を得[え]られると考[かんが]えがちである。\n\n',
    vi: 'Chứng kiến sự lệch pha đó, chuyên gia và cơ quan hành chính hay cho rằng "hiểu lầm nảy sinh vì công chúng thiếu kiến thức", và dễ nghĩ chỉ cần giải thích một chiều số liệu cùng tài liệu chính xác là sẽ đạt đồng thuận.',
  },
  {
    ruby: 'ところが、科学[かがく]コミュニケーションの分野[ぶんや]では、この「知識[ちしき]の不足[ふそく]を補[おぎな]えば納得[なっとく]する」という発想[はっそう]がかえって不信[ふしん]を深[ふか]める場合[ばあい]があると指摘[してき]されている。',
    vi: 'Thế nhưng trong lĩnh vực truyền thông khoa học, người ta chỉ ra rằng chính lối nghĩ "bù đắp phần thiếu hụt kiến thức là dân sẽ đồng tình" ấy đôi khi lại đào sâu thêm sự ngờ vực.',
  },
  {
    ruby: 'なぜなら、市民[しみん]がリスクを判断[はんだん]する際[さい]に重[おも]んじているのは、確率[かくりつ]の大小[だいしょう]だけではないからだ。',
    vi: 'Bởi lẽ khi đánh giá rủi ro, điều công chúng coi trọng không chỉ là con số xác suất lớn hay nhỏ.',
  },
  {
    ruby: '自分[じぶん]で避[さ]けられる危険[きけん]かどうか、もし事故[じこ]が起[お]きたとき誰[だれ]が責任[せきにん]を負[お]い、利益[りえき]と負担[ふたん]が公平[こうへい]に配分[はいぶん]されているか、そして説明[せつめい]する機関[きかん]が過去[かこ]に誠実[せいじつ]な情報[じょうほう]公開[こうかい]を行[おこな]ってきたかといった価値[かち]判断[はんだん]が深[ふか]く絡[から]み合[あ]っている。',
    vi: 'Trong đó đan xen sâu sắc những phán đoán giá trị như: rủi ro đó có tự tránh được không, nếu xảy ra sự cố ai chịu trách nhiệm, lợi ích và gánh nặng có được phân bổ công bằng không, và cơ quan giải thích trước đây có công khai thông tin trung thực không.',
  },
  {
    ruby: 'そこへ「感情[かんじょう]的[てき]にならずデータを見[み]てほしい」と正論[せいろん]だけを押[お]し付[つ]ければ、市民[しみん]は自分[じぶん]たちの暮[く]らしの懸念[けねん]を切[き]り捨[す]てられたと感[かん]じ、耳[みみ]を閉[と]ざしてしまうのである。',
    vi: 'Giữa bối cảnh ấy, nếu chỉ áp đặt lý lẽ xuôi chiều kiểu "đừng cảm tính mà hãy nhìn vào dữ liệu", người dân sẽ cảm thấy nỗi lo đời sống của mình bị gạt phắt và đóng chặt tai không muốn nghe nữa.',
  },
  {
    ruby: '事実[じじつ]の正[ただ]しさだけでは人[ひと]の心[こころ]を動[うご]かせない背景[はいけい]に、こうした立場[たちば]と信頼[しんらい]の非対称[ひたいしょう]が横[よこ]たわっている。\n\n',
    vi: 'Đằng sau việc chỉ riêng sự đúng đắn của dữ kiện không đủ lay chuyển lòng người là sự bất đối xứng về vị thế và niềm tin như thế.',
  },
  {
    ruby: '実際[じっさい]、地域[ちいき]の環境[かんきょう]基準[きじゅん]や医療[いりょう]政策[せいさく]をめぐる合意[ごうい]形成[けいせい]で成果[せいか]を上[あ]げた事例[じれい]では、専門[せんもん]家[か]が最初[さいしょ]に結論[けつろん]を説[と]くのではなく、住民[じゅうみん]の疑問[ぎもん]を聞[き]き取[と]る場[ば]を丁寧[ていねい]に設[もう]けている。',
    vi: 'Thực tế, ở những trường hợp tạo đồng thuận thành công về tiêu chuẩn môi trường hay chính sách y tế địa phương, thay vì thuyết giảng kết luận ngay từ đầu, giới chuyên gia đã cẩn trọng mở không gian lắng nghe thắc mắc của người dân.',
  },
  {
    ruby: '不安[ふあん]の根[ね]にある暮[く]らしの事情[じじょう]を共有[きょうゆう]した上[うえ]で初[はじ]めて、科学[かがく]データも対立[たいりつ]の武器[ぶき]ではなく共同[きょうどう]で判断[はんだん]するための材料[ざいりょう]として機能[きのう]し始[はじ]めるのだ。\n\n',
    vi: 'Chỉ sau khi cùng chia sẻ những hoàn cảnh đời sống ẩn sâu dưới nỗi lo, dữ liệu khoa học mới bắt đầu phát huy vai trò chất liệu để cùng phán đoán chứ không còn là vũ khí đối đầu.',
  },
  {
    ruby: 'もちろん、科学[かがく]的[てき]な根拠[こんきょ]を軽視[けいし]して雰囲気[ふんいき]だけで政策[せいさく]を決[き]めるべきだという意味[いみ]ではない。',
    vi: 'Dĩ nhiên, điều này không có nghĩa là xem nhẹ căn cứ khoa học rồi quyết định chính sách chỉ theo cảm tính đám đông.',
  },
  {
    ruby: 'むしろ重要[じゅうよう]なのは、科学[かがく]が答[こた]えられる範囲[はんい]と、社会[しゃかい]全体[ぜんたい]で価値[かち]観[かん]を擦[す]り合[あ]わせて決[き]めるべき範囲[はんい]を明確[めいかく]に分[わ]け、未知[みち]の不確実[ふかくじつ]さも含[ふく]めて率直[そっちょく]に開示[かいじ]することだ。',
    vi: 'Đúng hơn, điều quan trọng là phân tách rõ phạm vi khoa học có thể trả lời với phạm vi cả xã hội phải đối chiếu hệ giá trị để quyết định, đồng thời công khai thẳng thắn cả những phần bất định chưa biết hết.',
  },
  {
    ruby: '「専門[せんもん]家[か]が教[おし]え、市民[しみん]が従[したが]う」という一方向[いっぽうこう]の啓発[けいはつ]から脱却[だっきゃく]し、互[たが]いの前提[ぜんてい]や懸念[けねん]をテーブルに載[の]せる双方向[そうほうこう]の対話[たいわ]を重[かさ]ねる過程[かてい]にこそ、時間[じかん]はかかっても揺[ゆ]るぎない信頼[しんらい]は築[きず]かれる。',
    vi: 'Thoát khỏi lối truyền đạt giáo huấn một chiều kiểu "chuyên gia giảng giải, người dân nghe theo" để kiên trì đối thoại hai chiều đặt lên bàn cả tiền đề lẫn băn khoăn của đôi bên — dù tốn thời gian, chính trong tiến trình đó niềm tin vững chắc mới được gây dựng.',
  },
];

// --- N1 CHOUBUN 4: Digital Archives vs Format Obsolescence (Digital Dark Age) ---
const N1_CB4_SENTS: readonly BaseSentence[] = [
  {
    ruby: '紙[かみ]の文書[ぶんしょ]や写真[しゃしん]をデジタル化[か]し、クラウド上[じょう]に保存[ほぞん]すれば、物理[ぶつり]的[てき]な劣化[れっか]や火災[かさい]から免[まぬが]れ、情報[じょうほう]は半永久[はんえいきゅう]的[てき]に残[のこ]る――私[わたし]たちはいつしかそう信[しん]じ込[こ]むようになった。',
    vi: 'Chỉ cần số hóa tài liệu giấy hay ảnh chụp rồi lưu lên đám mây thì sẽ tránh được hư hại vật lý hay hỏa hoạn và thông tin sẽ tồn tại gần như vĩnh viễn — tự bao giờ chúng ta đã tin chắc như vậy.',
  },
  {
    ruby: '確[たし]かに、膨大[ぼうだい]な資料[しりょう]を省[しょう]スペースで複製[ふくせい]し、世界中[せかいじゅう]から瞬時[しゅんじ]に検索[けんさく]できる利便[りべん]性[せい]は、人類[じんるい]の知識[ちしき]の共有[きょうゆう]を飛躍[ひやく]的[てき]に広[ひろ]げた。',
    vi: 'Quả thật, sự tiện lợi khi sao chép kho tài liệu đồ sộ trong không gian nhỏ gọn và tìm kiếm tức thì từ khắp thế giới đã mở rộng vượt bậc khả năng chia sẻ tri thức nhân loại.',
  },
  {
    ruby: 'しかし歴史[れきし]学[がく]やアーカイブの専門[せんもん]家[か]の間[あいだ]では、かえって現代[げんだい]こそ後世[こうせい]に記録[きろく]が最[もっと]も残[のこ]りにくい「デジタル暗黒[あんこく]時代[じだい]」になりかねないという警鐘[けいしょう]が鳴[な]らされている。\n\n',
    vi: 'Tuy nhiên, trong giới sử học và lưu trữ học đang vang lên hồi chuông cảnh báo rằng ngược lại, chính thời đại hôm nay có nguy cơ trở thành "kỷ nguyên tăm tối kỹ thuật số" khó lưu truyền tư liệu cho đời sau nhất.',
  },
  {
    ruby: 'その理由[りゆう]は、紙[かみ]や石[いし]といった物理[ぶつり]媒体[ばいたい]とデジタル記録[きろく]の「壊[こわ]れ方[かた]」の決定的[けっていてき]な違[ちが]いにある。',
    vi: 'Lý do nằm ở sự khác biệt mang tính quyết định về "cách hư hỏng" giữa vật liệu vật lý như giấy, đá với dữ liệu kỹ thuật số.',
  },
  {
    ruby: '古[ふる]い和紙[わし]の書簡[しょかん]や木簡[もっかん]は、数百年[すうひゃくねん]かけて端[はし]が黄[き]ばんだり虫[むし]に食[く]われたりしても、肉眼[にくがん]で見[み]れば文字[もじ]の輪郭[りんかく]や文脈[ぶんみゃく]を部分[ぶぶん]的[てき]にたどれる。',
    vi: 'Một bức thư giấy dó cũ hay thẻ gỗ cổ dù qua hàng trăm năm bị ố vàng mép hay mối mọt ăn mòn, khi nhìn bằng mắt thường ta vẫn có thể lần theo từng phần nét chữ và ngữ cảnh.',
  },
  {
    ruby: 'ところがデジタルデータは、記憶[きおく]装置[そうち]の故障[こしょう]だけでなく、ファイル形式[けいしき]の仕様[しよう]変更[へんこう]や読[よ]み取[と]りソフトの提供[ていきょう]終了[しゅうりょう]、さらには民間[みんかん]サービスの閉鎖[へいさ]やリンク切[ぎ]れによって、ある日[ひ]一斉[いっせい]に解読[かいどく]不能[ふのう]へ陥[おちい]る。',
    vi: 'Thế nhưng dữ liệu số không chỉ hỏng do lỗi thiết bị lưu trữ mà còn vì thay đổi chuẩn định dạng tệp, ngừng hỗ trợ phần mềm đọc, hay thậm chí dịch vụ tư nhân đóng cửa và đường dẫn gãy — khiến một ngày nọ đồng loạt rơi vào cảnh không thể giải mã.',
  },
  {
    ruby: '物理[ぶつり]媒体[ばいたい]が緩[ゆる]やかに風化[ふうか]するのに対[たい]し、デジタル記録[きろく]は再生[さいせい]環境[かんきょう]の鎖[くさり]が一[ひと]つ切[き]れた瞬間[しゅんかん]に、丸[まる]ごと無[む]へ帰[き]す危[あや]うさを抱[かか]えているのである。\n\n',
    vi: 'Trong khi vật liệu vật lý phong hóa chậm rãi, dữ liệu số lại mang nguy cơ biến mất sạch trọn vẹn ngay khoảnh khắc một mắt xích trong môi trường đọc giải mã bị đứt.',
  },
  {
    ruby: 'さらに見落[みお]としがちなのは、データ量[りょう]が際限[さいげん]なく増[ふ]えた結果[けっか]、何[なに]を優先[ゆうせん]して次[つぎ]の形式[けいしき]へ移行[いこう]すべきかを選[えら]ぶ労力[ろうりょく]と費用[ひよう]が膨[ふく]れ上[あ]がっている現実[げんじつ]だ。',
    vi: 'Một thực tế nữa hay bị bỏ sót là khi lượng dữ liệu phình to vô hạn, công sức và chi phí để chọn lọc xem thứ gì cần ưu tiên chuyển đổi sang định dạng mới đang ngày càng phình lớn.',
  },
  {
    ruby: '放置[ほうち]されたままサーバーに眠[ねむ]る記録[きろく]は、保存[ほぞん]されているように見[み]えて実際[じっさい]には静[しず]かに忘却[ぼうきゃく]へと向[む]かっている。',
    vi: 'Những ghi chép ngủ quên trên máy chủ không ai chăm nom trông như đang được lưu giữ, nhưng thực chất đang lặng lẽ trượt về phía sự lãng quên.',
  },
  {
    ruby: '実際[じっさい]、わずか二[に]十[じゅう]年[ねん]前[まえ]の個人[こじん]サイトや電子[でんし]メールでさえ、記録[きろく]媒体[ばいたい]の劣化[れっか]とサービス終了[しゅうりょう]によってすでに行方[ゆくえ]不明[ふめい]になった例[れい]は数[かぞ]え切[き]れない。\n\n',
    vi: 'Thực tế, ngay cả những trang web cá nhân hay email chỉ mới hai mươi năm trước cũng đã có vô số trường hợp bặt vô âm tín do thiết bị lưu trữ hư hại và dịch vụ ngừng hoạt động.',
  },
  {
    ruby: '結局[けっきょく]のところ、記録[きろく]を未来[みらい]へ残[のこ]す力[ちから]は技術[ぎじゅつ]の自動[じどう]保存[ほぞん]機能[きのう]に宿[やど]るのではない。',
    vi: 'Rốt cuộc, sức mạnh lưu giữ ký ức cho tương lai không cư ngụ ở tính năng tự động sao lưu của công nghệ.',
  },
  {
    ruby: 'どれほど記憶[きおく]容量[ようりょう]が安[やす]くなり複製[ふくせい]が容易[ようい]になっても、誰[だれ]が責任[せきにん]を持[も]って守[まも]り継[つ]ぐのかという制度[せいど]設計[せっけい]が欠[か]ければ、記録[きろく]は世代[せだい]を越[こ]えられない。',
    vi: 'Dù dung lượng lưu trữ có rẻ đi và việc sao chép có dễ dàng tới đâu, nếu thiếu thiết kế thể chế quy định ai chịu trách nhiệm gìn giữ tiếp nối thì tư liệu sẽ không thể vượt qua các thế hệ.',
  },
  {
    ruby: '時代[じだい]の変化[へんか]に合[あ]わせて媒体[ばいたい]を移[うつ]し替[か]え、目録[もくろく]を整[ととの]え続[つづ]ける人間[にんげん]の継続[けいぞく]的[てき]な意思[いし]と社会[しゃかい]的[てき]な予算[よさん]配分[はいぶん]があって初[はじ]めて、デジタル時代[じだい]の記憶[きおく]は歴史[れきし]として手渡[てわた]されるのである。',
    vi: 'Chỉ khi có ý chí bền bỉ của con người cùng ngân sách xã hội để liên tục chuyển đổi định dạng theo thời đại và chỉnh lý danh mục, ký ức thời đại số mới thực sự được trao truyền thành lịch sử.',
  },
];

const N1_PART1_ITEMS: RawExtraReadingItem[] = [
  // N1-1a
  {
    id: 'q-ext-n1-choubun-1a',
    level: 'N1',
    tier: 3,
    tierLabel: 'Trường văn N1 (Chōbun)',
    prompt: '本文の「壊れるまで異常に気づけない構造」とは、どのような状況を問題視しているか。',
    sentences: withEvidence(N1_CB1_SENTS, {
      6: '基板が密閉された最新の自動機器は〜ある日突然エラー表示を出して完全に沈黙する',
      7: '微細な兆候を読み取る回路が断たれた結果、壊れるまで異常に気づけない構造',
      9: '原因を切り分け応急処置を試みる生活上の判断力そのものが萎えていく',
    }),
    glossary: [
      { word: '至上', reading: 'しじょう', hv: 'CHÍ THƯỢNG', meaning: 'tối thượng, cao nhất' },
      { word: '察知', reading: 'さっち', hv: 'SÁT TRI', meaning: 'nhận biết sớm qua dấu hiệu tinh tế', isKey: true },
      { word: '兆候', reading: 'ちょうこう', hv: 'TRIỆU HẬU', meaning: 'dấu hiệu báo trước', isKey: true },
      { word: '享受', reading: 'きょうじゅ', hv: 'HƯỞNG THỤ', meaning: 'thụ hưởng (lợi ích, quyền lợi)', isKey: true },
      { word: '萎えていく', reading: 'なえていく', hv: 'ỦY', meaning: 'suy yếu, teo mòn dần' },
    ],
    signpostTip: 'Đọc sát trước và sau câu chứa dấu ngoặc 「壊れるまで異常に気づけない構造」 ở đoạn 2–3: lưu ý hệ quả sâu xa hơn cả tiền sửa là năng lực phán đoán bị teo mòn!',
    options: [
      '機器の密閉化で変化の兆候を肌で感じ取れず、突然の故障に対処する力まで衰える状況。',
      '最新機器の設計が不完全なため、旧来の機械式の道具より故障の回数自体が激増している状況。',
      '消費者が取扱説明書を読まずに使うため、簡単な設定ミスでもすぐ買い替えてしまう状況。',
      '修理を請け負う外部の窓口が不足しており、利用者が自力で基板を分解せざるを得ない状況。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy suy diễn sai nguyên nhân: bài không nói thiết bị mới hỏng nhiều lần hơn mà nói chúng chạy êm cho tới lúc ngừng đột ngột không có tín hiệu báo trước.',
      'Bẫy đổ lỗi sai đối tượng: bài không đổ lỗi cho việc người dùng lười đọc sách hướng dẫn mà chỉ vào cấu trúc đóng kín mất tín hiệu phản hồi.',
      'Bẫy đảo ngược câu 11: người dùng KHÔNG tự tháo mạch mà ngược lại bị lệ thuộc hoàn toàn vào việc mua mới hay gọi tổng đài bên ngoài.',
    ],
    explanation: 'Đoạn 2–3 chỉ rõ: thiết bị đóng kín cắt đứt tín hiệu báo trước (tiếng lạ, độ khựng, nhiệt) khiến ta không nhận ra trục trặc cho tới khi hỏng hẳn, kéo theo sự suy giảm năng lực tự phán đoán và lệ thuộc mong manh.',
    cardDraft: {
      front: '兆候',
      reading: 'ちょうこう',
      meaning: 'Dấu hiệu báo trước, điềm báo (sự cố, biến chuyển)',
      example: '道具から返ってくる微細な兆候を読み取る力が衰えている。',
      exampleReading: 'どうぐからかえってくるびさいなちょうこうをよみとるちからがおとろえている。',
      exampleMeaning: 'Khả năng đọc ra những dấu hiệu tinh vi phản hồi từ đồ vật đang suy giảm.',
      notes: 'Hán Việt: TRIỆU HẬU. Từ vựng đọc hiểu N1 tần suất rất cao.',
      kind: 'Từ vựng',
    },
  },
  // N1-1b
  {
    id: 'q-ext-n1-choubun-1b',
    level: 'N1',
    tier: 3,
    tierLabel: 'Trường văn N1 (Chōbun)',
    prompt: '便利さと暮らしの向き合い方について、筆者の主張に最も合致するものはどれか。',
    sentences: withEvidence(N1_CB1_SENTS, {
      11: 'もちろん、文明の利器を拒んで不便を礼賛したいわけではない',
      12: 'ささやかな手触りを日常に残しておくことには大きな意味がある',
      13: '適度な手間と手応えを手放さずにいることこそが〜使いこなす側にとどまる防波堤',
    }),
    glossary: [
      { word: '委ねる', reading: 'ゆだねる', hv: 'ỦY', meaning: 'giao phó, phó thác hoàn toàn', isKey: true },
      { word: '途絶', reading: 'とぜつ', hv: 'ĐỒ TUYỆT', meaning: 'sự đứt quãng, gián đoạn hoàn toàn' },
      { word: '礼賛', reading: 'らいさん', hv: 'LỄ TÁN', meaning: 'ca tụng, tán dương quá mức', isKey: true },
      { word: '手応え', reading: 'てごたえ', hv: 'THỦ ĐÁP', meaning: 'cảm giác phản hồi rõ rệt nơi tay' },
      { word: '防波堤', reading: 'ぼうはてい', hv: 'PHÒNG BA ĐÊ', meaning: 'đê chắn sóng (nghĩa bóng: lá chắn bảo vệ)', isKey: true },
    ],
    signpostTip: 'Bắt nhịp chuẩn N1 đoạn 4: Nhượng bộ (もちろん〜わけではない) → Khẳng định cân bằng (ただ〜適度な手間と手応えを残すことこそが〜防波堤).',
    options: [
      '便利な技術を否定せずとも、日常に少しの手間と手応えを残すことで道具への過度な依存を防げる。',
      '生活の自立を取り戻すため、自動家電やデジタル決済をすべてやめ昔の道具へ戻るべきだ。',
      'ブラックボックス化は避けられない流れなので、利用者は修理や点検の知識を持つ必要がない。',
      'すべての家電製品を消費者が自分で基板修理できる構造に変える法整備が最優先である。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy cực đoan hóa bị bác ở câu 4 & 12: tác giả nói rõ không cần quay về cách cũ và không nhằm ca tụng sự bất tiện (不便を礼賛したいわけではない).',
      'Bẫy ngược luận điểm chính: tác giả cảnh báo chính sự phó mặc hoàn toàn cho hộp đen sẽ đẩy đời sống vào thế lệ thuộc mong manh.',
      'Bẫy suy diễn ngoài bài: tác giả không đề xuất đạo luật tự sửa bo mạch mà khuyên giữ những tiếp xúc nhỏ hằng ngày như mài dao, bơm lốp xe.',
    ],
    explanation: 'Đoạn kết khẳng định lập trường cân bằng: không bài trừ tiện ích hiện đại, nhưng giữ lại chút công sức và cảm giác tiếp xúc thường nhật sẽ giúp ta làm chủ công cụ thay vì bị phụ thuộc.',
    cardDraft: {
      front: '礼賛',
      reading: 'らいさん',
      meaning: 'Ca tụng, tán dương (thường dùng kèm phủ định ở N1)',
      example: '文明の利器を拒んで不便を礼賛したいわけではない。',
      exampleReading: 'ぶんめいのりきをこばんでふべんをらいさんしたいわけではない。',
      exampleMeaning: 'Không phải tôi muốn chối bỏ tiện nghi văn minh để ca tụng sự bất tiện.',
      notes: 'Hán Việt: LỄ TÁN. Cực hay xuất hiện trong câu nhượng bộ Đọc hiểu N1.',
      kind: 'Từ vựng',
    },
  },

  // N1-2a
  {
    id: 'q-ext-n1-choubun-2a',
    level: 'N1',
    tier: 3,
    tierLabel: 'Trường văn N1 (Chōbun)',
    prompt: '退屈を感じたときにスマートフォンで刺激を浴び続けることと、何もしない時間を過ごすことの対比として、本文の内容と合っているものはどれか。',
    sentences: withEvidence(N1_CB2_SENTS, {
      5: '脳内では記憶や経験が緩やかに結びつき、意外な連想が生まれやすい',
      7: '受動的に刺激を浴び続けると〜自分の内側で思考を熟成させる余地を失う',
      8: 'わずかな無音や停滞にも耐えられなくなり、かえって心の焦りや疲労が深まる',
    }),
    glossary: [
      { word: '紛らわせる', reading: 'まぎらわせる', hv: 'PHÂN', meaning: 'làm khuây khỏa, đánh lạc hướng tạm thời' },
      { word: '連想', reading: 'れんそう', hv: 'LIÊN TƯỞNG', meaning: 'sự liên tưởng', isKey: true },
      { word: '受動的', reading: 'じゅどうてき', hv: 'THỤ ĐỘNG ĐÍCH', meaning: 'thụ động, bị động tiếp nhận', isKey: true },
      { word: '熟成', reading: 'じゅくせい', hv: 'THỤC THÀNH', meaning: 'ủ chín, lên men sâu sắc (tư duy/ý tưởng)', isKey: true },
      { word: '停滞', reading: 'ていたい', hv: 'ĐÌNH TRỆ', meaning: 'sự chững lại, chậm nhịp' },
    ],
    signpostTip: 'Soi cặp đối lập đoạn 2–3 qua từ nối 「これに対し」: bên có khoảng trống không kích thích → liên tưởng bất ngờ; bên lướt màn hình liên tục → mất đất ủ tư duy & thêm mệt mỏi!',
    options: [
      '外部刺激を絶った空白では記憶同士が結びつき連想が生まれるが、画面で埋め続けると思考を深める余地を失い焦りも増す。',
      '画面で最新ニュースを見続けるほうが脳の記憶が整理され、論理的な思考力が休まず高まる。',
      '何もしない時間は疲労を回復させる効果はあるが、新しい発想や連想には結びつきにくい。',
      '動画やニュースを受動的に見るほど無音への耐性が高まり、心の落ち着きを保ちやすくなる。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy đảo ngược đoạn 2–3: liên tục tiếp nhận dữ liệu ngoài khiến não chỉ phản ứng thụ động và mất không gian ủ chín suy nghĩ.',
      'Bẫy phủ nhận luận cứ cốt lõi câu 6–7: chính lúc không làm gì não mới tự kết nối ký ức sinh ra các liên tưởng bất ngờ.',
      'Bẫy đảo ngược câu 9: càng quen tìm kích thích càng KHÓ chịu nổi sự im lặng và càng dễ bồn chồn, mệt mỏi hơn.',
    ],
    explanation: 'Đoạn 2–3 đối chiếu rõ: khoảng trống không kích thích giúp ký ức kết nối sinh liên tưởng bất ngờ, còn việc lấp kín mọi phút chán bằng lướt màn hình vừa xóa không gian ủ tư duy vừa làm tăng cảm giác bồn chồn.',
    cardDraft: {
      front: '熟成',
      reading: 'じゅくせい',
      meaning: 'Ủ chín (rượu, phô mai; nghĩa bóng: ủ sâu ý tưởng/tư duy)',
      example: '自分の内側で思考を熟成させる余地を失ってしまう。',
      exampleReading: 'じぶんのうちがわでしこうをじゅくせいさせるよちをうしなってしまう。',
      exampleMeaning: 'Đánh mất khoảng trống để ủ chín tư duy bên trong bản thân.',
      notes: 'Hán Việt: THỤC THÀNH. Ẩn dụ tinh tế cực hay xuất hiện trong xã luận N1.',
      kind: 'Từ vựng',
    },
  },
  // N1-2b
  {
    id: 'q-ext-n1-choubun-2b',
    level: 'N1',
    tier: 3,
    tierLabel: 'Trường văn N1 (Chōbun)',
    prompt: '「退屈」に対する筆者の見解として、最も適切なものはどれか。',
    sentences: withEvidence(N1_CB2_SENTS, {
      9: '退屈から逃げ続ける行為が、自ら面白さを見いだす力を痩せ細らせている',
      10: '退屈とは時間の浪費ではなく、新しい興味や発想が芽生える前の静かな準備段階',
      12: '退屈と向き合える余白を守ることこそ、創造的な思考を枯らさないための確かな条件',
    }),
    glossary: [
      { word: '痩せ細らせている', reading: 'やせほそらせている', hv: 'SẤU TẾ', meaning: 'đang làm gầy mòn, suy kiệt dần', isKey: true },
      { word: '浪費', reading: 'ろうひ', hv: 'LÃNG PHÍ', meaning: 'sự lãng phí' },
      { word: '芽生える', reading: 'めばえる', hv: 'NHA SINH', meaning: 'nảy mầm, chớm hình thành', isKey: true },
      { word: '譲り渡さず', reading: 'ゆずりわたさず', hv: 'NHƯỢNG ĐỘ', meaning: 'không nhường lại, không giao phó' },
      { word: '枯らさない', reading: 'からさない', hv: 'KHÔ', meaning: 'không để khô héo, cạn kiệt', isKey: true },
    ],
    signpostTip: 'Đoạn cuối tái định nghĩa chủ đề bằng khung N1 quen thuộc 「退屈とはAではなく、Bにほかならない」 — đừng nhầm sang cách nhìn của nền kinh tế chú ý ở đoạn 1!',
    options: [
      '新しい発想が生まれるための準備段階であり、意図的に情報を遮断して向き合う価値がある。',
      '現代社会において真っ先に取り除くべき不快な欠陥であり、娯楽で完全に埋めるべきものだ。',
      '創造性を高めるには、仕事以外の時間はすべてデジタル機器を完全に断って生活するしかない。',
      '退屈を我慢しても発想は生まれないため、待機時間は効率よく知識を詰め込むべきである。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy nhầm quan điểm bị phê phán ở đoạn 1: coi buồn chán là "khiếm khuyết cần loại bỏ ngay" là cách nhìn của nền kinh tế chú ý, KHÔNG phải lập trường tác giả.',
      'Bẫy cực đoan hóa câu 12: tác giả nói rõ không cần cắt đứt hoàn toàn thiết bị số (完全に断つ必要はない), chỉ cần chủ động tạo khoảng trống trong ngày.',
      'Bẫy trái toàn bộ luận điểm đoạn 2 & 4: tác giả xem buồn chán là giai đoạn chuẩn bị tĩnh lặng để ý tưởng nảy mầm.',
    ],
    explanation: 'Đoạn 4 tái định nghĩa: buồn chán không phải sự lãng phí thời gian mà là giai đoạn chuẩn bị cho sáng tạo; cần chủ động dành khoảng trống không nạp thông tin để đối diện với nó.',
    cardDraft: {
      front: '芽生える',
      reading: 'めばえる',
      meaning: 'Nảy mầm; chớm hình thành (ý tưởng, tình cảm, ý thức)',
      example: '退屈は新しい興味や発想が芽生える前の準備段階だ。',
      exampleReading: 'たいくつはあたらしいきょうみやはっそうがめばえるまえのじゅんびだんかいだ。',
      exampleMeaning: 'Buồn chán là giai đoạn chuẩn bị trước khi hứng thú và ý tưởng mới nảy mầm.',
      notes: 'Hán Việt: NHA SINH. Hay đi với 疑問が芽生える / 連帯感が芽生える.',
      kind: 'Từ vựng',
    },
  },

  // N1-3a
  {
    id: 'q-ext-n1-choubun-3a',
    level: 'N1',
    tier: 3,
    tierLabel: 'Trường văn N1 (Chōbun)',
    prompt: '「知識の不足を補えば納得する」という専門家の発想がうまくいかない理由として、本文が挙げていることは何か。',
    sentences: withEvidence(N1_CB3_SENTS, {
      4: '市民がリスクを判断する際に重んじているのは、確率の大小だけではない',
      5: '責任や公平さ、機関への過去の信頼といった価値判断が深く絡み合っている',
      6: '正論だけを押し付ければ、懸念を切り捨てられたと感じて耳を閉ざしてしまう',
    }),
    glossary: [
      { word: '払拭', reading: 'ふっしょく', hv: 'PHẤT THỨC', meaning: 'xua tan, gột sạch (lo âu, nghi ngờ)', isKey: true },
      { word: 'すれ違い', reading: 'すれちがい', hv: 'SÁT VI', meaning: 'sự lệch pha, không gặp nhau về quan điểm' },
      { word: '絡み合っている', reading: 'からみあっている', hv: 'LẠC HỢP', meaning: 'đan xen, quấn chặt vào nhau', isKey: true },
      { word: '正論', reading: 'せいろん', hv: 'CHÍNH LUẬN', meaning: 'lý lẽ nghe có vẻ đúng nhưng cứng nhắc', isKey: true },
      { word: '切り捨てられた', reading: 'きりすてられた', hv: 'THIẾT XẢ', meaning: 'bị gạt bỏ phũ phàng' },
    ],
    signpostTip: 'Bám từ nối giải thích trực tiếp 「なぜなら、〜だけではないからだ」 ở đoạn 2 — chỉ ra các yếu tố giá trị ngoài xác suất!',
    options: [
      '市民は確率だけでなく公平さや責任、機関への信頼も含めて判断しており、データの一方的な提示は懸念の軽視と受け止められるから。',
      '一般市民には統計の確率や資料を読む能力が欠けており、どれだけ説明しても理解できないから。',
      '科学的な調査データそのものが常に誤っているため、市民が数値を信じる必要がないから。',
      '専門家が感情的な言葉ばかりを使い、正確な数値や調査資料を公開しようとしないから。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy nhầm chính định kiến bị phê phán: cho rằng dân "thiếu năng lực/kiến thức" chính là lối tư duy sai lầm ở đoạn 1 bị đoạn 2 bác bỏ.',
      'Bẫy cực đoan hóa đoạn 3: tác giả khẳng định không được xem nhẹ căn cứ khoa học (科学的根拠を軽視する意味ではない).',
      'Bẫy đảo ngược đoạn 1–2: chuyên gia đã đưa dữ liệu và lý lẽ chính xác một chiều, vấn đề là họ áp đặt mà bỏ qua nỗi lo về công bằng và niềm tin.',
    ],
    explanation: 'Đoạn 2 giải thích: người dân đánh giá rủi ro dựa trên cả trách nhiệm, sự công bằng và độ tin cậy của cơ quan; áp đặt dữ liệu một chiều khiến họ cảm thấy nỗi lo bị gạt bỏ và thêm ngờ vực.',
    cardDraft: {
      front: '払拭',
      reading: 'ふっしょく',
      meaning: 'Xua tan hoàn toàn, xóa bỏ (nỗi lo, định kiến, nghi ngờ)',
      example: '数値だけでは市民の不安は容易に払拭されない。',
      exampleReading: 'すうちだけではしみんのふあんはよういにふっしょくされない。',
      exampleMeaning: 'Chỉ riêng số liệu không dễ xua tan nỗi lo của người dân.',
      notes: 'Hán Việt: PHẤT THỨC. Cụm N1 cực chuẩn: 不安を払拭する / 偏見を払拭する.',
      kind: 'Từ vựng',
    },
  },
  // N1-3b
  {
    id: 'q-ext-n1-choubun-3b',
    level: 'N1',
    tier: 3,
    tierLabel: 'Trường văn N1 (Chōbun)',
    prompt: '科学的な知見と市民の信頼を結ぶために、筆者が最も重要だと主張していることは何か。',
    sentences: withEvidence(N1_CB3_SENTS, {
      11: '科学が答えられる範囲と価値観を擦り合わせる範囲を分け、不確実さも含めて率直に開示する',
      12: '一方向の啓発から脱却し、互いの前提や懸念をテーブルに載せる双方向の対話を重ねる',
    }),
    glossary: [
      { word: '擦り合わせて', reading: 'すりあわせて', hv: 'SÁT HỢP', meaning: 'đối chiếu, điều chỉnh cho khớp nhau', isKey: true },
      { word: '開示', reading: 'かいじ', hv: 'KHAI THỊ', meaning: 'công khai minh bạch (thông tin)', isKey: true },
      { word: '啓発', reading: 'けいはつ', hv: 'KHẢI PHÁT', meaning: 'truyền đạt khai sáng, nâng cao nhận thức', isKey: true },
      { word: '脱却', reading: 'だっきゃく', hv: 'THOÁT KHƯỚC', meaning: 'thoát khỏi, rũ bỏ hẳn (lối cũ)' },
      { word: '揺るぎない', reading: 'ゆるぎない', hv: 'DAO', meaning: 'vững chắc không gì lay chuyển' },
    ],
    signpostTip: 'Đoạn cuối dùng khung N1 「もちろん〜という意味ではない。むしろ重要なのは〜脱却し、〜過程にこそ」 — chọn phương án giữ cả khoa học lẫn đối thoại minh bạch!',
    options: [
      '不確実さも含めて情報を率直に開示し、科学の領域と価値判断を分けつつ市民と双方向の対話を重ねること。',
      '市民の不安を刺激しないよう、未知の不確実な要素は伏せて安全性だけを強調して伝えること。',
      '科学的な根拠にこだわらず、その場の市民感情や多数決の雰囲気だけで政策を迅速に決めること。',
      '対話には時間がかかりすぎるため、専門家が一方的に啓発して合意形成を短縮すること。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy đảo ngược đoạn cuối: tác giả yêu cầu công khai thẳng thắn CẢ phần bất định chưa biết hết (未知の不確実さも含めて率直に開示).',
      'Bẫy rơi vào điều bị bác ở đoạn cuối: tác giả nhấn mạnh KHÔNG xem nhẹ căn cứ khoa học để quyết theo bầu không khí.',
      'Bẫy trái câu kết: tác giả yêu cầu thoát khỏi lối truyền đạt giáo huấn một chiều (一方向の啓発から脱却), chấp nhận tốn thời gian để đối thoại hai chiều.',
    ],
    explanation: 'Đoạn 3 khẳng định: cần phân định rõ phần khoa học và phần giá trị xã hội, minh bạch cả điều chưa chắc chắn, và kiên trì đối thoại hai chiều thay vì giảng giải một chiều.',
    cardDraft: {
      front: '脱却',
      reading: 'だっきゃく',
      meaning: 'Thoát khỏi, rũ bỏ hẳn (tư duy cũ, tình trạng trì trệ)',
      example: '一方向の啓発から脱却し、双方向の対話を重ねる必要がある。',
      exampleReading: 'いっぽうこうのけいはつからだっきゃくし、そうほうこうのたいわをかさねるひつようがある。',
      exampleMeaning: 'Cần thoát khỏi lối truyền đạt một chiều và kiên trì đối thoại hai chiều.',
      notes: 'Hán Việt: THOÁT KHƯỚC. Cực hay đi với 〜から脱却する ở JLPT N1.',
      kind: 'Từ vựng',
    },
  },

  // N1-4a
  {
    id: 'q-ext-n1-choubun-4a',
    level: 'N1',
    tier: 3,
    tierLabel: 'Trường văn N1 (Chōbun)',
    prompt: '紙や石などの物理媒体と比べたとき、デジタル記録が持つ特有の危うさとして本文が述べていることは何か。',
    sentences: withEvidence(N1_CB4_SENTS, {
      4: '古い和紙や木簡は黄ばんだり虫に食われたりしても肉眼で部分的にたどれる',
      5: '形式変更やソフト終了、サービス閉鎖によってある日一斉に解読不能へ陥る',
      6: '再生環境の鎖が一つ切れた瞬間に丸ごと無へ帰す危うさ',
    }),
    glossary: [
      { word: '免れ', reading: 'まぬがれ', hv: 'MIỄN', meaning: 'tránh khỏi, thoát khỏi (thiệt hại/rủi ro)', isKey: true },
      { word: '警鐘', reading: 'けいしょう', hv: 'CẢNH CHUNG', meaning: 'hồi chuông cảnh báo', isKey: true },
      { word: '書簡', reading: 'しょかん', hv: 'THƯ GIẢN', meaning: 'thư từ cổ/văn thư' },
      { word: '解読不能', reading: 'かいどくふのう', hv: 'GIẢI ĐỘC BẤT NĂNG', meaning: 'không thể giải mã/đọc nổi nữa', isKey: true },
      { word: '風化', reading: 'ふうか', hv: 'PHONG HÓA', meaning: 'bào mòn dần theo thời gian' },
    ],
    signpostTip: 'Đọc phép đối chiếu ở đoạn 2 (「〜のに対し」): giấy/đá phong hóa TỪ TỪ còn đọc được một phần vs dữ liệu số đứt 1 mắt xích là MẤT TRỌN ĐỒNG LOẠT!',
    options: [
      '緩やかに劣化するのではなく、形式や再生環境の変化ひとつで一斉に読めなくなり丸ごと失われやすい点。',
      '紙や石と違って複製や検索に時間がかかるため、世界中の研究者と共有しにくい点。',
      '火災や虫食いなどの物理的な損傷に対して、和紙よりもはるかに弱い点。',
      'クラウド上のデータ量が少なすぎるため、歴史学の研究資料として価値が低い点。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy trái đoạn 1: ưu điểm của số hóa chính là sao chép gọn nhẹ và tìm kiếm tức thì toàn cầu.',
      'Bẫy trộn lẫn thuộc tính hai vế: mối mọt là đặc điểm của giấy dó/thẻ gỗ; dữ liệu số gặp nguy cơ từ lỗi định dạng, hết phần mềm đọc và đóng cửa dịch vụ.',
      'Bẫy ngược đoạn 3: lượng dữ liệu số không hề ít mà đang tăng lên VÔ HẠN (際限なく増えた).',
    ],
    explanation: 'Đoạn 2 đối chiếu: giấy hay thẻ gỗ dù phong hóa qua nhiều thế kỷ vẫn lần đọc được một phần, còn dữ liệu số hễ đổi định dạng, mất phần mềm đọc hay đóng dịch vụ là đồng loạt không thể giải mã và mất sạch.',
    cardDraft: {
      front: '警鐘',
      reading: 'けいしょう',
      meaning: 'Hồi chuông cảnh báo',
      example: '専門家の間ではデジタル暗黒時代への警鐘が鳴らされている。',
      exampleReading: 'せんもんかのあいだではでじたるあんこくじだいへのけいしょうがならされている。',
      exampleMeaning: 'Trong giới chuyên gia đang vang lên hồi chuông cảnh báo về kỷ nguyên tăm tối kỹ thuật số.',
      notes: 'Hán Việt: CẢNH CHUNG. Quán dụng ngữ N1: 警鐘を鳴らす.',
      kind: 'Từ vựng',
    },
  },
  // N1-4b
  {
    id: 'q-ext-n1-choubun-4b',
    level: 'N1',
    tier: 3,
    tierLabel: 'Trường văn N1 (Chōbun)',
    prompt: 'デジタル時代の記録を後世へ伝えることについて、筆者が最も訴えたいことは何か。',
    sentences: withEvidence(N1_CB4_SENTS, {
      8: '放置されたままサーバーに眠る記録は実際には静かに忘却へ向かっている',
      10: '未来へ残す力は技術の自動保存機能に宿るのではない',
      12: '媒体を移し替え目録を整え続ける人間の継続的な意思と社会的な予算配分があって初めて手渡される',
    }),
    glossary: [
      { word: '際限なく', reading: 'さいげんなく', hv: 'TẾ HẠN', meaning: 'không có điểm dừng, vô hạn', isKey: true },
      { word: '移行', reading: 'いこう', hv: 'DI HÀNH', meaning: 'chuyển đổi sang hệ thống/định dạng mới' },
      { word: '忘却', reading: 'ぼうきゃく', hv: 'VONG KHƯỚC', meaning: 'sự lãng quên', isKey: true },
      { word: '目録', reading: 'もくろく', hv: 'MỤC LỤC', meaning: 'danh mục lưu trữ, mục lục tư liệu', isKey: true },
      { word: '配分', reading: 'はいぶん', hv: 'PHỐI PHÂN', meaning: 'phân bổ (ngân sách, nguồn lực)' },
    ],
    signpostTip: 'Đọc 2 câu kết sau 「結局のところ」: công thức 「〜に宿るのではない。〜があって初めて〜手渡される」 chỉ rõ vai trò con người & ngân sách duy trì!',
    options: [
      '技術任せにせず、人間の継続的な意思と社会的な予算で形式の移行や目録整備を続けることが不可欠だ。',
      'デジタル化自体を中止し、すべての現代の情報を和紙や石に書き直して保管すべきだ。',
      'クラウドへ一度アップロードすれば自動保存されるため、人手や予算をかける必要はない。',
      '民間企業にサーバーの維持を完全に委ね、公的な目録づくりは省略するのが効率的だ。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy cực đoan hóa ngoài bài: tác giả ghi nhận lợi ích lớn của số hóa ở đoạn 1, không hề đòi quay về khắc đá viết giấy dó.',
      'Bẫy nhầm chính ảo tưởng ở đoạn 1 bị bác bỏ ở câu 9–10: bỏ mặc trên máy chủ tự lưu chính là trượt về sự lãng quên.',
      'Bẫy trái đoạn 2 & 4: dịch vụ tư nhân có thể đóng cửa (民間サービスの閉鎖); bài nhấn mạnh cần phân bổ ngân sách xã hội và lập danh mục liên tục.',
    ],
    explanation: 'Đoạn cuối chốt luận điểm: dữ liệu không tự sống sót nhờ công nghệ lưu tự động; chỉ khi có ý chí liên tục của con người cùng ngân sách xã hội để chuyển định dạng và lập danh mục thì ký ức số mới thành lịch sử.',
    cardDraft: {
      front: '忘却',
      reading: 'ぼうきゃく',
      meaning: 'Sự lãng quên, chìm vào quên lãng',
      example: '放置された記録は静かに忘却へと向かっている。',
      exampleReading: 'ほうちされたきろくはしずかにぼうきゃくへとむかっている。',
      exampleMeaning: 'Những tư liệu bị bỏ mặc đang lặng lẽ hướng về sự lãng quên.',
      notes: 'Hán Việt: VONG KHƯỚC. Từ văn viết/xã luận cao cấp N1.',
      kind: 'Từ vựng',
    },
  },
];

// --- N1 CHOUBUN 5: Material Patina (経年美化) vs Industrial Uniformity ---
const N1_CB5_SENTS: readonly BaseSentence[] = [
  {
    ruby: '現代[げんだい]の住宅[じゅうたく]や日用[にちよう]品[ひん]を見渡[みわた]すと、新品[しんぴん]の瞬間[しゅんかん]に最[もっと]も均質[きんしつ]で美[うつく]しく見[み]えるよう設計[せっけい]された工業[こうぎょう]素材[そざい]に囲[かこ]まれている。',
    vi: 'Nhìn quanh nhà ở và đồ dùng hằng ngày hiện đại, ta thấy mình được bao bọc bởi các vật liệu công nghiệp thiết kế sao cho đồng đều và đẹp mắt nhất ngay khoảnh khắc vừa mua mới.',
  },
  {
    ruby: '木目[もくめ]調[ちょう]の樹脂[じゅし]シートを貼[は]った床[ゆか]や傷[きず]のつきにくい合成[ごうせい]皮革[ひかく]、均一[きんいつ]な塗装[とそう]を施[ほどこ]した壁[かべ]材[ざい]は、購入[こうにゅう]時[じ]の価格[かかく]を抑[おさ]え、手入[てい]れの手間[てま]を省[はぶ]いてくれる。',
    vi: 'Sàn dán phim nhựa vân gỗ, da tổng hợp khó xước hay vật liệu tường phủ sơn đồng nhất giúp hạ giá lúc mua và bớt công chăm sóc.',
  },
  {
    ruby: 'だが、こうした素材[そざい]には決定[けってい]的[てき]な特徴[とくちょう]がある。それは、使[つか]い始[はじ]めた瞬間[しゅんかん]が価値[かち]の頂点[ちょうてん]であり、時間[じかん]の経過[けいか]とともにひたすら「劣化[れっか]」へ向[む]かう点[てん]だ。\n\n',
    vi: 'Tuy nhiên, những vật liệu này mang một đặc tính mang tính quyết định: khoảnh khắc bắt đầu dùng chính là đỉnh giá trị, và theo dòng thời gian chúng chỉ đi một chiều về phía "xuống cấp".',
  },
  {
    ruby: '表面[ひょうめん]の薄[うす]い化粧[けしょう]層[そう]がいったん剥[は]がれれば下地[したじ]の合板[ごうはん]が露出[ろしゅつ]し、どれだけ磨[みが]いても元[もと]の姿[すがた]には戻[もど]らない。',
    vi: 'Một khi lớp phủ bề mặt mỏng bong tróc, lõi ván ép bên dưới lộ ra, có lau bóng cỡ nào cũng chẳng thể trở về diện mạo ban đầu.',
  },
  {
    ruby: 'そのため使用者[しようしゃ]は、小[ちい]さな傷[きず]や変色[へんしょく]を目[め]にした途端[とたん]に「みすぼらしくなった」と感[かん]じ、修繕[しゅうぜん]よりも丸[まる]ごと買[か]い替[か]える選択[せんたく]へと自然[しぜん]に傾[かたむ]く。',
    vi: 'Vì thế, ngay khi thấy vết xước hay vết ố nhỏ, người dùng lập tức cảm thấy đồ đạc "trở nên cũ nát" và tự nhiên nghiêng về phương án thay mới toàn bộ hơn là tu sửa.',
  },
  {
    ruby: 'つまり、均質[きんしつ]な工業[こうぎょう]素材[そざい]に囲[かこ]まれた暮[く]らしは、私[わたし]たちの美意識[びいしき]を知[し]らぬ間[ま]に「古[ふる]びること＝汚[よご]れや価値[かち]の喪失[そうしつ]」とみなす方向[ほうこう]へ書[か]き換[か]え、買[か]い替[か]えを前提[ぜんてい]とした消費[しょうひ]感覚[かんかく]を定着[ていちゃく]させてきたのである。\n\n',
    vi: 'Nói cách khác, lối sống vây quanh bởi vật liệu công nghiệp đồng nhất đã âm thầm viết lại thẩm mỹ của chúng ta theo hướng coi "cũ đi đồng nghĩa với bẩn và mất giá trị", làm ăn sâu tâm lý tiêu dùng mặc định phải thay mới.',
  },
  {
    ruby: 'これに対[たい]し、無垢[むく]の木材[もくざい]や土壁[つちかべ]、銅板[どうばん]の屋根[やね]や本革[ほんがわ]の財布[さいふ]は、時間[じかん]との関係[かんけい]がまったく異[こと]なる。',
    vi: 'Trái lại, gỗ nguyên khối, tường đất trát truyền thống, mái đồng hay chiếc ví da thật lại có mối quan hệ hoàn toàn khác với thời gian.',
  },
  {
    ruby: '陽光[ようこう]を浴[あ]び、人[ひと]の手[て]に触[ふ]れ、時[とき]に油[あぶら]を差[さ]したり削[けず]り直[なお]したりして手入[てい]れを重[かさ]ねることで、表面[ひょうめん]に深[ふか]い艶[つや]と味[あじ]わいが宿[やど]っていく。',
    vi: 'Khi tắm nắng gió, chạm qua bàn tay con người và thi thoảng được thoa dầu hay bào sửa chăm chút, bề mặt dần hiện lên độ bóng sâu và vẻ trầm mặc đậm đà.',
  },
  {
    ruby: '建築[けんちく]や工芸[こうげい]の世界[せかい]で「経年[けいねん]美化[びか]」と呼[よ]ばれるこの変化[へんか]は、単[たん]なる懐古[かいこ]趣味[しゅみ]ではない。',
    vi: 'Sự chuyển biến được gọi là "đẹp lên theo năm tháng" trong giới kiến trúc và thủ công mỹ nghệ ấy không đơn thuần là thú hoài cổ.',
  },
  {
    ruby: '付[つ]いた傷[きず]さえ家族[かぞく]の暮[く]らしの履歴[りれき]として受[う]け入[い]れられる素材[そざい]と暮[く]らすことは、物[もの]を使[つか]い捨[す]てる消費者[しょうひしゃ]から、手入[てい]れしながら付[つ]き合[あ]う管理者[かんりしゃ]へと人[ひと]の姿勢[しせい]を変[か]える力[ちから]を持[も]つ。\n\n',
    vi: 'Sống cùng vật liệu cho phép đón nhận cả vết xước như trang nhật ký sinh hoạt của gia đình có sức mạnh chuyển đổi tâm thế con người từ kẻ tiêu dùng dùng xong bỏ sang người chăm nom gắn bó lâu dài.',
  },
  {
    ruby: 'むろん、予算[よさん]や機能[きのう]面[めん]からすべての建材[けんざい]や道具[どうぐ]を自然[しぜん]素材[そざい]へ置[お]き換[か]えるのは現実[げんじつ]的[てき]でない。',
    vi: 'Tất nhiên, xét về ngân sách và công năng thì việc thay thế toàn bộ vật liệu xây dựng lẫn đồ dùng sang chất liệu tự nhiên là không thực tế.',
  },
  {
    ruby: 'だが、毎日[まいにち]手[て]が触[ふ]れる机[つくえ]や器[うつわ]の一[ひと]つだけでも、時間[じかん]を味方[みかた]につけて育[そだ]つ素材[そざい]を選[えら]び取[と]ってみる価値[かち]は大[おお]きい。',
    vi: 'Nhưng chỉ cần chọn lấy dù chỉ một chiếc bàn hay chiếc bát chạm tay hằng ngày từ chất liệu có thể lớn lên cùng thời gian cũng mang lại giá trị rất lớn.',
  },
  {
    ruby: '新品[しんぴん]の完全[かんぜん]さだけを美[び]の基準[きじゅん]とする束縛[そくばく]を解[と]き、経年[けいねん]変化[へんか]を慈[いつく]しむ目[め]を取[と]り戻[もど]すことが、持続[じぞく]可能[かのう]な暮[く]らしを内面[ないめん]から支[ささ]える確[たし]かな土台[どだい]となるだろう。',
    vi: 'Gỡ bỏ sự trói buộc chỉ coi sự hoàn hảo lúc mới tinh là chuẩn mực cái đẹp và khôi phục ánh nhìn nâng niu dấu ấn thời gian sẽ trở thành nền tảng vững chắc nuôi dưỡng lối sống bền vững từ bên trong.',
  },
];

// --- N1 CHOUBUN 6: Hyper-Personalized Algorithms & Shrinking Civic Commons ---
const N1_CB6_SENTS: readonly BaseSentence[] = [
  {
    ruby: '動画[どうが]配信[はいしん]からニュースアプリ、ネット通販[つうはん]に至[いた]るまで、現代[げんだい]の情報[じょうほう]環境[かんきょう]は利用者[りようしゃ]一人[ひとり]ひとりの閲覧[えつらん]履歴[りれき]に合[あ]わせて徹底[てってい]して最適化[さいてきか]されている。',
    vi: 'Từ nền tảng phát video, ứng dụng tin tức đến mua sắm trực tuyến, môi trường thông tin hiện đại được tối ưu hóa triệt để theo lịch sử xem của từng cá nhân.',
  },
  {
    ruby: '関心[かんしん]のない話題[わだい]を自動[じどう]で省[はぶ]き、自分[じぶん]の好[この]みや価値[かち]観[かん]に響[ひび]く情報[じょうほう]だけを届[とど]けてくれるパーソナライズ技術[ぎじゅつ]は、情報[じょうほう]過多[かた]の時代[じだい]に欠[か]かせない羅針盤[らしんばん]として歓迎[かんげい]されてきた。',
    vi: 'Công nghệ cá nhân hóa tự động lọc bỏ chủ đề không quan tâm và chỉ đưa tới thông tin hợp gu, hợp hệ giá trị đã được chào đón như chiếc la bàn không thể thiếu trong thời đại quá tải thông tin.',
  },
  {
    ruby: '望[のぞ]む情報[じょうほう]へ瞬時[しゅんじ]にたどり着[つ]ける快適[かいてき]さ自体[じたい]を否定[ひてい]する人[ひと]は少[すく]ないだろう。\n\n',
    vi: 'Chắc chẳng mấy ai phủ nhận bản thân sự thoải mái khi chạm tới thông tin mình mong muốn chỉ trong chớp mắt.',
  },
  {
    ruby: 'しかし、この快適[かいてき]な最適化[さいてきか]が社会[しゃかい]全体[ぜんたい]に行[い]き渡[わた]った結果[けっか]、かつて新聞[しんぶん]の紙面[しめん]やテレビの編成[へんせい]、街[まち]の書店[しょてん]が担[にな]っていた「望[のぞ]まない出会[であ]い」の場[ば]が静[しず]かに失[うしな]われつつある。',
    vi: 'Tuy nhiên, khi sự tối ưu dễ chịu ấy phủ khắp toàn xã hội, không gian của những "cuộc gặp gỡ không đặt trước" vốn từng do trang báo giấy, khung sóng truyền hình hay hiệu sách phố đảm nhiệm đang lặng lẽ mất đi.',
  },
  {
    ruby: '以前[いぜん]はスポーツ面[めん]を開[ひら]くついでに隣[となり]の国際[こくさい]問題[もんだい]の見出[みだ]しが目[め]に入[はい]り、書棚[しょだな]を歩[ある]くうちに関心[かんしん]外[がい]の分野[ぶんや]の背表紙[せびょうし]に引[ひ]き留[と]められる経験[けいけん]が日常[にちじょう]的[てき]にあった。',
    vi: 'Trước kia, chuyện tiện mở trang thể thao rồi lọt vào mắt tiêu đề thời sự quốc tế bên cạnh, hay dạo quanh kệ sách rồi bị níu chân bởi gáy một cuốn sách ngoài lĩnh vực quan tâm vốn diễn ra như cơm bữa.',
  },
  {
    ruby: '一見[いっけん]ノイズに思[おも]えるこうした偶然[ぐうぜん]の接触[せっしょく]こそが、「世[よ]の中[なか]には自分[じぶん]とは異[こと]なる立場[たちば]や課題[かだい]を抱[かか]えた人々[ひとびと]がいる」という共通[きょうつう]の現実[げんじつ]感覚[かんかく]を下支[したざさ]えしていたのである。\n\n',
    vi: 'Chính những va chạm tình cờ thoạt tưởng như nhiễu loạn ấy lại nâng đỡ từ bên dưới cảm nhận về một thực tại chung rằng "giữa đời còn nhiều người mang lập trường và nỗi trăn trở khác mình".',
  },
  {
    ruby: 'アルゴリズムが過去[かこ]の傾向[けいこう]を学習[がくしゅう]し続[つづ]ければ、人[ひと]の視野[しや]は心地[ここち]よい既知[きち]の鏡[かがみ]の中[なか]へ閉[と]じ込[こ]められ、異[こと]なる意見[いけん]は「非常識[ひじょうしき]な異物[いぶつ]」として映[うつ]りやすくなる。',
    vi: 'Nếu thuật toán cứ tiếp tục học theo xu hướng quá khứ, tầm nhìn con người sẽ bị nhốt trong tấm gương quen thuộc êm ái, còn ý kiến khác biệt dễ hiện ra như "dị vật vô lý".',
  },
  {
    ruby: '同[おな]じ国[くに]や街[まち]に暮[く]らしながら、見[み]ているニュースも危機[きき]感[かん]の対象[たいしょう]もまったく噛[か]み合[あ]わない状態[じょうたい]が進[すす]めば、民主[みんしゅ]社会[しゃかい]の前提[ぜんてい]である公共[こうきょう]の議論[ぎろん]そのものが足場[あしば]を失[うしな]う。',
    vi: 'Nếu tình trạng sống cùng một đất nước hay thành phố mà tin tức nhìn thấy lẫn đối tượng lo âu hoàn toàn lệch nhịp tiếp tục sâu rộng, chính nền thảo luận công cộng — tiền đề của xã hội dân chủ — sẽ mất chỗ đứng.',
  },
  {
    ruby: '分断[ぶんだん]は悪意[あくい]ある煽動[せんどう]だけから生[う]まれるのではなく、一人[ひとり]ひとりに親切[しんせつ]すぎる推薦[すいせん]設計[せっけい]の積[つ]み重[かさ]ねからも静[しず]かに進行[しんこう]するのだ。\n\n',
    vi: 'Sự chia rẽ không chỉ sinh ra từ những lời kích động ác ý, mà còn âm thầm tiến triển từ sự cộng dồn của những thiết kế gợi ý quá đỗi chiều chuộng từng cá nhân.',
  },
  {
    ruby: 'したがって、情報[じょうほう]技術[ぎじゅつ]の利便[りべん]性[せい]を享受[きょうじゅ]しつつも、すべてをアルゴリズムの推薦[すいせん]に委[ゆだ]ねきらない工夫[くふう]が私[わたし]たち自身[じしん]にも社会[しゃかい]設計[せっけい]にも求[もと]められている。',
    vi: 'Do đó, trong khi tận hưởng tiện ích công nghệ thông tin, cả mỗi cá nhân lẫn thiết kế xã hội đều cần giải pháp không phó thác trọn vẹn cho đề xuất của thuật toán.',
  },
  {
    ruby: '図書館[としょかん]や公共[こうきょう]放送[ほうそう]、多様[たよう]な声[こえ]が交差[こうさ]する地域[ちいき]の広場[ひろば]のように、意図[いと]せず他者[たしゃ]の関心[かんしん]に触[ふ]れてしまう「少[すこ]し不便[ふべん]な共有[きょうゆう]空間[くうかん]」を意識[いしき]的[てき]に維持[いじ]すること。',
    vi: 'Chủ động duy trì những "không gian chung hơi bất tiện một chút" — như thư viện, phát thanh truyền hình công cộng hay quảng trường địa phương nơi nhiều tiếng nói giao nhau khiến ta vô tình chạm tới mối quan tâm của người khác.',
  },
  {
    ruby: '効率[こうりつ]よく好[す]きなものだけを集[あつ]める世界[せかい]に風穴[かざあな]を開[あ]け、予期[よき]せぬ違和感[いわかん]と出会[であ]う余地[よち]を残[のこ]すことこそ、共通[きょうつう]の現実[げんじつ]を守[まも]り抜[ぬ]く鍵[かぎ]である。',
    vi: 'Mở một khe gió vào thế giới chỉ gom gọn những gì mình thích và chừa lại khoảng trống để chạm mặt những cảm giác lạ lẫm không ngờ tới — đó mới là chìa khóa bảo vệ thực tại chung.',
  },
];

// --- N1 CHOUBUN 7: The Myth of Neutral Language & Framing in Public Debate ---
const N1_CB7_SENTS: readonly BaseSentence[] = [
  {
    ruby: '公的[こうてき]な政策[せいさく]や社会[しゃかい]問題[もんだい]を論[ろん]じるとき、私[わたし]たちは言葉[ことば]を「事実[じじつ]をありのまま運[はこ]ぶ透明[とうめい]な器[うつわ]」のように扱[あつか]いがちである。',
    vi: 'Khi bàn luận chính sách công hay vấn đề xã hội, chúng ta thường có xu hướng xem ngôn từ như "chiếc bình trong suốt chuyên chở nguyên vẹn sự thật".',
  },
  {
    ruby: 'とりわけ行政[ぎょうせい]文書[ぶんしょ]や統計[とうけい]報告[ほうこく]に用[もち]いられる硬[かた]い専門[せんもん]用語[ようご]は、感情[かんじょう]を排[はい]した客観[きゃっかん]的[てき]で価値[かち]中立[ちゅうりつ]的[てき]な表現[ひょうげん]に見[み]えやすい。',
    vi: 'Đặc biệt các thuật ngữ chuyên môn khô cứng dùng trong văn bản hành chính hay báo cáo thống kê rất dễ mang dáng vẻ khách quan, trung lập về giá trị và không dính dáng cảm xúc.',
  },
  {
    ruby: 'しかし実際[じっさい]には、ある現実[げんじつ]にどの名前[なまえ]を与[あた]えるかを選[えら]んだ瞬間[しゅんかん]に、すでに特定[とくてい]の視点[してん]と評価[ひょうか]の枠組[わくぐ]みが組[く]み込[こ]まれている。\n\n',
    vi: 'Thế nhưng trên thực tế, ngay khoảnh khắc chọn đặt cho một thực tại cái tên nào, một góc nhìn và khung đánh giá nhất định đã được cài cắm sẵn vào đó.',
  },
  {
    ruby: 'たとえば、開発[かいはつ]予定[よてい]地[ち]の雑木林[ぞうきばやし]を「未利用[みりよう]地[ち]」と呼[よ]ぶか「地域[ちいき]の生態系[せいたいけい]」と呼[よ]ぶかで、読[よ]む人[ひと]の頭[あたま]に浮[う]かぶ妥当[だとう]な処置[しょち]はまったく変[か]わる。',
    vi: 'Chẳng hạn, tùy việc gọi khu rừng tạp trong diện quy hoạch là "đất chưa khai thác" hay "hệ sinh thái địa phương", biện pháp xử lý hợp lý nảy lên trong đầu người đọc sẽ thay đổi hoàn toàn.',
  },
  {
    ruby: '前者[ぜんしゃ]の呼称[こしょう]のもとでは伐採[ばっさい]して活用[かつよう]することが合理的[ごうりてき]に映[うつ]り、後者[こうしゃ]のもとでは保全[ほぜん]こそが優先[ゆうせん]課題[かだい]として立[た]ち上[あ]がる。',
    vi: 'Dưới tên gọi thứ nhất, chặt hạ để khai thác hiện lên đầy hợp lý; còn dưới tên gọi thứ hai, bảo tồn lại nổi lên thành ưu tiên hàng đầu.',
  },
  {
    ruby: 'また、同[おな]じ制度[せいど]改正[かいせい]であっても「財政[ざいせい]の健全[けんぜん]化[か]」と名付[なづ]けるか「給付[きゅうふ]の削減[さくげん]」と名付[なづ]けるかによって、議論[ぎろん]が始[はじ]まる前[まえ]から賛否[さんぴ]の重心[じゅうしん]は大[おお]きく傾[かたむ]く。',
    vi: 'Tương tự, cùng một đợt sửa đổi chế độ nhưng tùy đặt tên là "lành mạnh hóa tài khóa" hay "cắt giảm trợ cấp", cán cân ủng hộ và phản đối đã nghiêng hẳn ngay trước khi tranh luận bắt đầu.',
  },
  {
    ruby: '認知[にんち]科学[かがく]で「フレーミング」と呼[よ]ばれるこの作用[さよう]は、嘘[うそ]をついているわけではないからこそ、受[う]け手[て]が誘導[ゆうどう]に気[き]づきにくいという厄介[やっかい]な性質[せいしつ]を持[も]つ。\n\n',
    vi: 'Tác động được gọi là "đóng khung nhận thức" (framing) trong khoa học nhận thức này mang đặc tính oái oăm ở chỗ vì nó không nói dối trắng trợn nên người tiếp nhận rất khó nhận ra mình đang bị dẫn dắt.',
  },
  {
    ruby: 'さらに見逃[みのが]せないのは、中立[ちゅうりつ]を装[よそお]った言葉[ことば]ほど、すでに力[ちから]を持[も]つ側[がわ]の前提[ぜんてい]を「当然[とうぜん]の常識[じょうしき]」として固定[こてい]しやすい点[てん]である。',
    vi: 'Một điểm nữa không thể bỏ qua là ngôn từ càng khoác vỏ trung lập thì lại càng dễ đóng khung tiền đề của phía đang nắm ưu thế thành "lẽ thường đương nhiên".',
  },
  {
    ruby: '問題[もんだい]の枠組[わくぐ]みそのものが問[と]い直[なお]されないまま細部[さいぶ]の数値[すうち]だけを争[あらそ]っていては、本質[ほんしつ]的[てき]な選択[せんたく]肢[し]が最初[さいしょ]から議論[ぎろん]のテーブルに載[の]らないまま終[お]わってしまう。',
    vi: 'Nếu khung đặt vấn đề không hề được chất vấn lại mà chỉ tranh cãi quanh vài con số chi tiết, những lựa chọn mang tính bản chất sẽ mãi chẳng bao giờ được đặt lên bàn nghị sự.',
  },
  {
    ruby: 'しかも、報道[ほうどう]機関[きかん]やSNS[エスエヌエス]が公式[こうしき]発表[はっぴょう]の呼称[こしょう]をそのまま反復[はんぷく]すると、その枠組[わくぐ]みは検証[けんしょう]を経[へ]ないまま社会[しゃかい]全体[ぜんたい]の共通[きょうつう]言語[げんご]へと定着[ていちゃく]してしまう。',
    vi: 'Hơn nữa, khi báo chí và mạng xã hội lặp lại nguyên si tên gọi từ thông báo chính thức, khung nhìn ấy sẽ ăn sâu thành ngôn ngữ chung của toàn xã hội mà không qua kiểm chứng.',
  },
  {
    ruby: '言葉[ことば]を選[えら]ぶ力[ちから]は、実[じつ]は議論[ぎろん]の出発[しゅっぱつ]線[せん]そのものを引[ひ]く静[しず]かな権力[けんりょく]なのである。\n\n',
    vi: 'Sức mạnh chọn đặt ngôn từ thực chất chính là thứ quyền lực thầm lặng vạch ra ngay vạch xuất phát của cuộc tranh luận.',
  },
  {
    ruby: 'だからといって、言葉[ことば]を一切[いっさい]信用[しんよう]するなと主張[しゅちょう]したいわけではない。',
    vi: 'Nói vậy không có nghĩa là tôi muốn kêu gọi phủ nhận hoàn toàn niềm tin vào ngôn từ.',
  },
  {
    ruby: '私[わたし]たちが公的[こうてき]な議論[ぎろん]に向[む]き合[あ]う際[さい]に磨[みが]くべきなのは、与[あた]えられた呼称[こしょう]を無自覚[むじかく]に受[う]け入[い]れるのではなく、「この表現[ひょうげん]は誰[だれ]の視点[してん]から切[き]り取[と]られ、何[なに]を見[み]えにくくしているのか」と一歩[いっぽ]引[ひ]いて吟味[ぎんみ]する姿勢[しせい]だ。',
    vi: 'Điều ta cần rèn giũa khi đối diện tranh luận công cộng không phải là thụ động chấp nhận tên gọi có sẵn, mà là thái độ lùi lại một bước soi xét: "cách gọi này cắt lát thực tại từ góc nhìn của ai, và đang làm khuất lấp điều gì?".',
  },
  {
    ruby: '言葉[ことば]の中立[ちゅうりつ]性[せい]という幻想[げんそう]から目[め]を覚[さ]まし、別[べつ]の呼[よ]び方[かた]を想像[そうぞう]してみる習慣[しゅうかん]こそ、市民[しみん]が自律[じりつ]的[てき]な判断[はんだん]を保[たも]つための出発[しゅっぱつ]点[てん]となる。',
    vi: 'Tỉnh giấc khỏi ảo tưởng về tính trung lập tuyệt đối của ngôn từ và tập thói quen thử hình dung một cách gọi khác mới chính là điểm khởi đầu để công dân giữ được phán đoán tự chủ.',
  },
];

// --- N1 CHOUBUN 8: Illusion of Pure Meritocracy & Unseen Infrastructures of Effort ---
const N1_CB8_SENTS: readonly BaseSentence[] = [
  {
    ruby: '生[う]まれや家柄[いえがら]ではなく、本人[ほんにん]の能力[のうりょく]と努力[どりょく]によって地位[ちい]や報酬[ほうしゅう]が決[き]まる――こうした能力[のうりょく]主義[しゅぎ]の理念[りねん]は、近代[きんだい]社会[しゃかい]において公平[こうへい]な目標[もくひょう]として広[ひろ]く支持[しじ]されてきた。',
    vi: 'Không phụ thuộc xuất thân hay dòng dõi, địa vị và đãi ngộ được quyết định bằng năng lực cùng nỗ lực của chính bản thân — lý tưởng trọng năng lực ấy đã được ủng hộ rộng rãi như mục tiêu công bằng của xã hội hiện đại.',
  },
  {
    ruby: '確[たし]かに、身分[みぶん]の固定[こてい]を打[う]ち破[やぶ]り、誰[だれ]もが挑戦[ちょうせん]できる道[みち]を拓[ひら]いた歴史[れきし]的[てき]な意義[いぎ]は揺[ゆ]るがない。',
    vi: 'Quả thật, ý nghĩa lịch sử của nó trong việc phá bỏ sự cố định đẳng cấp và mở ra con đường để ai cũng có thể thử sức là không gì lay chuyển.',
  },
  {
    ruby: 'しかし近年[きんねん]、哲学[てつがく]や社会[しゃかい]学[がく]の領域[りょういき]から、「成功[せいこう]も失敗[しっぱい]もすべて個人[こじん]の努力[どりょく]次第[しだい]」という純粋[じゅんすい]な能力[のうりょく]主義[しゅぎ]がもたらす深[ふか]い歪[ゆが]みに批判[ひはん]の目[め]が向[む]けられている。\n\n',
    vi: 'Tuy nhiên những năm gần đây, từ lĩnh vực triết học và xã hội học đang hướng ánh nhìn phê phán vào sự méo mó sâu sắc do chủ nghĩa năng lực thuần túy kiểu "thành hay bại đều hoàn toàn do nỗ lực cá nhân" gây ra.',
  },
  {
    ruby: 'その核心[かくしん]にあるのは、そもそも「努力[どりょく]できること自体[じたい]」が個人[こじん]だけの所有[しょゆう]物[ぶつ]ではないという事実[じじつ]だ。',
    vi: 'Cốt lõi của phê phán ấy nằm ở sự thật rằng ngay từ đầu, bản thân "khả năng có thể nỗ lực" không phải tài sản riêng của duy nhất cá nhân.',
  },
  {
    ruby: '静[しず]かに勉強[べんきょう]できる家庭[かてい]環境[かんきょう]、失敗[しっぱい]してもやり直[なお]せる経済[けいざい]的[てき]な余裕[よゆう]、才能[さいのう]を見[み]いだして励[はげ]ましてくれた教師[きょうし]や地域[ちいき]の大人[おとな]、さらには自分[じぶん]の得意[とくい]分野[ぶんや]がたまたま高[たか]く評価[ひょうか]される時代[じだい]の巡[めぐ]り合[あ]わせ。',
    vi: 'Môi trường gia đình yên tĩnh để học, dư lực kinh tế cho phép vấp ngã làm lại, người thầy hay người lớn quanh ta từng phát hiện và khích lệ năng khiếu, hay cả sự trùng hợp thời cuộc khi sở trường của mình tình cờ được trọng vọng.',
  },
  {
    ruby: '私[わたし]たちの成果[せいか]は、本[ほん]人[にん]の粘[ねば]り強[づよ]い鍛錬[たんれん]と同時[どうじ]に、自分[じぶん]では選[えら]び取[と]れなかった無数[むすう]の偶然[ぐうぜん]と見[み]えにくい環境[かんきょう]資本[しほん]に支[ささ]えられて成[な]り立[た]っている。',
    vi: 'Thành quả của mỗi người hình thành đồng thời từ sự mài giũa bền bỉ của bản thân lẫn vô số yếu tố tình cờ và nguồn vốn môi trường vô hình mà ta không tự chọn lấy được.',
  },
  {
    ruby: '目標[もくひょう]に向[む]かって踏[ふ]ん張[ば]る気力[きりょく]そのものでさえ、幼少[ようしょう]期[き]の安心[あんしん]感[かん]や周囲[しゅうい]からの信頼[しんらい]に育[はぐく]まれる側面[そくめん]を無視[むし]することはできない。\n\n',
    vi: 'Ngay cả bản thân nghị lực bền bỉ tiến về mục tiêu cũng có khía cạnh được nuôi dưỡng bởi cảm giác an toàn thời thơ ấu và sự tin tưởng từ những người xung quanh mà ta không thể phớt lờ.',
  },
  {
    ruby: 'にもかかわらず、結果[けっか]を努力[どりょく]のみに帰属[きぞく]させる見方[みかた]が徹底[てってい]されると、社会[しゃかい]には二[ふた]つの危[あや]うい感情[かんじょう]が広[ひろ]がる。',
    vi: 'Ấy vậy mà nếu cách nhìn quy mọi kết quả chỉ về nỗ lực cá nhân bị đẩy tới cực đoan, hai thứ cảm xúc đầy nguy hại sẽ lan rộng trong xã hội.',
  },
  {
    ruby: '一方[いっぽう]では、成功[せいこう]した者[もの]が「自分[じぶん]の力[ちから]だけで勝[か]ち取[と]った」という傲慢[ごうまん]さへ傾[かたむ]き、恵[めぐ]まれない立場[たちば]の人々[ひとびと]への共感[きょうかん]や連帯[れんたい]意識[いしき]を薄[うす]れさせてしまう。',
    vi: 'Một mặt, người thành công dễ nghiêng về sự ngạo mạn rằng "mọi thứ đều do tự sức mình giành lấy", làm phai nhạt lòng đồng cảm và ý thức liên đới với những người kém may mắn.',
  },
  {
    ruby: 'もう一方[いっぽう]では、不運[ふうん]や構造[こうぞう]的[てき]な不利[ふり]によって躓[つまず]いた人[ひと]までが「努力[どりょく]が足[た]りなかった自業[じごう]自得[じとく]だ」と自己[じこ]否定[ひてい]と屈辱[くつじょく]感[かん]に追[お]い込[こ]まれ、助[たす]けを求[もと]める声[こえ]さえ上[あ]げにくくなるのである。',
    vi: 'Mặt khác, ngay cả người vấp ngã vì kém may hay bất lợi cấu trúc cũng bị dồn vào cảm giác tự phủ nhận và tủi nhục kiểu "tại mình nỗ lực chưa đủ nên đáng đời", đến cả tiếng kêu gọi giúp đỡ cũng khó cất lên.',
  },
  {
    ruby: 'このように勝者[しょうしゃ]の傲慢[ごうまん]と敗者[はいしゃ]の孤立[こりつ]が同時[どうじ]に深[ふか]まれば、互[たが]いを支[ささ]え合[あ]う公共[こうきょう]の絆[きずな]は根底[こんてい]から損[そこ]なわれてしまう。\n\n',
    vi: 'Nếu sự ngạo mạn của kẻ thắng và sự cô lập của người thua cứ cùng lúc đào sâu như thế, sợi dây gắn kết nâng đỡ nhau của cộng đồng sẽ bị tổn hại từ tận gốc rễ.',
  },
  {
    ruby: 'もちろん、個人[こじん]の努力[どりょく]や創意[そうい]工夫[くふう]を正当[せいとう]に評価[ひょうか]する姿勢[しせい]まで捨[す]てるべきではない。',
    vi: 'Dĩ nhiên, chúng ta không nên vứt bỏ cả thái độ ghi nhận xứng đáng nỗ lực và sáng kiến của từng cá nhân.',
  },
  {
    ruby: '大切[たいせつ]なのは、自分[じぶん]の歩[あゆ]みの中[なか]にある偶然[ぐうぜん]や他者[たしゃ]の支[ささ]えに対[たい]する謙虚[けんきょ]さを忘[わす]れないことだ。',
    vi: 'Điều quan trọng là không đánh mất sự khiêm nhường trước những yếu tố ngẫu nhiên và sự nâng đỡ từ người khác trong hành trình của chính mình.',
  },
  {
    ruby: '努力[どりょく]を称[たた]えつつも、その土台[どだい]となる環境[かんきょう]の格差[かくさ]に想像[そうぞう]力[りょく]を働[はたら]かせ、何度[なんど]でもやり直[なお]せる社会[しゃかい]的[てき]な安全[あんぜん]網[もう]を厚[あつ]くしていくことこそが、成熟[せいじゅく]した公正[こうせい]さの姿[すがた]ではないだろうか。',
    vi: 'Vừa trân trọng nỗ lực, vừa vận dụng trí tưởng tượng thấu hiểu chênh lệch môi trường làm nền tảng và bồi đắp mạng lưới an sinh cho phép làm lại nhiều lần — há chẳng phải đó mới là dáng hình của sự công bằng trưởng thành sao?',
  },
];

const N1_PART2_ITEMS: RawExtraReadingItem[] = [
  // N1-5a
  {
    id: 'q-ext-n1-choubun-5a',
    level: 'N1',
    tier: 3,
    tierLabel: 'Trường văn N1 (Chōbun)',
    prompt: '均質な工業素材に囲まれた暮らしが「買い替えを前提とした消費感覚」を定着させてきた理由として、本文が挙げていることは何か。',
    sentences: withEvidence(N1_CB5_SENTS, {
      2: '使い始めた瞬間が価値の頂点であり、時間の経過とともにひたすら劣化へ向かう',
      3: '化粧層が剥がれれば下地が露出し、磨いても元の姿には戻らない',
      5: '古びること＝汚れや価値の喪失とみなす方向へ美意識を書き換えてきた',
    }),
    glossary: [
      { word: '均質', reading: 'きんしつ', hv: 'QUÂN CHẤT', meaning: 'đồng nhất về chất lượng/bề mặt', isKey: true },
      { word: '露出', reading: 'ろしゅつ', hv: 'LỘ XUẤT', meaning: 'lộ ra, phơi bày phần bên trong' },
      { word: 'みすぼらしく', reading: 'みすぼらしく', hv: '-', meaning: 'trở nên cũ nát, tồi tàn, kém thẩm mỹ' },
      { word: '喪失', reading: 'そうしつ', hv: 'TÁNG THẤT', meaning: 'sự đánh mất hoàn toàn', isKey: true },
      { word: '経年美化', reading: 'けいねんびか', hv: 'KINH NIÊN MỸ HÓA', meaning: 'vẻ đẹp sâu sắc hơn theo năm tháng', isKey: true },
    ],
    signpostTip: 'Đọc đoạn 2 kết bằng 「つまり、〜書き換え、買い替えを前提とした消費感覚を定着させてきた」 — bám mạch nhân quả từ lớp phủ không phục hồi được → đổi thẩm mỹ!',
    options: [
      '新品時を頂点に傷むと修復できず、古びることを価値の喪失とみなす美意識を刷り込むから。',
      '自然素材に比べて購入時の価格が非常に高く、手入れの手間も膨大にかかるから。',
      '法律によって一定年数が経った樹脂シートや合板の交換が義務づけられているから。',
      '無垢の木材より寿命がはるかに長く、消費者が新製品を買う機会が失われるから。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy đảo ngược đoạn 1: vật liệu công nghiệp rẻ lúc mua và ít tốn công chăm sóc (価格を抑え、手入れの手間を省いてくれる).',
      'Bẫy thông tin ngoài bài: bài không hề đề cập quy định pháp luật buộc thay thế vật liệu.',
      'Bẫy đảo ngược luận điểm: vật liệu công nghiệp khiến người dùng sớm muốn mua thay mới mỗi khi bong xước, không phải bền hơn gỗ tự nhiên.',
    ],
    explanation: 'Đoạn 1–2 phân tích: vật liệu công nghiệp đẹp nhất lúc mới tinh và hễ bong xước là không hồi phục được, từ đó định hình thẩm mỹ coi sự cũ đi là mất giá trị và thúc đẩy tâm lý thay mới.',
    cardDraft: {
      front: '喪失',
      reading: 'そうしつ',
      meaning: 'Sự mất mát hoàn toàn (giá trị, niềm tin, bản sắc)',
      example: '古びることを価値の喪失とみなす感覚が広がった。',
      exampleReading: 'ふるびることをかちのそうしつとみなすかんかくがひろがった。',
      exampleMeaning: 'Cảm nhận coi việc cũ đi đồng nghĩa với mất giá trị đã lan rộng.',
      notes: 'Hán Việt: TÁNG THẤT. Cực hay xuất hiện trong Đọc hiểu N1: 信頼の喪失 / 自信喪失.',
      kind: 'Từ vựng',
    },
  },
  // N1-5b
  {
    id: 'q-ext-n1-choubun-5b',
    level: 'N1',
    tier: 3,
    tierLabel: 'Trường văn N1 (Chōbun)',
    prompt: '素材の「経年変化」に対する筆者の主張に最も合うものはどれか。',
    sentences: withEvidence(N1_CB5_SENTS, {
      9: '使い捨てる消費者から、手入れしながら付き合う管理者へと人の姿勢を変える力を持つ',
      11: '毎日手が触れる机や器の一つだけでも時間を味方につけて育つ素材を選び取る価値は大きい',
      12: '新品の完全さだけを美の基準とする束縛を解き、経年変化を慈しむ目を取り戻す',
    }),
    glossary: [
      { word: '懐古趣味', reading: 'かいこしゅみ', hv: 'HOÀI CỔ THÚ VỊ', meaning: 'thú hoài cổ đơn thuần', isKey: true },
      { word: '履歴', reading: 'りれき', hv: 'LÝ LỊCH', meaning: 'dấu vết quá trình, lịch sử sử dụng' },
      { word: '束縛', reading: 'そくばく', hv: 'THÚC PHƯỢC', meaning: 'sự trói buộc, gò bó tư duy', isKey: true },
      { word: '慈しむ', reading: 'いつくしむ', hv: 'TỪ', meaning: 'yêu quý, nâng niu chăm chút', isKey: true },
      { word: '内面', reading: 'ないめん', hv: 'NỘI DIỆN', meaning: 'chiều sâu nội tâm bên trong' },
    ],
    signpostTip: 'Đoạn cuối đi đúng cấu trúc N1: Nhượng bộ (むろん〜現実的でない) → Đề xuất thực tế (だが、一つだけでも〜) → Tầm nhìn cốt lõi (束縛を解き〜土台となる).',
    options: [
      'すべてを自然素材にせずとも、手入れして育つ素材を暮らしに取り入れ古びる美を見直すことが持続的な生活を支える。',
      '環境を守るため、予算や機能に関わらず住宅の建材すべてを無垢材や土壁へ全面転換すべきだ。',
      '経年美化とは過去の工芸を懐かしむ趣味に過ぎず、現代の消費行動を変える力までは持たない。',
      '自然素材であっても傷がついた時点で価値が下がるため、新品時の状態を保つことが最優先だ。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy cực đoan hóa bị bác ở câu 11: tác giả thừa nhận thay hết toàn bộ vật liệu sang tự nhiên là không thực tế (現実的でない).',
      'Bẫy trái câu 9–10: tác giả bác bỏ việc xem kinh niên mỹ hóa chỉ là thú hoài cổ, nhấn mạnh nó thay đổi hẳn tâm thế người dùng.',
      'Bẫy ngược câu 10 & 13: với vật liệu tự nhiên, ngay cả vết xước cũng là dấu vết sinh hoạt đáng đón nhận, cần gỡ bỏ ám ảnh phải mới tinh.',
    ],
    explanation: 'Đoạn 3–4 kết luận: không cần thay toàn bộ sang vật liệu tự nhiên, nhưng chọn một vài món đồ chạm tay hằng ngày biết lớn lên theo năm tháng giúp gỡ bỏ sự trói buộc "mới tinh" và nuôi dưỡng lối sống bền vững.',
    cardDraft: {
      front: '束縛',
      reading: 'そくばく',
      meaning: 'Sự trói buộc, gò bó (tư duy, quy tắc, tự do)',
      example: '新品の完全さだけを美の基準とする束縛を解く必要がある。',
      exampleReading: 'しんぴんのかんぜんさだけをびのきじゅんとするそくばくをとくひつようがある。',
      exampleMeaning: 'Cần gỡ bỏ sự trói buộc chỉ lấy vẻ hoàn hảo lúc mới tinh làm chuẩn mực cái đẹp.',
      notes: 'Hán Việt: THÚC PHƯỢC. Cụm N1 rất hay gặp: 束縛を解く / 束縛から逃れる.',
      kind: 'Từ vựng',
    },
  },

  // N1-6a
  {
    id: 'q-ext-n1-choubun-6a',
    level: 'N1',
    tier: 3,
    tierLabel: 'Trường văn N1 (Chōbun)',
    prompt: '本文によると、新聞の紙面や書店などで起きていた「望まない出会い」にはどのような社会的機能があったか。',
    sentences: withEvidence(N1_CB6_SENTS, {
      4: 'スポーツ面を開くついでに国際問題の見出しが目に入り、関心外の分野に引き留められる経験',
      5: '一見ノイズに思える偶然の接触こそが、異なる立場や課題を抱えた人々がいるという共通の現実感覚を下支えしていた',
    }),
    glossary: [
      { word: '情報過多', reading: 'じょうほうかた', hv: 'TÌNH BÁO QUÁ ĐA', meaning: 'tình trạng quá tải thông tin', isKey: true },
      { word: '羅針盤', reading: 'らしんばん', hv: 'LA CHÂM BÀN', meaning: 'la bàn định hướng' },
      { word: '背表紙', reading: 'せびょうし', hv: 'BỐI BIỂU CHỈ', meaning: 'gáy sách' },
      { word: '下支え', reading: 'したざさえ', hv: 'HẠ CHI', meaning: 'nâng đỡ âm thầm từ nền tảng bên dưới', isKey: true },
      { word: '異物', reading: 'いぶつ', hv: 'DỊ VẬT', meaning: 'vật lạ, thứ bị coi là lạc loài khác biệt', isKey: true },
    ],
    signpostTip: 'Gặp từ nhấn mạnh 「一見ノイズに思える〜接触こそが、〜を下支えしていたのである」 ở cuối đoạn 2 — đó là đáp án nguyên chất cho câu hỏi chức năng xã hội!',
    options: [
      '関心外の話題に偶然触れることで、異なる立場や課題が存在する共通の現実感覚を支えていた。',
      '自分の価値観に合う記事だけを効率よく抽出し、不要なニュースを読む時間を大幅に短縮していた。',
      '専門家の意見と一般市民の意見を一か所に統合し、社会の対立を完全に解消していた。',
      '閲覧履歴を自動で記録し、次に買うべき本や見るべき番組を正確に推薦していた。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy tráo đổi đặc tính hai vế: lọc gọn đúng sở thích là chức năng của thuật toán cá nhân hóa (đoạn 1), KHÔNG phải của "cuộc gặp không đặt trước".',
      'Bẫy thổi phồng quá mức: bài không nói báo giấy hay hiệu sách xóa bỏ hoàn toàn đối lập xã hội, mà nâng đỡ nhận thức chung về sự đa dạng lập trường.',
      'Bẫy nhầm cơ chế: ghi lịch sử xem và tự động đề xuất là đặc trưng của nền tảng thuật toán số.',
    ],
    explanation: 'Đoạn 2 chỉ rõ: những tiếp xúc tình cờ với đề tài ngoài mối quan tâm (như lướt báo giấy hay kệ sách) chính là nền đỡ cho nhận thức về một thực tại chung nơi tồn tại nhiều góc nhìn khác nhau.',
    cardDraft: {
      front: '下支え',
      reading: 'したざさえ',
      meaning: 'Nâng đỡ thầm lặng từ nền tảng bên dưới',
      example: '偶然の接触こそが共通の現実感覚を下支えしていた。',
      exampleReading: 'ぐうぜんのせっしょくこそがきょうつうのげんじつかんかくをしたざさえしていた。',
      exampleMeaning: 'Chính những va chạm tình cờ lại nâng đỡ cảm nhận về thực tại chung từ bên dưới.',
      notes: 'Hán Việt: HẠ CHI. Cực hay gặp trong báo Nikkei và Đọc hiểu N1.',
      kind: 'Từ vựng',
    },
  },
  // N1-6b
  {
    id: 'q-ext-n1-choubun-6b',
    level: 'N1',
    tier: 3,
    tierLabel: 'Trường văn N1 (Chōbun)',
    prompt: 'パーソナライズ技術と公共の議論の関係について、筆者が最も伝えたいことは何か。',
    sentences: withEvidence(N1_CB6_SENTS, {
      8: '分断は悪意ある煽動だけでなく、親切すぎる推薦設計の積み重ねからも静かに進行する',
      9: '利便性を享受しつつも、すべてをアルゴリズムの推薦に委ねきらない工夫が求められている',
      11: '予期せぬ違和感と出会う余地を残すことこそ、共通の現実を守り抜く鍵である',
    }),
    glossary: [
      { word: '噛み合わない', reading: 'かみあわない', hv: 'GIẢO HỢP', meaning: 'lệch pha, không ăn khớp với nhau', isKey: true },
      { word: '分断', reading: 'ぶんだん', hv: 'PHÂN ĐOẠN', meaning: 'sự chia rẽ, phân cực xã hội', isKey: true },
      { word: '煽動', reading: 'せんどう', hv: 'PHIẾN ĐỘNG', meaning: 'sự kích động đám đông' },
      { word: '交差', reading: 'こうさ', hv: 'GIAO XOA', meaning: 'giao thoa, đan cắt nhau' },
      { word: '風穴を開け', reading: 'かざあなをあけ', hv: 'PHONG HUYỆT KHAI', meaning: 'mở khe gió, tạo đột phá phá vỡ thế kín bưng', isKey: true },
    ],
    signpostTip: 'Đọc đoạn 4 sau 「したがって」: giữ tiện ích công nghệ NHƯNG chủ động bảo vệ "không gian chung hơi bất tiện" để chạm tới sự khác biệt ngoài dự kiến!',
    options: [
      '推薦の便利さに頼りきらず、意図せず他者の視点に触れる共有空間を意識的に保ち続けることが重要だ。',
      '社会の分断を防ぐには悪意ある発信だけを規制すれば十分で、推薦アルゴリズム自体には問題がない。',
      'ネット通販やニュースアプリの利用を全面的に制限し、すべての情報収集を紙の新聞へ戻すべきだ。',
      'アルゴリズムの学習精度をさらに高め、不快な違和感を与える情報を一切表示させないのが理想だ。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy trái câu 9: bài chỉ ra chia rẽ tiến triển ngay từ sự tích tụ của thiết kế gợi ý quá chiều chuộng chứ không chỉ từ kích động ác ý.',
      'Bẫy cực đoan hóa đoạn 4: tác giả nói rõ vẫn tận hưởng tiện ích công nghệ (利便性を享受しつつも), không đòi cấm sạch ứng dụng số.',
      'Bẫy đảo ngược câu kết: tác giả đề cao việc chừa khoảng trống chạm mặt cảm giác lạ lẫm không ngờ tới (予期せぬ違和感と出会う余地).',
    ],
    explanation: 'Đoạn cuối chốt luận điểm: không giao phó hoàn toàn cho thuật toán gợi ý; chủ động duy trì các không gian chung nơi ta vô tình chạm phải góc nhìn khác biệt mới giữ được thực tại chung cho tranh luận công cộng.',
    cardDraft: {
      front: '分断',
      reading: 'ぶんだん',
      meaning: 'Sự chia rẽ, phân cực sâu sắc (xã hội, dư luận)',
      example: '社会の分断は親切すぎる推薦設計からも静かに進行する。',
      exampleReading: 'しゃかいのぶんだんはしんせつすぎるすいせんせっけいからもしずかにしんこうする。',
      exampleMeaning: 'Sự chia rẽ xã hội cũng âm thầm tiến triển từ những thiết kế gợi ý quá chiều chuộng.',
      notes: 'Hán Việt: PHÂN ĐOẠN. Từ khóa thời sự & xã hội học cực nóng ở JLPT N1.',
      kind: 'Từ vựng',
    },
  },

  // N1-7a
  {
    id: 'q-ext-n1-choubun-7a',
    level: 'N1',
    tier: 3,
    tierLabel: 'Trường văn N1 (Chōbun)',
    prompt: '筆者が行政文書や専門用語などの「中立に見える言葉」に対して警戒を促している理由は何か。',
    sentences: withEvidence(N1_CB7_SENTS, {
      2: 'どの名前を与えるかを選んだ瞬間に、特定の視点と評価の枠組みが組み込まれている',
      6: '嘘をついているわけではないからこそ、受け手が誘導に気づきにくい',
      7: '中立を装った言葉ほど、すでに力を持つ側の前提を当然の常識として固定しやすい',
    }),
    glossary: [
      { word: '価値中立的', reading: 'かちちゅうりつてき', hv: 'GIÁ TRỊ TRUNG LẬP ĐÍCH', meaning: 'trung lập về giá trị, không thiên vị', isKey: true },
      { word: '呼称', reading: 'こしょう', hv: 'HÔ XƯNG', meaning: 'tên gọi, cách gọi tên', isKey: true },
      { word: '健全化', reading: 'けんぜんか', hv: 'KIỆN TOÀN HÓA', meaning: 'lành mạnh hóa (tài chính, hệ thống)' },
      { word: '装った', reading: 'よそおった', hv: 'TRANG', meaning: 'giả vờ, khoác vỏ ngoài', isKey: true },
      { word: '固定', reading: 'こてい', hv: 'CỐ ĐỊNH', meaning: 'đóng khung cố định không đổi' },
    ],
    signpostTip: 'Gom cả đoạn 2 và đoạn 3: tên gọi chọn sẵn đã nhúng góc nhìn mà không nói dối trắng trợn → khó nhận ra dẫn dắt + đóng cứng tiền đề của phía nắm ưu thế!',
    options: [
      '嘘ではないため誘導に気づきにくく、特定の立場や力を持つ側の前提を常識として固定しやすいから。',
      '行政文書や統計報告に使われる専門用語は、ほとんどが事実と異なる虚偽の数値を含んでいるから。',
      '専門用語が難解すぎて一般市民には意味が全く読み取れず、議論に参加できなくなるから。',
      '感情的な表現を多く含んでいるため、読む人の反発を招いて合意形成が遅れてしまうから。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy đảo ngược câu 7: chính vì KHÔNG phải lời nói dối trắng trợn (嘘をついているわけではない) nên sự dẫn dắt khung nhận thức mới càng khó bị phát hiện.',
      'Bẫy sai trọng tâm: vấn đề không nằm ở việc từ chuyên môn khó hiểu về mặt từ vựng, mà ở việc nó khoác vỏ khách quan để áp sẵn khung giá trị.',
      'Bẫy ngược câu 2: ngôn từ hành chính thường loại bỏ sắc thái cảm xúc (感情を排した) để trông khách quan trung lập.',
    ],
    explanation: 'Đoạn 2–3 chỉ rõ: các tên gọi khoác vỏ trung lập không nói dối nên khó nhận ra sự dẫn dắt, đồng thời dễ đóng khung sẵn góc nhìn của phía nắm ưu thế thành lẽ đương nhiên trước khi bàn luận.',
    cardDraft: {
      front: '装う',
      reading: 'よそおう',
      meaning: 'Khoác vẻ ngoài, giả bộ (trung lập, bình tĩnh)',
      example: '中立を装った言葉ほど特定の前提を常識として固定しやすい。',
      exampleReading: 'ちゅうりつをよそおったことばほどとくていのぜんていをじょうしきとしてこていしやすい。',
      exampleMeaning: 'Ngôn từ càng khoác vỏ trung lập thì càng dễ đóng khung tiền đề riêng thành lẽ thường.',
      notes: 'Hán Việt: TRANG. Rất hay dùng trong bình luận N1: 冷静を装う / 客観性を装う.',
      kind: 'Từ vựng',
    },
  },
  // N1-7b
  {
    id: 'q-ext-n1-choubun-7b',
    level: 'N1',
    tier: 3,
    tierLabel: 'Trường văn N1 (Chōbun)',
    prompt: '公的な議論における言葉との向き合い方について、筆者の立場に最も近いものはどれか。',
    sentences: withEvidence(N1_CB7_SENTS, {
      11: 'だからといって、言葉を一切信用するなと主張したいわけではない',
      12: '誰の視点から切り取られ何を見えにくくしているのかと一歩引いて吟味する姿勢',
      13: '言葉の中立性という幻想から目を覚まし、別の呼び方を想像してみる習慣こそ出発点',
    }),
    glossary: [
      { word: '無自覚', reading: 'むじかく', hv: 'VÔ TỰ GIÁC', meaning: 'vô thức, không tự nhận thức được', isKey: true },
      { word: '切り取られ', reading: 'きりとられ', hv: 'THIẾT THỦ', meaning: 'bị cắt lát, khoanh chọn theo một góc nhìn' },
      { word: '吟味', reading: 'ぎんみ', hv: 'NGÂM VỊ', meaning: 'nghiền ngẫm, xem xét kỹ lưỡng cẩn trọng', isKey: true },
      { word: '幻想', reading: 'げんそう', hv: 'HUYỄN TƯỞNG', meaning: 'ảo tưởng, mộng tưởng không có thật' },
      { word: '自律的', reading: 'じりつてき', hv: 'TỰ LUẬT ĐÍCH', meaning: 'tự chủ, độc lập trong tư duy/hành động', isKey: true },
    ],
    signpostTip: 'Đoạn cuối đi đúng mô-típ N1: 「だからといって〜わけではない」 (bác cực đoan nghi ngờ tất cả) → đề xuất soi xét góc nhìn & thử hình dung cách gọi khác!',
    options: [
      '言葉の前提を無自覚に受け入れず、どの視点が選ばれ何が隠れているかを別の呼び方と照らして吟味すべきだ。',
      'あらゆる言葉には偏りが含まれるため、公的な議論では言葉に頼らず数値データだけを信用すべきだ。',
      '政策の名称をめぐる議論は些細な言い換えに過ぎないため、与えられた呼称のまま細部の数値だけを争うべきだ。',
      'すべての社会問題について、価値判断を完全に排除した純粋に中立な用語を新しく統一すべきだ。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy cực đoan hóa bị bác ở câu 10: tác giả không kêu gọi mất sạch niềm tin vào ngôn từ, và câu 2 chỉ ra ngay cả báo cáo thống kê cũng dùng cách gọi hàm chứa khung nhìn.',
      'Bẫy trái câu 9: nếu chỉ cãi nhau quanh chi tiết con số mà không chất vấn khung đặt vấn đề thì lựa chọn bản chất sẽ bị loại từ đầu.',
      'Bẫy ngược toàn bài: tác giả coi tính trung lập tuyệt đối của ngôn từ là "ảo tưởng" (言葉の中立性という幻想), không phải mục tiêu có thể chế tạo ra.',
    ],
    explanation: 'Đoạn kết khẳng định: thay vì bài bác mọi ngôn từ hay nuốt trọn tên gọi có sẵn, công dân cần lùi lại soi xét góc nhìn ẩn sau cách gọi và thử hình dung cách đặt tên khác để giữ phán đoán tự chủ.',
    cardDraft: {
      front: '吟味',
      reading: 'ぎんみ',
      meaning: 'Xem xét kỹ lưỡng, nghiền ngẫm chọn lọc cẩn thận',
      example: '表現の背後にある視点を一歩引いて吟味する姿勢が大切だ。',
      exampleReading: 'ひょうげんのはいごにあるしてんをいっぽひいてぎんみするしせいがたいせつだ。',
      exampleMeaning: 'Thái độ lùi lại một bước xem xét kỹ góc nhìn đằng sau cách diễn đạt rất quan trọng.',
      notes: 'Hán Việt: NGÂM VỊ. Động từ sang trọng hay gặp trong văn học thuật N1.',
      kind: 'Từ vựng',
    },
  },

  // N1-8a
  {
    id: 'q-ext-n1-choubun-8a',
    level: 'N1',
    tier: 3,
    tierLabel: 'Trường văn N1 (Chōbun)',
    prompt: '成果を個人の努力のみに帰属させる見方が徹底されたとき、社会にどのような歪みが生じると述べられているか。',
    sentences: withEvidence(N1_CB8_SENTS, {
      7: '結果を努力のみに帰属させる見方が徹底されると、二つの危うい感情が広がる',
      8: '成功した者が傲慢さへ傾き、恵まれない人々への共感や連帯意識を薄れさせる',
      9: '不運や不利で躓いた人までが自己否定と屈辱感に追い込まれ、助けを求めにくくなる',
    }),
    glossary: [
      { word: '帰属', reading: 'きぞく', hv: 'QUY THUỘC', meaning: 'quy về, thuộc về nguyên nhân/chủ thể nào', isKey: true },
      { word: '鍛錬', reading: 'たんれん', hv: 'ĐOÁN LUYỆN', meaning: 'rèn luyện, mài giũa bền bỉ' },
      { word: '傲慢', reading: 'ごうまん', hv: 'NGẠO MẠN', meaning: 'kiêu ngạo, tự phụ coi thường người khác', isKey: true },
      { word: '連帯意識', reading: 'れんたいいしき', hv: 'LIÊN ĐỚI Ý THỨC', meaning: 'ý thức gắn kết, đồng lòng xã hội' },
      { word: '屈辱感', reading: 'くつじょくかん', hv: 'KHUẤT NHỤC CẢM', meaning: 'cảm giác tủi nhục, bị hạ thấp', isKey: true },
    ],
    signpostTip: 'Đoạn 3 chia đôi cực rõ bằng 「一方では〜もう一方では〜」: một bên là kẻ thắng sinh ngạo mạn mất đồng cảm, bên kia là người vấp ngã tự dằn vặt không dám cầu cứu!',
    options: [
      '成功者は傲慢になって連帯感を失い、不運で躓いた人は自己否定と屈辱から助けを求めにくくなる。',
      '家柄や身分が再び固定化され、努力しても誰も上位の地位に挑戦できなくなる。',
      '成功した人々が自分の幸運を過度に意識しすぎ、新しい挑戦への意欲を失ってしまう。',
      '社会の安全網が過剰に厚くなり、個人の創意工夫や努力がまったく評価されなくなる。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy nhầm đoạn 1: việc phá bỏ cố định đẳng cấp là thành quả lịch sử của chủ nghĩa năng lực, không phải hệ quả lệch lạc nêu ở đoạn 3.',
      'Bẫy đảo ngược câu 8: người thành công lại KHÔNG nhận ra yếu tố may mắn mà ngạo mạn tưởng hoàn toàn do sức mình.',
      'Bẫy ngược đoạn 4: mạng lưới an sinh xã hội là điều tác giả đề nghị bồi đắp thêm ở câu kết, không phải nguyên nhân gây méo mó.',
    ],
    explanation: 'Đoạn 3 phân tích 2 hệ quả song song: người thành công dễ ngạo mạn và mất lòng đồng cảm, trong khi người kém may vấp ngã lại tự trách mình tủi nhục đến mức không dám nhờ hỗ trợ.',
    cardDraft: {
      front: '傲慢',
      reading: 'ごうまん',
      meaning: 'Kiêu ngạo, ngạo mạn, coi mình trên người khác',
      example: '成功を努力だけに帰属させると傲慢さへ傾きやすい。',
      exampleReading: 'せいこうをどりょくだけにきぞくさせるとごうまんさへかたむきやすい。',
      exampleMeaning: 'Nếu quy thành công chỉ về nỗ lực cá nhân thì rất dễ nghiêng sang sự ngạo mạn.',
      notes: 'Hán Việt: NGẠO MẠN. Cặp trái nghĩa kinh điển N1: 傲慢 vs 謙虚 (khiêm nhường).',
      kind: 'Từ vựng',
    },
  },
  // N1-8b
  {
    id: 'q-ext-n1-choubun-8b',
    level: 'N1',
    tier: 3,
    tierLabel: 'Trường văn N1 (Chōbun)',
    prompt: '努力と社会の公正さについて、筆者の考えに最も合致するものはどれか。',
    sentences: withEvidence(N1_CB8_SENTS, {
      11: 'もちろん、個人の努力や創意工夫を正当に評価する姿勢まで捨てるべきではない',
      12: '偶然や他者の支えに対する謙虚さを忘れないこと',
      13: '努力を称えつつも環境の格差に想像力を働かせ、やり直せる安全網を厚くしていくことこそ成熟した公正さ',
    }),
    glossary: [
      { word: '理念', reading: 'りねん', hv: 'LÝ NIỆM', meaning: 'lý tưởng, nguyên lý cốt lõi' },
      { word: '巡り合わせ', reading: 'めぐりあわせ', hv: 'TUẦN HỢP', meaning: 'sự trùng hợp may rủi của duyên phận/thời cuộc', isKey: true },
      { word: '謙虚', reading: 'けんきょ', hv: 'KHIÊM HƯ', meaning: 'khiêm tốn, khiêm nhường', isKey: true },
      { word: '格差', reading: 'かくさ', hv: 'CÁCH SAI', meaning: 'khoảng cách chênh lệch (giàu nghèo, môi trường)' },
      { word: '安全網', reading: 'あんぜんもう', hv: 'AN TOÀN VÕNG', meaning: 'mạng lưới an sinh bảo vệ xã hội', isKey: true },
    ],
    signpostTip: 'Đọc câu kết kinh điển N1: 「努力を称えつつも、〜安全網を厚くしていくことこそ〜ではないだろうか」 — lập trường cân bằng giữa tôn trọng nỗ lực và mở rộng an sinh!',
    options: [
      '個人の努力を正当に認めつつ、環境や偶然の支えへの謙虚さを持ちやり直せる安全網を整えるべきだ。',
      '成果はすべて環境と運で決まるため、個人の努力や創意工夫を評価する仕組みは廃止すべきだ。',
      '能力主義は完全に公平な制度なので、経済的余裕や家庭環境の差を議論する必要はない。',
      '不運で躓いた人の屈辱感を減らすには、挑戦の機会そのものを減らして競争をなくすしかない。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Bẫy cực đoan hóa bị bác ở câu 10: tác giả khẳng định KHÔNG nên vứt bỏ việc đánh giá xứng đáng nỗ lực và sáng tạo cá nhân.',
      'Bẫy bỏ qua toàn bộ đoạn 2–3: tác giả chỉ ra chính sự chênh lệch gia đình, kinh tế và may rủi mới là nền tảng vô hình tạo nên khả năng nỗ lực.',
      'Bẫy suy diễn ngoài bài: tác giả đề xuất bồi đắp mạng lưới an sinh cho phép làm lại nhiều lần, không phải xóa bỏ cơ hội thử sức.',
    ],
    explanation: 'Đoạn 4 chốt quan điểm cân bằng: vẫn tôn trọng nỗ lực cá nhân nhưng giữ sự khiêm nhường trước yếu tố môi trường và may mắn, từ đó xây mạng lưới an sinh dày dặn để ai cũng có thể làm lại.',
    cardDraft: {
      front: '謙虚',
      reading: 'けんきょ',
      meaning: 'Khiêm nhường, khiêm tốn',
      example: '他者の支えや偶然に対する謙虚さを忘れないことが大切だ。',
      exampleReading: 'たしゃのささえやぐうぜんにたいするけんきょさをわすれないことがたいせつだ。',
      exampleMeaning: 'Điều quan trọng là không quên sự khiêm nhường trước sự nâng đỡ của người khác và yếu tố ngẫu nhiên.',
      notes: 'Hán Việt: KHIÊM HƯ. Rất hay đi với 謙虚な姿勢 / 謙虚に受け止める.',
      kind: 'Từ vựng',
    },
  },
];

const RAW_EXTRA_READING_ITEMS: RawExtraReadingItem[] = [
  ...N3_ITEMS,
  ...N2_PART1_ITEMS,
  ...N2_PART2_ITEMS,
  ...N1_PART1_ITEMS,
  ...N1_PART2_ITEMS,
];

export const EXTRA_READING_CHOUBUN_QUESTIONS: QuizQuestion[] =
  RAW_EXTRA_READING_ITEMS.map(buildExtraReading);
