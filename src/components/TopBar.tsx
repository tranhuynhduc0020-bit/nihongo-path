import React from 'react';
import type { ThemeMode } from '../theme';

export type AppTab = 'recall' | 'drill' | 'quiz' | 'cards' | 'sync';

interface TopBarProps {
  tab: AppTab;
  totalDue: number;
  drillCount: number;
  activeCardsCount: number;
  reviewedToday: number;
  quizAnsweredToday: number;
  todayTargetDisplay: number;
  streak: number;
  theme: ThemeMode;
  onSwitchTab: (next: 'recall' | 'drill' | 'quiz' | 'cards') => void;
  onToggleTheme: () => void;
}

export const TopBar = React.memo(function TopBar({
  tab,
  totalDue,
  drillCount,
  activeCardsCount,
  reviewedToday,
  quizAnsweredToday,
  todayTargetDisplay,
  streak,
  theme,
  onSwitchTab,
  onToggleTheme,
}: TopBarProps) {
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <div className="brand">
          <span className="brand-mark">道</span>
          <span>Nihongo Path</span>
        </div>

        <nav className="desktop-nav" aria-label="Điều hướng chính">
          <button className={tab === 'recall' ? 'active' : ''} onClick={() => onSwitchTab('recall')}>
            Ôn tập ({totalDue})
          </button>
          {drillCount > 0 && (
            <button
              className={`nav-drill ${tab === 'drill' ? 'active' : ''}`}
              onClick={() => onSwitchTab('drill')}
            >
              Câu sai ({drillCount})
            </button>
          )}
          <button className={tab === 'quiz' ? 'active' : ''} onClick={() => onSwitchTab('quiz')}>
            Luyện đề
          </button>
          <button
            className={tab === 'cards' || tab === 'sync' ? 'active' : ''}
            onClick={() => onSwitchTab('cards')}
          >
            Kho thẻ ({activeCardsCount})
          </button>
        </nav>

        <div className="row" style={{ gap: 8 }}>
          <div className="meta-inline">
            {reviewedToday === 0 && quizAnsweredToday > 0
              ? `${quizAnsweredToday} câu đề · ${streak} ngày`
              : `${reviewedToday}/${todayTargetDisplay} · ${streak} ngày`}
          </div>
          <button
            type="button"
            className="ghost theme-toggle-btn"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
            title={theme === 'dark' ? 'Giao diện sáng' : 'Giao diện tối'}
          >
            {theme === 'dark' ? '☀️' : '🌙'}
          </button>
        </div>
      </div>
    </header>
  );
});

interface BottomNavProps {
  tab: AppTab;
  totalDue: number;
  drillCount: number;
  activeCardsCount: number;
  quizAnsweredToday: number;
  dailyQuizGoal: number;
  onSwitchTab: (next: 'recall' | 'drill' | 'quiz' | 'cards') => void;
}

export const BottomNav = React.memo(function BottomNav({
  tab,
  totalDue,
  drillCount,
  activeCardsCount,
  quizAnsweredToday,
  dailyQuizGoal,
  onSwitchTab,
}: BottomNavProps) {
  return (
    <nav
      className="bottom-nav"
      aria-label="Điều hướng di động"
      style={{ gridTemplateColumns: `repeat(${drillCount > 0 ? 4 : 3}, 1fr)` }}
    >
      <button className={tab === 'recall' ? 'active' : ''} onClick={() => onSwitchTab('recall')}>
        <span>Ôn tập</span>
        <small>{totalDue}</small>
      </button>
      {drillCount > 0 && (
        <button
          className={`nav-drill ${tab === 'drill' ? 'active' : ''}`}
          onClick={() => onSwitchTab('drill')}
        >
          <span>Câu sai</span>
          <small>{drillCount} thẻ</small>
        </button>
      )}
      <button className={tab === 'quiz' ? 'active' : ''} onClick={() => onSwitchTab('quiz')}>
        <span>Luyện đề</span>
        <small>
          {quizAnsweredToday}/{dailyQuizGoal}
        </small>
      </button>
      <button
        className={tab === 'cards' || tab === 'sync' ? 'active' : ''}
        onClick={() => onSwitchTab('cards')}
      >
        <span>Kho thẻ</span>
        <small>{activeCardsCount} thẻ</small>
      </button>
    </nav>
  );
});
