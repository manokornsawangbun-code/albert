import { useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import {
  Building2,
  Check,
  CheckSquare,
  Download,
  FileSpreadsheet,
  Loader2,
  Minus,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { AdminRolesView } from './components/AdminRolesView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GoogleSheetsModal, type GoogleSheetsModalMode } from './components/GoogleSheetsModal';
import { HeroSection } from './components/HeroSection';
import { InquiriesAndProfileView } from './components/InquiriesAndProfileView';
import { BRAND_LOGO_URL, Navbar, type AppView } from './components/Navbar';
import { PropertyCard } from './components/PropertyCard';
import { PropertyDetailModal } from './components/PropertyDetailModal';
import { PropertyFormModal } from './components/PropertyFormModal';
import { PropertyPriceAnalytics } from './components/PropertyPriceAnalytics';
import { FirebaseProvider, useFirebase } from './contexts/FirebaseContext';
import { useModPropertyData, type PropertyFormInput } from './hooks/useModPropertyData';
import {
  formatTHB,
  PROPERTY_STATUS_LABELS,
  PROPERTY_TYPE_LABELS,
  type PropertyListing,
  type PropertyStatus,
  type PropertyType,
} from './types/property';
import { getGoogleMapsApiKey } from './utils/mapsQuota';

type SortOption = 'newest' | 'price-asc' | 'price-desc' | 'area-desc';

function ModPropertyApp() {
  const {
    user,
    userRole,
    isAdmin,
    canManageListings,
    authError,
    clearAuthError,
    signInWithGoogle,
  } = useFirebase();
  const {
    properties,
    nextProductCode,
    favorites,
    buyerInquiries,
    sellerInquiries,
    managedUsers,
    loadingUsers,
    loadingProperties,
    isSeeding,
    seedStarterCatalog,
    createProperty,
    createPropertyWithCode,
    updateProperty,
    updatePropertyLocation,
    updatePropertyStatus,
    bulkUpdatePropertyStatus,
    updatePropertyVisibility,
    updateDeedPublic,
    getPrivateDeedImages,
    getAdminProjectSecret,
    saveAdminProjectSecret,
    deleteProperty,
    toggleFavorite,
    createInquiry,
    updateInquiryStatus,
    updateInquiryDate,
    updateUserRole,
  } = useModPropertyData();

  const [activeView, setActiveView] = useState<AppView>('catalog');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState<PropertyType | 'all'>('all');
  const [selectedProvince, setSelectedProvince] = useState<string>('all');
  const [onlyMine, setOnlyMine] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>('newest');

  const [selectedPropertyId, setSelectedPropertyId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('property');
  });
  const [formOpen, setFormOpen] = useState(false);
  const [editingProperty, setEditingProperty] = useState<PropertyListing | null>(null);
  const [sheetsModalOpen, setSheetsModalOpen] = useState(false);
  const [sheetsModalMode, setSheetsModalMode] = useState<GoogleSheetsModalMode>('overview');
  const [isSheetsLinked, setIsSheetsLinked] = useState(false);

  // Admin catalog bulk status selection state
  const [bulkSelectMode, setBulkSelectMode] = useState(false);
  const [selectedBulkIds, setSelectedBulkIds] = useState<Set<string>>(() => new Set());
  const [bulkUpdatingStatus, setBulkUpdatingStatus] = useState<PropertyStatus | null>(null);
  const [bulkNotice, setBulkNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  function openGoogleSheets(mode: GoogleSheetsModalMode = 'overview') {
    if (!isAdmin) return;
    setSheetsModalMode(mode);
    setSheetsModalOpen(true);
  }

  useEffect(() => {
    if (!isAdmin) {
      setBulkSelectMode(false);
      setSelectedBulkIds((prev) => (prev.size === 0 ? prev : new Set()));
      setBulkNotice(null);
      return;
    }
    const existingIds = new Set(properties.map((p) => p.id));
    setSelectedBulkIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (existingIds.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [isAdmin, properties]);

  useEffect(() => {
    if (!bulkNotice || bulkNotice.type !== 'success') return;
    const timer = window.setTimeout(() => setBulkNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [bulkNotice]);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (selectedPropertyId) {
      url.searchParams.set('property', selectedPropertyId);
    } else {
      url.searchParams.delete('property');
    }
    window.history.replaceState({}, '', url.toString());
  }, [selectedPropertyId]);

  const catalogRef = useRef<HTMLElement>(null);

  const provinces = useMemo(() => {
    const set = new Set<string>();
    for (const p of properties) {
      if (p.province) set.add(p.province);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [properties]);

  const favoriteIds = useMemo(
    () => new Set(favorites.map((f) => f.propertyId)),
    [favorites]
  );

  const filteredProperties = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = properties.filter((p) => {
      if (canManageListings && onlyMine && user && p.ownerId !== user.uid) return false;
      if (selectedType !== 'all' && p.propertyType !== selectedType) return false;
      if (selectedProvince !== 'all' && p.province !== selectedProvince) return false;
      if (q) {
        const haystack = `${p.productCode || ''} ${p.title} ${p.district} ${p.province} ${p.addressSummary} ${p.description}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'price-asc') return a.price - b.price;
      if (sortBy === 'price-desc') return b.price - a.price;
      if (sortBy === 'area-desc') return b.areaSqm - a.areaSqm;
      return (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0);
    });
  }, [properties, canManageListings, onlyMine, user, selectedType, selectedProvince, searchQuery, sortBy]);

  const heroSlides = useMemo(() => {
    const publicItems = properties.filter((p) => p.visibility === 'public');
    const source = publicItems.length > 0 ? publicItems : properties;
    return [...source].sort((a, b) => {
      const bSec = b.createdAt?.seconds ?? 0;
      const aSec = a.createdAt?.seconds ?? 0;
      return bSec - aSec;
    });
  }, [properties]);

  const selectedProperty = useMemo(
    () => properties.find((p) => p.id === selectedPropertyId) || null,
    [properties, selectedPropertyId]
  );

  const totalAvailable = useMemo(
    () => properties.filter((p) => p.status === 'available').length,
    [properties]
  );

  const totalPortfolioValue = useMemo(
    () => properties.reduce((acc, p) => acc + p.price, 0),
    [properties]
  );

  const userListingCount = useMemo(
    () => (user ? properties.filter((p) => p.ownerId === user.uid).length : 0),
    [properties, user]
  );

  const pendingInquiriesCount = useMemo(() => {
    const pendingIds = new Set<string>();
    for (const item of buyerInquiries) {
      if (item.status === 'pending') pendingIds.add(item.id);
    }
    for (const item of sellerInquiries) {
      if (item.status === 'pending') pendingIds.add(item.id);
    }
    return pendingIds.size;
  }, [buyerInquiries, sellerInquiries]);

  function handleExploreCatalog() {
    setActiveView('catalog');
    setTimeout(() => {
      catalogRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 50);
  }

  async function handleFavoriteClick(property: PropertyListing) {
    if (!user) {
      await signInWithGoogle();
      return;
    }
    await toggleFavorite(property);
  }

  async function handleSaveProperty(input: PropertyFormInput, editingId?: string) {
    if (editingId) {
      await updateProperty(editingId, input);
    } else {
      const newId = await createProperty(input);
      setSelectedPropertyId(newId);
    }
  }

  const visibleFilteredIds = useMemo(
    () => filteredProperties.map((p) => p.id),
    [filteredProperties]
  );

  const selectedVisibleCount = useMemo(
    () => visibleFilteredIds.filter((id) => selectedBulkIds.has(id)).length,
    [visibleFilteredIds, selectedBulkIds]
  );

  const allVisibleSelected =
    visibleFilteredIds.length > 0 && selectedVisibleCount === visibleFilteredIds.length;
  const someVisibleSelected = selectedVisibleCount > 0 && !allVisibleSelected;

  function handleToggleBulkSelect(propertyId: string) {
    if (!isAdmin) return;
    setBulkNotice(null);
    setSelectedBulkIds((prev) => {
      const next = new Set(prev);
      if (next.has(propertyId)) {
        next.delete(propertyId);
      } else {
        next.add(propertyId);
      }
      return next;
    });
  }

  function handleToggleSelectAllVisible() {
    if (!isAdmin) return;
    setBulkNotice(null);
    setSelectedBulkIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const id of visibleFilteredIds) next.delete(id);
      } else {
        for (const id of visibleFilteredIds) next.add(id);
      }
      return next;
    });
  }

  function handleExitBulkMode() {
    setBulkSelectMode(false);
    setSelectedBulkIds(new Set());
  }

  async function handleBulkStatusChange(targetStatus: PropertyStatus) {
    if (!isAdmin || selectedBulkIds.size === 0 || bulkUpdatingStatus) return;
    const ids = Array.from(selectedBulkIds);
    setBulkUpdatingStatus(targetStatus);
    setBulkNotice(null);
    try {
      const updatedCount = await bulkUpdatePropertyStatus(ids, targetStatus);
      setSelectedBulkIds(new Set());
      setBulkSelectMode(false);
      setBulkNotice({
        type: 'success',
        message: `อัปเดตสถานะ ${updatedCount} รายการเป็น "${PROPERTY_STATUS_LABELS[targetStatus]}" เรียบร้อยแล้ว`,
      });
    } catch (err) {
      setBulkNotice({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'ไม่สามารถอัปเดตสถานะหลายรายการได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง',
      });
    } finally {
      setBulkUpdatingStatus(null);
    }
  }

  return (
    <div id="top" className="relative isolate min-h-screen flex flex-col bg-[#EEF7F6] text-zinc-900 overflow-x-clip">
      {/* iOS 26-27 Liquid Glass Ambient Wallpaper Layer */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <img
          src="/src/assets/images/ios26_ambient_backdrop_1795843970994.jpg"
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-center scale-[1.03] opacity-95"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#ECFAF8]/42 via-[#E4F6F6]/18 to-[#E8F6F5]/46" />
        <div className="absolute -top-24 right-[-6%] w-[520px] h-[520px] rounded-full bg-teal-300/24 blur-[110px]" />
        <div className="absolute top-[36%] left-[-10%] w-[480px] h-[480px] rounded-full bg-cyan-200/28 blur-[120px]" />
        <div className="absolute bottom-[-12%] right-[14%] w-[460px] h-[460px] rounded-full bg-emerald-200/24 blur-[115px]" />
      </div>
      <Navbar
        activeView={activeView}
        onNavigate={(view) => {
          setActiveView(view);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenCreateProperty={() => {
          if (!canManageListings) return;
          setEditingProperty(null);
          setFormOpen(true);
        }}
        onOpenGoogleSheets={() => openGoogleSheets('overview')}
        onOpenImportGoogleSheets={() => openGoogleSheets('import')}
        isSheetsLinked={isSheetsLinked}
        favoritesCount={favorites.length}
        pendingInquiriesCount={pendingInquiriesCount}
        ownInquiriesCount={buyerInquiries.length}
      />

      {authError && (
        <div className="bg-red-50 border-b border-red-200 px-6 py-2.5">
          <div className="max-w-[1200px] mx-auto flex items-center justify-between gap-4 text-xs text-red-800">
            <span>{authError}</span>
            <button
              type="button"
              onClick={clearAuthError}
              className="font-medium underline cursor-pointer shrink-0"
            >
              ปิดข้อความ
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {activeView === 'catalog' && (
          <>
            <HeroSection
              featuredProperties={heroSlides}
              totalAvailable={totalAvailable}
              totalPortfolioValue={totalPortfolioValue}
              provinceCount={provinces.length}
              userListingCount={userListingCount}
              buyerInquiryCount={buyerInquiries.length}
              userRole={userRole}
              canManageListings={canManageListings}
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
              selectedType={selectedType}
              onSelectedTypeChange={setSelectedType}
              onExploreCatalog={handleExploreCatalog}
              onOpenFeatured={(p) => setSelectedPropertyId(p.id)}
              onOpenCreateProperty={() => {
                if (!canManageListings) return;
                setEditingProperty(null);
                setFormOpen(true);
              }}
            />

            {/* Featured Collection Grid */}
            <section ref={catalogRef} className="max-w-[1200px] mx-auto px-6 py-8 space-y-8">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
                <div className="space-y-1">
                  <h2 className="text-2xl font-semibold text-zinc-900">
                    โครงการและอสังหาริมทรัพย์คัดสรร
                  </h2>
                  <p className="text-sm text-zinc-500">
                    แสดง {filteredProperties.length} รายการจากฐานข้อมูล Mod-Property
                  </p>
                </div>

                {/* Filter Controls Bar */}
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1 p-1 ios-segmented-track rounded-xl overflow-x-auto max-w-full">
                    <button
                      type="button"
                      onClick={() => setSelectedType('all')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
                        selectedType === 'all'
                          ? 'bg-white/95 text-zinc-900 shadow-sm'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      ทั้งหมด
                    </button>
                    {(Object.keys(PROPERTY_TYPE_LABELS) as PropertyType[]).map((typeKey) => (
                      <button
                        key={typeKey}
                        type="button"
                        onClick={() => setSelectedType(typeKey)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
                          selectedType === typeKey
                            ? 'bg-white/95 text-zinc-900 shadow-sm'
                            : 'text-zinc-600 hover:text-zinc-900'
                        }`}
                      >
                        {PROPERTY_TYPE_LABELS[typeKey]}
                      </button>
                    ))}
                  </div>

                  {provinces.length > 0 && (
                    <select
                      aria-label="กรองตามจังหวัด"
                      value={selectedProvince}
                      onChange={(e) => setSelectedProvince(e.target.value)}
                      className="px-3 py-2 text-xs font-medium ios-glass-subtle rounded-xl text-zinc-800 focus:outline-none focus:border-[#1B4332]"
                    >
                      <option value="all">ทุกจังหวัด</option>
                      {provinces.map((prov) => (
                        <option key={prov} value={prov}>
                          {prov}
                        </option>
                      ))}
                    </select>
                  )}

                  <select
                    aria-label="เรียงลำดับ"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    className="px-3 py-2 text-xs font-medium ios-glass-subtle rounded-xl text-zinc-800 focus:outline-none focus:border-[#1B4332]"
                  >
                    <option value="newest">เรียงตาม: ใหม่ล่าสุด</option>
                    <option value="price-asc">ราคา: ต่ำไปสูง</option>
                    <option value="price-desc">ราคา: สูงไปต่ำ</option>
                    <option value="area-desc">พื้นที่ใช้สอยมากสุด</option>
                  </select>

                  {canManageListings && user && (
                    <button
                      type="button"
                      onClick={() => setOnlyMine((prev) => !prev)}
                      className={`px-3 py-2 text-xs font-medium rounded-xl border whitespace-nowrap transition-colors cursor-pointer ${
                        onlyMine
                          ? 'bg-[#1B4332] text-white border-[#1B4332] shadow-sm'
                          : 'ios-glass-subtle text-zinc-800 hover:bg-white/80'
                      }`}
                    >
                      เฉพาะประกาศของฉัน
                    </button>
                  )}

                  {isAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setBulkNotice(null);
                          if (bulkSelectMode) {
                            handleExitBulkMode();
                          } else {
                            setBulkSelectMode(true);
                          }
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl border whitespace-nowrap transition-colors cursor-pointer ${
                          bulkSelectMode || selectedBulkIds.size > 0
                            ? 'bg-[#1B4332] text-white border-[#1B4332] shadow-sm'
                            : 'ios-glass-subtle text-zinc-900 border-white/80 hover:bg-white/80'
                        }`}
                      >
                        <CheckSquare className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {selectedBulkIds.size > 0
                            ? `เลือกหลายรายการ (${selectedBulkIds.size})`
                            : 'เลือกหลายรายการ'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openGoogleSheets('overview')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl ios-glass-subtle text-zinc-900 hover:bg-white/80 whitespace-nowrap transition-colors cursor-pointer"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-[#0F9D58] shrink-0" />
                        <span>เชื่อมโยง Google Sheets</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openGoogleSheets('import')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl bg-teal-800 hover:bg-teal-900 text-white shadow-sm whitespace-nowrap transition-colors cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 shrink-0" />
                        <span>นำเข้าประกาศใหม่จาก Google Sheets</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Admin Bulk Action Bar & Status Feedback */}
              {isAdmin && bulkNotice && (
                <div
                  role="status"
                  className={`flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border text-xs font-medium backdrop-blur-md ${
                    bulkNotice.type === 'success'
                      ? 'bg-emerald-50/90 border-emerald-200 text-[#1B4332]'
                      : 'bg-red-50/90 border-red-200 text-red-800'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    {bulkNotice.type === 'success' && (
                      <Check className="w-4 h-4 text-[#0F9D58] shrink-0" />
                    )}
                    <span>{bulkNotice.message}</span>
                  </span>
                  <button
                    type="button"
                    aria-label="ปิดข้อความแจ้งเตือน"
                    onClick={() => setBulkNotice(null)}
                    className="p-1 rounded-lg hover:bg-black/5 cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {isAdmin && (bulkSelectMode || selectedBulkIds.size > 0) && (
                <div className="sticky top-[74px] z-30 ios-glass-panel border border-[#1B4332]/25 rounded-2xl px-4 py-3 shadow-[0_14px_34px_-14px_rgba(12,48,40,0.28)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={visibleFilteredIds.length === 0 || Boolean(bulkUpdatingStatus)}
                      onClick={handleToggleSelectAllVisible}
                      className="inline-flex items-center gap-2 text-xs font-medium text-zinc-900 hover:text-[#1B4332] cursor-pointer disabled:opacity-50"
                    >
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
                          allVisibleSelected || someVisibleSelected
                            ? 'bg-[#1B4332] border-[#1B4332] text-white'
                            : 'bg-white border-zinc-300 text-transparent'
                        }`}
                      >
                        {allVisibleSelected ? (
                          <Check className="w-3.5 h-3.5 stroke-[2.75]" />
                        ) : someVisibleSelected ? (
                          <Minus className="w-3.5 h-3.5 stroke-[2.75]" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                      </span>
                      <span>
                        {allVisibleSelected
                          ? `ยกเลิกเลือกทั้งหมด (${visibleFilteredIds.length})`
                          : `เลือกทั้งหมดในหน้านี้ (${visibleFilteredIds.length})`}
                      </span>
                    </button>

                    <span className="text-xs text-zinc-600 tabular-nums">
                      เลือกแล้ว{' '}
                      <strong className="text-zinc-900">{selectedBulkIds.size}</strong> รายการ
                    </span>

                    {selectedBulkIds.size > 0 && (
                      <button
                        type="button"
                        disabled={Boolean(bulkUpdatingStatus)}
                        onClick={() => setSelectedBulkIds(new Set())}
                        className="text-xs font-medium text-zinc-600 hover:text-zinc-900 underline underline-offset-2 cursor-pointer disabled:opacity-50"
                      >
                        ล้างที่เลือก
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-zinc-700 mr-0.5">
                      เปลี่ยนสถานะเป็น:
                    </span>
                    {(
                      [
                        {
                          status: 'available' as PropertyStatus,
                          label: PROPERTY_STATUS_LABELS.available,
                          activeClass:
                            'bg-[#1B4332] hover:bg-[#143326] text-white border-[#1B4332]',
                        },
                        {
                          status: 'reserved' as PropertyStatus,
                          label: PROPERTY_STATUS_LABELS.reserved,
                          activeClass:
                            'bg-amber-700 hover:bg-amber-800 text-white border-amber-700',
                        },
                        {
                          status: 'sold' as PropertyStatus,
                          label: PROPERTY_STATUS_LABELS.sold,
                          activeClass:
                            'bg-zinc-900 hover:bg-zinc-800 text-white border-zinc-900',
                        },
                      ] as const
                    ).map((item) => {
                      const isRunning = bulkUpdatingStatus === item.status;
                      return (
                        <button
                          key={item.status}
                          type="button"
                          disabled={selectedBulkIds.size === 0 || Boolean(bulkUpdatingStatus)}
                          onClick={() => void handleBulkStatusChange(item.status)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border shadow-2xs transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${item.activeClass}`}
                        >
                          {isRunning && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          <span>{item.label}</span>
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      aria-label="ออกจากโหมดเลือกหลายรายการ"
                      disabled={Boolean(bulkUpdatingStatus)}
                      onClick={handleExitBulkMode}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:text-zinc-900 bg-white/75 hover:bg-white border border-white/90 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>ปิด</span>
                    </button>
                  </div>
                </div>
              )}

              {loadingProperties || isSeeding ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                  {[1, 2, 3].map((n) => (
                    <div
                      key={n}
                      className="bg-white border border-stone-200 rounded-xl overflow-hidden animate-pulse"
                    >
                      <div className="aspect-[4/3] bg-stone-200" />
                      <div className="p-5 space-y-3">
                        <div className="h-3 w-1/2 bg-stone-200 rounded" />
                        <div className="h-5 w-3/4 bg-stone-200 rounded" />
                        <div className="h-4 w-1/3 bg-stone-200 rounded pt-2" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : filteredProperties.length === 0 ? (
                <div className="bg-white border border-stone-200 rounded-xl p-12 text-center space-y-4">
                  <Building2 className="w-10 h-10 text-zinc-400 mx-auto stroke-[1.5]" />
                  <div className="space-y-1">
                    <h3 className="text-lg font-semibold text-zinc-900">
                      {properties.length === 0
                        ? 'ยังไม่มีประกาศในฐานข้อมูล Firebase'
                        : 'ไม่พบอสังหาริมทรัพย์ที่ตรงกับเงื่อนไขการค้นหา'}
                    </h3>
                    <p className="text-sm text-zinc-500 max-w-md mx-auto">
                      {properties.length === 0
                        ? canManageListings
                          ? 'คุณสามารถเริ่มสร้างประกาศใหม่เข้าสู่ฐานข้อมูล Mod-Property ได้ทันที'
                          : 'ขณะนี้ยังไม่มีโครงการที่เผยแพร่ในระบบ กรุณารอผู้ดูแลระบบหรือนายหน้าอัปเดตรายการโครงการ'
                        : 'ลองเปลี่ยนคำค้นหา ประเภทอสังหาริมทรัพย์ หรือล้างตัวกรองเพื่อดูรายการทั้งหมด'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                    {properties.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setSelectedType('all');
                          setSelectedProvince('all');
                          setOnlyMine(false);
                        }}
                        className="px-4 py-2 text-sm font-medium bg-stone-100 hover:bg-stone-200 text-zinc-900 rounded-lg cursor-pointer"
                      >
                        แสดงประกาศทั้งหมด
                      </button>
                    ) : canManageListings ? (
                      <>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => void seedStarterCatalog()}
                            className="px-5 py-2.5 text-sm font-medium bg-[#1B4332] text-white rounded-lg hover:bg-[#143326] cursor-pointer"
                          >
                            นำเข้าโครงการตัวอย่าง 6 รายการลง Firebase
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingProperty(null);
                            setFormOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-medium bg-white border border-stone-300 text-zinc-900 rounded-lg hover:bg-stone-50 cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          <span>ลงประกาศใหม่ด้วยตนเอง</span>
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                  {filteredProperties.map((property) => (
                    <PropertyCard
                      key={property.id}
                      property={property}
                      isFavorited={favoriteIds.has(property.id)}
                      onSelect={(p) => setSelectedPropertyId(p.id)}
                      onToggleFavorite={(p) => void handleFavoriteClick(p)}
                      selectable={isAdmin}
                      bulkSelectMode={bulkSelectMode}
                      isSelected={selectedBulkIds.has(property.id)}
                      onToggleSelect={handleToggleBulkSelect}
                    />
                  ))}
                </div>
              )}
            </section>

            <PropertyPriceAnalytics
              properties={properties}
              loading={loadingProperties || isSeeding}
              selectedType={selectedType}
              onSelectType={setSelectedType}
            />

            {/* Editorial Value Proposition Section */}
            <section className="max-w-[1200px] mx-auto px-6 py-12">
              <div className="ios-glass-panel rounded-3xl p-8 sm:p-10 grid grid-cols-1 md:grid-cols-3 gap-10">
                <div className="space-y-2">
                  <p className="text-xs font-medium text-[#8C6D46]">01. คัดกรองคุณภาพ</p>
                  <h3 className="text-base font-semibold text-zinc-900">
                    ข้อมูลอสังหาฯ โปร่งใสและตรวจสอบได้
                  </h3>
                  <p className="text-sm text-zinc-600 leading-relaxed">
                    ทุกรายการระบุพื้นที่ใช้สอย ขนาดที่ดิน และสถานะการขายอย่างชัดเจน พร้อมข้อมูลวิเคราะห์ราคาตลาดตามประเภท
                  </p>
                </div>
                <div className="space-y-2">
                  <p className="text-xs font-medium text-[#8C6D46]">02. ยืนยันตัวตนด้วย Gmail</p>
                  <h3 className="text-base font-semibold text-zinc-900">
                    ปลอดภัยด้วยการแยกข้อมูลส่วนบุคคล
                  </h3>
                  <p className="text-sm text-zinc-600 leading-relaxed">
                    เข้าสู่ระบบรวดเร็วด้วยบัญชี Google พร้อมแยกจัดเก็บข้อมูลติดต่อส่วนตัวและคำขอนัดชมอย่างรัดกุมในฐานข้อมูล Firebase
                  </p>
                </div>
                <div className="space-y-2">
                  <p className="text-xs font-medium text-[#8C6D46]">03. นัดชมและสอบถามโดยตรง</p>
                  <h3 className="text-base font-semibold text-zinc-900">
                    ส่งคำถามและนัดเข้าชมโครงการแบบเรียลไทม์
                  </h3>
                  <p className="text-sm text-zinc-600 leading-relaxed">
                    ผู้สนใจสามารถเข้าชมรายละเอียดโครงการ พิกัดแผนที่ และส่งคำถามหรือนัดหมายเข้าชมถึงผู้ดูแลโครงการได้ทันที
                  </p>
                </div>
              </div>
            </section>
          </>
        )}

        {activeView === 'favorites' && (
          <section className="max-w-[1200px] mx-auto px-6 py-10 space-y-6">
            <div className="border-b border-stone-200 pb-4">
              <h2 className="text-2xl font-semibold text-zinc-900">รายการโปรดที่บันทึกไว้</h2>
              <p className="text-sm text-zinc-500 mt-0.5">
                รวบรวมอสังหาริมทรัพย์ที่คุณสนใจไว้เปรียบเทียบและนัดหมายเข้าชม
              </p>
            </div>

            {!user ? (
              <div className="bg-white border border-stone-200 rounded-xl p-10 text-center max-w-xl mx-auto space-y-4">
                <h3 className="text-lg font-semibold text-zinc-900">
                  เข้าสู่ระบบด้วย Gmail เพื่อดูรายการโปรด
                </h3>
                <p className="text-sm text-zinc-600">
                  บันทึกโครงการที่คุณสนใจไว้ในบัญชีส่วนตัวเพื่อเข้าถึงได้จากทุกอุปกรณ์
                </p>
                <button
                  type="button"
                  onClick={() => void signInWithGoogle()}
                  className="px-6 py-2.5 bg-[#1B4332] text-white text-sm font-medium rounded-lg hover:bg-[#143326] cursor-pointer"
                >
                  เข้าสู่ระบบด้วย Gmail
                </button>
              </div>
            ) : favorites.length === 0 ? (
              <div className="bg-white border border-stone-200 rounded-xl p-12 text-center space-y-3">
                <p className="text-base font-medium text-zinc-900">
                  ยังไม่มีรายการโปรดที่บันทึกไว้
                </p>
                <p className="text-sm text-zinc-500">
                  กดไอคอนหัวใจบนการ์ดโครงการเพื่อบันทึกไว้กลับมาดูภายหลัง
                </p>
                <button
                  type="button"
                  onClick={() => setActiveView('catalog')}
                  className="px-5 py-2.5 bg-[#1B4332] text-white text-sm font-medium rounded-lg hover:bg-[#143326] cursor-pointer"
                >
                  สำรวจโครงการทั้งหมด
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                {favorites.map((fav) => {
                  const fullProp = properties.find((p) => p.id === fav.propertyId);
                  if (fullProp) {
                    return (
                      <PropertyCard
                        key={fav.propertyId}
                        property={fullProp}
                        isFavorited
                        onSelect={(p) => setSelectedPropertyId(p.id)}
                        onToggleFavorite={(p) => void toggleFavorite(p)}
                      />
                    );
                  }
                  return (
                    <div
                      key={fav.propertyId}
                      className="bg-white border border-stone-200 rounded-xl overflow-hidden flex flex-col justify-between"
                    >
                      <div className="aspect-[4/3] bg-stone-100 overflow-hidden">
                        <img
                          src={fav.propertyImageUrl}
                          alt={fav.propertyTitle}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="p-5 space-y-2">
                        <p className="text-xs text-zinc-500">{fav.propertyDistrict}</p>
                        <h3 className="text-base font-semibold text-zinc-900 line-clamp-1">
                          {fav.propertyTitle}
                        </h3>
                        <div className="pt-2 border-t border-stone-100 flex items-center justify-between">
                          <span className="text-base font-semibold tabular-nums text-zinc-900">
                            {fav.propertyPrice > 0 ? formatTHB(fav.propertyPrice) : 'สอบถามราคา'}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void toggleFavorite({
                                id: fav.propertyId,
                              } as PropertyListing)
                            }
                            className="inline-flex items-center gap-1 text-xs text-red-700 hover:underline cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>นำออก</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {activeView === 'inquiries' && (
          <InquiriesAndProfileView
            properties={properties}
            buyerInquiries={buyerInquiries}
            sellerInquiries={canManageListings ? sellerInquiries : []}
            onUpdateInquiryStatus={updateInquiryStatus}
            onUpdateInquiryDate={updateInquiryDate}
            onOpenPropertyById={(id) => {
              setSelectedPropertyId(id);
            }}
          />
        )}

        {activeView === 'roles' && (
          <AdminRolesView
            managedUsers={managedUsers}
            loadingUsers={loadingUsers}
            onUpdateUserRole={updateUserRole}
            onBackToCatalog={() => setActiveView('catalog')}
          />
        )}
      </main>

      <footer className="border-t border-white/70 bg-[#E8F8F7]/42 backdrop-blur-2xl backdrop-saturate-180 mt-auto">
        <div className="max-w-[1200px] mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="w-7 h-7 rounded-[8px] overflow-hidden ring-1 ring-black/10 shadow-sm bg-[#112A20] shrink-0">
              <img
                src={BRAND_LOGO_URL}
                alt="โลโก้ Mod-Property"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </span>
            <span className="font-serif text-lg font-semibold text-zinc-900">
              Mod-Property
            </span>
            <span aria-hidden="true" className="text-stone-300">
              ·
            </span>
            <span className="text-xs text-zinc-500">
              © 2026 Mod-Property Real Estate
            </span>
          </div>
          <div className="flex items-center gap-6 text-xs text-zinc-600">
            <button
              type="button"
              onClick={() => {
                setActiveView('catalog');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="hover:text-zinc-900 cursor-pointer"
            >
              โครงการทั้งหมด
            </button>
            {canManageListings && (
              <button
                type="button"
                onClick={() => {
                  setEditingProperty(null);
                  setFormOpen(true);
                }}
                className="hover:text-zinc-900 cursor-pointer"
              >
                ลงประกาศขาย
              </button>
            )}
            {(canManageListings || (Boolean(user) && buyerInquiries.length > 0)) && (
              <button
                type="button"
                onClick={() => {
                  setActiveView('inquiries');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="hover:text-zinc-900 cursor-pointer"
              >
                {canManageListings ? 'นัดชมโครงการ' : 'นัดชมของฉัน'}
              </button>
            )}
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setActiveView('roles');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="hover:text-zinc-900 cursor-pointer"
              >
                จัดการสิทธิ์ผู้ใช้
              </button>
            )}
          </div>
        </div>
      </footer>

      <PropertyDetailModal
        property={selectedProperty}
        isFavorited={Boolean(selectedProperty && favoriteIds.has(selectedProperty.id))}
        onClose={() => setSelectedPropertyId(null)}
        onToggleFavorite={(p) => void handleFavoriteClick(p)}
        onCreateInquiry={createInquiry}
        onUpdateStatus={updatePropertyStatus}
        onUpdateVisibility={updatePropertyVisibility}
        onUpdateDeedPublic={updateDeedPublic}
        loadPrivateDeedImages={getPrivateDeedImages}
        loadAdminProjectSecret={getAdminProjectSecret}
        onSaveAdminProjectSecret={saveAdminProjectSecret}
        onUpdateLocation={updatePropertyLocation}
        onEditProperty={(p) => {
          if (!canManageListings) return;
          if (!isAdmin && p.ownerId !== user?.uid) return;
          setSelectedPropertyId(null);
          setEditingProperty(p);
          setFormOpen(true);
        }}
        onDeleteProperty={deleteProperty}
      />

      <PropertyFormModal
        isOpen={formOpen}
        editingProperty={editingProperty}
        nextProductCode={nextProductCode}
        loadPrivateDeedImages={getPrivateDeedImages}
        loadAdminProjectSecret={getAdminProjectSecret}
        onClose={() => {
          setFormOpen(false);
          setEditingProperty(null);
        }}
        onSave={handleSaveProperty}
      />

      {isAdmin && (
        <GoogleSheetsModal
          isOpen={sheetsModalOpen}
          initialMode={sheetsModalMode}
          onClose={() => setSheetsModalOpen(false)}
          allProperties={properties}
          filteredProperties={filteredProperties}
          inquiries={sellerInquiries}
          loadAdminProjectSecret={getAdminProjectSecret}
          onImportProperty={createPropertyWithCode}
          onOpenImportedProperty={(propertyId) => {
            setSheetsModalOpen(false);
            setSelectedPropertyId(propertyId);
          }}
          onLinkedStateChange={setIsSheetsLinked}
        />
      )}
    </div>
  );
}

export default function App() {
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const mapsApiKey = getGoogleMapsApiKey();

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const appTree = (
    <FirebaseProvider>
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      <ModPropertyApp />
    </FirebaseProvider>
  );

  return (
    <ErrorBoundary>
      {mapsApiKey ? (
        <APIProvider
          apiKey={mapsApiKey}
          language="th"
          region="TH"
          libraries={['places', 'marker']}
        >
          {appTree}
        </APIProvider>
      ) : (
        appTree
      )}
    </ErrorBoundary>
  );
}
