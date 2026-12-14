/** One long-lived tinyasr process reused across recordings; the models load once. */
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

// Batch mode accepts arbitrary sample-aligned DATA chunks. Bound each write;
// wait for the pipe to drain instead of queuing an entire long recording.
const CHUNK_SAMPLES = 4096

export class ResidentWorker {
  constructor(config, logger) {
    this.config = config
    this.logger = logger
    this.child = undefined
    this.job = undefined
    this.seq = 0
  }

  /** Start the worker when it is not running. */
  ensure(files) {
    if (this.child !== undefined && this.child.exitCode === null && this.child.signalCode === null) return this.child
    const args = [
      '--model', files.model, '--vad', files.vad,
      '--threads', String(this.config.threads), '--beam', String(this.config.beam),
    ]
    if (files.para !== undefined) args.push('--para', files.para)
    const child = spawn(this.config.serveBinary, args, { stdio: ['pipe', 'pipe', 'pipe'] })
    child.on('error', (error) => {
      if (this.child !== child) return
      this.logger?.warn?.('tinyasr: resident worker failed', error)
      this.stop(error)
    })
    // EPIPE from a cancelled child cannot affect its replacement.
    child.stdin.on('error', (error) => { if (this.child === child) this.stop(error) })
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk) => {
      // The worker prints one timing line per recording; only real failures matter here.
      const text = String(chunk).trim()
      if (text !== '' && !/took \d+ ms/.test(text)) this.logger?.warn?.('tinyasr-serve:', text.slice(0, 300))
    })
    createInterface({ input: child.stdout }).on('line', (line) => this.onLine(child, line))
    child.on('close', () => {
      if (this.child !== child) return
      this.child = undefined
      this.settle(this.job, new Error('tinyasr worker exited'))
    })
    this.child = child
    return child
  }

  /** Resolve the active job with one protocol line. */
  onLine(child, line) {
    const job = this.job
    if (this.child !== child || job?.child !== child) return
    const frame = /^(FINAL|ERROR) (\d+)(?: (.*))?$/.exec(line)
    if (frame === null || frame[2] !== String(job.id)) return
    if (frame[1] === 'FINAL') this.settle(job, undefined, frame[3] ?? '')
    else this.stop(new Error(frame[3] || 'tinyasr worker rejected the recording'))
  }

  settle(job, error, text) {
    if (job === undefined || this.job !== job) return
    this.job = undefined
    clearTimeout(job.timer)
    job.signal?.removeEventListener('abort', job.abort)
    job.resume?.()
    if (error !== undefined) job.reject(error)
    else job.resolve(text)
  }

  async send(job, samples, langs) {
    const { child, id } = job
    const write = (line) => {
      if (this.job !== job) return undefined
      if (!child.stdin.writable) throw new Error('tinyasr worker input is closed')
      if (child.stdin.write(line)) return undefined
      return new Promise(resolve => {
        job.resume = () => {
          child.stdin.removeListener('drain', job.resume)
          job.resume = undefined
          resolve()
        }
        child.stdin.once('drain', job.resume)
      })
    }
    const first = write(`STARTF ${id} ${langs}\n`)
    if (first !== undefined) await first
    for (let offset = 0; this.job === job && offset < samples.length; offset += CHUNK_SAMPLES) {
      const slice = samples.subarray(offset, offset + CHUNK_SAMPLES)
      const data = Buffer.from(slice.buffer, slice.byteOffset, slice.byteLength).toString('base64')
      const waiting = write(`DATA ${id} ${data}\n`)
      if (waiting !== undefined) await waiting
    }
    const last = write(`END ${id}\n`)
    if (last !== undefined) await last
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
    if (this.job !== undefined) throw new Error('tinyasr worker is processing another recording')
    const child = this.ensure(files)
    // The native protocol uses nonzero u32 IDs.
    this.seq = this.seq % 0xffff_ffff + 1
    const started = Date.now()
    const job = { id: this.seq, child, signal }
    const settled = new Promise((resolve, reject) => {
      Object.assign(job, { resolve, reject })
      job.abort = () => { if (this.job === job) this.stop(signal.reason ?? new Error('Speech cancelled')) }
      job.timer = setTimeout(() => {
        if (this.job === job) this.stop(new Error('tinyasr resident worker timed out'))
      }, this.config.timeoutMs)
      job.timer.unref?.()
      this.job = job
      signal.addEventListener('abort', job.abort, { once: true })
    })
    void this.send(job, samples, langs).catch(error => { if (this.job === job) this.stop(error) })
    const text = await settled
    return { text, ms: Date.now() - started }
  }

  /** Kill the worker; the next recording starts a fresh one. */
  stop(reason = new Error('tinyasr worker stopped')) {
    const child = this.child
    this.child = undefined
    this.settle(this.job, reason)
    if (child !== undefined) {
      child.stdin.destroy()
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
    }
  }
}
