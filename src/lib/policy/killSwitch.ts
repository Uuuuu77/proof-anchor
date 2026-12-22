export type KillSwitchSettings = {
  kill_switch?: boolean | null
} | null | undefined

export type KillSwitchDecision = {
  allowed: boolean
  paused: boolean
  reason: 'ok' | 'kill_switch' | 'settings_unavailable'
  message: string
}

export const KILL_SWITCH_PAUSED_MESSAGE = 'Buddy is paused. Turn off the kill switch in settings to resume.'

// One flag stops every Bud. Missing settings fail closed.
export function checkKillSwitch(settings: KillSwitchSettings): KillSwitchDecision {
  if (!settings || typeof settings !== 'object') {
    return { allowed: false, paused: true, reason: 'settings_unavailable', message: 'Buddy settings are unavailable. Buddy stays paused until settings load.' }
  }
  if (settings.kill_switch !== false) {
    return { allowed: false, paused: true, reason: 'kill_switch', message: KILL_SWITCH_PAUSED_MESSAGE }
  }
  return { allowed: true, paused: false, reason: 'ok', message: '' }
}
