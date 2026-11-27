import { ArrowRight, Search } from 'lucide-react';
import {
  formatTHB,
  PROPERTY_TYPE_LABELS,
  type EffectiveRole,
  type PropertyListing,
  type PropertyType,
} from '../types/property';

interface HeroSectionProps {
  featuredProperty?: PropertyListing;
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
  featuredProperty,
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
  const heroImage = featuredProperty?.imageUrl || HERO_FALLBACK_IMAGE;

  return (
    <section className="pt-10 pb-12">
      <div className="max-w-[1200px] mx-auto px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          {/* Left Column */}
          <div className="lg:col-span-6 flex flex-col justify-between py-2 space-y-8">
            <div className="space-y-5">
              <p className="text-xs font-medium tracking-wide text-[#8C6D46]">
                คอลเลกชันอสังหาริมทรัพย์คัดสรร · ประเทศไทย
              </p>
              <h1
                className="text-3xl sm:text-4xl lg:text-[2.75rem] font-semibold tracking-tight text-zinc-900 leading-[1.2]"
                style={{ textWrap: 'balance' }}
              >
                ค้นพบพื้นที่อยู่อาศัยที่สะท้อนรสนิยมและการลงทุนที่ยั่งยืน
              </h1>
              <p className="text-base text-zinc-600 leading-relaxed max-w-xl">
                รวบรวมบ้านเดี่ยว เพนท์เฮาส์ พูลวิลล่า และทาวน์โฮมทำเลศักยภาพ
                พร้อมข้อมูลครบถ้วน บันทึกรายการโปรด และนัดหมายเข้าชมโครงการจริงได้ทันทีผ่านบัญชี Gmail
              </p>
            </div>

            {/* Integrated Search & Filter Bar */}
            <div className="bg-white border border-stone-200 rounded-xl p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-7 relative">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => onSearchQueryChange(e.target.value)}
                    placeholder="ค้นหาทำเล ชื่อโครงการ หรือจังหวัด..."
                    className="w-full pl-10 pr-3 py-2.5 text-sm bg-[#FAFAF8] border border-stone-200 rounded-lg text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-[#1B4332]"
                  />
                </div>
                <div className="sm:col-span-5">
                  <select
                    aria-label="ประเภทอสังหาริมทรัพย์"
                    value={selectedType}
                    onChange={(e) => onSelectedTypeChange(e.target.value as PropertyType | 'all')}
                    className="w-full px-3 py-2.5 text-sm bg-[#FAFAF8] border border-stone-200 rounded-lg text-zinc-900 focus:outline-none focus:border-[#1B4332]"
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
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#1B4332] text-white text-sm font-medium rounded-lg hover:bg-[#143326] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
          </div>

          {/* Right Column: Full-bleed Architectural Photography */}
          <div className="lg:col-span-6">
            <div
              onClick={() => featuredProperty && onOpenFeatured(featuredProperty)}
              className={`relative h-[320px] sm:h-[400px] lg:h-full min-h-[380px] rounded-xl overflow-hidden bg-stone-200 border border-stone-200 ${
                featuredProperty ? 'cursor-pointer group' : ''
              }`}
            >
              <img
                src={heroImage}
                alt={featuredProperty?.title || 'Mod-Property Luxury Villa'}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-6 text-white flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs text-stone-300">
                    {featuredProperty
                      ? `${PROPERTY_TYPE_LABELS[featuredProperty.propertyType]} · ${featuredProperty.district}, ${featuredProperty.province}`
                      : 'พูลวิลล่า · ถลาง, ภูเก็ต'}
                  </p>
                  <h2 className="text-lg sm:text-xl font-semibold text-white">
                    {featuredProperty?.title || 'ดิ เอเมอรัลด์ ฮิลล์ไซด์ พูลวิลล่า ลายัน'}
                  </h2>
                </div>
                <div className="text-left sm:text-right shrink-0">
                  <p className="text-xs text-stone-300">ราคาเสนอขาย</p>
                  <p className="text-xl font-semibold tabular-nums text-white">
                    {featuredProperty ? formatTHB(featuredProperty.price) : '฿68,500,000'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Full-width 4-column summary strip below hero split */}
        <div className="mt-12 grid grid-cols-2 lg:grid-cols-4 gap-6 border-y border-stone-200 py-6">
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
      </div>
    </section>
  );
}
