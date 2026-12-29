// An engine by its exhaust, V8 or V12 (voices.js). Loaded as raw text into a Blob URL, so this file must
// stay self-contained: no imports.
//
// Every cylinder fires as its own pressure pulse, placed in crank degrees. The
// firing order alternates banks, each bank drives its own exhaust pipe (a damped
// feedback comb), and the two are summed, DC-blocked and driven into a soft clipper.

class EngineProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    const k = (name, defaultValue, minValue, maxValue) => ({
      name, defaultValue, minValue, maxValue, automationRate: 'k-rate',
    });
    return [k('rpm', 1000, 0, 16000), k('load', 0, 0, 1), k('boost', 0, 0, 1), k('limit', 0, 0, 1)];
  }

  constructor({ processorOptions }) {
    super();
    let seed = 0x2f6e2b1;
    this.random = () => {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      return (seed >>> 0) / 4294967296;
    };
    this.rpm = 1000;
    this.load = 0;
    this.boost = 0;
    this.speakAs(processorOptions);
    this.dcR = Math.exp((-2 * Math.PI * 28) / sampleRate);
    this.dcX = 0;
    this.dcY = 0;
    this.time = 0;
    this.alive = true;
    this.port.onmessage = (e) => { if (e.data === 'stop') this.alive = false; else this.speakAs(e.data); };
  }

  speakAs(voice) {
    const n = voice.banks.length;
    this.voice = voice;
    this.cylAmp = Float32Array.from({ length: n }, () => (0.93 + 0.14 * this.random()) * voice.level);
    this.cylLate = Float32Array.from({ length: n }, () => (20 / n) * this.random()); // degrees
    this.crank = 0; // degrees since the last firing slot
    this.slot = 0;
    this.age = [1000, 1000]; // per bank: crank degrees since its pulse began
    this.amp = [0, 0];
    this.hiss = [0, 0];
    this.pipes = voice.pipes.map((ms) => ({
      buf: new Float32Array(1024), at: 0, delay: (ms / 1000) * sampleRate, lp: 0,
    }));
    this.pipeLp = 1 - Math.exp((-2 * Math.PI * voice.dark) / sampleRate);
  }

  fire(limit) {
    const cyl = this.slot, { banks, weak, lope } = this.voice, bank = banks[cyl];
    this.slot = (cyl + 1) % banks.length;
    const rpm = this.rpm, load = this.load;
    const idle = Math.max(0, Math.min(1, (2200 - rpm) / 1200));
    const overrun = load < 0.12 && rpm > 2800 ? 1 : 0;
    // Cycle-to-cycle scatter: large at idle (lope) and on the overrun (burble).
    const scatter = 0.05 + 0.22 * idle * lope + 0.3 * overrun;
    let a = this.cylAmp[cyl] * (0.3 + 0.7 * load) * (1 + scatter * (this.random() * 2 - 1));
    if (weak.includes(cyl)) a *= 1 - 0.3 * idle * lope;
    // Limiter: fuel cut in bursts, about 17 a second.
    if (limit > 0.5 && (this.time * 17) % 1 < 0.55) a *= 0.08;
    this.amp[bank] = a;
    this.age[bank] = -this.cylLate[cyl];
    this.hiss[bank] = 1;
  }

  process(inputs, outputs, params) {
    const out = outputs[0][0];
    const n = out.length;
    const tRpm = params.rpm[0], tLoad = params.load[0], tBoost = params.boost[0];
    const limit = params.limit[0];
    const smooth = 1 - Math.exp(-1 / (0.012 * sampleRate));
    const { age, amp, hiss, pipes, pipeLp, voice } = this;
    const { pulse, recoil, echo, rasp } = voice, [soft, hard] = voice.drive, every = 720 / voice.banks.length;

    for (let i = 0; i < n; i++) {
      this.rpm += (tRpm - this.rpm) * smooth;
      this.load += (tLoad - this.load) * smooth;
      this.boost += (tBoost - this.boost) * smooth;
      const load = this.load;
      const step = (this.rpm * 6) / sampleRate; // crank degrees per sample
      this.time += 1 / sampleRate;
      this.crank += step;
      if (this.crank >= every) {
        this.crank -= every;
        this.fire(limit);
      }
      const hissDecay = 1 - step / (0.3 * pulse);
      let sum = 0;
      for (let b = 0; b < 2; b++) {
        const p = (age[b] += step);
        let x = 0;
        if (p >= 0 && p < pulse) {
          // Skewed half sine: a steep front, which is where the bark comes from.
          const u = p / pulse;
          x = Math.sin(Math.PI * Math.sqrt(u)) * (1 - 0.35 * u);
        } else if (p >= pulse && p < recoil) {
          x = -0.32 * Math.sin((Math.PI * (p - pulse)) / (recoil - pulse)); // rarefaction
        }
        x *= amp[b];
        if (p >= 0) {
          x += (0.06 + 0.24 * load) * rasp * amp[b] * hiss[b] * (this.random() * 2 - 1);
          hiss[b] *= hissDecay > 0 ? hissDecay : 0;
        }
        const pipe = pipes[b];
        let r = pipe.at - pipe.delay;
        if (r < 0) r += 1024;
        const r0 = r | 0;
        const f = r - r0;
        const delayed = pipe.buf[r0] * (1 - f) + pipe.buf[(r0 + 1) & 1023] * f;
        pipe.lp += (delayed - pipe.lp) * pipeLp;
        const y = x - echo * pipe.lp;
        pipe.buf[pipe.at] = y;
        pipe.at = (pipe.at + 1) & 1023;
        sum += y;
      }
      const dc = sum - this.dcX + this.dcR * this.dcY;
      this.dcX = sum;
      this.dcY = dc;
      const drive = soft + hard * load + 0.4 * this.boost;
      // Padé tanh: cheap, and exactly +-1 at the clamp.
      let v = drive * dc;
      v = v > 3 ? 3 : v < -3 ? -3 : v;
      out[i] = ((v * (27 + v * v)) / (27 + 9 * v * v)) * (0.52 + 0.13 * load);
    }
    for (let c = 1; c < outputs[0].length; c++) outputs[0][c].set(out);
    return this.alive;
  }
}

registerProcessor('kaze-engine', EngineProcessor);
