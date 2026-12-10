import React, { useMemo } from 'react';
import { decomposeKanji, type KanjiHvMap } from '../kanjiHv';
import {
  parseRubySegments,
  stripRuby,
  tokenizePassageForTap,
  tokenizeRubyPassageForTap,
  type OfflineDictEntry,
} from '../readingRuby';
import { hasCardFrontReading } from '../readingSave';
import { getSlowThresholdMs } from '../weakness';
import type { JlptLevel, QuizQuestion, ReadingGlossItem, StudyCard } from '../types';
import { levelTagClass, primaryHanViet, resolveFullSentence, type QuizSession } from '../uiHelpers';

interface QuizActiveCardProps {
  quizSession: QuizSession;
  seenQuestionIds: Set<string>;
  readingFuriganaOverride: boolean | null;
  kanjiHvMap: KanjiHvMap;
  offlineVocabDict: Map<string, OfflineDictEntry>;
  speakingKey: string | null;
  speechSlow: boolean;
  tappedGloss: ReadingGlossItem | null;
  activeCards: StudyCard[];
  lastCreditedFront: string | null;
  onSetReadingFuriganaOverride: (next: boolean) => void;
  onSpeak: (key: string, text: string) => void;
  onToggleSpeechSlow: () => void;
  onSetTappedGloss: (next: ReadingGlossItem | null) => void;
  onSaveReadingGloss: (
    gloss: ReadingGlossItem,
    passage: string,
    level: JlptLevel,
    sentences?: ReadonlyArray<{ ruby?: string; vi?: string }>,
  ) => void;
  onSelectOption: (question: QuizQuestion, idx: number) => void;
  onPauseExit: () => void;
  onNextStep: () => void;
}

