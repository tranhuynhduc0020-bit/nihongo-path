import React, { useMemo } from 'react';
import { toHiragana } from 'wanakana';
import { GRAMMAR_PACK_TOTAL, SYNONYM_PACK_TOTAL } from '../quizBankLoader';
import { JLPT_PACKS, TOTAL_PACK_WORDS, type PackLevel } from '../vocabPacks';
import { isLeechCard, isStableMastered } from '../weakness';
import type { CardKind, JlptLevel, StudyCard } from '../types';
import { levelTagClass, type CardFormState } from '../uiHelpers';

interface CardsViewProps {
  mode: 'cards' | 'sync';
  activeCards: StudyCard[];
  filteredCards: StudyCard[];
  visibleCards: StudyCard[];
  visibleCardCount: number;
  pageSize: number;
  showPackDrawer: boolean;
  packBusy: PackLevel | null;
  synonymBusy: boolean;
  grammarBusy: boolean;
  showCardForm: boolean;
  editingCardId: string | null;
  cardForm: CardFormState;
  formKanjiHv: string;
  cardSearch: string;
  cardFilterLevel: JlptLevel | 'ALL';
  newCardsPerDay: number;
  maxReviewsSetting: number;
  newReviewedToday: number;
  csvInputRef: React.RefObject<HTMLInputElement | null>;
  mergeInputRef: React.RefObject<HTMLInputElement | null>;
  replaceInputRef: React.RefObject<HTMLInputElement | null>;
  onTogglePackDrawer: () => void;
  onClosePackDrawer: () => void;
  onSwitchToSync: () => void;
  onSwitchToCards: () => void;
  onOpenNewCardForm: () => void;
  onOpenEditCardForm: (card: StudyCard) => void;
  onDeleteCard: (id: string) => void;
  onSaveCard: () => void;
  onCloseCardForm: () => void;
  onUpdateCardForm: React.Dispatch<React.SetStateAction<CardFormState>>;
  onEnrollPack: (level: PackLevel, count: number) => void;
  onEnrollSynonyms: (count: number) => void;
  onEnrollGrammar: (count: number) => void;
  onCsvImport: (file: File | undefined) => void;
  onCardSearchChange: (value: string) => void;
  onCardFilterLevelChange: (value: JlptLevel | 'ALL') => void;
  onLoadMoreCards: () => void;
  onExportJson: () => void;
  onImportJson: (file: File | undefined, mode: 'merge' | 'replace') => void;
  onUpdateLimits: (patch: { newCardsPerDay?: number; maxReviewsPerDay?: number }) => void;
}

