// Small synthesized sound effects (Web Audio API, no audio files).
// The AudioContext is created lazily on the first sound, which always follows a user gesture.
let ctx = null;
let master = null;
let muted = false;
try {
    muted = localStorage.getItem("ae-sound") === "0";
} catch {}

function audio() {
    if (muted) return null;
    if (!ctx) {
        const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = 0.5;
        master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
}

function tone(a, { freq, to = freq, start = 0, dur = 0.12, type = "sine", gain = 0.25 }) {
    const t = a.currentTime + start,
        o = a.createOscillator(),
        g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to !== freq) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + dur + 0.02);
}

function noise(a, { start = 0, dur = 0.3, from = 500, to = 2500, gain = 0.18, q = 1.2 }) {
    const t = a.currentTime + start,
        len = Math.ceil(a.sampleRate * dur),
        buf = a.createBuffer(1, len, a.sampleRate),
        data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = a.createBufferSource(),
        f = a.createBiquadFilter(),
        g = a.createGain();
    src.buffer = buf;
    f.type = "bandpass";
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + dur * 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t);
    src.stop(t + dur + 0.02);
}

const SOUNDS = {
    tap: (a) => tone(a, { freq: 520, to: 640, dur: 0.05, gain: 0.08 }),
    whoosh: (a) => {
        noise(a, { dur: 0.38, from: 350, to: 2600, gain: 0.2 });
        tone(a, { freq: 320, to: 880, dur: 0.22, type: "triangle", gain: 0.08 });
    },
    hit: (a) => {
        tone(a, { freq: 180, to: 80, dur: 0.22, type: "square", gain: 0.12 });
        noise(a, { dur: 0.12, from: 900, to: 200, gain: 0.12, q: 0.8 });
    },
    key: (a) => {
        tone(a, { freq: 988, dur: 0.1, type: "triangle", gain: 0.18 });
        tone(a, { freq: 1480, start: 0.08, dur: 0.16, type: "triangle", gain: 0.16 });
    },
    hint: (a) => [1047, 1319, 1568].forEach((f, i) => tone(a, { freq: f, start: i * 0.07, dur: 0.14, gain: 0.14 })),
    win: (a) => {
        [523, 659, 784, 1047].forEach((f, i) => tone(a, { freq: f, start: i * 0.11, dur: 0.18, type: "triangle", gain: 0.2 }));
        tone(a, { freq: 1319, start: 0.46, dur: 0.5, type: "triangle", gain: 0.16 });
    },
    lose: (a) => [440, 370, 311, 247].forEach((f, i) => tone(a, { freq: f, to: f * 0.97, start: i * 0.15, dur: 0.22, type: "sawtooth", gain: 0.07 })),
};

export function sfx(name) {
    try {
        const a = audio();
        if (a && SOUNDS[name]) SOUNDS[name](a);
    } catch {}
}
export const isMuted = () => muted;
export function setMuted(v) {
    muted = !!v;
    try {
        localStorage.setItem("ae-sound", muted ? "0" : "1");
    } catch {}
}
