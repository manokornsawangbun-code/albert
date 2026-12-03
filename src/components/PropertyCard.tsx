import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Building2, Check, ChevronLeft, ChevronRight, EyeOff, Heart } from 'lucide-react';
import {
  formatThaiLandArea,
  formatTHB,
  getPropertyGallery,
  PROPERTY_STATUS_LABELS,
  PROPERTY_TYPE_LABELS,
  type PropertyListing,
} from '../types/property';

interface PropertyCardProps {
  property: PropertyListing;
  isFavorited: boolean;
  onSelect: (property: PropertyListing) => void;
  onToggleFavorite: (property: PropertyListing) => void;
  selectable?: boolean;
  bulkSelectMode?: boolean;
  isSelected?: boolean;
  onToggleSelect?: (propertyId: string) => void;
}

export function PropertyCard({
  property,
  isFavorited,
  onSelect,
  onToggleFavorite,
  selectable = false,
  bulkSelectMode = false,
  isSelected = false,
  onToggleSelect,
}: PropertyCardProps) {
  const gallery = useMemo(() => getPropertyGallery(property), [property]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [erroredIndices, setErroredIndices] = useState<Record<number, boolean>>({});
  const [isHovering, setIsHovering] = useState(false);

  const slideCount = gallery.length;
  const safeIndex = slideCount > 0 ? activeIndex % slideCount : 0;

  // Slightly stagger auto-slide intervals per card so the grid feels organic
  const intervalMs = useMemo(() => {
    let hash = 0;
    for (let i = 0; i < property.id.length; i++) {
      hash = (hash * 31 + property.id.charCodeAt(i)) % 997;
    }
    return 3600 + (hash % 5) * 350;
  }, [property.id]);

  useEffect(() => {
    setActiveIndex(0);
    setErroredIndices({});
  }, [property.id, slideCount]);

  useEffect(() => {
    if (slideCount <= 1 || isHovering) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slideCount);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [slideCount, isHovering, intervalMs]);

  return (
    <article
      onClick={() => {
        if (selectable && bulkSelectMode && onToggleSelect) {
          onToggleSelect(property.id);
          return;
        }
        onSelect(property);
      }}
      onMouseEnter={() => setIsHovering(true)}
      onMouseLeave={() => setIsHovering(false)}
      className={`group ios-glass-panel rounded-2xl overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg cursor-pointer flex flex-col ${
        isSelected
          ? 'ring-2 ring-[#1B4332] ring-offset-2 ring-offset-[#EEF7F6] shadow-md'
          : ''
      }`}
    >
      {/* 4:3 Auto-Looping Property Image Slideshow */}
      <div className="relative aspect-[4/3] bg-stone-100 overflow-hidden">
        {slideCount > 0 ? (
          <motion.div
            className="flex h-full w-full"
            animate={{ x: `-${safeIndex * 100}%` }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          >
            {gallery.map((url, idx) => (
              <div
                key={`card-slide-${property.id}-${idx}`}
                className="w-full h-full shrink-0"
              >
                {!erroredIndices[idx] && url ? (
                  <img
                    src={url}
                    alt={`${property.title} — ภาพที่ ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setErroredIndices((prev) => ({ ...prev, [idx]: true }))
                    }
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-stone-100 to-stone-200 text-stone-500 p-6 text-center">
                    <Building2 className="w-8 h-8 mb-2 stroke-[1.5]" />
                    <span className="text-xs font-medium line-clamp-1">
                      {property.title}
                    </span>
                  </div>
                )}
              </div>
            ))}
          </motion.div>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-stone-100 to-stone-200 text-stone-500 p-6 text-center">
            <Building2 className="w-8 h-8 mb-2 stroke-[1.5]" />
            <span className="text-xs font-medium line-clamp-1">{property.title}</span>
          </div>
        )}

        {(selectable || property.visibility === 'hidden') && (
          <div className="absolute top-3 left-3 z-20 flex items-center gap-2">
            {selectable && onToggleSelect && (
              <button
                type="button"
                role="checkbox"
                aria-checked={isSelected}
                aria-label={
                  isSelected
                    ? `ยกเลิกเลือก ${property.title}`
                    : `เลือก ${property.title} เพื่อจัดการพร้อมกัน`
                }
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleSelect(property.id);
                }}
                className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-all cursor-pointer shadow-sm ${
                  isSelected
                    ? 'bg-[#1B4332] border-[#1B4332] text-white scale-105'
                    : bulkSelectMode
                    ? 'bg-white/95 border-[#1B4332]/50 text-transparent hover:border-[#1B4332]'
                    : 'bg-white/85 backdrop-blur-md border-white/90 text-transparent opacity-85 group-hover:opacity-100 hover:border-[#1B4332]'
                }`}
              >
                <Check className="w-4 h-4 stroke-[2.75]" />
              </button>
            )}

            {property.visibility === 'hidden' && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-900/85 text-white text-[11px] font-medium">
                <EyeOff className="w-3 h-3" />
                <span>ซ่อนจากคนทั่วไป</span>
              </span>
            )}
          </div>
        )}

        <button
          type="button"
          aria-label={isFavorited ? 'ลบออกจากรายการโปรด' : 'บันทึกเป็นรายการโปรด'}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(property);
          }}
          className="absolute top-3 right-3 z-10 w-9 h-9 rounded-full bg-white/85 backdrop-blur-md border border-white/80 flex items-center justify-center text-zinc-700 hover:text-red-600 transition-colors cursor-pointer"
        >
          <Heart
            className={`w-4 h-4 ${isFavorited ? 'fill-red-600 text-red-600' : ''}`}
          />
        </button>

        {slideCount > 1 && (
          <>
            <button
              type="button"
              aria-label="ภาพก่อนหน้า"
              onClick={(e) => {
                e.stopPropagation();
                setActiveIndex((prev) => (prev - 1 + slideCount) % slideCount);
              }}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 z-10 w-7 h-7 rounded-full bg-black/35 hover:bg-black/60 backdrop-blur-md border border-white/25 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="ภาพถัดไป"
              onClick={(e) => {
                e.stopPropagation();
                setActiveIndex((prev) => (prev + 1) % slideCount);
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 w-7 h-7 rounded-full bg-black/35 hover:bg-black/60 backdrop-blur-md border border-white/25 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute bottom-2.5 inset-x-3 z-10 flex items-center justify-between gap-2 pointer-events-none"
            >
              <div className="pointer-events-auto flex items-center gap-1 px-2 py-1 rounded-full bg-black/35 backdrop-blur-md border border-white/15">
                {gallery.map((_, idx) => (
                  <button
                    key={`card-dot-${property.id}-${idx}`}
                    type="button"
                    aria-label={`ไปยังภาพที่ ${idx + 1}`}
                    onClick={() => setActiveIndex(idx)}
                    className={`h-1 rounded-full transition-all cursor-pointer ${
                      idx === safeIndex
                        ? 'w-4 bg-white'
                        : 'w-1.5 bg-white/50 hover:bg-white/80'
                    }`}
                  />
                ))}
              </div>
              <span className="px-2 py-0.5 rounded-full bg-black/35 backdrop-blur-md border border-white/15 text-[10px] font-medium tabular-nums text-white/95">
                {safeIndex + 1}/{slideCount}
              </span>
            </div>
          </>
        )}
      </div>

      {/* Unboxed Editorial Card Body */}
      <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
        <div className="space-y-1.5">
          {/* Unboxed Metadata Line with · separators (Zero Pill Discipline) */}
          <div className="flex items-center gap-1.5 text-xs text-zinc-500 truncate">
            {property.productCode && (
              <>
                <span className="font-mono font-medium tabular-nums text-zinc-700 shrink-0">
                  {property.productCode}
                </span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span>{PROPERTY_TYPE_LABELS[property.propertyType]}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">
              {property.district}, {property.province}
            </span>
            {gallery.length > 1 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums shrink-0">{gallery.length} รูป</span>
              </>
            )}
            {property.status !== 'available' && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    property.status === 'sold'
                      ? 'text-zinc-900 font-medium'
                      : 'text-[#8C6D46] font-medium'
                  }
                >
                  {PROPERTY_STATUS_LABELS[property.status]}
                </span>
              </>
            )}
          </div>

          <h3 className="text-base font-semibold text-zinc-900 line-clamp-1 group-hover:text-[#1B4332] transition-colors">
            {property.title}
          </h3>
        </div>

        <div className="pt-3 border-t border-white/60 flex items-end justify-between gap-4">
          <div className="min-w-0">
            {property.price > 0 ? (
              <>
                <p className="text-lg font-semibold tabular-nums text-zinc-900">
                  {formatTHB(property.price)}
                </p>
                {typeof property.pricePerRai === 'number' && property.pricePerRai > 0 && (
                  <p className="text-xs font-medium tabular-nums text-[#1B4332]">
                    ไร่ละ {formatTHB(property.pricePerRai)}
                  </p>
                )}
              </>
            ) : typeof property.pricePerRai === 'number' && property.pricePerRai > 0 ? (
              <p className="text-lg font-semibold tabular-nums text-[#1B4332]">
                ไร่ละ {formatTHB(property.pricePerRai)}
              </p>
            ) : (
              <p className="text-base font-semibold text-zinc-700">สอบถามราคา</p>
            )}
          </div>
          <p className="text-xs text-zinc-500 tabular-nums text-right leading-snug shrink-0">
            {(property.bedrooms > 0 || property.areaSqm > 0) && (
              <span className="block whitespace-nowrap">
                {[
                  property.bedrooms > 0 ? `${property.bedrooms} นอน` : null,
                  property.areaSqm > 0
                    ? `${property.areaSqm.toLocaleString('th-TH')} ตร.ม.`
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            )}
            {property.landSqw > 0 && (
              <span className="block text-[11px] font-medium text-zinc-600 whitespace-nowrap">
                {formatThaiLandArea(property.landSqw)}
              </span>
            )}
          </p>
        </div>
      </div>
    </article>
  );
}
