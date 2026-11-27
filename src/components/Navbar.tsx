import { useState, useRef, useEffect } from 'react';
import { LogOut, Menu, X } from 'lucide-react';
import { useFirebase } from '../contexts/FirebaseContext';
import { USER_ROLE_LABELS } from '../types/property';

export type AppView = 'catalog' | 'favorites' | 'inquiries' | 'roles';

interface NavbarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  onOpenCreateProperty: () => void;
  favoritesCount: number;
  pendingInquiriesCount: number;
}

export function Navbar({
  activeView,
  onNavigate,
  onOpenCreateProperty,
  favoritesCount,
  pendingInquiriesCount,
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

  const navLinkClass = (active: boolean) =>
    `relative py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
      active
        ? 'text-zinc-900 after:absolute after:inset-x-0 after:-bottom-0.5 after:h-px after:bg-[#1B4332]'
        : 'text-zinc-600 hover:text-zinc-900'
    }`;

  return (
    <header className="sticky top-0 z-40 bg-[#FAFAF8]/95 backdrop-blur-sm border-b border-stone-200">
      <div className="max-w-[1200px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-element Brand Wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('catalog');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="font-serif text-xl font-semibold tracking-tight text-zinc-900 whitespace-nowrap shrink-0"
        >
          Mod-Property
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
          <button
            type="button"
            onClick={() => onNavigate('inquiries')}
            className={navLinkClass(activeView === 'inquiries')}
          >
            นัดชมโครงการ{user && pendingInquiriesCount > 0 ? ` (${pendingInquiriesCount})` : ''}
          </button>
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

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          {!user ? (
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              disabled={isSigningIn}
              className="px-4 py-2 text-xs font-medium text-white bg-[#1B4332] rounded-lg hover:bg-[#143326] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              {isSigningIn ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบด้วย Gmail'}
            </button>
          ) : (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                className="flex items-center gap-2.5 px-3 py-1.5 text-xs font-medium text-zinc-900 bg-white border border-stone-200 rounded-lg hover:border-stone-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
                <div className="absolute right-0 mt-2 w-64 bg-white border border-stone-200 rounded-xl shadow-lg py-2 z-50">
                  <div className="px-4 py-2.5 border-b border-stone-100">
                    <p className="text-sm font-medium text-zinc-900 truncate">{displayName}</p>
                    <p className="text-xs text-zinc-500 truncate">{user.email}</p>
                    <span
                      className={`mt-1 inline-block text-[11px] font-medium ${
                        isAdmin
                          ? 'text-[#1B4332]'
                          : userRole === 'agent'
                          ? 'text-[#8C6D46]'
                          : 'text-zinc-500'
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
                    className="w-full text-left px-4 py-2.5 text-xs text-zinc-700 hover:bg-stone-50 transition-colors cursor-pointer"
                  >
                    {canManageListings ? 'จัดการคำถามและนัดชมโครงการ' : 'คำถามและนัดชมโครงการ'}
                  </button>
                  {canManageListings && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenCreateProperty();
                      }}
                      className="w-full text-left px-4 py-2.5 text-xs text-zinc-700 hover:bg-stone-50 transition-colors cursor-pointer"
                    >
                      ลงประกาศขายอสังหาริมทรัพย์
                    </button>
                  )}
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onNavigate('roles');
                      }}
                      className="w-full text-left px-4 py-2.5 text-xs text-[#1B4332] font-medium hover:bg-stone-50 transition-colors cursor-pointer"
                    >
                      จัดการสิทธิ์ผู้ใช้ (Admin / Agent / ลูกค้า)
                    </button>
                  )}
                  <div className="border-t border-stone-100 mt-1 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        void signOutUser();
                      }}
                      className="w-full flex items-center gap-2 px-4 py-2.5 text-xs text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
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
        <div className="md:hidden border-t border-stone-200 bg-white px-6 py-3 flex flex-col gap-2">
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
          <button
            type="button"
            onClick={() => {
              onNavigate('inquiries');
              setMobileNavOpen(false);
            }}
            className="text-left py-2 text-sm font-medium text-zinc-800"
          >
            นัดชมโครงการ
          </button>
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
        </div>
      )}
    </header>
  );
}
