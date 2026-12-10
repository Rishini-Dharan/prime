/**
 * Detects the user talking over Prime while the cloned voice plays.
 *
 * The mic stays closed to OpenAI during clone playback (Prime would hear itself), so the page
 * listens locally: it learns how loud Prime's own echo is in the (echo-cancelled) mic signal, and
 * reports a barge-in once the mic stays clearly above that level for a moment.
 */
export class BargeIn {
  private echo = 0 // running estimate of Prime's echo level in the mic
  private loudMs = 0
  private heardMs = 0

  constructor(
    private opts = {
      minLevel: 0.03, // absolute floor (RMS 0..1): quiet rooms and soft echo never trigger
      ratio: 2, // speech must be this many times louder than the learned echo
      holdMs: 250, // ...for this long, so a cough or click doesn't cut Prime off
      learnMs: 400, // listen this long before acting, to learn the echo level
    },
  ) {}

  reset() {
    this.echo = 0
    this.loudMs = 0
    this.heardMs = 0
  }

  /** Feed one mic RMS reading taken `dtMs` after the previous one. True = the user is interrupting. */
  update(level: number, dtMs: number): boolean {
    const { minLevel, ratio, holdMs, learnMs } = this.opts
    this.heardMs += dtMs
    const threshold = Math.max(minLevel, this.echo * ratio)
    const loud = this.heardMs > learnMs && level > threshold
    // Learn the echo only from frames that aren't the user talking; rise slowly, fall faster.
    if (!loud) this.echo += (level - this.echo) * (level > this.echo ? 0.05 : 0.2)
    this.loudMs = loud ? this.loudMs + dtMs : 0
    return this.loudMs >= holdMs
  }

  /** For diagnostics: the learned echo level and the level speech must beat. */
  get state() {
    return { echo: this.echo, threshold: Math.max(this.opts.minLevel, this.echo * this.opts.ratio) }
  }
}
