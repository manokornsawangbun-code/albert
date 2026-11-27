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
      message: error.message || 'เกิดข้อผิดพลาดในการเชื่อมต่อข้อมูล',
    };
  }

  render() {
    if (this.state.hasError) {
      let friendlyMessage = 'ระบบพบข้อผิดพลาดในการประมวลผลข้อมูล';
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.error) {
          friendlyMessage = parsed.error.includes('Missing or insufficient permissions')
            ? 'ไม่มีสิทธิ์เข้าถึงข้อมูลในส่วนนี้ กรุณาตรวจสอบการเข้าสู่ระบบด้วย Gmail ของคุณ'
            : parsed.error;
        }
      } catch {
        friendlyMessage = this.state.message;
      }

      return (
        <div className="min-h-screen bg-[#FAFAF8] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-stone-200 rounded-xl p-8 space-y-4">
            <p className="text-xs font-medium tracking-wide text-[#8C6D46]">
              Mod-Property
            </p>
            <h1 className="text-2xl font-semibold text-zinc-900">
              ไม่สามารถโหลดข้อมูลได้ในขณะนี้
            </h1>
            <p className="text-sm text-zinc-600 leading-relaxed">
              {friendlyMessage}
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-5 py-2.5 bg-[#1B4332] text-white text-sm font-medium rounded-lg hover:bg-[#143326] transition-colors cursor-pointer"
              >
                โหลดหน้าเว็บใหม่อีกครั้ง
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
