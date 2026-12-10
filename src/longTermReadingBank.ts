import { rubyToHiragana, stripRuby } from './readingRuby';
import type { QuizLevel, QuizQuestion, ReadingGlossItem, ReadingMeta, ReadingSentence } from './types';

const LT_READ_TS = 1765350000000;

interface RawLongReadingItem {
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

function buildLongReading(item: RawLongReadingItem, idx: number): QuizQuestion {
  const balancedOptions: [string, string, string, string] = [...item.options];
  const balancedTraps: [string, string, string, string] = [...item.optionTraps];
  const targetSlot = ((idx * 3 + 2) % 4) as 0 | 1 | 2 | 3;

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
    createdAt: LT_READ_TS + idx,
    source: 'builtin',
  };
}

// ==================== SHARED PASSAGES ====================

// N3 Medium 1: Remote Work Policy (2 Qs)
const N3_REMOTE_SENTS: ReadingSentence[] = [
  {
    ruby: '来月[らいげつ]から在宅[ざいたく]勤務[きんむ]のルールが一部[いちぶ]変更[へんこう]されます。',
    vi: 'Từ tháng sau, một phần quy định làm việc tại nhà sẽ được thay đổi.',
  },
  {
    ruby: 'これまでは週[しゅう]に2日[ふつか]まで可能[かのう]でしたが、新[あたら]しく週[しゅう]3日[みっか]まで選[えら]べるようになります。',
    vi: 'Trước đây chỉ được tối đa 2 ngày mỗi tuần, nay sẽ có thể chọn mới lên tới 3 ngày mỗi tuần.',
  },
  {
    ruby: 'ただし、毎週[まいしゅう]月曜日[げつようび]の午前[ごぜん]は全体[ぜんたい]会議[かいぎ]があるため、原則[げんそく]として出社[しゅっしゃ]が必要[ひつよう]です。',
    vi: 'Tuy nhiên, sáng thứ Hai hằng tuần có cuộc họp toàn thể nên về nguyên tắc cần phải lên công ty.',
    isEvidence: true,
    signpost: 'ただし、毎週月曜日の午前は〜原則として出社が必要',
  },
  {
    ruby: 'また、在宅[ざいたく]勤務[きんむ]を希望[きぼう]する日[ひ]は、前週[ぜんしゅう]の金曜日[きんようび]の15時[じゅうごじ]までに社内[しゃない]システムで申請[しんせい]してください。',
    vi: 'Ngoài ra, những ngày muốn làm tại nhà hãy đăng ký trên hệ thống nội bộ trước 15 giờ thứ Sáu tuần trước.',
    isEvidence: true,
    signpost: '前週の金曜日の15時までに申請',
  },
];

// N3 Medium 2: Handwriting vs Smartphone Notes (2 Qs)
const N3_NOTES_SENTS: ReadingSentence[] = [
  {
    ruby: '最近[さいきん]はスマートフォンでメモを取[と]る人[ひと]が増[ふ]えているが、私[わたし]は今[いま]でも紙[かみ]のノートを手放[てばな]せない。',
    vi: 'Gần đây người ghi chú bằng điện thoại ngày càng nhiều, nhưng đến giờ tôi vẫn không thể rời bỏ cuốn sổ giấy.',
  },
  {
    ruby: 'スマホのほうが検索[けんさく]しやすく便利[べんり]なのは確[たし]かだ。',
    vi: 'Đúng là điện thoại dễ tìm kiếm và tiện lợi hơn.',
  },
  {
    ruby: 'しかし、ペンを持[も]って自分[じぶん]の手[て]で書[か]き出[だ]すと、頭[あたま]の中[なか]の考[かんが]えが自然[しぜん]に整理[せいり]され、記憶[きおく]にも残[のこ]りやすい。',
    vi: 'Tuy nhiên, khi cầm bút tự tay viết ra, suy nghĩ trong đầu được sắp xếp một cách tự nhiên và cũng dễ đọng lại trong trí nhớ hơn.',
    isEvidence: true,
    signpost: 'しかし、自分の手で書き出すと〜整理され、記憶にも残りやすい',
  },
  {
    ruby: '予定[よてい]の管理[かんり]はスマホ、アイデアを練[ね]るときはノートというように、目的[もくてき]に応[おう]じて使[つか]い分[わ]けるのが一番[いちばん]だと思[おも]う。',
    vi: 'Quản lý lịch trình bằng điện thoại, còn khi trau chuốt ý tưởng dùng sổ giấy — tôi nghĩ phân chia sử dụng tùy theo mục đích là tốt nhất.',
    isEvidence: true,
    signpost: '目的に応じて使い分けるのが一番',
  },
];

// N2 Long Essay: Right to Disconnect (3 Qs, ~390 chars)
const N2_DISCONNECT_SENTS: ReadingSentence[] = [
  {
    ruby: 'チャットツールやスマートフォンの普及[ふきゅう]により、場所[ばしょ]を選[えら]ばず働[はたら]ける環境[かんきょう]が整[ととの]った。',
    vi: 'Nhờ sự phổ cập của công cụ chat và điện thoại thông minh, môi trường làm việc không phụ thuộc địa điểm đã được hoàn thiện.',
  },
  {
    ruby: '一方[いっぽう]で、退勤[たいきん]後[ご]や休日[きゅうじつ]にも業務[ぎょうむ]連絡[れんらく]が届[とど]き、頭[あたま]が仕事[しごと]から完全[かんぜん]に離[はな]れられない「常時[じょうじ]接続[せつぞく]」の状態[じょうたい]が問題視[もんだいし]されている。',
    vi: 'Mặt khác, tình trạng "kết nối thường trực" khi tin nhắn công việc vẫn đổ về sau giờ tan làm hay ngày nghỉ khiến đầu óc không thể rời khỏi việc đang bị xem là vấn đề.',
  },
  {
    ruby: 'すぐ返信[へんしん]すれば一見[いっけん]仕事[しごと]が早[はや]く進[すす]むように思[おも]えるが、十分[じゅうぶん]な休息[きゅうそく]を奪[うば]われた脳[のう]は翌営業日[よくえいぎょうび]の判断[はんだん]力[りょく]や創造[そうぞう]性[せい]を著[いちじる]しく落[お]としてしまう。',
    vi: 'Thoạt tưởng trả lời ngay sẽ giúp việc trôi nhanh, nhưng bộ não bị tước mất nghỉ ngơi đầy đủ sẽ suy giảm rõ rệt năng lực phán đoán và sáng tạo vào ngày làm việc hôm sau.',
    isEvidence: true,
    signpost: '一見〜ように思えるが、翌営業日の判断力や創造性を著しく落としてしまう',
  },
  {
    ruby: 'そのため近年[きんねん]、欧州[おうしゅう]を中心[ちゅうしん]に勤務[きんむ]時間[じかん]外[がい]の連絡[れんらく]を拒否[きょひ]できる「つながらない権利[けんり]」を制度[せいど]化[か]する動[うご]きが広[ひろ]がっている。',
    vi: 'Vì thế những năm gần đây, phong trào thể chế hóa "quyền ngắt kết nối" cho phép từ chối liên lạc ngoài giờ làm đang lan rộng, tâm điểm tại châu Âu.',
  },
  {
    ruby: '日本[にほん]でも一部[いちぶ]の企業[きぎょう]が夜間[やかん]のメール送信[そうしん]を制限[せいげん]する仕組[しく]みを導入[どうにゅう]し始[はじ]めたが、現場[げんば]では「返信[へんしん]しないと評価[ひょうか]が下[さ]がるのではないか」という無言[むごん]の圧力[あつりょく]が依然[いぜん]として根強[ねづよ]い。',
    vi: 'Tại Nhật một số doanh nghiệp cũng bắt đầu đưa vào cơ chế hạn chế gửi email ban đêm, nhưng ở thực tế hiện trường áp lực ngầm "không trả lời ngay sợ bị đánh giá thấp" vẫn còn bám rễ rất sâu.',
  },
  {
    ruby: 'ただし、単[たん]に規則[きそく]で通知[つうち]を止[と]めるだけでは不十分[ふじゅうぶん]であり、緊急[きんきゅう]時[じ]の基準[きじゅん]をチーム全体[ぜんたい]で共有[きょうゆう]し、休[やす]むことを気兼[きが]ねなく認[みと]め合[あ]う職場[しょくば]文化[ぶんか]を築[きず]くことこそが本質[ほんしつ]的[てき]な解決[かいけつ]につながる。',
    vi: 'Tuy nhiên, chỉ dùng quy định tắt thông báo là chưa đủ; việc cả nhóm thống nhất tiêu chuẩn trường hợp khẩn cấp và xây dựng văn hóa công sở thoải mái tôn trọng giờ nghỉ của nhau mới dẫn tới giải pháp thực chất.',
    isEvidence: true,
    signpost: '単に〜だけでは不十分であり、〜を築くことこそが本質的な解決',
  },
];

