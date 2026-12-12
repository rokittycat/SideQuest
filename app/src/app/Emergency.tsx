// An emergency message from ops covers every screen.
export function Emergency({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <div className="emergency" role="alert">
      <div className="emergency-card">
        <div className="emergency-title">Message from the festival</div>
        <p>{message}</p>
        <p className="emergency-sub">Follow the instructions of festival staff.</p>
      </div>
    </div>
  )
}
