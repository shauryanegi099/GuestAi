// A browser with a voice, a microphone and an ear that are only pretended. What is made of them is real. Runs in the page, before anything else does:
//   await page.addInitScript(pretend)
// Then window.person('Yes, we do') says something, and window.told() tells what the page has said, how often it asked for the microphone, and how many ears are open.
export function pretend() {
  const w = window as unknown as Record<string, unknown>
  const said: string[] = []
  class Ear {
    on = false
    /** Only a browser that has this can listen while it speaks. */
    processLocally = false
    onresult?: (e: unknown) => void
    onstart?: () => void
    onend?: () => void
    heard: { transcript: string }[][] = []
    start() {
      this.on = true
      ears.push(this)
      setTimeout(() => this.onstart?.(), 2)
    }
    stop() {
      this.on = false
      setTimeout(() => this.onend?.(), 60)
    }
    abort() {
      this.stop()
    }
  }
  const ears: Ear[] = []
  w.SpeechRecognition = w.webkitSpeechRecognition = Ear
  const timers: ReturnType<typeof setTimeout>[] = []
  const voice = {
    speaking: false,
    getVoices: () => [{ name: 'Samantha', lang: 'en-US', default: true }],
    addEventListener() {},
    removeEventListener() {},
    pause() {},
    resume() {},
    cancel: () => timers.splice(0).forEach(clearTimeout),
    speak(u: { text: string; volume: number; onstart?(): void; onend?(): void }) {
      if (!u.volume) return
      said.push(u.text)
      timers.push(
        setTimeout(() => u.onstart?.(), 5),
        setTimeout(() => u.onend?.(), 5 + u.text.length * 25),
      )
    },
  }
  Object.defineProperty(window, 'speechSynthesis', { value: voice })
  w.SpeechSynthesisUtterance = class {
    volume = 1
    text: string
    constructor(text: string) {
      this.text = text
    }
  }
  let asked = 0
  let mouth: AudioParam | undefined
  const getUserMedia = () => {
    asked++
    const sound = new AudioContext()
    const [hum, loud, into] = [sound.createOscillator(), sound.createGain(), sound.createMediaStreamDestination()]
    mouth = loud.gain
    mouth.value = 0
    hum.connect(loud).connect(into)
    hum.start()
    return Promise.resolve(into.stream)
  }
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia } })
  // Word by word, as somebody speaks. Whoever begins to listen in the middle hears only the rest.
  w.person = async (text: string) => {
    if (mouth) mouth.value = 0.3
    await new Promise(done => setTimeout(done, 400))
    let ear: Ear | undefined
    let is = [{ transcript: '' }]
    for (const word of text.split(' ')) {
      const now = ears.findLast(e => e.on)
      if (now !== ear) now?.heard.push((is = Object.assign([{ transcript: '' }], { isFinal: false })))
      ear = now
      is[0]!.transcript += ' ' + word
      ear?.onresult?.({ results: ear.heard })
      await new Promise(done => setTimeout(done, 120))
    }
    if (mouth) mouth.value = 0
  }
  w.told = () => ({ said, asked, on: ears.filter(e => e.on).length })
}
