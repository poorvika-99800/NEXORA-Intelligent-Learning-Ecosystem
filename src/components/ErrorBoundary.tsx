import React, { Component, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    if (import.meta.env.DEV) {
      console.error('NEXORA ErrorBoundary caught:', error);
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F4F1E8] dark:bg-[#0E1F1E] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white dark:bg-[#142C2B] border border-[#142C2B]/10 dark:border-[#E3EAE3]/10 rounded-2xl p-8 text-center">
            <AlertTriangle className="w-10 h-10 text-[#D9A85B] mx-auto mb-4" />
            <h1 className="font-display text-xl font-bold text-[#142C2B] dark:text-[#F4F1E8] mb-2">
              Something went wrong
            </h1>
            <p className="text-sm text-[#263A35]/75 dark:text-[#E3EAE3]/75 mb-6 break-words">
              {import.meta.env.DEV
                ? this.state.message
                : 'An unexpected error occurred. Please return to Overview and try again.'}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.href = '/';
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#287C68] text-white text-sm font-medium hover:bg-[#206655] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Return to Overview
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
