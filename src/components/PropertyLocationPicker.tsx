import { useCallback, useEffect, useState } from 'react';
import {
  AdvancedMarker,
  APILoadingStatus,
  Map as GoogleMap,
  Pin,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { LocateFixed, MapPin, Search, X } from 'lucide-react';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';
import { checkAndNotifyMapsQuotaError, getGoogleMapsApiKey } from '../utils/mapsQuota';

interface PropertyLocationPickerProps {
  addressSummary: string;
  district: string;
  province: string;
  latitude: number | null;
  longitude: number | null;
  onChange: (lat: number | null, lng: number | null) => void;
}

const THAILAND_DEFAULT_CENTER: google.maps.LatLngLiteral = {
  lat: 13.7563,
  lng: 100.5018,
};

function PropertyLocationPickerInner({
  addressSummary,
  district,
  province,
  latitude,
  longitude,
  onChange,
}: PropertyLocationPickerProps) {
  const map = useMap('property-picker-map');
  const placesLib = useMapsLibrary('places');
  const loadingStatus = useApiLoadingStatus();

  const [searchInput, setSearchInput] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const { suggestions, isLoading, resetSession } = useAutocompleteSuggestions(searchInput);

  const hasCoords =
    typeof latitude === 'number' &&
    Number.isFinite(latitude) &&
    typeof longitude === 'number' &&
    Number.isFinite(longitude);

  useEffect(() => {
    if (!map || !hasCoords || latitude === null || longitude === null) return;
    map.panTo({ lat: latitude, lng: longitude });
    if ((map.getZoom() ?? 0) < 14) {
      map.setZoom(16);
    }
  }, [map, hasCoords, latitude, longitude]);

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!suggestion.placePrediction) return;
      const label = suggestion.placePrediction.text.text;
      setSearchInput(label);
      setDropdownOpen(false);
      setResolving(true);
      setNote(null);

      try {
        const place = suggestion.placePrediction.toPlace();
        await place.fetchFields({
          fields: ['location', 'viewport'],
        });
        if (place.location) {
          onChange(place.location.lat(), place.location.lng());
          if (map) {
            if (place.viewport) {
              map.fitBounds(place.viewport);
            } else {
              map.panTo({ lat: place.location.lat(), lng: place.location.lng() });
              map.setZoom(16);
            }
          }
        }
        resetSession();
      } catch (err) {
        checkAndNotifyMapsQuotaError(err);
        setNote('ไม่สามารถดึงพิกัดของสถานที่ที่เลือกได้');
      } finally {
        setResolving(false);
      }
    },
    [map, onChange, resetSession]
  );

  const handleResolveFromAddress = useCallback(async () => {
    if (!placesLib) return;
    const queryParts = [addressSummary.trim(), district.trim(), province.trim(), 'ประเทศไทย']
      .filter(Boolean)
      .join(', ');
    if (!queryParts) return;

    setResolving(true);
    setNote(null);
    try {
      const res = await placesLib.Place.searchByText({
        textQuery: queryParts,
        fields: ['location', 'viewport'],
        language: 'th',
        region: 'TH',
        maxResultCount: 1,
      });
      const first = res.places?.[0];
      if (first?.location) {
        onChange(first.location.lat(), first.location.lng());
        if (map) {
          if (first.viewport) {
            map.fitBounds(first.viewport);
          } else {
            map.panTo({ lat: first.location.lat(), lng: first.location.lng() });
            map.setZoom(16);
          }
        }
      } else {
        setNote('ไม่พบพิกัดอัตโนมัติจากที่อยู่ ลองค้นหาชื่อสถานที่ใกล้เคียงหรือคลิกปักหมุดบนแผนที่');
      }
    } catch (err) {
      checkAndNotifyMapsQuotaError(err);
      setNote('ไม่สามารถค้นหาพิกัดจากที่อยู่ได้ในขณะนี้');
    } finally {
      setResolving(false);
    }
  }, [placesLib, addressSummary, district, province, map, onChange]);

  const mapFailed =
    loadingStatus === APILoadingStatus.AUTH_FAILURE ||
    loadingStatus === APILoadingStatus.FAILED;

  if (mapFailed) {
    return null;
  }

  return (
    <div className="space-y-3 ios-glass-subtle rounded-2xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <label className="block text-xs font-semibold text-zinc-900">
            ปักหมุดพิกัดบนแผนที่ Google Maps (ไม่บังคับ)
          </label>
          <p className="text-[11px] text-zinc-600">
            ค้นหาสถานที่หรือคลิกบนแผนที่เพื่อกำหนดตำแหน่งที่แม่นยำของทรัพย์สิน
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={resolving || (!addressSummary.trim() && !district.trim())}
            onClick={() => void handleResolveFromAddress()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium bg-white/70 hover:bg-white border border-white/80 rounded-xl text-zinc-800 hover:border-[#1B4332]/50 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            <LocateFixed className="w-3.5 h-3.5 text-[#1B4332]" />
            <span>{resolving ? 'กำลังค้นหา...' : 'ดึงพิกัดจากที่อยู่'}</span>
          </button>
          {hasCoords && (
            <button
              type="button"
              onClick={() => onChange(null, null)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-red-700 bg-red-50/80 hover:bg-red-100/90 border border-red-200/70 rounded-xl transition-colors cursor-pointer"
            >
              <X className="w-3 h-3" />
              <span>ล้างหมุด</span>
            </button>
          )}
        </div>
      </div>

      {/* Search bar */}
      <div className="relative">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchInput}
            onFocus={() => setDropdownOpen(true)}
            onChange={(e) => {
              setSearchInput(e.target.value);
              setDropdownOpen(true);
            }}
            placeholder="ค้นหาชื่อโครงการ ถนน ซอย หรือสถานที่ใกล้เคียง..."
            className="w-full pl-8 pr-8 py-2 text-xs bg-white/62 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:bg-white/85 focus:border-[#1B4332]/70 transition-colors"
          />
          {searchInput && (
            <button
              type="button"
              aria-label="ล้างการค้นหา"
              onClick={() => {
                setSearchInput('');
                setDropdownOpen(false);
                resetSession();
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-800 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {dropdownOpen && (isLoading || suggestions.length > 0) && (
          <div className="absolute left-0 right-0 top-full mt-1.5 z-20 bg-[#ECFBF9]/92 backdrop-blur-2xl backdrop-saturate-200 border border-white/80 rounded-xl shadow-xl overflow-hidden max-h-48 overflow-y-auto">
            {isLoading ? (
              <div className="px-3 py-2 text-xs text-zinc-600">กำลังค้นหา...</div>
            ) : (
              <ul className="divide-y divide-white/60">
                {suggestions.map((s, idx) => {
                  const text = s.placePrediction?.text.text;
                  if (!text) return null;
                  return (
                    <li key={`${idx}-${text}`}>
                      <button
                        type="button"
                        onClick={() => void handleSelectSuggestion(s)}
                        className="w-full text-left px-3 py-2 text-xs text-zinc-900 hover:bg-white/65 flex items-start gap-2 transition-colors cursor-pointer"
                      >
                        <MapPin className="w-3.5 h-3.5 text-[#1B4332] shrink-0 mt-0.5" />
                        <span className="line-clamp-1">{text}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Explicit Height Map Canvas (CF2) */}
      <div className="relative w-full h-[220px] rounded-xl overflow-hidden border border-white/75 bg-teal-950/10">
        <GoogleMap
          id="property-picker-map"
          mapId="DEMO_MAP_ID"
          defaultCenter={
            hasCoords && latitude !== null && longitude !== null
              ? { lat: latitude, lng: longitude }
              : THAILAND_DEFAULT_CENTER
          }
          defaultZoom={hasCoords ? 16 : 6}
          gestureHandling="greedy"
          mapTypeControl={false}
          streetViewControl={false}
          fullscreenControl={false}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          onClick={(ev) => {
            if (ev.detail.latLng) {
              setNote(null);
              onChange(ev.detail.latLng.lat, ev.detail.latLng.lng);
            }
          }}
          className="w-full h-full"
        >
          {hasCoords && latitude !== null && longitude !== null && (
            <AdvancedMarker position={{ lat: latitude, lng: longitude }} title="ตำแหน่งทรัพย์สิน">
              <Pin background="#1B4332" borderColor="#143326" glyphColor="#FAFAF8" />
            </AdvancedMarker>
          )}
        </GoogleMap>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        {note ? (
          <span className="text-amber-800">{note}</span>
        ) : hasCoords && latitude !== null && longitude !== null ? (
          <span className="text-[#1B4332] font-mono tabular-nums">
            ปักหมุดแล้ว: {latitude.toFixed(6)}, {longitude.toFixed(6)}
          </span>
        ) : (
          <span className="text-zinc-500">
            คลิกบนแผนที่เพื่อปักหมุด หรือปล่อยว่างเพื่อให้ระบบค้นหาจากที่อยู่อัตโนมัติ
          </span>
        )}
      </div>
    </div>
  );
}

export function PropertyLocationPicker(props: PropertyLocationPickerProps) {
  const apiKey = getGoogleMapsApiKey();
  if (!apiKey) return null;
  return <PropertyLocationPickerInner {...props} />;
}
