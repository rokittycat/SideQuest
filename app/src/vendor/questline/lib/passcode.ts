// The ops passcode, remembered in this browser so it is typed once. The database still checks it on
// every call; "Lock" on /ops forgets it. No imports, so node can test it directly.
const KEY = 'questline:ops-passcode'

export const getPasscode = () => localStorage.getItem(KEY) ?? ''
export const savePasscode = (passcode: string) => localStorage.setItem(KEY, passcode)
export const forgetPasscode = () => localStorage.removeItem(KEY)

/** True if the saved passcode still works. A rejected one is forgotten; a network error keeps it. */
export async function tryStoredPasscode(verify: (passcode: string) => Promise<boolean>): Promise<boolean> {
  const saved = getPasscode()
  if (!saved) return false
  try {
    if (await verify(saved)) return true
    forgetPasscode()
  } catch {
    // offline: ask, but do not throw the saved one away
  }
  return false
}
