import React from 'react';
import { getSlowThresholdMs } from '../weakness';
import type { QuizQuestion } from '../types';
import type { QuizSession } from '../uiHelpers';

interface QuizSummaryCardProps {
  quizSession: QuizSession;
  drillCount: number;
  quizCount: number;
  onPushMissed: (missed: QuizQuestion[]) => void;
  onOpenDrillTab: () => void;
  onStartNextAuto: () => void;
  onBackToProfile: () => void;
}

export const QuizSummaryCard = React.memo(function QuizSummaryCard({
  quizSession,
  drillCount,
  quizCount,
  onPushMissed,
  onOpenDrillTab,
  onStartNextAuto,
  onBackToProfile,
}: QuizSummaryCardProps) {
  const missed = quizSession.questions.filter(
    (q) => quizSession.answers[q.id]?.selectedIndex !== q.correctIndex,
  );
  const correctCount = quizSession.questions.length - missed.length;
  const times = Object.values(quizSession.answers).map((a) => a.responseMs);
  const avgSec =
    times.length > 0
      ? Math.round((times.reduce((s, t) => s + t, 0) / times.length / 1000) * 10) / 10
      : 0;
  const slowCnt = quizSession.questions.filter((q) => {
    const ms = quizSession.answers[q.id]?.responseMs ?? 0;
    return ms > getSlowThresholdMs(q.skill);
  }).length;

  return (
    <div className="card-box stack quiz-active-card">
      <div className="row-between">
        <div>
          <strong style={{ fontSize: '1.12rem' }}>
            {quizSession.title}: {correctCount}/{quizSession.questions.length} đúng
          </strong>
          <div className="muted" style={{ fontSize: '0.88rem' }}>
            Phản xạ trung bình: <strong>{avgSec}s/câu</strong>
            {slowCnt > 0 ? ` · ${slowCnt} câu hơi chậm` : ' · tốc độ đạt chuẩn JLPT'}
          </div>
        </div>
        <span className={`tag ${missed.length === 0 ? 'good' : 'weak'}`}>
          {missed.length === 0 ? 'Vững mảng này' : `${missed.length} câu cần củng cố`}
        </span>
      </div>

      {missed.length > 0 && (
        <div className="stack-sm">
          {missed.map((q) => {
            const chosenIdx = quizSession.answers[q.id]?.selectedIndex;
            return (
              <div key={q.id} className="example-box">
                <div>
                  <strong>
                    {q.cardDraft.front} {q.cardDraft.reading ? `(${q.cardDraft.reading})` : ''}
                  </strong>{' '}
                  <span className="missed-vi-text">— {q.cardDraft.meaning}</span>
                </div>
                {chosenIdx !== undefined && (
                  <div style={{ fontSize: '0.85rem', marginTop: 2 }}>
                    <span style={{ color: 'var(--again)' }}>Bạn chọn: {q.options[chosenIdx]}</span> ·{' '}
                    <span style={{ color: 'var(--good)', fontWeight: 600 }}>
                      Đúng: {q.options[q.correctIndex]}
                    </span>
                  </div>
                )}
                <div className="example-vi">{q.explanation}</div>
              </div>
            );
          })}

          {!quizSession.pushedToCards ? (
            <button className="primary" style={{ minHeight: 44 }} onClick={() => onPushMissed(missed)}>
              Đẩy {missed.length} câu sai sang tab Câu sai (thuộc tự xóa)
            </button>
          ) : (
            <button className="primary" style={{ minHeight: 44 }} onClick={onOpenDrillTab}>
              Mở tab Câu sai ({drillCount} thẻ) → thuộc tự biến mất
            </button>
          )}
        </div>
      )}

      <div className="row">
        <button className={missed.length === 0 ? 'primary' : ''} style={{ minHeight: 44 }} onClick={onStartNextAuto}>
          Làm tiếp {quizCount} câu tự động
        </button>
        <button style={{ minHeight: 44 }} onClick={onBackToProfile}>
          Về hồ sơ năng lực
        </button>
      </div>
    </div>
  );
});
