import { useState } from 'react';
import { Building2, EyeOff, Heart } from 'lucide-react';
import {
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
}

export function PropertyCard({
  property,
  isFavorited,
  onSelect,
  onToggleFavorite,
}: PropertyCardProps) {
  const [imgError, setImgError] = useState(false);
  const gallery = getPropertyGallery(property);
  const coverUrl = gallery[0] || '';

  return (
    <article
      onClick={() => onSelect(property)}
      className="group bg-white border border-stone-200 rounded-xl overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md cursor-pointer flex flex-col"
    >
      {/* 4:3 Property Visual */}
      <div className="relative aspect-[4/3] bg-stone-100 overflow-hidden">
        {!imgError && coverUrl ? (
          <img
            src={coverUrl}
            alt={property.title}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-stone-100 to-stone-200 text-stone-500 p-6 text-center">
            <Building2 className="w-8 h-8 mb-2 stroke-[1.5]" />
            <span className="text-xs font-medium line-clamp-1">{property.title}</span>
          </div>
        )}

        {property.visibility === 'hidden' && (
          <span className="absolute top-3 left-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-900/85 text-white text-[11px] font-medium">
            <EyeOff className="w-3 h-3" />
            <span>ซ่อนจากคนทั่วไป</span>
          </span>
        )}

        <button
          type="button"
          aria-label={isFavorited ? 'ลบออกจากรายการโปรด' : 'บันทึกเป็นรายการโปรด'}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(property);
          }}
          className="absolute top-3 right-3 w-9 h-9 rounded-full bg-white/95 border border-stone-200 flex items-center justify-center text-zinc-700 hover:text-red-600 transition-colors cursor-pointer"
        >
          <Heart
            className={`w-4 h-4 ${isFavorited ? 'fill-red-600 text-red-600' : ''}`}
          />
        </button>
      </div>

      {/* Unboxed Editorial Card Body */}
      <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
        <div className="space-y-1.5">
          {/* Unboxed Metadata Line with · separators (Zero Pill Discipline) */}
          <div className="flex items-center gap-1.5 text-xs text-zinc-500 truncate">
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

        <div className="pt-3 border-t border-stone-100 flex items-baseline justify-between gap-4">
          <p className="text-lg font-semibold tabular-nums text-zinc-900">
            {formatTHB(property.price)}
          </p>
          <p className="text-xs text-zinc-500 tabular-nums whitespace-nowrap">
            {property.bedrooms > 0 ? `${property.bedrooms} นอน · ` : ''}
            {property.areaSqm.toLocaleString('th-TH')} ตร.ม.
          </p>
        </div>
      </div>
    </article>
  );
}
