'use client'

import { useCallback, useEffect, useState } from 'react'
import { ShieldAlert, ShieldCheck, RefreshCw, LogOut, Clock, Globe, User } from 'lucide-react'
import { toast } from 'sonner'

interface AuditLogEntry {
  id: string
  actorId: string | null
  actorName: string | null
  actorPhone: string | null
  actorEmail: string | null
  action: string
  resource: string
  targetId: string | null
  storeId: string | null
  details: Record<string, any>
  clientIp: string | null
  userAgent: string | null
  createdAt: string | null
}

const RESOURCE_FILTERS = [
  { id: 'ALL', label: 'All Activity' },
  { id: 'BANNER', label: 'Banners' },
  { id: 'SERVICEABILITY_HUB', label: 'Hub Toggle' },
  { id: 'SERVICEABILITY_RESTAURANT', label: 'Restaurant Toggle' },
  { id: 'STORE_SETTINGS', label: 'Settings' },
  { id: 'SECURITY', label: 'Security' },
]

export function AdminSecurityAuditPanel() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [resourceFilter, setResourceFilter] = useState('ALL')
  const [revoking, setRevoking] = useState(false)

  const fetchLogs = useCallback(async (resource = resourceFilter) => {
    setLoading(true)
    try {
      const qs = new URLSearchParams({ limit: '40' })
      if (resource !== 'ALL') qs.set('resource', resource)
      const res = await fetch(`/api/admin/audit-logs?${qs.toString()}`, { cache: 'no-store' })
      if (!res.ok) throw new Error('Could not load audit logs')
      const data = await res.json()
      setLogs(Array.isArray(data?.logs) ? data.logs : [])
    } catch {
      setLogs([])
    } finally {
      setLoading(false)
    }
  }, [resourceFilter])

  useEffect(() => {
    fetchLogs(resourceFilter)
  }, [resourceFilter, fetchLogs])

  const handleForceLogoutAdmins = async () => {
    if (!window.confirm('Revoke all active Admin mobile app sessions? Normal customers will NOT be logged out.')) {
      return
    }
    setRevoking(true)
    try {
      const res = await fetch('/api/admin/force-logout-admins', { method: 'POST' })
      const data = await res.json()
      if (!res.ok) throw new Error(data?.detail || data?.error || 'Failed to revoke sessions')
      toast.success(data.message || 'All Admin app sessions revoked!')
      fetchLogs(resourceFilter)
    } catch (err: any) {
      toast.error(err?.message || 'Only Super Admin can perform this action')
    } finally {
      setRevoking(false)
    }
  }

  return (
    <div className="mt-6 rounded-2xl border border-slate-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 p-4 sm:p-5 space-y-4 shadow-xs">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-zinc-800">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200/70 dark:border-rose-900/60 flex items-center justify-center text-[#E20A22]">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-black text-slate-900 dark:text-white tracking-tight">
              Security &amp; Admin Activity Log
            </h3>
            <p className="text-[11.5px] text-slate-500 dark:text-zinc-400 font-medium">
              Live audit trail of Banners, Serviceability Toggles &amp; Store Settings (with actor name, phone &amp; IP)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => fetchLogs(resourceFilter)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 hover:bg-slate-200 dark:hover:bg-zinc-700 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleForceLogoutAdmins}
            disabled={revoking}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold bg-rose-600 hover:bg-rose-700 text-white shadow-xs transition-colors cursor-pointer disabled:opacity-60"
          >
            <LogOut className="w-3.5 h-3.5" />
            {revoking ? 'Revoking...' : 'Force Logout Admins'}
          </button>
        </div>
      </div>

      {/* Resource Filter Chips */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-hide">
        {RESOURCE_FILTERS.map((f) => {
          const active = resourceFilter === f.id
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => setResourceFilter(f.id)}
              className={`px-3 py-1 rounded-full text-[11px] font-bold shrink-0 transition-colors cursor-pointer border ${
                active
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-zinc-900 border-slate-900 dark:border-white'
                  : 'bg-slate-50 dark:bg-zinc-800/70 text-slate-600 dark:text-zinc-300 border-slate-200 dark:border-zinc-700 hover:border-slate-300'
              }`}
            >
              {f.label}
            </button>
          )
        })}
      </div>

      {/* Activity Feed */}
      {loading ? (
        <div className="py-8 text-center text-xs font-semibold text-slate-400">
          Loading audit trail...
        </div>
      ) : logs.length === 0 ? (
        <div className="py-8 rounded-xl bg-slate-50 dark:bg-zinc-800/40 border border-dashed border-slate-200 dark:border-zinc-800 text-center space-y-1">
          <ShieldAlert className="w-5 h-5 mx-auto text-slate-400" />
          <p className="text-xs font-bold text-slate-600 dark:text-zinc-300">No admin events recorded yet</p>
          <p className="text-[11px] text-slate-400">Every future banner, serviceability toggle &amp; settings change will appear here automatically.</p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-zinc-800 max-h-[380px] overflow-y-auto pr-1">
          {logs.map((log) => {
            const timeStr = log.createdAt
              ? new Date(log.createdAt).toLocaleString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: true,
                })
              : ''
            return (
              <div key={log.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/60 text-[#E20A22] font-black text-[10px] uppercase tracking-wider">
                      {log.action}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 font-bold text-[10px]">
                      {log.resource}
                    </span>
                    {log.storeId && (
                      <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                        {log.storeId}
                      </span>
                    )}
                    {log.details?.title && (
                      <span className="font-bold text-slate-900 dark:text-white truncate">
                        “{String(log.details.title)}”
                      </span>
                    )}
                    {log.details?.storeName && (
                      <span className="font-bold text-slate-900 dark:text-white truncate">
                        {String(log.details.storeName)}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-zinc-400 flex-wrap">
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-zinc-300">
                      <User className="w-3 h-3" />
                      {log.actorName || log.actorEmail || 'Admin'}
                      {log.actorPhone ? ` (${log.actorPhone})` : ''}
                    </span>
                    {log.clientIp && (
                      <span className="inline-flex items-center gap-1 font-mono text-[10.5px]">
                        <Globe className="w-3 h-3" />
                        {log.clientIp}
                      </span>
                    )}
                  </div>
                </div>
                <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 shrink-0">
                  <Clock className="w-3 h-3" />
                  {timeStr}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
