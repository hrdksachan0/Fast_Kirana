'use client'

import { useState } from 'react'
import { Search, Download, Loader2, Check, X, UserPlus } from 'lucide-react'
import { User } from '@prisma/client'
import { formatDate } from '@/lib/date-helpers'
import { formatDisplayEmail } from '@/lib/utils'

interface UserWithCount extends User {
  _count?: { orders: number }
  assignedStore?: { id: string; name: string } | null
}

interface UsersTabProps {
  users: UserWithCount[]
  userPage: number
  userTotal: number
  userSearch: string
  userRoleFilter: string
  userStatusFilter: string
  isExportingUsers: boolean
  editingPhoneUserId: string | null
  phoneInput: string
  savingPhoneId: string | null
  settingPasswordUserId: string | null
  passwordInput: string
  savingPasswordId: string | null
  isUpdatingBlockStatus: boolean
  setUserPage: (p: number) => void
  setUserSearch: (v: string) => void
  setUserRoleFilter: (v: string) => void
  setUserStatusFilter: (v: string) => void
  setEditingPhoneUserId: (id: string | null) => void
  setPhoneInput: (v: string) => void
  setSettingPasswordUserId: (id: string | null) => void
  setPasswordInput: (v: string) => void
  handleExportCustomersCsv: () => Promise<void>
  handleUserPhoneSave: (userId: string) => Promise<void>
  handleUserRoleChange: (userId: string, newRole: string) => Promise<void>
  handleUserStoreChange?: (userId: string, storeId: string) => Promise<void>
  handleSetPassword: (userId: string) => Promise<void>
  handleToggleBlock: (user: UserWithCount, shouldBlock: boolean, reason?: string) => Promise<void>
  onRequestBlock: (user: UserWithCount) => void
  renderPagination: (page: number, total: number, perPage: number, onChange: (p: number) => void) => React.ReactNode
  stores?: Array<{ id: string; name: string }>
  handleCreateStaff?: (staffData: { name: string; phone: string; password: string; role: string; assignedStoreId?: string }) => Promise<boolean>
}

