// Local mode: this tab is one more candidate to run the demo night (Alexa's demo director, docs/demo-director.md).
// One tab of the site leads and runs the whole night (feed, host, partner tick, loop); the others, this one
// included when it does not lead, send their calls to it. Nothing here ticks the night by hand any more.
import { useEffect } from 'react'
import { backend, mode } from './mode'
import { startNightIfNew } from './startNight'

type Role = 'solo' | 'pending' | 'leader' | 'follower'
const useRole: () => Role = backend.demo?.useRole ?? (() => 'solo')
/** /demo/ embeds the app with ?autostart=0: its own steps start the night. */
const AUTOSTART = new URLSearchParams(location.search).get('autostart') !== '0'

export function LocalHost() {
  const role = useRole()
  useEffect(() => { if (mode === 'local') backend.demo?.join() }, [])
  // Leading (or alone, without Web Locks): start a night nobody has started yet.
  useEffect(() => {
    if (mode === 'local' && AUTOSTART && (role === 'leader' || role === 'solo')) void startNightIfNew()
  }, [role])
  return null
}
