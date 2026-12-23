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
      message: error?.message || 'Wystąpił nieoczekiwany błąd aplikacji.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Ghost Drive ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      let readable = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string; operationType?: string; path?: string };
        if (parsed && parsed.error) {
          readable = `Błąd uprawnień lub połączenia (${parsed.operationType ?? 'op'} · ${parsed.path ?? ''}): ${parsed.error}`;
        }
      } catch {
        // Keep raw message if not structured JSON
      }

      return (
        <div className="min-h-screen bg-[#0A0B0D] text-[#F4F1EA] flex items-center justify-center p-6">
          <div className="max-w-lg w-full border border-white/10 bg-[#13161B] p-8 space-y-5">
            <p className="text-xs tracking-wider text-[#C6A86B]">Ghost Drive · Ochrona sesji</p>
            <h1 className="text-3xl font-serif-display font-medium text-[#F4F1EA]">
              Wystąpił błąd operacji
            </h1>
            <p className="text-sm text-[#9B9CA3] leading-relaxed break-words">{readable}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="px-5 py-2.5 text-sm font-medium bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] transition-colors cursor-pointer"
            >
              Wróć do aplikacji
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
