import { Capacitor } from '@capacitor/core';
import { Component, StrictMode, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import App from './App';
import { saveQuizSessionDraft } from './sync';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Đã xảy ra lỗi hiển thị không mong muốn.',
    };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Keep fallback resilient without throwing inside error handler.
  }

  handleReload = () => {
    void saveQuizSessionDraft(null).finally(() => {
      window.location.reload();
    });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="app-shell" style={{ justifyContent: 'center', padding: 20 }}>
          <div className="card-box stack" style={{ maxWidth: 440, margin: '0 auto', textAlign: 'center' }}>
            <strong style={{ fontSize: '1.08rem' }}>Ứng dụng vừa gặp sự cố hiển thị</strong>
            <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
              Dữ liệu học tập của bạn vẫn an toàn trong bộ nhớ máy. Hãy bấm tải lại để tiếp tục.
            </p>
            {this.state.message && (
              <code style={{ fontSize: '0.78rem', opacity: 0.75, wordBreak: 'break-word' }}>
                {this.state.message}
              </code>
            )}
            <button type="button" className="primary" onClick={this.handleReload} style={{ minHeight: 44 }}>
              Tải lại ứng dụng
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);

// Register offline Service Worker only on Web/iOS PWA (never inside native Capacitor APK)
if (!Capacitor.isNativePlatform() && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
