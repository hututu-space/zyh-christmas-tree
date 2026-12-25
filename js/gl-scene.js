/**
 * js/gl-scene.js — 2K Ultra-HD WebGL2 HDR Renderer & 56,000-Particle GPU Morph Engine
 * Pipeline 1: Atmospheric Arctic Sky, Aurora Curtains, Hazy Pine Forest & Glossy Ice Mirror
 * Pipeline 2: 56,000 Ultra-Fine Crystalline Particles (Pine Needles, Angel Wings, Starry Sea, Calligraphy)
 * Pipeline 3: HDR RGBA16F Offscreen FBO -> Dual-Scale Separable Gaussian Bloom -> ACES Filmic Tone Map
 * Registers window.NOEL.glScene
 */
(function (global) {
  'use strict';

  var NOEL = global.NOEL = global.NOEL || {};

  // Particle partition (Total = 56,000)
  var POOL_A_COUNT = 34000; // Main morphing stardust & crystalline pine tree
  var POOL_B_COUNT = 14000; // Starry ocean / frozen snowfield ground
  var POOL_C_COUNT = 5600;  // Sky firework particle calligraphy (圣 诞 快 乐)
  var POOL_D_COUNT = 2400;  // Multi-depth 3D drifting winter snow & bokeh motes
  var TOTAL_PARTICLES = POOL_A_COUNT + POOL_B_COUNT + POOL_C_COUNT + POOL_D_COUNT;

  var POOL_A_OFFSET = 0;
  var POOL_B_OFFSET = POOL_A_OFFSET + POOL_A_COUNT;
  var POOL_C_OFFSET = POOL_B_OFFSET + POOL_B_COUNT;
  var POOL_D_OFFSET = POOL_C_OFFSET + POOL_C_COUNT;

  function createRng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function smoothstep(edge0, edge1, x) {
    var t = clamp((x - edge0) / (edge1 - edge0 || 1e-6), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function treeRadiusAt(u) {
    if (NOEL.math && typeof NOEL.math.treeRadiusAt === 'function') {
      return NOEL.math.treeRadiusAt(u);
    }
    var uc = clamp(u, 0, 1);
    return Math.max(0, 4.65 * Math.pow(1 - uc, 0.94) * (1 + 0.08 * Math.sin(uc * Math.PI * 10)));
  }

  function invertMat4(out, m) {
    var m00 = m[0],  m01 = m[1],  m02 = m[2],  m03 = m[3];
    var m10 = m[4],  m11 = m[5],  m12 = m[6],  m13 = m[7];
    var m20 = m[8],  m21 = m[9],  m22 = m[10], m23 = m[11];
    var m30 = m[12], m31 = m[13], m32 = m[14], m33 = m[15];

    var b00 = m00 * m11 - m01 * m10;
    var b01 = m00 * m12 - m02 * m10;
    var b02 = m00 * m13 - m03 * m10;
    var b03 = m01 * m12 - m02 * m11;
    var b04 = m01 * m13 - m03 * m11;
    var b05 = m02 * m13 - m03 * m12;
    var b06 = m20 * m31 - m21 * m30;
    var b07 = m20 * m32 - m22 * m30;
    var b08 = m20 * m33 - m23 * m30;
    var b09 = m21 * m32 - m22 * m31;
    var b10 = m21 * m33 - m23 * m31;
    var b11 = m22 * m33 - m23 * m32;

    var det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (Math.abs(det) < 1e-10) {
      out.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
      return false;
    }
    var invDet = 1.0 / det;

    out[0]  = (m11 * b11 - m12 * b10 + m13 * b09) * invDet;
    out[1]  = (m02 * b10 - m01 * b11 - m03 * b09) * invDet;
    out[2]  = (m31 * b05 - m32 * b04 + m33 * b03) * invDet;
    out[3]  = (m22 * b04 - m21 * b05 - m23 * b03) * invDet;
    out[4]  = (m12 * b08 - m10 * b11 - m13 * b07) * invDet;
    out[5]  = (m00 * b11 - m02 * b08 + m03 * b07) * invDet;
    out[6]  = (m32 * b02 - m30 * b05 - m33 * b01) * invDet;
    out[7]  = (m20 * b05 - m22 * b02 + m23 * b01) * invDet;
    out[8]  = (m10 * b10 - m11 * b08 + m13 * b06) * invDet;
    out[9]  = (m01 * b08 - m00 * b10 - m03 * b06) * invDet;
    out[10] = (m30 * b04 - m31 * b02 + m33 * b00) * invDet;
    out[11] = (m21 * b02 - m20 * b04 - m23 * b00) * invDet;
    out[12] = (m11 * b07 - m10 * b09 - m12 * b06) * invDet;
    out[13] = (m00 * b09 - m01 * b07 + m02 * b06) * invDet;
    out[14] = (m31 * b01 - m30 * b03 - m32 * b00) * invDet;
    out[15] = (m20 * b03 - m21 * b01 + m22 * b00) * invDet;
    return true;
  }

  // =========================================================================
  // SHADERS (WebGL2 GLSL ES 3.00)
  // =========================================================================

  var FULLSCREEN_VERT_SRC = `#version 300 es
precision highp float;

out vec2 vUv;
out vec2 vNdc;

void main() {
  vec2 pos = vec2(
    float((gl_VertexID & 1) << 2) - 1.0,
    float((gl_VertexID & 2) << 1) - 1.0
  );
  vNdc = pos;
  vUv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

  var ENV_FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
in vec2 vNdc;

uniform vec2 uResolution;
uniform float uTime;
uniform mat4 uInvViewProj;
uniform vec3 uCamEye;
uniform float uHorizonY;
uniform float uCameraYaw;
uniform float uCameraPitch;
uniform float uOverlookMix;
uniform float uAuroraIntensity;
uniform float uTreeGlow;
uniform float uBeaconGlow;
uniform float uBloomIntensity;
uniform float uBeatPulse;
uniform float uBassEnergy;
uniform float uTrebleSparkle;

uniform vec3 uSkyTop;
uniform vec3 uSkyMid;
uniform vec3 uSkyHorizon;
uniform vec3 uIceBase;
uniform vec3 uAuroraA;
uniform vec3 uAuroraB;
uniform vec3 uAuroraC;
uniform vec3 uTreeMid;

out vec4 fragColor;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm3(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += a * noise2(p);
    p = rot * p * 2.07 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}

// Soft dreamy rounded conifer skyline shrouded in winter fog (intro_001..042)
float pineProfile(float ang, float freq, float seedOffset, float baseScale) {
  float x = ang * freq;
  float id = floor(x);
  float f = fract(x);
  float maxH = 0.0;

  for (int k = -1; k <= 1; k++) {
    float cell = id + float(k);
    vec2 rnd = hash22(vec2(cell, seedOffset));
    if (rnd.x < 0.12) continue;

    float center = float(k) + 0.5 + (rnd.y - 0.5) * 0.45;
    float h = baseScale * (0.42 + 0.62 * pow(rnd.x, 1.2));
    float w = 0.48 + 0.28 * rnd.y;
    float dx = abs(f - center) / w;
    if (dx < 1.0) {
      // Dreamy rounded conifer silhouette with subtle soft bough shoulders
      float cone = 1.0 - pow(dx, 1.15);
      float tier = 0.93 + 0.07 * sin(dx * 11.0 + rnd.x * 10.0);
      maxH = max(maxH, h * cone * tier);
    }
  }
  return maxH;
}

// Lush Aurora Borealis curtains arching across the upper-mid sky behind tree & forest
vec3 sampleAurora(float az, float elev, float time, float raySharpness) {
  if (elev < -0.05) return vec3(0.0);

  float wave1 = sin(az * 2.3 + time * 0.10) * 0.055
              + cos(az * 4.5 - time * 0.065) * 0.026
              + (fbm3(vec2(az * 1.7 + time * 0.035, 1.3)) - 0.5) * 0.052;

  float wave2 = cos(az * 1.9 - time * 0.085 + 1.2) * 0.062
              + sin(az * 3.8 + time * 0.11) * 0.024
              + (fbm3(vec2(az * 2.0 - time * 0.03, 5.7)) - 0.5) * 0.048;

  // Positioned cleanly behind tree upper boughs & forest tops (frame_001..frame_023)
  float bandEl1 = 0.12 + wave1 + uOverlookMix * 0.03;
  float bandEl2 = 0.21 + wave2 + uOverlookMix * 0.04;

  // Crisp fine vertical curtain filaments stretched vertically
  float rayNoise1 = fbm3(vec2(az * 24.0 + time * 0.14, elev * 1.35 - time * 0.035));
  float rayNoise2 = fbm3(vec2(az * 36.0 - time * 0.11 + 7.2, elev * 1.15 + time * 0.025));
  float fineRays = smoothstep(0.30, 0.84, rayNoise1) * 0.68 + smoothstep(0.36, 0.88, rayNoise2) * 0.52;
  fineRays = mix(0.55, fineRays, raySharpness);

  float d1 = elev - bandEl1;
  float curtain1 = smoothstep(-0.042, 0.014, d1) * exp(-max(0.0, d1) * 7.8);

  float d2 = elev - bandEl2;
  float curtain2 = smoothstep(-0.050, 0.018, d2) * exp(-max(0.0, d2) * 6.5);

  float patch1 = smoothstep(0.20, 0.80, noise2(vec2(az * 2.6 + time * 0.045, 2.1)));
  float patch2 = smoothstep(0.24, 0.82, noise2(vec2(az * 2.2 - time * 0.038, 8.4)));

  float i1 = curtain1 * (0.38 + 0.88 * fineRays) * (0.45 + 0.72 * patch1);
  float i2 = curtain2 * (0.32 + 0.82 * fineRays) * (0.42 + 0.72 * patch2);

  vec3 col1 = mix(uAuroraA, uAuroraB, smoothstep(0.0, 0.11, max(0.0, d1)));
  col1 = mix(col1, uAuroraC, smoothstep(0.07, 0.22, max(0.0, d1)));

  vec3 col2 = mix(uAuroraB, uAuroraC, smoothstep(0.0, 0.13, max(0.0, d2)));
  col2 = mix(uAuroraA * 0.55 + col2 * 0.45, col2, 0.65);

  vec3 aurora = col1 * i1 * 0.72 + col2 * i2 * 0.50;

  float elevMask = smoothstep(-0.03, 0.08, elev) * (1.0 - smoothstep(0.50, 0.80, elev));
  float auroraBeat = 1.0 + uBassEnergy * 0.22 + uBeatPulse * 0.12;
  return aurora * elevMask * uAuroraIntensity * auroraBeat;
}

vec3 sampleStarfield(vec2 skyCoord, float time) {
  vec3 stars = vec3(0.0);
  for (int oct = 0; oct < 3; oct++) {
    float scale = (oct == 0) ? 64.0 : ((oct == 1) ? 118.0 : 196.0);
    vec2 gv = skyCoord * scale;
    vec2 id = floor(gv);
    vec2 f = fract(gv) - 0.5;
    vec2 rnd = hash22(id + float(oct) * 41.7);
    float prob = (oct == 0) ? 0.912 : ((oct == 1) ? 0.938 : 0.960);

    if (rnd.x > prob) {
      vec2 offset = (rnd - 0.5) * 0.62;
      float d = length(f - offset);
      float rad = (oct == 0) ? 0.085 : 0.068;
      float core = smoothstep(rad, 0.0, d);
      core = pow(core, 2.4);

      float twinkle = 0.60 + 0.40 * sin(time * (1.4 + rnd.y * 3.6) + rnd.x * 62.8);
      vec3 tint = mix(vec3(0.76, 0.89, 1.0), vec3(1.0, 0.96, 0.88), fract(rnd.y * 13.7));
      float bright = (oct == 0) ? 0.92 : ((oct == 1) ? 0.62 : 0.38);
      stars += tint * core * twinkle * bright;
    }
  }
  return stars;
}

void main() {
  vec4 worldFar = uInvViewProj * vec4(vNdc, 1.0, 1.0);
  worldFar.xyz /= max(abs(worldFar.w), 1e-5) * sign(worldFar.w + 1e-9);
  vec3 rd = normalize(worldFar.xyz - uCamEye);

  float az = atan(rd.x, -rd.z);
  float elev = asin(clamp(rd.y, -1.0, 1.0));

  // Deep Arctic Sky Gradient
  float skyFactor = clamp(elev * 1.7 + 0.14, 0.0, 1.0);
  vec3 skyCol = mix(uSkyHorizon, uSkyMid, smoothstep(0.0, 0.35, skyFactor));
  skyCol = mix(skyCol, uSkyTop, smoothstep(0.28, 0.92, skyFactor));

  vec2 starCoord = vec2(az * 0.6366, elev);
  vec3 stars = sampleStarfield(starCoord, uTime) * smoothstep(0.0, 0.20, elev);
  vec3 aurora = sampleAurora(az, elev, uTime, 1.0);

  vec3 color = skyCol + stars + aurora;

  float eyeR = length(uCamEye.xz);
  float forestNearR = max(46.0, eyeR + 12.0);

  bool hitsGround = (rd.y < -0.0015 && uCamEye.y > 0.01);
  float groundT = hitsGround ? (-uCamEye.y / rd.y) : 1e6;
  vec2 hitXZ = uCamEye.xz + rd.xz * groundT;
  float hitR = length(hitXZ);

  vec2 dirXZ = rd.xz;
  float lenXZ = length(dirXZ);
  vec2 dXZ = (lenXZ > 1e-5) ? (dirXZ / lenXZ) : vec2(0.0, -1.0);
  float bRing = dot(uCamEye.xz, dXZ);
  float cRing = dot(uCamEye.xz, uCamEye.xz) - forestNearR * forestNearR;
  float distToForest = -bRing + sqrt(max(0.0, bRing * bRing - cRing));

  float forestGroundEl = -atan(max(uCamEye.y, 0.1), max(distToForest, 1.0));
  float mistCenterEl = forestGroundEl;

  // Soft dreamy conifer forest silhouettes shrouded in winter fog (intro_001..042)
  float farTreeH  = pineProfile(az + 0.13 + uCameraYaw * 0.03, 22.0, 11.0, 0.056);
  float nearTreeH = pineProfile(az - 0.07 + uCameraYaw * 0.05, 15.5, 37.0, 0.070);

  // Soft distance haze feathering so trees look misty and serene
  float farMask  = smoothstep(mistCenterEl + farTreeH + 0.018, mistCenterEl + farTreeH - 0.013, elev)
                 * smoothstep(mistCenterEl - 0.03, mistCenterEl + 0.008, elev);
  float nearMask = smoothstep(mistCenterEl + nearTreeH + 0.015, mistCenterEl + nearTreeH - 0.012, elev)
                 * smoothstep(mistCenterEl - 0.025, mistCenterEl + 0.008, elev);

  vec3 farForestCol  = mix(uSkyTop * 0.72, uSkyHorizon * 0.64, 0.56) + aurora * 0.18;
  vec3 nearForestCol = mix(uSkyTop * 0.48, uSkyMid * 0.56, 0.42) + aurora * 0.10;

  color = mix(color, farForestCol, farMask * 0.72);
  color = mix(color, nearForestCol, nearMask * 0.80);

  // Silky luminous blue winter mist band hugging the pine forest
  float mistBand = exp(-pow((elev - (mistCenterEl + 0.020)) / 0.058, 2.0));
  vec3 mistCol = uSkyHorizon * 1.16 + uAuroraB * 0.16 + uAuroraA * 0.06;
  color = mix(color, mistCol, clamp(mistBand * 0.52, 0.0, 0.60));

  // Glossy Dark Midnight-Ice Mirror Lake Foreground (Zero zebra scanlines!)
  if (hitsGround && hitR < forestNearR + 6.0) {
    float edgeFade = smoothstep(forestNearR + 6.0, forestNearR - 9.0, hitR);

    // Very soft low-frequency organic frost sheen (no repetitive sine stripes)
    float frostSheen = fbm3(hitXZ * 0.14 + vec2(0.0, uTime * 0.015));
    float microPerturb = (frostSheen - 0.5) * 0.025;

    vec3 iceNormal = normalize(vec3(microPerturb * 0.5, 1.0, microPerturb));
    vec3 reflDir = reflect(rd, iceNormal);
    float reflAz = atan(reflDir.x, -reflDir.z);
    float reflEl = max(0.02, asin(clamp(reflDir.y, -1.0, 1.0)));

    // Soft blurred vertical aurora reflection in the glossy dark ice
    vec3 reflAurora = sampleAurora(reflAz, reflEl, uTime, 0.35) * 0.32;

    // Deep glossy midnight-ice base (darker toward foreground, matching frame_001/012)
    float fgDepth = smoothstep(32.0, 4.0, hitR);
    vec3 iceCol = mix(uIceBase * 0.85, uIceBase * 0.48, fgDepth);
    iceCol += reflAurora * (0.45 + 0.55 * frostSheen);

    // Delicate sparse horizontal ice-glint streaks ONLY near bottom foreground edge
    float bottomEdge = smoothstep(0.24, 0.02, vUv.y);
    float glintNoise = fbm3(vec2(hitXZ.x * 0.22, hitXZ.y * 2.8));
    float iceGlint = smoothstep(0.68, 0.88, glintNoise) * bottomEdge * exp(-abs(hitXZ.x) * 0.06);
    iceCol += mix(uTreeMid, uAuroraA, 0.35) * iceGlint * 0.16;

    // Soft central tree / beacon light reflection pool on ice at (0, 0)
    float d2 = dot(hitXZ, hitXZ);
    float centerGlow = exp(-d2 * 0.11) * (0.26 * uBeaconGlow + 0.46 * uTreeGlow);
    float widePool   = exp(-d2 * 0.018) * (0.11 * uTreeGlow + 0.07 * uBeaconGlow);
    // Subtle vertical reflection streak directly below beacon/tree center
    float axisRefl = exp(-hitXZ.x * hitXZ.x * 0.95) * smoothstep(0.0, 6.0, hitXZ.y) * exp(-hitXZ.y * 0.11) * (0.14 * uBeaconGlow + 0.10 * uTreeGlow);
    float iceBeat = 1.0 + uBassEnergy * 0.25;
    iceCol += mix(uTreeMid, vec3(0.92, 0.98, 1.0), 0.5) * (centerGlow + widePool + axisRefl) * iceBeat;

    // Blend gently into forest floor mist at the far lake rim
    iceCol = mix(iceCol, mistCol * 0.88, clamp(mistBand * 0.46, 0.0, 0.50));

    color = mix(color, iceCol, edgeFade);
  }

  vec2 vigUv = vUv - 0.5;
  float vig = 1.0 - dot(vigUv, vigUv) * 0.32;
  color *= clamp(vig, 0.74, 1.0);

  fragColor = vec4(max(color, 0.0), 1.0);
}
`;

  var PARTICLE_VERT_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec4 aPoolAndMeta;     // x: poolId (0..3), y: uNorm, z: shape (0,1,2), w: seed
layout(location = 1) in vec4 aPos0;            // Target 0 / Base pos
layout(location = 2) in vec4 aPos1;            // Target 1 / Burst origin / Aux
layout(location = 3) in vec4 aPos2;            // Target 2 / Wing / Scatter vel
layout(location = 4) in vec4 aPos3;            // Target 3 / Tree pos + needle azimuth
layout(location = 5) in vec4 aColorAndSize;    // x: colorMix, y: bright, z: baseSize, w: droop/angle

uniform mat4 uViewProj;
uniform float uTime;
uniform float uAmbientTime;
uniform float uDpr;
uniform float uViewportHeight;
uniform float uProjScale;
uniform float uAspect;
uniform float uTreeSpin;
uniform float uOverlookMix;
uniform float uBloomIntensity;
uniform float uSnowDensity;
uniform float uReducedMotion;

uniform float uMistAlpha;
uniform float uBurstMix;
uniform float uBurstExpand;
uniform float uNebulaAlpha;
uniform float uWingMix;
uniform float uWingDisperse;
uniform float uGatherMix;
uniform float uTreeMix;
uniform float uWeaveHeight;
uniform float uWeaveActive;
uniform float uGroundAlpha;
uniform float uSkyTextAge;
uniform float uBeatPulse;
uniform float uBassEnergy;
uniform float uTrebleSparkle;
uniform float uBeatWavePos;

uniform vec3 uTreeCore;
uniform vec3 uTreeMid;
uniform vec3 uTreeOuter;
uniform vec3 uAuroraA;
uniform vec3 uAuroraB;
uniform vec3 uGarland;
uniform vec3 uWingLeft;
uniform vec3 uWingRight;

out vec3 vColor;
out float vAlpha;
out float vShape;
out float vAngle;

vec3 rotateY(vec3 p, float ang) {
  float c = cos(ang);
  float s = sin(ang);
  return vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
}

vec3 rotateX(vec3 p, float ang) {
  float c = cos(ang);
  float s = sin(ang);
  return vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c);
}

vec3 rotateZ(vec3 p, float ang) {
  float c = cos(ang);
  float s = sin(ang);
  return vec3(p.x * c - p.y * s, p.x * s + p.y * c, p.z);
}

float quintic(float x) {
  x = clamp(x, 0.0, 1.0);
  return x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
}

vec3 liquidMorph(vec3 posA, vec3 posB, float time, float tStart, float tEnd, float delay, float seed, float swirlAmt, float flowAmp, vec3 center) {
  float p = quintic((time - (tStart + delay)) / (tEnd - tStart));
  float arc = sin(p * 3.14159265);
  vec3 base = mix(posA, posB, p);
  vec3 rel = base - center;
  rel = rotateY(rel, arc * (swirlAmt + seed * 0.9));
  vec3 flow = arc * vec3(
    sin(seed * 19.7 + time * 1.35),
    cos(seed * 17.3 - time * 1.15),
    sin(seed * 14.9 + time * 1.25)
  ) * flowAmp;
  return center + rel + flow;
}

float smooths(float e0, float e1, float x) {
  float t = clamp((x - e0) / (e1 - e0), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

void main() {
  float poolId = aPoolAndMeta.x;
  float uNorm  = aPoolAndMeta.y;
  float shape  = aPoolAndMeta.z;
  float seed   = aPoolAndMeta.w;

  float motionMul = mix(1.0, 0.28, uReducedMotion);
  vec3 worldPos = vec3(0.0);
  vec3 tangent3D = vec3(1.0, 0.0, 0.0);
  bool useTangent3D = false;

  vec3 col = vec3(1.0);
  float alpha = 0.0;
  float pSize = aColorAndSize.z;
  float outShape = shape;
  float outAngle = aColorAndSize.w;

  // =========================================================================
  // POOL A (0): 34,000 Liquid-Silk Morphing Heart -> Snowflake -> 3D Star -> Pine Tree
  // =========================================================================
  if (poolId < 0.5) {
    // Waiting state & Act 1-2 before 2.88s: Pool A is completely hidden
    if (uMistAlpha <= 0.001 && uBurstMix <= 0.001 && uWingMix <= 0.001 && uTreeMix <= 0.001) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      return;
    }

    vec3 heartPos  = aPos0.xyz;
    vec3 snowLocal = aPos1.xyz;
    vec3 starLocal = aPos2.xyz;
    vec3 treePos   = aPos3.xyz;
    vec3 centerMid = vec3(0.0, 5.5, 0.0);

    // Subtle living shimmer on Heart (2.90-3.28s)
    heartPos.y += sin(uAmbientTime * 2.0 * motionMul + seed * 10.0) * 0.03;
    vec3 heartCol = mix(uAuroraA, mix(uAuroraB, uWingLeft, 0.5), seed);

    // Act 3 (3.00-4.75s): Dreamy Lacy 3D Frost Snowflake tilted 14 deg & slowly rotating
    float snowSpin = (uTime - 3.00) * 0.24 * motionMul;
    vec3 snowPos = centerMid + rotateX(rotateZ(snowLocal, snowSpin), 0.244);
    float snowCParam = aPos1.w;
    vec3 snowCol = mix(uTreeCore, uTreeMid, smooths(0.12, 0.58, snowCParam));
    snowCol = mix(snowCol, mix(uAuroraA, uWingLeft, fract(seed * 3.7)), smooths(0.58, 1.0, snowCParam) * 0.72);

    // Act 4 (4.75-6.40s): Sculpted Curved 3D Volumetric Stardust 5-Point Star (NO straight lines, NO nested star)
    vec3 starCenter = vec3(0.0, 5.55, 0.0);
    float starBreath = 1.0 + 0.025 * sin(uAmbientTime * 2.2 * motionMul);
    float starTiltY  = sin(uAmbientTime * 0.95 * motionMul) * 0.18;
    float starFloatY = 0.12 * sin(uAmbientTime * 1.4 * motionMul);
    vec3 starPos = starCenter + vec3(0.0, starFloatY, 0.0) + rotateY(starLocal * starBreath, starTiltY);

    float sW = aPos2.w;
    float sAbs = abs(sW);
    vec3 starCol;
    float starAlpha;
    if (sAbs >= 1.95) {
      // Soft Velvety Curved Rim Mist: warm champagne-gold + pearl-crystal
      starCol = mix(uGarland, uTreeCore, 0.38);
      starAlpha = 0.21;
    } else if (sAbs >= 1.05) {
      // Ethereal Floating Outer Sparkle Motes
      starCol = mix(uTreeMid, uGarland, 0.55);
      starAlpha = 0.13;
    } else {
      // Plush Puffy 3D Pillow Body: warm honey-pearl core seamlessly blending to champagne rim
      float radialF = clamp(sAbs, 0.0, 1.0);
      vec3 warmHeart = mix(vec3(1.0, 0.97, 0.86), uGarland, 0.36);
      vec3 bodyGold  = mix(uGarland, uTreeCore, 0.28);
      vec3 rimSilk   = mix(uGarland, uTreeCore, 0.44);
      starCol = mix(warmHeart, bodyGold, smooths(0.05, 0.60, radialF));
      starCol = mix(starCol, rimSilk, smooths(0.58, 0.97, radialF) * 0.45);
      starAlpha = 0.19 + 0.10 * (1.0 - smooths(0.0, 0.96, radialF));
    }

    // Act 5-10: Spinning lush 2K crystalline pine tree
    vec3 spunTree = rotateY(treePos, uTreeSpin);
    float wind = sin(uAmbientTime * 1.45 * motionMul + treePos.y * 0.45 + seed * 6.28) * 0.018 * (1.0 - uNorm * 0.4);
    spunTree.xz += vec2(wind, wind * 0.6);
    float needleAz = aPos3.w;
    float droop    = aColorAndSize.w;
    tangent3D = normalize(rotateY(vec3(cos(needleAz), droop, sin(needleAz)), uTreeSpin));

    float cParam = aColorAndSize.x;
    vec3 tCol = mix(uTreeMid, uTreeOuter, smooths(0.18, 0.88, cParam));
    float tipWhite = smooths(0.82, 1.0, cParam) * 0.45 + ((shape > 0.5 && shape < 1.5) ? 0.52 : 0.0);
    tCol = mix(tCol, uTreeCore, clamp(tipWhite, 0.0, 0.88));
    if (seed > 0.92) {
      tCol = mix(tCol, uGarland, 0.48);
    }

    float twinkle = 0.78 + 0.22 * sin(uAmbientTime * (2.3 + seed * 3.6) * motionMul + seed * 41.0);

    // --- Liquid-Silk Staggered Quintic Morph Chain (C^inf continuous!) ---
    if (uTime < 4.68) {
      // Act 3 Birth: Heart (2.90-3.30 fade) -> Lacy 3D Snowflake (3.00-3.82 + stagger 0.45)
      float delay3 = seed * 0.45;
      float p3 = quintic((uTime - (3.00 + delay3)) / 0.82);
      worldPos = liquidMorph(heartPos, snowPos, uTime, 3.00, 3.82, delay3, seed, 1.15, 0.75, centerMid);
      col = mix(heartCol, snowCol, p3);

      float snowAlpha = (snowCParam < 0.28) ? 0.30 : ((snowCParam < 0.65) ? 0.22 : 0.17);
      float birthFade = uMistAlpha;
      alpha = birthFade * mix(0.26, snowAlpha, p3) * twinkle;
      outShape = (snowCParam < 0.25 && seed > 0.58) ? 1.0 : ((seed > 0.80) ? 1.0 : 0.0);
      pSize *= mix(0.82, 0.76, p3);

    } else if (uTime < 6.18) {
      // Act 4 Morph: Lacy 3D Snowflake -> Sculpted Curved 3D Volumetric Star (4.68-5.33 + stagger 0.42)
      float delay4 = seed * 0.42;
      float p4 = quintic((uTime - (4.68 + delay4)) / 0.65);
      worldPos = liquidMorph(snowPos, starPos, uTime, 4.68, 5.33, delay4, seed, 1.35, 0.85, starCenter);
      col = mix(snowCol, starCol, p4);

      float snowAlpha = (snowCParam < 0.28) ? 0.30 : ((snowCParam < 0.65) ? 0.22 : 0.17);
      alpha = mix(snowAlpha, starAlpha, p4) * twinkle;
      outShape = (sAbs >= 1.95 && seed > 0.64) ? 1.0 : ((seed > 0.80) ? 1.0 : 0.0);
      pSize *= mix(0.76, (sAbs >= 1.95 ? 0.82 : 0.74), p4);

    } else {
      // Act 5-10: Poetic Star-to-Tree Liquid Cascade (6.18-7.28 + directional stagger 0.50)
      float delay5 = seed * 0.28 + (1.0 - uNorm) * 0.22;
      float p5 = quintic((uTime - (6.18 + delay5)) / 1.10);
      worldPos = liquidMorph(starPos, spunTree, uTime, 6.18, 7.28, delay5, seed, 2.60, 0.90, vec3(0.0, 4.6, 0.0));
      col = mix(starCol, tCol, p5);

      useTangent3D = (p5 > 0.62 && shape > 1.5);
      if (p5 <= 0.62) {
        outShape = (seed > 0.78) ? 1.0 : 0.0;
      }

      float weaveGain = 1.0;
      float waveCrest = 0.0;
      if (uWeaveActive > 0.5) {
        float diff = uWeaveHeight - uNorm;
        weaveGain = mix(0.24, 1.0, smooths(-0.08, 0.06, diff));
        waveCrest = exp(-pow(diff * 12.0, 2.0)) * 0.46;
      }

      float bWave = exp(-pow((uNorm - uBeatWavePos) * 7.5, 2.0)) * uBassEnergy * 0.34;
      if (shape > 0.5 && shape < 1.5) {
        twinkle = 0.48 + 0.52 * sin(uAmbientTime * (3.5 + seed * 4.5) * motionMul + seed * 29.0);
      }
      float rCone = max(0.35, 4.65 * pow(max(0.0, 1.0 - uNorm), 0.94));
      float rDist = length(aPos3.xz) / rCone;
      float coreDamp = mix(0.58, 1.08, smooths(0.0, 0.72, rDist));
      float treeAlpha = (aColorAndSize.y * 0.55 * weaveGain * twinkle + waveCrest * 0.65 + bWave * 0.32) * coreDamp;
      alpha = mix(starAlpha * twinkle, treeAlpha, p5);
      col += vec3(0.78, 0.93, 1.0) * waveCrest * 0.36 * p5;
      col += mix(uTreeCore, uAuroraA, 0.45) * bWave * p5;

      float beatSize = 1.0 + uTrebleSparkle * 0.12 + bWave * 0.16;
      if (outShape > 1.5) {
        pSize *= mix(0.85, 1.22, p5) * beatSize;
      } else {
        pSize *= mix(0.75, 1.0, p5) * beatSize;
      }
    }

  // =========================================================================
  // POOL B (1): 14,000 Ultra-Fine Starry Ocean / Frozen Snowfield Ground
  // =========================================================================
  } else if (poolId < 1.5) {
    if (uGroundAlpha <= 0.001) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      return;
    }
    worldPos = aPos0.xyz;
    float rNorm = aPos1.x;
    float rAng  = aPos1.y;
    float wave  = sin(rNorm * 14.0 - uAmbientTime * 1.05 * motionMul + rAng * 2.0) * 0.012;
    float bassRipple = sin(length(aPos0.xz) * 0.9 - uAmbientTime * 3.2 * motionMul) * uBassEnergy * 0.18;
    worldPos.y += wave + bassRipple * 0.08;

    if (shape > 1.5) {
      outAngle = 0.0;
      pSize *= 1.35;
    }

    vec3 cPool = mix(uTreeCore, uTreeMid, smooths(0.0, 0.35, rNorm));
    vec3 cSea  = mix(uTreeMid, mix(uAuroraA, uAuroraB, aColorAndSize.x), 0.62);
    col = mix(cPool, cSea, smooths(0.06, 0.50, rNorm));

    // Restrained in Hero view, blooms into a vast galactic snowfield in 星海远眺
    float outerVisibility = mix(1.0 - smooths(0.18, 0.85, rNorm) * 0.72, 1.0, uOverlookMix);
    float innerBoost = exp(-rNorm * rNorm * 34.0) * 0.28;
    float twinkle = 0.50 + 0.50 * sin(uAmbientTime * (1.8 + seed * 4.2) * motionMul + aPos1.z * 6.283);

    alpha = uGroundAlpha * (aPos1.w * outerVisibility + innerBoost) * twinkle * (1.0 + max(0.0, bassRipple) * 0.85);
    alpha *= mix(0.65, 1.22, uOverlookMix);

  // =========================================================================
  // POOL C (2): 5,600 Cinematic Sky Firework Calligraphy (圣 诞 快 乐)
  // =========================================================================
  } else if (poolId < 2.5) {
    float age = uSkyTextAge;
    if (age < 0.0 || age > 10.6 || aColorAndSize.y <= 0.001) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      return;
    }

    vec3 targetPos  = aPos0.xyz;
    float charIdx   = aPos0.w;
    vec3 originPos  = aPos1.xyz;
    vec3 scatterVel = aPos2.xyz;

    float overMixC = clamp(uOverlookMix, 0.0, 1.0);
    float overScale = 1.0 + 0.30 * overMixC;
    float overLiftY = 1.65 * overMixC;
    vec3 scaledOrigin = vec3(originPos.x * overScale, originPos.y + overLiftY, originPos.z);
    vec3 scaledTarget = scaledOrigin + (targetPos - originPos) * overScale;
    pSize *= overScale;

    // Staggered 0.22s rocket burst delay synced to real musical hits (16.74/16.96/17.18/17.40s)
    float burstDelay = 0.38 + charIdx * 0.22;
    float localAge = age - burstDelay;
    if (localAge < 0.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      return;
    }

    float charNormPos = clamp(0.5 - aPos1.w, 0.0, 1.0);
    float heightNorm = 1.0 - clamp((scaledTarget.y - (scaledOrigin.y - 2.2 * overScale)) / (4.4 * overScale), 0.0, 1.0);
    float dissolveStart = 3.20 + charIdx * 0.28 + charNormPos * 0.18 + heightNorm * 0.14 + seed * 0.55;
    float flashBoost = 0.0;
    float emberMix = 0.0;

    if (localAge < 1.02) {
      // Phase 1: Radial firework shell burst -> crisp silk-helix calligraphy settle
      float burstP = clamp(localAge / 0.28, 0.0, 1.0);
      float settleP = quintic((localAge - (0.14 + seed * 0.16)) / 0.68);
      vec3 rel = scaledTarget - scaledOrigin;
      float invBP = 1.0 - burstP;
      vec3 burstPos = scaledOrigin + rel * (1.40 + seed * 0.38) * (1.0 - invBP * invBP * invBP);

      float curl = sin(settleP * 3.14159265);
      float cAng = curl * 0.42 * (seed - 0.5);
      float cc = cos(cAng), cs = sin(cAng);
      vec3 baseMid = mix(burstPos, scaledTarget, settleP);
      vec2 relXY = baseMid.xy - scaledOrigin.xy;
      worldPos = vec3(
        scaledOrigin.x + relXY.x * cc - relXY.y * cs,
        scaledOrigin.y + relXY.x * cs + relXY.y * cc + 0.18 * curl,
        baseMid.z
      );

      alpha = smooths(0.0, 0.14, localAge);
      pSize *= mix(1.85, 1.0, settleP);
      flashBoost = exp(-localAge * 4.4) * 0.88;
    } else if (localAge <= dissolveStart) {
      // Phase 2: Crisp living aurora shimmer hold + subtle beat sparkle breath
      worldPos = scaledTarget;
      worldPos.x += sin(uAmbientTime * 1.4 * motionMul + seed * 20.0) * 0.015;
      worldPos.y += cos(uAmbientTime * 1.7 * motionMul + seed * 15.0) * 0.015;
      pSize *= (1.0 + uBeatPulse * 0.10);
      alpha = 1.0;
    } else {
      // Phase 3: Layered buoyant winter-wind stardust dissolve
      float dtD = localAge - dissolveStart;
      float fadeP = quintic(dtD / 2.25);
      if (fadeP >= 0.999) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        gl_PointSize = 0.0;
        vAlpha = 0.0;
        return;
      }
      float lift = 0.68 * dtD - 0.18 * dtD * dtD;
      worldPos = scaledTarget + vec3(scatterVel.x * 0.85, scatterVel.y * 0.35, scatterVel.z * 0.75) * dtD + vec3(
        sin(dtD * 2.6 + seed * 12.0) * 0.36 * dtD,
        lift,
        cos(dtD * 2.1 + seed * 9.0) * 0.28 * dtD
      );
      flashBoost = exp(-pow((dtD - 0.12) * 8.0, 2.0)) * 0.72;
      emberMix = smooths(0.0, 0.65, fadeP);
      pSize *= mix(1.06, 0.22, fadeP);
      alpha = pow(max(0.0, 1.0 - fadeP), 1.35);
    }

    float wave = exp(-pow(fract(uAmbientTime * 0.38 - charIdx * 0.16) * 4.5 - 1.2, 2.0)) * 0.45;
    float twinkle = 0.72 + 0.28 * sin(uAmbientTime * (4.0 + seed * 4.5) * motionMul + seed * 47.0);
    col = mix(vec3(0.95, 0.99, 1.0), mix(uTreeMid, uGarland, fract(seed * 5.3)), 0.22);
    vec3 emberCol = mix(uGarland, uAuroraA, fract(seed * 3.1));
    col = mix(col, emberCol, emberMix * 0.72);
    col += mix(uAuroraA, vec3(0.95, 0.99, 1.0), 0.55) * (flashBoost + (wave + uBeatPulse * 0.20) * (1.0 - smooths(dissolveStart, dissolveStart + 0.6, localAge)));
    alpha *= aColorAndSize.y * twinkle;

  // =========================================================================
  // POOL D (3): 2,400 Multi-Depth 3D Drifting Winter Snow & Refined Bokeh
  // =========================================================================
  } else {
    if (uNorm > clamp(uSnowDensity * 0.5, 0.0, 1.0)) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vAlpha = 0.0;
      return;
    }

    vec3 base = aPos0.xyz;
    float fallSpeed = aPos1.x * motionMul;
    float breezeBeat = 1.0 + uBassEnergy * 0.35;
    float swayAmp   = aPos1.y * breezeBeat;
    float swayFreq  = aPos1.z * motionMul;

    float hSpan = 19.0;
    float yWrapped = mod(base.y - uAmbientTime * fallSpeed, hSpan);
    float swayX = sin(uAmbientTime * swayFreq + seed * 6.283) * swayAmp;
    float swayZ = cos(uAmbientTime * swayFreq * 0.8 + seed * 4.17) * swayAmp * 0.7;

    worldPos = vec3(base.x + swayX, yWrapped, base.z + swayZ);

    float edgeMask = smooths(0.0, 1.8, yWrapped) * smooths(hSpan, hSpan - 2.4, yWrapped);
    col = mix(vec3(0.88, 0.95, 1.0), uTreeMid, seed * 0.35);
    alpha = aPos1.w * edgeMask * clamp(uSnowDensity, 0.35, 1.35);
  }

  vec4 clipPos = uViewProj * vec4(worldPos, 1.0);
  if (clipPos.w <= 0.15) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vAlpha = 0.0;
    return;
  }

  if (useTangent3D) {
    vec4 tipClip = uViewProj * vec4(worldPos + tangent3D * 0.28, 1.0);
    vec2 ndcA = clipPos.xy / clipPos.w;
    vec2 ndcB = tipClip.xy / max(tipClip.w, 0.1);
    vec2 dirPx = vec2((ndcB.x - ndcA.x) * uAspect, ndcB.y - ndcA.y);
    if (dot(dirPx, dirPx) > 1e-8) {
      outAngle = atan(dirPx.y, dirPx.x);
    }
  }

  gl_Position = clipPos;

  float perspectiveScale = uProjScale / clipPos.w;
  float rawSize = pSize * perspectiveScale * 0.036;
  gl_PointSize = clamp(rawSize, 1.0 * uDpr, 44.0 * uDpr);

  vColor = col * (0.88 + 0.22 * uBloomIntensity);
  vAlpha = clamp(alpha, 0.0, 1.0);
  vShape = outShape;
  vAngle = outAngle;
}
`;

  var PARTICLE_FRAG_SRC = `#version 300 es
