(function (global) {
  'use strict';

  var DEG2RAD = Math.PI / 180;
  var TWO_PI = Math.PI * 2;

  var CONST = Object.freeze({
    TREE_HEIGHT: 11.2,
    STAR_Y: 11.55,
    TREE_BASE_RADIUS: 4.65,
    FOV_DEG: 42,
    HERO_CAM: Object.freeze({
      targetY: 4.95,
      distance: 22.0,
      yaw: 0,
      pitch: 0.068
    }),
    OVERLOOK_CAM: Object.freeze({
      targetY: 4.5,
      distance: 41.0,
      yaw: 0.04,
      pitch: 0.235
    }),
    TOTAL_CINEMA_DURATION: 30.6,
    NEAR_PLANE: 0.2,
    FAR_PLANE: 260.0
  });

  var CODE_LINES = [
    { num: 1,  text: '// Aurora on ice',             start: 0.00, end: 0.00 },
    { num: 2,  text: 'const tree = new Pine();',     start: 0.00, end: 0.00 },
    { num: 3,  text: '',                             start: 0.00, end: 0.00 },
    { num: 4,  text: 'const light = ice.spark();',   start: 0.06, end: 0.96 },
    { num: 5,  text: 'await light.traceLove();',     start: 1.02, end: 1.97 },
    { num: 6,  text: 'const dust = light.burst();',  start: 2.02, end: 2.98 },
    { num: 7,  text: 'dust.unfold(aurora);',         start: 3.03, end: 3.74 },
    { num: 8,  text: 'tree.gather(dust);',           start: 3.80, end: 4.72 },
    { num: 9,  text: 'await tree.weave();',          start: 4.78, end: 5.47 },
    { num: 10, text: '',                             start: 5.50, end: 5.50 },
    { num: 11, text: 'tree.tip = star(dust);',       start: 5.54, end: 6.24 },
    { num: 12, text: 'sky.bloom(tree.tip);',         start: 6.28, end: 6.97 },
    { num: 13, text: 'write("Merry Christmas");',    start: 7.01, end: 7.72 }
  ];

  var PALETTE_RGB_KEYS = [
    'skyTop',
    'skyMid',
    'skyHorizon',
    'iceBase',
    'auroraA',
    'auroraB',
    'auroraC',
    'treeCore',
    'treeMid',
    'treeOuter',
    'ribbonA',
    'ribbonB',
    'ribbonC',
    'garland',
    'wingLeft',
    'wingRight'
  ];

  var THEMES = {
    aurora: {
      skyTop: [0.012, 0.032, 0.088],
      skyMid: [0.035, 0.095, 0.205],
      skyHorizon: [0.085, 0.215, 0.365],
      iceBase: [0.018, 0.048, 0.115],
      auroraA: [0.11, 0.92, 0.72],
      auroraB: [0.42, 0.56, 0.98],
      auroraC: [0.68, 0.44, 0.96],
      treeCore: [0.92, 0.97, 1.0],
      treeMid: [0.56, 0.80, 0.99],
      treeOuter: [0.30, 0.56, 0.92],
      ribbonA: [0.45, 0.98, 0.92],
      ribbonB: [0.82, 0.68, 1.0],
      ribbonC: [0.95, 0.98, 1.0],
      garland: [1.0, 0.85, 0.52],
      wingLeft: [0.82, 0.54, 0.99],
      wingRight: [0.38, 0.95, 0.92],
      accentHex: '#6ef5df'
    },
    pink: {
      skyTop: [0.055, 0.018, 0.085],
      skyMid: [0.135, 0.045, 0.165],
      skyHorizon: [0.265, 0.105, 0.265],
      iceBase: [0.068, 0.022, 0.092],
      auroraA: [1.0, 0.46, 0.74],
      auroraB: [0.78, 0.48, 0.98],
      auroraC: [1.0, 0.76, 0.64],
      treeCore: [1.0, 0.94, 0.97],
      treeMid: [1.0, 0.66, 0.84],
      treeOuter: [0.82, 0.42, 0.78],
      ribbonA: [1.0, 0.74, 0.88],
      ribbonB: [1.0, 0.86, 0.66],
      ribbonC: [0.96, 0.84, 1.0],
      garland: [1.0, 0.88, 0.64],
      wingLeft: [1.0, 0.56, 0.78],
      wingRight: [0.86, 0.62, 1.0],
      accentHex: '#ff8ec7'
    },
    emerald: {
      skyTop: [0.015, 0.038, 0.048],
      skyMid: [0.032, 0.095, 0.098],
      skyHorizon: [0.085, 0.195, 0.165],
      iceBase: [0.016, 0.052, 0.058],
      auroraA: [0.18, 0.88, 0.56],
      auroraB: [0.96, 0.78, 0.34],
      auroraC: [0.88, 0.28, 0.36],
      treeCore: [0.98, 0.96, 0.88],
      treeMid: [0.24, 0.74, 0.48],
      treeOuter: [0.08, 0.42, 0.28],
      ribbonA: [1.0, 0.84, 0.42],
      ribbonB: [0.92, 0.32, 0.38],
      ribbonC: [0.98, 0.96, 0.88],
      garland: [1.0, 0.86, 0.46],
      wingLeft: [0.96, 0.78, 0.38],
      wingRight: [0.26, 0.86, 0.62],
      accentHex: '#f4cf6e'
    },
    sapphire: {
      skyTop: [0.010, 0.018, 0.068],
      skyMid: [0.028, 0.052, 0.165],
      skyHorizon: [0.075, 0.145, 0.325],
      iceBase: [0.014, 0.032, 0.095],
      auroraA: [0.38, 0.66, 1.0],
      auroraB: [0.76, 0.88, 1.0],
      auroraC: [0.46, 0.38, 0.96],
      treeCore: [0.97, 0.99, 1.0],
      treeMid: [0.66, 0.82, 1.0],
      treeOuter: [0.24, 0.42, 0.88],
      ribbonA: [0.84, 0.93, 1.0],
      ribbonB: [0.52, 0.74, 1.0],
      ribbonC: [0.98, 0.99, 1.0],
      garland: [0.94, 0.96, 1.0],
      wingLeft: [0.52, 0.68, 1.0],
      wingRight: [0.84, 0.93, 1.0],
      accentHex: '#94bfff'
    }
  };

  function clamp(v, min, max) {
    return v < min ? min : (v > max ? max : v);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(edge0, edge1, x) {
    if (edge0 === edge1) return x >= edge1 ? 1 : 0;
    var t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function easeOutCubic(t) {
    var x = clamp(t, 0, 1);
    var inv = 1 - x;
    return 1 - inv * inv * inv;
  }

  function easeInOutCubic(t) {
    var x = clamp(t, 0, 1);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }

  function quintic(t) {
    var x = clamp(t, 0, 1);
    return x * x * x * (x * (x * 6 - 15) + 10);
  }

  function treeRadiusAt(u) {
    var uc = clamp(u, 0, 1);
    var r = 4.65 * Math.pow(1 - uc, 0.94) * (1 + 0.08 * Math.sin(uc * Math.PI * 10));
    return r > 0 ? r : 0;
  }

  var HEART_TILT_RAD = 10 * DEG2RAD;
  var HEART_TILT_COS = Math.cos(HEART_TILT_RAD);
  var HEART_TILT_SIN = Math.sin(HEART_TILT_RAD);

  function heartPoint(t) {
    var s = Math.sin(t);
    var bx = 0.34 * 16 * s * s * s;
    var rightLift = s > 0 ? 0.38 * s * (0.5 + 0.5 * Math.cos(t)) : 0;
    var by = 0.34 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) + rightLift;
    var x = bx * HEART_TILT_COS - by * HEART_TILT_SIN;
    var y = 5.6 + bx * HEART_TILT_SIN + by * HEART_TILT_COS;
    var z = 0.25 * Math.sin(t * 2);
    return { x: x, y: y, z: z };
  }

  function tiltedHeartPoint(u) {
    var uc = clamp(u, 0, 1);
    var t = -0.52 + uc * TWO_PI;
    return heartPoint(t);
  }

  function hue2rgb(p, q, t) {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  }

  function hslShiftRgb(rgb, deg) {
    var r = clamp(rgb[0], 0, 1);
    var g = clamp(rgb[1], 0, 1);
    var b = clamp(rgb[2], 0, 1);
    if (!deg) return [r, g, b];

    var max = Math.max(r, g, b);
    var min = Math.min(r, g, b);
    var h = 0;
    var s = 0;
    var l = (max + min) * 0.5;

    if (max !== min) {
      var d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) {
        h = (g - b) / d + (g < b ? 6 : 0);
      } else if (max === g) {
        h = (b - r) / d + 2;
      } else {
        h = (r - g) / d + 4;
      }
      h /= 6;
    }

    h = (h + deg / 360) % 1;
    if (h < 0) h += 1;

    if (s === 0) {
      return [l, l, l];
    }

    var q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    var p = 2 * l - q;
    return [
      hue2rgb(p, q, h + 1 / 3),
      hue2rgb(p, q, h),
      hue2rgb(p, q, h - 1 / 3)
    ];
  }

  function hexToRgb(hex) {
    var clean = String(hex || '#ffffff').replace('#', '');
    if (clean.length === 3) {
      clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
    }
    var num = parseInt(clean, 16);
    if (!Number.isFinite(num)) return [1, 1, 1];
    return [
      ((num >> 16) & 255) / 255,
      ((num >> 8) & 255) / 255,
      (num & 255) / 255
    ];
  }

  function rgbToHex(rgb) {
    var r = clamp(Math.round(rgb[0] * 255), 0, 255);
    var g = clamp(Math.round(rgb[1] * 255), 0, 255);
    var b = clamp(Math.round(rgb[2] * 255), 0, 255);
    return '#' +
      (r < 16 ? '0' : '') + r.toString(16) +
      (g < 16 ? '0' : '') + g.toString(16) +
      (b < 16 ? '0' : '') + b.toString(16);
  }

  function lerpRgb(a, b, t, out) {
    var dst = out || [0, 0, 0];
    dst[0] = a[0] + (b[0] - a[0]) * t;
    dst[1] = a[1] + (b[1] - a[1]) * t;
    dst[2] = a[2] + (b[2] - a[2]) * t;
    return dst;
  }

  function rgba(rgb, a) {
    var r = Math.round(clamp(rgb[0], 0, 1) * 255);
    var g = Math.round(clamp(rgb[1], 0, 1) * 255);
    var b = Math.round(clamp(rgb[2], 0, 1) * 255);
    var alpha = clamp(a === undefined ? 1 : a, 0, 1);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha.toFixed(4) + ')';
  }

  var listeners = Object.create(null);

  var events = {
    on: function (name, fn) {
      if (typeof fn !== 'function') return function () {};
      if (!listeners[name]) listeners[name] = [];
      listeners[name].push(fn);
      return function unsubscribe() {
        events.off(name, fn);
      };
    },
    off: function (name, fn) {
      var list = listeners[name];
      if (!list) return;
      var idx = list.indexOf(fn);
      if (idx !== -1) list.splice(idx, 1);
    },
    emit: function (name, payload) {
      var list = listeners[name];
      if (!list || list.length === 0) return;
      var snapshot = list.slice();
      for (var i = 0; i < snapshot.length; i++) {
        try {
          snapshot[i](payload);
        } catch (err) {
          if (global.console && global.console.error) {
            global.console.error('[NOEL.events] Listener error for "' + name + '":', err);
          }
        }
      }
    },
    hasListeners: function (name) {
      return Boolean(listeners[name] && listeners[name].length > 0);
    }
  };

  function createPaletteFromTheme(theme, hueShift) {
    var out = {};
    for (var i = 0; i < PALETTE_RGB_KEYS.length; i++) {
      var k = PALETTE_RGB_KEYS[i];
      out[k] = hslShiftRgb(theme[k], hueShift);
    }
    if (hueShift) {
      out.accentHex = rgbToHex(hslShiftRgb(hexToRgb(theme.accentHex), hueShift));
    } else {
      out.accentHex = theme.accentHex;
    }
    return out;
  }

  var reducedMotionMql = typeof global.matchMedia === 'function'
    ? global.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

  var state = {
    width: 1280,
    height: 720,
    dpr: 1,
    renderWidth: 2560,
    renderHeight: 1440,
    renderScale: 2,
    deviceClass: 'desktop',
    isPortrait: false,
    themeId: 'aurora',
    palette: createPaletteFromTheme(THEMES.aurora, 0),
    viewMode: 'hero',
    overlookMix: 0,
    userTookControl: false,
    started: false,
    ambientTime: 0,
    muted: false,
    reducedMotion: Boolean(reducedMotionMql && reducedMotionMql.matches),
    custom: {
      quality: '2k',
      volume: 0.85,
      hueShift: 0,
      auroraIntensity: 1.0,
      bloomIntensity: 1.0,
      snowDensity: 2.0,
      ribbonSpeed: 1.0,
      skyText: '圣诞快乐',
      blessingTitle: 'TO: 张翼航',
      blessingBody: '圣诞快乐！\n愿这个冬天，星光与温柔如约而至，\n在往后的每一个日子里，\n烦恼皆散，所遇皆甜。\n愿你永远快乐，不止圣诞，不止今冬。\n—— 小胡'
    },
    pointer: {
      x: 0.5,
      y: 0.5,
      nx: 0,
      ny: 0,
      active: false
    },
    gyro: {
      nx: 0,
      ny: 0,
      active: false,
      enabled: false
    },
    treeSpin: 0,
    skyTextTriggerCount: 0,
    skyTextLastTriggerTime: -999,
    skyTextLayout: [],
    skyTextAge: -1,
    beat: {
      pulse: 0,
      bass: 0,
      mid: 0,
      treble: 0,
      wavePos: 0,
      barPhase: 0,
      isDrop: false,
      eqBars: [0.18, 0.24, 0.20, 0.16],
      liveActive: false
    },
    liveAudio: {
      bass: 0,
      mid: 0,
      treble: 0,
      energy: 0,
      active: false
    }
  };

  // Measured ground-truth beat & phrase cues from audio/bgm.mp3 (150.300s, 8.02s super-phrases)
  var BEAT_CUES = [
    { t: 0.50,  strength: 0.34, bass: 0.12, kind: 'sparkle' },
    { t: 1.00,  strength: 0.38, bass: 0.10, kind: 'sparkle' },
    { t: 1.99,  strength: 0.56, bass: 0.24, kind: 'accent' },
    { t: 3.01,  strength: 0.96, bass: 0.88, kind: 'drop' },
    { t: 3.76,  strength: 0.48, bass: 0.42, kind: 'beat' },
    { t: 4.74,  strength: 0.78, bass: 0.62, kind: 'accent' },
    { t: 5.49,  strength: 0.86, bass: 0.78, kind: 'accent' },
    { t: 6.99,  strength: 0.94, bass: 0.74, kind: 'drop' },
    { t: 7.75,  strength: 0.52, bass: 0.48, kind: 'beat' },
    { t: 8.75,  strength: 0.90, bass: 0.70, kind: 'accent' },
    { t: 9.25,  strength: 0.92, bass: 0.62, kind: 'hit' },
    { t: 9.50,  strength: 1.00, bass: 0.68, kind: 'hit' },
    { t: 10.26, strength: 0.92, bass: 0.86, kind: 'bass' },
    { t: 11.00, strength: 0.98, bass: 0.82, kind: 'drop' },
    { t: 11.75, strength: 0.50, bass: 0.44, kind: 'beat' },
    { t: 12.76, strength: 0.82, bass: 0.64, kind: 'accent' },
    { t: 13.51, strength: 0.78, bass: 0.68, kind: 'accent' },
    { t: 15.02, strength: 0.92, bass: 0.76, kind: 'drop' },
    { t: 15.77, strength: 0.52, bass: 0.46, kind: 'beat' },
    { t: 16.78, strength: 0.82, bass: 0.72, kind: 'accent' },
    { t: 17.28, strength: 0.88, bass: 0.74, kind: 'hit' },
    { t: 17.52, strength: 0.86, bass: 0.56, kind: 'hit' },
    { t: 18.28, strength: 0.84, bass: 0.78, kind: 'accent' },
    { t: 19.06, strength: 1.00, bass: 0.98, kind: 'drop' },
    { t: 20.79, strength: 0.78, bass: 0.66, kind: 'accent' },
    { t: 21.54, strength: 0.86, bass: 0.80, kind: 'accent' },
    { t: 23.04, strength: 0.95, bass: 0.78, kind: 'drop' },
    { t: 24.80, strength: 0.80, bass: 0.68, kind: 'accent' },
    { t: 25.30, strength: 0.82, bass: 0.58, kind: 'hit' },
    { t: 25.55, strength: 0.82, bass: 0.56, kind: 'hit' },
    { t: 26.31, strength: 0.86, bass: 0.80, kind: 'accent' },
    { t: 27.06, strength: 0.82, bass: 0.72, kind: 'accent' },
    { t: 28.81, strength: 0.78, bass: 0.62, kind: 'accent' },
    { t: 29.56, strength: 0.86, bass: 0.78, kind: 'accent' },
    { t: 31.07, strength: 0.92, bass: 0.76, kind: 'drop' },
    { t: 32.83, strength: 0.80, bass: 0.72, kind: 'accent' },
    { t: 33.33, strength: 0.84, bass: 0.68, kind: 'hit' },
    { t: 33.57, strength: 0.82, bass: 0.54, kind: 'hit' },
    { t: 34.35, strength: 0.94, bass: 0.92, kind: 'bass' },
    { t: 35.11, strength: 0.96, bass: 0.94, kind: 'drop' }
  ];

  var PHRASE_GRID_BASE = 31.07;
  var PHRASE_PERIOD = 8.02;
  var PHRASE_OFFSETS = [0.00, 1.76, 2.26, 2.51, 3.27, 4.02, 5.77, 6.52];
  var PHRASE_STRENGTHS = [0.92, 0.78, 0.82, 0.80, 0.88, 0.90, 0.76, 0.82];
  var PHRASE_BASS = [0.76, 0.66, 0.62, 0.56, 0.86, 0.90, 0.62, 0.70];

  function resolveNearestCue(time) {
    var bestCueT = -999;
    var bestStrength = 0;
    var bestBass = 0;
    var bestKind = 'beat';

    if (time <= 35.5) {
      for (var i = 0; i < BEAT_CUES.length; i++) {
        var c = BEAT_CUES[i];
        if (c.t <= time && c.t >= bestCueT) {
          bestCueT = c.t;
          bestStrength = c.strength;
          bestBass = c.bass;
          bestKind = c.kind;
        }
      }
    } else {
      var rel = time - PHRASE_GRID_BASE;
      var k = Math.floor(rel / PHRASE_PERIOD);
      var inPhrase = rel - k * PHRASE_PERIOD;
      for (var j = PHRASE_OFFSETS.length - 1; j >= 0; j--) {
        if (PHRASE_OFFSETS[j] <= inPhrase) {
          bestCueT = PHRASE_GRID_BASE + k * PHRASE_PERIOD + PHRASE_OFFSETS[j];
          bestStrength = PHRASE_STRENGTHS[j];
          bestBass = PHRASE_BASS[j];
          bestKind = (j === 0 || j === 4) ? 'drop' : 'accent';
          break;
        }
      }
      if (bestCueT < 0) {
        bestCueT = PHRASE_GRID_BASE + (k - 1) * PHRASE_PERIOD + PHRASE_OFFSETS[PHRASE_OFFSETS.length - 1];
        bestStrength = 0.80;
        bestBass = 0.66;
        bestKind = 'accent';
      }
    }
    return { t: bestCueT, strength: bestStrength, bass: bestBass, kind: bestKind };
  }

  function updateBeat(dt, time) {
    var t = typeof time === 'number' ? time : timeline.time;
    var stepDt = Math.max(0, typeof dt === 'number' ? dt : 0);
    var b = state.beat;
    var live = state.liveAudio;

    var phaseRaw = (t - 3.01) / 4.01;
    b.barPhase = ((phaseRaw % 1) + 1) % 1;

    if (!state.started) {
      b.pulse = 0;
      b.bass = 0;
      b.mid = 0;
      b.treble = 0;
      b.wavePos = 0;
      b.isDrop = false;
      b.liveActive = false;
      b.eqBars[0] = 0.14;
      b.eqBars[1] = 0.18;
      b.eqBars[2] = 0.16;
      b.eqBars[3] = 0.12;
      return b;
    }

    var cue = resolveNearestCue(t);
    var age = t - cue.t;
    var attack = age >= 0 ? Math.min(1, age / 0.03) : 0;
    var detPulse = age >= 0 ? cue.strength * attack * Math.exp(-age / 0.26) : 0;
    var detBass = age >= 0 ? cue.bass * attack * Math.exp(-age / 0.42) : 0;
    var detMid = age >= 0 ? cue.strength * 0.72 * attack * Math.exp(-age / 0.32) : 0;
    var detTreble = age >= 0
      ? (cue.kind === 'sparkle' || cue.kind === 'hit' ? cue.strength : cue.strength * 0.62) * attack * Math.exp(-age / 0.18)
      : 0;

    // Gentle phrase bed so mid/treble shimmer organically between hits
    var phraseWave = 0.5 + 0.5 * Math.sin(b.barPhase * TWO_PI);
    detMid = clamp(detMid + 0.08 + 0.10 * phraseWave, 0, 1);
    detTreble = clamp(detTreble + 0.06 + 0.10 * (0.5 + 0.5 * Math.cos(t * 2.8)), 0, 1);

    var useLive = Boolean(live && live.active);
    b.liveActive = useLive;
    var targetPulse = useLive ? clamp(0.55 * live.energy + 0.45 * detPulse, 0, 1) : clamp(detPulse, 0, 1);
    var targetBass = useLive ? clamp(0.55 * live.bass + 0.45 * detBass, 0, 1) : clamp(detBass, 0, 1);
    var targetMid = useLive ? clamp(0.55 * live.mid + 0.45 * detMid, 0, 1) : clamp(detMid, 0, 1);
    var targetTreble = useLive ? clamp(0.55 * live.treble + 0.45 * detTreble, 0, 1) : clamp(detTreble, 0, 1);

    var isSnap = stepDt <= 0;
    var smoothA = isSnap ? 1 : (1 - Math.exp(-16.0 * stepDt));
    b.pulse = lerp(b.pulse, targetPulse, smoothA);
    b.bass = lerp(b.bass, targetBass, isSnap ? 1 : (1 - Math.exp(-12.0 * stepDt)));
    b.mid = lerp(b.mid, targetMid, smoothA);
    b.treble = lerp(b.treble, targetTreble, isSnap ? 1 : (1 - Math.exp(-18.0 * stepDt)));
    b.isDrop = (cue.kind === 'drop' || cue.kind === 'hit') && age >= 0 && age < 0.36;

    // Rising wave position up the pine tree following strong bass cues
    if (cue.bass > 0.45 && age >= 0 && age <= 1.25) {
      b.wavePos = clamp(age / 1.05, 0, 1);
    } else {
      b.wavePos = (t * 0.42) % 1;
    }

    // 4-band equalizer bar targets (0.12..1.0)
    var barT0 = clamp(0.16 + b.bass * 0.84, 0.12, 1);
    var barT1 = clamp(0.18 + b.mid * 0.62 + b.pulse * 0.24, 0.12, 1);
    var barT2 = clamp(0.16 + (0.6 * b.mid + 0.4 * b.treble) * 0.78 + 0.08 * Math.sin(t * 7.2), 0.12, 1);
    var barT3 = clamp(0.14 + b.treble * 0.82 + 0.06 * Math.cos(t * 9.4), 0.12, 1);
    var eqAlpha = isSnap ? 1 : (1 - Math.exp(-14.0 * stepDt));
    b.eqBars[0] = lerp(b.eqBars[0], barT0, eqAlpha);
    b.eqBars[1] = lerp(b.eqBars[1], barT1, eqAlpha);
    b.eqBars[2] = lerp(b.eqBars[2], barT2, eqAlpha);
    b.eqBars[3] = lerp(b.eqBars[3], barT3, eqAlpha);

    return b;
  }

  if (reducedMotionMql) {
    var onMotionPrefChange = function (e) {
      state.reducedMotion = Boolean(e && e.matches);
    };
    if (typeof reducedMotionMql.addEventListener === 'function') {
      reducedMotionMql.addEventListener('change', onMotionPrefChange);
    } else if (typeof reducedMotionMql.addListener === 'function') {
      reducedMotionMql.addListener(onMotionPrefChange);
    }
  }

  function updatePalette(dt, snap) {
    var theme = THEMES[state.themeId] || THEMES.aurora;
    var hueShift = Number(state.custom.hueShift) || 0;
    var alpha = snap ? 1 : (1 - Math.exp(-8.5 * Math.max(0, dt)));

    for (var i = 0; i < PALETTE_RGB_KEYS.length; i++) {
      var key = PALETTE_RGB_KEYS[i];
      var target = hueShift ? hslShiftRgb(theme[key], hueShift) : theme[key];
      if (!state.palette[key]) {
        state.palette[key] = [target[0], target[1], target[2]];
      } else if (snap) {
        state.palette[key][0] = target[0];
        state.palette[key][1] = target[1];
        state.palette[key][2] = target[2];
      } else {
        lerpRgb(state.palette[key], target, alpha, state.palette[key]);
      }
    }

    state.palette.accentHex = hueShift
      ? rgbToHex(hslShiftRgb(hexToRgb(theme.accentHex), hueShift))
      : theme.accentHex;
  }

  var _projMat = new Float32Array(16);
  var _viewMat = new Float32Array(16);
  var _viewProjMat = new Float32Array(16);
  var _cachedAspect = -1;
  var _matrixDirty = true;
  var _eyePos = [0, CONST.HERO_CAM.targetY, CONST.HERO_CAM.distance];

  function computeEyePosition(yaw, pitch, distance, targetY, out) {
    var cosP = Math.cos(pitch);
    var sinP = Math.sin(pitch);
    var sinY = Math.sin(yaw);
    var cosY = Math.cos(yaw);
    var horiz = distance * cosP;
    out[0] = horiz * sinY;
    out[1] = targetY + distance * sinP;
    out[2] = horiz * cosY;
    return out;
  }

  function buildPerspectiveMatrix(out, fovRad, aspect, near, far) {
    var f = 1.0 / Math.tan(fovRad * 0.5);
    var nf = 1.0 / (near - far);
    out[0] = f / aspect; out[1] = 0; out[2] = 0; out[3] = 0;
    out[4] = 0; out[5] = f; out[6] = 0; out[7] = 0;
    out[8] = 0; out[9] = 0; out[10] = (far + near) * nf; out[11] = -1;
    out[12] = 0; out[13] = 0; out[14] = (2 * far * near) * nf; out[15] = 0;
  }

  function buildLookAtMatrix(out, ex, ey, ez, tx, ty, tz, rollRad) {
    var zx = ex - tx;
    var zy = ey - ty;
    var zz = ez - tz;
    var zLen = Math.hypot(zx, zy, zz);
    if (zLen < 1e-6) {
      zx = 0; zy = 0; zz = 1;
    } else {
      zx /= zLen; zy /= zLen; zz /= zLen;
    }

    // World up = (0, 1, 0) tilted by optional gimbal bank rollRad
    var r = rollRad || 0;
    var ux = Math.sin(r);
    var uy = Math.cos(r);
    var uz = 0;
    var xx = uy * zz - uz * zy;
    var xy = uz * zx - ux * zz;
    var xz = ux * zy - uy * zx;
    var xLen = Math.hypot(xx, xy, xz);
    if (xLen < 1e-6) {
      ux = 0; uy = 0; uz = -1;
      xx = uy * zz - uz * zy;
      xy = uz * zx - ux * zz;
      xz = ux * zy - uy * zx;
      xLen = Math.hypot(xx, xy, xz) || 1;
    }
    xx /= xLen; xy /= xLen; xz /= xLen;

    var yx = zy * xz - zz * xy;
    var yy = zz * xx - zx * xz;
    var yz = zx * xy - zy * xx;

    out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
    out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
    out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
    out[12] = -(xx * ex + xy * ey + xz * ez);
    out[13] = -(yx * ex + yy * ey + yz * ez);
    out[14] = -(zx * ex + zy * ey + zz * ez);
    out[15] = 1;
  }

  function multiplyMat4(out, a, b) {
    for (var col = 0; col < 4; col++) {
      var b0 = b[col * 4];
      var b1 = b[col * 4 + 1];
      var b2 = b[col * 4 + 2];
      var b3 = b[col * 4 + 3];
      out[col * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
      out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
      out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
  }

  function computeOverlookTarget(time) {
    if (state.userTookControl) {
      return state.viewMode === 'overlook' ? 1 : 0;
    }
    if (time >= 22.10 && time < 38.00) {
      var up = quintic((time - 22.10) / (23.35 - 22.10));
      var down = 1 - quintic((time - 36.20) / (38.00 - 36.20));
      return up * down;
    }
    return 0;
  }

  var camera = {
    yaw: CONST.HERO_CAM.yaw,
    pitch: CONST.HERO_CAM.pitch,
    distance: CONST.HERO_CAM.distance,
    targetY: CONST.HERO_CAM.targetY,
    roll: 0,
    fovRad: CONST.FOV_DEG * DEG2RAD,

    update: function (dt, time, st, snap) {
      var s = st || state;
      var t = typeof time === 'number' ? time : timeline.time;
      var aspect = Math.max(0.35, (s.width || 1280) / Math.max(1, s.height || 720));

      s.isPortrait = aspect < 0.95;
      s.deviceClass = (s.width <= 640)
        ? 'phone'
        : ((s.width <= 1024 || aspect < 1.15) ? 'tablet' : 'desktop');

      var heroDist = CONST.HERO_CAM.distance;
      var overlookDist = CONST.OVERLOOK_CAM.distance;
      var heroTargetY = CONST.HERO_CAM.targetY;
      var baseFovDeg = CONST.FOV_DEG;

      if (aspect < 1.20 && aspect >= 0.70) {
        var tTab = clamp((1.20 - aspect) / 0.50, 0, 1);
        heroDist = lerp(22.0, 32.5, tTab);
        overlookDist = lerp(41.0, 52.0, tTab);
        heroTargetY = lerp(4.95, 5.25, tTab);
        baseFovDeg = lerp(42.0, 45.5, tTab);
      } else if (aspect < 0.70) {
        var tPh = clamp((0.70 - aspect) / 0.30, 0, 1);
        heroDist = lerp(32.5, 42.5, tPh);
        overlookDist = lerp(52.0, 64.0, tPh);
        heroTargetY = lerp(5.25, 4.35, tPh);
        baseFovDeg = lerp(45.5, 48.0, tPh);
      }

      var targetMix = computeOverlookTarget(t);

      if (snap) {
        s.overlookMix = targetMix;
      } else {
        var mixAlpha = 1 - Math.exp(-3.6 * Math.max(0, dt));
        s.overlookMix = lerp(s.overlookMix, targetMix, mixAlpha);
        if (Math.abs(s.overlookMix - targetMix) < 1e-4) s.overlookMix = targetMix;
      }

      var mix = quintic(s.overlookMix);
      var baseTargetY = lerp(heroTargetY, CONST.OVERLOOK_CAM.targetY, mix);
      var baseDistance = lerp(heroDist, overlookDist, mix);
      var baseYaw = lerp(CONST.HERO_CAM.yaw, CONST.OVERLOOK_CAM.yaw, mix);
      var basePitch = lerp(CONST.HERO_CAM.pitch, CONST.OVERLOOK_CAM.pitch, mix);
      var fovDeg = baseFovDeg;
      var desiredRoll = 0;

      var beat = (!s.reducedMotion && s.beat) ? s.beat : { pulse: 0, bass: 0, treble: 0 };
      var inCraneWindow = false;
      var breathDamp = 1.0;

      if (s.started && !s.reducedMotion) {
        if (mix < 0.99 && s.viewMode === 'hero' && !s.userTookControl) {
          var u, e;
          if (t < 3.00) {
            // Act 1-2: Intimate opening dolly-in toward the glowing heart/ice star
            u = clamp(t / 3.00, 0, 1);
            e = easeInOutCubic(u);
            baseDistance = lerp(heroDist * 1.12, heroDist * 0.94, e);
            baseTargetY = lerp(heroTargetY + 0.30, heroTargetY, e);
            baseYaw += lerp(-0.05, 0.02, e);
            fovDeg += lerp(1.6, 0.0, e);
            breathDamp = 0.35;
          } else if (t < 4.74) {
            // Act 3 (Drop 1 at 3.01s): Bass-impact dolly kick + dreamy snowflake orbit
            u = clamp((t - 3.00) / 1.74, 0, 1);
            e = easeInOutCubic(u);
            var kick3 = Math.exp(-Math.max(0, t - 3.01) / 0.42);
            baseDistance = lerp(heroDist * 0.94, heroDist * 0.92, e) - 0.65 * kick3;
            baseYaw += lerp(0.02, 0.11, e);
            basePitch += lerp(0.0, 0.032, e);
            desiredRoll = Math.sin(u * Math.PI) * 0.010;
            breathDamp = 0.35;
          } else if (t < 6.00) {
            // Act 4 (4.74s hit): Heroic low-angle frame around planar 5-point star
            u = clamp((t - 4.74) / 1.26, 0, 1);
            e = easeInOutCubic(u);
            var tighten549 = smoothstep(5.30, 5.55, t) * (1 - smoothstep(5.65, 6.00, t));
            baseDistance = lerp(heroDist * 0.92, heroDist * 0.90, e) - 0.35 * tighten549;
            baseTargetY = lerp(heroTargetY, 5.45, e);
            baseYaw += lerp(0.11, -0.04, e);
            basePitch += lerp(0.032, -0.02, e);
            fovDeg -= 1.2 * tighten549;
            desiredRoll = lerp(0.008, -0.006, e);
            breathDamp = 0.30;
          } else if (t <= 11.00) {
            // Act 5-7: C²-continuous beat-locked cinema crane sweep
            inCraneWindow = true;
            breathDamp = 0.12;
            if (t < 6.99) {
              // Breath Dip (6.00 -> 6.99s): Dive in to tree base
              u = clamp((t - 6.00) / 0.99, 0, 1);
              e = quintic(u);
              baseDistance = lerp(heroDist * 0.90, heroDist * 0.54, e);
              baseTargetY  = lerp(5.45, 2.25, e);
              basePitch    = lerp(CONST.HERO_CAM.pitch - 0.02, 0.02, e);
              baseYaw      = lerp(-0.04, -0.17, e);
              fovDeg       = baseFovDeg + lerp(0.0, 2.4, e);
              desiredRoll  = lerp(-0.006, -0.016, e);
            } else if (t < 8.75) {
              // Drop 2 Upward Spiral Crane (6.99 -> 8.75s)
              u = clamp((t - 6.99) / 1.76, 0, 1);
              e = 0.32 * easeOutCubic(u) + 0.68 * easeInOutCubic(u);
              baseDistance = lerp(heroDist * 0.54, heroDist * 0.60, e);
              baseTargetY  = lerp(2.25, 10.15, e);
              basePitch    = lerp(0.02, -0.17, e);
              baseYaw      = lerp(-0.17, 0.16, e);
              fovDeg       = baseFovDeg + lerp(2.4, -0.8, e);
              desiredRoll  = lerp(-0.016, 0.022, e);
            } else if (t < 9.25) {
              // Star Ignition Apex Lock (8.75 -> 9.25s)
              u = clamp((t - 8.75) / 0.50, 0, 1);
              e = easeOutCubic(u);
              var kick875 = Math.exp(-Math.max(0, t - 8.75) / 0.28);
              baseDistance = lerp(heroDist * 0.60, heroDist * 0.56, e) - 0.28 * kick875;
              baseTargetY  = lerp(10.15, 10.55, e);
              basePitch    = lerp(-0.17, -0.18, e);
              baseYaw      = lerp(0.16, 0.18, e);
              fovDeg       = baseFovDeg + lerp(-0.8, -2.0, e);
              desiredRoll  = lerp(0.022, 0.014, e);
            } else {
              // Double-Tap (9.25/9.50) -> Drop 3 Hero Pullback (9.25 -> 11.00s)
              u = clamp((t - 9.25) / 1.75, 0, 1);
              e = 0.42 * easeOutCubic(u) + 0.58 * quintic(u);
              baseDistance = lerp(heroDist * 0.56, heroDist, e);
              baseTargetY  = lerp(10.55, heroTargetY, e);
              basePitch    = lerp(-0.18, CONST.HERO_CAM.pitch, e);
              baseYaw      = lerp(0.18, CONST.HERO_CAM.yaw, e);
              fovDeg       = baseFovDeg + lerp(-2.0, 0.0, e);
              desiredRoll  = lerp(0.014, 0.0, e);
            }
          } else if (t < 22.10) {
            // Act 8-9: Poetic figure-8 orbital sway + sky-framing lift during Sky Text
            var skyLift = smoothstep(16.10, 17.10, t) * (1 - smoothstep(20.60, 21.80, t));
            var settle8 = smoothstep(11.00, 12.20, t);
            baseYaw += Math.sin((t - 11.00) * 0.34) * 0.048 * settle8;
            basePitch += Math.sin((t - 11.00) * 0.25) * 0.014 * settle8 - 0.022 * skyLift;
            baseTargetY += 0.45 * skyLift;
            baseDistance -= beat.bass * 0.26 * settle8;
            fovDeg += beat.pulse * 0.25 * settle8;
            desiredRoll = Math.sin((t - 11.00) * 0.34) * 0.006 * settle8;
            breathDamp = 0.55;
          } else if (t > 30.25) {
            // Encore ambient celebration gentle drift & beat breath
            baseYaw += Math.sin((t - 30.25) * 0.28) * 0.042;
            basePitch += Math.sin((t - 30.25) * 0.21) * 0.012;
            baseDistance -= beat.bass * 0.24;
            fovDeg += beat.pulse * 0.22;
            desiredRoll = Math.sin((t - 30.25) * 0.28) * 0.005;
            breathDamp = 0.55;
          }
        }

        // Act 10 Overlook or manual Overlook: steady fixed panorama after pullback
        if (mix > 0.01) {
          fovDeg += 1.5 * mix;
          desiredRoll = lerp(desiredRoll, 0, mix);
        }
      }

      var desiredYaw = baseYaw;
      var desiredPitch = basePitch;
      var desiredDistance = baseDistance;
      var desiredTargetY = baseTargetY;

      if (!s.reducedMotion) {
        var breathAmp = (1 - mix * 0.85) * breathDamp;
        desiredYaw += Math.sin(t * 0.42) * 0.022 * breathAmp;
        desiredPitch += Math.sin(t * 0.31) * 0.009 * breathAmp;
        desiredDistance += Math.sin(t * 0.27) * 0.22 * breathAmp;
      }

      var useGyro = Boolean(s.gyro && s.gyro.active && !s.reducedMotion);
      var px = useGyro ? clamp(s.gyro.nx || 0, -1, 1) : (s.pointer ? clamp(s.pointer.nx || 0, -1, 1) : 0);
      var py = useGyro ? clamp(s.gyro.ny || 0, -1, 1) : (s.pointer ? clamp(s.pointer.ny || 0, -1, 1) : 0);
      desiredYaw += -px * (useGyro ? 0.095 : 0.065);
      desiredPitch = clamp(desiredPitch + py * (useGyro ? 0.055 : 0.038), -0.24, 0.95);

      var minSafeSin = clamp((1.3 - desiredTargetY) / Math.max(1, desiredDistance), -0.95, 0.95);
      var minSafePitch = Math.asin(minSafeSin);
      if (desiredPitch < minSafePitch) desiredPitch = minSafePitch;

      if (snap) {
        camera.yaw = desiredYaw;
        camera.pitch = desiredPitch;
        camera.distance = desiredDistance;
        camera.targetY = desiredTargetY;
        camera.roll = desiredRoll;
      } else {
        var camRate = inCraneWindow ? 14.0 : 5.5;
        var camAlpha = 1 - Math.exp(-camRate * Math.max(0, dt));
        camera.yaw = lerp(camera.yaw, desiredYaw, camAlpha);
        camera.pitch = lerp(camera.pitch, desiredPitch, camAlpha);
        camera.distance = lerp(camera.distance, desiredDistance, camAlpha);
        camera.targetY = lerp(camera.targetY, desiredTargetY, camAlpha);
        camera.roll = lerp(camera.roll, desiredRoll, camAlpha);
      }

      camera.fovRad = fovDeg * DEG2RAD;
      computeEyePosition(camera.yaw, camera.pitch, camera.distance, camera.targetY, _eyePos);
      _matrixDirty = true;
    },

    getEyePosition: function () {
      computeEyePosition(camera.yaw, camera.pitch, camera.distance, camera.targetY, _eyePos);
      return [_eyePos[0], _eyePos[1], _eyePos[2]];
    },

    getViewProjectionMatrix: function (aspect) {
      var safeAspect = (typeof aspect === 'number' && Number.isFinite(aspect) && aspect > 0.01)
        ? aspect
        : ((state.width || 1280) / Math.max(1, state.height || 720));

      if (_matrixDirty || Math.abs(safeAspect - _cachedAspect) > 1e-6) {
        computeEyePosition(camera.yaw, camera.pitch, camera.distance, camera.targetY, _eyePos);
        buildPerspectiveMatrix(_projMat, camera.fovRad, safeAspect, CONST.NEAR_PLANE, CONST.FAR_PLANE);
        buildLookAtMatrix(
          _viewMat,
          _eyePos[0], _eyePos[1], _eyePos[2],
          0, camera.targetY, 0,
          camera.roll
        );
        multiplyMat4(_viewProjMat, _projMat, _viewMat);
        _cachedAspect = safeAspect;
        _matrixDirty = false;
      }
      return _viewProjMat;
    },

    project: function (x, y, z, width, height) {
      var w = width || state.width || 1280;
      var h = height || state.height || 720;
      var m = camera.getViewProjectionMatrix(w / Math.max(1, h));

      var clipX = m[0] * x + m[4] * y + m[8]  * z + m[12];
      var clipY = m[1] * x + m[5] * y + m[9]  * z + m[13];
      var clipZ = m[2] * x + m[6] * y + m[10] * z + m[14];
      var clipW = m[3] * x + m[7] * y + m[11] * z + m[15];

      var visible = clipW > 0.1;
      var safeW = Math.abs(clipW) > 1e-5 ? clipW : (clipW >= 0 ? 1e-5 : -1e-5);
      var ndcX = clipX / safeW;
      var ndcY = clipY / safeW;
      var ndcZ = clipZ / safeW;

      var sx = (ndcX * 0.5 + 0.5) * w;
      var sy = (0.5 - ndcY * 0.5) * h;
      var tanHalfFov = Math.tan(camera.fovRad * 0.5);
      var scale = clipW > 0.05 ? (h * 0.5) / (clipW * tanHalfFov) : 0;

      return {
        sx: sx,
        sy: sy,
        ndcZ: ndcZ,
        camDist: clipW,
        scale: scale,
        visible: visible
      };
    },

    getHorizonNormY: function (height) {
      var h = height || state.height || 720;
      var w = state.width || Math.round(h * (16 / 9));
      computeEyePosition(camera.yaw, camera.pitch, camera.distance, camera.targetY, _eyePos);
      var hx = _eyePos[0] - Math.sin(camera.yaw) * 200;
      var hz = _eyePos[2] - Math.cos(camera.yaw) * 200;
      var p = camera.project(hx, 0, hz, w, h);
      if (!p.visible) {
        return camera.pitch >= 0 ? 0 : 1;
      }
      return clamp(p.sy / Math.max(1, h), 0, 1);
    }
  };

  function resolveAct(t) {
    if (!state.started) return 0;
    if (t < 1.25)  return 1;
    if (t < 3.00)  return 2;
    if (t < 4.75)  return 3;
    if (t < 6.40)  return 4;
    if (t < 7.15)  return 5;
    if (t < 8.75)  return 6;
    if (t < 9.65)  return 7;
    if (t < 16.50) return 8;
    if (t < 22.80) return 9;
    return 10;
  }

  var _encoreTriggered = false;
  var _nextAmbientSkyTime = 54.0;
  var _nextAmbientFireworkTime = 35.5;
  var _ambientBurstIndex = 0;

  var timeline = {
    time: 0,
    paused: false,
    act: 0,

    seg: function (t0, t1) {
      if (t1 <= t0) return timeline.time >= t1 ? 1 : 0;
      return clamp((timeline.time - t0) / (t1 - t0), 0, 1);
    },

    smooth: function (t0, t1) {
      return smoothstep(t0, t1, timeline.time);
    },

    start: function () {
      var prevAct = timeline.act;
      state.started = true;
      timeline.time = 0;
      timeline.paused = false;
      timeline.act = 1;
      _encoreTriggered = false;
      _nextAmbientFireworkTime = 35.5;
      _nextAmbientSkyTime = 54.0;
      _ambientBurstIndex = 0;
      state.treeSpin = 0;

      updatePalette(0, true);
      updateBeat(0, 0);
      camera.update(0, 0, state, true);
      events.emit('start', { time: 0 });
      if (prevAct !== 1) {
        events.emit('act-change', { act: 1, prevAct: prevAct });
      }
    },

    update: function (dt) {
      var stepDt = Math.max(0, dt);
      state.ambientTime += stepDt;

      if (!state.started) {
        timeline.time = 0;
        timeline.act = 0;
        updateBeat(0, 0);
        return;
      }

      if (timeline.paused) {
        return;
      }

      var prevTime = timeline.time;
      var prevAct = timeline.act;

      timeline.time += stepDt;

      // Audio-clock master phase lock during the 30.6s cinema sequence
      var N = global.NOEL;
      if (timeline.time < 30.35 && N && N.audio && typeof N.audio.getPlaybackTime === 'function') {
        var audioT = N.audio.getPlaybackTime();
        if (typeof audioT === 'number' && audioT >= 0 && Math.abs(audioT - timeline.time) < 2.5) {
          var diff = audioT - timeline.time;
          if (Math.abs(diff) > 0.12) {
            timeline.time = audioT;
          } else {
            timeline.time += diff * Math.min(1, stepDt * 14);
          }
        }
      }
      if (timeline.time < 0) timeline.time = 0;

      var t = timeline.time;
      var newAct = resolveAct(t);
      timeline.act = newAct;

      updateBeat(stepDt, t);

      // Tree gentle continuous rotation after weave begins (6.99s Drop 2 beat)
      if (!state.reducedMotion && t > 6.99) {
        state.treeSpin = (state.treeSpin + stepDt * 0.14 * (state.custom.ribbonSpeed || 1)) % TWO_PI;
      }

      if (newAct !== prevAct) {
        events.emit('act-change', { act: newAct, prevAct: prevAct });
      }

      // Automatic encore sky-text triggered at 29.15s so char 0 bursts near 29.56s
      if (!_encoreTriggered && prevTime < 29.15 && t >= 29.15) {
        _encoreTriggered = true;
        var encoreText = state.custom.skyText || '圣诞快乐';
        state.skyTextTriggerCount += 1;
        state.skyTextLastTriggerTime = t;
        events.emit('sky-text', { text: encoreText, source: 'encore' });
      }

      // Endless ambient celebration mode after t > 34s, synced near beat hits
      if (t > 34.0) {
        if (t >= _nextAmbientFireworkTime && (state.beat.pulse > 0.42 || t >= _nextAmbientFireworkTime + 0.85)) {
          _ambientBurstIndex += 1;
          var salvoType = (_ambientBurstIndex % 5 === 0) ? 'shapes' : 'ambient';
          events.emit('firework-salvo', { type: salvoType, source: 'ambient' });
          _nextAmbientFireworkTime = t + 4.8 + (((_ambientBurstIndex * 37) % 100) / 100) * 2.8;
        }

        if (t >= _nextAmbientSkyTime) {
          var skyStr = state.custom.skyText || '圣诞快乐';
          state.skyTextTriggerCount += 1;
          state.skyTextLastTriggerTime = t;
          events.emit('sky-text', { text: skyStr, source: 'ambient' });
          _nextAmbientSkyTime = t + 22.0;
        }
      }
    },

    replay: function () {
      var prevAct = timeline.act;
      state.started = true;
      timeline.time = 0;
      timeline.paused = false;
      timeline.act = 1;
      _encoreTriggered = false;
      _nextAmbientFireworkTime = 35.1;
      _nextAmbientSkyTime = 54.0;
      _ambientBurstIndex = 0;
      state.treeSpin = 0;

      state.userTookControl = false;
      state.viewMode = 'hero';
      state.overlookMix = 0;

      updatePalette(0, true);
      updateBeat(0, 0);
      camera.update(0, 0, state, true);
      events.emit('replay', { time: 0 });
      events.emit('view-change', 'hero');
      if (prevAct !== 1) {
        events.emit('act-change', { act: 1, prevAct: prevAct });
      }
    },

    seek: function (seconds) {
      var prevAct = timeline.act;
      var t = Math.max(0, Number(seconds) || 0);
      state.started = true;
      timeline.time = t;
      timeline.act = resolveAct(t);

      _encoreTriggered = t >= 29.2;
      if (t <= 34.0) {
        _nextAmbientFireworkTime = 35.5;
        _nextAmbientSkyTime = 54.0;
      } else {
        _nextAmbientFireworkTime = t + 4.5;
        var cycles = Math.floor(Math.max(0, t - 29.2) / 22.0) + 1;
        _nextAmbientSkyTime = 29.2 + cycles * 22.0;
      }

      state.treeSpin = state.reducedMotion ? 0 : (Math.max(0, t - 6.99) * 0.14) % TWO_PI;

      updatePalette(0, true);
      updateBeat(0, t);
      camera.update(0, t, state, true);

      events.emit('seek', { time: t, act: timeline.act });
      if (timeline.act !== prevAct) {
        events.emit('act-change', { act: timeline.act, prevAct: prevAct });
      }
    }
  };

  // Initialize camera matrices right away so early readers get valid values
  camera.update(0, 0, state, true);

  global.NOEL = {
    CONST: CONST,
    CODE_LINES: CODE_LINES,
    BEAT_CUES: BEAT_CUES,
    THEMES: THEMES,
    math: {
      clamp: clamp,
      lerp: lerp,
      smoothstep: smoothstep,
      easeOutCubic: easeOutCubic,
      easeInOutCubic: easeInOutCubic,
      quintic: quintic,
      treeRadiusAt: treeRadiusAt,
      heartPoint: heartPoint,
      tiltedHeartPoint: tiltedHeartPoint,
      hslShiftRgb: hslShiftRgb
    },
    color: {
      lerpRgb: lerpRgb,
      rgba: rgba
    },
    state: state,
    camera: camera,
    timeline: timeline,
    events: events,
    core: {
      updatePalette: updatePalette,
      updateBeat: updateBeat,
      snapPalette: function () { updatePalette(0, true); },
      export2KSnapshot: function () {
        if (typeof global.NOEL.exportSnapshot === 'function') {
          return global.NOEL.exportSnapshot();
        }
        return false;
      }
    },
    exportSnapshot: null,
    glScene: null,
    fxCanvas: null,
    ui: null,
    audio: null
  };
})(window);
