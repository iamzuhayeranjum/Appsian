import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Application error boundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F5F6F8] text-[#2D283C] flex items-center justify-center p-6 font-['Inter',sans-serif]">
          <div className="max-w-md w-full bg-white rounded-[24px] p-8 border border-black/[0.06] shadow-sm text-center">
            <h1 className="text-[20px] font-semibold text-[#111827]">
              Something went wrong
            </h1>
            <p className="mt-2 text-[14px] text-[#5B5F68] break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 h-[44px] px-5 rounded-[12px] bg-[#0A0A0A] text-white text-[14px] font-medium cursor-pointer hover:opacity-90 transition-opacity"
            >
              Reload page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