precision highp float;

in vec3 vColor;
in float vAlpha;
in float vShape;
in float vAngle;

out vec4 fragColor;

void main() {
  if (vAlpha <= 0.002) discard;

  vec2 p = gl_PointCoord - 0.5;
  float intensity = 0.0;

  if (vShape < 0.5) {
    // Shape 0: Crisp pinpoint glowing orb with soft tight halo
    float r = length(p) * 2.0;
    if (r > 1.0) discard;
    float core = exp(-r * r * 12.5);
    float halo = exp(-r * r * 3.8) * 0.34;
    float edge = smoothstep(1.0, 0.65, r);
    intensity = (core + halo) * edge;
  } else if (vShape < 1.5) {
    // Shape 1: Razor-crisp 4-point diamond sparkle star
    float r = length(p) * 2.0;
    if (r > 1.0) discard;
    float core = exp(-r * r * 18.0);
    float spikeH = exp(-abs(p.y) * 32.0) * exp(-abs(p.x) * 4.8);
    float spikeV = exp(-abs(p.x) * 32.0) * exp(-abs(p.y) * 4.8);
    float halo = exp(-r * r * 4.5) * 0.18;
    float edge = smoothstep(1.0, 0.72, r);
    intensity = (core + (spikeH + spikeV) * 0.88 + halo) * edge;
  } else {
    // Shape 2: High-aspect (5.5:1) hair-fine crystalline pine-needle frost filament
    float r = length(p) * 2.0;
    if (r > 1.0) discard;
    float c = cos(vAngle);
    float s = sin(vAngle);
    vec2 pf = vec2(p.x, -p.y);
    vec2 q = vec2(c * pf.x + s * pf.y, -s * pf.x + c * pf.y);

    float across = abs(q.y) * 18.5;
    float along  = abs(q.x) * 1.85;
    float filament = exp(-across * across * 1.65) * exp(-along * along * 1.55);
    float tipCore  = exp(-(q.x * q.x * 18.0 + q.y * q.y * 64.0)) * 0.60;
    float edge = smoothstep(1.0, 0.74, r);
    intensity = (filament + tipCore) * edge;
  }

  float a = intensity * vAlpha;
  if (a <= 0.002) discard;
  fragColor = vec4(vColor, a);
}
`;

  // =========================================================================
  // POST-PROCESSING SHADERS (Bloom Extract -> Separable Blur -> ACES Composite)
  // =========================================================================

  var BLOOM_EXTRACT_FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
uniform sampler2D uSceneTex;
uniform vec2 uTexelSize;
uniform float uThreshold;
uniform float uKnee;

out vec4 fragColor;

void main() {
  // 4-tap box downsample to reduce subpixel fireflies cleanly
  vec3 c0 = texture(uSceneTex, vUv + vec2(-0.5, -0.5) * uTexelSize).rgb;
  vec3 c1 = texture(uSceneTex, vUv + vec2( 0.5, -0.5) * uTexelSize).rgb;
  vec3 c2 = texture(uSceneTex, vUv + vec2(-0.5,  0.5) * uTexelSize).rgb;
  vec3 c3 = texture(uSceneTex, vUv + vec2( 0.5,  0.5) * uTexelSize).rgb;
  vec3 col = (c0 + c1 + c2 + c3) * 0.25;

  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float rq = clamp(lum - uThreshold + uKnee, 0.0, 2.0 * uKnee);
  rq = (rq * rq) / (4.0 * uKnee + 1e-5);
  float contrib = max(rq, lum - uThreshold) / max(lum, 1e-4);
  fragColor = vec4(col * clamp(contrib, 0.0, 1.45), 1.0);
}
`;

  var BLUR_FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDirection;

