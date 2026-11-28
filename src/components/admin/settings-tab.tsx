'use client'

import { AdminSettings } from '@/components/admin/admin-settings'
import { AdminSecurityAuditPanel } from '@/components/admin/settings/admin-security-audit-panel'

interface SettingsTabProps {
  storeId?: string
  storeHubName?: string
  onSettingsSaved: () => Promise<void>
}

export function SettingsTab({ storeId, storeHubName, onSettingsSaved }: SettingsTabProps) {
  return (
    <div className="animate-fade-in">
      <AdminSettings storeId={storeId} storeHubName={storeHubName} onSettingsSaved={onSettingsSaved} />
      <AdminSecurityAuditPanel />
    </div>
  )
}
