/**
 * Routes page-generated audio through a local WebRTC connection (this page to itself).
 *
 * Browsers' echo cancellers only subtract audio that arrives over WebRTC. The cloned voice is
 * produced by Web Audio, so without this the mic hears Prime at full volume and the user can't
 * talk over it. Played as a "remote" WebRTC track, it is cancelled from the mic like call audio.
 */
export async function echoLoopback(stream: MediaStream, timeoutMs = 3000): Promise<{ stream: MediaStream; close: () => void }> {
  const a = new RTCPeerConnection()
  const b = new RTCPeerConnection()
  const close = () => {
    a.close()
    b.close()
  }
  try {
    a.onicecandidate = (e) => e.candidate && void b.addIceCandidate(e.candidate)
    b.onicecandidate = (e) => e.candidate && void a.addIceCandidate(e.candidate)
    const received = new Promise<MediaStream>((resolve) => {
      b.ontrack = (e) => resolve(e.streams[0] ?? new MediaStream([e.track]))
    })
    stream.getTracks().forEach((t) => a.addTrack(t, stream))
    const offer = await a.createOffer()
    await a.setLocalDescription(offer)
    await b.setRemoteDescription(offer)
    const answer = await b.createAnswer()
    // Opus defaults to a low speech bitrate; ask for more so the voice isn't dulled.
    answer.sdp = answer.sdp?.replace('useinbandfec=1', 'useinbandfec=1;maxaveragebitrate=128000')
    await b.setLocalDescription(answer)
    await a.setRemoteDescription(answer)
    const out = await Promise.race([
      received,
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('loopback timed out')), timeoutMs)),
    ])
    return { stream: out, close }
  } catch (err) {
    close()
    throw err
  }
}
