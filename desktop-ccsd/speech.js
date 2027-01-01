// Arabic speech recognition on this computer. Runs in its own process, without any network: no sound leaves the device.
const os = require('os'), path = require('path');
const dir = process.argv[2] || path.join(__dirname, 'ai'), f = (n) => path.join(dir, n);
const sherpa = require('sherpa-onnx-node');
const RATE = 16000, FRAME = 512, KEEP = RATE * 15;
let rec, vad, past, total, rest, n;

function load() {
  rec ??= new sherpa.OfflineRecognizer({ featConfig: { sampleRate: RATE, featureDim: 80 }, modelConfig: { transducer: { encoder: f('encoder.int8.onnx'), decoder: f('decoder.int8.onnx'), joiner: f('joiner.int8.onnx') }, tokens: f('tokens.txt'), modelType: 'nemo_transducer', numThreads: Math.max(2, Math.min(6, Math.ceil(os.cpus().length / 2))), provider: 'cpu' } });
}
function start() {
  load(); vad = new sherpa.Vad({ sileroVad: { model: f('silero_vad.onnx'), threshold: 0.4, minSilenceDuration: 0.6, minSpeechDuration: 0.12, windowSize: FRAME }, sampleRate: RATE, numThreads: 1, provider: 'cpu' }, 30);
  past = new Float32Array(KEEP); total = 0; n = 0; rest = new Float32Array(0);
}
/** One utterance to text. Quiet voices are amplified; a short word needs silence around it to be understood. */
function recognise(a, volume, around) {
  let max = 1e-4; for (const x of a) max = Math.max(max, Math.abs(x));
  const gain = Math.min(20, volume / max), pad = Math.round(RATE * around), b = new Float32Array(a.length + 2 * pad); for (let i = 0; i < a.length; i++) b[pad + i] = a[i] * gain;
  const st = rec.createStream(); st.acceptWaveform({ sampleRate: RATE, samples: b }); rec.decode(st); return rec.getResult(st).text.trim();
}
// before and after in seconds, volume, silence around, speed: the same six looks as the Android app (Speech.java), chosen on real recordings
const CUTS = [[0, 0, .7, .5, 1], [.25, .1, .7, .5, 1], [.1, .2, .7, 1, 1], [.4, .3, .5, .3, 1], [.15, .1, .7, .5, 1.15], [.15, .1, .7, .7, .9]];
function readings(a, from, to) {
  const out = [];
  for (const [before, after, volume, around, speed] of CUTS) {
    let x = a.subarray(Math.max(0, from - Math.round(before * RATE)), Math.min(a.length, to + Math.round(after * RATE)));
    if (speed !== 1) { const y = new Float32Array(Math.round(x.length * speed)); for (let i = 0; i < y.length; i++) { const p = i / speed, j = Math.min(p | 0, x.length - 2); y[i] = x[j] + (x[j + 1] - x[j]) * Math.min(1, p - j); } x = y; }
    out.push(recognise(x, volume, around)); if (out.length === 2 && out[1] && out[1] === out[0]) break;   // clear enough
  }
  return out;
}
function hear(chunk, ev) {
  if (!vad) return; const all = new Float32Array(rest.length + chunk.length); all.set(rest); all.set(chunk, rest.length); let at = 0;
  for (; at + FRAME <= all.length; at += FRAME) {
    const x = all.slice(at, at + FRAME); let max = 0; for (const v of x) max = Math.max(max, Math.abs(v));
    past.copyWithin(0, FRAME); past.set(x, KEEP - FRAME); total += FRAME; vad.acceptWaveform(x);
    if (++n % 3 === 0) ev('level', String(Math.min(100, Math.round(max * 220))));
    while (!vad.isEmpty()) { const s = vad.front(false), from = s.start - (total - KEEP), to = from + s.samples.length; vad.pop(); ev('busy', ''); ev('text', JSON.stringify(readings(past, Math.max(0, from), Math.min(KEEP, to)))); }
  }
  rest = all.slice(at);
}
const port = process.parentPort;
if (port) port.on('message', ({ data: m }) => {
  const ev = (type, value) => port.postMessage({ type, value });
  try { if (m.op === 'start') { start(); ev('ready', ''); } else if (m.op === 'sound') hear(new Float32Array(m.samples), ev); else if (m.op === 'stop') vad = null; } catch (e) { vad = null; ev('error', String(e?.message ?? e)); }
});
else module.exports = { start, hear };
