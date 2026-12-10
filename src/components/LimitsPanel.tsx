import React from 'react';
import type { RetentionPreset } from '../types';

const WEEKDAY_OPTIONS: Array<{ day: number; label: string }> = [
  { day: 1, label: 'T2' },
  { day: 2, label: 'T3' },
  { day: 3, label: 'T4' },
  { day: 4, label: 'T5' },
  { day: 5, label: 'T6' },
  { day: 6, label: 'T7' },
  { day: 0, label: 'CN' },
];

interface LimitsPanelProps {
  reviewedToday: number;
  newReviewedToday: number;
  newCardsPerDay: number;
  maxReviewsSetting: number;
  retentionPreset: RetentionPreset;
  restDays: number[];
  smartThrottleEnabled: boolean;
  onUpdateLimits: (patch: {
    newCardsPerDay?: number;
    maxReviewsPerDay?: number;
    retentionPreset?: RetentionPreset;
    smartThrottleEnabled?: boolean;
  }) => void;
  onToggleRestDay: (day: number) => void;
  onClose: () => void;
}

export const LimitsPanel = React.memo(function LimitsPanel({
  reviewedToday,
  newReviewedToday,
  newCardsPerDay,
  maxReviewsSetting,
  retentionPreset,
  restDays,
  smartThrottleEnabled,
  onUpdateLimits,
  onToggleRestDay,
  onClose,
}: LimitsPanelProps) {
  const estReviews = Math.round(
    newCardsPerDay * (retentionPreset === 'light' ? 5.5 : retentionPreset === 'strict' ? 8 : 6.5),
  );

  return (
    <div className="limits-strip">
      <div className="row-between">
        <strong style={{ fontSize: '0.86rem' }}>Giới hạn ôn tập thẻ mỗi ngày</strong>
        <span className="muted" style={{ fontSize: '0.8rem' }}>
          Hôm nay: {reviewedToday} lượt · {newReviewedToday}/{newCardsPerDay} thẻ mới
        </span>
      </div>
      <div className="form-grid two">
        <div className="field">
          <label>Thẻ mới tối đa / ngày (0–200)</label>
          <input
            type="number"
            min={0}
            max={200}
            value={newCardsPerDay}
            onChange={(e) => {
              const parsed = Number(e.target.value);
              const val = Number.isFinite(parsed) ? Math.max(0, Math.min(200, Math.round(parsed))) : 0;
              onUpdateLimits({ newCardsPerDay: val });
            }}
          />
          <div className="preset-row">
            {[5, 10, 20, 30, 50].map((n) => (
              <button
                key={n}
                type="button"
                className={`preset-btn ${newCardsPerDay === n ? 'active' : ''}`}
                onClick={() => onUpdateLimits({ newCardsPerDay: n })}
              >
                {n}
              </button>
            ))}
          </div>
          <small className="muted" style={{ display: 'block', marginTop: 4, fontSize: '0.75rem' }}>
            Dự kiến sau 1 tháng: ≈ {estReviews} thẻ ôn/ngày
          </small>
        </div>
        <div className="field">
          <label>Giới hạn tổng lượt ôn / ngày (0 = không chặn)</label>
          <input
            type="number"
            min={0}
            max={500}
            value={maxReviewsSetting}
            onChange={(e) => {
              const parsed = Number(e.target.value);
              const val = Number.isFinite(parsed) ? Math.max(0, Math.min(500, Math.round(parsed))) : 0;
              onUpdateLimits({ maxReviewsPerDay: val });
            }}
          />
          <div className="preset-row">
            {[
              { label: 'Không giới hạn', value: 0 },
              { label: '20', value: 20 },
              { label: '30', value: 30 },
              { label: '50', value: 50 },
              { label: '100', value: 100 },
            ].map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`preset-btn ${maxReviewsSetting === opt.value ? 'active' : ''}`}
                onClick={() => onUpdateLimits({ maxReviewsPerDay: opt.value })}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="field">
        <label>Độ dày lịch ôn (giảm ngộp dài hạn)</label>
        <div className="preset-row" style={{ marginTop: 2 }}>
          {(
            [
              { value: 'light' as const, label: 'Nhẹ 85% (ít ngộp nhất)' },
              { value: 'balanced' as const, label: 'Cân bằng 87% (khuyên dùng)' },
              { value: 'strict' as const, label: 'Chặt 90% (ôn dày)' },
            ]
          ).map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`preset-btn ${retentionPreset === opt.value ? 'active' : ''}`}
              onClick={() => onUpdateLimits({ retentionPreset: opt.value })}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <label>Ngày nghỉ không mất chuỗi (tự né khi chia bớt thẻ tồn)</label>
        <div className="preset-row" style={{ marginTop: 2 }}>
          {WEEKDAY_OPTIONS.map((opt) => {
            const isRest = restDays.includes(opt.day);
            return (
              <button
                key={opt.day}
                type="button"
                aria-pressed={isRest}
                className={`preset-btn ${isRest ? 'active' : ''}`}
                onClick={() => onToggleRestDay(opt.day)}
              >
                {isRest ? `✓ ${opt.label}` : opt.label}
              </button>
            );
          })}
        </div>
      </div>
      <div className="row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
        <button
          type="button"
          className={`preset-btn ${smartThrottleEnabled ? 'active' : ''}`}
          onClick={() => onUpdateLimits({ smartThrottleEnabled: !smartThrottleEnabled })}
        >
          {smartThrottleEnabled ? '✓ Tự phanh thẻ mới khi tồn ≥25: Bật' : '☐ Tự phanh thẻ mới (cày nặng): Tắt'}
        </button>
        <button className="ghost" onClick={onClose} style={{ fontSize: '0.82rem', minHeight: 44 }}>
          Thu gọn
        </button>
      </div>
    </div>
  );
});
