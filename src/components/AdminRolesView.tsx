import { useMemo, useState } from 'react';
import { ShieldCheck, Search, UserCheck, Users } from 'lucide-react';
import { BOOTSTRAPPED_ADMIN_EMAIL, useFirebase } from '../contexts/FirebaseContext';
import {
  MAX_ADMIN_COUNT,
  normalizeUserRole,
  USER_ROLE_LABELS,
  type AssignableRole,
  type EffectiveRole,
  type ManagedUserRecord,
} from '../types/property';

interface AdminRolesViewProps {
  managedUsers: ManagedUserRecord[];
  loadingUsers: boolean;
  onUpdateUserRole: (targetUid: string, nextRole: AssignableRole) => Promise<void>;
  onBackToCatalog: () => void;
}

export function AdminRolesView({
  managedUsers,
  loadingUsers,
  onUpdateUserRole,
  onBackToCatalog,
}: AdminRolesViewProps) {
  const { user, isAdmin, isPrimaryAdmin, coAdminUid } = useFirebase();
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | EffectiveRole>('all');
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const normalizedUsers = useMemo(() => {
    return managedUsers
      .map((item) => {
        const isPrimaryAdminRow =
          item.email === BOOTSTRAPPED_ADMIN_EMAIL ||
          (item.uid === user?.uid && isPrimaryAdmin);
        const isCoAdminRow =
          !isPrimaryAdminRow &&
          (item.uid === coAdminUid || item.role === 'admin');
        const effectiveRole = normalizeUserRole(
          item.role,
          isPrimaryAdminRow || isCoAdminRow
        );
        return {
          ...item,
          isPrimaryAdminRow,
          isCoAdminRow,
          effectiveRole,
        };
      })
      .sort((a, b) => {
        if (a.isPrimaryAdminRow !== b.isPrimaryAdminRow) {
          return a.isPrimaryAdminRow ? -1 : 1;
        }
        const order: Record<EffectiveRole, number> = { admin: 0, agent: 1, customer: 2 };
        if (order[a.effectiveRole] !== order[b.effectiveRole]) {
          return order[a.effectiveRole] - order[b.effectiveRole];
        }
        return (a.displayName || '').localeCompare(b.displayName || '', 'th');
      });
  }, [managedUsers, user?.uid, isPrimaryAdmin, coAdminUid]);

  const counts = useMemo(() => {
    let admin = 0;
    let agent = 0;
    let customer = 0;
    for (const u of normalizedUsers) {
      if (u.effectiveRole === 'admin') admin++;
      else if (u.effectiveRole === 'agent') agent++;
      else customer++;
    }
    return { total: normalizedUsers.length, admin, agent, customer };
  }, [normalizedUsers]);

  const adminLimitReached = counts.admin >= MAX_ADMIN_COUNT;

  const filteredUsers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return normalizedUsers.filter((u) => {
      if (roleFilter !== 'all' && u.effectiveRole !== roleFilter) return false;
      if (q) {
        const haystack = `${u.displayName} ${u.email || ''} ${u.uid}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [normalizedUsers, roleFilter, searchTerm]);

  if (!isAdmin) {
    return (
      <section className="max-w-[1200px] mx-auto px-6 py-16">
        <div className="bg-white border border-stone-200 rounded-xl p-10 text-center max-w-xl mx-auto space-y-4">
          <h2 className="text-2xl font-semibold text-zinc-900">
            สงวนสิทธิ์เฉพาะผู้ดูแลระบบ (Admin)
          </h2>
          <p className="text-sm text-zinc-600 leading-relaxed">
            การกำหนดสิทธิ์ระดับ Admin, Agent และลูกค้า สามารถดำเนินการได้โดยผู้ดูแลระบบ (Admin) ที่ได้รับอนุญาตเท่านั้น
          </p>
          <button
            type="button"
            onClick={onBackToCatalog}
            className="px-6 py-2.5 bg-[#1B4332] text-white text-sm font-medium rounded-lg hover:bg-[#143326] transition-colors cursor-pointer"
          >
            กลับสู่หน้าโครงการทั้งหมด
          </button>
        </div>
      </section>
    );
  }

  async function handleRoleChange(
    target: (typeof normalizedUsers)[number],
    nextRole: AssignableRole
  ) {
    if (target.isPrimaryAdminRow || target.effectiveRole === nextRole) return;
    if ((nextRole === 'admin' || target.isCoAdminRow) && !isPrimaryAdmin) return;
    setActionError(null);
    setActionSuccess(null);
    setUpdatingUid(target.uid);
    try {
      await onUpdateUserRole(target.uid, nextRole);
      setActionSuccess(
        `อัปเดตสิทธิ์ของ ${target.displayName} เป็น "${USER_ROLE_LABELS[nextRole]}" เรียบร้อยแล้ว`
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'ไม่สามารถเปลี่ยนสิทธิ์ผู้ใช้งานได้'
      );
    } finally {
      setUpdatingUid(null);
    }
  }

  return (
    <section className="max-w-[1200px] mx-auto px-6 py-10 space-y-8">
      <div className="border-b border-stone-200 pb-5 space-y-1">
        <p className="text-xs font-medium text-[#8C6D46]">
          ระบบสิทธิ์ 3 ระดับ · รองรับ Admin สูงสุด {MAX_ADMIN_COUNT} คน
        </p>
        <h2 className="text-2xl font-semibold text-zinc-900">
          จัดการสิทธิ์ผู้ใช้งาน (Admin / Agent / ลูกค้า)
        </h2>
        <p className="text-sm text-zinc-500">
          {isPrimaryAdmin
            ? 'Admin หลักสามารถแต่งตั้ง Admin คนที่ 2 เพิ่มได้อีก 1 บัญชี และกำหนดสิทธิ์ Agent หรือลูกค้าให้สมาชิกที่เข้าสู่ระบบด้วย Gmail'
            : 'คุณมีสิทธิ์ในฐานะ Admin คนที่ 2 สามารถกำหนดสิทธิ์ Agent / ลูกค้า จัดการประกาศ และดูข้อมูลพิเศษของทุกโครงการได้'}
        </p>
      </div>

      {/* 3-Tier Overview Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#1B4332]">
              ระดับ 1 · Admin (สูงสุด {MAX_ADMIN_COUNT} คน)
            </span>
            <ShieldCheck className="w-4 h-4 text-[#1B4332]" />
          </div>
          <p className="text-xl font-semibold tabular-nums text-zinc-900">
            {counts.admin} / {MAX_ADMIN_COUNT} บัญชี
          </p>
          <p className="text-xs text-zinc-600 leading-relaxed">
            Admin หลัก 1 คน และ Admin คนที่ 2 อีก 1 คน มีสิทธิ์เต็มในการจัดการทุกโครงการ ดูข้อมูลลับเจ้าของ และบริหารสิทธิ์ผู้ใช้
          </p>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#8C6D46]">ระดับ 2 · Agent (นายหน้า)</span>
            <UserCheck className="w-4 h-4 text-[#8C6D46]" />
          </div>
          <p className="text-xl font-semibold tabular-nums text-zinc-900">{counts.agent} บัญชี</p>
          <p className="text-xs text-zinc-600 leading-relaxed">
            ลงประกาศขาย แก้ไข ปักหมุดแผนที่ อัปเดตสถานะ และตอบรับนัดชมสำหรับโครงการของตนเอง
          </p>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-700">ระดับ 3 · ลูกค้า (Customer)</span>
            <Users className="w-4 h-4 text-zinc-500" />
          </div>
          <p className="text-xl font-semibold tabular-nums text-zinc-900">{counts.customer} บัญชี</p>
          <p className="text-xs text-zinc-600 leading-relaxed">
            สิทธิ์เริ่มต้นเมื่อเข้าสู่ระบบ สามารถชมโครงการ ดูแผนที่ บันทึกรายการโปรด และส่งคำถามนัดชมได้
          </p>
        </div>
      </div>

      {/* Search and Role Filter */}
      <div className="bg-white border border-stone-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="ค้นหาชื่อผู้ใช้ หรืออีเมล Gmail..."
            className="w-full pl-10 pr-3 py-2 text-sm bg-[#FAFAF8] border border-stone-200 rounded-lg text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-[#1B4332]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg self-start sm:self-auto">
          {(
            [
              { key: 'all', label: `ทั้งหมด (${counts.total})` },
              { key: 'admin', label: `Admin (${counts.admin})` },
              { key: 'agent', label: `Agent (${counts.agent})` },
              { key: 'customer', label: `ลูกค้า (${counts.customer})` },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setRoleFilter(item.key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                roleFilter === item.key
                  ? 'bg-white text-zinc-900 shadow-sm'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {actionError && (
        <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
          {actionError}
        </p>
      )}
      {actionSuccess && (
        <p className="text-xs text-[#1B4332] bg-emerald-50/70 border border-emerald-200 rounded-lg px-4 py-2.5">
          {actionSuccess}
        </p>
      )}

      {/* Users Directory */}
      {loadingUsers ? (
        <div className="bg-white border border-stone-200 rounded-xl p-10 text-center text-sm text-zinc-500">
          กำลังโหลดรายชื่อสมาชิกจากฐานข้อมูล...
        </div>
      ) : filteredUsers.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-xl p-10 text-center space-y-2">
          <p className="text-sm font-medium text-zinc-900">ไม่พบบัญชีผู้ใช้ที่ตรงกับเงื่อนไข</p>
          <p className="text-xs text-zinc-500">
            สมาชิกใหม่จะปรากฏที่นี่ทันทีหลังจากเข้าสู่ระบบด้วยบัญชี Google (Gmail)
          </p>
        </div>
      ) : (
        <div className="bg-white border border-stone-200 rounded-xl divide-y divide-stone-200 overflow-hidden">
          {filteredUsers.map((account) => {
            const busy = updatingUid === account.uid;
            const disablePromoteAdmin =
              busy ||
              account.effectiveRole === 'admin' ||
              (adminLimitReached && !account.isCoAdminRow);

            return (
              <div
                key={account.uid}
                className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  {account.photoURL ? (
                    <img
                      src={account.photoURL}
                      alt={account.displayName}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-full object-cover border border-stone-200 shrink-0"
                    />
                  ) : (
                    <span className="w-10 h-10 rounded-full bg-[#1B4332] text-white text-sm font-medium flex items-center justify-center shrink-0">
                      {(account.displayName || 'U').charAt(0).toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold text-zinc-900 truncate">
                        {account.displayName}
                      </p>
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded border ${
                          account.effectiveRole === 'admin'
                            ? 'bg-[#1B4332] text-white border-[#1B4332]'
                            : account.effectiveRole === 'agent'
                            ? 'bg-amber-50 text-[#8C6D46] border-amber-200'
                            : 'bg-stone-100 text-zinc-700 border-stone-200'
                        }`}
                      >
                        {account.isPrimaryAdminRow
                          ? 'Admin หลัก'
                          : account.isCoAdminRow
                          ? 'Admin คนที่ 2'
                          : USER_ROLE_LABELS[account.effectiveRole]}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-500 truncate mt-0.5">
                      {account.email || account.uid}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap shrink-0">
                  {account.isPrimaryAdminRow ? (
                    <span className="text-xs font-medium text-[#1B4332] px-3 py-1.5 bg-[#FAFAF8] border border-stone-200 rounded-lg">
                      Admin หลัก (สิทธิ์ถาวร)
                    </span>
                  ) : account.isCoAdminRow && !isPrimaryAdmin ? (
                    <span className="text-xs font-medium text-[#1B4332] px-3 py-1.5 bg-[#FAFAF8] border border-stone-200 rounded-lg">
                      {account.uid === user?.uid ? 'Admin คนที่ 2 (บัญชีของคุณ)' : 'Admin คนที่ 2'}
                    </span>
                  ) : (
                    <>
                      {isPrimaryAdmin && (
                        <button
                          type="button"
                          disabled={disablePromoteAdmin}
                          title={
                            adminLimitReached && !account.isCoAdminRow
                              ? 'ครบจำนวน Admin 2 คนแล้ว กรุณาลดสิทธิ์ Admin คนที่ 2 ก่อนแต่งตั้งคนใหม่'
                              : undefined
                          }
                          onClick={() => void handleRoleChange(account, 'admin')}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer disabled:cursor-default ${
                            account.effectiveRole === 'admin'
                              ? 'bg-[#1B4332] text-white border-[#1B4332]'
                              : adminLimitReached
                              ? 'bg-stone-50 text-zinc-400 border-stone-200'
                              : 'bg-white text-[#1B4332] border-emerald-300 hover:bg-emerald-50'
                          } ${busy ? 'opacity-50' : ''}`}
                        >
                          {busy && account.effectiveRole !== 'admin'
                            ? 'กำลังอัปเดต...'
                            : 'สิทธิ์ Admin'}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy || account.effectiveRole === 'agent'}
                        onClick={() => void handleRoleChange(account, 'agent')}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer disabled:cursor-default ${
                          account.effectiveRole === 'agent'
                            ? 'bg-[#8C6D46] text-white border-[#8C6D46]'
                            : 'bg-white text-zinc-800 border-stone-200 hover:border-[#8C6D46] hover:text-[#8C6D46]'
                        } ${busy ? 'opacity-50' : ''}`}
                      >
                        {busy && account.effectiveRole !== 'agent'
                          ? 'กำลังอัปเดต...'
                          : 'สิทธิ์ Agent'}
                      </button>
                      <button
                        type="button"
                        disabled={busy || account.effectiveRole === 'customer'}
                        onClick={() => void handleRoleChange(account, 'customer')}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer disabled:cursor-default ${
                          account.effectiveRole === 'customer'
                            ? 'bg-stone-800 text-white border-stone-800'
                            : 'bg-white text-zinc-600 border-stone-200 hover:border-stone-400 hover:text-zinc-900'
                        } ${busy ? 'opacity-50' : ''}`}
                      >
                        {busy && account.effectiveRole !== 'customer'
                          ? 'กำลังอัปเดต...'
                          : 'สิทธิ์ลูกค้า'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