// N2 Info Retrieval (Tìm thông tin - Mondai 13 style, 2 Qs)
const N2_INFO_SENTS: ReadingSentence[] = [
  {
    ruby: '【第[だい]12回[じゅうにかい] 実践[じっせん]AI開発[かいはつ]セミナー 案内[あんない]】開催[かいさい]日[び]：10月[じゅうがつ]18日[じゅうはちにち]（土[ど]）13:00〜17:00。会場[かいじょう]参加[さんか]（定員[ていいん]50名[めい]・受講料[じゅこうりょう]6,000円[ろくせんえん]）とオンライン視聴[しちょう]（定員[ていいん]なし・3,500円[さんぜんごひゃくえん]）の2形式[にけいしき]があります。',
    vi: '[Thông báo Hội thảo Phát triển AI Thực chiến lần 12] Ngày tổ chức: Thứ 7 ngày 18/10, 13:00–17:00. Có 2 hình thức: Tham dự trực tiếp (tối đa 50 người, học phí 6.000 yên) và Xem online (không giới hạn, 3.500 yên).',
  },
  {
    ruby: '割引[わりびき]制度[せいど]：9月[くがつ]30日[さんじゅうにち]までの早期[そうき]申込[もうしこみ]は1,000円[せんえん]引[び]き、学生[がくせい]は学生証[がくせいしょう]提示[ていじ]で半額[はんがく]となります（割引[わりびき]の併用[へいよう]は不可[ふか]、割引額[わりびきがく]の大[おお]きい方[ほう]を適用[てきよう]）。',
    vi: 'Chế độ giảm giá: Đăng ký sớm trước 30/9 giảm 1.000 yên, sinh viên xuất trình thẻ sinh viên giảm một nửa (không cộng dồn ưu đãi, áp dụng mức giảm lớn hơn).',
    isEvidence: true,
    signpost: '割引の併用は不可、割引額の大きい方を適用',
  },
  {
    ruby: 'キャンセル規定[きてい]：10月[じゅうがつ]11日[じゅういちにち]までは全額[ぜんがく]返金[へんきん]、10月[じゅうがつ]12日[じゅうににち]〜15日[じゅうごにち]は50%返金[へんきん]、10月[じゅうがつ]16日[じゅうろくにち]以降[いこう]は返金[へんきん]不可[ふか]ですが、オンライン視聴[しちょう]への振替[ふりかえ]は前日[ぜんじつ]17時[じゅうしちじ]まで無料[むりょう]で受付[うけつけ]ます（差額[さがく]の返金[へんきん]なし）。',
    vi: 'Quy định hủy: Đến hết 11/10 hoàn 100%, từ 12/10–15/10 hoàn 50%, từ 16/10 trở đi không hoàn tiền nhưng được chuyển sang xem online miễn phí trước 17:00 hôm trước (không hoàn phần chênh lệch).',
    isEvidence: true,
    signpost: '10月16日以降は返金不可だが、前日17時までオンライン振替無料（差額返金なし）',
  },
];

