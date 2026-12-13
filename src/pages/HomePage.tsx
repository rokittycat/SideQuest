import { Link } from 'react-router-dom'

const SCREENS = [
  { to: '/tap', title: 'Fan phone', body: 'Audience tap map with quest interrupts, rewards and the offline outbox.' },
  { to: '/ops', title: 'Ops control room', body: 'Heatmap, alert feed, quest approvals and the activation impact card.' },
  { to: '/admin', title: 'Admin', body: 'Start and stop the simulation that sends the crowd taps.' },
  { to: '/led', title: 'LED wall', body: 'Join QR code and live quest countdowns for the projector.' },
  { to: '/profile', title: 'Fan profile', body: 'Optional age, interests and consent switches for the virtual band.' },
  { to: '/partner', title: 'Partner portal', body: 'Send a campaign brief for an activation and see counts only.' },
]

// static pages copied into the build by scripts/copy-static.mjs: plain links, not routes
const PAGES = [
  { to: '/intro/', title: 'Project intro', body: 'What SideQuest does and how the pieces fit.' },
  { to: '/engine/', title: 'The engine', body: 'How missions are planned, simulated across a whole festival night.' },
  { to: '/map/web/app.html', title: 'Site map', body: 'The rebuilt NIBIRU site in 2D and 3D, with crowd heat.' },
]

const CARD = 'rounded-2xl border border-edge bg-panel p-5 transition hover:border-hot'

function Card({ to, title, body }: (typeof SCREENS)[number]) {
  return (
    <>
      <p className="font-mono text-sm text-hot">{to.replace('/web/app.html', '')}</p>
      <p className="mt-1 text-lg font-bold">{title}</p>
      <p className="mt-2 text-sm text-white/60">{body}</p>
    </>
  )
}

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center gap-8 p-6">
      <div>
        <p className="font-display text-sm uppercase tracking-[0.3em] text-hot">NIBIRU · Costinești</p>
        <h1 className="mt-2 font-display text-5xl leading-none sm:text-6xl">SideQuest</h1>
        <p className="mt-3 text-lg text-white/70">
          The festival is the map and your wristband is the controller. Quests spread the crowd before queues build.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {SCREENS.map((s) => (
          <Link key={s.to} to={s.to} className={CARD}>
            <Card {...s} />
          </Link>
        ))}
        {PAGES.map((s) => (
          <a key={s.to} href={s.to} className={CARD}>
            <Card {...s} />
          </a>
        ))}
      </div>
    </main>
  )
}
