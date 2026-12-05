/** One long-lived tinyasr process reused across recordings; the models load once. */
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

const CHUNK_SAMPLES = 1600

export class ResidentWorker {
  constructor(config, logger) {
    this.config = config
    this.logger = logger
    this.child = undefined
    this.job = undefined
    this.seq = 0
  }

  /** Start the worker when it is not running. */
  async ensure(files) {
    if (this.child !== undefined && this.child.exitCode === null && this.child.signalCode === null) return this.child
    const child = spawn(this.config.serveBinary, [
      '--model', files.model, '--vad', files.vad,
      '--threads', String(this.config.threads), '--beam', String(this.config.beam),
    ], { stdio: ['pipe', 'pipe', 'pipe'] })
    child.on('error', (error) => {
      this.logger?.warn?.('tinyasr: resident worker failed', error)
      this.fail(new Error(String(error?.message ?? error)))
    })
    // A killed worker makes pending writes fail; that is expected during cancellation.
    child.stdin.on('error', () => {})
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk) => {
      // The worker prints one timing line per recording; only real failures matter here.
      const text = String(chunk).trim()
      if (text !== '' && !/took \d+ ms/.test(text)) this.logger?.warn?.('tinyasr-serve:', text.slice(0, 300))
    })
    createInterface({ input: child.stdout }).on('line', (line) => this.onLine(line))
    child.on('close', () => {
      if (this.child === child) this.child = undefined
      this.fail(new Error('tinyasr worker exited'))
    })
    this.child = child
    return child
  }

  /** Resolve the active job with one protocol line. */
  onLine(line) {
    const [kind, , ...rest] = line.split(' ')
    const text = rest.join(' ')
    if (kind === 'FINAL') this.settle(undefined, text)
    else if (kind === 'ERROR') this.settle(new Error(text))
  }

  settle(error, text) {
    const job = this.job
    if (job === undefined) return
    this.job = undefined
    clearTimeout(job.timer)
    job.signal?.removeEventListener('abort', job.abort)
    if (error !== undefined) job.reject(error)
    else job.resolve(text)
  }

  fail(error) {
    this.settle(error)
  }

  /**
   * Recognize one recording.
   * @param files - uncompressed model paths.
   * @param samples - mono 16 kHz f32 samples.
   * @param langs - comma separated language list.
   * @param signal - caller cancellation; the worker is restarted afterwards.
   * @returns transcript and elapsed milliseconds.
   */
  async transcribe(files, samples, langs, signal) {
    signal.throwIfAborted()
    const child = await this.ensure(files)
    signal.throwIfAborted()
    const id = ++this.seq
    const started = Date.now()
    const settled = new Promise((resolve, reject) => {
      const abort = () => {
        this.stop()
        this.settle(signal.reason instanceof Error ? signal.reason : new Error('Speech cancelled'))
      }
      const timer = setTimeout(() => {
        this.stop()
        this.settle(new Error('tinyasr resident worker timed out'))
      }, this.config.timeoutMs)
      timer.unref?.()
      this.job = { resolve, reject, timer, signal, abort }
      signal.addEventListener('abort', abort, { once: true })
    })
    const write = (line) => {
      if (!child.stdin.writable || child.exitCode !== null) return
      try { child.stdin.write(line) } catch {}
    }
    write(`STARTF ${id} ${langs}\n`)
    for (let offset = 0; offset < samples.length; offset += CHUNK_SAMPLES) {
      const slice = samples.subarray(offset, offset + CHUNK_SAMPLES)
      write(`DATA ${id} ${Buffer.from(slice.buffer, slice.byteOffset, slice.byteLength).toString('base64')}\n`)
    }
    write(`END ${id}\n`)
    const text = await settled
    return { text, ms: Date.now() - started }
  }

  /** Kill the worker; the next recording starts a fresh one. */
  stop() {
    const child = this.child
    this.child = undefined
    if (child !== undefined) {
      try { child.stdin.end() } catch {}
      child.kill('SIGTERM')
    }
  }
}
