import { useCallback, useEffect, useState } from 'react';
import {
  AdvancedMarker,
  APILoadingStatus,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Check,
  Crosshair,
  ExternalLink,
  Loader2,
  MapPin,
  Search,
  X,
} from 'lucide-react';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';
import type { PropertyListing } from '../types/property';
import { checkAndNotifyMapsQuotaError, getGoogleMapsApiKey } from '../utils/mapsQuota';

interface ResolvedPoint {
  lat: number;
  lng: number;
  title: string;
  address: string;
  source: 'saved' | 'places';
}

interface PropertyLocationMapProps {
  property: PropertyListing;
  canSaveCoordinates?: boolean;
  onSaveCoordinates?: (lat: number, lng: number) => Promise<void>;
}

const THAILAND_DEFAULT_CENTER: google.maps.LatLngLiteral = {
  lat: 13.7563,
  lng: 100.5018,
};

function formatCoords(lat: number, lng: number): string {
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

function buildGoogleMapsExternalUrl(
  property: PropertyListing,
  point: ResolvedPoint | null
): string {
  if (point) {
    return `https://www.google.com/maps/search/?api=1&query=${point.lat},${point.lng}`;
  }
  const q = encodeURIComponent(
    `${property.addressSummary} ${property.district} ${property.province}`
  );
  return `https://www.google.com/maps/search/?api=1&query=${q}`;
}

function PropertyLocationMapInner({
  property,
  canSaveCoordinates,
  onSaveCoordinates,
}: PropertyLocationMapProps) {
  const map = useMap('property-detail-map');
  const placesLib = useMapsLibrary('places');
  const loadingStatus = useApiLoadingStatus();

  const [propertyMarkerRef, propertyMarker] = useAdvancedMarkerRef();
  const [searchMarkerRef, searchMarker] = useAdvancedMarkerRef();

  const [propertyPoint, setPropertyPoint] = useState<ResolvedPoint | null>(() => {
    if (
      typeof property.latitude === 'number' &&
      Number.isFinite(property.latitude) &&
      typeof property.longitude === 'number' &&
      Number.isFinite(property.longitude)
    ) {
      return {
        lat: property.latitude,
        lng: property.longitude,
        title: property.title,
        address: `${property.addressSummary}, ${property.district}, ${property.province}`,
        source: 'saved',
      };
    }
    return null;
  });

  const [resolvingProperty, setResolvingProperty] = useState(false);
  const [resolveNote, setResolveNote] = useState<string | null>(null);
  const [propertyInfoOpen, setPropertyInfoOpen] = useState(true);

  const [searchInput, setSearchInput] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searchingPlace, setSearchingPlace] = useState(false);
  const [searchedPoint, setSearchedPoint] = useState<ResolvedPoint | null>(null);
  const [searchedInfoOpen, setSearchedInfoOpen] = useState(false);

  const [savingCoords, setSavingCoords] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const { suggestions, isLoading: suggestionsLoading, resetSession } =
    useAutocompleteSuggestions(searchInput);

  // Sync saved coordinates if property changes or updates in Firestore
  useEffect(() => {
    setSearchedPoint(null);
    setSearchedInfoOpen(false);
    setSearchInput('');
    setSavedNotice(false);
    setResolveNote(null);

    if (
      typeof property.latitude === 'number' &&
      Number.isFinite(property.latitude) &&
      typeof property.longitude === 'number' &&
      Number.isFinite(property.longitude)
    ) {
      setPropertyPoint({
        lat: property.latitude,
        lng: property.longitude,
        title: property.title,
        address: `${property.addressSummary}, ${property.district}, ${property.province}`,
        source: 'saved',
      });
      setPropertyInfoOpen(true);
    } else {
      setPropertyPoint(null);
    }
  }, [
    property.id,
    property.latitude,
    property.longitude,
    property.title,
    property.addressSummary,
    property.district,
    property.province,
  ]);

  // Resolve property location dynamically using Places API (New) Place.searchByText when coordinates aren't saved
  useEffect(() => {
    if (
      typeof property.latitude === 'number' &&
      typeof property.longitude === 'number'
    ) {
      return;
    }
    if (!placesLib) return;

    let cancelled = false;
    async function resolveFromAddress() {
      if (!placesLib) return;
      setResolvingProperty(true);
      setResolveNote(null);

      try {
        const primaryQuery = `${property.addressSummary}, ${property.district}, ${property.province}, ประเทศไทย`;
        let result = await placesLib.Place.searchByText({
          textQuery: primaryQuery,
          fields: ['location', 'formattedAddress', 'displayName', 'viewport'],
          language: 'th',
          region: 'TH',
          maxResultCount: 1,
        });

        if ((!result.places || result.places.length === 0) && !cancelled) {
          const fallbackQuery = `${property.district}, ${property.province}, ประเทศไทย`;
          result = await placesLib.Place.searchByText({
            textQuery: fallbackQuery,
            fields: ['location', 'formattedAddress', 'displayName', 'viewport'],
            language: 'th',
            region: 'TH',
            maxResultCount: 1,
          });
        }

        if (cancelled) return;

        const firstPlace = result.places?.[0];
        if (firstPlace?.location) {
          const resolved: ResolvedPoint = {
            lat: firstPlace.location.lat(),
            lng: firstPlace.location.lng(),
            title: property.title,
            address:
              firstPlace.formattedAddress ||
              `${property.addressSummary}, ${property.district}, ${property.province}`,
            source: 'places',
          };
          setPropertyPoint(resolved);
          setPropertyInfoOpen(true);

          if (map) {
            if (firstPlace.viewport) {
              map.fitBounds(firstPlace.viewport);
            } else {
              map.panTo({ lat: resolved.lat, lng: resolved.lng });
              map.setZoom(15);
            }
          }
        } else {
          setResolveNote(
            'ไม่พบพิกัดอัตโนมัติจากที่อยู่โดยสังเขป คุณสามารถใช้ช่องค้นหาด้านบนเพื่อระบุตำแหน่งบนแผนที่ได้'
          );
        }
      } catch (err) {
        if (!cancelled) {
          const isQuota = checkAndNotifyMapsQuotaError(err);
          setResolveNote(
            isQuota
              ? 'เกินขีดจำกัดการใช้งานแผนที่ชั่วคราว'
              : 'ไม่สามารถค้นหาพิกัดจากที่อยู่ได้ในขณะนี้'
          );
        }
      } finally {
        if (!cancelled) {
          setResolvingProperty(false);
        }
      }
    }

    void resolveFromAddress();
    return () => {
      cancelled = true;
    };
  }, [
    placesLib,
    map,
    property.id,
    property.title,
    property.addressSummary,
    property.district,
    property.province,
    property.latitude,
    property.longitude,
  ]);

  // Center map when propertyPoint is already known and map initializes
  useEffect(() => {
    if (!map || !propertyPoint || searchedPoint) return;
    map.panTo({ lat: propertyPoint.lat, lng: propertyPoint.lng });
    map.setZoom(propertyPoint.source === 'saved' ? 16 : 15);
  }, [map, propertyPoint, searchedPoint]);

  const focusPlace = useCallback(
    (place: google.maps.places.Place, fallbackLabel?: string) => {
      if (!place.location) return;
      const point: ResolvedPoint = {
        lat: place.location.lat(),
        lng: place.location.lng(),
        title: place.displayName || fallbackLabel || 'ตำแหน่งที่ค้นหา',
        address: place.formattedAddress || '',
        source: 'places',
      };
      setSearchedPoint(point);
      setSearchedInfoOpen(true);
      setPropertyInfoOpen(false);
      setSavedNotice(false);

      if (map) {
        if (place.viewport) {
          map.fitBounds(place.viewport);
        } else {
          map.panTo({ lat: point.lat, lng: point.lng });
          map.setZoom(16);
        }
      }
    },
    [map]
  );

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!suggestion.placePrediction) return;
      const predictionText = suggestion.placePrediction.text.text;
      setSearchInput(predictionText);
      setDropdownOpen(false);
      setSearchingPlace(true);
      setResolveNote(null);

      try {
        const place = suggestion.placePrediction.toPlace();
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location', 'viewport'],
        });
        focusPlace(place, predictionText);
        resetSession();
      } catch (err) {
        checkAndNotifyMapsQuotaError(err);
        setResolveNote('ไม่สามารถดึงข้อมูลพิกัดของสถานที่ที่เลือกได้');
      } finally {
        setSearchingPlace(false);
      }
    },
    [focusPlace, resetSession]
  );

  const handleTextSearchSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const q = searchInput.trim();
      if (!q || !placesLib) return;
      setDropdownOpen(false);
      setSearchingPlace(true);
      setResolveNote(null);

      try {
        const res = await placesLib.Place.searchByText({
          textQuery: q,
          fields: ['displayName', 'formattedAddress', 'location', 'viewport'],
          language: 'th',
          region: 'TH',
          maxResultCount: 1,
          ...(propertyPoint
            ? {
                locationBias: {
                  center: { lat: propertyPoint.lat, lng: propertyPoint.lng },
                  radius: 15000,
                },
              }
            : {}),
        });
        const first = res.places?.[0];
        if (first?.location) {
          focusPlace(first, q);
          resetSession();
        } else {
          setResolveNote(`ไม่พบสถานที่ "${q}" ลองระบุชื่อซอย ถนน หรือจุดสังเกตเพิ่มเติม`);
        }
      } catch (err) {
        checkAndNotifyMapsQuotaError(err);
        setResolveNote('เกิดข้อผิดพลาดระหว่างค้นหาสถานที่');
      } finally {
        setSearchingPlace(false);
      }
    },
    [searchInput, placesLib, propertyPoint, focusPlace, resetSession]
  );

  const handleResetToProperty = useCallback(() => {
    setSearchedPoint(null);
    setSearchedInfoOpen(false);
    setPropertyInfoOpen(true);
    setResolveNote(null);
    if (map && propertyPoint) {
      map.panTo({ lat: propertyPoint.lat, lng: propertyPoint.lng });
      map.setZoom(16);
    }
  }, [map, propertyPoint]);

  const handleSaveSearchedAsPropertyLocation = useCallback(async () => {
    if (!searchedPoint || !onSaveCoordinates) return;
    setSavingCoords(true);
    setResolveNote(null);
    try {
      await onSaveCoordinates(searchedPoint.lat, searchedPoint.lng);
      setPropertyPoint({
        ...searchedPoint,
        title: property.title,
        address: `${property.addressSummary}, ${property.district}, ${property.province}`,
        source: 'saved',
      });
      setSearchedPoint(null);
      setSearchedInfoOpen(false);
      setPropertyInfoOpen(true);
      setSavedNotice(true);
    } catch (err) {
      setResolveNote(err instanceof Error ? err.message : 'ไม่สามารถบันทึกพิกัดได้');
    } finally {
      setSavingCoords(false);
    }
  }, [searchedPoint, onSaveCoordinates, property]);

  const mapFailed =
    loadingStatus === APILoadingStatus.AUTH_FAILURE ||
    loadingStatus === APILoadingStatus.FAILED;

  const activeReferencePoint = searchedPoint || propertyPoint;
  const externalMapsUrl = buildGoogleMapsExternalUrl(property, activeReferencePoint);

  return (
    <div className="ios-glass-subtle rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#1B4332] shrink-0" />
            <h3 className="text-sm font-semibold text-zinc-900">
              แผนที่และทำเลที่ตั้งโครงการ
            </h3>
          </div>
          <p className="text-xs text-zinc-700">
            {property.addressSummary} · {property.district}, {property.province}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {propertyPoint && (
            <span className="text-[11px] font-mono text-zinc-700 bg-white/55 backdrop-blur-md border border-white/75 px-2.5 py-1 rounded-lg tabular-nums">
              {formatCoords(propertyPoint.lat, propertyPoint.lng)}
            </span>
          )}
          <a
            href={externalMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#1B4332] bg-white/55 hover:bg-white/80 backdrop-blur-md border border-white/75 rounded-lg transition-colors whitespace-nowrap"
          >
            <span>เปิดใน Google Maps</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* Searchable Map Interface */}
      {!mapFailed && (
        <div className="relative">
          <form onSubmit={(e) => void handleTextSearchSubmit(e)} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onFocus={() => setDropdownOpen(true)}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  setDropdownOpen(true);
                }}
                placeholder="ค้นหาทำเล สถานีรถไฟฟ้า ห้าง หรือจุดสังเกตบนแผนที่..."
                className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm bg-white/58 backdrop-blur-md border border-white/80 rounded-xl text-zinc-900 placeholder:text-zinc-500 focus:outline-none focus:bg-white/85 focus:border-[#1B4332]/70 transition-colors"
              />
              {searchInput && (
                <button
                  type="button"
                  aria-label="ล้างคำค้นหา"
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
            <button
              type="submit"
              disabled={!searchInput.trim() || searchingPlace}
              className="px-3.5 py-2 text-xs font-medium bg-[#1B4332] text-white rounded-xl hover:bg-[#143326] shadow-xs transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {searchingPlace ? 'กำลังค้นหา...' : 'ค้นหาบนแผนที่'}
            </button>
          </form>

          {/* Autocomplete Suggestions Dropdown */}
          {dropdownOpen && (suggestionsLoading || suggestions.length > 0) && (
            <div className="absolute left-0 right-0 top-full mt-1.5 z-20 bg-[#ECFBF9]/90 backdrop-blur-2xl backdrop-saturate-200 border border-white/80 rounded-xl shadow-xl overflow-hidden max-h-60 overflow-y-auto">
              {suggestionsLoading ? (
                <div className="px-3.5 py-2.5 text-xs text-zinc-600 flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>กำลังค้นหาสถานที่...</span>
                </div>
              ) : (
                <ul className="divide-y divide-white/60">
                  {suggestions.map((suggestion, idx) => {
                    const text = suggestion.placePrediction?.text.text;
                    if (!text) return null;
                    return (
                      <li key={`${idx}-${text}`}>
                        <button
                          type="button"
                          onClick={() => void handleSelectSuggestion(suggestion)}
                          className="w-full text-left px-3.5 py-2.5 text-xs text-zinc-900 hover:bg-white/65 flex items-start gap-2 transition-colors cursor-pointer"
                        >
                          <MapPin className="w-3.5 h-3.5 text-[#8C6D46] shrink-0 mt-0.5" />
                          <span className="line-clamp-2">{text}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {/* Map Canvas Container with Explicit Non-Zero Height (CF2) */}
      {mapFailed ? (
        <div className="rounded-xl border border-white/75 bg-white/48 backdrop-blur-md p-5 text-center space-y-2">
          <p className="text-xs font-medium text-zinc-800">
            ไม่สามารถแสดงแผนที่แบบโต้ตอบได้ในขณะนี้
          </p>
          <p className="text-xs text-zinc-500">
            {property.addressSummary} · {property.district}, {property.province}
          </p>
          <a
            href={externalMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#143326]"
          >
            <span>ดูตำแหน่งบน Google Maps</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      ) : (
        <div className="relative w-full h-[300px] sm:h-[340px] rounded-xl overflow-hidden border border-white/75 bg-teal-950/10 shadow-[0_10px_28px_-16px_rgba(13,74,82,0.24)]">
          <GoogleMap
            id="property-detail-map"
            mapId="DEMO_MAP_ID"
            defaultCenter={propertyPoint ? { lat: propertyPoint.lat, lng: propertyPoint.lng } : THAILAND_DEFAULT_CENTER}
            defaultZoom={propertyPoint ? 15 : 6}
            gestureHandling="cooperative"
            mapTypeControl={false}
            streetViewControl={true}
            fullscreenControl={true}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            className="w-full h-full"
          >
            {propertyPoint && (
              <>
                <AdvancedMarker
                  ref={propertyMarkerRef}
                  position={{ lat: propertyPoint.lat, lng: propertyPoint.lng }}
                  title={propertyPoint.title}
                  onClick={() => {
                    setPropertyInfoOpen(true);
                    setSearchedInfoOpen(false);
                  }}
                >
                  <Pin
                    background="#1B4332"
                    borderColor="#143326"
                    glyphColor="#FAFAF8"
                    scale={1.15}
                  />
                </AdvancedMarker>

                {propertyInfoOpen && propertyMarker && (
                  <InfoWindow
                    anchor={propertyMarker}
                    maxWidth={260}
                    onCloseClick={() => setPropertyInfoOpen(false)}
                  >
                    <div className="p-0.5 space-y-1 text-zinc-900">
                      <p className="text-xs font-semibold leading-snug">{propertyPoint.title}</p>
                      <p className="text-[11px] text-zinc-600 leading-snug">
                        {propertyPoint.address}
                      </p>
                      <p className="text-[10px] text-zinc-400 font-mono">
                        {propertyPoint.source === 'saved'
                          ? 'พิกัดที่บันทึกไว้โดยผู้ประกาศ'
                          : 'ตำแหน่งประมาณการจาก Google Places'}
                      </p>
                    </div>
                  </InfoWindow>
                )}
              </>
            )}

            {searchedPoint && (
              <>
                <AdvancedMarker
                  ref={searchMarkerRef}
                  position={{ lat: searchedPoint.lat, lng: searchedPoint.lng }}
                  title={searchedPoint.title}
                  onClick={() => {
                    setSearchedInfoOpen(true);
                    setPropertyInfoOpen(false);
                  }}
                >
                  <Pin
                    background="#8C6D46"
                    borderColor="#6B5232"
                    glyphColor="#FAFAF8"
                    scale={1.05}
                  />
                </AdvancedMarker>

                {searchedInfoOpen && searchMarker && (
                  <InfoWindow
                    anchor={searchMarker}
                    maxWidth={260}
                    onCloseClick={() => setSearchedInfoOpen(false)}
                  >
                    <div className="p-0.5 space-y-1 text-zinc-900">
                      <p className="text-xs font-semibold leading-snug">{searchedPoint.title}</p>
                      {searchedPoint.address && (
                        <p className="text-[11px] text-zinc-600 leading-snug">
                          {searchedPoint.address}
                        </p>
                      )}
                      <p className="text-[10px] font-mono text-zinc-400">
                        {formatCoords(searchedPoint.lat, searchedPoint.lng)}
                      </p>
                    </div>
                  </InfoWindow>
                )}
              </>
            )}
          </GoogleMap>

          {resolvingProperty && !propertyPoint && (
            <div className="absolute top-3 left-3 z-10 ios-glass-subtle rounded-xl px-3 py-1.5 shadow-sm flex items-center gap-2 text-xs text-zinc-800">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1B4332]" />
              <span>กำลังระบุพิกัดโครงการจากที่อยู่...</span>
            </div>
          )}
        </div>
      )}

      {/* Action Bar Below Map */}
      {(searchedPoint || resolveNote || savedNotice) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="text-zinc-600">
            {savedNotice && (
              <span className="inline-flex items-center gap-1 text-[#1B4332] font-medium">
                <Check className="w-3.5 h-3.5" />
                บันทึกพิกัดใหม่ให้ประกาศเรียบร้อยแล้ว
              </span>
            )}
            {!savedNotice && resolveNote && (
              <span className="text-amber-800">{resolveNote}</span>
            )}
            {!savedNotice && !resolveNote && searchedPoint && (
              <span>
                กำลังแสดงหมุดค้นหา: <strong className="text-zinc-900">{searchedPoint.title}</strong>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {searchedPoint && canSaveCoordinates && onSaveCoordinates && (
              <button
                type="button"
                disabled={savingCoords}
                onClick={() => void handleSaveSearchedAsPropertyLocation()}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#143326] cursor-pointer disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{savingCoords ? 'กำลังบันทึก...' : 'ตั้งจุดนี้เป็นพิกัดทรัพย์สิน'}</span>
              </button>
            )}

            {searchedPoint && propertyPoint && (
              <button
                type="button"
                onClick={handleResetToProperty}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-white/60 hover:bg-white/85 border border-white/75 text-zinc-800 rounded-xl transition-colors cursor-pointer"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>กลับตำแหน่งทรัพย์สิน</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function PropertyLocationMap(props: PropertyLocationMapProps) {
  const apiKey = getGoogleMapsApiKey();

  if (!apiKey) {
    const externalUrl = buildGoogleMapsExternalUrl(props.property, null);
    return (
      <div className="ios-glass-subtle rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#1B4332]" />
            <h3 className="text-sm font-semibold text-zinc-900">ทำเลที่ตั้งโครงการ</h3>
          </div>
          <a
            href={externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-[#1B4332] hover:underline"
          >
            <span>เปิดใน Google Maps</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
        <p className="text-xs text-zinc-700">
          {props.property.addressSummary} · {props.property.district}, {props.property.province}
        </p>
      </div>
    );
  }

  return <PropertyLocationMapInner {...props} />;
}