// N1 Long Essay: Speed of Generative AI & Slow Thinking (3 Qs, ~460 chars)
const N1_AI_SPEED_SENTS: ReadingSentence[] = [
  {
    ruby: '生成[せいせい]AIの登場[とうじょう]によって、私[わたし]たちは問[と]いを投[な]げかけた瞬間[しゅんかん]に、もっともらしい要約[ようやく]や構成[こうせい]案[あん]を数秒[すうびょう]で手[て]に入[い]れられるようになった。',
    vi: 'Với sự xuất hiện của AI tạo sinh, ngay khoảnh khắc đặt câu hỏi ta đã có thể nhận về bản tóm tắt hay dàn ý nghe rất hợp lý chỉ trong vài giây.',
  },
  {
    ruby: 'この圧倒的[あっとうてき]な速度[そくど]は知的[ちてき]生産[せいさん]の障壁[しょうへき]を下[さ]げた反面[はんめん]、人間[にんげん]が思考[しこう]の途上[とじょう]で抱[かか]える「もどかしさ」や「迷[まよ]い」を丸[まる]ごと省[はぶ]いてしまう危[あや]うさを孕[はら]んでいる。',
    vi: 'Tốc độ áp đảo này hạ thấp rào cản sản xuất tri thức, nhưng mặt trái lại tiềm ẩn nguy cơ cắt bỏ trọn vẹn cảm giác "bứt rứt" và "trăn trở" mà con người trải qua giữa quá trình tư duy.',
  },
  {
    ruby: '本来[ほんらい]、言葉[ことば]にならない違和感[いわかん]を抱[かか]え込[こ]み、行[い]きつ戻[もど]りつしながら輪郭[りんかく]を探[さぐ]る時間[じかん]こそが、既成[きせい]の枠組[わくぐ]みを超[こ]えた独自[どくじ]の視座[しざ]を培[つちか]う土壌[どじょう]なのである。',
    vi: 'Vốn dĩ chính quãng thời gian ôm lấy cảm giác gờn gợn chưa thành lời, cứ đi tới rồi quay lui dò tìm đường nét mới là mảnh đất nuôi dưỡng góc nhìn độc lập vượt ra ngoài khuôn khổ có sẵn.',
    isEvidence: true,
    signpost: '行きつ戻りつしながら輪郭を探る時間こそが〜独自の視座を培う土壌',
  },
  {
    ruby: '出力[しゅつりょく]の速[はや]さに慣[な]れきった結果[けっか]、AIが提示[ていじ]した平均点[へいきんてん]の答[こた]えを無批判[むひはん]に採用[さいよう]し続[つづ]ければ、私[わたし]たちは自[みずか]ら問[と]いを立[た]てる筋力[きんりょく]そのものを衰[おとろ]えさせかねない。',
    vi: 'Nếu quen với tốc độ xuất kết quả mà cứ vô thức chấp nhận những đáp án ở mức trung bình AI đưa ra không phản biện, ta có nguy cơ làm teo mòn chính cơ bắp tự đặt câu hỏi.',
  },
  {
    ruby: '効率[こうりつ]のよい正解[せいかい]ばかりを即座[そくざ]に手[て]に入[い]れる日常[にちじょう]は一見[いっけん]快適[かいてき]だが、そこに潜[ひそ]む均質[きんしつ]化[か]の波[なみ]に飲[の]み込[こ]まれれば、社会[しゃかい]全体[ぜんたい]の発想[はっそう]の幅[はば]までもが狭[せば]まってしまう。',
    vi: 'Cuộc sống thường ngày chỉ toàn lấy tức thì những đáp án đúng đầy hiệu quả thoạt nhìn rất thoải mái, nhưng nếu bị cuốn vào làn sóng đồng nhất hóa ẩn trong đó thì ngay cả độ rộng tư duy của toàn xã hội cũng sẽ thu hẹp lại.',
  },
  {
    ruby: 'AIを真[しん]の相棒[あいぼう]とするには、速[はや]く答[こた]えを得[え]る技術[ぎじゅつ]よりも、あえて立[た]ち止[ど]まって「本当[ほんとう]にそうか」と疑[うたが]い直[なお]す遅[おそ]い思考[しこう]の余白[よはく]を意図的[いとてき]に守[まも]り抜[ぬ]く姿勢[しせい]が問[と]われている。',
    vi: 'Để biến AI thành cộng sự thực thụ, điều được đòi hỏi không phải kỹ năng lấy đáp án nhanh mà là thái độ chủ động bảo vệ khoảng trống cho tư duy chậm — dám dừng lại hỏi ngược "liệu có thật vậy không".',
    isEvidence: true,
    signpost: 'あえて立ち止まって疑い直す遅い思考の余白を意図的に守り抜く姿勢',
  },
];

// N1 A/B Comparison Passage (統合理解 - JLPT N1 Mondai 12 style, 3 Qs, ~460 chars)
const N1_AB_EVAL_SENTS: ReadingSentence[] = [
  {
    ruby: '【文章[ぶんしょう]A】近年[きんねん]、人事[じんじ]評価[ひょうか]にデータ分析[ぶんせき]を導入[どうにゅう]する企業[きぎょう]が増[ふ]えている。従来[じゅうらい]の上司[じょうし]の主観[しゅかん]に頼[たよ]った評価[ひょうか]は、個人[こじん]の相性[あいしょう]や印象[いんしょう]に左右[さゆう]されやすく不公平[ふこうへい]感[かん]を生[う]みやすかった。成果[せいか]指標[しひょう]を定量[ていりょう]化[か]し基準[きじゅん]を透明[とうめい]にすることで、納得[なっとく]感[かん]のある評価[ひょうか]と客観的[きゃっかんてき]な育成[いくせい]が可能[かのう]になる。',
    vi: '[Văn bản A] Gần đây ngày càng nhiều công ty đưa phân tích dữ liệu vào đánh giá nhân sự. Cách đánh giá dựa vào chủ quan của cấp trên trước đây dễ bị chi phối bởi sự hợp gu hay ấn tượng cá nhân nên dễ sinh bất công. Việc định lượng chỉ số thành tích và minh bạch hóa tiêu chuẩn giúp đánh giá thuyết phục và đào tạo khách quan hơn.',
    isEvidence: true,
    signpost: '【A】基準を透明にし納得感ある評価と客観的育成が可能',
  },
  {
    ruby: '【文章[ぶんしょう]B】評価[ひょうか]の透明[とうめい]性[せい]を高[たか]める狙[ねら]い自体[じたい]は評価[ひょうか]できるが、数値[すうち]化[か]を徹底[てってい]するあまり、チームを支[ささ]える相談[そうだん]役[やく]や長期[ちょうき]的[てき]な挑戦[ちょうせん]など、短期[たんき]の指標[しひょう]に表[あらわ]れにくい貢献[こうけん]が切[き]り捨[す]てられる危険[きけん]がある。数字[すうじ]で測[はか]れる範囲[はんい]だけを競[きそ]わせる仕組[しく]みは、組織[そしき]の連携[れんけい]をかえって弱[よわ]める。データには映[うつ]らない文脈[ぶんみゃく]を対話[たいわ]で補[おぎな]う運用[うんよう]が不可欠[ふかけつ]だ。',
    vi: '[Văn bản B] Bản thân mục tiêu nâng cao tính minh bạch đáng ghi nhận, nhưng quá triệt để số hóa lại tiềm ẩn nguy cơ gạt bỏ những đóng góp khó hiện trên chỉ số ngắn hạn như vai trò hỗ trợ đồng đội hay thử thách dài hạn. Cơ chế chỉ buộc thi đua trong phạm vi đo đếm được ngược lại làm yếu sự gắn kết tổ chức. Việc bổ khuyết bối cảnh không hiện trên dữ liệu thông qua đối thoại là không thể thiếu.',
    isEvidence: true,
    signpost: '【B】透明性の狙いは評価するが、対話で文脈を補う運用が不可欠',
  },
];