export const QuizActiveCard = React.memo(function QuizActiveCard({
  quizSession,
  seenQuestionIds,
  readingFuriganaOverride,
  kanjiHvMap,
  offlineVocabDict,
  speakingKey,
  speechSlow,
  tappedGloss,
  activeCards,
  lastCreditedFront,
  onSetReadingFuriganaOverride,
  onSpeak,
  onToggleSpeechSlow,
  onSetTappedGloss,
  onSaveReadingGloss,
  onSelectOption,
  onPauseExit,
  onNextStep,
}: QuizActiveCardProps) {
  const q = quizSession.questions[quizSession.index];
  const ans = q ? quizSession.answers[q.id] : undefined;
  const answered = ans !== undefined;

  const showFurigana = Boolean(q?.readingMeta) && (readingFuriganaOverride ?? q?.level === 'N5');
  const passageTokens = useMemo(() => {
    if (!q?.passage) return [];
    return showFurigana && q.readingMeta
      ? tokenizeRubyPassageForTap(
          q.readingMeta.sentences.map((s) => s.ruby).join(''),
          q.readingMeta.glossary,
          kanjiHvMap,
          offlineVocabDict,
        )
      : tokenizePassageForTap(
          q.passage,
          q.readingMeta?.glossary ?? [],
          kanjiHvMap,
          offlineVocabDict,
        );
  }, [q?.passage, showFurigana, q?.readingMeta, kanjiHvMap, offlineVocabDict]);

  const isTappedGlossSaved = useMemo(
    () =>
      tappedGloss
        ? hasCardFrontReading(activeCards, tappedGloss.word, tappedGloss.reading ?? '')
        : false,
    [activeCards, tappedGloss],
  );

  const fullSentence = useMemo(() => (q && !q.readingMeta ? resolveFullSentence(q) : ''), [q]);
  const kanjiGloss = useMemo(() => {
    if (!q || !answered || q.readingMeta) return [];
    return decomposeKanji(`${fullSentence} ${q.options[q.correctIndex]}`, kanjiHvMap).slice(0, 14);
  }, [q, answered, fullSentence, kanjiHvMap]);

  if (!q) return null;

  const renderTokenContent = (tok: (typeof passageTokens)[number]) =>
    tok.segments
      ? tok.segments.map((seg, si) =>
          seg.rt ? (
            <ruby key={si}>
              {seg.text}
              <rt>{seg.rt}</rt>
            </ruby>
          ) : (
            <span key={si}>{seg.text}</span>
          ),
        )
      : tok.text;

  return (
    <div key={q.id} className="card-box stack quiz-active-card">
      <div className="row-between">
        <div className="row">
          <span className={`tag ${levelTagClass(q.level)}`}>{q.level}</span>
          <span className="tag">{q.skill}</span>
          {q.readingMeta && <span className="tag">{q.readingMeta.tierLabel}</span>}
          {quizSession.isPlacement && <span className="tag">Định vị</span>}
          {!answered && seenQuestionIds.has(q.id) && (
            <span className="tag warn" title="Câu bạn đã từng gặp — không tính lặp vào điểm lên chặng">
              Ôn lại
            </span>
          )}
        </div>
        <span className="muted" style={{ fontSize: '0.86rem' }}>
          Câu {quizSession.index + 1} / {quizSession.targetCount}
        </span>
      </div>

      {q.passage && (
        <div className="stack-sm">
          <div className="row-between">
            <span className="muted" style={{ fontSize: '0.78rem' }}>
              Chạm từ hoặc chữ Hán trong đoạn để xem gợi ý & lưu thẻ nhanh
            </span>
            <div className="reading-action-row">
              {q.readingMeta && (
                <button
                  type="button"
                  className={`preset-btn ${showFurigana ? 'active' : ''}`}
                  aria-pressed={showFurigana}
                  onClick={() => onSetReadingFuriganaOverride(!showFurigana)}
                >
                  {showFurigana ? 'Furigana: Bật' : 'Furigana: Tắt'}
                </button>
              )}
              <button
                type="button"
                className={`tts-btn ${speakingKey === `pass-${q.id}` ? 'active' : ''}`}
                onClick={() => onSpeak(`pass-${q.id}`, q.passage!)}
                aria-label="Nghe đọc toàn bộ đoạn văn"
              >
                {speakingKey === `pass-${q.id}` ? '■ Dừng' : '🔊 Nghe đoạn'}
              </button>
              <button
                type="button"
                className={`tts-btn tts-speed-btn ${speechSlow ? 'active' : ''}`}
                onClick={onToggleSpeechSlow}
                aria-label={
                  speechSlow
                    ? 'Đang đọc chậm 0.8x, chạm để về tốc độ chuẩn'
                    : 'Đang đọc chuẩn 1x, chạm để đọc chậm 0.8x'
                }
                title="Đổi tốc độ đọc tiếng Nhật (0.8x / 1x)"
              >
                {speechSlow ? '0.8x' : '1x'}
              </button>
            </div>
          </div>
          <div className={`quiz-passage ${showFurigana ? 'with-ruby' : ''}`}>
            {passageTokens.map((tok, ti) =>
              tok.gloss ? (
                <button
                  key={ti}
                  type="button"
                  className={`gloss-token ${tok.gloss.isKey ? 'key-vocab' : ''} ${
                    tappedGloss?.word === tok.gloss.word ? 'active' : ''
                  }`}
                  onClick={() =>
                    onSetTappedGloss(tappedGloss?.word === tok.gloss!.word ? null : tok.gloss!)
                  }
                >
                  {renderTokenContent(tok)}
                </button>
              ) : (
                <span key={ti}>{renderTokenContent(tok)}</span>
              ),
            )}
          </div>
          {tappedGloss && (
            <div key={tappedGloss.word} className="gloss-popover">
              <div className="row" style={{ gap: 6, flex: '1 1 180px' }}>
                <strong style={{ fontFamily: 'var(--jp-font)', color: 'var(--accent)' }}>
                  {tappedGloss.word}
                </strong>
                {tappedGloss.reading && (
                  <span style={{ fontFamily: 'var(--jp-font)', color: 'var(--accent)', fontSize: '0.88rem' }}>
                    ({tappedGloss.reading})
                  </span>
                )}
                {tappedGloss.hv && <span className="tag n2">{tappedGloss.hv}</span>}
                {tappedGloss.meaning && <span>{tappedGloss.meaning}</span>}
              </div>
              <div className="gloss-actions">
                <button
                  type="button"
                  className={`tts-btn gloss-speak-btn ${speakingKey === `gloss-${tappedGloss.word}` ? 'active' : ''}`}
                  onClick={() =>
                    onSpeak(
                      `gloss-${tappedGloss.word}`,
                      tappedGloss.word.length === 1 && tappedGloss.reading
                        ? tappedGloss.reading
                        : tappedGloss.word,
                    )
                  }
                  aria-label={`Nghe phát âm ${tappedGloss.word}`}
                >
                  {speakingKey === `gloss-${tappedGloss.word}` ? '■' : '🔊'}
                </button>
                {isTappedGlossSaved ? (
                  <button type="button" className="gloss-save-btn saved" disabled>
                    ✓ Đã lưu
                  </button>
                ) : (
                  <button
                    type="button"
                    className="primary gloss-save-btn"
                    onClick={() =>
                      onSaveReadingGloss(tappedGloss, q.passage ?? '', q.level, q.readingMeta?.sentences)
                    }
                  >
                    + Lưu thẻ
                  </button>
                )}
                <button
                  type="button"
                  className="ghost gloss-close-btn"
                  onClick={() => onSetTappedGloss(null)}
                  aria-label="Đóng gợi ý"
                  style={{ padding: '2px 7px' }}
                >
                  ✕
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {q.starMeta && (
        <div className="muted" style={{ fontSize: '0.8rem' }}>
          Sắp xếp 4 mảnh vào ô ＿＿ theo thứ tự đúng và chọn mảnh nằm ở vị trí <strong>★</strong>.
        </div>
      )}
      <div className="quiz-prompt">{q.prompt}</div>

      <div className="stack-sm">
        {q.options.map((opt, idx) => {
          let cls = 'option-btn';
          if (answered) {
            if (idx === q.correctIndex) cls += ' correct';
            else if (idx === ans.selectedIndex) cls += ' wrong';
          }
          return (
            <button
              key={idx}
              className={cls}
              disabled={answered}
              onClick={() => onSelectOption(q, idx)}
            >
              <strong>{idx + 1}.</strong>
              <span>{opt}</span>
            </button>
          );
        })}
      </div>

      {answered &&
        (() => {
          if (q.readingMeta) {
            return (
              <div className="example-box quiz-feedback-box">
                <div className="row-between">
                  <strong>
                    {ans.selectedIndex === q.correctIndex ? 'Chính xác!' : 'Chưa đúng — đã ghi lại để ôn'}
                  </strong>
                  <span className={`tag ${ans.responseMs > getSlowThresholdMs(q.skill) ? 'warn' : 'good'}`}>
                    {(ans.responseMs / 1000).toFixed(1)}s
                    {ans.responseMs > getSlowThresholdMs(q.skill) ? ' · hơi chậm' : ''}
                  </span>
                </div>

                <div className="reading-breakdown">
                  {q.readingMeta.sentences.map((sent, sIdx) => (
                    <div
                      key={sIdx}
                      className={`reading-sent-card ${sent.isEvidence ? 'evidence' : ''}`}
                    >
                      <div className="row-between" style={{ marginBottom: 4 }}>
                        <div className="row" style={{ gap: 6 }}>
                          <span className="answer-detail-label" style={{ paddingTop: 0 }}>
                            Câu {sIdx + 1}
                          </span>
                          {sent.isEvidence && <span className="tag good">★ Chứa đáp án</span>}
                          {sent.signpost && <span className="tag warn">Từ nối: {sent.signpost}</span>}
                        </div>
                        <button
                          type="button"
                          className={`tts-btn ${speakingKey === `rs-${q.id}-${sIdx}` ? 'active' : ''}`}
                          onClick={() => onSpeak(`rs-${q.id}-${sIdx}`, stripRuby(sent.ruby))}
                          aria-label={`Nghe đọc câu ${sIdx + 1}`}
                        >
                          {speakingKey === `rs-${q.id}-${sIdx}` ? '■' : '🔊'}
                        </button>
                      </div>
                      <div className="reading-sent-jp">
                        {parseRubySegments(sent.ruby).map((seg, si) =>
                          seg.rt ? (
                            <ruby key={si}>
                              {seg.text}
                              <rt>{seg.rt}</rt>
                            </ruby>
                          ) : (
                            <span key={si}>{seg.text}</span>
                          ),
                        )}
                      </div>
                      <div className="reading-sent-vi">{sent.vi}</div>
                    </div>
                  ))}
                </div>

                <div className="reading-tip-box">
                  <strong>Mẹo bắt nhanh JLPT:</strong> {q.readingMeta.signpostTip}
                </div>

                {q.readingMeta.trapNotes.length > 0 && (
                  <div className="reading-traps">
                    <div className="answer-detail-label" style={{ paddingTop: 0, marginBottom: 4 }}>
                      Vì sao 3 câu kia sai:
                    </div>
                    <ul className="bullet-list" style={{ fontSize: '0.84rem' }}>
                      {q.readingMeta.trapNotes.map((note, ni) => (
                        <li key={ni}>{note}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {quizSession.adaptive?.shiftNote && (
                  <div style={{ marginTop: 6 }}>
                    <span className="tag n2">{quizSession.adaptive.shiftNote}</span>
                  </div>
                )}
              </div>
            );
          }

          const sentenceHira = q.sentenceReading || q.cardDraft.reading;
          const sentenceVi = q.sentenceMeaning || q.cardDraft.exampleMeaning;
          return (
            <div className="example-box quiz-feedback-box">
              <div className="row-between">
                <strong>
                  {ans.selectedIndex === q.correctIndex ? 'Chính xác!' : 'Chưa đúng — đã ghi lại để ôn'}
                </strong>
                <div className="row" style={{ gap: 6 }}>
                  {lastCreditedFront && <span className="tag good">↗ Giãn lịch ôn thẻ</span>}
                  <span className={`tag ${ans.responseMs > getSlowThresholdMs(q.skill) ? 'warn' : 'good'}`}>
                    {(ans.responseMs / 1000).toFixed(1)}s
                    {ans.responseMs > getSlowThresholdMs(q.skill) ? ' · hơi chậm' : ''}
                  </span>
                </div>
              </div>

              <div className="answer-detail-grid">
                {fullSentence && (
                  <div className="answer-detail-row">
                    <span className="answer-detail-label">Câu đầy đủ</span>
                    <div className="row-between" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
                      <span className="quiz-full-sentence">{fullSentence}</span>
                      <div className="row" style={{ gap: 4, flexWrap: 'nowrap', flex: '0 0 auto' }}>
                        <button
                          type="button"
                          className={`tts-btn ${speakingKey === `qf-${q.id}` ? 'active' : ''}`}
                          onClick={() => onSpeak(`qf-${q.id}`, fullSentence)}
                          aria-label="Nghe đọc câu đầy đủ"
                        >
                          {speakingKey === `qf-${q.id}` ? '■' : '🔊'}
                        </button>
                        <button
                          type="button"
                          className={`tts-btn tts-speed-btn ${speechSlow ? 'active' : ''}`}
                          onClick={onToggleSpeechSlow}
                          aria-label={
                            speechSlow
                              ? 'Đang đọc chậm 0.8x, chạm để về tốc độ chuẩn'
                              : 'Đang đọc chuẩn 1x, chạm để đọc chậm 0.8x'
                          }
                          title="Đổi tốc độ đọc tiếng Nhật (0.8x / 1x)"
                        >
                          {speechSlow ? '0.8x' : '1x'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
                {sentenceHira && (
                  <div className="answer-detail-row">
                    <span className="answer-detail-label">Hiragana</span>
                    <span className="quiz-hira">{sentenceHira}</span>
                  </div>
                )}
                {sentenceVi && (
                  <div className="answer-detail-row">
                    <span className="answer-detail-label">Dịch</span>
                    <span>{sentenceVi}</span>
                  </div>
                )}
                {kanjiGloss.length > 0 && (
                  <div className="answer-detail-row">
                    <span className="answer-detail-label">Hán-Việt</span>
                    <div className="kanji-gloss-row">
                      {kanjiGloss.map((k) => (
                        <span key={k.char} className="kanji-gloss-pill">
                          <strong>{k.char}</strong>
                          <span>{primaryHanViet(k.hanViet)}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {q.starMeta && (
                <div className="star-chain-box">
                  <div className="answer-detail-label" style={{ paddingTop: 0, marginBottom: 5 }}>
                    Thứ tự ghép đúng:
                  </div>
                  <div className="star-chain">
                    {q.starMeta.ordered.map((chunk, ci) => (
                      <span
                        key={ci}
                        className="star-chain-step"
                        style={{ animationDelay: `${ci * 55}ms` }}
                      >
                        <span className={`star-chip ${ci === q.starMeta!.starSlot ? 'star-hit' : ''}`}>
                          {ci === q.starMeta!.starSlot ? `★ ${chunk}` : chunk}
                        </span>
                        {ci < 3 && <span className="muted">→</span>}
                      </span>
                    ))}
                  </div>
                  {q.starMeta.chainNotes.length > 0 && (
                    <ul className="bullet-list" style={{ fontSize: '0.84rem', marginTop: 7 }}>
                      {q.starMeta.chainNotes.map((note, ni) => (
                        <li key={ni}>{note}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {q.explanation && <div className="answer-note">{q.explanation}</div>}

              {q.optionTraps && q.optionTraps.length > 0 && (
                <div className="reading-traps">
                  <div className="answer-detail-label" style={{ paddingTop: 0, marginBottom: 4 }}>
                    Vì sao 3 đáp án kia sai:
                  </div>
                  <ul className="bullet-list" style={{ fontSize: '0.84rem' }}>
                    {q.optionTraps.map((note, ni) => (
                      <li key={ni}>{note}</li>
                    ))}
                  </ul>
                </div>
              )}

              {quizSession.adaptive?.shiftNote && (
                <div style={{ marginTop: 6 }}>
                  <span className="tag n2">{quizSession.adaptive.shiftNote}</span>
                </div>
              )}
            </div>
          );
        })()}

      <div className={`row-between ${answered ? 'quiz-sticky-next' : ''}`}>
        <button className="ghost" style={{ minHeight: 44 }} onClick={onPauseExit}>
          Tạm thoát
        </button>
        {answered && (
          <button className="primary" style={{ minHeight: 44 }} onClick={onNextStep}>
            {quizSession.index + 1 < quizSession.targetCount ? 'Câu tiếp theo →' : 'Xem kết quả'}
          </button>
        )}
      </div>
    </div>
  );
});
