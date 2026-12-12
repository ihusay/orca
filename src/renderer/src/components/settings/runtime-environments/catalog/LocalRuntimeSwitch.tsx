// "Use this computer as a host": off hides this computer's projects, bots and host rows. Nothing on
// it is deleted or stopped, so turning it back on shows everything again.
import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import type { PublicKnownRuntimeEnvironment } from '../../../../../../shared/remote-runtime/host-catalog/runtime-environments'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../../shared/execution-host/execution-host'
import { isLocalRuntimeDisabled } from '../../../../../../shared/execution-host/local-runtime-setting'
import type { GlobalSettings } from '../../../../../../shared/settings/global-settings-types'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store/index'
import { Button } from '../../../ui/button'
import { Label } from '../../../ui/label'
import { Switch } from '@/components/ui/switch'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '../../../ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../ui/select'

type TurnOffInput = {
  /** The server to make the default first, when new projects still open on this computer. */
  defaultServerId: string | null
  defaultWorktreeHostIsLocal: boolean
  setActiveRuntimeEnvironmentPreference: (environmentId: string) => Promise<boolean>
  updateSettings: (updates: Partial<GlobalSettings>) => Promise<void>
}

/** False when the new default server couldn't be set; the setting is left on then. */
async function turnLocalRuntimeOff(input: TurnOffInput): Promise<boolean> {
  if (
    input.defaultServerId &&
    !(await input.setActiveRuntimeEnvironmentPreference(input.defaultServerId))
  ) {
    return false
  }
  await input.updateSettings({
    localRuntimeDisabled: true,
    ...(input.defaultWorktreeHostIsLocal ? { defaultWorktreeHostId: null } : {})
  })
  return true
}

export function LocalRuntimeSwitch({
  settings,
  defaultIsLocal,
  environments,
  setActiveRuntimeEnvironmentPreference
}: {
  settings: GlobalSettings
  /** New projects open on this computer now, so turning it off must pick a server for them. */
  defaultIsLocal: boolean
  environments: readonly PublicKnownRuntimeEnvironment[]
  setActiveRuntimeEnvironmentPreference: (environmentId: string | null) => Promise<boolean>
}): React.JSX.Element {
  const t = useTranslate()
  const updateSettings = useAppStore((s) => s.updateSettings)
  const disabled = isLocalRuntimeDisabled(settings)
  const [confirming, setConfirming] = useState(false)
  const [pickedServerId, setPickedServerId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const needsDefaultServer = defaultIsLocal
  const serverId = pickedServerId ?? environments[0]?.id ?? null
  const title = t('settings.localRuntime.title', 'Use this computer as a host')

  const turnOn = (): void => {
    void updateSettings({ localRuntimeDisabled: false })
  }
  const turnOff = (): void => {
    setSaving(true)
    setError(null)
    void turnLocalRuntimeOff({
      defaultServerId: needsDefaultServer ? serverId : null,
      defaultWorktreeHostIsLocal: settings.defaultWorktreeHostId === LOCAL_EXECUTION_HOST_ID,
      setActiveRuntimeEnvironmentPreference,
      updateSettings
    })
      .then((done) => {
        if (done) {
          setConfirming(false)
        } else {
          setError(
            t(
              'settings.localRuntime.switchFailed',
              'Orca couldn’t switch new projects to that server. Check that it is connected, then try again.'
            )
          )
        }
      })
      .finally(() => setSaving(false))
  }

  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border border-border bg-card px-4 py-3">
      <div className="min-w-0 shrink space-y-0.5">
        <Label>{title}</Label>
        <p className="text-xs text-muted-foreground">
          {disabled
            ? t(
                'settings.localRuntime.offDescription',
                'Off: this computer’s projects and bots are hidden, and it isn’t offered as a host. Nothing on it was deleted or stopped.'
              )
            : environments.length === 0
              ? t(
                  'settings.localRuntime.needsServer',
                  'Pair a server below before you turn this off, so there is somewhere to work.'
                )
              : t(
                  'settings.localRuntime.onDescription',
                  'Turn off to work only on your servers: this computer’s projects, bots and host choices are hidden.'
                )}
        </p>
      </div>
      <Switch
        checked={!disabled}
        disabled={!disabled && environments.length === 0}
        aria-label={title}
        onCheckedChange={(checked) => {
          if (checked) {
            turnOn()
          } else {
            setError(null)
            setPickedServerId(null)
            setConfirming(true)
          }
        }}
      />
      <Dialog open={confirming} onOpenChange={(open) => !saving && setConfirming(open)}>
        <DialogContent className="max-w-sm sm:max-w-sm" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>
              {t('settings.localRuntime.confirmTitle', 'Stop using this computer as a host?')}
            </DialogTitle>
            <DialogDescription>
              {t(
                'settings.localRuntime.confirmDescription',
                'Orca hides this computer’s projects and bots and stops offering it as a host. Nothing is deleted, and anything already running here keeps running. Turn it back on to see everything again.'
              )}
            </DialogDescription>
          </DialogHeader>
          {needsDefaultServer ? (
            <div className="space-y-1.5">
              <Label variant="dialog-muted">
                {t('settings.localRuntime.newProjectsOn', 'Open new projects on')}
              </Label>
              <Select value={serverId ?? undefined} onValueChange={setPickedServerId}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {environments.map((environment) => (
                    <SelectItem key={environment.id} value={environment.id}>
                      {environment.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button variant="outline" disabled={saving} onClick={() => setConfirming(false)}>
              {t('settings.localRuntime.cancel', 'Cancel')}
            </Button>
            <Button disabled={saving || (needsDefaultServer && !serverId)} onClick={turnOff}>
              {saving ? <Loader2 className="animate-spin" /> : null}
              {t('settings.localRuntime.confirm', 'Turn off')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