const RAW_LONG_READING_ITEMS: RawLongReadingItem[] = [
  // --- N3 MEDIUM (+4 Qs) ---
  {
    id: 'q-n3-read-21',
    level: 'N3',
    tier: 2,
    tierLabel: 'Trung văn · JLPT N3',
    prompt: '来月からのルールについて、正しいものはどれか。',
    sentences: N3_REMOTE_SENTS,
    glossary: [
      { word: '在宅勤務', reading: 'ざいたくきんむ', hv: 'TẠI TRẠCH CẦN VỤ', meaning: 'làm việc tại nhà (remote)' },
      { word: '原則として', reading: 'げんそくとして', hv: 'NGUYÊN TẮC', meaning: 'về nguyên tắc' },
      { word: '出社', reading: 'しゅっしゃ', hv: 'XUẤT XÃ', meaning: 'lên công ty làm việc' },
      { word: '申請', reading: 'しんせい', hv: 'THÂN THỈNH', meaning: 'đăng ký, nộp đơn xin' },
    ],
    signpostTip: 'Đọc thông báo nội bộ N3: chú ý từ chuyển ngoặt 「ただし」 (ngoại lệ bắt buộc đi làm thứ Hai) và mốc hạn chót 「〜までに」.',
    options: [
      '週に3日まで在宅勤務ができるが、月曜日の午前は原則として会社へ行く。',
      '来月からは月曜日の午前も自由に在宅勤務を選べるようになる。',
      '在宅勤務はこれまで通り週に2日までしか申請できない。',
      '在宅勤務をしたい日の当日の朝にシステムで申請すればよい。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Sai với câu 3: sáng thứ Hai có họp toàn thể nên nguyên tắc phải lên công ty (出社).',
      'Sai với câu 2: tăng từ 2 ngày lên tối đa 3 ngày/tuần.',
      'Sai với câu 4: phải đăng ký trước 15h thứ Sáu tuần trước, không phải sáng hôm đó.',
    ],
    explanation: 'Câu 2 cho phép tối đa 3 ngày/tuần và câu 3 quy định sáng thứ Hai về nguyên tắc phải lên công ty dự họp toàn thể.',
    cardDraft: {
      front: '原則として',
      reading: 'げんそくとして',
      meaning: 'Về nguyên tắc',
      example: '月曜日の午前は原則として出社が必要です。',
      exampleMeaning: 'Sáng thứ Hai về nguyên tắc cần phải lên công ty.',
      notes: 'Cụm thông báo công sở rất hay ra thi N3/N2.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-n3-read-22',
    level: 'N3',
    tier: 2,
    tierLabel: 'Trung văn · JLPT N3',
    prompt: '来週の水曜日に在宅勤務をしたい場合、いつまでに申請しなければならないか。',
    sentences: N3_REMOTE_SENTS,
    glossary: [
      { word: '前週', reading: 'ぜんしゅう', hv: 'TIỀN CHU', meaning: 'tuần trước đó' },
      { word: '社内システム', reading: 'しゃないしすてむ', hv: 'XÃ NỘI', meaning: 'hệ thống nội bộ công ty' },
      { word: '希望する', reading: 'きぼうする', hv: 'HY VỌNG', meaning: 'mong muốn, có nguyện vọng' },
    ],
    signpostTip: 'Câu hỏi thời hạn: soi thẳng từ khóa 「前週の金曜日の15時まで」 — đừng nhầm sang thứ Hai hay hôm trước!',
    options: [
      '今週の金曜日の15時まで',
      '来週の月曜日の午前まで',
      '来週の火曜日の15時まで',
      '来週の水曜日の朝まで',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'Thứ Hai tuần sau là ngày họp toàn thể, đã quá hạn đăng ký.',
      'Không phải hôm trước (前日), mà là thứ Sáu tuần trước (前週の金曜日).',
      'Bài quy định đăng ký trước từ tuần trước, không nhận trong ngày.',
    ],
    explanation: 'Để làm tại nhà vào thứ Tư tuần sau, "thứ Sáu của tuần trước đó (前週の金曜日)" chính là 15 giờ thứ Sáu tuần này.',
    cardDraft: {
      front: '申請する',
      reading: 'しんせいする',
      meaning: 'Nộp đơn đăng ký, xin phép chính thức',
      example: '前週の金曜日までにシステムで申請してください。',
      exampleMeaning: 'Hãy đăng ký trên hệ thống trước thứ Sáu tuần trước.',
      notes: 'Từ công sở thiết yếu ở Nhật: 有給申請, 在宅申請.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-n3-read-23',
    level: 'N3',
    tier: 2,
    tierLabel: 'Trung văn · JLPT N3',
    prompt: '筆者が紙のノートを手放せない理由は何か。',
    sentences: N3_NOTES_SENTS,
    glossary: [
      { word: '手放せない', reading: 'てばなせない', hv: 'THỦ PHÓNG', meaning: 'không thể rời bỏ' },
      { word: '検索', reading: 'けんさく', hv: 'KIỂM SÁCH', meaning: 'tìm kiếm' },
      { word: '書き出す', reading: 'かきだす', hv: 'THƯ XUẤT', meaning: 'viết hết ra giấy' },
      { word: '記憶に残る', reading: 'きおくにのこる', hv: 'KÝ ỨC TÀN', meaning: 'đọng lại trong trí nhớ' },
    ],
    signpostTip: 'Bẫy 「Aのは確かだ。しかし、B」: ý chính và lý do thật nằm ngay sau 「しかし」!',
    options: [
      'スマホより過去のメモを検索しやすいから。',
      '手で書くことで考えが整理され、覚えやすくなるから。',
      'スマホを持って歩くのが重くて不便だから。',
      '紙のノートのほうが予定管理に向いているから。',
    ],
    correctIndex: 1,
    optionTraps: [
      'Ngược câu 2: tìm kiếm dễ hơn là ưu điểm của điện thoại.',
      '',
      'Bài không hề chê điện thoại nặng hay bất tiện khi mang theo.',
      'Ngược câu 4: tác giả dùng điện thoại quản lý lịch trình (予定の管理はスマホ).',
    ],
    explanation: 'Câu 3 nêu thẳng lý do sau 「しかし」: tự tay viết ra giúp sắp xếp suy nghĩ tự nhiên và dễ đọng lại trong trí nhớ hơn.',
    cardDraft: {
      front: '手放す',
      reading: 'てばなす',
      meaning: 'Buông bỏ, rời xa vật gắn bó',
      example: '今でも紙のノートを手放せない。',
      exampleMeaning: 'Đến bây giờ tôi vẫn không thể bỏ cuốn sổ giấy.',
      notes: 'Rất hay dùng ở thể phủ định khả năng: 手放せない (không thể thiếu được).',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-n3-read-24',
    level: 'N3',
    tier: 2,
    tierLabel: 'Trung văn · JLPT N3',
    prompt: 'メモの取り方について、筆者はどう考えるか。',
    sentences: N3_NOTES_SENTS,
    glossary: [
      { word: '練る', reading: 'ねる', hv: 'LUYỆN', meaning: 'trau chuốt, suy nghĩ kỹ (ý tưởng/kế hoạch)' },
      { word: '目的に応じて', reading: 'もくてきにおうじて', hv: 'MỤC ĐÍCH ỨNG', meaning: 'tùy theo mục đích' },
      { word: '使い分ける', reading: 'つかいわける', hv: 'SỬ DỤNG PHÂN', meaning: 'phân chia cách dùng cho từng việc' },
    ],
    signpostTip: 'Câu kết có 「〜のが一番だと思う」 luôn chứa trực tiếp chủ trương cân bằng của tác giả.',
    options: [
      'これからはすべてスマホに統一したほうがいい。',
      'スマホをやめて、紙のノートだけを使うべきだ。',
      '用途に合わせてスマホと紙のノートを使い分けるのがよい。',
      'アイデアを練るときはスマホの検索機能を使うべきだ。',
    ],
    correctIndex: 2,
    optionTraps: [
      'Quá cực đoan: tác giả vẫn giữ sổ giấy cho việc phát triển ý tưởng.',
      'Quá cực đoan: tác giả vẫn khen và dùng điện thoại để quản lý lịch trình.',
      '',
      'Ngược câu 4: trau chuốt ý tưởng tác giả dùng sổ giấy (アイデアを練るときはノート).',
    ],
    explanation: 'Câu cuối chốt rõ: dùng điện thoại quản lý lịch, dùng sổ giấy khi lên ý tưởng — phân chia sử dụng tùy theo mục đích (目的に応じて使い分ける) là tốt nhất.',
    cardDraft: {
      front: '使い分ける',
      reading: 'つかいわける',
      meaning: 'Phân chia sử dụng đúng mục đích/hoàn cảnh',
      example: '目的に応じてツールを使い分ける。',
      exampleMeaning: 'Phân chia sử dụng công cụ tùy theo mục đích.',
      notes: 'Động từ ghép 〜分ける cực hay thi N3/N2: 見分ける, 聞き分ける, 使い分ける.',
      kind: 'Từ vựng',
    },
  },

  // --- N2 LONG PASSAGE (Trường văn, 3 Qs: q-n2-read-27..29) ---
  {
    id: 'q-n2-read-27',
    level: 'N2',
    tier: 3,
    tierLabel: 'Trường văn · JLPT N2',
    prompt: '本文でいう「常時接続」の状態とは、どのようなものか。',
    sentences: N2_DISCONNECT_SENTS,
    glossary: [
      { word: '常時接続', reading: 'じょうじせつぞく', hv: 'THƯỜNG THỜI TIẾP TỤC', meaning: 'kết nối liên tục không ngắt' },
      { word: '退勤後', reading: 'たいきんご', hv: 'THOÁI CẦN HẬU', meaning: 'sau giờ tan làm' },
      { word: '問題視', reading: 'もんだいし', hv: 'VẤN ĐỀ THỊ', meaning: 'xem là một vấn đề đáng ngại' },
    ],
    signpostTip: 'Câu hỏi giải thích cụm trong ngoặc 「」: đọc ngay cụm định ngữ đứng sát trước dấu 「常時接続」!',
    options: [
      '勤務時間中ずっとオンライン会議に参加し続ける状態。',
      '退勤後や休日にも仕事の連絡が来て、頭が仕事から離れられない状態。',
      '海外の取引先と時差を気にせず連絡を取り合える便利な状態。',
      '会社のチャットツールを休日に勝手に削除してしまう状態。',
    ],
    correctIndex: 1,
    optionTraps: [
      'Bài nói đến sau giờ làm và ngày nghỉ (退勤後や休日), không phải họp trong giờ làm.',
      '',
      'Bài không bàn đến múi giờ đối tác nước ngoài, và coi đây là vấn đề tiêu cực.',
      'Không có chi tiết xóa công cụ chat.',
    ],
    explanation: 'Câu 2 định nghĩa trực tiếp ngay trước 「常時接続」: tin nhắn công việc đổ về cả sau giờ tan làm và ngày nghỉ khiến đầu óc không thể thoát khỏi công việc.',
    cardDraft: {
      front: '問題視する',
      reading: 'もんだいしする',
      meaning: 'Xem như là một vấn đề nghiêm trọng',
      example: '勤務時間外の常時接続が問題視されている。',
      exampleMeaning: 'Tình trạng kết nối thường trực ngoài giờ làm đang bị xem là vấn đề.',
      notes: 'Hậu tố 〜視する rất hay gặp ở N2/N1: 重要視, 疑問視, 危険視.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-n2-read-28',
    level: 'N2',
    tier: 3,
    tierLabel: 'Trường văn · JLPT N2',
    prompt: '時間外にすぐ返信することについて、筆者はどのような弊害を指摘しているか。',
    sentences: N2_DISCONNECT_SENTS,
    glossary: [
      { word: '奪われる', reading: 'うばわれる', hv: 'ĐOẠT', meaning: 'bị tước mất' },
      { word: '翌営業日', reading: 'よくえいぎょうび', hv: 'DỰC DOANH NGHIỆP NHẬT', meaning: 'ngày làm việc tiếp theo' },
      { word: '著しく', reading: 'いちじるしく', hv: 'TRỨ', meaning: 'rõ rệt, đáng kể' },
    ],
    signpostTip: 'Soi cấu trúc 「一見〜ように思えるが、〜」 ở câu 3: tác hại thật sự đứng ngay sau chữ 「が」.',
    options: [
      '通信費や会社の電気代が大幅に増えてしまうこと。',
      '休息不足によって翌日の判断力や創造性が大きく下がってしまうこと。',
      '顧客からの信頼が低下し、契約が解除されてしまうこと。',
      '欧州の法律に違反してすぐ罰金を科されること。',
    ],
    correctIndex: 1,
    optionTraps: [
      'Bài không đề cập chi phí viễn thông hay tiền điện.',
      '',
      'Không nhắc đến mất khách hàng hay hủy hợp đồng.',
      'Câu 4 chỉ nói phong trào thể chế hóa đang lan rộng ở châu Âu, không nói lập tức bị phạt tiền.',
    ],
    explanation: 'Câu 3 chỉ rõ: bị tước mất thời gian nghỉ ngơi đầy đủ khiến khả năng phán đoán và sáng tạo vào ngày làm việc hôm sau giảm sút rõ rệt.',
    cardDraft: {
      front: '著しく',
      reading: 'いちじるしく',
      meaning: 'Một cách rõ rệt, đáng kể',
      example: '睡眠不足は判断力を著しく落とす。',
      exampleMeaning: 'Thiếu ngủ làm suy giảm rõ rệt năng lực phán đoán.',
      notes: 'Phó từ/tính từ đọc hiểu kinh điển N2: 著しい変化 / 著しく低下する.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-n2-read-29',
    level: 'N2',
    tier: 3,
    tierLabel: 'Trường văn · JLPT N2',
    prompt: '「つながらない権利」を生かすために、筆者が最も大切だと考えることは何か。',
    sentences: N2_DISCONNECT_SENTS,
    glossary: [
      { word: '気兼ねなく', reading: 'きがねなく', hv: 'KHÍ KIÊM', meaning: 'thoải mái không ngại ngần' },
      { word: '本質的', reading: 'ほんしつてき', hv: 'BẢN CHẤT ĐÍCH', meaning: 'mang tính bản chất, cốt lõi' },
      { word: '制度化', reading: 'せいどか', hv: 'CHẾ ĐỘ HÓA', meaning: 'thể chế hóa thành quy định' },
    ],
    signpostTip: 'Câu kết dài của Trường văn N2 dùng công thức vàng 「単にAだけでは不十分であり、Bことこそが本質的な解決」!',
    options: [
      '会社の規則で時間外の通知を強制的に止めることだけで十分だ。',
      '個人の責任でスマートフォンの電源を毎晩切ることだ。',
      '緊急時の基準を共有し、互いに気兼ねなく休める職場文化を作ることだ。',
      'チャットツールを廃止し、対面のみの連絡方法に戻すことだ。',
    ],
    correctIndex: 2,
    optionTraps: [
      'Ngược câu 5: tác giả khẳng định chỉ tắt thông báo bằng quy định là chưa đủ (不十分).',
      'Bài nhấn mạnh giải pháp ở cấp tập thể và văn hóa công sở, không đẩy về cá nhân tự tắt máy.',
      '',
      'Bài không hề kêu gọi bãi bỏ công cụ chat.',
    ],
    explanation: 'Câu cuối khẳng định: chỉ tắt thông báo là chưa đủ; cần chia sẻ tiêu chuẩn khẩn cấp trong nhóm và xây dựng văn hóa thoải mái tôn trọng việc nghỉ ngơi của nhau.',
    cardDraft: {
      front: '気兼ねなく',
      reading: 'きがねなく',
      meaning: 'Thoải mái, không phải e ngại/ngại ngùng',
      example: '気兼ねなく休める職場文化を築く。',
      exampleMeaning: 'Xây dựng văn hóa công sở nơi mọi người thoải mái nghỉ ngơi.',
      notes: 'Từ vựng sắc thái rất hay trong bài đọc công sở N2.',
      kind: 'Từ vựng',
    },
  },

  // --- N2 INFORMATION RETRIEVAL (Tìm thông tin, 2 Qs: q-n2-read-30..31) ---
  {
    id: 'q-n2-read-30',
    level: 'N2',
    tier: 1,
    tierLabel: 'Tìm thông tin · JLPT N2',
    prompt: '大学生の佐藤さんは9月25日に会場参加を申し込んだ。支払う受講料はいくらか。',
    sentences: N2_INFO_SENTS,
    glossary: [
      { word: '早期申込', reading: 'そうきもうしこみ', hv: 'TẢO KỲ THÂN NHẬP', meaning: 'đăng ký sớm' },
      { word: '併用', reading: 'へいよう', hv: 'TỊNH DỤNG', meaning: 'dùng kết hợp cùng lúc' },
      { word: '適用', reading: 'てきよう', hv: 'THÍCH DỤNG', meaning: 'áp dụng (quy định, mức giảm)' },
    ],
    signpostTip: 'Mẹo Mondai Tìm thông tin N2: kiểm tra ngay điều kiện trong ngoặc 「併用は不可、割引額の大きい方を適用」 để tránh trừ trùng 2 lần!',
    options: ['2,000円', '3,000円', '5,000円', '6,000円'],
    correctIndex: 1,
    optionTraps: [
      'Bẫy cộng dồn 2 ưu đãi (6.000×50% - 1.000 = 2.000): bài ghi rõ không cộng dồn (併用は不可)!',
      '',
      'Chỉ giảm đăng ký sớm (-1.000 = 5.000) là nhỏ hơn mức giảm 50% cho sinh viên (-3.000).',
      'Quên áp dụng giảm giá sinh viên.',
    ],
    explanation: 'Giá trực tiếp 6.000 yên. Đăng ký 25/9 đủ cả giảm sớm (-1.000 yên) lẫn sinh viên (-50% = -3.000 yên). Không cộng dồn, chọn mức giảm lớn hơn → còn 3.000 yên.',
    cardDraft: {
      front: '併用',
      reading: 'へいよう',
      meaning: 'Sử dụng đồng thời, áp dụng kết hợp (ưu đãi/thuốc)',
      example: '他の割引クーポンとの併用はできません。',
      exampleMeaning: 'Không thể áp dụng cộng dồn với phiếu giảm giá khác.',
      notes: 'Cụm bắt buộc biết khi thi Tìm thông tin N2 và sống tại Nhật.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-n2-read-31',
    level: 'N2',
    tier: 1,
    tierLabel: 'Tìm thông tin · JLPT N2',
    prompt: '会場参加（6,000円）を申し込んだ田中さんは、10月17日の14時に急用ができた。可能な対応はどれか。',
    sentences: N2_INFO_SENTS,
    glossary: [
      { word: 'キャンセル規定', reading: 'きゃんせるきてい', hv: 'QUY ĐỊNH', meaning: 'quy định hủy vé/khóa học' },
      { word: '振替', reading: 'ふりかえ', hv: 'CHẤN THẾ', meaning: 'chuyển đổi hình thức/lịch' },
      { word: '差額', reading: 'さがく', hv: 'SAI NGẠCH', meaning: 'khoản tiền chênh lệch' },
    ],
    signpostTip: 'Đọc bảng hủy lịch: xác định đúng ngày 17/10 lúc 14h là 「前日17時まで」 (trước 17h hôm trước ngày 18/10) và để ý chú thích 「差額の返金なし」!',
    options: [
      'キャンセルして受講料の50%（3,000円）の返金を受ける。',
      '無料でオンライン視聴へ振り替えることができるが、差額は戻らない。',
      'オンライン視聴へ振り替えて、差額の2,500円を返金してもらう。',
      '10月16日を過ぎているため、返金もオンライン振替も一切できない。',
    ],
    correctIndex: 1,
    optionTraps: [
      'Hoàn 50% chỉ áp dụng từ 12/10 đến hết 15/10.',
      '',
      'Ngoặc cuối ghi rõ không hoàn khoản chênh lệch (差額の返金なし).',
      'Tuy không hoàn tiền sau 16/10 nhưng vẫn cho chuyển sang xem online miễn phí trước 17h ngày 17/10.',
    ],
    explanation: '14:00 ngày 17/10 đã qua mốc 16/10 nên không hoàn tiền, nhưng vẫn trước 17:00 hôm trước ngày hội thảo (18/10) nên được chuyển sang xem online miễn phí và không hoàn chênh lệch.',
    cardDraft: {
      front: '振替',
      reading: 'ふりかえ',
      meaning: 'Chuyển đổi (lịch học, hình thức tham dự, chuyển khoản)',
      example: 'オンライン視聴への振替は前日17時まで無料です。',
      exampleMeaning: 'Chuyển sang xem online miễn phí đến 17 giờ hôm trước.',
      notes: 'Hay gặp ở dịch vụ Nhật: 振替休日 (nghỉ bù), 口座振替 (trích nợ tự động).',
      kind: 'Từ vựng',
    },
  },

  // --- N1 LONG ESSAY (Trường văn · JLPT N1, 3 Qs: q-n1-read-22..24) ---
  {
    id: 'q-n1-read-22',
    level: 'N1',
    tier: 3,
    tierLabel: 'Trường văn · JLPT N1',
    prompt: '筆者が「もどかしさ」や「迷い」を重視する理由は何か。',
    sentences: N1_AI_SPEED_SENTS,
    glossary: [
      { word: '障壁', reading: 'しょうへき', hv: 'CHƯỚNG BÍCH', meaning: 'rào cản' },
      { word: 'もどかしさ', reading: 'もどかしさ', hv: '', meaning: 'cảm giác bứt rứt, sốt ruột vì chưa diễn đạt được' },
      { word: '輪郭', reading: 'りんかく', hv: 'LUÂN QUÁCH', meaning: 'đường nét, phác thảo hình hài' },
      { word: '視座', reading: 'しざ', hv: 'THỊ TỌA', meaning: 'góc nhìn, vị thế quan sát' },
    ],
    signpostTip: 'Câu 3 dùng nhấn mạnh kinh điển N1 「〜時間こそが〜土壌なのである」: sự trăn trở chính là mảnh đất nuôi dưỡng góc nhìn độc lập vượt khuôn mẫu!',
    options: [
      'AIの処理速度が遅くなったときの代替手段になるから。',
      '既成の枠を超えた独自の視座を育てる土台になるから。',
      '他人の平均的な意見を素早く理解できるようになるから。',
      '文章の要約作業にかかる時間を短縮できるから。',
    ],
    correctIndex: 1,
    optionTraps: [
      'Bài không nói đến tình huống AI chạy chậm.',
      '',
      'Ngược câu 4: đáp án trung bình là thứ AI tạo sẵn, tác giả cảnh báo không nên lệ thuộc nó.',
      'Tóm tắt nhanh là ưu điểm của AI, không phải vai trò của sự trăn trở.',
    ],
    explanation: 'Câu 3 khẳng định: quãng thời gian ôm cảm giác gờn gợn chưa thành lời, đi tới quay lui tìm đường nét chính là mảnh đất nuôi dưỡng góc nhìn độc lập vượt khỏi khuôn khổ cũ.',
    cardDraft: {
      front: '視座',
      reading: 'しざ',
      meaning: 'Góc nhìn, lập trường quan sát vấn đề',
      example: '既成の枠組みを超えた独自の視座を培う。',
      exampleMeaning: 'Bồi đắp góc nhìn độc lập vượt ra ngoài khuôn khổ có sẵn.',
      notes: 'Từ nghị luận cao cấp hay gặp trong Trường văn N1.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-n1-read-23',
    level: 'N1',
    tier: 3,
    tierLabel: 'Trường văn · JLPT N1',
    prompt: '本文の「自ら問いを立てる筋力そのものを衰えさせかねない」とは、どのような危惧か。',
    sentences: N1_AI_SPEED_SENTS,
    glossary: [
      { word: '無批判に', reading: 'むひはんに', hv: 'VÔ PHÊ PHÁN', meaning: 'không phản biện, tiếp nhận mù quáng' },
      { word: '衰えさせる', reading: 'おとろえさせる', hv: 'SUY', meaning: 'làm suy yếu, teo mòn' },
      { word: '平均点', reading: 'へいきんてん', hv: 'BÌNH QUÂN ĐIỂM', meaning: 'mức trung bình đại trà' },
    ],
    signpostTip: 'Đọc vế điều kiện 「〜続ければ」 ngay trước câu ẩn dụ: thói quen nhận đáp án trung bình không phản biện → mất năng lực tự đặt câu hỏi.',
    options: [
      'AIの操作方法を忘れて検索ができなくなるのではないかという危惧。',
      'AIの答えをうのみにし続けることで、自分で課題を発見・設定する力が弱まるという危惧。',
      '人間の体力が低下して長時間のデスクワークができなくなるという危惧。',
      'AIが人間よりも高度な哲学書を執筆するようになるという危惧。',
    ],
    correctIndex: 1,
    optionTraps: [
      'Không phải quên cách thao tác máy.',
      '',
      'Bẫy dịch nghĩa đen chữ 「筋力」 (cơ bắp): đây là ẩn dụ cho năng lực tư duy đặt vấn đề!',
      'Bài không nói AI viết sách triết học.',
    ],
    explanation: '「問いを立てる筋力」 là phép ẩn dụ cho năng lực tự phát hiện và đặt ra vấn đề. Câu 4 cảnh báo việc chấp nhận đáp án trung bình của AI không phản biện sẽ làm năng lực này suy yếu.',
    cardDraft: {
      front: '衰える',
      reading: 'おとろえる',
      meaning: 'Suy yếu, sa sút, mai một dần',
      example: '考える習慣を失うと、判断力は徐々に衰えていく。',
      exampleMeaning: 'Nếu đánh mất thói quen suy nghĩ, năng lực phán đoán sẽ dần suy yếu.',
      notes: 'Cặp tự-tha động từ: 力が衰える vs 力を衰えさせる.',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-n1-read-24',
    level: 'N1',
    tier: 3,
    tierLabel: 'Trường văn · JLPT N1',
    prompt: 'AIとの向き合い方について、筆者の主張に最も合致するものはどれか。',
    sentences: N1_AI_SPEED_SENTS,
    glossary: [
      { word: '相棒', reading: 'あいぼう', hv: 'TƯƠNG BỔNG', meaning: 'người cộng sự, bạn đồng hành' },
      { word: 'あえて', reading: 'あえて', hv: '', meaning: 'cố tình, chủ động chọn làm (ngược xu thế)' },
      { word: '守り抜く', reading: 'まもりぬく', hv: 'THỦ BẠT', meaning: 'bảo vệ đến cùng' },
    ],
    signpostTip: 'Câu kết N1 với cặp so sánh 「Aよりも、B姿勢が問われている」 chốt 100% lập trường tác giả!',
    options: [
      '思考力を守るため、生成AIの利用は全面的に控えるべきだ。',
      'AIからより高速に答えを引き出すプロンプト技術だけを磨くべきだ。',
      'あえて立ち止まり、AIの出力を疑い直す「遅い思考」の時間を意識的に確保すべきだ。',
      'AIが示す平均点の答えこそ最も安全なので、そのまま採用すべきだ。',
    ],
    correctIndex: 2,
    optionTraps: [
      'Sai cực đoan: tác giả muốn biến AI thành cộng sự thực thụ (真の相棒), không cấm dùng.',
      'Ngược câu 5: 「速く答えを得る技術よりも」 — kỹ năng lấy đáp án nhanh không phải trọng tâm.',
      '',
      'Ngược hoàn toàn cảnh báo ở câu 4.',
    ],
    explanation: 'Câu cuối chốt: thay vì chỉ chạy theo tốc độ lấy đáp án, cần chủ động giữ khoảng trống cho "tư duy chậm" — dám dừng lại kiểm chứng và nghi vấn lại kết quả của AI.',
    cardDraft: {
      front: 'あえて',
      reading: 'あえて',
      meaning: 'Chủ động, cố tình chọn làm (dù ngược tiện lợi thông thường)',
      example: 'あえて立ち止まって考え直す余白を守る。',
      exampleMeaning: 'Chủ động giữ khoảng trống dừng lại để suy nghĩ lại.',
      notes: 'Phó từ vàng định vị lập trường tác giả trong Trường văn N1.',
      kind: 'Từ vựng',
    },
  },

  // --- N1 A/B COMPARISON (So sánh A/B · JLPT N1 Mondai 12, 3 Qs: q-n1-read-25..27) ---
  {
    id: 'q-n1-read-25',
    level: 'N1',
    tier: 3,
    tierLabel: 'So sánh A/B · JLPT N1',
    prompt: 'データによる人事評価について、文章Aと文章Bの共通点として正しいものはどれか。',
    sentences: N1_AB_EVAL_SENTS,
    glossary: [
      { word: '定量化', reading: 'ていりょうか', hv: 'ĐỊNH LƯỢNG HÓA', meaning: 'chuyển hóa thành con số đo được' },
      { word: '透明性', reading: 'とうめいせい', hv: 'THẤU MINH TÍNH', meaning: 'tính minh bạch' },
      { word: '切り捨てる', reading: 'きりすてる', hv: 'THIẾT XẢ', meaning: 'gạt bỏ, cắt bỏ đi' },
      { word: '補う', reading: 'おぎなう', hv: 'BỔ', meaning: 'bổ khuyết, bù đắp' },
    ],
    signpostTip: 'Mẹo JLPT N1 Mondai 12 (So sánh A/B): tìm ngay câu nhượng bộ đầu đoạn B (「評価の透明性を高める狙い自体は評価できるが」) để bắt điểm chung!',
    options: [
      'どちらも評価基準の透明性を高めること自体の意義は認めている。',
      'どちらも上司の主観のみに基づく従来型評価へ戻すべきだと主張している。',
      'どちらも数値化すれば組織の連携が自動的に強まると考えている。',
      'どちらもデータ分析を人事評価に使うこと自体を全面否定している。',
    ],
    correctIndex: 0,
    optionTraps: [
      '',
      'A phê phán đánh giá chủ quan dễ bất công; B cũng không đòi quay về chủ quan thuần túy.',
      'Ngược với B: B cảnh báo quá chú trọng số liệu làm yếu gắn kết tổ chức.',
      'A ủng hộ mạnh, còn B vẫn ghi nhận mục tiêu minh bạch của dữ liệu.',
    ],
    explanation: 'A ca ngợi việc minh bạch tiêu chuẩn bằng dữ liệu, còn mở đầu B cũng thừa nhận 「評価の透明性を高める狙い自体は評価できる」 — cả hai đều công nhận ý nghĩa của tính minh bạch.',
    cardDraft: {
      front: '定量化',
      reading: 'ていりょうか',
      meaning: 'Định lượng hóa (chuyển sang con số đo đếm được)',
      example: '成果指標を定量化して評価基準を透明にする。',
      exampleMeaning: 'Định lượng hóa chỉ số thành tích để minh bạch tiêu chuẩn đánh giá.',
      notes: 'Cặp học thuật N1: 定量 (định lượng) ↔ 定性 (định tính).',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-n1-read-26',
    level: 'N1',
    tier: 3,
    tierLabel: 'So sánh A/B · JLPT N1',
    prompt: '文章Aと比べて、文章Bが特に懸念している点は何か。',
    sentences: N1_AB_EVAL_SENTS,
    glossary: [
      { word: '相談役', reading: 'そうだんやく', hv: 'TƯƠNG ĐÀM DỊCH', meaning: 'người lắng nghe tư vấn/hỗ trợ đồng đội' },
      { word: '短期の指標', reading: 'たんきのしひょう', hv: 'ĐOẢN KỲ CHỈ TIÊU', meaning: 'chỉ số ngắn hạn' },
      { word: '連携', reading: 'れんけい', hv: 'LIÊN HUỀ', meaning: 'sự phối hợp gắn kết' },
    ],
    signpostTip: 'Câu hỏi điểm khác biệt A vs B: soi vế sau 「評価できるが、〜危険がある」 trong Văn bản B.',
    options: [
      'データ導入にかかるシステム費用が高額になりすぎること。',
      '短期の数値に表れにくい貢献が見落とされ、組織の連携が弱まること。',
      '評価基準が透明になりすぎて社員のプライバシーが侵害されること。',
      '上司と部下の相性がデータ分析によって悪化すること。',
    ],
    correctIndex: 1,
    optionTraps: [
      'Văn bản B không hề nhắc đến chi phí hệ thống.',
      '',
      'Không có chi tiết xâm phạm quyền riêng tư.',
      'Chuyện hợp gu (相性) nằm ở đoạn A khi nói về nhược điểm của đánh giá chủ quan cũ.',
    ],
    explanation: 'Đoạn B lo ngại sự số hóa triệt để sẽ gạt bỏ các đóng góp dài hạn hoặc vai trò hỗ trợ đồng đội khó hiện trên con số ngắn hạn, từ đó làm yếu sự gắn kết tổ chức.',
    cardDraft: {
      front: '切り捨てる',
      reading: 'きりすてる',
      meaning: 'Cắt bỏ, gạt bỏ đi không xét tới',
      example: '数値に表れにくい貢献が切り捨てられる危険がある。',
      exampleMeaning: 'Có nguy cơ những đóng góp khó hiện trên con số sẽ bị gạt bỏ.',
      notes: 'Cũng dùng trong toán học/tài chính: làm tròn xuống (bỏ số lẻ).',
      kind: 'Từ vựng',
    },
  },
  {
    id: 'q-n1-read-27',
    level: 'N1',
    tier: 3,
    tierLabel: 'So sánh A/B · JLPT N1',
    prompt: '文章Aと文章Bの両方を踏まえた人事評価のあり方として、最も適切なものはどれか。',
    sentences: N1_AB_EVAL_SENTS,
    glossary: [
      { word: '文脈', reading: 'ぶんみゃく', hv: 'VĂN MẠCH', meaning: 'bối cảnh, hoàn cảnh cụ thể' },
      { word: '運用', reading: 'うんよう', hv: 'VẬN DỤNG', meaning: 'cách vận hành, áp dụng thực tế' },
      { word: '納得感', reading: 'なっとくかん', hv: 'NẠP ĐẮC CẢM', meaning: 'cảm giác thuyết phục, tâm phục' },
    ],
    signpostTip: 'Câu tổng hợp A + B của N1 luôn tránh chọn phương án cực đoan chỉ nghe 1 phía — hãy tìm câu kết hợp ưu điểm minh bạch của A với đối thoại bổ khuyết của B!',
    options: [
      'すべての業務を数値化し、上司との面談や対話は廃止する。',
      'データは一切使わず、上司の経験と直感だけで評価する。',
      'データで透明な基準を示しつつ、数値に表れない文脈や貢献を対話で補う。',
      '短期の成果を出した社員だけを評価し、チーム支援は評価対象外とする。',
    ],
    correctIndex: 2,
    optionTraps: [
      'Bác bỏ hoàn toàn luận điểm cốt lõi của Văn bản B (対話で補う運用が不可欠).',
      'Bác bỏ hoàn toàn luận điểm cốt lõi của Văn bản A (基準を透明にする).',
      '',
      'Chính là mặt trái mà Văn bản B cảnh báo phải tránh.',
    ],
    explanation: 'Tổng hợp hai bài: tận dụng dữ liệu để tạo chuẩn minh bạch, khách quan (A), đồng thời dùng đối thoại để bổ khuyết bối cảnh và đóng góp vô hình mà con số không phản ánh hết (B).',
    cardDraft: {
      front: '補う',
      reading: 'おぎなう',
      meaning: 'Bổ khuyết, bù đắp phần còn thiếu',
      example: 'データに映らない文脈を対話で補う。',
      exampleMeaning: 'Dùng đối thoại để bổ khuyết bối cảnh không hiện lên trên dữ liệu.',
      notes: 'Động từ rất đẹp và tần suất cao trong N2/N1: 弱点を補う / 人手不足を補う.',
      kind: 'Từ vựng',
    },
  },
];

export const LONG_TERM_READING_QUESTIONS: QuizQuestion[] = RAW_LONG_READING_ITEMS.map(buildLongReading);
