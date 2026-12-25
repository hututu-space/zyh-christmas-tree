(function () {
  'use strict';

  var NOEL = (window.NOEL = window.NOEL || {});

  // ---------------------------------------------------------------------------
  // State & Buffers
  // ---------------------------------------------------------------------------
  var canvas = null;
  var ctx = null;
  var width = 1280;
  var height = 720;
  var dpr = 1;

  var glowSpriteWhite = null;
  var glowSpriteWarm = null;
  var glowSpriteCyan = null;
  var glowSpriteRose = null;

  var localAmbientTime = 0;
  var lastTimelineT = -1;
  var ambientNextT = 16.2;
  var firedCues = {};
  var manualOverlookShow = { active: false, waitElapsed: 0, showT: 0, fired: {}, skyTextFired: false };

  // Active particle pools
  var rockets = [];
  var bursts = [];
  var cursorSparks = [];

  var prevPointerX = null;
  var prevPointerY = null;
  var cursorEmitAccum = 0;

  // Precomputed deterministic tables
  var supernovaRays = [];
  var openingSparkles = [];
  var baubles = [];
  var garlandAnchors = [];

  // ---------------------------------------------------------------------------
  // Deterministic PRNG, Math & Strict Finite Safety Guards
  // ---------------------------------------------------------------------------
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function isFiniteNum(v) {
    return typeof v === 'number' && Number.isFinite(v);
  }

  function clamp(v, lo, hi) {
    if (!isFiniteNum(v)) return lo;
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(e0, e1, x) {
    if (e1 === e0) return x >= e1 ? 1 : 0;
    var t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function quintic(x) {
    if (NOEL.math && typeof NOEL.math.quintic === 'function') {
      return NOEL.math.quintic(x);
    }
    var u = clamp(x, 0, 1);
    return u * u * u * (u * (u * 6 - 15) + 10);
  }

  function quinticStep(e0, e1, x) {
    if (e1 === e0) return x >= e1 ? 1 : 0;
    return quintic((x - e0) / (e1 - e0));
  }

  function safeLinearGradient(targetCtx, x0, y0, x1, y1) {
    if (!targetCtx) return null;
    if (!isFiniteNum(x0) || !isFiniteNum(y0) || !isFiniteNum(x1) || !isFiniteNum(y1)) {
      return null;
    }
    if (Math.abs(x0) > 1e5 || Math.abs(y0) > 1e5 || Math.abs(x1) > 1e5 || Math.abs(y1) > 1e5) {
      return null;
    }
    if (Math.hypot(x1 - x0, y1 - y0) < 1e-4) {
      return null;
    }
    return targetCtx.createLinearGradient(x0, y0, x1, y1);
  }

  function safeRadialGradient(targetCtx, x0, y0, r0, x1, y1, r1) {
    if (!targetCtx) return null;
    if (
      !isFiniteNum(x0) || !isFiniteNum(y0) || !isFiniteNum(r0) ||
      !isFiniteNum(x1) || !isFiniteNum(y1) || !isFiniteNum(r1)
    ) {
      return null;
    }
    if (r0 < 0 || r1 <= 0.01 || r1 > 1e5 || Math.abs(x0) > 1e5 || Math.abs(y0) > 1e5) {
      return null;
    }
    return targetCtx.createRadialGradient(x0, y0, r0, x1, y1, r1);
  }

  function getMath() {
    return NOEL.math || {
      clamp: clamp,
      lerp: lerp,
      smoothstep: smoothstep,
      treeRadiusAt: function (u) {
        var uc = clamp(u, 0, 1);
        return Math.max(0, 4.65 * Math.pow(1 - uc, 0.94) * (1 + 0.08 * Math.sin(uc * Math.PI * 10)));
      },
      heartPoint: function (t) {
        return {
          x: 0.34 * 16 * Math.pow(Math.sin(t), 3),
          y: 5.6 + 0.34 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)),
          z: 0.25 * Math.sin(t * 2)
        };
      }
    };
  }

  function getConst() {
    return NOEL.CONST || {
      TREE_HEIGHT: 11.2,
      STAR_Y: 11.55,
      TREE_BASE_RADIUS: 4.65,
      FOV_DEG: 42
    };
  }

  function getPalette() {
    var st = NOEL.state;
    if (st && st.palette) return st.palette;
    return {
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
      wingRight: [0.38, 0.95, 0.92]
    };
  }

  function rgba(rgb, a) {
    if (NOEL.color && NOEL.color.rgba) {
      return NOEL.color.rgba(rgb, a);
    }
    var r = Math.round(clamp(rgb[0], 0, 1) * 255);
    var g = Math.round(clamp(rgb[1], 0, 1) * 255);
    var b = Math.round(clamp(rgb[2], 0, 1) * 255);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + clamp(a, 0, 1).toFixed(3) + ')';
  }

  function mixRgb(a, b, t) {
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  }

  var INVALID_PROJ = { sx: 0, sy: 0, ndcZ: 1, camDist: 0, scale: 0, visible: false };

  function project(x, y, z) {
    if (!isFiniteNum(x) || !isFiniteNum(y) || !isFiniteNum(z)) {
      return INVALID_PROJ;
    }
    if (NOEL.camera && NOEL.camera.project) {
      var p = NOEL.camera.project(x, y, z, width, height);
      if (
        !p || !p.visible ||
        !isFiniteNum(p.sx) || !isFiniteNum(p.sy) || !isFiniteNum(p.scale) || !isFiniteNum(p.camDist) ||
        Math.abs(p.sx) > 5e4 || Math.abs(p.sy) > 5e4 || p.camDist <= 0.12
      ) {
        return INVALID_PROJ;
      }
      return p;
    }
    return { sx: width * 0.5, sy: height * 0.5, ndcZ: 0.5, camDist: 20, scale: 36, visible: true };
  }

  function rotateTreeY(x, z, spin) {
    var c = Math.cos(spin);
    var s = Math.sin(spin);
    return {
      x: x * c + z * s,
      z: -x * s + z * c
    };
  }

  // Invert 4x4 column-major matrix to unproject screen clicks into 3D world sky
  function invertMat4(m) {
    var inv = new Float32Array(16);
    inv[0] = m[5] * m[10] * m[15] - m[5] * m[11] * m[14] - m[9] * m[6] * m[15] + m[9] * m[7] * m[14] + m[13] * m[6] * m[11] - m[13] * m[7] * m[10];
    inv[4] = -m[4] * m[10] * m[15] + m[4] * m[11] * m[14] + m[8] * m[6] * m[15] - m[8] * m[7] * m[14] - m[12] * m[6] * m[11] + m[12] * m[7] * m[10];
    inv[8] = m[4] * m[9] * m[15] - m[4] * m[11] * m[13] - m[8] * m[5] * m[15] + m[8] * m[7] * m[13] + m[12] * m[5] * m[11] - m[12] * m[7] * m[9];
    inv[12] = -m[4] * m[9] * m[14] + m[4] * m[10] * m[13] + m[8] * m[5] * m[14] - m[8] * m[6] * m[13] - m[12] * m[5] * m[10] + m[12] * m[6] * m[9];
    inv[1] = -m[1] * m[10] * m[15] + m[1] * m[11] * m[14] + m[9] * m[2] * m[15] - m[9] * m[3] * m[14] - m[13] * m[2] * m[11] + m[13] * m[3] * m[10];
    inv[5] = m[0] * m[10] * m[15] - m[0] * m[11] * m[14] - m[8] * m[2] * m[15] + m[8] * m[3] * m[14] + m[12] * m[2] * m[11] - m[12] * m[3] * m[10];
    inv[9] = -m[0] * m[9] * m[15] + m[0] * m[11] * m[13] + m[8] * m[1] * m[15] - m[8] * m[3] * m[13] - m[12] * m[1] * m[11] + m[12] * m[3] * m[9];
    inv[13] = m[0] * m[9] * m[14] - m[0] * m[10] * m[13] - m[8] * m[1] * m[14] + m[8] * m[2] * m[13] + m[12] * m[1] * m[10] - m[12] * m[2] * m[9];
    inv[2] = m[1] * m[6] * m[15] - m[1] * m[7] * m[14] - m[5] * m[2] * m[15] + m[5] * m[3] * m[14] + m[13] * m[2] * m[7] - m[13] * m[3] * m[6];
    inv[6] = -m[0] * m[6] * m[15] + m[0] * m[7] * m[14] + m[4] * m[2] * m[15] - m[4] * m[3] * m[14] - m[12] * m[2] * m[7] + m[12] * m[3] * m[6];
    inv[10] = m[0] * m[5] * m[15] - m[0] * m[7] * m[13] - m[4] * m[1] * m[15] + m[4] * m[3] * m[13] + m[12] * m[1] * m[7] - m[12] * m[3] * m[5];
    inv[14] = -m[0] * m[5] * m[14] + m[0] * m[6] * m[13] + m[4] * m[1] * m[14] - m[4] * m[2] * m[13] - m[12] * m[1] * m[6] + m[12] * m[2] * m[5];
    inv[3] = -m[1] * m[6] * m[11] + m[1] * m[7] * m[10] + m[5] * m[2] * m[11] - m[5] * m[3] * m[10] - m[9] * m[2] * m[7] + m[9] * m[3] * m[6];
    inv[7] = m[0] * m[6] * m[11] - m[0] * m[7] * m[10] - m[4] * m[2] * m[11] + m[4] * m[3] * m[10] + m[8] * m[2] * m[7] - m[8] * m[3] * m[6];
    inv[11] = -m[0] * m[5] * m[11] + m[0] * m[7] * m[9] + m[4] * m[1] * m[11] - m[4] * m[3] * m[9] - m[8] * m[1] * m[7] + m[8] * m[3] * m[5];
    inv[15] = m[0] * m[5] * m[10] - m[0] * m[6] * m[9] - m[4] * m[1] * m[10] + m[4] * m[2] * m[9] + m[8] * m[1] * m[6] - m[8] * m[2] * m[5];
    var det = m[0] * inv[0] + m[1] * inv[4] + m[2] * inv[8] + m[3] * inv[12];
    if (!isFiniteNum(det) || Math.abs(det) < 1e-8) return null;
    var invDet = 1 / det;
    for (var i = 0; i < 16; i++) inv[i] *= invDet;
    return inv;
  }

  function screenToWorldAtDist(sx, sy, targetDist) {
    if (!NOEL.camera || !NOEL.camera.getViewProjectionMatrix || !NOEL.camera.getEyePosition) {
      return { x: (sx / Math.max(1, width) - 0.5) * 18, y: clamp((1 - sy / Math.max(1, height)) * 16, 4, 16), z: -8 };
    }
    var vp = NOEL.camera.getViewProjectionMatrix(width / Math.max(1, height));
    var inv = invertMat4(vp);
    if (!inv) {
      return { x: (sx / Math.max(1, width) - 0.5) * 18, y: 10, z: -8 };
    }
    var nx = (sx / Math.max(1, width)) * 2 - 1;
    var ny = 1 - (sy / Math.max(1, height)) * 2;
    function unproj(nz) {
      var x = inv[0] * nx + inv[4] * ny + inv[8] * nz + inv[12];
      var y = inv[1] * nx + inv[5] * ny + inv[9] * nz + inv[13];
      var z = inv[2] * nx + inv[6] * ny + inv[10] * nz + inv[14];
      var w = inv[3] * nx + inv[7] * ny + inv[11] * nz + inv[15];
      w = Math.abs(w) > 1e-6 ? w : 1;
      return [x / w, y / w, z / w];
    }
    var pNear = unproj(-1);
    var pFar = unproj(1);
    var dx = pFar[0] - pNear[0];
    var dy = pFar[1] - pNear[1];
    var dz = pFar[2] - pNear[2];
    var len = Math.hypot(dx, dy, dz) || 1;
    dx /= len;
    dy /= len;
    dz /= len;
    var eye = NOEL.camera.getEyePosition();
    return {
      x: eye[0] + dx * targetDist,
      y: Math.max(3.2, eye[1] + dy * targetDist),
      z: eye[2] + dz * targetDist
    };
  }

  // ---------------------------------------------------------------------------
  // 2K Pre-rendered Glow Sprites (128x128) & Anamorphic Cross-Flare Helper
  // ---------------------------------------------------------------------------
  function makeGlowSprite(innerColor, midColor, outerColor) {
    var c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    var g = c.getContext('2d');
    var grad = safeRadialGradient(g, 64, 64, 0, 64, 64, 64);
    if (grad) {
      grad.addColorStop(0.0, innerColor);
      grad.addColorStop(0.18, midColor);
      grad.addColorStop(0.52, outerColor);
      grad.addColorStop(1.0, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
    }
    return c;
  }

  function ensureGlowSprites() {
    if (glowSpriteWhite) return;
    glowSpriteWhite = makeGlowSprite('rgba(255,255,255,1)', 'rgba(224,244,255,0.58)', 'rgba(130,205,255,0.12)');
    glowSpriteWarm = makeGlowSprite('rgba(255,252,242,1)', 'rgba(255,224,138,0.62)', 'rgba(255,175,65,0.12)');
    glowSpriteCyan = makeGlowSprite('rgba(255,255,255,1)', 'rgba(120,248,238,0.62)', 'rgba(95,180,255,0.12)');
    glowSpriteRose = makeGlowSprite('rgba(255,224,238,0.92)', 'rgba(255,102,168,0.58)', 'rgba(218,52,130,0.12)');
  }

  function drawSprite(sprite, x, y, radius, alpha) {
    if (!sprite || !isFiniteNum(x) || !isFiniteNum(y) || !isFiniteNum(radius) || !isFiniteNum(alpha)) return;
    if (alpha <= 0.005 || radius <= 0.3) return;
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
  }

  function drawAnamorphicStar(sx, sy, hSpan, vSpan, coreRadius, rgb, intensity) {
    if (!isFiniteNum(sx) || !isFiniteNum(sy) || !isFiniteNum(hSpan) || !isFiniteNum(vSpan) || !isFiniteNum(coreRadius)) {
      return;
    }
    var bloom = NOEL.state && NOEL.state.custom ? NOEL.state.custom.bloomIntensity : 1.0;
    var alpha = clamp(intensity * (0.75 + 0.25 * bloom), 0, 1.5);
    if (alpha <= 0.005) return;

    var safeH = Math.max(1, hSpan);
    var safeV = Math.max(1, vSpan);
    var safeR = Math.max(1, coreRadius);
    var coreRgb = [1, 1, 1];

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Soft diamond / outer bloom halo
    drawSprite(glowSpriteCyan, sx, sy, safeR * 2.8, alpha * 0.48);
    drawSprite(glowSpriteWhite, sx, sy, safeR * 1.48, alpha * 0.82);

    // Long airy horizontal anamorphic streak
    var hGrad = safeLinearGradient(ctx, sx - safeH, sy, sx + safeH, sy);
    if (hGrad) {
      hGrad.addColorStop(0.0, rgba(rgb, 0));
      hGrad.addColorStop(0.28, rgba(rgb, 0.22 * alpha));
      hGrad.addColorStop(0.47, rgba(coreRgb, 0.72 * alpha));
      hGrad.addColorStop(0.5, rgba(coreRgb, 0.86 * Math.min(1, alpha)));
      hGrad.addColorStop(0.53, rgba(coreRgb, 0.72 * alpha));
      hGrad.addColorStop(0.72, rgba(rgb, 0.22 * alpha));
      hGrad.addColorStop(1.0, rgba(rgb, 0));

      ctx.globalAlpha = 1;
      ctx.fillStyle = hGrad;
      ctx.beginPath();
      ctx.moveTo(sx - safeH, sy);
      ctx.quadraticCurveTo(sx, sy - safeR * 0.16, sx + safeH, sy);
      ctx.quadraticCurveTo(sx, sy + safeR * 0.16, sx - safeH, sy);
      ctx.fill();

      ctx.strokeStyle = hGrad;
      ctx.lineWidth = Math.max(0.9, safeR * 0.065);
      ctx.beginPath();
      ctx.moveTo(sx - safeH * 0.88, sy);
      ctx.lineTo(sx + safeH * 0.88, sy);
      ctx.stroke();
    }

    // Shorter delicate vertical flare
    var vGrad = safeLinearGradient(ctx, sx, sy - safeV, sx, sy + safeV);
    if (vGrad) {
      vGrad.addColorStop(0.0, rgba(rgb, 0));
      vGrad.addColorStop(0.32, rgba(rgb, 0.24 * alpha));
      vGrad.addColorStop(0.5, rgba(coreRgb, 0.80 * Math.min(1, alpha)));
      vGrad.addColorStop(0.68, rgba(rgb, 0.24 * alpha));
      vGrad.addColorStop(1.0, rgba(rgb, 0));

      ctx.globalAlpha = 1;
      ctx.fillStyle = vGrad;
      ctx.beginPath();
      ctx.moveTo(sx, sy - safeV);
      ctx.quadraticCurveTo(sx - safeR * 0.14, sy, sx, sy + safeV);
      ctx.quadraticCurveTo(sx + safeR * 0.14, sy, sx, sy - safeV);
      ctx.fill();
    }

    // Soft feathered 4-point diamond core
    ctx.globalAlpha = 1;
    var dSpan = safeR * 0.52;
    ctx.fillStyle = rgba(coreRgb, 0.36 * Math.min(1, alpha));
    ctx.beginPath();
    ctx.moveTo(sx, sy - dSpan * 1.15);
    ctx.quadraticCurveTo(sx + dSpan * 0.25, sy - dSpan * 0.25, sx + dSpan * 1.15, sy);
    ctx.quadraticCurveTo(sx + dSpan * 0.25, sy + dSpan * 0.25, sx, sy + dSpan * 1.15);
    ctx.quadraticCurveTo(sx - dSpan * 0.25, sy + dSpan * 0.25, sx - dSpan * 1.15, sy);
    ctx.quadraticCurveTo(sx - dSpan * 0.25, sy - dSpan * 0.25, sx, sy - dSpan * 1.15);
    ctx.fill();

    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Symmetric Upright Romantic Heart Geometry (0.00s - 3.48s)
  // ---------------------------------------------------------------------------
  function sampleSymmetricHeartHalf(u, side) {
    var theta = Math.PI * (1 - clamp(u, 0, 1)); // PI (bottom tip) -> 0 (top cleft)
    var s = Math.sin(theta);
    var hx = 16 * s * s * s;
    var hy = 13 * Math.cos(theta) - 5 * Math.cos(2 * theta) - 2 * Math.cos(3 * theta) - Math.cos(4 * theta);
    return {
      x: side * hx * 0.315,
      y: 6.50 + hy * 0.315,
      z: s * 0.22
    };
  }

  // ---------------------------------------------------------------------------
  // Deterministic Asset Initialization
  // ---------------------------------------------------------------------------
  function buildDeterministicData() {
    var rng = mulberry32(20241225);
    var M = getMath();
    var C = getConst();

    // 1. Opening ribbon glitter stars along s in [0, 1]
    openingSparkles = [];
    for (var sp = 0; sp < 320; sp++) {
      openingSparkles.push({
        s: rng(),
        lat: (rng() * 2 - 1) * 1.15, // lateral offset inside & slightly outside ribbon width
        driftX: (rng() - 0.5) * 0.25,
        driftY: (rng() - 0.5) * 0.25,
        size: 0.75 + Math.pow(rng(), 1.4) * 2.4,
        twinklePhase: rng() * Math.PI * 2,
        twinkleSpeed: 5 + rng() * 9,
        tint: rng(),
        isDiamond: rng() > 0.88
      });
    }

    // 2. Act 3 supernova radial streaks (~260 for intro_014-016)
    supernovaRays = [];
    for (var r = 0; r < 260; r++) {
      var u = rng() * 2 - 1;
      var phi = rng() * Math.PI * 2;
      var sq = Math.sqrt(Math.max(0, 1 - u * u));
      var dx = sq * Math.cos(phi);
      var dy = u * 0.88 + 0.05;
      var dz = sq * Math.sin(phi) * 0.85;
      var len = Math.hypot(dx, dy, dz) || 1;
      supernovaRays.push({
        dx: dx / len,
        dy: dy / len,
        dz: dz / len,
        speed: 6.5 + Math.pow(rng(), 0.72) * 16.5,
        gravity: 0.85 + rng() * 1.85,
        tailLen: 0.16 + rng() * 0.28,
        colorPick: rng(),
        width: 0.85 + rng() * 1.45,
        sparkHead: rng() > 0.82,
        twinkle: rng() * 12
      });
    }

    // 3. Delicate refined tree baubles (22 positions, 55% size: 0.13-0.19 world units)
    baubles = [];
    var goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (var b = 0; b < 22; b++) {
      var bu = lerp(0.11, 0.82, (b + 0.35) / 22);
      var br = M.treeRadiusAt(bu) * (0.93 + 0.08 * rng());
      var bAngle = b * goldenAngle * 2.1 + (rng() - 0.5) * 0.35;
      baubles.push({
        u: bu,
        y: bu * C.TREE_HEIGHT,
        r: br,
        angle: bAngle,
        radius: 0.135 + rng() * 0.055,
        tone: b % 2, // 0: frosted crystal-silver, 1: warm champagne-gold
        phase: rng() * Math.PI * 2
      });
    }

    // 4. Golden scalloped garland parameters (6 draped tiers)
    garlandAnchors = [];
    for (var g = 0; g < 6; g++) {
      var gu0 = 0.10 + g * 0.125;
      var gu1 = gu0 + 0.11;
      garlandAnchors.push({
        u0: gu0,
        u1: gu1,
        angleStart: g * 1.15,
        angleSpan: Math.PI * (2.25 - g * 0.12),
        scallops: 6 - Math.floor(g * 0.4),
        sag: 0.036 - g * 0.0025,
        bulbs: 28 - g * 2
      });
    }
  }

  // ---------------------------------------------------------------------------
  // System 0: Waiting Start State (!NOEL.state.started — intro_001.png)
  // ---------------------------------------------------------------------------
  function renderWaitingStar(ambientT, pal) {
    var p = project(0, 0.35, 0);
    if (!p.visible) return;

    var pulse = 0.90 + 0.10 * Math.sin(ambientT * 1.9);
    var sc = clamp(p.scale / 36, 0.45, 1.8);
    var hSpan = Math.min(width * 0.14, 160 * sc) * (0.96 + 0.04 * Math.sin(ambientT * 1.5));
    var vSpan = Math.min(height * 0.05, 34 * sc) * pulse;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // 14 organic, slightly horizontally-jittered ice shimmer flecks fading cleanly downward
    for (var rf = 0; rf < 14; rf++) {
      var rz = 0.55 + rf * 0.32;
      var shimmer = 0.35 + 0.65 * Math.sin(ambientT * 2.1 + rf * 2.37);
      var jx = Math.sin(rf * 4.7 + ambientT * 0.45) * 0.48;
      var halfLen = (0.14 + 0.18 * (0.5 + 0.5 * Math.cos(rf * 3.1))) * (1 - rf / 18);
      var rpL = project(jx - halfLen, 0.01, rz);
      var rpR = project(jx + halfLen, 0.01, rz);
      if (rpL.visible && rpR.visible) {
        var fleckAlpha = 0.15 * shimmer * (1 - rf / 15);
        ctx.strokeStyle = rgba(mixRgb(pal.ribbonA, [1, 1, 1], 0.45), fleckAlpha);
        ctx.lineWidth = 1.1;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(rpL.sx, rpL.sy);
        ctx.lineTo(rpR.sx, rpR.sy);
        ctx.stroke();
      }
    }

    // 7 subtle tiny drifting frost dust glints around the star
    for (var gd = 0; gd < 7; gd++) {
      var ang = gd * 0.9 + ambientT * 0.22;
      var rad = (0.35 + 0.45 * ((gd * 0.37 + ambientT * 0.08) % 1)) * (1.2 + 0.3 * Math.sin(gd * 2.1));
      var gp = project(Math.cos(ang) * rad, 0.36 + 0.18 * Math.sin(ambientT * 0.8 + gd * 1.7), Math.sin(ang) * rad * 0.5);
      if (!gp.visible) continue;
      var gTw = 0.3 + 0.7 * Math.pow(0.5 + 0.5 * Math.sin(ambientT * 2.8 + gd * 1.9), 2);
      drawSprite(gd % 2 === 0 ? glowSpriteCyan : glowSpriteWhite, gp.sx, gp.sy, 3.6 * sc, 0.26 * gTw);
    }

    // Layered soft radial bloom halos (dreamy moonlight-star glow)
    drawSprite(glowSpriteCyan, p.sx, p.sy, 46 * sc * pulse, 0.32 * pulse);
    drawSprite(glowSpriteWhite, p.sx, p.sy, 22 * sc * pulse, 0.44 * pulse);

    // Subtle, airy feathered horizontal starlight mist
    var hGrad = safeLinearGradient(ctx, p.sx - hSpan, p.sy, p.sx + hSpan, p.sy);
    if (hGrad) {
      hGrad.addColorStop(0.0, rgba(pal.ribbonA, 0));
      hGrad.addColorStop(0.32, rgba(pal.treeMid, 0.14 * pulse));
      hGrad.addColorStop(0.5, rgba([1, 1, 1], 0.40 * pulse));
      hGrad.addColorStop(0.68, rgba(pal.treeMid, 0.14 * pulse));
      hGrad.addColorStop(1.0, rgba(pal.ribbonA, 0));
      ctx.globalAlpha = 1;
      ctx.strokeStyle = hGrad;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(p.sx - hSpan, p.sy);
      ctx.lineTo(p.sx + hSpan, p.sy);
      ctx.stroke();
    }

    // Short delicate vertical shimmer (never pierces prompt text above)
    var vGrad = safeLinearGradient(ctx, p.sx, p.sy - vSpan, p.sx, p.sy + vSpan);
    if (vGrad) {
      vGrad.addColorStop(0.0, rgba(pal.ribbonA, 0));
      vGrad.addColorStop(0.34, rgba(pal.treeMid, 0.12 * pulse));
      vGrad.addColorStop(0.5, rgba([1, 1, 1], 0.32 * pulse));
      vGrad.addColorStop(0.66, rgba(pal.treeMid, 0.12 * pulse));
      vGrad.addColorStop(1.0, rgba(pal.ribbonA, 0));
      ctx.globalAlpha = 1;
      ctx.strokeStyle = vGrad;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(p.sx, p.sy - vSpan);
      ctx.lineTo(p.sx, p.sy + vSpan);
      ctx.stroke();
    }

    // Delicate feathered radial-gradient pearl core (no sharp polygon)
    var coreR = 7.5 * sc * pulse;
    var coreGrad = safeRadialGradient(ctx, p.sx, p.sy, 0, p.sx, p.sy, coreR);
    if (coreGrad) {
      coreGrad.addColorStop(0.0, rgba([1, 1, 1], 0.85 * pulse));
      coreGrad.addColorStop(0.42, rgba(pal.ribbonA, 0.38 * pulse));
      coreGrad.addColorStop(1.0, rgba(pal.treeOuter, 0));
      ctx.globalAlpha = 1;
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, coreR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // System 1: Purposeful 3-Beat Opening & Symmetric Twin-Comet Heart (0.00 - 3.48s)
  // ---------------------------------------------------------------------------
  function renderOpeningFlight(t, pal) {
    if (t > 3.50) return;

    // Seamless quintic dissolve into 3D Snowflake (2.95s -> 3.48s)
    var dissolveP = t > 2.95 ? quinticStep(2.95, 3.48, t) : 0.0;
    var globalFade = 1.0 - dissolveP;
    if (globalFade <= 0.005) return;

    var heartCenterY = 5.65;
    // Organic double-beat heartbeat (lub-dub) after twin comets meet
    var hbPulse = (t >= 2.22 && t <= 2.98)
      ? (0.032 * Math.exp(-Math.pow((t - 2.34) / 0.075, 2)) + 0.022 * Math.exp(-Math.pow((t - 2.56) / 0.075, 2)))
      : 0.0;
    var heartExpand = (1.0 + hbPulse) * (1.0 + 0.18 * dissolveP);
    var cyan = pal.ribbonA;
    var ice = pal.treeCore;
    var heartRose = mixRgb(pal.wingLeft, [1.0, 0.42, 0.68], 0.58);
    var heartChampagne = mixRgb(pal.garland, [1.0, 0.62, 0.78], 0.48);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // 1. Beat 1: Concentric Ice Ripples (0.00 - 1.85s) + Vertical Ice Reflection Shimmer
    if (t <= 1.88) {
      var rippleEnv = quinticStep(0.0, 0.14, t) * (1 - quinticStep(1.25, 1.85, t));
      if (rippleEnv > 0.005) {
        var rippleSpecs = [
          { r: 0.48 + 0.22 * Math.sin(t * 3.4), segs: 44, dashChance: 0.88, lw: 2.0, col: ice, a: 0.92 },
          { r: 1.18 + 0.26 * Math.sin(t * 2.6 - 0.5), segs: 68, dashChance: 0.72, lw: 1.7, col: cyan, a: 0.84 },
          { r: 2.05 + 0.35 * ((t * 0.52) % 1), segs: 88, dashChance: 0.58, lw: 1.4, col: pal.treeMid, a: 0.70 },
          { r: 2.60 + 0.85 * ((t * 0.42) % 1), segs: 92, dashChance: 0.42, lw: 1.1, col: cyan, a: 0.42 * (1 - ((t * 0.42) % 1)) }
        ];
        for (var rs = 0; rs < rippleSpecs.length; rs++) {
          var spec = rippleSpecs[rs];
          var ringA = rippleEnv * spec.a;
          var step = (Math.PI * 2) / spec.segs;
          for (var k = 0; k < spec.segs; k++) {
            var a0 = k * step + t * (rs % 2 === 0 ? 0.32 : -0.22);
            var a1 = a0 + step * 0.66;
            var pulse = 0.45 + 0.55 * Math.sin(k * 2.7 + rs * 4.1 + t * 5.0);
            if (pulse < 1 - spec.dashChance) continue;
            var p0 = project(spec.r * Math.cos(a0), 0.02, spec.r * Math.sin(a0));
            var p1 = project(spec.r * Math.cos(a1), 0.02, spec.r * Math.sin(a1));
            if (!p0.visible || !p1.visible) continue;
            ctx.strokeStyle = rgba(mixRgb(spec.col, ice, pulse * 0.55), ringA * pulse);
            ctx.lineWidth = spec.lw * clamp(p0.scale / 36, 0.5, 1.4);
            ctx.beginPath();
            ctx.moveTo(p0.sx, p0.sy);
            ctx.lineTo(p1.sx, p1.sy);
            ctx.stroke();
          }
        }

        // Subtle vertical ice reflection shimmer dashes below y = 0
        for (var rf = 0; rf < 16; rf++) {
          var rz = 0.45 + rf * 0.24;
          var shimmer = 0.32 + 0.68 * Math.sin(t * 4.8 + rf * 1.9);
          var rw = (0.65 - rf * 0.028) * (0.55 + 0.45 * Math.cos(rf * 2.1 + t * 2.2));
          var rpL = project(-rw, 0.01, rz);
          var rpR = project(rw, 0.01, rz);
          if (rpL.visible && rpR.visible) {
            ctx.strokeStyle = rgba(mixRgb(cyan, ice, 0.5), rippleEnv * 0.22 * shimmer * (1 - rf / 18));
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            ctx.moveTo(rpL.sx, rpL.sy);
            ctx.lineTo(rpR.sx, rpR.sy);
            ctx.stroke();
          }
        }
      }
    }

    // 2. Beat 1: Graceful 3D Helical Stardust Ribbon Ascent (0.00 - 0.92s) -> (0, 1.145, 0)
    var liftU = quinticStep(0.0, 0.85, t);
    var liftStarY = lerp(0.30, 1.145, liftU);
    var liftStarX = 0.40 * Math.sin(liftU * Math.PI * 2.2) * (1 - liftU * 0.65);
    var liftStarZ = 0.28 * Math.cos(liftU * Math.PI * 2.2) * (1 - liftU * 0.65);
    if (t <= 1.48) {
      var liftTrailFade = 1 - quinticStep(0.88, 1.45, t);
      if (liftTrailFade > 0.005) {
        var arcSteps = 28;
        var prevLift = null;
        for (var ai = 0; ai <= arcSteps; ai++) {
          var au = (ai / arcSteps) * liftU;
          var ax = 0.40 * Math.sin(au * Math.PI * 2.2) * (1 - au * 0.65);
          var ay = lerp(0.30, 1.145, au);
          var az = 0.28 * Math.cos(au * Math.PI * 2.2) * (1 - au * 0.65);
          var ap = project(ax, ay, az);
          if (!ap.visible) { prevLift = null; continue; }
          if (prevLift) {
            var af = ai / arcSteps;
            var segCol = mixRgb(cyan, heartRose, af);
            ctx.strokeStyle = rgba(segCol, 0.62 * af * liftTrailFade);
            ctx.lineWidth = Math.max(0.9, (0.9 + 1.4 * af) * clamp(ap.scale / 36, 0.45, 1.4));
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(prevLift.sx, prevLift.sy);
            ctx.lineTo(ap.sx, ap.sy);
            ctx.stroke();
          }
          prevLift = ap;
        }

        // Gentle rising rose-cyan stardust sparks along the spiral
        for (var ls = 0; ls < 16; ls++) {
          var spPhase = ((ls / 16) + t * 0.92) % 1;
          var suLift = spPhase * liftU;
          var sy = lerp(0.30, 1.145, suLift);
          var sx = 0.40 * Math.sin(suLift * Math.PI * 2.2) * (1 - suLift * 0.65) + Math.sin(ls * 2.4 + t * 5.0) * 0.08;
          var sz = 0.28 * Math.cos(suLift * Math.PI * 2.2) * (1 - suLift * 0.65);
          var lp = project(sx, sy, sz);
          if (!lp.visible) continue;
          var lSc = clamp(lp.scale / 36, 0.45, 1.5);
          drawSprite(ls % 2 === 0 ? glowSpriteRose : glowSpriteCyan, lp.sx, lp.sy, 3.0 * lSc * (0.4 + 0.6 * spPhase), liftTrailFade * 0.58);
        }
      }

      // Soft luminous rose-gold ring-bloom charge at (0, 1.145, 0) (0.70 - 1.02s)
      if (t >= 0.70 && t <= 1.02) {
        var chP = clamp((t - 0.70) / 0.30, 0, 1);
        var chAlpha = Math.sin(chP * Math.PI);
        var chProj = project(0, 1.145, 0);
        if (chProj.visible && chAlpha > 0.01) {
          var chSc = clamp(chProj.scale / 36, 0.45, 1.5);
          var ringR = (10 + 34 * quintic(chP)) * chSc;
          ctx.strokeStyle = rgba(mixRgb(heartRose, heartChampagne, 0.45), chAlpha * 0.56);
          ctx.lineWidth = Math.max(0.9, 1.8 * (1 - 0.5 * chP) * chSc);
          ctx.beginPath();
          ctx.arc(chProj.sx, chProj.sy, ringR, 0, Math.PI * 2);
          ctx.stroke();
          drawSprite(glowSpriteRose, chProj.sx, chProj.sy, 18 * chSc, chAlpha * 0.62);
        }
      }
    }

    // 3. Beat 2: De-Whitewashed Rose-Gold Silk Twin-Comet Heart (0.90 - 2.22s, persistent through 3.48s)
    var heartU = quinticStep(0.90, 2.22, t);
    var kissRippleU = t >= 2.18 ? ((t - 2.18) * 1.05) % 1.0 : -1;

    if (t >= 0.90 && heartU > 0.005) {
      var halfSteps = Math.max(6, Math.floor(heartU * 110));
      var sides = [
        { sign: -1, col: heartRose,      spr: glowSpriteRose },
        { sign: 1,  col: heartChampagne, spr: glowSpriteWarm }
      ];

      var kissPulse = (t >= 2.16 && t <= 2.52) ? Math.exp(-Math.pow((t - 2.24) * 9.5, 2)) : 0;

      for (var sd = 0; sd < 2; sd++) {
        var sideObj = sides[sd];
        var hPts = [];
        for (var hi = 0; hi <= halfSteps; hi++) {
          var u = (hi / halfSteps) * heartU;
          var pt3 = sampleSymmetricHeartHalf(u, sideObj.sign);
          var hx = pt3.x * heartExpand;
          var hy = heartCenterY + (pt3.y - heartCenterY) * heartExpand;
          var hz = pt3.z * heartExpand;
          var pr = project(hx, hy, hz);
          if (!pr.visible) continue;

          var waveBoost = kissPulse * 0.25;
          if (kissRippleU >= 0) {
            var distWave = Math.abs((1 - u) - kissRippleU);
            waveBoost += Math.exp(-(distWave * distWave) / 0.014) * 0.30;
          }
          hPts.push({ sx: pr.sx, sy: pr.sy, scale: pr.scale, u: u, waveBoost: waveBoost });
        }

        if (hPts.length >= 2) {
          var outerA = [];
          var braidB = [];
          var corePts = [];
          for (var hj = 0; hj < hPts.length; hj++) {
            var prevH = hPts[Math.max(0, hj - 1)];
            var nextH = hPts[Math.min(hPts.length - 1, hj + 1)];
            var htx = nextH.sx - prevH.sx;
            var hty = nextH.sy - prevH.sy;
            var hlen = Math.hypot(htx, hty) || 1;
            var hnx = -hty / hlen;
            var hny = htx / hlen;

            var curH = hPts[hj];
            var tipPinch = t < 2.22 ? smoothstep(0.0, 0.07, heartU - curH.u) : 1.0;
            var basePinch = smoothstep(0.0, 0.05, curH.u);
            var sep = 0.14 * curH.scale * tipPinch * basePinch * Math.sin(curH.u * Math.PI * 5.0 - t * 3.0 * sideObj.sign);
            var aBoost = clamp(globalFade * (1 + curH.waveBoost), 0, 1.05);

            outerA.push({ x: curH.sx + hnx * sep, y: curH.sy + hny * sep, a: aBoost, sc: curH.scale });
            braidB.push({ x: curH.sx - hnx * sep * 0.65, y: curH.sy - hny * sep * 0.65, a: aBoost, sc: curH.scale });
            corePts.push({ x: curH.sx, y: curH.sy, a: aBoost, sc: curH.scale });
          }

          // 3 airy chromatic silk layers (vivid rose-gold & blush, zero white blowout!)
          drawRibbonEdgePass(corePts, sideObj.col, 11.5, 0.08, 2.4, 0.20);
          drawRibbonEdgePass(outerA, sideObj.col, 3.6, 0.20, 1.05, 0.52);
          drawRibbonEdgePass(braidB, mixRgb(sideObj.col, [1, 0.94, 0.96], 0.42), 2.2, 0.14, 0.80, 0.44);
        }

        // Delicate rose-gold star heads leading each mirror curve during 0.90 - 2.22s
        if (t < 2.22 && hPts.length > 0) {
          var headPt = hPts[hPts.length - 1];
          var hSc = clamp(headPt.scale / 36, 0.45, 1.5);
          drawAnamorphicStar(headPt.sx, headPt.sy, 64 * hSc, 32 * hSc, 9.0 * hSc, sideObj.col, globalFade * 0.76);
        }
      }

      // 240 gently drifting rose-gold & champagne frost micro-petals along both halves
      var sparkCount = Math.min(240, openingSparkles.length);
      for (var s = 0; s < sparkCount; s++) {
        var sp = openingSparkles[s];
        var su = sp.s;
        if (su > heartU) continue;

        var sideSign = (s % 2 === 0) ? -1 : 1;
        var spBase = sampleSymmetricHeartHalf(su, sideSign);
        var spNext = sampleSymmetricHeartHalf(Math.min(1, su + 0.015), sideSign);
        var p0p = project(
          spBase.x * heartExpand,
          heartCenterY + (spBase.y - heartCenterY) * heartExpand,
          spBase.z * heartExpand
        );
        var p1p = project(
          spNext.x * heartExpand,
          heartCenterY + (spNext.y - heartCenterY) * heartExpand,
          spNext.z * heartExpand
        );
        if (!p0p.visible) continue;

        var birthT = 0.90 + su * 1.32;
        var ageSinceBirth = Math.max(0, t - birthT);
        var dx = p1p.visible ? p1p.sx - p0p.sx : 1;
        var dy = p1p.visible ? p1p.sy - p0p.sy : 0;
        var dlen = Math.hypot(dx, dy) || 1;
        var pnx = -dy / dlen;
        var pny = dx / dlen;

        var spread = 0.14 * p0p.scale * sp.lat + ageSinceBirth * 9.5 * sp.driftX;
        var sx = p0p.sx + pnx * spread;
        var sy = p0p.sy + pny * spread - ageSinceBirth * (6.5 + 5.0 * Math.abs(sp.driftY));
        var tw = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(t * sp.twinkleSpeed + sp.twinklePhase), 2);
        var spr = sideSign < 0 ? glowSpriteRose : glowSpriteWarm;
        var spRad = sp.size * 1.85 * clamp(p0p.scale / 36, 0.4, 1.35);
        drawSprite(spr, sx, sy, spRad, globalFade * tw * 0.62);

        if (sp.isDiamond && tw > 0.80) {
          drawAnamorphicStar(sx, sy, 10, 7, 2.2, sideSign < 0 ? heartRose : heartChampagne, globalFade * tw * 0.44);
        }
      }

      // Soft rose-gold star-kiss pulse when comets meet at top cleft (2.16 - 2.52s)
      if (t >= 2.16 && t <= 2.52) {
        var kissProj = project(0, 8.075 * heartExpand - (heartExpand - 1) * heartCenterY, 0);
        if (kissProj.visible && kissPulse > 0.02) {
          var kSc = clamp(kissProj.scale / 36, 0.45, 1.5);
          drawAnamorphicStar(kissProj.sx, kissProj.sy, 105 * kSc, 52 * kSc, 13 * kSc, heartRose, kissPulse * globalFade * 0.78);
          var kRingP = clamp((t - 2.18) / 0.34, 0, 1);
          ctx.strokeStyle = rgba(heartChampagne, (1 - kRingP) * globalFade * 0.52);
          ctx.lineWidth = Math.max(0.8, 1.6 * (1 - kRingP) * kSc);
          ctx.beginPath();
          ctx.arc(kissProj.sx, kissProj.sy, (10 + 46 * quintic(kRingP)) * kSc, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }

    // 4. Beat 3: Serene Descent from Top Cleft (0, 8.075, 0) to Heart Center (0, 5.65, 0) (2.22 - 2.92s)
    var activeHeadX = liftStarX;
    var activeHeadZ = liftStarZ;
    var activeHeadY = liftStarY;
    if (t >= 0.90 && t < 2.22) {
      activeHeadY = null; // twin heads rendered above
    } else if (t >= 2.22) {
      var descU = quinticStep(2.22, 2.92, t);
      activeHeadX = 0;
      activeHeadZ = 0;
      activeHeadY = lerp(8.075, heartCenterY, descU);
      var descThreadFade = globalFade * (1 - quinticStep(2.80, 3.12, t));
      if (descThreadFade > 0.005) {
        var pCleft = project(0, heartCenterY + (8.075 - heartCenterY) * heartExpand, 0);
        var pDrop = project(0, heartCenterY + (activeHeadY - heartCenterY) * heartExpand, 0);
        if (pCleft.visible && pDrop.visible) {
          var dGrad = safeLinearGradient(ctx, pCleft.sx, pCleft.sy, pDrop.sx, pDrop.sy);
          if (dGrad) {
            dGrad.addColorStop(0.0, rgba(heartRose, 0.10 * descThreadFade));
            dGrad.addColorStop(0.6, rgba(heartChampagne, 0.45 * descThreadFade));
            dGrad.addColorStop(1.0, rgba([1, 0.94, 0.96], 0.72 * descThreadFade));
            ctx.strokeStyle = dGrad;
          } else {
            ctx.strokeStyle = rgba(heartChampagne, 0.52 * descThreadFade);
          }
          ctx.lineWidth = Math.max(0.85, 1.5 * clamp(pDrop.scale / 36, 0.45, 1.4));
          ctx.beginPath();
          ctx.moveTo(pCleft.sx, pCleft.sy);
          ctx.lineTo(pDrop.sx, pDrop.sy);
          ctx.stroke();
        }
      }
    }

    // Single gliding 4-point star during Beat 1 (0.00-0.90s) and Beat 3 (2.22-3.48s)
    if (activeHeadY !== null) {
      var headY = t >= 2.95 ? heartCenterY + (activeHeadY - heartCenterY) * heartExpand : activeHeadY;
      var headProj = project(activeHeadX, headY, activeHeadZ);
      if (headProj.visible) {
        var hSc = clamp(headProj.scale / 36, 0.45, 1.6);
        var preBurstPulse = t > 2.72 ? 1.0 + 0.30 * quinticStep(2.72, 3.00, t) : 1.0;
        drawAnamorphicStar(
          headProj.sx,
          headProj.sy,
          104 * hSc * preBurstPulse,
          52 * hSc * preBurstPulse,
          13 * hSc * preBurstPulse,
          t >= 2.22 ? heartRose : cyan,
          globalFade * 0.86
        );
      }
    }

    ctx.restore();
  }

  function drawRibbonEdgePass(pts, col, glowW, glowA, coreW, coreA) {
    if (pts.length < 2) return;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (var pass = 0; pass < 2; pass++) {
      var lwBase = pass === 0 ? glowW : coreW;
      var aBase = pass === 0 ? glowA : coreA;
      var strokeCol = pass === 0 ? col : mixRgb(col, [1, 0.94, 0.96], 0.38);
      for (var i = 0; i < pts.length - 1; i++) {
        var p0 = pts[i];
        var p1 = pts[i + 1];
        var segA = 0.5 * (p0.a + p1.a) * aBase;
        if (segA <= 0.008) continue;
        ctx.strokeStyle = rgba(strokeCol, segA);
        ctx.lineWidth = Math.max(0.75, lwBase * clamp(p0.sc / 36, 0.4, 1.4));
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
    }
  }

  // ---------------------------------------------------------------------------
  // System 2: Organic Silky Act 3 (Snowflake Aura), Act 4 (Star Aura) & Act 5 Bridge
  // ---------------------------------------------------------------------------
  function renderAct3To5(t, pal) {
    // 2A-1: Refined radial stardust bloom on heart-to-snowflake transition (3.00 - 3.68s)
    if (t >= 2.98 && t <= 3.70) {
      var age = Math.max(0, t - 3.00);
      var burstFade = quinticStep(2.98, 3.08, t) * (1 - quinticStep(3.32, 3.68, t));
      if (burstFade > 0.005) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';

        var centerProj = project(0, 5.5, 0);
        if (centerProj.visible && age < 0.55) {
          var flashA = (1 - quinticStep(0.0, 0.55, age)) * burstFade;
          drawAnamorphicStar(centerProj.sx, centerProj.sy, 210, 95, 22, pal.garland, flashA * 0.95);
        }

        function rayPos(ray, s) {
          if (s <= 0) return { x: 0, y: 5.5, z: 0 };
          var dist = ray.speed * (1 - Math.exp(-2.1 * s)) * 0.58;
          return {
            x: ray.dx * dist,
            y: 5.5 + ray.dy * dist - 0.5 * ray.gravity * s * s,
            z: ray.dz * dist
          };
        }

        for (var i = 0; i < supernovaRays.length; i += 2) {
          var ray = supernovaRays[i];
          var sHead = age;
          var sTail = Math.max(0, age - ray.tailLen * 0.85);
          var col = ray.colorPick < 0.38 ? pal.garland : ray.colorPick < 0.72 ? [1, 1, 1] : pal.ribbonA;

          var pHead = rayPos(ray, sHead);
          var pTail = rayPos(ray, sTail);
          var prH = project(pHead.x, pHead.y, pHead.z);
          var prT = project(pTail.x, pTail.y, pTail.z);
          if (!prH.visible || !prT.visible) continue;

          var grad = safeLinearGradient(ctx, prT.sx, prT.sy, prH.sx, prH.sy);
          if (grad) {
            grad.addColorStop(0.0, rgba(col, 0));
            grad.addColorStop(0.6, rgba(col, 0.32 * burstFade));
            grad.addColorStop(1.0, rgba([1, 1, 1], 0.78 * burstFade));
            ctx.strokeStyle = grad;
          } else {
            ctx.strokeStyle = rgba(col, 0.35 * burstFade);
          }

          ctx.lineWidth = Math.max(0.55, ray.width * 0.65 * clamp(prH.scale / 36, 0.45, 1.3));
          ctx.beginPath();
          ctx.moveTo(prT.sx, prT.sy);
          ctx.lineTo(prH.sx, prH.sy);
          ctx.stroke();
          drawSprite(glowSpriteWhite, prH.sx, prH.sy, 2.4 * clamp(prH.scale / 36, 0.45, 1.3), burstFade * 0.68);
        }
        ctx.restore();
      }
    }

    // 2A-2: Act 3 Dreamy Snowflake Aura — velvety core halo + 6 outer tip glints (3.30 - 5.05s)
    if (t >= 3.28 && t <= 5.08) {
      var snowAuraA = quinticStep(3.30, 3.90, t) * (1 - quinticStep(4.55, 5.05, t));
      if (snowAuraA > 0.005) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';

        var snowC = project(0, 5.5, 0);
        if (snowC.visible) {
          var sSc = clamp(snowC.scale / 36, 0.45, 1.5);
          var haloR = 140 * sSc;
          var coreGrad = safeRadialGradient(ctx, snowC.sx, snowC.sy, 0, snowC.sx, snowC.sy, haloR);
          if (coreGrad) {
            coreGrad.addColorStop(0.0, rgba([1, 1, 1], 0.34 * snowAuraA));
            coreGrad.addColorStop(0.32, rgba(pal.ribbonA, 0.22 * snowAuraA));
            coreGrad.addColorStop(0.68, rgba(pal.treeMid, 0.08 * snowAuraA));
            coreGrad.addColorStop(1.0, rgba(pal.treeOuter, 0));
            ctx.fillStyle = coreGrad;
            ctx.beginPath();
            ctx.arc(snowC.sx, snowC.sy, haloR, 0, Math.PI * 2);
            ctx.fill();
          }
          drawAnamorphicStar(snowC.sx, snowC.sy, 58 * sSc, 36 * sSc, 8 * sSc, pal.treeCore, snowAuraA * 0.55);
        }

        // 6 subtle tiny twinkling diamond star-glints at the outer snowflake tips (ZERO stiff lines)
        var snowSpin = (t - 3.00) * 0.36;
        var cosT = Math.cos(0.314);
        var sinT = Math.sin(0.314);
        var tipR = 5.8;
        for (var arm = 0; arm < 6; arm++) {
          var aAng = (arm * Math.PI) / 3 + snowSpin;
          var lx = Math.cos(aAng) * tipR;
          var ly = Math.sin(aAng) * tipR;
          var tp = project(lx, 5.5 + ly * cosT, ly * sinT);
          if (!tp.visible) continue;
          var tipTw = 0.45 + 0.55 * Math.sin(t * 6.5 + arm * 1.15);
          var tipSc = clamp(tp.scale / 36, 0.45, 1.35);
          drawAnamorphicStar(tp.sx, tp.sy, 20 * tipSc, 13 * tipSc, 3.8 * tipSc, pal.treeCore, snowAuraA * tipTw * 0.65);
        }

        ctx.restore();
      }
    }

    // 2B: Act 4 Giant 3D Christmas Star Aura + Gossamer Stardust Ribbons (4.70 - 6.55s)
    if (t >= 4.70 && t <= 6.58) {
      var starAuraA = quinticStep(4.75, 5.30, t) * (1 - quinticStep(6.10, 6.55, t));
      if (starAuraA > 0.005) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';

        // Warm-pearl & champagne-gold soft halo behind the curved 3D 5-Point Star at (0, 5.55, 0)
        var starC = project(0, 5.55, 0);
        if (starC.visible) {
          var gSc = clamp(starC.scale / 36, 0.45, 1.5);
          var celR = 175 * gSc;
          var warmPearl = mixRgb(pal.garland, [1, 1, 1], 0.45);
          var celGrad = safeRadialGradient(ctx, starC.sx, starC.sy, 0, starC.sx, starC.sy, celR);
          if (celGrad) {
            celGrad.addColorStop(0.0, rgba([1, 1, 1], 0.26 * starAuraA));
            celGrad.addColorStop(0.28, rgba(warmPearl, 0.18 * starAuraA));
            celGrad.addColorStop(0.65, rgba(pal.garland, 0.08 * starAuraA));
            celGrad.addColorStop(1.0, rgba(pal.ribbonA, 0));
            ctx.fillStyle = celGrad;
            ctx.beginPath();
            ctx.arc(starC.sx, starC.sy, celR, 0, Math.PI * 2);
            ctx.fill();
          }

          var shimmerPulse = 0.85 + 0.15 * Math.sin(t * 3.4);
          drawAnamorphicStar(starC.sx, starC.sy, 76 * gSc, 26 * gSc, 9 * gSc, warmPearl, starAuraA * shimmerPulse * 0.24);
        }

        // Two graceful sweeping gossamer stardust ribbons orbiting loosely around the star
        var orbRibbons = [
          { rx: 6.8, ry: 1.6, rz: 2.3, cy: 5.45, tilt: 0.26,  speed: 1.25,  phase: 0.4,          col: pal.garland },
          { rx: 6.1, ry: 1.4, rz: 2.0, cy: 5.65, tilt: -0.24, speed: -1.10, phase: Math.PI + 0.5, col: pal.ribbonA }
        ];
        for (var rd = 0; rd < orbRibbons.length; rd++) {
          var rb = orbRibbons[rd];
          var segs = 110;
          var headU = rb.phase + t * rb.speed;
          var prevR = null;

          for (var ri = 0; ri <= segs; ri++) {
            var ra = (ri / segs) * Math.PI * 2;
            var rx = rb.rx * Math.sin(ra);
            var ry = rb.cy + rb.ry * Math.sin(2 * ra) * Math.cos(rb.tilt);
            var rz = rb.rz * Math.cos(ra);
            var pt = project(rx, ry, rz);
            if (!pt.visible) { prevR = null; continue; }

            var diff = ((headU - ra) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
            var arc = diff < 2.6 ? Math.pow(1 - diff / 2.6, 2.0) : 0;
            var segA = starAuraA * arc * 0.72;
            if (prevR && segA > 0.01) {
              ctx.strokeStyle = rgba(mixRgb(rb.col, [1, 1, 1], 0.55 * arc), segA);
              ctx.lineWidth = Math.max(0.7, 1.9 * arc * clamp(pt.scale / 36, 0.45, 1.4));
              ctx.beginPath();
              ctx.moveTo(prevR.sx, prevR.sy);
              ctx.lineTo(pt.sx, pt.sy);
              ctx.stroke();
            }
            if (ri % 3 === 0 && arc > 0.14) {
              drawSprite(glowSpriteWhite, pt.sx, pt.sy, (1.4 + 2.4 * arc) * clamp(pt.scale / 36, 0.45, 1.3), segA);
            }
            prevR = pt;
          }
        }

        ctx.restore();
      }
    }

    // 2C: Act 4->5->6 Ascension Bridge (6.15 - 7.25s) — Star-spark glides to tree apex + twin comets
    if (t >= 6.15 && t <= 7.28) {
      var C = getConst();
      var bridgeFade = quinticStep(6.15, 6.32, t) * (1 - quinticStep(7.02, 7.26, t));
      if (bridgeFade > 0.005) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';

        // 1. Golden-white ascending star-spark gliding from (0, 5.55, 0) up to (0, STAR_Y, 0)
        var ascU = quinticStep(6.18, 7.15, t);
        var tailU = Math.max(0, ascU - 0.35);
        var ascSteps = 26;
        var prevAsc = null;
        var headAsc = null;
        for (var ai = 0; ai <= ascSteps; ai++) {
          var au = lerp(tailU, ascU, ai / ascSteps);
          var ax = 0.28 * Math.sin(au * Math.PI);
          var ay = lerp(5.55, C.STAR_Y, au);
          var az = 0.18 * Math.sin(au * Math.PI * 2);
          var ap = project(ax, ay, az);
          if (!ap.visible) { prevAsc = null; continue; }
          var frac = ai / ascSteps;
          if (prevAsc) {
            ctx.strokeStyle = rgba(mixRgb(pal.garland, [1, 1, 1], 0.5 + 0.5 * frac), bridgeFade * frac * 0.85);
            ctx.lineWidth = Math.max(0.8, (0.9 + 2.2 * frac) * clamp(ap.scale / 36, 0.45, 1.4));
            ctx.beginPath();
            ctx.moveTo(prevAsc.sx, prevAsc.sy);
            ctx.lineTo(ap.sx, ap.sy);
            ctx.stroke();
          }
          prevAsc = ap;
          if (ai === ascSteps) headAsc = ap;
        }
        if (headAsc) {
          var hSc = clamp(headAsc.scale / 36, 0.45, 1.5);
          drawAnamorphicStar(headAsc.sx, headAsc.sy, 68 * hSc, 36 * hSc, 9.5 * hSc, pal.garland, bridgeFade * 1.05);
        }

        // 2. Twin silky horizontal comets sweeping down across the gathering pine boughs
        var cProg = quinticStep(6.20, 7.12, t);
        var comets = [
          { y0: 6.9, y1: 5.4, z: 1.5, x0: -5.4, x1: 5.4, tailLen: 2.2, col: pal.garland, spr: glowSpriteWarm, thick: 3.1 },
          { y0: 3.6, y1: 2.4, z: 1.8, x0: 4.8,  x1: -4.8, tailLen: 1.8, col: pal.ribbonA, spr: glowSpriteCyan, thick: 2.1 }
        ];

        for (var c = 0; c < comets.length; c++) {
          var cm = comets[c];
          var dir = cm.x1 >= cm.x0 ? 1 : -1;
          var hx = lerp(cm.x0, cm.x1, cProg);
          var hy = lerp(cm.y0, cm.y1, cProg);
          var tx = hx - dir * cm.tailLen;
          var ty = lerp(cm.y0, cm.y1, Math.max(0, cProg - 0.2));
          var ph = project(hx, hy, cm.z);
          var pt = project(tx, ty, cm.z);
          if (!ph.visible || !pt.visible) continue;

          var cGrad = safeLinearGradient(ctx, pt.sx, pt.sy, ph.sx, ph.sy);
          if (cGrad) {
            cGrad.addColorStop(0.0, rgba(cm.col, 0));
            cGrad.addColorStop(0.65, rgba(cm.col, 0.55 * bridgeFade));
            cGrad.addColorStop(1.0, rgba([1, 1, 1], 0.96 * bridgeFade));
            ctx.strokeStyle = cGrad;
          } else {
            ctx.strokeStyle = rgba(cm.col, 0.7 * bridgeFade);
          }

          var sc = clamp(ph.scale / 36, 0.45, 1.5);
          ctx.lineWidth = Math.max(1.1, cm.thick * sc);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(pt.sx, pt.sy);
          ctx.lineTo(ph.sx, ph.sy);
          ctx.stroke();

          drawSprite(cm.spr, ph.sx, ph.sy, cm.thick * 3.6 * sc, bridgeFade * 0.92);
          drawAnamorphicStar(ph.sx, ph.sy, 44 * sc, 19 * sc, cm.thick * 2.4 * sc, cm.col, bridgeFade * 0.92);
        }

        ctx.restore();
      }
    }
  }

  // ---------------------------------------------------------------------------
  // System 3: Act 5-10 (6.15s+) Ice Base Pool, Tree Ribbons, Garlands, Baubles
  // ---------------------------------------------------------------------------
  function renderIceBasePool(t, pal) {
    if (t < 6.15) return;
    var fadeIn = smoothstep(6.15, 7.00, t);
    if (fadeIn <= 0.005) return;

    var c = project(0, 0.04, 0);
    var px = project(2.15, 0.04, 0);
    var pz = project(0, 0.04, 2.15);
    if (!c.visible || !px.visible || !pz.visible) return;

    var rx = Math.max(8, Math.hypot(px.sx - c.sx, px.sy - c.sy));
    var rz = Math.max(3, Math.hypot(pz.sx - c.sx, pz.sy - c.sy));
    if (!isFiniteNum(rx) || !isFiniteNum(rz) || rx <= 0.1) return;

    var pulse = 0.90 + 0.10 * Math.sin(t * 2.3);
    var bloom = NOEL.state && NOEL.state.custom ? NOEL.state.custom.bloomIntensity : 1.0;
    var intensity = fadeIn * pulse * clamp(0.75 + 0.25 * bloom, 0.5, 1.35);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(c.sx, c.sy);
    ctx.scale(1, clamp(rz / rx, 0.18, 1.5));

    var grad = safeRadialGradient(ctx, 0, 0, 0, 0, 0, rx);
    if (grad) {
      var poolCenter = mixRgb(pal.treeCore, [1, 1, 1], 0.52);
      var poolMid = mixRgb(pal.treeMid, pal.ribbonA, 0.35);
      grad.addColorStop(0.0, rgba(poolCenter, 0.54 * intensity));
      grad.addColorStop(0.28, rgba(poolMid, 0.38 * intensity));
      grad.addColorStop(0.62, rgba(pal.ribbonA, 0.18 * intensity));
      grad.addColorStop(1.0, rgba(pal.treeOuter, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawOccludedRibbonCurve(pts, colorRgb, coreRgb, alpha, baseWidth, haloScale) {
    if (pts.length < 2) return;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    var hScale = haloScale === undefined ? 1.0 : haloScale;

    for (var pass = 0; pass < 3; pass++) {
      var passAlpha = pass === 0 ? 0.11 * hScale : pass === 1 ? 0.34 * lerp(1.0, hScale, 0.5) : 0.96;
      var passWidth = pass === 0 ? baseWidth * 4.0 : pass === 1 ? baseWidth * 1.85 : baseWidth * 0.90;
      var passCol = pass === 2 ? coreRgb : colorRgb;

      for (var i = 0; i < pts.length - 1; i++) {
        var a = pts[i];
        var b = pts[i + 1];
        if (!a.visible || !b.visible) continue;

        var front = 0.5 * (a.front + b.front);
        var depthOpacity = lerp(0.22, 1.0, front);
        var segA = alpha * passAlpha * depthOpacity * a.fade * b.fade;
        if (segA <= 0.008) continue;

        var sc = clamp(0.5 * (a.scale + b.scale) / 36, 0.38, 1.85);
        var lw = pass === 2 ? Math.max(1.1, passWidth * sc) : Math.max(0.85, passWidth * sc);
        ctx.strokeStyle = rgba(passCol, segA);
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(b.sx, b.sy);
        ctx.stroke();
      }
    }
  }

  function getBeat() {
    var st = NOEL.state;
    if (!st || st.reducedMotion || !st.started || !st.beat) {
      return { pulse: 0, bass: 0, treble: 0, barPhase: 0 };
    }
    return st.beat;
  }

  function renderTreeRibbons(t, pal) {
    if (t < 6.98) return;

    var M = getMath();
    var C = getConst();
    var beat = getBeat();
    var ribbonBeat = 1 + beat.bass * 0.20;
    var spin = NOEL.state ? NOEL.state.treeSpin || 0 : 0;
    var rSpeed = NOEL.state && NOEL.state.custom ? NOEL.state.custom.ribbonSpeed : 1.0;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Phase 1: Act 6 Weaving upward — BEAT AT t = 6.99s! (6.99 - 8.95s)
    var weaveFade = t < 8.55 ? smoothstep(6.98, 7.12, t) : 1 - smoothstep(8.55, 9.05, t);
    if (weaveFade > 0.005) {
      var weaveP = clamp((t - 6.99) / 1.72, 0, 1);
      var weaveColors = [pal.ribbonA, pal.ribbonB, pal.ribbonC];
      var turnsW = 5.4;
      var segCount = 170;

      for (var w = 0; w < 3; w++) {
        var uHead = clamp(weaveP * 1.28 - w * 0.14, 0, 1);
        if (uHead <= 0.02) continue;
        var uTail = Math.max(0, uHead - 0.56);
        var pts = [];
        var headPt = null;

        for (var i = 0; i <= segCount; i++) {
          var frac = i / segCount;
          var u = lerp(uTail, uHead, frac);
          var theta = u * turnsW * Math.PI * 2 + (w * Math.PI * 2) / 3 + spin + t * 0.55 * rSpeed;
          var r = M.treeRadiusAt(u) * 1.13 + 0.16;
          var y = u * C.TREE_HEIGHT;
          var wPos = rotateTreeY(r * Math.cos(theta), r * Math.sin(theta), 0);
          var pr = project(wPos.x, y, wPos.z);
          var cp = project(0, y, 0);
          var front = cp.visible && pr.visible
            ? 1 - smoothstep(-0.35 * r, 0.35 * r, pr.camDist - cp.camDist)
            : 1;

          var node = {
            sx: pr.sx,
            sy: pr.sy,
            scale: pr.scale,
            visible: pr.visible,
            front: front,
            fade: Math.pow(frac, 0.65)
          };
          pts.push(node);
          if (i === segCount) headPt = node;
        }

        drawOccludedRibbonCurve(pts, weaveColors[w], [1, 1, 1], weaveFade * 1.08, 2.5);

        if (headPt && headPt.visible) {
          var hSc = clamp(headPt.scale / 36, 0.45, 1.5);
          drawSprite(w === 0 ? glowSpriteCyan : glowSpriteWhite, headPt.sx, headPt.sy, 14 * hSc, weaveFade * (0.4 + 0.6 * headPt.front));
          drawAnamorphicStar(headPt.sx, headPt.sy, 56 * hSc, 28 * hSc, 8 * hSc, weaveColors[w], weaveFade * 0.88 * (0.35 + 0.65 * headPt.front));
        }
      }
    }

    // Phase 2: Sleek pure silver-white outer spiral light threads (8.60s+, intro_036 - intro_042)
    var permFade = smoothstep(8.55, 9.05, t);
    if (permFade > 0.005) {
      var turnsP = 6.5;
      var stepsP = 240;
      var silverOuter = mixRgb(pal.ribbonC, [1, 1, 1], 0.65);
      var silverCore = [1, 1, 1];
      var permCols = [silverOuter, mixRgb(pal.treeCore, [1, 1, 1], 0.50)];

      for (var pIdx = 0; pIdx < 2; pIdx++) {
        var ptsP = [];
        for (var k = 0; k <= stepsP; k++) {
          var u = lerp(0.025, 0.985, k / stepsP);
          var theta = u * turnsP * Math.PI * 2 + pIdx * Math.PI + spin + t * 0.36 * rSpeed;
          var r = M.treeRadiusAt(u) * 1.13 + 0.16;
          var y = u * C.TREE_HEIGHT;
          var pr = project(r * Math.cos(theta), y, r * Math.sin(theta));
          var cp = project(0, y, 0);
          var front = cp.visible && pr.visible
            ? 1 - smoothstep(-0.35 * r, 0.35 * r, pr.camDist - cp.camDist)
            : 1;
          var endFade = smoothstep(0.025, 0.08, u) * (1 - smoothstep(0.95, 0.988, u));
          ptsP.push({
            sx: pr.sx,
            sy: pr.sy,
            scale: pr.scale,
            visible: pr.visible,
            front: front,
            fade: endFade
          });
        }
        drawOccludedRibbonCurve(ptsP, permCols[pIdx], silverCore, permFade * (pIdx === 0 ? 0.95 : 0.44) * ribbonBeat, (pIdx === 0 ? 1.45 : 1.1) * (1 + beat.bass * 0.14), 0.78 * (1 + beat.bass * 0.16));

        // Subtle traveling silver light beads gliding along the spiral
        for (var b = 0; b < 6; b++) {
          var bu = ((t * 0.08 * rSpeed + b / 6 + pIdx * 0.08) % 0.94) + 0.03;
          var bTheta = bu * turnsP * Math.PI * 2 + pIdx * Math.PI + spin + t * 0.36 * rSpeed;
          var br = M.treeRadiusAt(bu) * 1.13 + 0.16;
          var bp = project(br * Math.cos(bTheta), bu * C.TREE_HEIGHT, br * Math.sin(bTheta));
          var bcp = project(0, bu * C.TREE_HEIGHT, 0);
          if (!bp.visible || !bcp.visible) continue;
          var bFront = 1 - smoothstep(-0.35 * br, 0.35 * br, bcp.camDist ? bp.camDist - bcp.camDist : 0);
          var bAlpha = permFade * lerp(0.18, 0.85, bFront) * (1 + beat.treble * 0.22);
          drawSprite(glowSpriteWhite, bp.sx, bp.sy, 5.2 * (1 + beat.treble * 0.30) * clamp(bp.scale / 36, 0.4, 1.4), bAlpha);
        }
      }
    }

    ctx.restore();
  }

  function renderGoldenGarlands(t, pal) {
    if (t < 7.65) return;
    var fadeIn = smoothstep(7.65, 8.65, t);
    if (fadeIn <= 0.005) return;

    var M = getMath();
    var C = getConst();
    var beat = getBeat();
    var spin = NOEL.state ? NOEL.state.treeSpin || 0 : 0;
    var warmCol = pal.garland;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (var g = 0; g < garlandAnchors.length; g++) {
      var gar = garlandAnchors[g];
      var segs = 46;
      var wirePts = [];

      for (var i = 0; i <= segs; i++) {
        var frac = i / segs;
        var theta = gar.angleStart + frac * gar.angleSpan + spin;
        var scallop = Math.abs(Math.sin(frac * gar.scallops * Math.PI));
        var u = clamp(lerp(gar.u0, gar.u1, frac) - gar.sag * scallop, 0.02, 0.96);
        var r = M.treeRadiusAt(u) * 1.04 + 0.05;
        var y = u * C.TREE_HEIGHT;
        var pr = project(r * Math.cos(theta), y, r * Math.sin(theta));
        var cp = project(0, y, 0);
        var front = cp.visible && pr.visible
          ? 1 - smoothstep(-0.35 * r, 0.35 * r, pr.camDist - cp.camDist)
          : 1;
        wirePts.push({
          sx: pr.sx,
          sy: pr.sy,
          scale: pr.scale,
          visible: pr.visible,
          front: front,
          fade: smoothstep(0.0, 0.08, frac) * (1 - smoothstep(0.92, 1.0, frac))
        });
      }

      for (var s = 0; s < wirePts.length - 1; s++) {
        var p0 = wirePts[s];
        var p1 = wirePts[s + 1];
        if (!p0.visible || !p1.visible) continue;
        var f = 0.5 * (p0.front + p1.front);
        var a = fadeIn * lerp(0.14, 0.48, f) * p0.fade * p1.fade;
        if (a <= 0.01) continue;
        ctx.strokeStyle = rgba(warmCol, a);
        ctx.lineWidth = Math.max(0.65, 1.15 * clamp(p0.scale / 36, 0.4, 1.4));
        ctx.beginPath();
        ctx.moveTo(p0.sx, p0.sy);
        ctx.lineTo(p1.sx, p1.sy);
        ctx.stroke();
      }

      for (var b = 0; b < gar.bulbs; b++) {
        var bf = (b + 0.5) / gar.bulbs;
        var bTheta = gar.angleStart + bf * gar.angleSpan + spin;
        var bScallop = Math.abs(Math.sin(bf * gar.scallops * Math.PI));
        var bu = clamp(lerp(gar.u0, gar.u1, bf) - gar.sag * bScallop, 0.02, 0.96);
        var br = M.treeRadiusAt(bu) * 1.045 + 0.06;
        var by = bu * C.TREE_HEIGHT;
        var bp = project(br * Math.cos(bTheta), by, br * Math.sin(bTheta));
        var bcp = project(0, by, 0);
        if (!bp.visible || !bcp.visible) continue;

        var bFront = 1 - smoothstep(-0.35 * br, 0.35 * br, bp.camDist - bcp.camDist);
        var twinkle = 0.55 + 0.45 * Math.sin(t * 3.8 + g * 2.1 + b * 1.7);
        var altBeat = (b % 2 === 0 ? beat.bass : beat.treble);
        var bAlpha = fadeIn * lerp(0.20, 0.96, bFront) * clamp(twinkle + altBeat * 0.28, 0.18, 1.18);
        var rad = 6.4 * (1 + altBeat * 0.24) * clamp(bp.scale / 36, 0.38, 1.5);

        drawSprite(glowSpriteWarm, bp.sx, bp.sy, rad, bAlpha);
      }
    }

    ctx.restore();
  }

  function renderGlassBaubles(t, pal) {
    if (t < 7.85) return;
    var fadeIn = smoothstep(7.85, 8.75, t);
    if (fadeIn <= 0.005) return;

    var spin = NOEL.state ? NOEL.state.treeSpin || 0 : 0;
    var projected = [];

    for (var i = 0; i < baubles.length; i++) {
      var b = baubles[i];
      var ang = b.angle + spin;
      var pr = project(b.r * Math.cos(ang), b.y, b.r * Math.sin(ang));
      var cp = project(0, b.y, 0);
      if (!pr.visible || !cp.visible) continue;

      var front = 1 - smoothstep(-0.25 * b.r, 0.45 * b.r, pr.camDist - cp.camDist);
      projected.push({
        sx: pr.sx,
        sy: pr.sy,
        pxR: b.radius * pr.scale,
        camDist: pr.camDist,
        front: front,
        tone: b.tone,
        phase: b.phase
      });
    }

    projected.sort(function (a, b) {
      return b.camDist - a.camDist;
    });

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';

    // Strictly refined delicate warm champagne-gold & frosted crystal-silver ornaments (intro_034-042)
    var silverTint = mixRgb(pal.treeCore, [1, 1, 1], 0.65);
    var champagneTint = mixRgb(pal.garland, [1, 0.96, 0.88], 0.38);

    for (var k = 0; k < projected.length; k++) {
      var item = projected[k];
      var rad = clamp(item.pxR, 1.8, 14);
      var baseA = fadeIn * lerp(0.22, 0.82, item.front);
      if (baseA <= 0.02 || !isFiniteNum(item.sx) || !isFiniteNum(item.sy)) continue;

      var tint = item.tone === 0 ? silverTint : champagneTint;

      var grad = safeRadialGradient(
        ctx,
        item.sx - rad * 0.30,
        item.sy - rad * 0.30,
        rad * 0.08,
        item.sx,
        item.sy,
        rad
      );
      if (grad) {
        grad.addColorStop(0.0, rgba([1, 1, 1], 0.56 * baseA));
        grad.addColorStop(0.45, rgba(tint, 0.28 * baseA));
        grad.addColorStop(0.84, rgba(tint, 0.48 * baseA));
        grad.addColorStop(1.0, rgba([1, 1, 1], 0.68 * baseA));
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = rgba(tint, 0.42 * baseA);
      }

      ctx.beginPath();
      ctx.arc(item.sx, item.sy, rad, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = rgba(mixRgb(tint, [1, 1, 1], 0.72), 0.50 * baseA);
      ctx.lineWidth = Math.max(0.55, rad * 0.10);
      ctx.stroke();

      var shimmer = clamp(0.75 + 0.25 * Math.sin(t * 2.5 + item.phase) + getBeat().treble * 0.24, 0.4, 1.2);
      ctx.fillStyle = rgba([1, 1, 1], 0.92 * baseA * shimmer);
      ctx.beginPath();
      ctx.arc(item.sx - rad * 0.34, item.sy - rad * 0.34, Math.max(0.8, rad * 0.20), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // System 4: Beat-Synced Act 7 (8.75s+) Classic Golden ⭐ Topper & Twin Launch Arcs
  // ---------------------------------------------------------------------------
  function traceRoundedStarPath(c2d, cx, cy, outerR, innerR) {
    var verts = [];
    for (var i = 0; i < 10; i++) {
      var a = -Math.PI / 2 + (i * Math.PI) / 5;
      var rad = i % 2 === 0 ? outerR : innerR;
      verts.push({
        x: cx + Math.cos(a) * rad,
        y: cy + Math.sin(a) * rad
      });
    }
    c2d.beginPath();
    for (var k = 0; k < 10; k++) {
      var pPrev = verts[(k + 9) % 10];
      var pCurr = verts[k];
      var pNext = verts[(k + 1) % 10];
      var f = k % 2 === 0 ? 0.17 : 0.13;
      var sx = pCurr.x + (pPrev.x - pCurr.x) * f;
      var sy = pCurr.y + (pPrev.y - pCurr.y) * f;
      var ex = pCurr.x + (pNext.x - pCurr.x) * f;
      var ey = pCurr.y + (pNext.y - pCurr.y) * f;
      if (k === 0) c2d.moveTo(sx, sy);
      else c2d.lineTo(sx, sy);
      c2d.quadraticCurveTo(pCurr.x, pCurr.y, ex, ey);
    }
    c2d.closePath();
  }

  function renderStarTopperAndLaunch(t, pal) {
    var C = getConst();

    // 4A: Delicate Translucent Champagne-Gold ⭐ Topper (8.72s+) — ZERO ellipse ring, gentle starlight
    if (t >= 8.72) {
      var ignite = smoothstep(8.72, 9.02, t);
      var flash = t < 9.45 ? Math.exp(-Math.pow((t - 8.85) * 4.2, 2)) : 0;
      var p = project(0, C.STAR_Y, 0);

      if (p.visible && ignite > 0.005) {
        var beat = getBeat();
        var flareBeat = 1 + beat.pulse * 0.14 + beat.bass * 0.06;
        var breathe = 0.97 + 0.03 * Math.sin(t * 2.3);
        var R = clamp(0.61 * p.scale, 10.5, 41) * ignite * breathe * (1 + beat.pulse * 0.04);
        var innerR = R * 0.46;

        var coreCream = [1.0, 0.98, 0.90];
        var starGold = mixRgb(pal.garland, [1.0, 0.90, 0.62], 0.48);
        var midGold = mixRgb(pal.garland, [0.96, 0.80, 0.46], 0.52);
        var edgeGold = mixRgb(pal.garland, [0.92, 0.72, 0.38], 0.42);

        // 1. Soft atmospheric halo & subtle flash flare (no loud glare or hard bar)
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        drawSprite(glowSpriteWarm, p.sx, p.sy, R * (1.45 + 0.85 * flash) * flareBeat, ignite * (0.28 + 0.34 * flash + beat.pulse * 0.08));
        drawSprite(glowSpriteWhite, p.sx, p.sy, R * (0.75 + 0.45 * flash) * flareBeat, ignite * (0.16 + 0.22 * flash));
        drawAnamorphicStar(
          p.sx,
          p.sy,
          R * (1.35 + 2.8 * flash) * flareBeat,
          R * (0.65 + 1.1 * flash) * flareBeat,
          R * (0.18 + 0.28 * flash) * flareBeat,
          starGold,
          ignite * (0.14 + 0.42 * flash + beat.pulse * 0.06)
        );
        ctx.restore();

        // 2. Soft Translucent Champagne-Gold ⭐ Body (re-trace path before stroke — zero ring bug!)
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        traceRoundedStarPath(ctx, p.sx, p.sy, R, innerR);

        var bodyGrad = safeRadialGradient(
          ctx,
          p.sx - R * 0.10,
          p.sy - R * 0.12,
          R * 0.03,
          p.sx,
          p.sy,
          R * 1.08
        );
        if (bodyGrad) {
          bodyGrad.addColorStop(0.0, rgba(coreCream, 0.86 * ignite));
          bodyGrad.addColorStop(0.42, rgba(starGold, 0.76 * ignite));
          bodyGrad.addColorStop(0.80, rgba(midGold, 0.62 * ignite));
          bodyGrad.addColorStop(1.0, rgba(edgeGold, 0.46 * ignite));
          ctx.fillStyle = bodyGrad;
        } else {
          ctx.fillStyle = rgba(starGold, 0.72 * ignite);
        }
        ctx.fill();

        traceRoundedStarPath(ctx, p.sx, p.sy, R, innerR);
        ctx.strokeStyle = rgba([1.0, 0.96, 0.84], ignite * 0.36);
        ctx.lineWidth = Math.max(0.7, R * 0.024);
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();

        // 3. Subtle center shimmer + delicate tip sparkle motes
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        drawSprite(glowSpriteWarm, p.sx, p.sy, R * 0.55, ignite * 0.18);
        for (var tv = 0; tv < 5; tv++) {
          var tAng = -Math.PI / 2 + (tv * Math.PI * 2) / 5;
          var tipX = p.sx + Math.cos(tAng) * R * 1.02;
          var tipY = p.sy + Math.sin(tAng) * R * 1.02;
          var tipTw = 0.42 + 0.58 * Math.sin(t * 3.6 + tv * 1.25);
          drawSprite(glowSpriteWarm, tipX, tipY, R * 0.14, ignite * tipTw * 0.34);
        }
        ctx.restore();
      }
    }

    // 4B: Twin glowing mint-cyan comet arcs shooting out of star tip (9.03 - 9.68s, peaking on 9.25s beat!)
    if (t >= 9.03 && t <= 9.68) {
      var arcFade = smoothstep(9.03, 9.12, t) * (1 - smoothstep(9.48, 9.68, t));
      var prog = clamp((t - 9.05) / 0.60, 0, 1);

      if (arcFade > 0.005 && prog > 0.01) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';

        for (var side = -1; side <= 1; side += 2) {
          var tailU = Math.max(0, prog - 0.42);
          var arcPts = [];
          var headP = null;
          var steps = 30;

          for (var i = 0; i <= steps; i++) {
            var u = lerp(tailU, prog, i / steps);
            var ax = side * 6.8 * Math.pow(u, 0.88);
            var ay = C.STAR_Y + 0.25 + 2.2 * Math.sin(u * Math.PI) - 1.8 * u;
            var az = -2.0 * u;
            var pr = project(ax, ay, az);
            if (pr.visible) {
              var pt = { sx: pr.sx, sy: pr.sy, scale: pr.scale, frac: i / steps };
              arcPts.push(pt);
              if (i === steps) headP = pt;
            }
          }

          if (arcPts.length >= 2) {
            for (var s = 0; s < arcPts.length - 1; s++) {
              var a0 = arcPts[s];
              var a1 = arcPts[s + 1];
              var f = a1.frac;
              ctx.strokeStyle = rgba(mixRgb(pal.ribbonA, [1, 1, 1], f * 0.72), arcFade * f * 0.94);
              ctx.lineWidth = Math.max(0.75, (0.85 + 2.7 * f) * clamp(a1.scale / 36, 0.4, 1.4));
              ctx.beginPath();
              ctx.moveTo(a0.sx, a0.sy);
              ctx.lineTo(a1.sx, a1.sy);
              ctx.stroke();
            }
          }

          if (headP && headP.scale > 0) {
            var sc = clamp(headP.scale / 36, 0.4, 1.4);
            drawAnamorphicStar(headP.sx, headP.sy, 48 * sc, 25 * sc, 7.5 * sc, pal.ribbonA, arcFade * 0.96);
          }
        }
        ctx.restore();
      }
    }
  }

  // ---------------------------------------------------------------------------
  // System 5: Beat-Synced Multi-Style Physics Fireworks Engine
  // ---------------------------------------------------------------------------
  var CHOREOGRAPHY = [
    // Intro & Acts 2-6 beat-locked bursts (measured bgm.mp3 ground truth)
    { id: 'p1',  t: 1.99, x: 8.4,  y: 8.4,  z: -8.5, style: 'peony',         scale: 0.54 },
    { id: 'p2',  t: 3.01, x: -8.2, y: 9.2,  z: -8.5, style: 'chrysanthemum', scale: 0.72 },
    { id: 'p3',  t: 3.05, x: 8.4,  y: 8.8,  z: -8.5, style: 'willow',        scale: 0.66 },
    { id: 'p4',  t: 4.74, x: -7.8, y: 9.4,  z: -9.0, style: 'chrysanthemum', scale: 0.64 },
    { id: 'p5',  t: 5.49, x: 7.8,  y: 9.2,  z: -9.0, style: 'strobe',        scale: 0.66 },
    { id: 'p6',  t: 6.99, x: -8.4, y: 8.2,  z: -8.5, style: 'chrysanthemum', scale: 0.68 },
    { id: 'p7',  t: 7.02, x: 8.6,  y: 8.2,  z: -8.5, style: 'peony',         scale: 0.64 },

    // Act 7 star ignition sparkle accent (8.75s)
    { id: 'b875L', t: 8.75, x: -4.2, y: 11.4, z: -8.5, style: 'strobe', scale: 0.68 },
    { id: 'b875R', t: 8.77, x: 4.2,  y: 11.4, z: -8.5, style: 'strobe', scale: 0.68 },

    // Twin launch rockets at 8.85s (dur 0.65s) -> DETONATE ON 9.50s DOUBLE-TAP CLIMAX!
    { id: 'b950L', t: 8.85, x: -5.8, y: 9.6, z: -7.5, style: 'chrysanthemum', scale: 1.15, withRocket: true, rocketDur: 0.65 },
    { id: 'b950R', t: 8.85, x: 5.8,  y: 9.6, z: -7.5, style: 'silver-chrys',  scale: 1.15, withRocket: true, rocketDur: 0.65 },

    // Flanking rockets at 9.51s (dur 0.75s) -> DETONATE ON 10.26s HEAVY BASS BOOM!
    { id: 'b1026L', t: 9.51, x: -10.2, y: 8.0, z: -8.0, style: 'gold-chrys', scale: 1.02, withRocket: true, rocketDur: 0.75 },
    { id: 'b1026R', t: 9.51, x: 10.2,  y: 8.0, z: -8.0, style: 'gold-chrys', scale: 1.02, withRocket: true, rocketDur: 0.75 },

    // DROP 3 AT 11.00s: Grand willow cascades + rose-violet peonies + strobe bursts
    { id: 'b1100wL', t: 11.00, x: -9.2, y: 9.2,  z: -6.5, style: 'willow', scale: 1.24 },
    { id: 'b1100wR', t: 11.00, x: 9.2,  y: 9.2,  z: -6.5, style: 'willow', scale: 1.24 },
    { id: 'b1100pL', t: 11.04, x: -5.4, y: 8.4,  z: -7.2, style: 'peony',  scale: 1.00 },
    { id: 'b1100pR', t: 11.04, x: 5.4,  y: 8.4,  z: -7.2, style: 'peony',  scale: 1.00 },
    { id: 'b1100sL', t: 11.08, x: -3.8, y: 11.4, z: -8.8, style: 'strobe', scale: 0.88 },
    { id: 'b1100sR', t: 11.08, x: 3.8,  y: 11.4, z: -8.8, style: 'strobe', scale: 0.88 },

    // Act 8-9 Showcase synced to 12.76s, 13.51s, 15.02s (Drop 4), 18.28s, 19.06s (Bass Climax!)
    { id: 'b1276L', t: 12.76, x: -8.4, y: 9.8,  z: -7.2, style: 'willow',        scale: 1.12 },
    { id: 'b1276R', t: 12.78, x: 8.4,  y: 9.8,  z: -7.2, style: 'chrysanthemum', scale: 1.10 },
    { id: 'b1351R', t: 13.51, x: 6.8,  y: 8.8,  z: -7.0, style: 'strobe',        scale: 1.00 },
    { id: 'b1355L', t: 13.55, x: -7.0, y: 9.2,  z: -8.0, style: 'peony',         scale: 0.96 },
    { id: 'b1502L', t: 15.02, x: -6.6, y: 10.6, z: -8.0, style: 'chrysanthemum', scale: 1.04 },
    { id: 'b1504R', t: 15.04, x: 6.6,  y: 10.6, z: -8.0, style: 'willow',        scale: 1.08 },
    { id: 'b1828L', t: 18.28, x: -8.8, y: 10.0, z: -7.8, style: 'peony',         scale: 0.98 },
    { id: 'b1906L', t: 19.06, x: -9.8, y: 9.6,  z: -7.0, style: 'willow',        scale: 1.24 },
    { id: 'b1906R', t: 19.06, x: 9.8,  y: 9.6,  z: -7.0, style: 'gold-chrys',    scale: 1.22 },

    // Act 10 Two-Sided Grand Overlook Firework Show (22.68 - 28.46s -> bursts 23.3 - 29.0s before 29.15s 圣诞快乐)
    // Wave 1 (22.68s / 22.90s / 22.92s)
    { id: 'o1wL', t: 22.68, side: -1, overlookFlank: 'mid',    x: -16.5, y: 12.6, z: -9.5,  style: 'willow',        scale: 1.16, withRocket: true, rocketDur: 0.68 },
    { id: 'o1wR', t: 22.68, side:  1, overlookFlank: 'mid',    x:  16.5, y: 12.6, z: -9.5,  style: 'willow',        scale: 1.16, withRocket: true, rocketDur: 0.68 },
    { id: 'o1cL', t: 22.90, side: -1, overlookFlank: 'inner',  x: -10.5, y: 11.4, z: -9.0,  style: 'chrysanthemum', scale: 1.06, withRocket: true, rocketDur: 0.62 },
    { id: 'o1cR', t: 22.90, side:  1, overlookFlank: 'inner',  x:  10.5, y: 11.4, z: -9.0,  style: 'silver-chrys',  scale: 1.06, withRocket: true, rocketDur: 0.62 },
    { id: 'o1hC', t: 22.92, side:  0, overlookFlank: 'center', x:   0.0, y: 14.0, z: -10.2, style: 'heart',         scale: 1.18, withRocket: true, rocketDur: 0.66 },

    // Wave 2 (23.95s / 24.18s)
    { id: 'o2gL', t: 23.95, side: -1, overlookFlank: 'outer',  x: -22.5, y: 12.2, z: -10.5, style: 'gold-chrys',    scale: 1.14, withRocket: true, rocketDur: 0.72 },
    { id: 'o2gR', t: 23.95, side:  1, overlookFlank: 'outer',  x:  22.5, y: 12.2, z: -10.5, style: 'gold-chrys',    scale: 1.14, withRocket: true, rocketDur: 0.72 },
    { id: 'o2pL', t: 24.18, side: -1, overlookFlank: 'mid',    x: -16.5, y: 10.8, z: -9.2,  style: 'peony',         scale: 1.06, withRocket: true, rocketDur: 0.62 },
    { id: 'o2pR', t: 24.18, side:  1, overlookFlank: 'mid',    x:  16.5, y: 10.8, z: -9.2,  style: 'peony',         scale: 1.06, withRocket: true, rocketDur: 0.62 },

    // Wave 3 (25.10s / 25.28s / 25.35s)
    { id: 'o3aL', t: 25.10, side: -1, overlookFlank: 'inner',  x: -10.5, y: 14.4, z: -11.0, style: 'aurora-streak', scale: 1.12, withRocket: true, rocketDur: 0.70 },
    { id: 'o3aR', t: 25.10, side:  1, overlookFlank: 'inner',  x:  10.5, y: 14.4, z: -11.0, style: 'aurora-streak', scale: 1.12, withRocket: true, rocketDur: 0.70 },
    { id: 'o3hL', t: 25.28, side: -1, overlookFlank: 'inner',  x: -10.5, y: 13.6, z: -10.2, style: 'heart',         scale: 1.14, withRocket: true, rocketDur: 0.64 },
    { id: 'o3hR', t: 25.28, side:  1, overlookFlank: 'inner',  x:  10.5, y: 13.6, z: -10.2, style: 'heart',         scale: 1.14, withRocket: true, rocketDur: 0.64 },
    { id: 'o3sL', t: 25.35, side: -1, overlookFlank: 'outer',  x: -22.5, y: 11.6, z: -10.0, style: 'strobe',        scale: 1.08, withRocket: true, rocketDur: 0.64 },
    { id: 'o3sR', t: 25.35, side:  1, overlookFlank: 'outer',  x:  22.5, y: 11.6, z: -10.0, style: 'strobe',        scale: 1.08, withRocket: true, rocketDur: 0.64 },

    // Wave 4 (26.25s / 26.52s)
    { id: 'o4wL', t: 26.25, side: -1, overlookFlank: 'outer',  x: -22.5, y: 13.0, z: -10.2, style: 'willow',        scale: 1.18, withRocket: true, rocketDur: 0.72 },
    { id: 'o4wR', t: 26.25, side:  1, overlookFlank: 'outer',  x:  22.5, y: 13.0, z: -10.2, style: 'willow',        scale: 1.18, withRocket: true, rocketDur: 0.72 },
    { id: 'o4cL', t: 26.52, side: -1, overlookFlank: 'mid',    x: -16.5, y: 11.6, z: -9.5,  style: 'chrysanthemum', scale: 1.10, withRocket: true, rocketDur: 0.64 },
    { id: 'o4cR', t: 26.52, side:  1, overlookFlank: 'mid',    x:  16.5, y: 11.6, z: -9.5,  style: 'gold-chrys',    scale: 1.10, withRocket: true, rocketDur: 0.64 },

    // Wave 5 Finale Crescendo (27.45s / 27.76s): 6 flanking rockets + crowning center heart!
    { id: 'o5wL', t: 27.45, side: -1, overlookFlank: 'outer',  x: -22.5, y: 13.4, z: -10.5, style: 'willow',        scale: 1.22, withRocket: true, rocketDur: 0.74 },
    { id: 'o5wR', t: 27.45, side:  1, overlookFlank: 'outer',  x:  22.5, y: 13.4, z: -10.5, style: 'willow',        scale: 1.22, withRocket: true, rocketDur: 0.74 },
    { id: 'o5pL', t: 27.60, side: -1, overlookFlank: 'mid',    x: -16.5, y: 12.0, z: -9.8,  style: 'peony',         scale: 1.12, withRocket: true, rocketDur: 0.66 },
    { id: 'o5pR', t: 27.60, side:  1, overlookFlank: 'mid',    x:  16.5, y: 12.0, z: -9.8,  style: 'gold-chrys',    scale: 1.12, withRocket: true, rocketDur: 0.66 },
    { id: 'o5sL', t: 27.72, side: -1, overlookFlank: 'inner',  x: -10.5, y: 14.2, z: -11.0, style: 'silver-chrys',  scale: 1.08, withRocket: true, rocketDur: 0.64 },
    { id: 'o5sR', t: 27.72, side:  1, overlookFlank: 'inner',  x:  10.5, y: 14.2, z: -11.0, style: 'strobe',        scale: 1.08, withRocket: true, rocketDur: 0.64 },
    { id: 'o5hC', t: 27.76, side:  0, overlookFlank: 'center', x:   0.0, y: 14.4, z: -10.6, style: 'heart',         scale: 1.24, withRocket: true, rocketDur: 0.66 }
  ];

  function resolveFireworkColors(style, pal) {
    if (style === 'willow' || style === 'gold-chrys') {
      return [pal.garland, [1.0, 0.94, 0.78], mixRgb(pal.garland, [1, 0.65, 0.25], 0.35)];
    }
    if (style === 'chrysanthemum') {
      return [pal.auroraA, pal.ribbonA, pal.treeCore];
    }
    if (style === 'silver-chrys') {
      return [[1, 1, 1], pal.ribbonB, pal.treeCore];
    }
    if (style === 'peony') {
      return [pal.wingLeft, pal.auroraC, pal.garland];
    }
    if (style === 'strobe') {
      return [[1, 1, 1], pal.garland, pal.treeCore];
    }
    if (style === 'heart') {
      return [[1.0, 0.34, 0.64], [1.0, 0.56, 0.78], [1.0, 0.80, 0.56]];
    }
    if (style === 'tree') {
      return [pal.auroraA, pal.ribbonA, pal.garland];
    }
    if (style === 'moon') {
      return [[1.0, 0.92, 0.68], [0.84, 0.93, 1.0], [1.0, 0.82, 0.52]];
    }
    if (style === 'aurora-streak') {
      return [pal.auroraA, pal.garland, [1, 0.98, 0.92]];
    }
    return [pal.ribbonA, pal.garland, pal.wingLeft];
  }

  function createBurst(x, y, z, style, scale, seedNum) {
    var pal = getPalette();
    var cols = resolveFireworkColors(style, pal);
    var rng = mulberry32(seedNum || Math.floor((x * 73856093) ^ (y * 19349663) ^ (z * 83492791) ^ Date.now()));
    var M = getMath();
    var particles = [];
    var sScale = scale || 1.0;

    var lifetime = style === 'willow' ? 3.15
      : style === 'aurora-streak' ? 2.95
      : style === 'heart' ? 2.85
      : style === 'moon' ? 2.70
      : 2.35;
    var gravity = style === 'willow' ? 4.2
      : style === 'aurora-streak' ? 3.15
      : style === 'heart' ? 0.54
      : (style === 'tree' || style === 'moon') ? 0.72
      : 2.0;
    var drag = style === 'willow' ? 1.38
      : style === 'aurora-streak' ? 1.48
      : 1.70;

    if (style === 'heart') {
      // Crisp upright hollow contour-bloom rose-pink & champagne-gold heart (zero white blowout!)
      var countH = 92;
      for (var h = 0; h < countH; h++) {
        var frac = h / countH;
        var ht = Math.PI + frac * Math.PI * 2;
        var hs = Math.sin(ht);
        var ox = 0.145 * 16 * hs * hs * hs * sScale;
        var oy = (0.145 * (13 * Math.cos(ht) - 5 * Math.cos(2 * ht) - 2 * Math.cos(3 * ht) - Math.cos(4 * ht)) + 0.18) * sScale;
        var oz = (rng() - 0.5) * 0.22;
        // Symmetrical reveal from bottom tip (0) upward to top cleft (1)
        var order = Math.abs(Math.sin(frac * Math.PI));
        var startScale = 0.22;
        particles.push({
          x: x + ox * startScale,
          y: y + oy * startScale,
          z: z + oz * startScale,
          vx: 0, vy: 0, vz: 0,
          targetOx: ox,
          targetOy: oy,
          targetOz: oz,
          revealDelay: order * 0.36,
          driftX: (ox >= 0 ? 1 : -1) * (0.28 + rng() * 0.42),
          driftY: -0.35 - rng() * 0.55,
          driftZ: (rng() - 0.5) * 0.35,
          alphaScale: 0,
          isHeartContour: true,
          isChampagne: (h % 5 === 0),
          col: (h % 5 === 0) ? cols[2] : (h % 2 === 0 ? cols[0] : cols[1]),
          size: 1.75 + rng() * 0.65,
          trail: [],
          twinkleSeed: rng() * 10
        });
      }
    } else if (style === 'tree') {
      var countT = 92;
      for (var tr = 0; tr < countT; tr++) {
        var row = Math.floor(rng() * 5);
        var u = row / 4.5;
        var halfW = (1 - u * 0.86) * 2.25;
        var tx = (rng() * 2 - 1) * halfW;
        var ty = -1.65 + u * 3.5 + (rng() - 0.5) * 0.20;
        if (tr < 10) {
          var sa = (tr / 10) * Math.PI * 2;
          var sr = tr % 2 === 0 ? 0.46 : 0.20;
          tx = Math.cos(sa) * sr;
          ty = 2.15 + Math.sin(sa) * sr;
        }
        particles.push({
          x: x, y: y, z: z,
          vx: tx * 1.48 * sScale,
          vy: ty * 1.48 * sScale,
          vz: (rng() - 0.5) * 0.45,
          col: tr < 10 ? [1, 0.90, 0.58] : cols[tr % cols.length],
          size: 1.68 + rng() * 0.80,
          trail: [],
          twinkleSeed: rng() * 10
        });
      }
    } else if (style === 'moon') {
      // Sculpted tilted champagne-gold & ice-silver crescent moon (月牙)
      var countM = 108;
      var tiltRad = -14 * Math.PI / 180;
      var cosT = Math.cos(tiltRad);
      var sinT = Math.sin(tiltRad);
      var placed = 0;
      var guard = 0;
      while (placed < countM && guard < 2400) {
        guard++;
        var rx = (rng() * 2 - 1) * 1.55;
        var ry = (rng() * 2 - 1) * 1.55;
        if (rx * rx + ry * ry > 1.55 * 1.55) continue;
        var ix = rx - 0.56;
        var iy = ry - 0.24;
        if (ix * ix + iy * iy < 1.28 * 1.28) continue;
        var mx = (rx * cosT - ry * sinT) * 1.48 * sScale;
        var my = (rx * sinT + ry * cosT) * 1.48 * sScale;
        var mz = (rng() - 0.5) * 0.26;
        particles.push({
          x: x + mx * 0.30,
          y: y + my * 0.30,
          z: z + mz * 0.30,
          vx: 0, vy: 0, vz: 0,
          targetOx: mx,
          targetOy: my,
          targetOz: mz,
          revealDelay: rng() * 0.14,
          driftX: (rng() - 0.5) * 0.36,
          driftY: -0.25 - rng() * 0.35,
          driftZ: (rng() - 0.5) * 0.25,
          alphaScale: 0,
          isCrescent: true,
          col: cols[placed % cols.length],
          size: 1.80 + rng() * 0.70,
          trail: [],
          twinkleSeed: rng() * 10
        });
        placed++;
      }
    } else if (style === 'aurora-streak') {
      // Graceful dual-ring spherical aurora-gold drooping willow crown
      var outerCount = 86;
      for (var a = 0; a < outerCount; a++) {
        var ou = rng() * 2 - 1;
        var ophi = rng() * Math.PI * 2;
        var osq = Math.sqrt(Math.max(0, 1 - ou * ou));
        var ospd = (6.4 + rng() * 1.2) * sScale;
        particles.push({
          x: x, y: y, z: z,
          vx: osq * Math.cos(ophi) * ospd,
          vy: (ou * 0.92 + 0.14) * ospd,
          vz: osq * Math.sin(ophi) * ospd,
          col: a % 3 === 0 ? cols[0] : cols[1],
          size: 1.18 + rng() * 0.92,
          trail: [],
          twinkleSeed: rng() * 12
        });
      }
      var innerCount = 44;
      for (var ic = 0; ic < innerCount; ic++) {
        var iu = rng() * 2 - 1;
        var iphi = rng() * Math.PI * 2;
        var isq = Math.sqrt(Math.max(0, 1 - iu * iu));
        var ispd = (2.8 + rng() * 1.0) * sScale;
        particles.push({
          x: x, y: y, z: z,
          vx: isq * Math.cos(iphi) * ispd,
          vy: iu * ispd,
          vz: isq * Math.sin(iphi) * ispd,
          col: ic % 2 === 0 ? cols[2] : cols[0],
          size: 1.55 + rng() * 0.85,
          trail: [],
          twinkleSeed: rng() * 14
        });
      }
    } else {
      var isChrysLike = style === 'chrysanthemum' || style === 'silver-chrys' || style === 'gold-chrys';
      var count = isChrysLike ? 132 : style === 'willow' ? 120 : 108;
      for (var i = 0; i < count; i++) {
        var cu = rng() * 2 - 1;
        var cphi = rng() * Math.PI * 2;
        var csq = Math.sqrt(Math.max(0, 1 - cu * cu));
        var dx = csq * Math.cos(cphi);
        var dy = cu;
        var dz = csq * Math.sin(cphi);

        var ringMult = style === 'peony' && i % 3 === 0 ? 0.58 : (0.76 + rng() * 0.34);
        var baseSpd = style === 'willow' ? 7.8 : isChrysLike ? 7.4 : style === 'strobe' ? 5.8 : 6.6;
        var spd = baseSpd * ringMult * sScale;

        particles.push({
          x: x, y: y, z: z,
          vx: dx * spd,
          vy: dy * spd,
          vz: dz * spd,
          col: style === 'peony' && i % 3 === 0 ? cols[2] : cols[i % cols.length],
          size: (style === 'strobe' ? 1.85 : style === 'willow' ? 1.15 : 1.38) + rng() * 1.15,
          trail: [],
          twinkleSeed: rng() * 12
        });
      }
    }

    return {
      x: x,
      y: y,
      z: z,
      style: style,
      scale: sScale,
      age: 0,
      lifetime: lifetime,
      gravity: gravity,
      drag: drag,
      particles: particles
    };
  }

  function stepBurst(burst, dt) {
    burst.age += dt;
    var damp = Math.exp(-burst.drag * dt);
    var isHeart = burst.style === 'heart';
    var isMoon = burst.style === 'moon';
    var maxTrail = burst.style === 'willow' ? 14 : burst.style === 'aurora-streak' ? 11 : (isHeart || isMoon) ? 3 : 6;

    for (var i = 0; i < burst.particles.length; i++) {
      var p = burst.particles[i];
      if (isHeart || isMoon) {
        var localA = burst.age - (p.revealDelay || 0);
        if (localA < 0) {
          p.alphaScale = 0;
          continue;
        }
        p.trail.push({ x: p.x, y: p.y, z: p.z });
        if (p.trail.length > maxTrail) p.trail.shift();

        var bloomDur = isHeart ? 0.50 : 0.46;
        var startScale = isHeart ? 0.22 : 0.30;
        var holdEnd = isHeart ? 1.75 : 1.70;
        if (localA <= bloomDur) {
          var bu = clamp(localA / bloomDur, 0, 1);
          var be = 1 - Math.pow(1 - bu, 3);
          var s = lerp(startScale, 1.0, be);
          p.x = burst.x + p.targetOx * s;
          p.y = burst.y + p.targetOy * s;
          p.z = burst.z + p.targetOz * s;
          p.alphaScale = smoothstep(0.0, 0.16, bu);
        } else if (localA <= holdEnd) {
          var breatheS = isHeart
            ? (1.0 + 0.045 * Math.sin((localA - bloomDur) * 7.2))
            : 1.0;
          p.x = burst.x + p.targetOx * breatheS;
          p.y = burst.y + p.targetOy * breatheS;
          p.z = burst.z + p.targetOz * breatheS;
          p.alphaScale = 1.0;
        } else {
          var dT = localA - holdEnd;
          p.x = burst.x + p.targetOx + p.driftX * dT;
          p.y = burst.y + p.targetOy + p.driftY * dT - 0.5 * burst.gravity * dT * dT * 0.45;
          p.z = burst.z + p.targetOz + p.driftZ * dT;
          p.alphaScale = Math.max(0, 1 - smoothstep(0.0, 1.0, dT / 1.15));
        }
        continue;
      }

      p.trail.push({ x: p.x, y: p.y, z: p.z });
      if (p.trail.length > maxTrail) p.trail.shift();

      p.vx *= damp;
      p.vy = p.vy * damp - burst.gravity * dt;
      p.vz *= damp;

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
    }
  }

  function spawnRocketTo(tx, ty, tz, style, scale, duration, launchX) {
    var pal = getPalette();
    var startX = isFiniteNum(launchX) ? launchX : tx * 0.85;
    rockets.push({
      sx: startX,
      sy: 0.25,
      sz: tz,
      tx: tx,
      ty: ty,
      tz: tz,
      x: startX,
      y: 0.25,
      z: tz,
      age: 0,
      duration: duration || 0.72,
      style: style || 'chrysanthemum',
      scale: scale || 0.95,
      col: pal.garland,
      trail: []
    });
  }

  function getResponsiveFireworkBounds() {
    var aspect = width / Math.max(1, height);
    var aspectScale = clamp(aspect / 1.25, 0.48, 1.0);
    var yLift = aspect < 0.72 ? 1.4 : 0.0;
    return { xScale: aspectScale, yLift: yLift };
  }

  function getOverlookFlankLayout() {
    var aspect = width / Math.max(1, height);
    if (aspect >= 1.15) {
      return { center: 0, inner: 10.5, mid: 16.5, outer: 22.5, yLift: 0.4, scaleMult: 1.42 };
    }
    if (aspect >= 0.72) {
      return { center: 0, inner: 8.2, mid: 12.5, outer: 16.5, yLift: 0.8, scaleMult: 1.30 };
    }
    return { center: 0, inner: 5.0, mid: 7.8, outer: 10.0, yLift: 1.6, scaleMult: 1.22 };
  }

  function seedTimelineFireworksAt(t) {
    bursts = [];
    rockets = [];
    firedCues = {};
    var bounds = getResponsiveFireworkBounds();
    var fl = getOverlookFlankLayout();

    for (var i = 0; i < CHOREOGRAPHY.length; i++) {
      var cue = CHOREOGRAPHY[i];
      if (cue.t <= t) {
        firedCues[cue.id] = true;
        var cx = cue.overlookFlank
          ? (cue.overlookFlank === 'center' ? 0 : cue.side * fl[cue.overlookFlank])
          : cue.x * bounds.xScale;
        var cy = cue.overlookFlank ? cue.y + fl.yLift : cue.y + bounds.yLift;
        var sc = cue.overlookFlank ? cue.scale * fl.scaleMult : cue.scale * lerp(0.82, 1.0, bounds.xScale);
        var launchX = cue.overlookFlank ? (cx === 0 ? 0 : cx * 0.76) : cx * 0.85;
        var rDur = cue.rocketDur || 0.72;
        var detonateT = cue.withRocket ? cue.t + rDur : cue.t;
        if (cue.withRocket && t < detonateT) {
          rockets.push({
            sx: launchX,
            sy: 0.25,
            sz: cue.z,
            tx: cx,
            ty: cy,
            tz: cue.z,
            x: launchX,
            y: 0.25,
            z: cue.z,
            age: t - cue.t,
            duration: rDur,
            style: cue.style,
            scale: sc,
            col: getPalette().garland,
            trail: []
          });
        } else {
          var age = t - detonateT;
          if (age >= 0 && age < 3.1) {
            var b = createBurst(cx, cy, cue.z, cue.style, sc, i + 101);
            var stepDt = 1 / 30;
            for (var s = 0; s < age; s += stepDt) {
              stepBurst(b, Math.min(stepDt, age - s));
            }
            if (b.age < b.lifetime) bursts.push(b);
          }
        }
      }
    }

    if (t > 16.0 && bursts.length === 0 && (t < 17.2 || t > 20.8)) {
      var styles = ['willow', 'chrysanthemum', 'peony', 'strobe'];
      var b1 = createBurst(-7.5 * bounds.xScale, 9.6 + bounds.yLift, -8.5, styles[Math.floor(t) % 4], 0.96, Math.floor(t * 17));
      var b2 = createBurst(7.5 * bounds.xScale, 9.2 + bounds.yLift, -8.5, styles[(Math.floor(t) + 1) % 4], 0.92, Math.floor(t * 31));
      for (var k = 0; k < 18; k++) {
        stepBurst(b1, 1 / 30);
        if (k < 10) stepBurst(b2, 1 / 30);
      }
      bursts.push(b1, b2);
    }

    ambientNextT = Math.max(16.2, t + 1.2);
  }

  function updateFireworks(dt, t) {
    if (lastTimelineT < 0 || t < lastTimelineT - 0.05 || t - lastTimelineT > 0.45) {
      seedTimelineFireworksAt(t);
    }
    lastTimelineT = t;
    var bounds = getResponsiveFireworkBounds();
    var fl = getOverlookFlankLayout();

    for (var i = 0; i < CHOREOGRAPHY.length; i++) {
      var cue = CHOREOGRAPHY[i];
      if (!firedCues[cue.id] && t >= cue.t) {
        firedCues[cue.id] = true;
        var cx = cue.overlookFlank
          ? (cue.overlookFlank === 'center' ? 0 : cue.side * fl[cue.overlookFlank])
          : cue.x * bounds.xScale;
        var cy = cue.overlookFlank ? cue.y + fl.yLift : cue.y + bounds.yLift;
        var sc = cue.overlookFlank ? cue.scale * fl.scaleMult : cue.scale * lerp(0.82, 1.0, bounds.xScale);
        var launchX = cue.overlookFlank ? (cx === 0 ? 0 : cx * 0.76) : cx * 0.85;
        if (cue.withRocket) {
          spawnRocketTo(cx, cy, cue.z, cue.style, sc, cue.rocketDur || 0.72, launchX);
        } else {
          bursts.push(createBurst(cx, cy, cue.z, cue.style, sc, i + 777));
        }
      }
    }

    var allowAmbient = (t >= 16.0 && t < 17.3) || (t >= 20.9 && t < 23.0) || t >= 35.5;
    var beatNow = getBeat();
    var onPhraseHit = beatNow.barPhase < 0.18 || (beatNow.barPhase > 0.44 && beatNow.barPhase < 0.62) || beatNow.pulse > 0.42;
    if (allowAmbient && t >= ambientNextT && (onPhraseHit || t >= ambientNextT + 0.75)) {
      var idx = Math.floor(t * 3.1);
      var pool = ['willow', 'chrysanthemum', 'peony', 'heart', 'gold-chrys', 'strobe', 'aurora-streak'];
      if ((NOEL.state && NOEL.state.overlookMix || 0) > 0.5) {
        var band = idx % 2 === 0 ? fl.mid : fl.outer;
        var styleA = pool[idx % pool.length];
        var styleB = pool[(idx + 2) % pool.length];
        var ryA = 11.2 + ((idx * 19) % 24) * 0.10 + fl.yLift;
        var ryB = 11.4 + ((idx * 23) % 22) * 0.10 + fl.yLift;
        var rzA = -9.8 - ((idx * 11) % 16) * 0.08;
        var scA = (0.98 + (idx % 3) * 0.07) * fl.scaleMult;
        var lx = -band;
        var rxA = band;
        spawnRocketTo(lx, ryA, rzA, styleA, scA, 0.72, lx * 0.76);
        spawnRocketTo(rxA, ryB, rzA, styleB, scA, 0.74, rxA * 0.76);
        ambientNextT = t + 1.45 + (idx % 2) * 0.35;
      } else {
        var style = pool[idx % pool.length];
        var side = idx % 2 === 0 ? -1 : 1;
        var rx = side * (5.2 + ((idx * 37) % 50) * 0.11) * bounds.xScale;
        var ry = 8.4 + ((idx * 23) % 40) * 0.12 + bounds.yLift;
        var rz = -8.5 - ((idx * 13) % 30) * 0.1;
        spawnRocketTo(rx, ry, rz, style, (0.88 + ((idx % 4) * 0.08)) * lerp(0.84, 1.0, bounds.xScale), 0.78);
        ambientNextT = t + 1.55 + (idx % 3) * 0.45;
      }
    }

    for (var r = rockets.length - 1; r >= 0; r--) {
      var rk = rockets[r];
      rk.age += dt;
      var u = clamp(rk.age / rk.duration, 0, 1);
      var ease = 1 - Math.pow(1 - u, 2.2);
      var curX = lerp(rk.sx, rk.tx, ease) + 0.12 * Math.sin(u * Math.PI * 2);
      var curY = lerp(rk.sy, rk.ty, ease);
      var curZ = lerp(rk.sz, rk.tz, ease);
      rk.x = curX;
      rk.y = curY;
      rk.z = curZ;
      rk.trail.push({ x: curX, y: curY, z: curZ });
      if (rk.trail.length > 10) rk.trail.shift();

      if (u >= 1) {
        bursts.push(createBurst(rk.tx, rk.ty, rk.tz, rk.style, rk.scale));
        if (NOEL.audio && NOEL.audio.triggerChime) {
          NOEL.audio.triggerChime('firework');
        }
        rockets.splice(r, 1);
      }
    }

    for (var b = bursts.length - 1; b >= 0; b--) {
      stepBurst(bursts[b], dt);
      if (bursts[b].age >= bursts[b].lifetime) {
        bursts.splice(b, 1);
      }
    }
  }

  function renderFireworks() {
    if (rockets.length === 0 && bursts.length === 0) return;

    var bloom = NOEL.state && NOEL.state.custom ? NOEL.state.custom.bloomIntensity : 1.0;
    var bloomMult = clamp(0.75 + 0.25 * bloom, 0.45, 1.45);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (var r = 0; r < rockets.length; r++) {
      var rk = rockets[r];
      if (rk.trail.length >= 2) {
        for (var k = 0; k < rk.trail.length - 1; k++) {
          var p0 = project(rk.trail[k].x, rk.trail[k].y, rk.trail[k].z);
          var p1 = project(rk.trail[k + 1].x, rk.trail[k + 1].y, rk.trail[k + 1].z);
          if (!p0.visible || !p1.visible) continue;
          var frac = (k + 1) / rk.trail.length;
          ctx.strokeStyle = rgba(mixRgb(rk.col, [1, 1, 1], frac * 0.7), frac * 0.85 * bloomMult);
          ctx.lineWidth = Math.max(0.65, (0.8 + 1.8 * frac) * clamp(p1.scale / 36, 0.4, 1.3));
          ctx.beginPath();
          ctx.moveTo(p0.sx, p0.sy);
          ctx.lineTo(p1.sx, p1.sy);
          ctx.stroke();
        }
      }
      var hp = project(rk.x, rk.y, rk.z);
      if (hp.visible) {
        drawSprite(glowSpriteWarm, hp.sx, hp.sy, 8 * clamp(hp.scale / 36, 0.4, 1.4), 0.95 * bloomMult);
      }
    }

    for (var b = 0; b < bursts.length; b++) {
      var burst = bursts[b];
      var lifeU = clamp(burst.age / burst.lifetime, 0, 1);
      var fade = (1 - smoothstep(0.52, 1.0, lifeU)) * bloomMult;
      if (fade <= 0.01) continue;

      var isHeartBurst = burst.style === 'heart';
      var isMoonBurst = burst.style === 'moon';
      var isTreeBurst = burst.style === 'tree';
      var isShapedBurst = isHeartBurst || isMoonBurst;

      if (burst.age < 0.28) {
        var cp = project(burst.x, burst.y, burst.z);
        if (cp.visible) {
          var cSc = clamp(cp.scale / 36, 0.4, 1.4);
          if (isHeartBurst) {
            if (burst.age < 0.25) {
              drawSprite(glowSpriteRose, cp.sx, cp.sy, 18 * burst.scale * cSc, (1 - burst.age / 0.25) * 0.36 * bloomMult);
            }
          } else if (isMoonBurst) {
            drawSprite(glowSpriteWarm, cp.sx, cp.sy, 16 * burst.scale * cSc, (1 - burst.age / 0.28) * 0.32 * bloomMult);
          } else {
            var flashA = (1 - burst.age / 0.28) * 0.78 * bloomMult;
            drawSprite(glowSpriteWhite, cp.sx, cp.sy, 32 * burst.scale * cSc, flashA);
          }
        }
      }

      var isWillow = burst.style === 'willow';
      var isStreak = burst.style === 'aurora-streak';

      for (var i = 0; i < burst.particles.length; i++) {
        var pt = burst.particles[i];
        var pr = project(pt.x, pt.y, pt.z);
        if (!pr.visible) continue;

        var sc = clamp(pr.scale / 34, 0.35, 1.6);
        var strobeMul = 1.0;
        if ((burst.style === 'strobe' || isWillow || isStreak) && !(NOEL.state && NOEL.state.reducedMotion)) {
          var twSpeed = burst.style === 'strobe' ? 25 : 16;
          var floor = burst.style === 'strobe' ? 0.22 : 0.62;
          strobeMul = floor + (1 - floor) * Math.pow(0.5 + 0.5 * Math.sin(burst.age * twSpeed + pt.twinkleSeed), 2);
        }
        var pAlpha = fade * strobeMul * (typeof pt.alphaScale === 'number' ? pt.alphaScale : 1.0);
        if (pAlpha <= 0.015) continue;

        if (pt.trail.length >= 2) {
          var tLen = pt.trail.length;
          var prevP = project(pt.trail[0].x, pt.trail[0].y, pt.trail[0].z);
          for (var j = 1; j < tLen; j++) {
            var curP = project(pt.trail[j].x, pt.trail[j].y, pt.trail[j].z);
            if (prevP.visible && curP.visible) {
              var tf = j / tLen;
              var trailGain = isHeartBurst ? 0.36
                : isMoonBurst ? 0.40
                : isTreeBurst ? 0.46
                : isWillow ? 0.76
                : isStreak ? 0.68
                : 0.50;
              ctx.strokeStyle = rgba(pt.col, pAlpha * tf * trailGain);
              ctx.lineWidth = Math.max(0.55, pt.size * (isWillow ? 0.72 : isShapedBurst ? 0.68 : 0.85) * tf * sc);
              ctx.beginPath();
              ctx.moveTo(prevP.sx, prevP.sy);
              ctx.lineTo(curP.sx, curP.sy);
              ctx.stroke();
            }
            prevP = curP;
          }
          if (prevP.visible) {
            var headMix = isHeartBurst ? 0.24
              : isMoonBurst ? 0.26
              : isTreeBurst ? 0.24
              : 0.58;
            var headGain = isHeartBurst ? 0.56
              : isMoonBurst ? 0.60
              : isTreeBurst ? 0.64
              : 0.82;
            ctx.strokeStyle = rgba(mixRgb(pt.col, [1, 0.94, 0.96], headMix), pAlpha * headGain);
            ctx.lineWidth = Math.max(0.60, pt.size * (isWillow ? 0.78 : isShapedBurst ? 0.72 : 0.90) * sc);
            ctx.beginPath();
            ctx.moveTo(prevP.sx, prevP.sy);
            ctx.lineTo(pr.sx, pr.sy);
            ctx.stroke();
          }
        }

        var spr = isHeartBurst
          ? (pt.isChampagne ? glowSpriteWarm : glowSpriteRose)
          : isMoonBurst
            ? (i % 3 === 1 ? glowSpriteWhite : glowSpriteWarm)
            : (isWillow || burst.style === 'strobe' || burst.style === 'gold-chrys')
              ? glowSpriteWarm
              : (burst.style === 'chrysanthemum' || isTreeBurst || isStreak)
                ? glowSpriteCyan
                : glowSpriteWhite;
        var sprRad = isHeartBurst ? 2.35
          : isMoonBurst ? 2.45
          : isTreeBurst ? 2.25
          : 2.4;
        var sprGain = isHeartBurst ? 0.92
          : isMoonBurst ? 0.96
          : isTreeBurst ? 0.88
          : 0.94;
        drawSprite(spr, pr.sx, pr.sy, pt.size * sprRad * sc, pAlpha * sprGain);
      }
    }

    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // System 5B: Staggered "圣 诞 快 乐" Firework Launch Rockets & Burst Halos
  // ---------------------------------------------------------------------------
  function renderSkyTextLaunchFX(pal) {
    var st = NOEL.state;
    if (!st) return;
    var age = st.skyTextAge;
    var layouts = st.skyTextLayout;
    if (!isFiniteNum(age) || age < 0 || age >= 2.6 || !Array.isArray(layouts) || layouts.length === 0) {
      return;
    }

    var overMix = clamp(st.overlookMix || 0, 0, 1);
    var overScale = 1.0 + 0.30 * overMix;
    var overLiftY = 1.65 * overMix;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (var i = 0; i < layouts.length; i++) {
      var L = layouts[i];
      if (!L || !isFiniteNum(L.cx) || !isFiniteNum(L.cy) || !isFiniteNum(L.z)) continue;

      var lcx = L.cx * overScale;
      var lcy = L.cy + overLiftY;

      var launchStart = i * 0.26;
      var burstTime = 0.45 + i * 0.26;

      // 1. Rocket Ascent (age >= launchStart && age < burstTime)
      if (age >= launchStart && age < burstTime) {
        var p = clamp((age - launchStart) / Math.max(1e-4, burstTime - launchStart), 0, 1);
        var ease = 1 - Math.pow(1 - p, 2.2);

        var startX = lcx * 0.88;
        var startY = 1.8;
        var startZ = L.z - 1.2;

        var curX = lerp(startX, lcx, ease) + 0.22 * Math.sin(ease * Math.PI);
        var curY = lerp(startY, lcy, ease);
        var curZ = lerp(startZ, L.z, ease);

        var tailStartP = Math.max(0, p - 0.44);
        var tailSteps = 14;
        var tailPts = [];
        for (var ts = 0; ts <= tailSteps; ts++) {
          var u = lerp(tailStartP, p, ts / tailSteps);
          var eu = 1 - Math.pow(1 - u, 2.2);
          var tx = lerp(startX, lcx, eu) + 0.22 * Math.sin(eu * Math.PI);
          var ty = lerp(startY, lcy, eu);
          var tz = lerp(startZ, L.z, eu);
          var tp = project(tx, ty, tz);
          if (tp.visible) tailPts.push({ sx: tp.sx, sy: tp.sy, scale: tp.scale, frac: ts / tailSteps });
        }

        if (tailPts.length >= 2) {
          var t0 = tailPts[0];
          var tLast = tailPts[tailPts.length - 1];
          var tGrad = safeLinearGradient(ctx, t0.sx, t0.sy, tLast.sx, tLast.sy);
          if (tGrad) {
            tGrad.addColorStop(0.0, rgba(pal.ribbonA, 0));
            tGrad.addColorStop(0.45, rgba(pal.garland, 0.58));
            tGrad.addColorStop(1.0, rgba([1, 1, 1], 0.96));
            ctx.strokeStyle = tGrad;
          } else {
            ctx.strokeStyle = rgba(pal.garland, 0.68);
          }
          ctx.lineCap = 'round';
          for (var s = 0; s < tailPts.length - 1; s++) {
            var a0 = tailPts[s];
            var a1 = tailPts[s + 1];
            ctx.lineWidth = Math.max(0.8, (0.9 + 2.6 * a1.frac) * clamp(a1.scale / 36, 0.4, 1.4));
            ctx.beginPath();
            ctx.moveTo(a0.sx, a0.sy);
            ctx.lineTo(a1.sx, a1.sy);
            ctx.stroke();
          }

          // Shedding sparks trailing behind ascending rocket
          for (var sp = 0; sp < 5; sp++) {
            var sf = 0.25 + sp * 0.16;
            var sIdx = Math.min(tailPts.length - 1, Math.floor(sf * (tailPts.length - 1)));
            var spPt = tailPts[sIdx];
            var jx = Math.sin(age * 45 + i * 7 + sp * 3.1) * 5.0 * (1 - sf);
            var jy = Math.cos(age * 38 + i * 5 + sp * 2.7) * 5.0 * (1 - sf);
            drawSprite(glowSpriteWarm, spPt.sx + jx, spPt.sy + jy, 3.8 * clamp(spPt.scale / 36, 0.4, 1.3), 0.72 * sf);
          }
        }

        var headP = project(curX, curY, curZ);
        if (headP.visible) {
          var hSc = clamp(headP.scale / 36, 0.45, 1.5);
          drawSprite(glowSpriteWarm, headP.sx, headP.sy, 11 * hSc, 0.96);
          drawAnamorphicStar(headP.sx, headP.sy, 44 * hSc, 22 * hSc, 6.8 * hSc, pal.garland, 0.98);
        }
      }

      // 2. Detonation Halo & Sparkle Shockwave (age >= burstTime && age < burstTime + 0.95)
      if (age >= burstTime && age < burstTime + 0.95) {
        var bp = clamp((age - burstTime) / 0.95, 0, 1);
        var fade = 1 - quintic(bp);
        var cProj = project(lcx, lcy, L.z);

        if (cProj.visible && fade > 0.01) {
          var cSc = clamp(cProj.scale / 36, 0.45, 1.5);
          var flashDecay = Math.exp(-bp * 5.2);

          // Expanding starburst bloom flash
          var haloR = Math.max(4, (22 + 95 * quintic(Math.min(1, bp * 1.4))) * cSc);
          var hGrad = safeRadialGradient(ctx, cProj.sx, cProj.sy, 0, cProj.sx, cProj.sy, haloR);
          if (hGrad) {
            hGrad.addColorStop(0.0, rgba([1, 1, 1], 0.72 * flashDecay));
            hGrad.addColorStop(0.32, rgba(pal.garland, 0.42 * fade));
            hGrad.addColorStop(0.70, rgba(pal.ribbonA, 0.16 * fade));
            hGrad.addColorStop(1.0, rgba(pal.treeOuter, 0));
            ctx.fillStyle = hGrad;
            ctx.beginPath();
            ctx.arc(cProj.sx, cProj.sy, haloR, 0, Math.PI * 2);
            ctx.fill();
          }

          if (flashDecay > 0.03) {
            drawAnamorphicStar(
              cProj.sx,
              cProj.sy,
              115 * cSc * (0.65 + 0.65 * bp),
              56 * cSc * (0.65 + 0.65 * bp),
              14 * cSc,
              pal.garland,
              flashDecay * 1.15
            );
          }

          // Delicate expanding dotted firework shockwave ring
          var ringR = (0.35 + quintic(Math.min(1, bp * 1.15)) * 2.45) * overScale;
          var dots = 28;
          for (var d = 0; d < dots; d++) {
            var dAng = (d / dots) * Math.PI * 2 + i * 0.4;
            var dp = project(lcx + Math.cos(dAng) * ringR, lcy + Math.sin(dAng) * ringR, L.z);
            if (!dp.visible) continue;
            var dTw = 0.6 + 0.4 * Math.sin(bp * 16 + d * 1.7);
            var dSpr = d % 2 === 0 ? glowSpriteWarm : glowSpriteCyan;
            drawSprite(dSpr, dp.sx, dp.sy, (3.2 - 1.4 * bp) * clamp(dp.scale / 36, 0.4, 1.3), fade * dTw * 0.88);
          }
        }
      }
    }

    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // System 6: Interactive Cursor Frost Stardust Trail
  // ---------------------------------------------------------------------------
  function updateCursorTrail(dt) {
    var ptr = NOEL.state && NOEL.state.pointer;
    if (ptr && ptr.active && isFiniteNum(ptr.x) && isFiniteNum(ptr.y)) {
      var px = ptr.x * width;
      var py = ptr.y * height;
      if (prevPointerX !== null) {
        var dist = Math.hypot(px - prevPointerX, py - prevPointerY);
        cursorEmitAccum += dist;
        if (cursorEmitAccum > 7 && cursorSparks.length < 90) {
          cursorEmitAccum = 0;
          var pal = getPalette();
          var count = NOEL.state.reducedMotion ? 1 : 2;
          for (var i = 0; i < count; i++) {
            var ang = Math.random() * Math.PI * 2;
            var spd = 12 + Math.random() * 26;
            cursorSparks.push({
              x: px + (Math.random() - 0.5) * 6,
              y: py + (Math.random() - 0.5) * 6,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd + 14,
              age: 0,
              life: 0.45 + Math.random() * 0.4,
              size: 2.5 + Math.random() * 3.5,
              col: Math.random() > 0.45 ? pal.ribbonA : pal.garland
            });
          }
        }
      }
      prevPointerX = px;
      prevPointerY = py;
    } else {
      prevPointerX = null;
      prevPointerY = null;
    }

    for (var s = cursorSparks.length - 1; s >= 0; s--) {
      var sp = cursorSparks[s];
      sp.age += dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vx *= 0.94;
      sp.vy *= 0.94;
      if (sp.age >= sp.life) {
        cursorSparks.splice(s, 1);
      }
    }
  }

  function renderCursorTrail() {
    if (cursorSparks.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < cursorSparks.length; i++) {
      var sp = cursorSparks[i];
      var u = sp.age / sp.life;
      var a = (1 - u) * (1 - u) * 0.85;
      drawSprite(glowSpriteCyan, sp.x, sp.y, sp.size * (1.2 - 0.5 * u), a);
      ctx.fillStyle = rgba(sp.col, a * 0.9);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, Math.max(0.6, sp.size * 0.25 * (1 - u)), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Public Module Lifecycle & API
  // ---------------------------------------------------------------------------
  function launchFireworkAt(sx, sy, style) {
    if (!isFiniteNum(sx) || !isFiniteNum(sy)) return;
    var cam = NOEL.camera;
    var dist = cam && isFiniteNum(cam.distance) ? cam.distance + 8 : 28;
    var world = screenToWorldAtDist(sx, sy, dist);
    var defaultStyles = ['willow', 'chrysanthemum', 'peony', 'strobe'];
    var chosen = style || defaultStyles[Math.floor(Math.random() * defaultStyles.length)];
    spawnRocketTo(world.x, world.y, world.z, chosen, 1.0, 0.55);
  }

  function launchSalvo(type) {
    var t = NOEL.timeline ? NOEL.timeline.time : 12;
    var bounds = getResponsiveFireworkBounds();
    var scMult = lerp(0.84, 1.0, bounds.xScale);
    if (type === 'shapes') {
      spawnRocketTo(-7.8 * bounds.xScale, 11.4 + bounds.yLift, -9.2, 'heart', 1.08 * scMult, 0.65);
      spawnRocketTo(-4.0 * bounds.xScale, 12.6 + bounds.yLift, -10.0, 'willow', 1.08 * scMult, 0.70);
      spawnRocketTo(0.0, 13.0 + bounds.yLift, -10.2, 'aurora-streak', 1.10 * scMult, 0.72);
      spawnRocketTo(4.0 * bounds.xScale, 12.6 + bounds.yLift, -10.0, 'willow', 1.08 * scMult, 0.70);
      spawnRocketTo(7.8 * bounds.xScale, 11.4 + bounds.yLift, -9.2, 'moon', 1.04 * scMult, 0.66);
      spawnRocketTo(0.0, 10.6 + bounds.yLift, -9.4, 'tree', 1.08 * scMult, 0.78);
    } else {
      spawnRocketTo(-8.8 * bounds.xScale, 9.6 + bounds.yLift, -7.2, 'willow', 1.14 * scMult, 0.62);
      spawnRocketTo(-5.2 * bounds.xScale, 11.6 + bounds.yLift, -8.5, 'chrysanthemum', 1.04 * scMult, 0.68);
      spawnRocketTo(-2.4 * bounds.xScale, 12.6 + bounds.yLift, -9.5, 'peony', 1.02 * scMult, 0.72);
      spawnRocketTo(2.4 * bounds.xScale, 12.6 + bounds.yLift, -9.5, 'chrysanthemum', 1.02 * scMult, 0.72);
      spawnRocketTo(5.2 * bounds.xScale, 11.6 + bounds.yLift, -8.5, 'peony', 1.04 * scMult, 0.68);
      spawnRocketTo(8.8 * bounds.xScale, 9.6 + bounds.yLift, -7.2, 'willow', 1.14 * scMult, 0.62);
      spawnRocketTo(0.0, 13.4 + bounds.yLift, -10.2, 'strobe', 0.96 * scMult, 0.78);
    }
  }

  function init(targetCanvas) {
    canvas = targetCanvas || document.getElementById('fx-canvas');
    if (!canvas) return;
    ctx = canvas.getContext('2d');
    ensureGlowSprites();
    buildDeterministicData();

    if (NOEL.state) {
      resize(
        NOEL.state.width || canvas.clientWidth || 1280,
        NOEL.state.height || canvas.clientHeight || 720,
        NOEL.state.dpr || 1
      );
    }

    if (NOEL.events && NOEL.events.on) {
      NOEL.events.on('replay', function () {
        rockets = [];
        bursts = [];
        firedCues = {};
        lastTimelineT = -1;
        ambientNextT = 16.2;
        manualOverlookShow.active = false;
      });
      NOEL.events.on('view-change', function (mode) {
        if (mode === 'overlook') {
          manualOverlookShow = { active: true, waitElapsed: 0, showT: 0, fired: {}, skyTextFired: false };
        } else {
          manualOverlookShow.active = false;
        }
      });
      NOEL.events.on('firework-click', function (payload) {
        if (!payload) return;
        launchFireworkAt(payload.sx, payload.sy, payload.style);
      });
      NOEL.events.on('firework-salvo', function (payload) {
        launchSalvo(payload && payload.type ? payload.type : 'grand');
      });
    }
  }

  function resize(w, h, newDpr) {
    width = Math.max(1, isFiniteNum(w) ? w : 1280);
    height = Math.max(1, isFiniteNum(h) ? h : 720);
    dpr = isFiniteNum(newDpr) && newDpr > 0 ? clamp(newDpr, 0.5, 3.0) : 1;
    if (canvas) {
      var targetW = Math.round(width * dpr);
      var targetH = Math.round(height * dpr);
      if (canvas.width !== targetW) canvas.width = targetW;
      if (canvas.height !== targetH) canvas.height = targetH;
    }
  }

  var currentTime = 0;

  function update(dt, t) {
    var safeDt = clamp(isFiniteNum(dt) ? dt : 0.016, 0.001, 0.05);
    localAmbientTime += safeDt;
    currentTime = isFiniteNum(t) ? t : (NOEL.timeline && isFiniteNum(NOEL.timeline.time) ? NOEL.timeline.time : currentTime + safeDt);

    var isStarted = !(NOEL.state && NOEL.state.started === false);
    if (isStarted) {
      updateFireworks(safeDt, currentTime);
      if (manualOverlookShow.active && NOEL.state && NOEL.state.viewMode === 'overlook') {
        manualOverlookShow.waitElapsed += safeDt;
        if ((NOEL.state.overlookMix || 0) >= 0.88 || manualOverlookShow.waitElapsed >= 1.0) {
          manualOverlookShow.showT += safeDt;
          var mT = manualOverlookShow.showT;
          var mFired = manualOverlookShow.fired;
          var fl = getOverlookFlankLayout();
          var launchFlank = function (side, bandKey, y, z, style, scale, dur) {
            var cx = bandKey === 'center' ? 0 : side * fl[bandKey];
            spawnRocketTo(cx, y + fl.yLift, z, style, scale * fl.scaleMult, dur, cx === 0 ? 0 : cx * 0.76);
          };

          if (!mFired.w0 && mT >= 0.0) {
            mFired.w0 = true;
            launchFlank(-1, 'mid',    12.6, -9.5,  'willow',        1.16, 0.68);
            launchFlank( 1, 'mid',    12.6, -9.5,  'willow',        1.16, 0.68);
            launchFlank(-1, 'inner',  11.4, -9.0,  'chrysanthemum', 1.06, 0.62);
            launchFlank( 1, 'inner',  11.4, -9.0,  'silver-chrys',  1.06, 0.62);
            launchFlank( 0, 'center', 14.0, -10.2, 'heart',         1.18, 0.66);
          }
          if (!mFired.w1 && mT >= 1.15) {
            mFired.w1 = true;
            launchFlank(-1, 'outer',  12.2, -10.5, 'gold-chrys',    1.14, 0.72);
            launchFlank( 1, 'outer',  12.2, -10.5, 'gold-chrys',    1.14, 0.72);
            launchFlank(-1, 'mid',    10.8, -9.2,  'peony',         1.06, 0.62);
            launchFlank( 1, 'mid',    10.8, -9.2,  'peony',         1.06, 0.62);
          }
          if (!mFired.w2 && mT >= 2.30) {
            mFired.w2 = true;
            launchFlank(-1, 'inner',  14.4, -11.0, 'aurora-streak', 1.12, 0.70);
            launchFlank( 1, 'inner',  14.4, -11.0, 'aurora-streak', 1.12, 0.70);
            launchFlank(-1, 'inner',  13.6, -10.2, 'heart',         1.14, 0.64);
            launchFlank( 1, 'inner',  13.6, -10.2, 'heart',         1.14, 0.64);
            launchFlank(-1, 'outer',  11.6, -10.0, 'strobe',        1.08, 0.64);
            launchFlank( 1, 'outer',  11.6, -10.0, 'strobe',        1.08, 0.64);
          }
          if (!mFired.w3 && mT >= 3.45) {
            mFired.w3 = true;
            launchFlank(-1, 'outer',  13.0, -10.2, 'willow',        1.18, 0.72);
            launchFlank( 1, 'outer',  13.0, -10.2, 'willow',        1.18, 0.72);
            launchFlank(-1, 'mid',    11.6, -9.5,  'chrysanthemum', 1.10, 0.64);
            launchFlank( 1, 'mid',    11.6, -9.5,  'gold-chrys',    1.10, 0.64);
          }
          if (!mFired.w4 && mT >= 4.55) {
            mFired.w4 = true;
            launchFlank(-1, 'outer',  13.4, -10.5, 'willow',        1.22, 0.74);
            launchFlank( 1, 'outer',  13.4, -10.5, 'willow',        1.22, 0.74);
            launchFlank(-1, 'mid',    12.0, -9.8,  'peony',         1.12, 0.66);
            launchFlank( 1, 'mid',    12.0, -9.8,  'gold-chrys',    1.12, 0.66);
            launchFlank(-1, 'inner',  14.2, -11.0, 'silver-chrys',  1.08, 0.64);
            launchFlank( 1, 'inner',  14.2, -11.0, 'strobe',        1.08, 0.64);
            launchFlank( 0, 'center', 14.4, -10.6, 'heart',         1.24, 0.66);
          }
          if (!manualOverlookShow.skyTextFired && mT >= 5.5) {
            manualOverlookShow.skyTextFired = true;
            manualOverlookShow.active = false;
            NOEL.state.skyTextTriggerCount = (NOEL.state.skyTextTriggerCount || 0) + 1;
            NOEL.state.skyTextLastTriggerTime = currentTime;
            if (NOEL.events && NOEL.events.emit) {
              NOEL.events.emit('sky-text', {
                text: (NOEL.state.custom && NOEL.state.custom.skyText) || '圣诞快乐',
                source: 'overlook-show'
              });
            }
          }
        }
      }
    }
    updateCursorTrail(safeDt);
  }

  function render() {
    if (!ctx || !canvas) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, width, height);

    var pal = getPalette();

    // Waiting start screen: serene pulsing diamond star on the ice + broken reflections (intro_001)
    if (NOEL.state && NOEL.state.started === false) {
      var ambT = isFiniteNum(NOEL.state.ambientTime) ? NOEL.state.ambientTime : localAmbientTime;
      renderWaitingStar(ambT, pal);
      renderCursorTrail();
      return;
    }

    var t = NOEL.timeline && isFiniteNum(NOEL.timeline.time) ? NOEL.timeline.time : currentTime;

    renderIceBasePool(t, pal);
    renderFireworks();
    renderSkyTextLaunchFX(pal);
    renderOpeningFlight(t, pal);
    renderAct3To5(t, pal);
    renderTreeRibbons(t, pal);
    renderGoldenGarlands(t, pal);
    renderGlassBaubles(t, pal);
    renderStarTopperAndLaunch(t, pal);
    renderCursorTrail();
  }

  NOEL.fxCanvas = {
    init: init,
    resize: resize,
    update: update,
    render: render,
    launchFireworkAt: launchFireworkAt,
    launchSalvo: launchSalvo
  };
})();