export function UsersTab({
  users,
  userPage,
  userTotal,
  userSearch,
  userRoleFilter,
  userStatusFilter,
  isExportingUsers,
  editingPhoneUserId,
  phoneInput,
  savingPhoneId,
  settingPasswordUserId,
  passwordInput,
  savingPasswordId,
  isUpdatingBlockStatus,
  setUserPage,
  setUserSearch,
  setUserRoleFilter,
  setUserStatusFilter,
  setEditingPhoneUserId,
  setPhoneInput,
  setSettingPasswordUserId,
  setPasswordInput,
  handleExportCustomersCsv,
  handleUserPhoneSave,
  handleUserRoleChange,
  handleUserStoreChange,
  handleSetPassword,
  handleToggleBlock,
  onRequestBlock,
  renderPagination,
  stores = [],
  handleCreateStaff,
}: UsersTabProps) {
  const [isAddStaffOpen, setIsAddStaffOpen] = useState(false)
  const [newStaffName, setNewStaffName] = useState('')
  const [newStaffPhone, setNewStaffPhone] = useState('')
  const [newStaffPassword, setNewStaffPassword] = useState('')
  const [newStaffRole, setNewStaffRole] = useState('DELIVERY')
  const [newStaffStoreId, setNewStaffStoreId] = useState('')
  const [isSubmittingStaff, setIsSubmittingStaff] = useState(false)
  const [staffError, setStaffError] = useState<string | null>(null)

  const handleModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setStaffError(null)

    const cleanPhone = newStaffPhone.replace(/\D/g, '')
    if (cleanPhone.length !== 10) {
      setStaffError('Please enter a valid 10-digit mobile number')
      return
    }
    if (!newStaffPassword || newStaffPassword.length < 6) {
      setStaffError('Password must be at least 6 characters')
      return
    }

    if (!handleCreateStaff) {
      setStaffError('Create staff handler not available')
      return
    }

    setIsSubmittingStaff(true)
    try {
      const ok = await handleCreateStaff({
        name: newStaffName.trim(),
        phone: cleanPhone,
        password: newStaffPassword.trim(),
        role: newStaffRole,
        assignedStoreId: newStaffStoreId || undefined,
      })
      if (ok) {
        setIsAddStaffOpen(false)
        setNewStaffName('')
        setNewStaffPhone('')
        setNewStaffPassword('')
        setNewStaffRole('DELIVERY')
        setNewStaffStoreId('')
      }
    } finally {
      setIsSubmittingStaff(false)
    }
  }

  return (
    <div className="bg-card border border-border/80 rounded-2xl p-3.5 sm:p-5 shadow-2xs overflow-hidden animate-fade-in">
      {/* Unified Header with Search, Filters & Actions */}
      <div className="space-y-3 mb-4 border-b border-border/50 pb-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h3 className="font-black text-text-primary text-sm sm:text-base tracking-tight">
              Staff &amp; Customer Accounts
            </h3>
            <p className="text-[11px] text-text-secondary mt-0.5">
              Manage staff roles, riders, and customer profiles.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setStaffError(null)
                setIsAddStaffOpen(true)
              }}
              className="h-9 px-3.5 flex items-center gap-1.5 bg-[#0C831F] hover:bg-[#0A6E1A] text-white text-xs font-black rounded-xl transition-all cursor-pointer shadow-xs active:scale-95 shrink-0 whitespace-nowrap"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Add Staff</span>
            </button>
            <button
              type="button"
              onClick={handleExportCustomersCsv}
              disabled={isExportingUsers}
              className="h-9 px-3 flex items-center gap-1.5 bg-muted/60 hover:bg-muted border border-border/70 text-text-primary text-xs font-extrabold rounded-xl transition-all cursor-pointer active:scale-95 disabled:opacity-50 shrink-0 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{isExportingUsers ? 'Exporting...' : 'Export'}</span>
            </button>
          </div>
        </div>

        {/* Search and Filters */}
        <div className="flex flex-col sm:flex-row gap-2 w-full">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-text-muted" />
            <input
              type="text"
              placeholder="Search by name, email, or phone..."
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              className="pl-8.5 pr-4 h-9 w-full text-xs rounded-xl border border-border/80 bg-muted/30 focus:bg-card focus:outline-none focus:border-[#E20A22] font-semibold"
            />
          </div>
          <div className="flex items-center gap-2">
            <select
              value={userRoleFilter}
              onChange={(e) => setUserRoleFilter(e.target.value)}
              className="flex-1 sm:flex-none h-9 px-3 text-xs rounded-xl border border-border/80 bg-card font-bold text-text-secondary focus:outline-none cursor-pointer"
            >
              <option value="ALL">All Roles</option>
              <option value="USER">Customers</option>
              <option value="PICKER">Pickers</option>
              <option value="CHEF">Chefs</option>
              <option value="DELIVERY">Riders</option>
              <option value="ADMIN">Admins</option>
            </select>
            <select
              value={userStatusFilter}
              onChange={(e) => setUserStatusFilter(e.target.value)}
              className="flex-1 sm:flex-none h-9 px-3 text-xs rounded-xl border border-border/80 bg-card font-bold text-text-secondary focus:outline-none cursor-pointer"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active Only</option>
              <option value="BLOCKED">Blocked Only</option>
            </select>
          </div>
        </div>
      </div>

      {/* Users Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-border text-text-secondary uppercase tracking-wider font-bold">
              <th className="py-3 px-4">Name</th>
              <th className="py-3 px-4">Email</th>
              <th className="py-3 px-4">Phone</th>
              <th className="py-3 px-4 text-center">Role</th>
              <th className="py-3 px-4 text-center">Store Hub</th>
              <th className="py-3 px-4 text-center">Account Status</th>
              <th className="py-3 px-4 text-center">Password</th>
              <th className="py-3 px-4 text-center">Orders Placed</th>
              <th className="py-3 px-4 text-center">Joined Date</th>
              <th className="py-3 px-4 text-center">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/40 font-semibold text-text-primary">
            {users.map((u) => (
              <tr key={u.id} className="hover:bg-muted/30">
                {/* Name */}
                <td className="py-3 px-4">
                  <div className="flex items-center gap-2">
                    <div className="h-7 w-7 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-[10px]">
                      {u.name?.charAt(0) || 'U'}
                    </div>
                    <span className="font-bold">{u.name || 'Anonymous User'}</span>
                  </div>
                </td>

                {/* Email */}
                <td className="py-3 px-4 font-medium text-text-secondary">{u.email}</td>

                {/* Phone */}
                <td className="py-3 px-4 font-mono">
                  {editingPhoneUserId === u.id ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        placeholder="+91..."
                        value={phoneInput}
                        onChange={(e) => setPhoneInput(e.target.value)}
                        className="w-28 px-2 py-1 text-[11px] border border-border rounded-lg bg-muted/30 focus:outline-none focus:border-primary font-medium"
                      />
                      <button
                        onClick={() => handleUserPhoneSave(u.id)}
                        disabled={savingPhoneId === u.id}
                        className="px-2 py-1 text-[10px] bg-emerald-600 text-white rounded-md font-bold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                      >
                        {savingPhoneId === u.id ? '...' : 'Save'}
                      </button>
                      <button
                        onClick={() => {
                          setEditingPhoneUserId(null)
                          setPhoneInput('')
                        }}
                        className="px-1.5 py-1 text-[10px] text-text-muted hover:text-text-primary cursor-pointer"
                      >
                        ✕
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <span className="text-text-muted">{u.phone || 'N/A'}</span>
                      <button
                        onClick={() => {
                          setEditingPhoneUserId(u.id)
                          setPhoneInput(u.phone || '')
                        }}
                        className="text-[10px] text-primary hover:underline font-bold opacity-80 hover:opacity-100 cursor-pointer"
                        title="Edit Phone Number"
                      >
                        ✏️ Edit
                      </button>
                    </div>
                  )}
                </td>

                {/* Role */}
                <td className="py-3 px-4 text-center">
                  <select
                    value={u.role}
                    onChange={(e) => handleUserRoleChange(u.id, e.target.value)}
                    disabled={u.role === 'ADMIN' || u.email === 'hardiksachan26@gmail.com' || u.email === 'yuvrajyadavgtm26@gmail.com' || Boolean(u.phone?.includes('7054470303')) || Boolean(u.phone?.includes('8112849854'))}
                    className="bg-muted px-2 py-1 rounded-lg border text-[11px] font-bold text-text-primary focus:outline-none cursor-pointer disabled:opacity-50"
                  >
                    <option value="USER">Customer (USER)</option>
                    <option value="PICKER">Grocery Picker</option>
                    <option value="CHEF">Cafe Chef</option>
                    <option value="DELIVERY">Delivery Rider</option>
                    <option value="ADMIN">Admin</option>
                  </select>
                </td>

                {/* Store Hub */}
                <td className="py-3 px-4 text-center">
                  {u.role === 'DELIVERY' || u.role === 'PICKER' || u.role === 'ADMIN' ? (
                    <select
                      value={u.assignedStoreId || ''}
                      onChange={(e) => handleUserStoreChange && handleUserStoreChange(u.id, e.target.value)}
                      className="bg-muted px-2 py-1 rounded-lg border text-[11px] font-bold text-text-primary focus:outline-none cursor-pointer"
                    >
                      <option value="">No Hub Assigned</option>
                      {stores && stores.length > 0 ? (
                        stores.map((s) => (
                          <option key={s.id} value={s.id}>
                            🏢 {s.name} Hub
                          </option>
                        ))
                      ) : (
                        <option value="hub-209206">🏢 Ghatampur Central Hub</option>
                      )}
                    </select>
                  ) : (
                    <span className="text-text-muted text-[10px]">—</span>
                  )}
                </td>

                {/* Account Status */}
                <td className="py-3 px-4 text-center">
                  {u.isBlocked ? (
                    <div className="flex flex-col items-center">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black bg-rose-500/10 text-rose-600 border border-rose-500/20" title={u.blockReason ? `Reason: ${u.blockReason}` : undefined}>
                        🔴 Blocked
                      </span>
                      {u.blockReason && (
                        <span className="text-[8px] text-rose-500/80 max-w-[120px] truncate mt-0.5 font-medium" title={u.blockReason}>
                          {u.blockReason}
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
                      🟢 Active
                    </span>
                  )}
                </td>

                {/* Password */}
                <td className="py-3 px-4 text-center">
                  {settingPasswordUserId === u.id ? (
                    <div className="flex items-center gap-1.5 justify-center">
                      <input
                        type="password"
                        placeholder="Min 6 chars"
                        value={passwordInput}
                        onChange={(e) => setPasswordInput(e.target.value)}
                        className="w-24 px-2 py-1 text-[11px] border border-border rounded-lg bg-muted/30 focus:outline-none focus:border-primary font-medium"
                        autoFocus
                      />
                      <button
                        onClick={() => handleSetPassword(u.id)}
                        disabled={savingPasswordId === u.id}
                        className="p-1 bg-accent text-white rounded-md hover:bg-accent/90 transition-colors"
                      >
                        {savingPasswordId === u.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Check className="h-3 w-3" />
                        )}
                      </button>
                      <button
                        onClick={() => { setSettingPasswordUserId(null); setPasswordInput('') }}
                        className="p-1 bg-muted text-text-secondary rounded-md hover:bg-muted/80 transition-colors"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => { setSettingPasswordUserId(u.id); setPasswordInput('') }}
                      className="px-2.5 py-1 text-[10px] font-bold bg-primary/10 text-primary border border-primary/20 rounded-lg hover:bg-primary/20 transition-colors cursor-pointer"
                    >
                      🔑 {u.passwordHash ? 'Change Password' : 'Set Password'}
                    </button>
                  )}
                </td>

                {/* Orders Count */}
                <td className="py-3 px-4 text-center">
                  <span className="font-bold bg-muted px-2 py-0.5 rounded border text-[10px]">
                    {u._count?.orders || 0} orders
                  </span>
                </td>

                {/* Joined Date */}
                <td className="py-3 px-4 text-center text-text-muted font-medium">
                  {formatDate(u.createdAt, 'd MMM yyyy')}
                </td>

                {/* Actions */}
                <td className="py-3 px-4 text-center">
                  {u.role === 'ADMIN' ? (
                    <span className="text-[10px] text-text-muted italic">Admin</span>
                  ) : u.isBlocked ? (
                    <button
                      onClick={() => handleToggleBlock(u, false)}
                      disabled={isUpdatingBlockStatus}
                      className="px-2.5 py-1 text-[10px] font-bold bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 border border-emerald-500/20 rounded-lg transition-colors cursor-pointer active:scale-95 disabled:opacity-50"
                    >
                      Unblock
                    </button>
                  ) : (
                    <button
                      onClick={() => onRequestBlock(u)}
                      disabled={isUpdatingBlockStatus}
                      className="px-2.5 py-1 text-[10px] font-bold bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 border border-rose-500/20 rounded-lg transition-colors cursor-pointer active:scale-95 disabled:opacity-50"
                    >
                      Block
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {renderPagination(userPage, userTotal, 10, setUserPage)}

      {/* Add Staff / Rider Modal */}
      {isAddStaffOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-fade-in">
          <div className="bg-card border border-border rounded-2xl w-full max-w-md p-6 shadow-2xl relative animate-scale-up">
            <button
              onClick={() => setIsAddStaffOpen(false)}
              className="absolute top-4 right-4 text-text-muted hover:text-text-primary p-1 rounded-lg hover:bg-muted/40 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 mb-4">
              <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                <UserPlus className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-text-primary">Add Staff / Delivery Rider</h3>
                <p className="text-[11px] text-text-secondary">Create a new partner account or promote existing number.</p>
              </div>
            </div>

            {staffError && (
              <div className="mb-4 p-2.5 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-600 text-xs font-semibold">
                ⚠️ {staffError}
              </div>
            )}

            <form onSubmit={handleModalSubmit} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-bold text-text-secondary mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. Ramesh Kumar"
                  value={newStaffName}
                  onChange={(e) => setNewStaffName(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-border bg-muted/20 focus:outline-none focus:border-primary font-semibold"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-text-secondary mb-1">
                  Mobile Number (10 Digits)
                </label>
                <div className="flex items-center">
                  <span className="px-3 py-2 text-xs bg-muted/40 border border-r-0 border-border rounded-l-xl font-bold text-text-muted">
                    +91
                  </span>
                  <input
                    type="tel"
                    maxLength={10}
                    placeholder="9876543210"
                    value={newStaffPhone}
                    onChange={(e) => setNewStaffPhone(e.target.value.replace(/\D/g, ''))}
                    className="w-full px-3 py-2 text-xs rounded-r-xl border border-border bg-muted/20 focus:outline-none focus:border-primary font-semibold"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-text-secondary mb-1">
                    Role
                  </label>
                  <select
                    value={newStaffRole}
                    onChange={(e) => setNewStaffRole(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-border bg-card font-bold text-text-primary focus:outline-none cursor-pointer"
                  >
                    <option value="DELIVERY">🚴 Delivery Partner</option>
                    <option value="PICKER">📦 Grocery Picker</option>
                    <option value="CHEF">🍳 Cafe Chef</option>
                    <option value="ADMIN">🛡️ Admin</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-text-secondary mb-1">
                    Store Hub
                  </label>
                  <select
                    value={newStaffStoreId}
                    onChange={(e) => setNewStaffStoreId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-border bg-card font-bold text-text-primary focus:outline-none cursor-pointer"
                  >
                    <option value="">No Hub (All Stores)</option>
                    {stores.map((s) => (
                      <option key={s.id} value={s.id}>
                        🏢 {s.name} Hub
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-text-secondary mb-1">
                  Login Password (Min 6 Characters)
                </label>
                <input
                  type="text"
                  placeholder="e.g. rider123"
                  value={newStaffPassword}
                  onChange={(e) => setNewStaffPassword(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-border bg-muted/20 focus:outline-none focus:border-primary font-semibold"
                  required
                  minLength={6}
                />
                <p className="text-[10px] text-text-muted mt-1">
                  Rider will use this phone number & password to log in to the Delivery app.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddStaffOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-text-secondary hover:text-text-primary rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingStaff}
                  className="px-5 py-2 text-xs font-black bg-primary hover:bg-primary/90 text-white rounded-xl transition-all shadow-md active:scale-95 disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
                >
                  {isSubmittingStaff ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Creating...
                    </>
                  ) : (
                    'Create Account'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
