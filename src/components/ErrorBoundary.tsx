import { Component, type ReactNode } from 'react'

/** A render error shows a recovery card instead of a blank screen mid-demo. */
export class ErrorBoundary extends Component<{ children: ReactNode; onReset?: () => void }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error) {
    console.error('[Prime] UI error:', error)
  }

  reset = () => {
    this.setState({ error: null })
    this.props.onReset?.()
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div role="alert" className="mx-auto mt-[10vh] max-w-sm px-6 text-center">
        <p className="font-serif text-[26px] leading-tight text-forest-deep">Something went wrong on this screen.</p>
        <p className="mt-2 text-[14px] leading-relaxed text-ink-muted">The rest of Prime still works. Reset this view to carry on.</p>
        <p className="mt-3 break-words font-mono text-[12px] text-terracotta">{this.state.error.message}</p>
        <button className="btn-primary mt-5" onClick={this.reset}>
          Reset this view
        </button>
      </div>
    )
  }
}