out vec4 fragColor;

void main() {
  vec3 sum = texture(uTex, vUv).rgb * 0.227027;
  sum += texture(uTex, vUv + uDirection * 1.384615).rgb * 0.316216;
  sum += texture(uTex, vUv - uDirection * 1.384615).rgb * 0.316216;
  sum += texture(uTex, vUv + uDirection * 3.230769).rgb * 0.070270;
  sum += texture(uTex, vUv - uDirection * 3.230769).rgb * 0.070270;
  fragColor = vec4(sum, 1.0);
}
`;

  var COMPOSITE_FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
uniform sampler2D uSceneTex;
uniform sampler2D uBloomWideTex;
uniform sampler2D uBloomTightTex;
uniform float uBloomIntensity;
uniform float uTime;
uniform float uHdrActive;

out vec4 fragColor;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 acesFilmic(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
  vec3 hdr = texture(uSceneTex, vUv).rgb;
  vec3 bloomWide  = texture(uBloomWideTex, vUv).rgb;
  vec3 bloomTight = texture(uBloomTightTex, vUv).rgb;
  vec3 bloom = bloomWide * 0.72 + bloomTight * 0.28;

  vec3 combined = hdr + bloom * (0.24 * uBloomIntensity);

  // ACES Filmic Tone Mapping preserves rich midtones & luminous crisp highlights
  vec3 mapped = acesFilmic(combined * 0.86);

  // Post-ACES vibrancy preservation so ice-blue & sakura-pink highlights stay vivid
  float l = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
  mapped = clamp(mix(vec3(l), mapped, 1.14), 0.0, 1.0);

  // Subtle crispness S-curve while preserving deep blacks
  mapped = mix(mapped, smoothstep(0.0, 1.0, mapped), 0.08);

  // Micro-dither eliminates 8-bit dark sky banding
  float dither = (hash12(gl_FragCoord.xy + fract(uTime) * 100.0) - 0.5) / 255.0;
  fragColor = vec4(clamp(mapped + dither, 0.0, 1.0), 1.0);
}
`;

  // =========================================================================
  // PROCEDURAL PARTICLE BUFFER GENERATION (56,000 Ultra-Fine Particles)
  // =========================================================================

  var bufPoolAndMeta = new Float32Array(TOTAL_PARTICLES * 4);
  var bufPos0        = new Float32Array(TOTAL_PARTICLES * 4);
  var bufPos1        = new Float32Array(TOTAL_PARTICLES * 4);
  var bufPos2        = new Float32Array(TOTAL_PARTICLES * 4);
  var bufPos3        = new Float32Array(TOTAL_PARTICLES * 4);
  var bufColorSize   = new Float32Array(TOTAL_PARTICLES * 4);

  // Helper: Sample soft feathery snow-crystal frond segment for Lacy 3D Snowflake
  function sampleCrystalSegment(x0, y0, x1, y1, w0, w1, t, rng, jitter) {
    var px = lerp(x0, x1, t);
    var py = lerp(y0, y1, t);
    var dx = x1 - x0;
    var dy = y1 - y0;
    var len = Math.sqrt(dx * dx + dy * dy) || 1.0;
    var nx = -dy / len;
    var ny = dx / len;
    var hw = lerp(w0, w1, t);
    // Soft Gaussian feathery concentration around crystalline spine (no harsh wireframe!)
    var uLat = (rng() + rng() - 1.0);
    var perp = uLat * hw;
    var ridgeZ = (1.0 - Math.min(1.0, Math.abs(uLat))) * 0.12 * (rng() < 0.5 ? 1 : -1);
    return {
      x: px + nx * perp + (rng() - 0.5) * jitter,
      y: py + ny * perp + (rng() - 0.5) * jitter,
      z: ridgeZ + (rng() - 0.5) * jitter * 0.6,
      lat: Math.abs(uLat)
    };
  }

  // Smooth C^inf Chubby 5-Point Star Radius ("胖大星" plump rounded arms & valleys, zero straight lines)
  function evalChubbyStarRadius(theta) {
    var phi = theta - Math.PI * 0.5;
    return 3.08 + 1.38 * Math.cos(5.0 * phi) + 0.20 * Math.cos(10.0 * phi);
  }

  function buildStaticPools() {
    var rng = createRng(20251225);

    // -----------------------------------------------------------------------
    // POOL A: 34,000 Ultra-Fine Morphing Stardust -> Wings -> Pine Tree
    // -----------------------------------------------------------------------
    var TIERS = 16;
    for (var i = 0; i < POOL_A_COUNT; i++) {
      var idx = POOL_A_OFFSET + i;
      var i4 = idx * 4;
      var seed = rng();

      // --- Target 0: Upright Symmetrical Twin-Comet Heart Curve + Core at (0, 5.65, 0) ---
      var hx, hy, hz;
      if (rng() < 0.85) {
        var hTheta = rng() * Math.PI * 2.0;
        var sSin = Math.sin(hTheta);
        hx = 0.315 * 16.0 * Math.pow(sSin, 3) + (rng() - 0.5) * 0.18;
        hy = 6.50 + 0.315 * (13.0 * Math.cos(hTheta) - 5.0 * Math.cos(2 * hTheta) - 2.0 * Math.cos(3 * hTheta) - Math.cos(4 * hTheta)) + (rng() - 0.5) * 0.18;
        hz = Math.abs(sSin) * 0.22 + (rng() - 0.5) * 0.18;
      } else {
        var cAng = rng() * Math.PI * 2.0;
        var cRad = Math.pow(rng(), 0.7) * 0.65;
        hx = Math.cos(cAng) * cRad;
        hy = 5.65 + Math.sin(cAng) * cRad * 0.8;
        hz = (rng() - 0.5) * 0.4;
      }
      bufPos0[i4]     = hx;
      bufPos0[i4 + 1] = hy;
      bufPos0[i4 + 2] = hz;
      bufPos0[i4 + 3] = 1.0;

      // --- Target 1: Act 3 Dreamy Lush 3D Lacy Crystal Snowflake (radius = 5.3) ---
      var sx = 0, sy = 0, sz = 0, snowCParam = 0.5;
      var snowRole = rng();
      var armIdx = Math.floor(rng() * 6);
      var armAng = armIdx * (Math.PI / 3.0);
      var cosA = Math.cos(armAng), sinA = Math.sin(armAng);
      var perpX = -sinA, perpY = cosA;
      var sPt;

      if (snowRole < 0.46) {
        // 6 Feathery Fern-Like Dendrite Arms (46%): primary plume + 4 cascading frond tiers
        var frondPick = rng();
        if (frondPick < 0.36) {
          var rArm = rng();
          var wArm = (rArm < 0.82)
            ? lerp(0.08, 0.14, Math.sin(rArm * Math.PI))
            : lerp(0.24, 0.02, (rArm - 0.82) / 0.18); // soft diamond-petal tip
          sPt = sampleCrystalSegment(0, 0, cosA * 5.3, sinA * 5.3, wArm, wArm, rArm, rng, 0.042);
          sx = sPt.x; sy = sPt.y; sz = sPt.z;
          snowCParam = (sPt.lat < 0.35) ? 0.10 : (0.30 + 0.35 * rArm);
        } else {
          // 4 cascading tiers of +-60 deg fern-frond ice sub-branches
          var tierBases = [1.45, 2.35, 3.25, 4.10];
          var tierLens  = [1.35, 1.55, 1.15, 0.72];
          var tierW     = [0.095, 0.085, 0.070, 0.055];
          var tIdx = Math.floor(rng() * 4);
          var rBase = tierBases[tIdx], bLen = tierLens[tIdx], bW = tierW[tIdx];
          var chevSign = (rng() < 0.5) ? 1.0 : -1.0;
          var bAng = armAng + chevSign * (Math.PI / 3.0);
          var bx0 = cosA * rBase, by0 = sinA * rBase;

          if (tIdx <= 1 && rng() < 0.32) {
            // Delicate secondary micro-fronds on tiers 0 & 1
            var subRoot = 0.38 + 0.38 * rng();
            var subLen = bLen * 0.32;
            var subAng = bAng + ((rng() < 0.5) ? 1 : -1) * (Math.PI / 3.0);
            var sx0 = bx0 + Math.cos(bAng) * bLen * subRoot;
            var sy0 = by0 + Math.sin(bAng) * bLen * subRoot;
            sPt = sampleCrystalSegment(sx0, sy0, sx0 + Math.cos(subAng) * subLen, sy0 + Math.sin(subAng) * subLen, 0.045, 0.015, rng(), rng, 0.032);
            snowCParam = 0.65 + 0.30 * rng();
          } else {
            sPt = sampleCrystalSegment(bx0, by0, bx0 + Math.cos(bAng) * bLen, by0 + Math.sin(bAng) * bLen, bW, 0.018, rng(), rng, 0.036);
            snowCParam = (sPt.lat < 0.32) ? 0.16 : (0.36 + 0.44 * rng());
          }
          sx = sPt.x; sy = sPt.y; sz = sPt.z;
        }
      } else if (snowRole < 0.70) {
        // 6 Delicate Filigree Petal Plates Between Arms + Medallion Rings (24%)
        var platePick = rng();
        if (platePick < 0.52) {
          // Lacy crystal petal plate centered between adjacent arms (armAng + PI/6)
          var midAng = armAng + Math.PI / 6.0;
          var mCos = Math.cos(midAng), mSin = Math.sin(midAng);
          var pX = -mSin, pY = mCos;
          var uP = rng();
          var rP = lerp(0.95, 2.75, uP);
          var halfW = 0.44 * Math.sin(uP * Math.PI);
          // Concentrate along double filigree petal border & delicate inner vein
          var latSign = (rng() < 0.25) ? 0.0 : ((rng() < 0.5 ? -1 : 1) * (0.78 + 0.22 * rng()));
          var off = latSign * halfW;
          sx = mCos * rP + pX * off + (rng() - 0.5) * 0.04;
          sy = mSin * rP + pY * off + (rng() - 0.5) * 0.04;
          sz = (rng() - 0.5) * 0.18;
          snowCParam = 0.42 + 0.45 * Math.abs(latSign);
        } else {
          // Two frosted hexagonal medallion rings (r = 0.95 & r = 2.05)
          var ringR = (rng() < 0.5) ? 0.95 : 2.05;
          var a1 = armAng + (ringR > 1.5 ? Math.PI / 6.0 : 0.0);
          var a2 = a1 + Math.PI / 3.0;
          sPt = sampleCrystalSegment(
            Math.cos(a1) * ringR, Math.sin(a1) * ringR,
            Math.cos(a2) * ringR, Math.sin(a2) * ringR,
            0.065, 0.065, rng(), rng, 0.030
          );
          sx = sPt.x; sy = sPt.y; sz = sPt.z;
          snowCParam = 0.15 + 0.35 * sPt.lat;
        }
      } else {
        // Sparkling Frost Core & Soft Floating Ice-Crystal Halo (30%)
        if (rng() < 0.48) {
          // Radiant pearl-white 6-fold inner star core (r <= 0.95)
          var cR = Math.pow(rng(), 0.7) * 0.95;
          var cStarAng = armAng + (rng() - 0.5) * 0.35;
          sx = Math.cos(cStarAng) * cR + (rng() - 0.5) * 0.05;
          sy = Math.sin(cStarAng) * cR + (rng() - 0.5) * 0.05;
          sz = (rng() - 0.5) * 0.24;
          snowCParam = 0.04 + 0.18 * (cR / 0.95);
        } else {
          // Soft dreamy outer sparkle halo hovering around crystal tips
          var dAng = rng() * Math.PI * 2.0;
          var dRad = 2.6 + rng() * 3.2;
          sx = Math.cos(dAng) * dRad;
          sy = Math.sin(dAng) * dRad;
          sz = (rng() - 0.5) * 1.5;
          snowCParam = 0.68 + 0.32 * rng();
        }
      }
      bufPos1[i4]     = sx;
      bufPos1[i4 + 1] = sy;
      bufPos1[i4 + 2] = sz;
      bufPos1[i4 + 3] = snowCParam;

      // --- Target 2: Act 4 Plump Rounded Chubby 3D Stardust Star ("胖大星" feel) ---
      var wx, wy, wz, starEncodedW;
      var starRole = rng();

      if (starRole < 0.24) {
        // Layer 1: Soft Velvety Rim Mist (24%)
        var rimTh = rng() * Math.PI * 2.0;
        var rimMax = evalChubbyStarRadius(rimTh);
        var rimRho = clamp(0.92 + (rng() - 0.5) * 0.16, 0.80, 1.02);
        wx = Math.cos(rimTh) * rimMax * rimRho;
        wy = Math.sin(rimTh) * rimMax * rimRho;
        wz = (rng() - 0.5) * 0.44;
        starEncodedW = 2.0 + clamp((rimRho - 0.80) / 0.22, 0.0, 1.0) * 0.55;
      } else if (starRole < 0.86) {
        // Layer 2: Plush Puffy 3D Pillow Interior Fill (62%)
        var fillTh = rng() * Math.PI * 2.0;
        var fillRho = Math.pow(rng(), 0.52) * 0.97;
        var fillMax = evalChubbyStarRadius(fillTh);
        var fillR = fillMax * fillRho;
        wx = Math.cos(fillTh) * fillR;
        wy = Math.sin(fillTh) * fillR;
        var dome = 1.18 * Math.pow(Math.max(0.0, 1.0 - fillRho * fillRho), 0.55);
        wz = (rng() < 0.5 ? 1.0 : -1.0) * (0.35 + 0.65 * rng()) * dome;
        starEncodedW = clamp(fillRho, 0.02, 0.97);
      } else {
        // Layer 3: Soft Dreamy Outer Sparkle Dust (14%)
        var auraTh = rng() * Math.PI * 2.0;
        var auraMax = evalChubbyStarRadius(auraTh);
        var auraRho = 1.02 + Math.pow(rng(), 1.35) * 0.28;
        wx = Math.cos(auraTh) * auraMax * auraRho;
        wy = Math.sin(auraTh) * auraMax * auraRho;
        wz = (rng() - 0.5) * 0.80;
        starEncodedW = 1.15 + 0.35 * rng();
      }
      bufPos2[i4]     = wx;
      bufPos2[i4 + 1] = wy;
      bufPos2[i4 + 2] = wz;
      bufPos2[i4 + 3] = starEncodedW;

      // --- Target 3: Act 5-10 Lush, Dense, Volumetric Feathered Pine Tree (intro_036..042) ---
      var tx, ty, tz, uTree, needleAz, needleDroop;
      var colorMix, bright, baseSize, shapeId;
      var layerPick = rng();

      if (layerPick < 0.28) {
        // Sub-layer A1: Luminous Dense Crystalline Core & Inner Conical Fill (~1.7x richer!)
        uTree = Math.pow(rng(), 1.10) * 0.99;
        var rMaxCore = treeRadiusAt(uTree);
        var rFrac = Math.pow(rng(), 0.62) * 0.65;
        var angC = rng() * Math.PI * 2;
        var radC = rMaxCore * rFrac;
        tx = Math.cos(angC) * radC;
        ty = uTree * 11.2;
        tz = Math.sin(angC) * radC;
        needleAz = angC;
        needleDroop = -0.28 - 0.25 * rng();
        colorMix = rFrac * 0.80;
        bright = 0.25 + 0.19 * (1.0 - rFrac);
        baseSize = 1.85 + 1.65 * rng();
        shapeId = (rng() < 0.68) ? 2.0 : 0.0;
      } else if (layerPick < 0.84) {
        // Sub-layer A2: 16 Tiered Drooping Pine Boughs with Lush Feathery Needles (~1.7x richer!)
        var tier = Math.floor(Math.pow(rng(), 1.10) * TIERS);
        var tierU = clamp((tier + 0.14 + (rng() - 0.5) * 0.20) / TIERS, 0.01, 0.985);
        var branchesInTier = Math.round(lerp(13, 5, tierU));
        var branchSlot = Math.floor(rng() * branchesInTier);
        var baseAz = (branchSlot / branchesInTier) * Math.PI * 2 + tier * 2.39996 + (rng() - 0.5) * 0.16;

        var along = 0.16 + Math.pow(rng(), 0.74) * 0.87;
        var tierR = treeRadiusAt(tierU);
        var reach = tierR * along * (0.90 + 0.18 * rng());
        var fanWidth = 0.34 * (1.0 - 0.46 * tierU) * (0.32 + 0.68 * along);
        var lateral = (rng() + rng() - 1.0) * fanWidth;

        var dirX = Math.cos(baseAz);
        var dirZ = Math.sin(baseAz);
        var perpX = -dirZ;
        var perpZ = dirX;

        tx = dirX * reach + perpX * lateral;
        tz = dirZ * reach + perpZ * lateral;

        var droopAmt = 0.58 * (1.0 - 0.54 * tierU) * Math.pow(along, 1.40);
        var needleYNoise = (rng() - 0.5) * 0.18 * (1.0 - 0.35 * tierU);
        ty = Math.max(0.02, tierU * 11.2 - droopAmt + needleYNoise);
        uTree = clamp(ty / 11.2, 0.0, 1.0);

        needleAz = baseAz + (lateral / Math.max(fanWidth, 0.05)) * 0.44 + (rng() - 0.5) * 0.20;
        needleDroop = -0.34 - 0.56 * along - 0.2 * rng();

        colorMix = clamp(along * 0.90 + (rng() - 0.5) * 0.18, 0.0, 1.0);
        bright = 0.24 + 0.24 * along + (rng() < 0.14 ? 0.14 : 0.0);
        baseSize = 1.95 + 1.75 * rng();
        shapeId = (rng() < 0.90) ? 2.0 : 0.0;
      } else if (layerPick < 0.95) {
        // Sub-layer A3: Frost-Dusted Branch Tip Diamond Crystals
        uTree = Math.pow(rng(), 1.06) * 0.985;
        var tipR = treeRadiusAt(uTree) * (0.80 + 0.24 * rng());
        var tipAz = rng() * Math.PI * 2;
        tx = Math.cos(tipAz) * tipR;
        tz = Math.sin(tipAz) * tipR;
        ty = Math.max(0.04, uTree * 11.2 - 0.26 * (1.0 - 0.5 * uTree));
        needleAz = tipAz;
        needleDroop = -0.4;
        colorMix = rng() * 0.30;
        bright = 0.38 + 0.26 * rng();
        baseSize = 1.7 + 1.9 * rng();
        shapeId = 1.0;
      } else {
        // Sub-layer A4: Base Spotlight Halo & Ambient Tree Stardust
        if (rng() < 0.58) {
          var bAng = rng() * Math.PI * 2;
          var bR = Math.pow(rng(), 0.65) * 2.0;
          tx = Math.cos(bAng) * bR;
          tz = Math.sin(bAng) * bR;
          ty = 0.02 + rng() * 0.35;
          uTree = 0.01;
        } else {
          uTree = rng() * 0.99;
          var aR = treeRadiusAt(uTree) * (0.95 + 0.32 * rng());
          var aAng = rng() * Math.PI * 2;
          tx = Math.cos(aAng) * aR;
          tz = Math.sin(aAng) * aR;
          ty = uTree * 11.2 + (rng() - 0.5) * 0.35;
        }
        needleAz = 0.0;
        needleDroop = -0.2;
        colorMix = 0.14 + 0.32 * rng();
        bright = 0.28 + 0.22 * rng();
        baseSize = 1.5 + 2.0 * rng();
        shapeId = (rng() < 0.45) ? 1.0 : 0.0;
      }

      bufPoolAndMeta[i4]     = 0.0;
      bufPoolAndMeta[i4 + 1] = uTree;
      bufPoolAndMeta[i4 + 2] = shapeId;
      bufPoolAndMeta[i4 + 3] = seed;

      bufPos3[i4]     = tx;
      bufPos3[i4 + 1] = ty;
      bufPos3[i4 + 2] = tz;
      bufPos3[i4 + 3] = needleAz;

      bufColorSize[i4]     = colorMix;
      bufColorSize[i4 + 1] = bright;
      bufColorSize[i4 + 2] = baseSize;
      bufColorSize[i4 + 3] = needleDroop;
    }

    // -----------------------------------------------------------------------
    // POOL B: 14,000 Ultra-Fine Starry Ocean / Frozen Snowfield Ground (r <= 42)
    // -----------------------------------------------------------------------
    for (var j = 0; j < POOL_B_COUNT; j++) {
      var idxB = POOL_B_OFFSET + j;
      var j4 = idxB * 4;
      var uB = j / POOL_B_COUNT;
      var seedB = rng();

      var gr, gAng, gBright, gSize, gShape;
      if (j < 2800) {
        gr = 0.25 + Math.pow(rng(), 0.72) * 5.25;
        gAng = rng() * Math.PI * 2;
        gBright = 0.30 + 0.36 * (1.0 - gr / 5.8);
        gSize = 1.2 + 1.4 * rng();
        gShape = (rng() < 0.35) ? 1.0 : ((rng() < 0.40) ? 2.0 : 0.0);
      } else if (j < 8200) {
        gr = 4.8 + Math.pow(rng(), 0.85) * 14.2;
        var baseTheta = rng() * Math.PI * 2;
        gAng = baseTheta + 0.28 * Math.sin(gr * 0.55 - baseTheta * 2.0);
        gBright = 0.24 + 0.38 * rng();
        gSize = 1.1 + 1.3 * rng();
        gShape = (rng() < 0.30) ? 1.0 : ((rng() < 0.32) ? 2.0 : 0.0);
      } else {
        gr = 17.5 + Math.pow(rng(), 0.80) * 24.5;
        gAng = rng() * Math.PI * 2;
        gBright = 0.22 + 0.42 * rng();
        gSize = 1.2 + 1.45 * rng();
        gShape = (rng() < 0.32) ? 1.0 : ((rng() < 0.34) ? 2.0 : 0.0);
      }

      bufPoolAndMeta[j4]     = 1.0;
      bufPoolAndMeta[j4 + 1] = uB;
      bufPoolAndMeta[j4 + 2] = gShape;
      bufPoolAndMeta[j4 + 3] = seedB;

      bufPos0[j4]     = Math.cos(gAng) * gr;
      bufPos0[j4 + 1] = 0.015 + rng() * 0.04;
      bufPos0[j4 + 2] = Math.sin(gAng) * gr;
      bufPos0[j4 + 3] = 1.0;

      bufPos1[j4]     = clamp(gr / 42.0, 0.0, 1.0);
      bufPos1[j4 + 1] = gAng;
      bufPos1[j4 + 2] = rng();
      bufPos1[j4 + 3] = gBright;

      bufColorSize[j4]     = rng();
      bufColorSize[j4 + 1] = gBright;
      bufColorSize[j4 + 2] = gSize;
      bufColorSize[j4 + 3] = 0.0;
    }

    // -----------------------------------------------------------------------
    // POOL C: 5,600 Sky Firework Calligraphy (populated by populateSkyTextBuffers)
    // -----------------------------------------------------------------------
    for (var k = 0; k < POOL_C_COUNT; k++) {
      var idxC = POOL_C_OFFSET + k;
      var k4 = idxC * 4;
      bufPoolAndMeta[k4]     = 2.0;
      bufPoolAndMeta[k4 + 1] = k / POOL_C_COUNT;
      bufPoolAndMeta[k4 + 2] = (rng() < 0.38) ? 1.0 : 0.0;
      bufPoolAndMeta[k4 + 3] = rng();
    }

    // -----------------------------------------------------------------------
    // POOL D: 2,400 Multi-Depth 3D Drifting Winter Snow & Refined Bokeh
    // -----------------------------------------------------------------------
    for (var m = 0; m < POOL_D_COUNT; m++) {
      var idxD = POOL_D_OFFSET + m;
      var m4 = idxD * 4;
      var seedD = rng();
      var isBokeh = rng() < 0.12;

      bufPoolAndMeta[m4]     = 3.0;
      bufPoolAndMeta[m4 + 1] = m / POOL_D_COUNT;
      bufPoolAndMeta[m4 + 2] = isBokeh ? 0.0 : (rng() < 0.36 ? 1.0 : 0.0);
      bufPoolAndMeta[m4 + 3] = seedD;

      bufPos0[m4]     = (rng() - 0.5) * 56.0;
      bufPos0[m4 + 1] = rng() * 19.0;
      bufPos0[m4 + 2] = (rng() - 0.5) * 48.0;
      bufPos0[m4 + 3] = 1.0;

      bufPos1[m4]     = 0.50 + rng() * 1.10;
      bufPos1[m4 + 1] = 0.20 + rng() * 0.60;
      bufPos1[m4 + 2] = 0.60 + rng() * 1.20;
      bufPos1[m4 + 3] = isBokeh ? (0.09 + 0.12 * rng()) : (0.26 + 0.32 * rng());

      bufColorSize[m4]     = rng();
      bufColorSize[m4 + 1] = 1.0;
      bufColorSize[m4 + 2] = isBokeh ? (3.8 + rng() * 4.5) : (1.05 + rng() * 1.5);
      bufColorSize[m4 + 3] = 0.0;
    }
  }

  // =========================================================================
  // PIXEL-TIGHT SKY TEXT PARTICLE SAMPLER (圣 诞 快 乐 / Custom Text)
  // =========================================================================

  var textCanvas = null;
  var textCtx = null;
  var lastSkyLayoutMode = '';
  var lastViewW = 0;
  var lastViewH = 0;

  function getSkyLayoutMode(w, h) {
    var vw = w || lastViewW || (NOEL.state && NOEL.state.width) || window.innerWidth || 1280;
    var vh = h || lastViewH || (NOEL.state && NOEL.state.height) || window.innerHeight || 720;
    var aspect = vw / Math.max(1, vh);
    if (aspect >= 1.15) return 'wide';
    if (aspect >= 0.72) return 'tablet';
    return 'phone';
  }

  function sampleCharPixels(ch, boxW, boxH) {
    if (!textCanvas) {
      textCanvas = document.createElement('canvas');
      textCtx = textCanvas.getContext('2d', { willReadFrequently: true });
    }
    textCanvas.width = boxW;
    textCanvas.height = boxH;
    textCtx.clearRect(0, 0, boxW, boxH);
    textCtx.fillStyle = '#ffffff';
    textCtx.textAlign = 'center';
    textCtx.textBaseline = 'middle';
    textCtx.font = '700 175px "Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", "SimHei", sans-serif';
    textCtx.fillText(ch, boxW * 0.5, boxH * 0.52);

    var img = textCtx.getImageData(0, 0, boxW, boxH).data;
    var pts = [];
    for (var y = 0; y < boxH; y += 2) {
      for (var x = 0; x < boxW; x += 2) {
        var alpha = img[(y * boxW + x) * 4 + 3];
        if (alpha > 110) {
          pts.push((x / boxW) - 0.5, 0.5 - (y / boxH));
        }
      }
    }
    return pts;
  }

  function populateSkyTextBuffers(rawText) {
    var str = (typeof rawText === 'string' && rawText.trim().length > 0)
      ? rawText.trim()
      : '圣诞快乐';
    var chars = Array.from(str);
    var n = chars.length;
    var rng = createRng(9876543 ^ n);

    var layoutMode = getSkyLayoutMode();
    lastSkyLayoutMode = layoutMode;

    var layouts = [];
    var zPlane = -0.8;

    if (layoutMode === 'phone') {
      if (n === 4) {
        // Arched horizontal row high above star topper for narrow 390px phone screens
        layouts.push({ ch: chars[0], cx: -4.65, cy: 13.70, w: 2.85, h: 2.85, z: zPlane });
        layouts.push({ ch: chars[1], cx: -1.55, cy: 14.35, w: 2.85, h: 2.85, z: zPlane });
        layouts.push({ ch: chars[2], cx:  1.55, cy: 14.35, w: 2.85, h: 2.85, z: zPlane });
        layouts.push({ ch: chars[3], cx:  4.65, cy: 13.70, w: 2.85, h: 2.85, z: zPlane });
      } else {
        var totalPW = Math.min(10.4, n * 2.85);
        var cPW = totalPW / Math.max(1, n);
        var cPH = Math.min(2.85, cPW);
        for (var pi = 0; pi < n; pi++) {
          var pcx = -totalPW * 0.5 + cPW * (pi + 0.5);
          layouts.push({ ch: chars[pi], cx: pcx, cy: 14.0, w: cPW, h: cPH, z: zPlane });
        }
      }
    } else if (layoutMode === 'tablet') {
      if (n === 4) {
        layouts.push({ ch: chars[0], cx: -6.8, cy: 9.2, w: 3.15, h: 3.15, z: zPlane });
        layouts.push({ ch: chars[1], cx: -3.5, cy: 9.2, w: 3.15, h: 3.15, z: zPlane });
        layouts.push({ ch: chars[2], cx:  3.5, cy: 9.2, w: 3.15, h: 3.15, z: zPlane });
        layouts.push({ ch: chars[3], cx:  6.8, cy: 9.2, w: 3.15, h: 3.15, z: zPlane });
      } else if (n >= 2 && n <= 6) {
        var tLeftN = Math.ceil(n / 2);
        var tRightN = n - tLeftN;
        var tCharS = (n <= 4) ? 3.15 : 2.55;
        for (var tli = 0; tli < tLeftN; tli++) {
          var tcxL = lerp(-7.0, -3.4, tLeftN === 1 ? 0.5 : tli / (tLeftN - 1));
          layouts.push({ ch: chars[tli], cx: tcxL, cy: 9.2, w: tCharS, h: tCharS, z: zPlane });
        }
        for (var tri = 0; tri < tRightN; tri++) {
          var tcxR = lerp(3.4, 7.0, tRightN === 1 ? 0.5 : tri / (tRightN - 1));
          layouts.push({ ch: chars[tLeftN + tri], cx: tcxR, cy: 9.2, w: tCharS, h: tCharS, z: zPlane });
        }
      } else {
        var totalTW = Math.min(14.0, n * 2.6);
        var cTW = totalTW / Math.max(1, n);
        var cTH = Math.min(3.15, cTW * 1.05);
        for (var tci = 0; tci < n; tci++) {
          var tcx = -totalTW * 0.5 + cTW * (tci + 0.5);
          layouts.push({ ch: chars[tci], cx: tcx, cy: 13.8, w: cTW, h: cTH, z: zPlane });
        }
      }
    } else {
      // Desktop ('wide')
      if (n === 4) {
        layouts.push({ ch: chars[0], cx: -9.6, cy: 8.4, w: 4.2, h: 4.2, z: zPlane });
        layouts.push({ ch: chars[1], cx: -4.7, cy: 8.4, w: 4.2, h: 4.2, z: zPlane });
        layouts.push({ ch: chars[2], cx:  4.7, cy: 8.4, w: 4.2, h: 4.2, z: zPlane });
        layouts.push({ ch: chars[3], cx:  9.6, cy: 8.4, w: 4.2, h: 4.2, z: zPlane });
      } else if (n >= 2 && n <= 6) {
        var leftN = Math.ceil(n / 2);
        var rightN = n - leftN;
        var charS = (n <= 4) ? 4.2 : 3.3;
        var centerY = 8.4;

        for (var li = 0; li < leftN; li++) {
          var cxL = lerp(-9.8, -4.5, leftN === 1 ? 0.5 : li / (leftN - 1));
          layouts.push({ ch: chars[li], cx: cxL, cy: centerY, w: charS, h: charS, z: zPlane });
        }
        for (var ri = 0; ri < rightN; ri++) {
          var cxR = lerp(4.5, 9.8, rightN === 1 ? 0.5 : ri / (rightN - 1));
          layouts.push({ ch: chars[leftN + ri], cx: cxR, cy: centerY, w: charS, h: charS, z: zPlane });
        }
      } else {
        var totalW = Math.min(20.0, n * 3.0);
        var cW = totalW / Math.max(1, n);
        var cH = Math.min(4.0, cW * 1.05);
        for (var ci = 0; ci < n; ci++) {
          var cx = -totalW * 0.5 + cW * (ci + 0.5);
          layouts.push({ ch: chars[ci], cx: cx, cy: 13.6, w: cW, h: cH, z: zPlane });
        }
      }
    }

    if (NOEL.state) {
      NOEL.state.skyTextLayout = layouts;
    }

    var allCharPts = [];
    var totalPixels = 0;
    for (var i = 0; i < layouts.length; i++) {
      var pts = sampleCharPixels(layouts[i].ch, 256, 256);
      allCharPts.push(pts);
      totalPixels += (pts.length >> 1);
    }

    var cursor = 0;
    for (var c = 0; c < layouts.length; c++) {
      var layout = layouts[c];
      var cPts = allCharPts[c];
      var cCount = cPts.length >> 1;
      var alloc = (c === layouts.length - 1)
        ? (POOL_C_COUNT - cursor)
        : Math.round((cCount / Math.max(1, totalPixels)) * POOL_C_COUNT);
      alloc = Math.max(0, Math.min(alloc, POOL_C_COUNT - cursor));

      for (var p = 0; p < alloc; p++) {
        var idx = POOL_C_OFFSET + cursor + p;
        var p4 = idx * 4;

        if (cCount === 0) {
          bufColorSize[p4 + 1] = 0.0;
          continue;
        }

        // Stratified pixel sweep so every stroke edge is filled uniformly & crisply
        var pick = (p * 7919 + Math.floor(rng() * 13)) % cCount;
        var nx = cPts[pick * 2];
        var ny = cPts[pick * 2 + 1];

        // Pixel-tight micro-jitter (<= 0.025 world units) for razor-sharp CJK readability!
        var wx = layout.cx + nx * layout.w + (rng() - 0.5) * 0.025;
        var wy = layout.cy + ny * layout.h + (rng() - 0.5) * 0.025;
        var wz = layout.z + (rng() - 0.5) * 0.08;

        bufPos0[p4]     = wx;
        bufPos0[p4 + 1] = wy;
        bufPos0[p4 + 2] = wz;
        bufPos0[p4 + 3] = c; // charIdx

        bufPos1[p4]     = layout.cx;
        bufPos1[p4 + 1] = layout.cy;
        bufPos1[p4 + 2] = layout.z;
        bufPos1[p4 + 3] = (wx - layout.cx) / Math.max(0.1, layout.w); // charNormPos

        // Cohesive arctic breeze sweeping rightward + initial buoyant lift
        bufPos2[p4]     = 1.45 + (rng() - 0.25) * 1.1;
        bufPos2[p4 + 1] = 0.55 + rng() * 0.75;
        bufPos2[p4 + 2] = (rng() - 0.5) * 1.2;
        bufPos2[p4 + 3] = Math.atan2(wy - layout.cy, wx - layout.cx);

        var isStar = bufPoolAndMeta[p4 + 2] > 0.5;
        bufColorSize[p4]     = rng();
        bufColorSize[p4 + 1] = 0.52 + 0.38 * rng();
        bufColorSize[p4 + 2] = isStar ? (1.9 + 1.3 * rng()) : (1.35 + 1.05 * rng());
        bufColorSize[p4 + 3] = 0.0;
      }
      cursor += alloc;
    }

    for (var z = cursor; z < POOL_C_COUNT; z++) {
      bufColorSize[(POOL_C_OFFSET + z) * 4 + 1] = 0.0;
    }
  }

  // =========================================================================
  // WEBGL2 RENDERER, HDR FBO PIPELINE & SHADER COMPILATION
  // =========================================================================

  var gl = null;
  var canvasEl = null;
  var ctx2dFallback = null;
  var isFallback2D = false;

  var envProg = null;
  var envVao = null;
  var envUniforms = {};

  var ptProg = null;
  var ptVao = null;
  var ptBuffers = {};
  var ptUniforms = {};

  var bloomExtractProg = null;
  var bloomExtractUniforms = {};
  var blurProg = null;
  var blurUniforms = {};
  var compositeProg = null;
  var compositeUniforms = {};

  // HDR Offscreen FBOs
  var hdrFloatSupported = false;
  var postPipelineReady = false;
  var fboW = 0, fboH = 0, fboW2 = 0, fboH2 = 0, fboW4 = 0, fboH4 = 0;
  var fboScene = null, texScene = null;
  var fboBloomA = null, texBloomA = null; // 1/2 res extract + tight halo
  var fboBloomB = null, texBloomB = null; // 1/4 res blur ping
  var fboBloomC = null, texBloomC = null; // 1/4 res blur pong (wide bloom)

  var invViewProj = new Float32Array(16);
  var lastBuiltSkyText = '';
  var manualSkyTextTriggerTime = -999;

  var stateCache = {
    time: 0,
    ambientTime: 0,
    mistAlpha: 0,
    burstMix: 0,
    burstExpand: 0,
    nebulaAlpha: 0,
    wingMix: 0,
    wingDisperse: 0,
    gatherMix: 0,
    treeMix: 0,
    weaveHeight: 0,
    weaveActive: 0,
    groundAlpha: 0,
    treeGlow: 0,
    beaconGlow: 1,
    skyTextAge: -1
  };

  function compileShader(glCtx, type, src, label) {
    var sh = glCtx.createShader(type);
    glCtx.shaderSource(sh, src);
    glCtx.compileShader(sh);
    if (!glCtx.getShaderParameter(sh, glCtx.COMPILE_STATUS)) {
      console.error('[NOEL.glScene] Shader compile error (' + label + '):', glCtx.getShaderInfoLog(sh));
      glCtx.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function linkProgram(glCtx, vertSrc, fragSrc, label) {
    var vs = compileShader(glCtx, glCtx.VERTEX_SHADER, vertSrc, label + ':VS');
    var fs = compileShader(glCtx, glCtx.FRAGMENT_SHADER, fragSrc, label + ':FS');
    if (!vs || !fs) return null;

    var prog = glCtx.createProgram();
    glCtx.attachShader(prog, vs);
    glCtx.attachShader(prog, fs);
    glCtx.linkProgram(prog);
    glCtx.deleteShader(vs);
    glCtx.deleteShader(fs);

    if (!glCtx.getProgramParameter(prog, glCtx.LINK_STATUS)) {
      console.error('[NOEL.glScene] Program link error (' + label + '):', glCtx.getProgramInfoLog(prog));
      glCtx.deleteProgram(prog);
      return null;
    }
    return prog;
  }

  function createFboTarget(w, h, useFloat) {
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    if (useFloat) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }

    var fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

    var status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);

    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(tex);
      return null;
    }
    return { fbo: fbo, tex: tex };
  }

  function destroyFboTargets() {
    if (!gl) return;
    var fbos = [fboScene, fboBloomA, fboBloomB, fboBloomC];
    var texs = [texScene, texBloomA, texBloomB, texBloomC];
    for (var i = 0; i < fbos.length; i++) {
      if (fbos[i]) gl.deleteFramebuffer(fbos[i]);
      if (texs[i]) gl.deleteTexture(texs[i]);
    }
    fboScene = fboBloomA = fboBloomB = fboBloomC = null;
    texScene = texBloomA = texBloomB = texBloomC = null;
    postPipelineReady = false;
  }

  function ensureFboTargets(pw, ph) {
    if (!gl || isFallback2D) return;
    if (!bloomExtractProg || !blurProg || !compositeProg) {
      postPipelineReady = false;
      return;
    }
    if (fboW === pw && fboH === ph && postPipelineReady) return;

    destroyFboTargets();

    fboW = pw;
    fboH = ph;
    fboW2 = Math.max(1, pw >> 1);
    fboH2 = Math.max(1, ph >> 1);
    fboW4 = Math.max(1, pw >> 2);
    fboH4 = Math.max(1, ph >> 2);

    var useFloat = hdrFloatSupported;
    var tScene = createFboTarget(fboW, fboH, useFloat);
    if (!tScene && useFloat) {
      useFloat = false;
      hdrFloatSupported = false;
      tScene = createFboTarget(fboW, fboH, false);
    }
    var tA = tScene ? createFboTarget(fboW2, fboH2, useFloat) : null;
    var tB = tA ? createFboTarget(fboW4, fboH4, useFloat) : null;
    var tC = tB ? createFboTarget(fboW4, fboH4, useFloat) : null;

    if (!tScene || !tA || !tB || !tC) {
      if (tScene) { gl.deleteFramebuffer(tScene.fbo); gl.deleteTexture(tScene.tex); }
      if (tA)     { gl.deleteFramebuffer(tA.fbo);     gl.deleteTexture(tA.tex); }
      if (tB)     { gl.deleteFramebuffer(tB.fbo);     gl.deleteTexture(tB.tex); }
      if (tC)     { gl.deleteFramebuffer(tC.fbo);     gl.deleteTexture(tC.tex); }
      postPipelineReady = false;
      return;
    }

    fboScene = tScene.fbo;  texScene = tScene.tex;
    fboBloomA = tA.fbo;     texBloomA = tA.tex;
    fboBloomB = tB.fbo;     texBloomB = tB.tex;
    fboBloomC = tC.fbo;     texBloomC = tC.tex;
    postPipelineReady = true;
  }

  function setupGLResources() {
    envProg          = linkProgram(gl, FULLSCREEN_VERT_SRC, ENV_FRAG_SRC, 'EnvPipeline');
    ptProg           = linkProgram(gl, PARTICLE_VERT_SRC, PARTICLE_FRAG_SRC, 'ParticlePipeline');
    bloomExtractProg = linkProgram(gl, FULLSCREEN_VERT_SRC, BLOOM_EXTRACT_FRAG_SRC, 'BloomExtract');
    blurProg         = linkProgram(gl, FULLSCREEN_VERT_SRC, BLUR_FRAG_SRC, 'GaussianBlur');
    compositeProg    = linkProgram(gl, FULLSCREEN_VERT_SRC, COMPOSITE_FRAG_SRC, 'HDRComposite');

    if (!envProg || !ptProg) return false;

    var extFloat = gl.getExtension('EXT_color_buffer_float');
    var extHalf  = gl.getExtension('EXT_color_buffer_half_float');
    hdrFloatSupported = !!(extFloat || extHalf);

    var envNames = [
      'uResolution', 'uTime', 'uInvViewProj', 'uCamEye', 'uHorizonY',
      'uCameraYaw', 'uCameraPitch', 'uOverlookMix', 'uAuroraIntensity',
      'uTreeGlow', 'uBeaconGlow', 'uBloomIntensity',
      'uBeatPulse', 'uBassEnergy', 'uTrebleSparkle',
      'uSkyTop', 'uSkyMid', 'uSkyHorizon', 'uIceBase',
      'uAuroraA', 'uAuroraB', 'uAuroraC', 'uTreeMid'
    ];
    for (var i = 0; i < envNames.length; i++) {
      envUniforms[envNames[i]] = gl.getUniformLocation(envProg, envNames[i]);
    }

    var ptNames = [
      'uViewProj', 'uTime', 'uAmbientTime', 'uDpr', 'uViewportHeight', 'uProjScale', 'uAspect',
      'uTreeSpin', 'uOverlookMix', 'uBloomIntensity', 'uSnowDensity', 'uReducedMotion',
      'uMistAlpha', 'uBurstMix', 'uBurstExpand', 'uNebulaAlpha', 'uWingMix', 'uWingDisperse',
      'uGatherMix', 'uTreeMix', 'uWeaveHeight', 'uWeaveActive', 'uGroundAlpha', 'uSkyTextAge',
      'uBeatPulse', 'uBassEnergy', 'uTrebleSparkle', 'uBeatWavePos',
      'uTreeCore', 'uTreeMid', 'uTreeOuter', 'uAuroraA', 'uAuroraB', 'uGarland',
      'uWingLeft', 'uWingRight'
    ];
    for (var j = 0; j < ptNames.length; j++) {
      ptUniforms[ptNames[j]] = gl.getUniformLocation(ptProg, ptNames[j]);
    }

    if (bloomExtractProg && blurProg && compositeProg) {
      bloomExtractUniforms.uSceneTex  = gl.getUniformLocation(bloomExtractProg, 'uSceneTex');
      bloomExtractUniforms.uTexelSize = gl.getUniformLocation(bloomExtractProg, 'uTexelSize');
      bloomExtractUniforms.uThreshold = gl.getUniformLocation(bloomExtractProg, 'uThreshold');
      bloomExtractUniforms.uKnee      = gl.getUniformLocation(bloomExtractProg, 'uKnee');

      blurUniforms.uTex       = gl.getUniformLocation(blurProg, 'uTex');
      blurUniforms.uDirection = gl.getUniformLocation(blurProg, 'uDirection');

      compositeUniforms.uSceneTex       = gl.getUniformLocation(compositeProg, 'uSceneTex');
      compositeUniforms.uBloomWideTex   = gl.getUniformLocation(compositeProg, 'uBloomWideTex');
      compositeUniforms.uBloomTightTex  = gl.getUniformLocation(compositeProg, 'uBloomTightTex');
      compositeUniforms.uBloomIntensity = gl.getUniformLocation(compositeProg, 'uBloomIntensity');
      compositeUniforms.uTime           = gl.getUniformLocation(compositeProg, 'uTime');
      compositeUniforms.uHdrActive      = gl.getUniformLocation(compositeProg, 'uHdrActive');
    }

    envVao = gl.createVertexArray();

    buildStaticPools();
    var initialText = (NOEL.state && NOEL.state.custom && NOEL.state.custom.skyText) || '圣诞快乐';
    populateSkyTextBuffers(initialText);
    lastBuiltSkyText = initialText;

    ptVao = gl.createVertexArray();
    gl.bindVertexArray(ptVao);

    function createAttribBuf(loc, data, usage) {
      var buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data, usage);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 0, 0);
      return buf;
    }

    ptBuffers.meta      = createAttribBuf(0, bufPoolAndMeta, gl.STATIC_DRAW);
    ptBuffers.pos0      = createAttribBuf(1, bufPos0,        gl.DYNAMIC_DRAW);
    ptBuffers.pos1      = createAttribBuf(2, bufPos1,        gl.DYNAMIC_DRAW);
    ptBuffers.pos2      = createAttribBuf(3, bufPos2,        gl.DYNAMIC_DRAW);
    ptBuffers.pos3      = createAttribBuf(4, bufPos3,        gl.STATIC_DRAW);
    ptBuffers.colorSize = createAttribBuf(5, bufColorSize,   gl.DYNAMIC_DRAW);

    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    return true;
  }

  function uploadSkyTextSlice() {
    if (!gl || isFallback2D || !ptBuffers.pos0) return;
    var byteOff = POOL_C_OFFSET * 4 * 4;
    var elemCount = POOL_C_COUNT * 4;
    var startIdx = POOL_C_OFFSET * 4;
    var endIdx = startIdx + elemCount;

    gl.bindBuffer(gl.ARRAY_BUFFER, ptBuffers.pos0);
    gl.bufferSubData(gl.ARRAY_BUFFER, byteOff, bufPos0.subarray(startIdx, endIdx));

    gl.bindBuffer(gl.ARRAY_BUFFER, ptBuffers.pos1);
    gl.bufferSubData(gl.ARRAY_BUFFER, byteOff, bufPos1.subarray(startIdx, endIdx));

    gl.bindBuffer(gl.ARRAY_BUFFER, ptBuffers.pos2);
    gl.bufferSubData(gl.ARRAY_BUFFER, byteOff, bufPos2.subarray(startIdx, endIdx));

    gl.bindBuffer(gl.ARRAY_BUFFER, ptBuffers.colorSize);
    gl.bufferSubData(gl.ARRAY_BUFFER, byteOff, bufColorSize.subarray(startIdx, endIdx));

    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  // =========================================================================
  // 2D SAFETY FALLBACK
  // =========================================================================

  function renderFallback2D() {
    if (!ctx2dFallback || !canvasEl) return;
    var w = canvasEl.width;
    var h = canvasEl.height;
    var pal = (NOEL.state && NOEL.state.palette) || {};
    var rgbStr = function (c, a) {
      if (!c) return 'rgba(10, 24, 52, ' + a + ')';
      return 'rgba(' + Math.round(c[0] * 255) + ',' + Math.round(c[1] * 255) + ',' + Math.round(c[2] * 255) + ',' + a + ')';
    };

    var grad = ctx2dFallback.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, rgbStr(pal.skyTop, 1));
    grad.addColorStop(0.55, rgbStr(pal.skyMid, 1));
    grad.addColorStop(0.75, rgbStr(pal.skyHorizon, 1));
    grad.addColorStop(1.0, rgbStr(pal.iceBase, 1));
    ctx2dFallback.fillStyle = grad;
    ctx2dFallback.fillRect(0, 0, w, h);
  }

  // =========================================================================
  // PUBLIC API METHODS
  // =========================================================================

  function init(canvas) {
    canvasEl = canvas || document.getElementById('gl-canvas');
    if (!canvasEl) {
      console.warn('[NOEL.glScene] #gl-canvas not found');
      return;
    }

    var opts = {
      alpha: false,
      antialias: true,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false
    };

    gl = canvasEl.getContext('webgl2', opts);
    if (!gl || !setupGLResources()) {
      console.warn('[NOEL.glScene] WebGL2 unavailable, activating silent 2D sky fallback');
      isFallback2D = true;
      ctx2dFallback = canvasEl.getContext('2d');
    } else {
      isFallback2D = false;
      canvasEl.addEventListener('webglcontextlost', function (e) {
        e.preventDefault();
        destroyFboTargets();
      }, false);
      canvasEl.addEventListener('webglcontextrestored', function () {
        setupGLResources();
        if (canvasEl) ensureFboTargets(canvasEl.width, canvasEl.height);
      }, false);
    }

    if (NOEL.events && typeof NOEL.events.on === 'function') {
      NOEL.events.on('replay', function () {
        manualSkyTextTriggerTime = -999;
      });
      NOEL.events.on('sky-text', function (payload) {
        triggerSkyText(payload && payload.text);
      });
    }

    var st = NOEL.state || {};
    resize(st.width || window.innerWidth, st.height || window.innerHeight, st.dpr || window.devicePixelRatio || 1);
  }

  function resize(w, h, dpr) {
    if (!canvasEl) return;
    if (w > 0 && h > 0) {
      lastViewW = w;
      lastViewH = h;
    }
    var scale = clamp(dpr || 1, 1, 3.0);
    var pw = Math.max(1, Math.round(w * scale));
    var ph = Math.max(1, Math.round(h * scale));
    if (canvasEl.width !== pw || canvasEl.height !== ph) {
      canvasEl.width = pw;
      canvasEl.height = ph;
    }
    if (gl && !isFallback2D) {
      gl.viewport(0, 0, pw, ph);
      ensureFboTargets(pw, ph);
    }
    var nextMode = getSkyLayoutMode(w, h);
    if (nextMode !== lastSkyLayoutMode && ptBuffers.pos0) {
      rebuildSkyText(lastBuiltSkyText, true);
    }
  }

  function rebuildSkyText(str, force) {
    var nextText = (typeof str === 'string' && str.trim().length > 0)
      ? str.trim()
      : ((NOEL.state && NOEL.state.custom && NOEL.state.custom.skyText) || '圣诞快乐');
    if (!force && nextText === lastBuiltSkyText) return;
    lastBuiltSkyText = nextText;
    populateSkyTextBuffers(nextText);
    uploadSkyTextSlice();
  }

  function triggerSkyText(str) {
    if (typeof str === 'string' && str.trim().length > 0) {
      if (NOEL.state && NOEL.state.custom) {
        NOEL.state.custom.skyText = str.trim();
      }
      rebuildSkyText(str.trim());
    }
    var now = (NOEL.timeline && typeof NOEL.timeline.time === 'number') ? NOEL.timeline.time : 0;
    manualSkyTextTriggerTime = now;
    if (NOEL.state) {
      NOEL.state.skyTextLastTriggerTime = now;
    }
  }

  function update(dt, t) {
    var time = (typeof t === 'number') ? t : ((NOEL.timeline && NOEL.timeline.time) || 0);
    var ambientTime = (NOEL.state && typeof NOEL.state.ambientTime === 'number')
      ? NOEL.state.ambientTime : time;
    var started = !(NOEL.state && NOEL.state.started === false);

    stateCache.time = time;
    stateCache.ambientTime = ambientTime;

    var customText = (NOEL.state && NOEL.state.custom && NOEL.state.custom.skyText) || '圣诞快乐';
    if (customText.trim() && customText.trim() !== lastBuiltSkyText) {
      rebuildSkyText(customText);
    }

    if (!started) {
      // Waiting screen (intro_001): Pool A & Pool B completely hidden; sky/aurora/snow breathe!
      stateCache.mistAlpha = 0.0;
      stateCache.burstMix = 0.0;
      stateCache.burstExpand = 0.0;
      stateCache.nebulaAlpha = 0.0;
      stateCache.wingMix = 0.0;
      stateCache.wingDisperse = 0.0;
      stateCache.treeMix = 0.0;
      stateCache.gatherMix = 0.0;
      stateCache.weaveActive = 0.0;
      stateCache.weaveHeight = 0.0;
      stateCache.groundAlpha = 0.0;
      stateCache.beaconGlow = 0.85;
      stateCache.treeGlow = 0.0;
      stateCache.skyTextAge = -1.0;
      if (NOEL.state) {
        NOEL.state.skyTextAge = -1.0;
      }
      return;
    }

    // Beat-Synced Liquid-Silk 10-Act Choreography:
    // Waiting & Act 1-2 (< 2.88s): Pool A completely hidden so crisp FX ribbons shine
    // Seamless Heart-to-Snowflake birth fade-in across 2.90-3.28s
    stateCache.mistAlpha = smoothstep(2.88, 3.28, time);

    // Act 3 (3.00-4.75s): Heart -> Dreamy Lacy 3D Crystal Snowflake
    stateCache.burstMix    = smoothstep(2.98, 3.12, time);
    stateCache.burstExpand = 1.0;
    stateCache.nebulaAlpha = smoothstep(3.00, 4.25, time);

    // Act 4 (4.68-6.40s): Snowflake -> Giant Planar Faceted Christmas Star
    stateCache.wingMix      = smoothstep(4.68, 5.75, time);
    stateCache.wingDisperse = 0.0;

    // Act 5-6 (6.16-8.75s): Star-to-Tree Liquid Cascade -> Lush 2K Pine Tree (locked to Drop 2 at 6.99s)
    stateCache.treeMix     = smoothstep(6.16, 6.24, time);
    stateCache.gatherMix   = smoothstep(6.18, 7.65, time);
    stateCache.weaveActive = (time >= 6.99 && time < 8.85) ? 1.0 : 0.0;
    stateCache.weaveHeight = smoothstep(6.99, 8.75, time);

    // Pool B Starry Sea: clean dark reflective ice during Waiting & Acts 1-5; blooms at 6.0-8.5s
    stateCache.groundAlpha = clamp(0.46 * smoothstep(6.00, 8.50, time) + 0.14 * smoothstep(8.50, 12.0, time), 0.0, 0.60);

    stateCache.beaconGlow = (1.0 - smoothstep(2.80, 4.50, time)) * smoothstep(0.02, 0.45, time);
    stateCache.treeGlow   = smoothstep(6.18, 8.40, time);

    var extTrig = (NOEL.state && typeof NOEL.state.skyTextLastTriggerTime === 'number')
      ? NOEL.state.skyTextLastTriggerTime : -999;
    var bestTrig = -999;
    var candidates = [16.36, 29.15, manualSkyTextTriggerTime, extTrig];
    for (var i = 0; i < candidates.length; i++) {
      var cand = candidates[i];
      if (cand >= 0 && cand <= time && cand > bestTrig) {
        bestTrig = cand;
      }
    }
    stateCache.skyTextAge = (bestTrig >= 0) ? (time - bestTrig) : -1.0;
    if (NOEL.state) {
      NOEL.state.skyTextAge = stateCache.skyTextAge;
    }
  }

  function render() {
    if (!canvasEl) return;
    if (isFallback2D || !gl) {
      renderFallback2D();
      return;
    }

    var st = NOEL.state || {};
    var cam = NOEL.camera;
    var pal = st.palette || (NOEL.THEMES && NOEL.THEMES.aurora) || {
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
      garland: [1.0, 0.85, 0.52],
      wingLeft: [0.82, 0.54, 0.99],
      wingRight: [0.38, 0.95, 0.92]
    };

    var custom = st.custom || {};
    var pw = canvasEl.width;
    var ph = canvasEl.height;
    var aspect = pw / Math.max(1, ph);
    var dpr = clamp(st.dpr || 1, 1, 3.0);
    var bloomIntensity = custom.bloomIntensity != null ? custom.bloomIntensity : 1.0;

    ensureFboTargets(pw, ph);

    var viewProj = cam && typeof cam.getViewProjectionMatrix === 'function'
      ? cam.getViewProjectionMatrix(aspect)
      : new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    invertMat4(invViewProj, viewProj);

    var eye = (cam && typeof cam.getEyePosition === 'function')
      ? cam.getEyePosition()
      : [0, 7.0, 21.2];
    var horizonY = (cam && typeof cam.getHorizonNormY === 'function')
      ? cam.getHorizonNormY(st.height || (ph / dpr))
      : 0.65;
    var fovRad = (cam && cam.fovRad) ? cam.fovRad : (42 * Math.PI / 180);
    var projScale = (ph * 0.5) / Math.tan(fovRad * 0.5);

    // -----------------------------------------------------------------------
    // PASS 1: Render Scene (Environment + 56,000 Particles) to HDR FBO (or screen)
    // -----------------------------------------------------------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, postPipelineReady ? fboScene : null);
    gl.viewport(0, 0, pw, ph);

    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);

    gl.useProgram(envProg);
    gl.bindVertexArray(envVao);

    gl.uniform2f(envUniforms.uResolution, pw, ph);
    gl.uniform1f(envUniforms.uTime, stateCache.ambientTime);
    gl.uniformMatrix4fv(envUniforms.uInvViewProj, false, invViewProj);
    gl.uniform3f(envUniforms.uCamEye, eye[0], eye[1], eye[2]);
    gl.uniform1f(envUniforms.uHorizonY, horizonY);
    gl.uniform1f(envUniforms.uCameraYaw, (cam && cam.yaw) || 0);
    gl.uniform1f(envUniforms.uCameraPitch, (cam && cam.pitch) || 0.075);
    gl.uniform1f(envUniforms.uOverlookMix, st.overlookMix || 0);
    gl.uniform1f(envUniforms.uAuroraIntensity, custom.auroraIntensity != null ? custom.auroraIntensity : 1.0);
    gl.uniform1f(envUniforms.uTreeGlow, stateCache.treeGlow);
    gl.uniform1f(envUniforms.uBeaconGlow, stateCache.beaconGlow);
    gl.uniform1f(envUniforms.uBloomIntensity, bloomIntensity);

    var beatActive = Boolean(st.started && !st.reducedMotion && st.beat);
    var beatPulse = beatActive ? (st.beat.pulse || 0) : 0;
    var beatBass = beatActive ? (st.beat.bass || 0) : 0;
    var beatTreble = beatActive ? (st.beat.treble || 0) : 0;
    var beatWavePos = beatActive ? (st.beat.wavePos || 0) : 0;

    gl.uniform1f(envUniforms.uBeatPulse, beatPulse);
    gl.uniform1f(envUniforms.uBassEnergy, beatBass);
    gl.uniform1f(envUniforms.uTrebleSparkle, beatTreble);

    gl.uniform3fv(envUniforms.uSkyTop, pal.skyTop);
    gl.uniform3fv(envUniforms.uSkyMid, pal.skyMid);
    gl.uniform3fv(envUniforms.uSkyHorizon, pal.skyHorizon);
    gl.uniform3fv(envUniforms.uIceBase, pal.iceBase);
    gl.uniform3fv(envUniforms.uAuroraA, pal.auroraA);
    gl.uniform3fv(envUniforms.uAuroraB, pal.auroraB);
    gl.uniform3fv(envUniforms.uAuroraC, pal.auroraC);
    gl.uniform3fv(envUniforms.uTreeMid, pal.treeMid);

    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

    gl.useProgram(ptProg);
    gl.bindVertexArray(ptVao);

    gl.uniformMatrix4fv(ptUniforms.uViewProj, false, viewProj);
    gl.uniform1f(ptUniforms.uTime, stateCache.time);
    gl.uniform1f(ptUniforms.uAmbientTime, stateCache.ambientTime);
    gl.uniform1f(ptUniforms.uDpr, dpr);
    gl.uniform1f(ptUniforms.uViewportHeight, ph);
    gl.uniform1f(ptUniforms.uProjScale, projScale);
    gl.uniform1f(ptUniforms.uAspect, aspect);
    gl.uniform1f(ptUniforms.uTreeSpin, st.treeSpin || 0);
    gl.uniform1f(ptUniforms.uOverlookMix, st.overlookMix || 0);
    gl.uniform1f(ptUniforms.uBloomIntensity, bloomIntensity);
    gl.uniform1f(ptUniforms.uSnowDensity, custom.snowDensity != null ? custom.snowDensity : 1.0);
    gl.uniform1f(ptUniforms.uReducedMotion, st.reducedMotion ? 1.0 : 0.0);

    gl.uniform1f(ptUniforms.uMistAlpha, stateCache.mistAlpha);
    gl.uniform1f(ptUniforms.uBurstMix, stateCache.burstMix);
    gl.uniform1f(ptUniforms.uBurstExpand, stateCache.burstExpand);
    gl.uniform1f(ptUniforms.uNebulaAlpha, stateCache.nebulaAlpha);
    gl.uniform1f(ptUniforms.uWingMix, stateCache.wingMix);
    gl.uniform1f(ptUniforms.uWingDisperse, stateCache.wingDisperse);
    gl.uniform1f(ptUniforms.uGatherMix, stateCache.gatherMix);
    gl.uniform1f(ptUniforms.uTreeMix, stateCache.treeMix);
    gl.uniform1f(ptUniforms.uWeaveHeight, stateCache.weaveHeight);
    gl.uniform1f(ptUniforms.uWeaveActive, stateCache.weaveActive);
    gl.uniform1f(ptUniforms.uGroundAlpha, stateCache.groundAlpha);
    gl.uniform1f(ptUniforms.uSkyTextAge, stateCache.skyTextAge);
    gl.uniform1f(ptUniforms.uBeatPulse, beatPulse);
    gl.uniform1f(ptUniforms.uBassEnergy, beatBass);
    gl.uniform1f(ptUniforms.uTrebleSparkle, beatTreble);
    gl.uniform1f(ptUniforms.uBeatWavePos, beatWavePos);

    gl.uniform3fv(ptUniforms.uTreeCore, pal.treeCore);
    gl.uniform3fv(ptUniforms.uTreeMid, pal.treeMid);
    gl.uniform3fv(ptUniforms.uTreeOuter, pal.treeOuter);
    gl.uniform3fv(ptUniforms.uAuroraA, pal.auroraA);
    gl.uniform3fv(ptUniforms.uAuroraB, pal.auroraB);
    gl.uniform3fv(ptUniforms.uGarland, pal.garland);
    gl.uniform3fv(ptUniforms.uWingLeft, pal.wingLeft);
    gl.uniform3fv(ptUniforms.uWingRight, pal.wingRight);

    gl.drawArrays(gl.POINTS, 0, TOTAL_PARTICLES);

    if (!postPipelineReady) {
      gl.bindVertexArray(null);
      return;
    }

    // -----------------------------------------------------------------------
    // PASS 2-4: Selective Bloom Extract (1/2) + Dual Separable Gaussian Blur (1/4)
    // -----------------------------------------------------------------------
    gl.disable(gl.BLEND);
    gl.bindVertexArray(envVao);

    // Pass 2: Extract highlights > 0.72 into 1/2-res fboBloomA
    gl.bindFramebuffer(gl.FRAMEBUFFER, fboBloomA);
    gl.viewport(0, 0, fboW2, fboH2);
    gl.useProgram(bloomExtractProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texScene);
    gl.uniform1i(bloomExtractUniforms.uSceneTex, 0);
    gl.uniform2f(bloomExtractUniforms.uTexelSize, 1.0 / pw, 1.0 / ph);
    gl.uniform1f(bloomExtractUniforms.uThreshold, 0.96);
    gl.uniform1f(bloomExtractUniforms.uKnee, 0.28);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Pass 3: Horizontal Gaussian blur (texBloomA -> fboBloomB at 1/4 res)
    gl.bindFramebuffer(gl.FRAMEBUFFER, fboBloomB);
    gl.viewport(0, 0, fboW4, fboH4);
    gl.useProgram(blurProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texBloomA);
    gl.uniform1i(blurUniforms.uTex, 0);
    gl.uniform2f(blurUniforms.uDirection, 1.25 / fboW4, 0.0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Pass 4: Vertical Gaussian blur (texBloomB -> fboBloomC at 1/4 res)
    gl.bindFramebuffer(gl.FRAMEBUFFER, fboBloomC);
    gl.viewport(0, 0, fboW4, fboH4);
    gl.bindTexture(gl.TEXTURE_2D, texBloomB);
    gl.uniform2f(blurUniforms.uDirection, 0.0, 1.25 / fboH4);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // -----------------------------------------------------------------------
    // PASS 5: Composite Full-Res HDR + Bloom -> ACES Filmic Tone Map to Screen
    // -----------------------------------------------------------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, pw, ph);
    gl.useProgram(compositeProg);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texScene);
    gl.uniform1i(compositeUniforms.uSceneTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, texBloomC);
    gl.uniform1i(compositeUniforms.uBloomWideTex, 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, texBloomA);
    gl.uniform1i(compositeUniforms.uBloomTightTex, 2);

    gl.uniform1f(compositeUniforms.uBloomIntensity, bloomIntensity);
    gl.uniform1f(compositeUniforms.uTime, stateCache.ambientTime);
    gl.uniform1f(compositeUniforms.uHdrActive, hdrFloatSupported ? 1.0 : 0.0);

    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindVertexArray(null);
  }

  var glSceneApi = {
    init: init,
    resize: resize,
    update: update,
    render: render,
    triggerSkyText: triggerSkyText,
    rebuildSkyText: rebuildSkyText,
    particleCount: TOTAL_PARTICLES
  };

  Object.defineProperty(glSceneApi, 'webglActive', {
    enumerable: true,
    get: function () { return !isFallback2D && !!gl; }
  });

  Object.defineProperty(glSceneApi, 'hdrActive', {
    enumerable: true,
    get: function () { return !isFallback2D && !!gl && postPipelineReady && hdrFloatSupported; }
  });

  NOEL.glScene = glSceneApi;
})(window);
