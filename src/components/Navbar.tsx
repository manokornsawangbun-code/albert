import { useState, useRef, useEffect } from 'react';
import {
  CalendarCheck,
  Download,
  FileSpreadsheet,
  HardDrive,
  LogOut,
  Menu,
  PlusCircle,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import { USER_ROLE_LABELS } from '../types/property';

export type AppView = 'catalog' | 'favorites' | 'inquiries' | 'roles';

export const BRAND_LOGO_URL = '/src/assets/images/mod_property_logo_1795843969127.jpg';

interface NavbarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  onOpenCreateProperty: () => void;
  onOpenGoogleSheets: () => void;
  onOpenImportGoogleSheets?: () => void;
  onOpenGoogleDrive?: () => void;
  isSheetsLinked?: boolean;
  favoritesCount: number;
  pendingInquiriesCount: number;
  ownInquiriesCount: number;
}

export function Navbar({
  activeView,
  onNavigate,
  onOpenCreateProperty,
  onOpenGoogleSheets,
  onOpenImportGoogleSheets,
  onOpenGoogleDrive,
  isSheetsLinked = false,
  favoritesCount,
  pendingInquiriesCount,
  ownInquiriesCount,
}: NavbarProps) {
  const {
    user,
    userPublic,
    userRole,
    isAdmin,
    canManageListings,
    isSigningIn,
    signInWithGoogle,
    signOutUser,
  } = useFirebase();
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const displayName = userPublic?.displayName || user?.displayName || user?.email?.split('@')[0] || 'บัญชีผู้ใช้';
  const canAccessInquiriesNav =
    canManageListings || (Boolean(user) && ownInquiriesCount > 0);

  const navLinkClass = (active: boolean) =>
    `relative py-1.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
      active
        ? 'text-zinc-900 after:absolute after:inset-x-0 after:-bottom-0.5 after:h-[1.5px] after:rounded-full after:bg-[#1B4332]'
        : 'text-zinc-600 hover:text-zinc-900'
    }`;

  return (
    <header className="sticky top-0 z-40 px-3 sm:px-6 pt-3 pb-1 pointer-events-none">
      <div className="pointer-events-auto max-w-[1200px] mx-auto px-4 sm:px-5 h-14 rounded-2xl ios-liquid-nav flex items-center justify-between gap-8">
        {/* Zone 1: Brand Emblem & Wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('catalog');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="inline-flex items-center gap-2.5 font-serif text-lg sm:text-xl font-semibold tracking-tight text-zinc-900 whitespace-nowrap shrink-0 group"
        >
          <span className="w-8 h-8 rounded-[9px] overflow-hidden ring-1 ring-black/10 shadow-[0_6px_14px_-4px_rgba(27,67,50,0.5)] bg-[#112A20] flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-[1.03]">
            {!logoError ? (
              <img
                src={BRAND_LOGO_URL}
                alt="โลโก้ Mod-Property"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="font-serif text-sm font-semibold text-[#D9C29C]">M</span>
            )}
          </span>
          <span>Mod-Property</span>
        </a>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav className="hidden md:flex items-center gap-8" aria-label="เมนูหลัก">
          <button
            type="button"
            onClick={() => onNavigate('catalog')}
            className={navLinkClass(activeView === 'catalog')}
          >
            โครงการทั้งหมด
          </button>
          <button
            type="button"
            onClick={() => onNavigate('favorites')}
            className={navLinkClass(activeView === 'favorites')}
          >
            รายการโปรด{user && favoritesCount > 0 ? ` (${favoritesCount})` : ''}
          </button>
          {canManageListings && (
            <button
              type="button"
              onClick={onOpenCreateProperty}
              className={navLinkClass(false)}
            >
              ลงประกาศขาย
            </button>
          )}
          {canAccessInquiriesNav && (
            <button
              type="button"
              onClick={() => onNavigate('inquiries')}
              className={navLinkClass(activeView === 'inquiries')}
            >
              {canManageListings
                ? `นัดชมโครงการ${user && pendingInquiriesCount > 0 ? ` (${pendingInquiriesCount})` : ''}`
                : `นัดชมของฉัน (${ownInquiriesCount})`}
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={() => onNavigate('roles')}
              className={navLinkClass(activeView === 'roles')}
            >
              จัดการสิทธิ์ผู้ใช้
            </button>
          )}
        </nav>

        {/* Zone 3: Google Sheets & Account Action */}
        <div className="flex items-center gap-2.5 shrink-0">
          {canManageListings && onOpenGoogleDrive && (
            <button
              type="button"
              onClick={onOpenGoogleDrive}
              title="จัดการไฟล์และโฟลเดอร์โครงการใน Google Drive"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-900 ios-glass-subtle hover:bg-white/75 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <HardDrive className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span>Google Drive</span>
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={onOpenGoogleSheets}
              title="เชื่อมโยงและซิงค์ข้อมูลกับ Google Sheets"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-900 ios-glass-subtle hover:bg-white/75 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#0F9D58] shrink-0" />
              <span>Google Sheets</span>
              {isSheetsLinked && (
                <span
                  aria-label="เชื่อมโยงแล้ว"
                  className="w-1.5 h-1.5 rounded-full bg-[#0F9D58] shrink-0"
                />
              )}
            </button>
          )}

          {!user ? (
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              disabled={isSigningIn}
              className="px-4 py-2 text-xs font-medium text-white bg-[#1B4332] rounded-xl shadow-[0_8px_20px_-8px_rgba(27,67,50,0.75)] hover:bg-[#143326] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              {isSigningIn ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบด้วย Gmail'}
            </button>
          ) : (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                className="flex items-center gap-2.5 px-3 py-1.5 text-xs font-medium text-zinc-900 bg-white/80 border border-white/90 rounded-xl shadow-[0_4px_12px_-6px_rgba(15,23,20,0.18)] hover:bg-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={displayName}
                    referrerPolicy="no-referrer"
                    className="w-5 h-5 rounded-full object-cover"
                  />
                ) : (
                  <span className="w-5 h-5 rounded-full bg-[#1B4332] text-white text-[11px] flex items-center justify-center">
                    {displayName.charAt(0).toUpperCase()}
                  </span>
                )}
                <span className="max-w-[130px] truncate">{displayName}</span>
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-2xl bg-[#F4FBFA]/94 backdrop-blur-2xl backdrop-saturate-180 border border-white/95 shadow-[0_20px_48px_-14px_rgba(12,42,38,0.32),inset_0_1px_0_rgba(255,255,255,0.95)] p-2.5 space-y-1.5 z-50">
                  <div className="px-2.5 pt-1 pb-2.5 border-b border-teal-900/10">
                    <p className="text-sm font-semibold text-zinc-900 truncate">{displayName}</p>
                    <p className="text-xs text-zinc-600 truncate">{user.email}</p>
                    <span
                      className={`mt-1.5 inline-block px-2 py-0.5 rounded-lg text-[11px] font-semibold border ${
                        isAdmin
                          ? 'bg-[#DCF4EC] text-[#1B4332] border-[#1B4332]/20'
                          : userRole === 'agent'
                          ? 'bg-amber-50 text-[#7A5C38] border-amber-200/80'
                          : 'bg-white/85 text-zinc-700 border-zinc-200/80'
                      }`}
                    >
                      สิทธิ์: {USER_ROLE_LABELS[userRole]}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onNavigate('inquiries');
                    }}
                    className="w-full flex items-center gap-2.5 text-left px-3 py-2.5 rounded-xl text-[13px] font-medium text-zinc-900 bg-white/85 hover:bg-white border border-teal-900/10 hover:border-[#1B4332]/35 shadow-2xs active:scale-[0.99] transition-all cursor-pointer"
                  >
                    <CalendarCheck className="w-4 h-4 text-[#1B4332] shrink-0" />
                    <span className="truncate">
                      {canManageListings
                        ? 'จัดการคำถามและนัดชมโครงการ'
                        : ownInquiriesCount > 0
                        ? `นัดชมโครงการของฉัน (${ownInquiriesCount})`
                        : 'ข้อมูลติดต่อส่วนตัว'}
                    </span>
                  </button>
                  {canManageListings && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenCreateProperty();
                      }}
                      className="w-full flex items-center gap-2.5 text-left px-3 py-2.5 rounded-xl text-[13px] font-medium text-zinc-900 bg-white/85 hover:bg-white border border-teal-900/10 hover:border-[#1B4332]/35 shadow-2xs active:scale-[0.99] transition-all cursor-pointer"
                    >
                      <PlusCircle className="w-4 h-4 text-[#1B4332] shrink-0" />
                      <span className="truncate">ลงประกาศขายอสังหาริมทรัพย์</span>
                    </button>
                  )}
                  {canManageListings && onOpenGoogleDrive && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenGoogleDrive();
                      }}
                      className="w-full flex items-center gap-2.5 text-left px-3 py-2.5 rounded-xl text-[13px] font-medium text-blue-950 bg-blue-50/80 hover:bg-blue-100/80 border border-blue-600/20 hover:border-blue-600/40 shadow-2xs active:scale-[0.99] transition-all cursor-pointer"
                    >
                      <HardDrive className="w-4 h-4 text-blue-600 shrink-0" />
                      <span className="truncate">จัดการไฟล์และเอกสาร (Google Drive)</span>
                    </button>
                  )}
                  {isAdmin && onOpenImportGoogleSheets && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenImportGoogleSheets();
                      }}
                      className="w-full flex items-center gap-2.5 text-left px-3 py-2.5 rounded-xl text-[13px] font-medium text-teal-950 bg-teal-50/85 hover:bg-teal-100/80 border border-teal-700/20 hover:border-teal-700/40 shadow-2xs active:scale-[0.99] transition-all cursor-pointer"
                    >
                      <Download className="w-4 h-4 text-teal-700 shrink-0" />
                      <span className="truncate">นำเข้าประกาศใหม่จาก Google Sheets</span>
                    </button>
                  )}
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onNavigate('roles');
                      }}
                      className="w-full flex items-center gap-2.5 text-left px-3 py-2.5 rounded-xl text-[13px] font-semibold text-[#143326] bg-[#DFF4ED]/90 hover:bg-[#D0EFE4] border border-[#1B4332]/20 hover:border-[#1B4332]/40 shadow-2xs active:scale-[0.99] transition-all cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4 text-[#1B4332] shrink-0" />
                      <span className="truncate">จัดการสิทธิ์ผู้ใช้ (Admin / Agent / ลูกค้า)</span>
                    </button>
                  )}
                  <div className="border-t border-teal-900/10 pt-1.5 mt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        void signOutUser();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-medium text-red-700 bg-red-50/85 hover:bg-red-100/95 border border-red-200/80 active:scale-[0.99] transition-all cursor-pointer"
                    >
                      <LogOut className="w-4 h-4 shrink-0" />
                      <span>ออกจากระบบ</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            aria-label="เปิดเมนูนำทาง"
            onClick={() => setMobileNavOpen((prev) => !prev)}
            className="md:hidden p-2 text-zinc-700 hover:text-zinc-900 cursor-pointer"
          >
            {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileNavOpen && (
        <div className="pointer-events-auto md:hidden mt-2 max-w-[1200px] mx-auto rounded-2xl ios-glass-panel px-5 py-3 flex flex-col gap-1">
          <button
            type="button"
            onClick={() => {
              onNavigate('catalog');
              setMobileNavOpen(false);
            }}
            className="text-left py-2 text-sm font-medium text-zinc-800"
          >
            โครงการทั้งหมด
          </button>
          <button
            type="button"
            onClick={() => {
              onNavigate('favorites');
              setMobileNavOpen(false);
            }}
            className="text-left py-2 text-sm font-medium text-zinc-800"
          >
            รายการโปรด{user && favoritesCount > 0 ? ` (${favoritesCount})` : ''}
          </button>
          {canManageListings && (
            <button
              type="button"
              onClick={() => {
                onOpenCreateProperty();
                setMobileNavOpen(false);
              }}
              className="text-left py-2 text-sm font-medium text-zinc-800"
            >
              ลงประกาศขาย
            </button>
          )}
          {canAccessInquiriesNav && (
            <button
              type="button"
              onClick={() => {
                onNavigate('inquiries');
                setMobileNavOpen(false);
              }}
              className="text-left py-2 text-sm font-medium text-zinc-800"
            >
              {canManageListings
                ? `นัดชมโครงการ${user && pendingInquiriesCount > 0 ? ` (${pendingInquiriesCount})` : ''}`
                : `นัดชมของฉัน (${ownInquiriesCount})`}
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                onNavigate('roles');
                setMobileNavOpen(false);
              }}
              className="text-left py-2 text-sm font-medium text-[#1B4332]"
            >
              จัดการสิทธิ์ผู้ใช้
            </button>
          )}
          {canManageListings && onOpenGoogleDrive && (
            <button
              type="button"
              onClick={() => {
                onOpenGoogleDrive();
                setMobileNavOpen(false);
              }}
              className="inline-flex items-center gap-2 text-left py-2 text-sm font-medium text-blue-700"
            >
              <HardDrive className="w-4 h-4" />
              <span>จัดการไฟล์ Google Drive</span>
            </button>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                onOpenGoogleSheets();
                setMobileNavOpen(false);
              }}
              className="inline-flex items-center gap-2 text-left py-2 text-sm font-medium text-[#0F9D58]"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>เชื่อมโยง Google Sheets</span>
            </button>
          )}
          {isAdmin && onOpenImportGoogleSheets && (
            <button
              type="button"
              onClick={() => {
                onOpenImportGoogleSheets();
                setMobileNavOpen(false);
              }}
              className="inline-flex items-center gap-2 text-left py-2 text-sm font-medium text-teal-800"
            >
              <Download className="w-4 h-4" />
              <span>นำเข้าประกาศใหม่จาก Google Sheets</span>
            </button>
          )}
        </div>
      )}
    </header>
  );
}
