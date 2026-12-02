const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const number = (value, fallback = 0) => typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const fraction = value => clamp(number(value), 0, 1);
const floor = 0.0001; // Exponential envelopes cannot ramp through zero.
const knockBeats = [0, 0.32, 0.64];
const cueGap = new Map(Object.entries({ knock: 0.92, radio: 0.42, bell: 0.24, door: 0.32,
  click: 0.06, scare: 0.95, release: 1, wind: 0.7, brake: 0.48 }));
const anomalyPressure = new Map(Object.entries({ platform: 0.08, reflection: 0.14,
  imposter: 0.26, inside: 0.27, dark: 0.34 }));
const activationEvents = new Set(['click', 'keydown', 'mousedown', 'pointerdown', 'pointerup', 'touchend']);

export function createAudio() {
  let context, mix, master, bed, noise, layers, resume;
  let latest = {}, listener = '', previous, changedDoor = 'front';
  let volume = 70, voices = 0, seed = 0x71a9b2cf;
  let nextBlend = 0, nextJoint = 0, nextRattle = 0, duckUntil = 0;
  let disabled = false;
  const pending = [], lastCue = new Map(), controls = new WeakMap();
  const positions = new Map();

  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function glide(param, value, time, tau, epsilon = 0.001) {
    if (Math.abs(value - (controls.get(param) ?? Infinity)) < epsilon) return;
    controls.set(param, value);
    param.setTargetAtTime(value, time, tau);
  }

  function gain(value, output) {
    const node = context.createGain();
    node.gain.value = value;
    if (output) node.connect(output);
    return node;
  }

  function filter(type, freq, q, output) {
    const node = context.createBiquadFilter();
    node.type = type;
    node.frequency.value = freq;
    node.Q.value = q;
    if (output) node.connect(output);
    return node;
  }

  function space(pan, output) {
    if (typeof context.createStereoPanner === 'function') {
      const input = context.createStereoPanner();
      input.pan.value = pan;
      input.connect(output);
      return { input, move: (value, time) => glide(input.pan, value, time, 0.3) };
    }
    if (typeof context.createChannelMerger !== 'function') return { input: output, move() {} };
    // Equal-power stereo for older WebKit. All inputs to these buses are mono.
    const pair = context.createChannelMerger(2);
    const input = gain(1), left = gain(Math.cos((pan + 1) * Math.PI / 4));
    const right = gain(Math.sin((pan + 1) * Math.PI / 4));
    input.connect(left); input.connect(right);
    left.connect(pair, 0, 0); right.connect(pair, 0, 1); pair.connect(output);
    return { input, move(value, time) {
      const angle = (value + 1) * Math.PI / 4;
      glide(left.gain, Math.cos(angle), time, 0.3);
      glide(right.gain, Math.sin(angle), time, 0.3);
    } };
  }

  function from(pan, ambient = false) {
    // Bounded reusable positions; explicit pan is heard within 0.025 of its input.
    const index = Math.round(clamp(pan, -1, 1) * 20);
    const key = `${ambient ? 'bed' : 'fx'}:${index}`;
    if (!positions.has(key)) positions.set(key, space(index / 20, ambient ? bed : mix).input);
    return positions.get(key);
  }

  function oscillator(type, hz) {
    const node = context.createOscillator();
    node.type = type;
    node.frequency.value = hz;
    return node;
  }

  function noiseSource(loop = false) {
    const node = context.createBufferSource();
    node.buffer = noise;
    node.loop = loop;
    return node;
  }

  function layer({ pan = 0, osc, hz, type = 'bandpass', q = 0.7, rate, depth = 0.15, offset = 0 }) {
    const position = space(pan, bed);
    const amp = gain(0, position.input);
    const mod = rate ? gain(1 - depth, amp) : amp;
    if (rate) {
      const lfo = oscillator('sine', rate);
      lfo.connect(gain(depth, mod.gain));
      lfo.start();
    }
    const source = osc ? oscillator(osc, hz) : noiseSource(true);
    const color = osc ? null : filter(type, hz, q, mod);
    source.connect(color || mod);
    if (osc) source.start();
    else source.start(0, offset);
    return { level: amp.gain, tune: osc ? source.frequency : color.frequency, move: position.move };
  }

  function setup() {
    master = gain(0, context.destination);
    // The compressor catches summed transients; a soft ceiling bounds output even
    // during overlapping cues, independently of the browser's output clipping.
    const clip = context.createWaveShaper();
    clip.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh(1.6 * (i / 512 - 1)) / Math.tanh(1.6));
    clip.connect(master);
    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -15;
    compressor.knee.value = 12;
    compressor.ratio.value = 5;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.18;
    compressor.connect(clip);
    mix = gain(1, compressor);
    bed = gain(1, mix);

    const length = Math.round(context.sampleRate * 4);
    noise = context.createBuffer(1, length, context.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = random() * 2 - 1;
    layers = {
      gust: layer({ hz: 180, q: 0.65, rate: 0.18, depth: 0.36, pan: -0.56 }),
      ice: layer({ hz: 1330, q: 1.3, rate: 0.31, depth: 0.42, pan: 0.58, offset: 1.39 }),
      wheels: layer({ hz: 185, type: 'lowpass', rate: 4.7, depth: 0.12, offset: 2.31 }),
      motor: layer({ osc: 'triangle', hz: 37, rate: 6.3, depth: 0.09 }),
      sub: layer({ osc: 'sine', hz: 46, pan: -0.19 }),
      dissonance: layer({ osc: 'triangle', hz: 50, pan: 0.2, rate: 0.63, depth: 0.32 }),
      filament: layer({ hz: 840, q: 7, rate: 1.27, depth: 0.37, pan: 0.2, offset: 3.11 }),
    };
  }

  function masterLevel(time) {
    glide(master.gain, 0.68 * (volume / 100) ** 1.35, time, 0.045, 0.0001);
  }

  // No context (or resume attempt) before a real gesture. Passing the event is
  // useful in browsers without navigator.userActivation. Denial is a silent no-op.
  async function unlock(event) {
    if (disabled) return false;
    if (context?.state === 'running' && !resume) return true;
    if (resume) return resume;
    const trusted = typeof globalThis.Event === 'function' && event instanceof globalThis.Event &&
      event.isTrusted && activationEvents.has(event.type);
    if (!trusted && !globalThis.navigator?.userActivation?.isActive) return false;
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Audio) return false;
    if (!context) {
      try {
        context = new Audio();
        setup();
      } catch {
        disabled = true;
        try { await context?.close(); } catch { /* Partially initialized graph. */ }
        context = null;
        return false;
      }
    }
    try {
      resume = Promise.resolve(context.resume()).then(() => {
        if (context.state !== 'running') return false;
        const now = context.currentTime;
        masterLevel(now);
        nextJoint = nextRattle = nextBlend = 0;
        update(latest, listener);
        const stamp = Date.now();
        for (const [kind, detail, queuedAt] of pending) if (stamp - queuedAt < 800) playCue(kind, detail);
        return true;
      }).catch(() => false).finally(() => { resume = null; pending.length = 0; });
      return resume;
    } catch {
      return false;
    }
  }

  function shot(source, out, at, duration, level, attack, color, offset) {
    const amp = gain(0, out);
    if (color) { source.connect(color); color.connect(amp); }
    else source.connect(amp);
    amp.gain.setValueAtTime(0, at);
    amp.gain.linearRampToValueAtTime(level, at + attack);
    amp.gain.exponentialRampToValueAtTime(floor, at + duration);
    amp.gain.linearRampToValueAtTime(0, at + duration + 0.01);
    voices++;
    source.onended = () => {
      voices--;
      source.disconnect();
      color?.disconnect();
      amp.disconnect();
    };
    if (offset == null) source.start(at);
    else source.start(at, offset);
    source.stop(at + duration + 0.012);
  }

  function tone(out, at, hz, endHz, duration, amount, type = 'sine', attack = 0.008) {
    if (voices >= 64 || amount <= floor) return;
    const source = oscillator(type, hz);
    if (endHz !== hz) {
      source.frequency.setValueAtTime(hz, at);
      source.frequency.exponentialRampToValueAtTime(endHz, at + duration);
    }
    shot(source, out, at, duration, amount, attack);
  }

  function burst(out, at, hz, endHz, q, duration, amount, attack = 0.008, offset) {
    if (voices >= 64 || amount <= floor) return;
    const color = filter('bandpass', hz, q);
    if (endHz !== hz) {
      color.frequency.setValueAtTime(hz, at);
      color.frequency.exponentialRampToValueAtTime(endHz, at + duration);
    }
    const start = offset ?? random() * Math.max(0, noise.duration - duration - 0.03);
    shot(noiseSource(), out, at, duration, amount, attack, color, start);
  }

  function duck(at, hold, amount) {
    duckUntil = Math.max(duckUntil, at + hold);
    if (typeof bed.gain.cancelAndHoldAtTime === 'function') bed.gain.cancelAndHoldAtTime(at);
    else bed.gain.cancelScheduledValues(at);
    bed.gain.setTargetAtTime(amount, at, 0.022);
    bed.gain.setTargetAtTime(1, duckUntil, 0.20);
  }

  function listenerEnd() { return listener.endsWith('-rear') ? 'rear' : 'front'; }
  function endPan(end) { return (end === 'rear' ? 1 : -1) * (listenerEnd() === end ? 0.74 : 0.41); }

  function relay(out, at, size = 1) {
    burst(out, at, 1440, 510, 0.83, 0.052, 0.19 * size, 0.003);
    tone(out, at, 173, 118, 0.062, 0.087 * size, 'triangle', 0.003);
  }

  function playCue(kind, detail) {
    const now = context.currentTime;
    const at = now + 0.021;
    const gap = cueGap.get(kind);
    if (!gap || now - (lastCue.get(kind) ?? -Infinity) < gap || voices > (kind === 'knock' ? 52 : 37)) return;
    if (volume === 0) return;
    lastCue.set(kind, now);
    const end = detail.end === 'rear' || detail.end === 'front' ? detail.end : changedDoor;
    const defaultPan = kind === 'door' ? endPan(end) : kind === 'radio' ? (listenerEnd() === 'rear' ? 0.18 : -0.18) :
      kind === 'bell' ? endPan(latest.direction === -1 ? 'rear' : 'front') * 0.72 : kind === 'wind' ? 0.61 : 0;
    const out = from(number(detail.pan, defaultPan));
    const chapter = clamp(number(latest.chapter), 0, 3);
    switch (kind) {
      case 'knock': {
        const count = clamp(Math.round(number(detail.count, 1)), 1, 3);
        const glass = detail.surface === 'glass', partition = detail.surface === 'partition';
        duck(now, 0.22 + knockBeats[count - 1], partition ? 0.16 : 0.33);
        for (let i = 0; i < count; i++) {
          const hit = at + knockBeats[i], accent = [1, 0.91, 0.96][i];
          if (glass) {
            burst(out, hit, 2690, 1850, 2.1, 0.072, 0.36 * accent, 0.003, 0.37 + i * 0.22);
            tone(out, hit, 1184, 1055, 0.125, 0.14 * accent, 'sine', 0.003);
          } else if (partition) {
            burst(out, hit, 485, 260, 0.88, 0.103, 0.33 * accent, 0.004, 0.37 + i * 0.22);
            tone(out, hit, 131, 79, 0.158, 0.22 * accent, 'triangle', 0.006);
          } else {
            burst(out, hit, 930, 390, 0.76, 0.095, 0.46 * accent, 0.003, 0.37 + i * 0.22);
            tone(out, hit, 213, 158, 0.137, 0.18 * accent, 'triangle', 0.004);
            tone(out, hit + 0.002, 493, 426, 0.082, 0.066 * accent, 'sine', 0.004);
          }
        }
        break;
      }
      case 'radio': {
        duck(now, 0.79, 0.55);
        relay(out, at, 0.74);
        tone(out, at + 0.03, 1070, 940 - 45 * chapter, 0.16, 0.115, 'sine', 0.014);
        const fragments = [0.13, 0.27, 0.39, 0.55];
        for (let i = 0; i < fragments.length; i++) {
          const start = at + fragments[i];
          burst(out, start, 1640 - i * 190, 970 + i * 120, 2.3, 0.15, 0.28, 0.018);
          tone(out, start + 0.02, 540 + i * 54, 780 - i * 72, 0.105, 0.055, 'triangle', 0.03);
        }
        burst(out, at + 0.74, 2450, 940, 0.9, 0.19, 0.32, 0.014);
        break;
      }
      case 'bell':
        duck(now, detail.request ? 0.88 : 0.32, detail.request ? 0.24 : 0.66);
        burst(out, at, 2750, 1700, 1.2, 0.067, 0.27, 0.003);
        for (const [hz, length, amount] of [[684, 0.96, 0.17], [1049, 0.69, 0.10], [1638, 0.48, 0.082], [2434, 0.24, 0.043]]) {
          tone(out, at, hz, hz * 0.998, length, amount, 'sine', 0.004);
        }
        break;
      case 'door': {
        const open = typeof detail.open === 'boolean' ? detail.open : Boolean(latest.doors?.[end]);
        relay(out, at, 0.66);
        burst(out, at + 0.07, open ? 340 : 670, open ? 1520 : 285, 0.94, 0.61, 0.37, 0.10);
        tone(out, at + 0.12, open ? 103 : 166, open ? 155 : 78, 0.47, 0.088, 'triangle', 0.085);
        relay(out, at + 0.54, open ? 0.5 : 0.94);
        break;
      }
      case 'click': relay(out, at, 0.82); break;
      case 'brake': {
        const length = 0.82 + fraction(number(latest.speed) / 46) * 0.7;
        burst(out, at, 1650, 540, 0.89, length, 0.37, 0.12);
        tone(out, at + 0.06, 305, 107, length * 0.77, 0.098, 'triangle', 0.10);
        tone(out, at + 0.24, 62, 37, length * 0.54, 0.089, 'sine', 0.12);
        break;
      }
      case 'wind':
        burst(out, at, 192, 510, 0.82, 2.7, 0.38, 0.71);
        burst(from(-0.46), at + 0.29, 1600, 930, 1.7, 2.32, 0.19, 0.69);
        break;
      case 'scare':
        duck(now, 0.79, 0.46);
        burst(out, at, 1120, 2440, 1.7, 0.82, 0.36, 0.09);
        tone(out, at, 68, 39, 1.18, 0.20, 'triangle', 0.082);
        tone(out, at + 0.10, 512, 203, 0.79, 0.13, 'sine', 0.09);
        tone(out, at + 0.14, 373, 155, 0.96, 0.105, 'triangle', 0.085);
        break;
      case 'release':
        burst(out, at, 580, 232, 0.74, 2.75, 0.28, 0.28);
        tone(out, at + 0.17, 70, 45, 1.40, 0.092, 'sine', 0.21);
        break;
    }
  }

  function cue(kind, detail = {}) {
    if (!cueGap.has(kind)) return;
    detail = detail && typeof detail === 'object' ? detail : {};
    if (context?.state === 'running' && !resume) playCue(kind, detail);
    else if (resume && pending.length < 4) pending.push([kind, detail, Date.now()]);
  }

  function phaseSound(phase, ending, chapter, age, at) {
    if (voices > 35 || age > 5 || volume === 0) return;
    if (phase === 'check') {
      playCue('radio', {});
    } else if (phase.startsWith('drive')) {
      const out = from(endPan(latest.activeCab?.endsWith?.('-rear') ? 'rear' : 'front'), true);
      burst(out, at, 190, 650, 1.3, 1.36, 0.31, 0.27);
      tone(out, at, 33, 71, 1.44, 0.145, 'triangle', 0.15);
    } else if (phase.startsWith('stop')) {
      const out = from(chapter === 2 ? 0.76 : -0.26, true);
      burst(out, at, 350, chapter === 2 ? 1560 : 210, 1.7, 2.07, 0.33, 0.34);
      tone(out, at + 0.12, 96, 45, 1.18, 0.12, 'triangle', 0.21);
    } else if (ending) {
      if (ending === 'dawn' || ending === 'released') {
        [[130.81, 0.24, 3.45, -0.20], [196, 0.66, 3.28, 0.20], [261.63, 1.19, 3.0, 0.04]].forEach(([hz, delay, duration, pan]) => {
          tone(from(pan), at + delay, hz * 0.995, hz, duration, 0.13, 'sine', 0.39);
        });
      } else {
        // The depot carrier returns, but drifts out of tune instead of resolving.
        [[1070, 940, 0.41], [1070, 881, 1.19], [642, 274, 2.03]].forEach(([hz, dest, delay], i) => {
          const out = from(-0.28 + i * 0.28);
          burst(out, at + delay, 1620, 740, 2, 0.30, 0.21, 0.045);
          tone(out, at + delay + 0.025, hz, dest, 0.35 + i * 0.34, 0.12, 'sine', 0.045);
        });
        tone(from(0), at + 0.36, 41, 57, 4.6, 0.16, 'triangle', 0.77);
      }
    }
  }

  function joints(speed, rear, reversed, at) {
    const size = Math.sqrt(fraction(speed / 46));
    const travel = reversed ? -1 : 1;
    const out = from((rear ? 0.45 : -0.45) * travel, true);
    const far = from((rear ? -0.25 : 0.25) * travel, true);
    burst(out, at, 525, 240, 1.05, 0.104, 0.32 * size, 0.005);
    tone(out, at, 98, 59, 0.13, 0.12 * size, 'triangle', 0.006);
    burst(far, at + Math.max(0.065, 0.16 - speed * 0.002), 440, 189, 1.2, 0.12, 0.20 * size, 0.005);
  }

  function update(state, role) {
    latest = state && typeof state === 'object' ? state : {};
    listener = typeof role === 'string' ? role : '';
    if (context?.state !== 'running') return;
    const now = context.currentTime;
    const phase = typeof latest.phase === 'string' ? latest.phase : 'menu';
    const ending = typeof latest.ending === 'string' && latest.ending ? latest.ending : phase === 'ending' ? 'pending' : '';
    const idle = phase === 'lobby' || phase === 'menu';
    const running = !idle && !ending;
    const driving = running && phase.startsWith('drive');
    const rear = listenerEnd() === 'rear';
    const driver = listener.startsWith('driver-');
    const cab = latest.activeCab === listener;
    const reversed = latest.direction === -1;
    const age = Math.max(0, number(latest.phaseElapsed));
    const chapter = clamp(number(latest.chapter), 0, 3);
    const speed = driving ? clamp(number(latest.speed), 0, 60) : 0;
    const motion = fraction(speed / 48);
    const progress = fraction(latest.progress);
    const anomaly = latest.anomaly;
    const request = latest.falseStop?.state;
    const hush = request === 'approach' ? 0.52 : request === 'calling' ? 0.7 : request === 'answered' ? 0.83 : 0;
    const dark = latest.light === false;
    const frontDoor = Boolean(latest.doors?.front), rearDoor = Boolean(latest.doors?.rear);
    const nearDoor = rear ? rearDoor : frontDoor, farDoor = rear ? frontDoor : rearDoor;
    const signal = typeof latest.signal === 'string' ? latest.signal : '';
    const approach = /платформа|ограничение|approach|restrict/i.test(signal);

    const phaseChanged = phase !== previous?.phase || ending !== previous?.ending;
    const lightChanged = dark !== previous?.dark;
    const frontChanged = frontDoor !== previous?.frontDoor;
    const rearChanged = rearDoor !== previous?.rearDoor;
    const roleChanged = listener !== previous?.role;
    const sceneChanged = phaseChanged || roleChanged || lightChanged || frontChanged || rearChanged ||
      anomaly !== previous?.anomaly || signal !== previous?.signal || latest.activeCab !== previous?.activeCab;
    if (frontChanged || rearChanged) changedDoor = rearChanged && (!frontChanged || rear) ? 'rear' : 'front';
    if (phaseChanged) {
      nextJoint = now + 0.09;
      nextRattle = now + 2.2 + random() * 2;
      if (!idle && ending !== 'pending') phaseSound(phase, ending, chapter, age, now + 0.03);
    } else if (lightChanged && running && volume > 0 && voices < 35) {
      const out = from(rear ? 0.33 : -0.33, true);
      burst(out, now + 0.029, dark ? 1080 : 440, dark ? 180 : 1940, 2, 0.34, 0.23, 0.018);
    }
    previous = { phase, ending, dark, frontDoor, rearDoor, anomaly, signal, role: listener, activeCab: latest.activeCab };

    const stage = chapter === 3 && phase.startsWith('stop') ? 0.42 * fraction(age / 95) :
      0.16 * fraction(age / 103) + (driving ? 0.08 * progress : 0);
    const level = number(latest.level);
    const escalation = level >= 1 ? 0.57 * fraction((level - 1) / 9) ** 1.25 : 0.088 * chapter;
    const pressure = running ? fraction(escalation + stage * (level >= 1 ? 0.55 : 1) +
      0.13 * fraction(number(latest.elapsed) / 1020) + (anomalyPressure.get(anomaly) ?? 0) + (dark ? 0.19 : 0)) : 0;

    if (now >= nextBlend || sceneChanged) {
      nextBlend = now + 0.045;
      const tail = ending ? (ending === 'dawn' ? 0.14 : 0.26) : 0;
      const exposed = (nearDoor ? 0.78 : 0) + (farDoor ? 0.27 : 0);
      const frozenPond = !driving && chapter === 2 ? 0.038 : 0;
      const wind = idle ? 0.067 : ending ? tail * 0.12 : 0.16 + 0.15 * motion + 0.17 * exposed + frozenPond;
      const ends = rear ? 1 : -1;
      const flow = (reversed ? -1 : 1) * (0.23 + motion * 0.26);
      const levels = (name, level, hz, pan) => {
        const channel = layers[name];
        glide(channel.level, level * (1 - hush), now, hush ? 0.16 : 0.27);
        if (hz != null) glide(channel.tune, hz, now, 0.36, 0.07);
        if (pan != null) channel.move(pan, now);
      };
      levels('gust', wind, 164 + 155 * motion + 89 * exposed, nearDoor ? ends * 0.76 : -flow);
      levels('ice', idle ? 0.019 : ending ? tail * 0.043 : 0.055 + 0.12 * motion + 0.16 * exposed + frozenPond,
        1170 + 1260 * exposed + 480 * motion, nearDoor ? ends * 0.92 : -ends * 0.56);
      levels('wheels', motion * (driver ? 0.45 : 0.56), 174 + 306 * motion, 0.6 * flow);
      levels('motor', driving ? (0.027 + motion * 0.109) * (cab ? 1 : 0.68) : running ? 0.019 : 0,
        34 + 66 * motion, cab ? 0 : ends * -0.37);
      levels('sub', 0.135 * pressure ** 1.42, 43 + 7 * pressure);
      levels('dissonance', 0.092 * pressure ** 1.65, 46 + 22 * pressure);
      levels('filament', pressure * (dark ? 0.076 : 0.043) + (driving && approach ? 0.022 : 0),
        580 + 320 * pressure + (driving && approach ? 180 : 0), ends * 0.29);
    }

    // Use the audio clock for tight bogie timing, but never catch up missed events
    // after a stalled tab or network pause. The mix has no timers of its own.
    if (!hush && speed > 3 && now + 0.24 >= nextJoint && volume > 0 && voices < 32) {
      const at = Math.max(now + 0.018, nextJoint);
      joints(speed, rear, reversed, at);
      nextJoint = at + clamp(24 / speed, 0.45, 2.15) * (0.90 + random() * 0.19);
    } else if (speed <= 3) nextJoint = now + 0.09;
    if (!hush && running && now >= nextRattle && volume > 0 && voices < 29) {
      const local = random() > 0.44 ? listenerEnd() : rear ? 'front' : 'rear';
      const out = from(endPan(local), true);
      const at = now + 0.024, pitch = 295 + random() * 430;
      burst(out, at, pitch * 2.35, pitch, 2.4, 0.29, 0.14 + motion * 0.045, 0.027);
      tone(out, at + 0.026, pitch, pitch * 0.83, 0.18, 0.065, 'triangle', 0.021);
      nextRattle = now + (driving ? 3.7 : 7.4) + random() * (driving ? 5 : 9) - 1.8 * pressure;
    }
  }

  function setVolume(percent) {
    const value = typeof percent === 'string' && percent.trim() ? Number(percent) : percent;
    volume = clamp(number(value, volume), 0, 100);
    if (context?.state === 'running') masterLevel(context.currentTime);
  }

  return { unlock, update, cue, setVolume };
}
