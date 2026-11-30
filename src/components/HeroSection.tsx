import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play, Search } from 'lucide-react';
import {
  formatTHB,
  getPropertyGallery,
  PROPERTY_TYPE_LABELS,
  type EffectiveRole,
  type PropertyListing,
  type PropertyType,
} from '../types/property';

interface HeroSectionProps {
  featuredProperties: PropertyListing[];
  totalAvailable: number;
  totalPortfolioValue: number;
  provinceCount: number;
  userListingCount: number;
  buyerInquiryCount: number;
  userRole: EffectiveRole;
  canManageListings: boolean;
  searchQuery: string;
  onSearchQueryChange: (val: string) => void;
  selectedType: PropertyType | 'all';
  onSelectedTypeChange: (val: PropertyType | 'all') => void;
  onExploreCatalog: () => void;
  onOpenFeatured: (property: PropertyListing) => void;
  onOpenCreateProperty: () => void;
}

const HERO_FALLBACK_IMAGE = '/src/assets/images/hero_modern_villa_1795795203028.jpg';

export function HeroSection({
  featuredProperties,
  totalAvailable,
  totalPortfolioValue,
  provinceCount,
  userListingCount,
  buyerInquiryCount,
  userRole,
  canManageListings,
  searchQuery,
  onSearchQueryChange,
  selectedType,
  onSelectedTypeChange,
  onExploreCatalog,
  onOpenFeatured,
  onOpenCreateProperty,
}: HeroSectionProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isAutoPlaying, setIsAutoPlaying] = useState(true);
  const [isHovering, setIsHovering] = useState(false);

  const slideCount = featuredProperties.length;
  const newestPropertyId = featuredProperties[0]?.id ?? null;

  // Jump to slide 0 when a brand-new project becomes the newest item
  useEffect(() => {
    setActiveIndex(0);
  }, [newestPropertyId]);

  // Keep index within bounds if the list shrinks
  useEffect(() => {
    if (slideCount > 0 && activeIndex >= slideCount) {
      setActiveIndex(0);
    }
  }, [slideCount, activeIndex]);

  // Continuously loop through projects automatically
  useEffect(() => {
    if (slideCount <= 1 || !isAutoPlaying || isHovering) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slideCount);
    }, 4200);
    return () => window.clearInterval(timer);
  }, [slideCount, isAutoPlaying, isHovering]);

  const safeIndex = slideCount > 0 ? activeIndex % slideCount : 0;
  const activeProperty = slideCount > 0 ? featuredProperties[safeIndex] : undefined;

  return (
    <section className="pt-10 pb-12">
      <div className="max-w-[1200px] mx-auto px-6 space-y-6 lg:space-y-8">
        {/* Topmost: Integrated Search & Filter Bar */}
        <div className="ios-glass-panel rounded-2xl p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-7 relative">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                placeholder="ค้นหาทำเล ชื่อโครงการ หรือจังหวัด..."
                className="w-full pl-10 pr-3 py-2.5 text-sm bg-white/50 border border-white/75 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:border-[#1B4332]"
              />
            </div>
            <div className="sm:col-span-5">
              <select
                aria-label="ประเภทอสังหาริมทรัพย์"
                value={selectedType}
                onChange={(e) => onSelectedTypeChange(e.target.value as PropertyType | 'all')}
                className="w-full px-3 py-2.5 text-sm bg-white/50 border border-white/75 rounded-xl text-zinc-900 focus:outline-none focus:border-[#1B4332]"
              >
                <option value="all">ทุกประเภท</option>
                {Object.entries(PROPERTY_TYPE_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1">
            <button
              type="button"
              onClick={onExploreCatalog}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#1B4332] text-white text-sm font-medium rounded-xl shadow-[0_10px_24px_-10px_rgba(27,67,50,0.8)] hover:bg-[#143326] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>สำรวจโครงการทั้งหมด</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            {canManageListings && (
              <button
                type="button"
                onClick={onOpenCreateProperty}
                className="px-4 py-2.5 text-sm font-medium text-zinc-700 hover:text-zinc-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                ลงประกาศขายอสังหาฯ
              </button>
            )}
          </div>
        </div>

        {/* Full-width 4-column summary strip */}
        <div className="ios-glass-panel rounded-3xl px-6 sm:px-8 py-5 grid grid-cols-2 lg:grid-cols-4 gap-6">
          <div>
            <p className="text-xs text-zinc-500">โครงการพร้อมขาย</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-zinc-900">
              {totalAvailable} รายการ
            </p>
          </div>
          <div>
            <p className="text-xs text-zinc-500">มูลค่าพอร์ตโฟลิโอรวม</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-zinc-900">
              {totalPortfolioValue > 0
                ? `${(totalPortfolioValue / 1_000_000).toFixed(1)} ล้านบาท`
                : '0 ล้านบาท'}
            </p>
          </div>
          <div>
            <p className="text-xs text-zinc-500">พื้นที่จังหวัด</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-zinc-900">
              {provinceCount} จังหวัด
            </p>
          </div>
          <div>
            <p className="text-xs text-zinc-500">
              {userRole === 'admin'
                ? 'ประกาศที่ดูแล'
                : userRole === 'agent'
                ? 'ประกาศของคุณ'
                : 'คำถามและนัดชมของคุณ'}
            </p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-zinc-900">
              {canManageListings ? userListingCount : buyerInquiryCount} รายการ
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-7 lg:gap-8">
          {/* Headline & Description */}
          <div className="py-1 space-y-4">
            <p className="text-xs font-medium tracking-wide text-[#8C6D46]">
              คอลเลกชันอสังหาริมทรัพย์คัดสรร · ประเทศไทย
            </p>
            <h1
              className="text-3xl sm:text-4xl lg:text-[2.75rem] font-semibold tracking-tight text-zinc-900 leading-[1.2] max-w-4xl"
              style={{ textWrap: 'balance' }}
            >
              ค้นพบพื้นที่อยู่อาศัยที่สะท้อนรสนิยมและการลงทุนที่ยั่งยืน
            </h1>
            <p className="text-base text-zinc-600 leading-relaxed max-w-2xl">
              รวบรวมบ้านเดี่ยว เพนท์เฮาส์ พูลวิลล่า และทาวน์โฮมทำเลศักยภาพ
              พร้อมข้อมูลครบถ้วน บันทึกรายการโปรด และนัดหมายเข้าชมโครงการจริงได้ทันทีผ่านบัญชี Gmail
            </p>
          </div>

          {/* Full-Width Auto-Looping Project Showcase Slideshow */}
          <div>
            <div
              onMouseEnter={() => setIsHovering(true)}
              onMouseLeave={() => setIsHovering(false)}
              onClick={() => activeProperty && onOpenFeatured(activeProperty)}
              className={`relative h-[320px] sm:h-[420px] lg:h-[520px] rounded-3xl overflow-hidden bg-stone-200 ring-1 ring-white/85 shadow-[0_28px_60px_-26px_rgba(15,23,20,0.34)] ${
                activeProperty ? 'cursor-pointer group' : ''
              }`}
            >
              {slideCount > 0 ? (
                <motion.div
                  className="flex h-full w-full"
                  animate={{ x: `-${safeIndex * 100}%` }}
                  transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                >
                  {featuredProperties.map((item) => {
                    const coverUrl = getPropertyGallery(item)[0] || HERO_FALLBACK_IMAGE;
                    return (
                      <div key={item.id} className="w-full h-full shrink-0">
                        <img
                          src={coverUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                        />
                      </div>
                    );
                  })}
                </motion.div>
              ) : (
                <img
                  src={HERO_FALLBACK_IMAGE}
                  alt="Mod-Property Luxury Villa"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              )}

              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-black/10" />

              {/* Top-Right Compact Liquid Glass Slideshow Controls */}
              {slideCount > 1 && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute top-3.5 right-3.5 z-10 flex items-center gap-1.5"
                >
                  <button
                    type="button"
                    aria-label="โครงการก่อนหน้า"
                    onClick={() =>
                      setActiveIndex((prev) => (prev - 1 + slideCount) % slideCount)
                    }
                    className="w-8 h-8 rounded-full bg-black/35 hover:bg-black/55 backdrop-blur-md border border-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="โครงการถัดไป"
                    onClick={() => setActiveIndex((prev) => (prev + 1) % slideCount)}
                    className="w-8 h-8 rounded-full bg-black/35 hover:bg-black/55 backdrop-blur-md border border-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={isAutoPlaying ? 'หยุดสไลด์อัตโนมัติ' : 'เล่นสไลด์อัตโนมัติ'}
                    title={isAutoPlaying ? 'หยุดสไลด์อัตโนมัติ' : 'เล่นสไลด์อัตโนมัติ'}
                    onClick={() => setIsAutoPlaying((prev) => !prev)}
                    className="w-8 h-8 rounded-full bg-black/35 hover:bg-black/55 backdrop-blur-md border border-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
                  >
                    {isAutoPlaying ? (
                      <Pause className="w-3.5 h-3.5" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <span className="px-2.5 py-1 rounded-full bg-black/35 backdrop-blur-md border border-white/20 text-[11px] font-medium tabular-nums text-white/95">
                    {safeIndex + 1} / {slideCount}
                  </span>
                </div>
              )}

              <div className="absolute inset-x-3 bottom-3 rounded-2xl bg-black/35 backdrop-blur-xl backdrop-saturate-150 border border-white/20 p-4 sm:p-5 text-white space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <p className="text-xs text-white/80 truncate">
                      {activeProperty
                        ? `${activeProperty.productCode ? `${activeProperty.productCode} · ` : ''}${PROPERTY_TYPE_LABELS[activeProperty.propertyType]} · ${activeProperty.district}, ${activeProperty.province}`
                        : 'Po-01 · พูลวิลล่า · ถลาง, ภูเก็ต'}
                    </p>
                    <h2 className="text-base sm:text-lg font-semibold text-white line-clamp-1">
                      {activeProperty?.title || 'ดิ เอเมอรัลด์ ฮิลล์ไซด์ พูลวิลล่า ลายัน'}
                    </h2>
                  </div>
                  <div className="text-left sm:text-right shrink-0">
                    <p className="text-[11px] text-white/75">
                      {activeProperty && activeProperty.price <= 0 && activeProperty.pricePerRai
                        ? 'ราคาขายต่อไร่'
                        : 'ราคาเสนอขาย'}
                    </p>
                    <p className="text-lg sm:text-xl font-semibold tabular-nums text-white">
                      {!activeProperty
                        ? '฿68,500,000'
                        : activeProperty.price > 0
                        ? formatTHB(activeProperty.price)
                        : activeProperty.pricePerRai && activeProperty.pricePerRai > 0
                        ? `ไร่ละ ${formatTHB(activeProperty.pricePerRai)}`
                        : 'สอบถามราคา'}
                    </p>
                  </div>
                </div>

                {slideCount > 1 && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="flex items-center gap-1.5 pt-0.5"
                    aria-label="เลือกดูโครงการในสไลด์"
                  >
                    {featuredProperties.map((item, idx) => (
                      <button
                        key={`hero-dot-${item.id}`}
                        type="button"
                        aria-label={`ดูโครงการ ${item.title}`}
                        onClick={() => setActiveIndex(idx)}
                        className={`h-1 rounded-full transition-all cursor-pointer ${
                          idx === safeIndex
                            ? 'w-7 bg-white'
                            : 'w-2 bg-white/40 hover:bg-white/70'
                        }`}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
