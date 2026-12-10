import React, { useEffect, useState } from 'react';
import {
  areAllCompoundsRevealed,
  toggleAllCompounds,
  toggleCompoundReveal,
} from '../compoundRecall';
import type { KanjiBreakdownItem, RelatedCompound } from '../kanjiHv';
import { levelTagClass } from '../uiHelpers';

interface KanjiCompoundPanelProps {
  kanjiInfo: KanjiBreakdownItem;
  compounds: RelatedCompound[];
  loading: boolean;
  speakingKey: string | null;
  onSpeak: (key: string, text: string) => void;
  onEnrollCompound: (comp: RelatedCompound) => void;
  onClose: () => void;
}

export const KanjiCompoundPanel = React.memo(function KanjiCompoundPanel({
  kanjiInfo,
  compounds,
  loading,
  speakingKey,
  onSpeak,
  onEnrollCompound,
  onClose,
}: KanjiCompoundPanelProps) {
  // Default hidden so learner actively recalls each companion Kanji compound before revealing full details.
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setRevealedIds(new Set());
  }, [kanjiInfo.char]);

  const compoundIds = compounds.map((c) => c.id);
  const allShown = areAllCompoundsRevealed(revealedIds, compoundIds);

  return (
    <div className="compound-panel">
      <div className="row-between" style={{ gap: 6 }}>
        <div style={{ fontSize: '0.86rem', flex: '1 1 160px' }}>
          <strong>
            {kanjiInfo.char} ({kanjiInfo.hanViet.toUpperCase()})
          </strong>
          {kanjiInfo.on && <span className="muted"> · On: {kanjiInfo.on}</span>}
          {kanjiInfo.kun && <span className="muted"> · Kun: {kanjiInfo.kun}</span>}
        </div>
        <div className="row" style={{ gap: 4, flex: '0 0 auto' }}>
          {!loading && compounds.length > 0 && (
            <button
              type="button"
              className="ghost compound-toggle-all"
              onClick={() => setRevealedIds((prev) => toggleAllCompounds(prev, compoundIds))}
            >
              {allShown ? 'Ẩn tất cả' : 'Hiện tất cả'}
            </button>
          )}
          <button
            type="button"
            className="ghost"
            onClick={onClose}
            aria-label="Đóng bảng từ ghép"
            style={{ padding: '4px 8px', minHeight: 44, minWidth: 44 }}
          >
            ✕
          </button>
        </div>
      </div>

      {loading ? (
        <div className="muted" style={{ fontSize: '0.84rem' }}>
          Đang tìm từ ghép cùng chữ {kanjiInfo.char}...
        </div>
      ) : compounds.length > 0 ? (
        <div className="stack-sm">
          {compounds.map((comp) => {
            const isOpen = revealedIds.has(comp.id);
            const speakId = `comp-${comp.id}`;
            return (
              <div key={comp.id} className={`compound-item ${isOpen ? 'expanded' : ''}`}>
                <div className="compound-item-main">
                  <button
                    type="button"
                    className="compound-word-trigger"
                    onClick={() => setRevealedIds((prev) => toggleCompoundReveal(prev, comp.id))}
                    aria-expanded={isOpen}
                  >
                    <span className={`tag ${levelTagClass(comp.level)}`}>{comp.level}</span>
                    <strong className="compound-front">{comp.front}</strong>
                    {isOpen && comp.reading && <span className="muted">({comp.reading})</span>}
                    {isOpen && comp.hvCompound && (
                      <span className="compound-hv">· {comp.hvCompound}</span>
                    )}
                  </button>

                  {isOpen && (
                    <div className="compound-detail">
                      <div className="compound-meaning">{comp.meaning}</div>
                      {comp.exampleJa && (
                        <div className="compound-example">
                          <div style={{ fontFamily: 'var(--jp-font)' }}>{comp.exampleJa}</div>
                          {comp.exampleReading && (
                            <div className="quiz-hira" style={{ fontSize: '0.82rem', marginTop: 2 }}>
                              {comp.exampleReading}
                            </div>
                          )}
                          {comp.exampleVi && <div className="muted">{comp.exampleVi}</div>}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="compound-item-actions">
                  {isOpen && (
                    <button
                      type="button"
                      className={`tts-btn ${speakingKey === speakId ? 'active' : ''}`}
                      onClick={() => onSpeak(speakId, comp.front)}
                      aria-label={`Nghe đọc ${comp.front}`}
                    >
                      {speakingKey === speakId ? '■' : '🔊'}
                    </button>
                  )}
                  <button
                    type="button"
                    className={`compound-reveal-btn ${isOpen ? 'ghost' : ''}`}
                    onClick={() => setRevealedIds((prev) => toggleCompoundReveal(prev, comp.id))}
                  >
                    {isOpen ? 'Ẩn' : 'Hiện thêm'}
                  </button>
                  {comp.inDeck ? (
                    <span className="tag good">Đã có</span>
                  ) : (
                    <button
                      type="button"
                      className="primary compound-enroll-btn"
                      onClick={() => onEnrollCompound(comp)}
                    >
                      + Học
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="muted" style={{ fontSize: '0.84rem' }}>
          Không có thêm từ ghép nào khác cho chữ {kanjiInfo.char}.
        </div>
      )}
    </div>
  );
});