export const CardsView = React.memo(function CardsView(props: CardsViewProps) {
  const { enrolledSynCount, enrolledGramCount, ownedByLevel } = useMemo(() => {
    let syn = 0;
    let gram = 0;
    const byLevel: Partial<Record<PackLevel, number>> = {};
    for (const c of props.activeCards) {
      if (c.id.startsWith('card-syn-')) syn += 1;
      if (c.id.startsWith('card-gram-')) gram += 1;
      if (
        c.level === 'N5' ||
        c.level === 'N4' ||
        c.level === 'N3' ||
        c.level === 'N2' ||
        c.level === 'N1'
      ) {
        byLevel[c.level] = (byLevel[c.level] ?? 0) + 1;
      }
    }
    return { enrolledSynCount: syn, enrolledGramCount: gram, ownedByLevel: byLevel };
  }, [props.activeCards]);

  if (props.mode === 'sync') {
    return (
      <section className="stack">
        <div className="card-box stack-sm">
          <div className="row-between">
            <strong>Sao lưu & Chuyển máy (Android / iPhone) (.json)</strong>
            <button
              className="ghost"
              onClick={props.onSwitchToCards}
              style={{ fontSize: '0.82rem', minHeight: 44 }}
            >
              ← Về Kho thẻ
            </button>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: '0.86rem' }}>
            Xuất file <code>.json</code> để sao lưu dữ liệu học, lịch FSRS và Hộp câu sai phòng khi đổi máy hoặc chuyển giữa Android và iPhone.
          </p>
          <div className="row">
            <button className="primary" onClick={props.onExportJson}>
              Xuất file (.json)
            </button>
            <button onClick={() => props.mergeInputRef.current?.click()}>Nhập file (Gộp thông minh)</button>
            <button className="danger" onClick={() => props.replaceInputRef.current?.click()}>
              Ghi đè toàn bộ
            </button>
          </div>
          <input
            ref={props.mergeInputRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              props.onImportJson(e.target.files?.[0], 'merge');
              e.target.value = '';
            }}
          />
          <input
            ref={props.replaceInputRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              props.onImportJson(e.target.files?.[0], 'replace');
              e.target.value = '';
            }}
          />
        </div>

        <div className="card-box stack-sm">
          <strong>Định mức ôn tập mỗi ngày (chuẩn Anki)</strong>
          <div className="form-grid two">
            <div className="field">
              <label>Thẻ mới tối đa / ngày (0–200)</label>
              <input
                type="number"
                min={0}
                max={200}
                value={props.newCardsPerDay}
                onChange={(e) => {
                  const parsed = Number(e.target.value);
                  const val = Number.isFinite(parsed) ? Math.max(0, Math.min(200, Math.round(parsed))) : 0;
                  props.onUpdateLimits({ newCardsPerDay: val });
                }}
              />
            </div>
            <div className="field">
              <label>Giới hạn tổng lượt ôn / ngày (0 = không giới hạn)</label>
              <input
                type="number"
                min={0}
                max={500}
                value={props.maxReviewsSetting}
                onChange={(e) => {
                  const parsed = Number(e.target.value);
                  const val = Number.isFinite(parsed) ? Math.max(0, Math.min(500, Math.round(parsed))) : 0;
                  props.onUpdateLimits({ maxReviewsPerDay: val });
                }}
              />
            </div>
          </div>
          <div className="muted" style={{ fontSize: '0.84rem' }}>
            Hôm nay đã học {props.newReviewedToday}/{props.newCardsPerDay} thẻ mới · Tổng Kho thẻ hiện tại:{' '}
            {props.activeCards.length} thẻ (chưa tính {TOTAL_PACK_WORDS.toLocaleString('vi-VN')} từ trong gói JLPT offline).
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="stack">
      <div className="row-between">
        <strong style={{ fontSize: '1.05rem' }}>Kho thẻ Flashcard ({props.activeCards.length} thẻ)</strong>
        <div className="row">
          <button
            className={props.showPackDrawer ? 'primary' : ''}
            onClick={props.onTogglePackDrawer}
          >
            Kho {TOTAL_PACK_WORDS.toLocaleString('vi-VN')} từ JLPT
          </button>
          <button onClick={() => props.csvInputRef.current?.click()}>Nhập Excel (.csv)</button>
          <button onClick={props.onSwitchToSync}>Sao lưu JSON</button>
          <button className="primary" onClick={props.onOpenNewCardForm}>
            + Thêm thẻ
          </button>
          <input
            ref={props.csvInputRef}
            type="file"
            accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values"
            hidden
            onChange={(e) => {
              props.onCsvImport(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {props.showPackDrawer && (
        <div className="card-box stack-sm">
          <div className="row-between pack-drawer-header">
            <div>
              <strong>Kho từ vựng chuẩn JLPT N5–N1 ({TOTAL_PACK_WORDS.toLocaleString('vi-VN')} từ offline)</strong>
              <div className="muted" style={{ fontSize: '0.84rem' }}>
                Có sẵn nghĩa tiếng Việt, Hán-Việt và câu ví dụ. Nạp từng đợt +20/+50 từ để giữ bộ nhớ nhẹ.
              </div>
            </div>
            <button className="ghost" onClick={props.onClosePackDrawer} style={{ minHeight: 44 }}>
              Đóng
            </button>
          </div>

          <div className="stack-sm">
            {JLPT_PACKS.map((p) => {
              const owned = ownedByLevel[p.level] ?? 0;
              const busy = props.packBusy === p.level;
              return (
                <div key={p.level} className="confusion-row">
                  <div className="row">
                    <span className={`tag ${levelTagClass(p.level)}`}>{p.level}</span>
                    <span>
                      Đã có <strong>{owned}</strong> / {p.count.toLocaleString('vi-VN')} từ
                    </span>
                  </div>
                  <div className="row">
                    <button
                      disabled={props.packBusy !== null}
                      onClick={() => props.onEnrollPack(p.level, 20)}
                      style={{ padding: '5px 10px', fontSize: '0.84rem', minHeight: 44 }}
                    >
                      {busy ? 'Đang nạp...' : '+20 thẻ'}
                    </button>
                    <button
                      className="primary"
                      disabled={props.packBusy !== null}
                      onClick={() => props.onEnrollPack(p.level, 50)}
                      style={{ padding: '5px 10px', fontSize: '0.84rem', minHeight: 44 }}
                    >
                      +50 thẻ
                    </button>
                  </div>
                </div>
              );
            })}

            <div className="confusion-row">
              <div className="row">
                <span className="tag n2">Đồng nghĩa</span>
                <span>
                  <strong>{enrolledSynCount}</strong> / {SYNONYM_PACK_TOTAL} cặp 言い換え N5–N1
                </span>
              </div>
              <div className="row">
                <button
                  disabled={props.synonymBusy}
                  onClick={() => props.onEnrollSynonyms(25)}
                  style={{ padding: '5px 10px', fontSize: '0.84rem', minHeight: 44 }}
                >
                  {props.synonymBusy ? 'Đang nạp...' : '+25 cặp'}
                </button>
                <button
                  className="primary"
                  disabled={props.synonymBusy}
                  onClick={() => props.onEnrollSynonyms(50)}
                  style={{ padding: '5px 10px', fontSize: '0.84rem', minHeight: 44 }}
                >
                  +50 cặp
                </button>
              </div>
            </div>

            <div className="confusion-row">
              <div className="row">
                <span className="tag n3">Ngữ pháp</span>
                <span>
                  <strong>{enrolledGramCount}</strong> / {GRAMMAR_PACK_TOTAL} mẫu N5–N1
                </span>
              </div>
              <div className="row">
                <button
                  disabled={props.grammarBusy || enrolledGramCount >= GRAMMAR_PACK_TOTAL}
                  onClick={() => props.onEnrollGrammar(20)}
                  style={{ padding: '5px 10px', fontSize: '0.84rem', minHeight: 44 }}
                >
                  {props.grammarBusy ? 'Đang nạp...' : '+20 mẫu'}
                </button>
                <button
                  className="primary"
                  disabled={props.grammarBusy || enrolledGramCount >= GRAMMAR_PACK_TOTAL}
                  onClick={() => props.onEnrollGrammar(40)}
                  style={{ padding: '5px 10px', fontSize: '0.84rem', minHeight: 44 }}
                >
                  +40 mẫu
                </button>
              </div>
            </div>
          </div>

          <div className="muted" style={{ fontSize: '0.78rem' }}>
            Nguồn dữ liệu mở: JMdict / EDRDG & danh sách JLPT (CC BY-SA 4.0), câu ví dụ Tatoeba (CC BY 2.0 FR).
          </div>
        </div>
      )}

      {props.showCardForm && (
        <div className="card-box stack-sm">
          <strong>{props.editingCardId ? 'Sửa thẻ' : 'Thêm thẻ tiếng Nhật'}</strong>
          <div className="form-grid two">
            <div>
              <input
                placeholder="Từ vựng / Kanji / Ngữ pháp *"
                value={props.cardForm.front}
                onChange={(e) => props.onUpdateCardForm({ ...props.cardForm, front: e.target.value })}
              />
              {props.formKanjiHv && (
                <div className="muted" style={{ fontSize: '0.8rem', marginTop: 4 }}>
                  Hán-Việt gợi ý: <strong style={{ color: 'var(--accent)' }}>{props.formKanjiHv}</strong>
                </div>
              )}
            </div>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input
                placeholder="Cách đọc (gõ romaji rồi bấm あ)"
                value={props.cardForm.reading}
                onChange={(e) => props.onUpdateCardForm({ ...props.cardForm, reading: e.target.value })}
              />
              <button
                type="button"
                onClick={() => props.onUpdateCardForm((f) => ({ ...f, reading: toHiragana(f.reading) }))}
                title="Chuyển Romaji sang Hiragana"
                style={{ flex: '0 0 auto', minHeight: 44, minWidth: 44 }}
              >
                あ
              </button>
            </div>
          </div>
          <input
            placeholder="Nghĩa tiếng Việt *"
            value={props.cardForm.meaning}
            onChange={(e) => props.onUpdateCardForm({ ...props.cardForm, meaning: e.target.value })}
          />
          <div className="form-grid two">
            <input
              placeholder="Câu ví dụ tiếng Nhật"
              value={props.cardForm.example}
              onChange={(e) => props.onUpdateCardForm({ ...props.cardForm, example: e.target.value })}
            />
            <input
              placeholder="Dịch câu ví dụ"
              value={props.cardForm.exampleMeaning}
              onChange={(e) => props.onUpdateCardForm({ ...props.cardForm, exampleMeaning: e.target.value })}
            />
          </div>
          <div className="form-grid two">
            <select
              value={props.cardForm.level}
              onChange={(e) => props.onUpdateCardForm({ ...props.cardForm, level: e.target.value as JlptLevel })}
            >
              <option value="N5">N5</option>
              <option value="N4">N4</option>
              <option value="N3">N3</option>
              <option value="N2">N2</option>
              <option value="N1">N1</option>
              <option value="Khác">Khác</option>
            </select>
            <select
              value={props.cardForm.kind}
              onChange={(e) => props.onUpdateCardForm({ ...props.cardForm, kind: e.target.value as CardKind })}
            >
              <option value="Từ vựng">Từ vựng</option>
              <option value="Kanji">Kanji</option>
              <option value="Ngữ pháp">Ngữ pháp</option>
            </select>
          </div>
          <input
            placeholder="Ghi chú ngắn (tùy chọn)"
            value={props.cardForm.notes}
            onChange={(e) => props.onUpdateCardForm({ ...props.cardForm, notes: e.target.value })}
          />
          <div className="row">
            <button className="primary" onClick={props.onSaveCard}>
              Lưu thẻ
            </button>
            <button onClick={props.onCloseCardForm}>Đóng</button>
          </div>
        </div>
      )}

      <div className="form-grid two">
        <input
          placeholder="Tìm từ, cách đọc, nghĩa..."
          value={props.cardSearch}
          onChange={(e) => props.onCardSearchChange(e.target.value)}
        />
        <select
          value={props.cardFilterLevel}
          onChange={(e) => props.onCardFilterLevelChange(e.target.value as JlptLevel | 'ALL')}
        >
          <option value="ALL">Mọi cấp độ (N5–N1)</option>
          <option value="N5">N5</option>
          <option value="N4">N4</option>
          <option value="N3">N3</option>
          <option value="N2">N2</option>
          <option value="N1">N1</option>
          <option value="Khác">Khác</option>
        </select>
      </div>

      <div className="stack-sm">
        {props.visibleCards.map((c) => (
          <div key={c.id} className="card-list-row">
            <div className="row-between">
              <div>
                <div className="row">
                  <strong style={{ fontFamily: 'var(--jp-font)', fontSize: '1.08rem' }}>{c.front}</strong>
                  {c.reading && c.reading.trim() !== c.front.trim() && (
                    <span className="muted">({c.reading})</span>
                  )}
                  <span className={`tag ${levelTagClass(c.level)}`}>{c.level}</span>
                  {isLeechCard(c) ? (
                    <span className="tag weak">Cứng đầu</span>
                  ) : isStableMastered(c) ? (
                    <span className="tag good">Vững · {Math.round(c.fsrs.stability)} ngày</span>
                  ) : null}
                </div>
                <div style={{ marginTop: 2, fontSize: '0.93rem' }}>{c.meaning}</div>
              </div>
              <div className="row">
                <button className="ghost" onClick={() => props.onOpenEditCardForm(c)} style={{ minHeight: 44 }}>
                  Sửa
                </button>
                <button className="ghost" onClick={() => props.onDeleteCard(c.id)} style={{ minHeight: 44 }}>
                  Xóa
                </button>
              </div>
            </div>
          </div>
        ))}
        {props.filteredCards.length > props.visibleCardCount && (
          <button
            type="button"
            style={{ width: '100%', padding: '10px 14px', fontWeight: 600, minHeight: 44 }}
            onClick={props.onLoadMoreCards}
          >
            Xem thêm {Math.min(props.pageSize, props.filteredCards.length - props.visibleCardCount)} thẻ (đang hiện{' '}
            {props.visibleCards.length}/{props.filteredCards.length})
          </button>
        )}
        {props.filteredCards.length === 0 && (
          <div className="card-box muted" style={{ textAlign: 'center' }}>
            Chưa có thẻ phù hợp.
          </div>
        )}
      </div>
    </section>
  );
});
