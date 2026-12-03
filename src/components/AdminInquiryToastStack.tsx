import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BellRing,
  Calendar,
  Phone,
  User,
  X,
} from 'lucide-react';
import type { PropertyListing, ViewingInquiry } from '../types/property';

const TOAST_AUTO_DISMISS_MS = 12000;

interface AdminInquiryToastStackProps {
  toasts: ViewingInquiry[];
  properties: PropertyListing[];
  onViewInquiry: (inquiry: ViewingInquiry) => void;
  onDismiss: (inquiryId: string) => void;
  onDismissAll: () => void;
}

function playSubtleNotificationChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [880, 1174.66]; // Soft A5 -> D6 chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);

      gain.gain.setValueAtTime(0.0001, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.06, now + idx * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.32);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.34);
    });

    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 800);
  } catch {
    // Ignore autoplay / audio context restrictions gracefully
  }
}

interface ToastCardProps {
  inquiry: ViewingInquiry;
  productCode?: string;
  onView: () => void;
  onDismiss: () => void;
}

function AdminInquiryToastCard({
  inquiry,
  productCode,
  onView,
  onDismiss,
}: ToastCardProps) {
  const [paused, setPaused] = useState(false);
  const [remainingMs, setRemainingMs] = useState(TOAST_AUTO_DISMISS_MS);
  const lastTickRef = useRef<number>(Date.now());

  useEffect(() => {
    if (paused) return;
    lastTickRef.current = Date.now();
    const interval = window.setInterval(() => {
      const now = Date.now();
      const delta = now - lastTickRef.current;
      lastTickRef.current = now;
      setRemainingMs((prev) => {
        const next = prev - delta;
        if (next <= 0) {
          window.clearInterval(interval);
          return 0;
        }
        return next;
      });
    }, 100);

    return () => window.clearInterval(interval);
  }, [paused]);

  useEffect(() => {
    if (remainingMs <= 0) {
      onDismiss();
    }
  }, [remainingMs, onDismiss]);

  const progressPct = Math.max(0, Math.min(100, (remainingMs / TOAST_AUTO_DISMISS_MS) * 100));

  return (
    <div
      role="status"
      aria-live="polite"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className="pointer-events-auto relative overflow-hidden rounded-2xl bg-[#F4FBFA]/95 backdrop-blur-2xl backdrop-saturate-180 border border-[#1B4332]/22 shadow-[0_22px_52px_-16px_rgba(11,58,66,0.36),inset_0_1px_0_rgba(255,255,255,0.95)] p-4 space-y-3 transition-all duration-200"
    >
      {/* Top Row: Alert Header + Dismiss */}
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-8 h-8 rounded-xl bg-[#1B4332] text-white flex items-center justify-center shrink-0 shadow-[0_6px_14px_-4px_rgba(27,67,50,0.55)]">
            <BellRing className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
              <p className="text-xs font-semibold text-[#1B4332] truncate">
                มีคำขอนัดชมโครงการใหม่!
              </p>
            </div>
            <p className="text-[11px] text-zinc-500">แจ้งเตือนผู้ดูแลระบบแบบเรียลไทม์</p>
          </div>
        </div>

        <button
          type="button"
          aria-label="ปิดการแจ้งเตือนนี้"
          onClick={onDismiss}
          className="p-1 text-zinc-500 hover:text-zinc-900 hover:bg-white/80 rounded-lg transition-colors cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Property & Customer Summary */}
      <div className="bg-white/75 border border-white/90 rounded-xl p-3 space-y-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {productCode && (
            <span className="font-mono text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[#1B4332] text-[#F2FBF8] shrink-0">
              {productCode}
            </span>
          )}
          <p className="text-xs font-semibold text-zinc-900 truncate">
            {inquiry.propertyTitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-700">
          <span className="inline-flex items-center gap-1 font-medium text-zinc-900">
            <User className="w-3 h-3 text-[#1B4332]" />
            <span className="truncate max-w-[140px]">{inquiry.buyerName}</span>
          </span>
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Phone className="w-3 h-3 text-zinc-500" />
            <span>{inquiry.buyerPhone}</span>
          </span>
          <span className="inline-flex items-center gap-1 text-[#8C6D46] font-medium">
            <Calendar className="w-3 h-3" />
            <span>{inquiry.preferredDate}</span>
          </span>
        </div>

        {inquiry.message && (
          <p className="text-[11px] text-zinc-600 line-clamp-2 leading-relaxed border-t border-stone-200/70 pt-1.5">
            &ldquo;{inquiry.message}&rdquo;
          </p>
        )}
      </div>

      {/* Actions */}
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onDismiss}
          className="px-3 py-1.5 text-xs font-medium text-zinc-700 hover:text-zinc-900 bg-white/70 hover:bg-white border border-stone-200/80 rounded-xl transition-colors cursor-pointer"
        >
          ปิด
        </button>
        <button
          type="button"
          onClick={onView}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#1B4332] hover:bg-[#143326] rounded-xl shadow-sm transition-colors cursor-pointer"
        >
          <span>ดูคำขอนัดชมทันที</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Auto-dismiss Progress Bar */}
      <div className="absolute inset-x-0 bottom-0 h-1 bg-[#1B4332]/10">
        <div
          className="h-full bg-gradient-to-r from-[#1B4332] to-teal-500 transition-[width] duration-100 ease-linear"
          style={{ width: `${progressPct}%` }}
        />
      </div>
    </div>
  );
}

export function AdminInquiryToastStack({
  toasts,
  properties,
  onViewInquiry,
  onDismiss,
  onDismissAll,
}: AdminInquiryToastStackProps) {
  const chimedIdsRef = useRef<Set<string>>(new Set());

  const propertyCodeById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of properties) {
      if (p.productCode?.trim()) {
        map.set(p.id, p.productCode.trim());
      }
    }
    return map;
  }, [properties]);

  useEffect(() => {
    let hasNewUnchimed = false;
    for (const item of toasts) {
      if (!chimedIdsRef.current.has(item.id)) {
        chimedIdsRef.current.add(item.id);
        hasNewUnchimed = true;
      }
    }
    if (hasNewUnchimed) {
      playSubtleNotificationChime();
    }
  }, [toasts]);

  if (toasts.length === 0) return null;

  return (
    <aside
      aria-label="การแจ้งเตือนคำขอนัดชมใหม่สำหรับผู้ดูแลระบบ"
      className="fixed top-20 right-4 sm:right-6 z-[60] w-[calc(100vw-2rem)] sm:w-[390px] pointer-events-none flex flex-col gap-2.5"
    >
      {toasts.length > 1 && (
        <div className="flex justify-end pointer-events-auto">
          <button
            type="button"
            onClick={onDismissAll}
            className="px-3 py-1 text-[11px] font-medium text-zinc-700 hover:text-zinc-900 bg-white/90 hover:bg-white border border-stone-200 rounded-xl shadow-sm transition-colors cursor-pointer"
          >
            ปิดการแจ้งเตือนทั้งหมด ({toasts.length})
          </button>
        </div>
      )}

      {toasts.map((inquiry) => (
        <AdminInquiryToastCard
          key={inquiry.id}
          inquiry={inquiry}
          productCode={propertyCodeById.get(inquiry.propertyId)}
          onView={() => onViewInquiry(inquiry)}
          onDismiss={() => onDismiss(inquiry.id)}
        />
      ))}
    </aside>
  );
}
