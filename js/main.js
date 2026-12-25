(function (global) {
  'use strict';

  var errors = [];
  var errorKeys = Object.create(null);

  function recordError(moduleName, phase, err) {
    var message = err && err.message ? err.message : String(err);
    var key = moduleName + ':' + phase + ':' + message;
    if (!errorKeys[key]) {
      errorKeys[key] = true;
      errors.push({
        module: moduleName,
        phase: phase,
        message: message
      });
      if (global.console && global.console.error) {
        global.console.error('[NOEL:' + moduleName + ':' + phase + ']', err);
      }
    }
  }

  var glCanvas = null;
  var fxCanvas = null;
  var webglActive = false;
  var fps = 60;
  var lastFrameMs = 0;
  var rafId = 0;
  var resizeObserver = null;

  function safeCall(moduleName, phase, fn, a, b, c) {
    if (typeof fn !== 'function') return undefined;
    try {
      return fn(a, b, c);
    } catch (err) {
      recordError(moduleName, phase, err);
      return undefined;
    }
  }

  function computeEffectiveDpr(w, h, quality) {
    var nativeDpr = Math.max(1, global.devicePixelRatio || 1);
    var isMobileOrTablet = w <= 1024 || Boolean(global.matchMedia && global.matchMedia('(pointer: coarse)').matches);
    var dpr;

    if (isMobileOrTablet) {
      if (quality === 'smooth') {
        dpr = Math.min(nativeDpr, 1.15);
      } else if (quality === 'hd') {
        dpr = Math.min(nativeDpr, 1.5);
      } else {
        dpr = Math.min(Math.max(nativeDpr, 1.5), 2.0);
      }
    } else {
      if (quality === 'smooth') {
        dpr = Math.min(nativeDpr, 1.25);
      } else if (quality === 'hd') {
        dpr = Math.min(Math.max(nativeDpr, 1920 / Math.max(w, 1)), 2.0);
      } else {
        var targetScale = Math.max(nativeDpr, 2560 / Math.max(w, 1), 1440 / Math.max(h, 1));
        dpr = Math.min(targetScale, 2.5);
      }
    }

    var pxW = Math.max(1, Math.round(w * dpr));
    var pxH = Math.max(1, Math.round(h * dpr));
    var maxDim = isMobileOrTablet ? 2560 : 3840;
    if (pxW > maxDim || pxH > maxDim) {
      var clampRatio = Math.min(maxDim / pxW, maxDim / pxH);
      dpr *= clampRatio;
      pxW = Math.max(1, Math.round(w * dpr));
      pxH = Math.max(1, Math.round(h * dpr));
    }

    if (isMobileOrTablet) {
      var maxPixels = 2560 * 1440;
      if (pxW * pxH > maxPixels) {
        var areaRatio = Math.sqrt(maxPixels / (pxW * pxH));
        dpr *= areaRatio;
        pxW = Math.max(1, Math.round(w * dpr));
        pxH = Math.max(1, Math.round(h * dpr));
      }
    }

    return { dpr: dpr, pxW: pxW, pxH: pxH };
  }

  function getViewportSize() {
    var NOEL = global.NOEL;
    var docEl = document.documentElement;
    var w = Math.max(1, global.innerWidth || (docEl && docEl.clientWidth) || 1280);
    var h = Math.max(1, global.innerHeight || (docEl && docEl.clientHeight) || 720);
    var quality = (NOEL && NOEL.state && NOEL.state.custom && NOEL.state.custom.quality) || '2k';
    var scaled = computeEffectiveDpr(w, h, quality);
    return {
      w: w,
      h: h,
      dpr: scaled.dpr,
      pxW: scaled.pxW,
      pxH: scaled.pxH
    };
  }

  function applyCanvasSize(canvas, w, h, pxW, pxH) {
    if (!canvas) return;
    if (canvas.width !== pxW) canvas.width = pxW;
    if (canvas.height !== pxH) canvas.height = pxH;
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
  }

  function handleResize() {
    var NOEL = global.NOEL;
    if (!NOEL) return;

    var size = getViewportSize();
    NOEL.state.width = size.w;
    NOEL.state.height = size.h;
    NOEL.state.dpr = size.dpr;
    NOEL.state.renderScale = size.dpr;
    NOEL.state.renderWidth = size.pxW;
    NOEL.state.renderHeight = size.pxH;

    NOEL.camera.update(0, NOEL.timeline.time, NOEL.state, true);

    applyCanvasSize(glCanvas, size.w, size.h, size.pxW, size.pxH);
    applyCanvasSize(fxCanvas, size.w, size.h, size.pxW, size.pxH);

    if (NOEL.glScene && typeof NOEL.glScene.resize === 'function') {
      safeCall('glScene', 'resize', NOEL.glScene.resize, size.w, size.h, size.dpr);
    }
    if (NOEL.fxCanvas && typeof NOEL.fxCanvas.resize === 'function') {
      safeCall('fxCanvas', 'resize', NOEL.fxCanvas.resize, size.w, size.h, size.dpr);
    }
  }

  function stepModulesAndRender(dt, advanceTimeline) {
    var NOEL = global.NOEL;
    if (!NOEL) return;

    if (advanceTimeline) {
      NOEL.timeline.update(dt);
    }

    NOEL.core.updatePalette(dt, false);
    NOEL.camera.update(dt, NOEL.timeline.time, NOEL.state, false);

    var t = NOEL.timeline.time;

    if (NOEL.glScene) {
      safeCall('glScene', 'update', NOEL.glScene.update, dt, t);
    }
    if (NOEL.fxCanvas) {
      safeCall('fxCanvas', 'update', NOEL.fxCanvas.update, dt, t);
    }
    if (NOEL.ui) {
      safeCall('ui', 'update', NOEL.ui.update, dt, t);
    }
    if (NOEL.audio) {
      safeCall('audio', 'update', NOEL.audio.update, dt, t);
    }

    if (NOEL.glScene && typeof NOEL.glScene.render === 'function') {
      safeCall('glScene', 'render', NOEL.glScene.render);
    }
    if (NOEL.fxCanvas) {
      safeCall('fxCanvas', 'render', NOEL.fxCanvas.render);
    }
  }

  function renderImmediate(dt) {
    var NOEL = global.NOEL;
    if (!NOEL) return;
    var stepDt = typeof dt === 'number' ? dt : 0;
    var t = NOEL.timeline.time;

    if (NOEL.glScene) {
      safeCall('glScene', 'update', NOEL.glScene.update, stepDt, t);
    }
    if (NOEL.fxCanvas) {
      safeCall('fxCanvas', 'update', NOEL.fxCanvas.update, stepDt, t);
    }
    if (NOEL.ui) {
      safeCall('ui', 'update', NOEL.ui.update, stepDt, t);
      safeCall('ui', 'syncControls', NOEL.ui.syncControls);
    }

    if (NOEL.glScene && typeof NOEL.glScene.render === 'function') {
      safeCall('glScene', 'render', NOEL.glScene.render);
    }
    if (NOEL.fxCanvas) {
      safeCall('fxCanvas', 'render', NOEL.fxCanvas.render);
    }
  }

  function loop(nowMs) {
    rafId = global.requestAnimationFrame(loop);

    if (!lastFrameMs) {
      lastFrameMs = nowMs;
      return;
    }

    var rawDt = (nowMs - lastFrameMs) * 0.001;
    lastFrameMs = nowMs;

    if (rawDt > 0.0005) {
      var instFps = Math.min(240, 1 / rawDt);
      fps = fps * 0.9 + instFps * 0.1;
    }

    var dt = Math.min(Math.max(rawDt, 0), 0.05);
    stepModulesAndRender(dt, true);
  }

  function getParticleCount() {
    var NOEL = global.NOEL;
    if (!NOEL || !NOEL.glScene) return 0;
    if (typeof NOEL.glScene.getParticleCount === 'function') {
      return NOEL.glScene.getParticleCount() || 0;
    }
    if (typeof NOEL.glScene.particleCount === 'number') {
      return NOEL.glScene.particleCount;
    }
    return 0;
  }

  function isWebglActive() {
    var NOEL = global.NOEL;
    if (!webglActive || !NOEL || !NOEL.glScene) return false;
    if (typeof NOEL.glScene.isActive === 'function') {
      return Boolean(NOEL.glScene.isActive());
    }
    if (typeof NOEL.glScene.webglActive === 'boolean') {
      return NOEL.glScene.webglActive;
    }
    return true;
  }

  function exportSnapshot() {
    var NOEL = global.NOEL;
    var targetW = 2560;
    var targetH = 1440;
    try {
      var offscreen = document.createElement('canvas');
      offscreen.width = targetW;
      offscreen.height = targetH;
      var ctx = offscreen.getContext('2d');
      if (!ctx) return false;

      // Guarantee freshly rendered WebGL2 & FX frames in the same synchronous turn
      renderImmediate(0);

      ctx.fillStyle = (NOEL && NOEL.color && NOEL.state && NOEL.state.palette)
        ? NOEL.color.rgba(NOEL.state.palette.skyTop, 1)
        : '#030816';
      ctx.fillRect(0, 0, targetW, targetH);

      var drawLayer = function (src) {
        if (!src || !src.width || !src.height) return;
        var scale = Math.max(targetW / src.width, targetH / src.height);
        var dw = src.width * scale;
        var dh = src.height * scale;
        var dx = (targetW - dw) * 0.5;
        var dy = (targetH - dh) * 0.5;
        ctx.drawImage(src, dx, dy, dw, dh);
      };

      drawLayer(glCanvas);
      drawLayer(fxCanvas);

      var triggerDownload = function (href, revoke) {
        var link = document.createElement('a');
        link.download = 'noel-christmas-tree-2k.png';
        link.href = href;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        if (revoke && global.URL && typeof global.URL.revokeObjectURL === 'function') {
          global.setTimeout(function () {
            global.URL.revokeObjectURL(href);
          }, 4000);
        }
      };

      if (typeof offscreen.toBlob === 'function' && global.URL && typeof global.URL.createObjectURL === 'function') {
        offscreen.toBlob(function (blob) {
          if (blob) {
            triggerDownload(global.URL.createObjectURL(blob), true);
          } else {
            triggerDownload(offscreen.toDataURL('image/png'), false);
          }
        }, 'image/png');
      } else {
        triggerDownload(offscreen.toDataURL('image/png'), false);
      }

      return { width: targetW, height: targetH, ok: true };
    } catch (err) {
      recordError('main', 'exportSnapshot', err);
      return false;
    }
  }

  function getStats() {
    var NOEL = global.NOEL;
    var audioPlaying = false;
    if (NOEL && NOEL.audio) {
      audioPlaying = typeof NOEL.audio.isPlaying === 'function'
        ? Boolean(NOEL.audio.isPlaying())
        : Boolean(NOEL.audio.isPlaying);
    }
    return {
      time: NOEL ? Number(NOEL.timeline.time.toFixed(4)) : 0,
      act: NOEL ? NOEL.timeline.act : 0,
      started: NOEL ? Boolean(NOEL.state.started) : false,
      fps: Math.round(fps * 10) / 10,
      themeId: NOEL ? NOEL.state.themeId : 'aurora',
      viewMode: NOEL ? NOEL.state.viewMode : 'hero',
      overlookMix: NOEL ? Number((NOEL.state.overlookMix || 0).toFixed(3)) : 0,
      gyroActive: NOEL && NOEL.state.gyro ? Boolean(NOEL.state.gyro.active) : false,
      quality: NOEL ? NOEL.state.custom.quality : '2k',
      renderWidth: NOEL ? NOEL.state.renderWidth : 2560,
      renderHeight: NOEL ? NOEL.state.renderHeight : 1440,
      renderScale: NOEL ? Number((NOEL.state.renderScale || 1).toFixed(4)) : 2,
      deviceClass: NOEL ? NOEL.state.deviceClass : 'desktop',
      isPortrait: NOEL ? Boolean(NOEL.state.isPortrait) : false,
      muted: NOEL ? Boolean(NOEL.state.muted) : false,
      audioPlaying: audioPlaying,
      webglActive: isWebglActive(),
      particleCount: getParticleCount(),
      beatPulse: NOEL && NOEL.state && NOEL.state.beat ? Number((NOEL.state.beat.pulse || 0).toFixed(4)) : 0,
      studioOpen: (function () {
        var sp = document.getElementById('studio-panel');
        if (!sp) return false;
        try { return sp.matches(':popover-open') || sp.classList.contains('is-open'); } catch (e) { return sp.classList.contains('is-open'); }
      })(),
      errors: errors.slice()
    };
  }

  global.__NOEL_QA__ = {
    start: function () {
      var NOEL = global.NOEL;
      if (!NOEL) return getStats();
      NOEL.timeline.start();
      renderImmediate(0);
      return getStats();
    },

    seek: function (t) {
      var NOEL = global.NOEL;
      if (!NOEL) return getStats();
      NOEL.timeline.seek(t);
      renderImmediate(0);
      return getStats();
    },

    setTheme: function (id) {
      var NOEL = global.NOEL;
      if (!NOEL || !NOEL.THEMES[id]) return NOEL ? NOEL.state.themeId : 'aurora';
      NOEL.state.themeId = id;
      NOEL.core.snapPalette();
      NOEL.events.emit('theme-change', id);
      renderImmediate(0);
      return id;
    },

    setView: function (mode, snap) {
      var NOEL = global.NOEL;
      if (!NOEL) return 'hero';
      if (mode !== 'hero' && mode !== 'overlook') {
        return NOEL.state.viewMode;
      }
      var shouldSnap = snap === undefined ? true : Boolean(snap);
      NOEL.state.viewMode = mode;
      NOEL.state.userTookControl = true;
      if (shouldSnap) {
        NOEL.state.overlookMix = mode === 'overlook' ? 1 : 0;
        NOEL.camera.update(0, NOEL.timeline.time, NOEL.state, true);
      }
      NOEL.events.emit('view-change', mode);
      renderImmediate(0);
      return mode;
    },

    triggerSkyText: function (str) {
      var NOEL = global.NOEL;
      if (!NOEL) return false;
      var text = (typeof str === 'string' && str.trim()) ? str.trim() : (NOEL.state.custom.skyText || '圣诞快乐');
      NOEL.state.custom.skyText = text;
      NOEL.state.skyTextTriggerCount += 1;
      NOEL.state.skyTextLastTriggerTime = NOEL.timeline.time;

      if (NOEL.events.hasListeners('sky-text')) {
        NOEL.events.emit('sky-text', { text: text, source: 'qa' });
      } else if (NOEL.glScene && typeof NOEL.glScene.triggerSkyText === 'function') {
        safeCall('glScene', 'triggerSkyText', NOEL.glScene.triggerSkyText, text);
      }

      renderImmediate(0.016);
      return true;
    },

    exportSnapshot: exportSnapshot,
    getStats: getStats
  };

  function boot() {
    var NOEL = global.NOEL;
    if (!NOEL) {
      recordError('core', 'boot', new Error('window.NOEL is not initialized'));
      return;
    }

    NOEL.exportSnapshot = exportSnapshot;
    if (NOEL.core) {
      NOEL.core.export2KSnapshot = exportSnapshot;
    }

    glCanvas = document.getElementById('gl-canvas');
    fxCanvas = document.getElementById('fx-canvas');

    var initSize = getViewportSize();
    NOEL.state.width = initSize.w;
    NOEL.state.height = initSize.h;
    NOEL.state.dpr = initSize.dpr;
    NOEL.state.renderScale = initSize.dpr;
    NOEL.state.renderWidth = initSize.pxW;
    NOEL.state.renderHeight = initSize.pxH;

    applyCanvasSize(glCanvas, initSize.w, initSize.h, initSize.pxW, initSize.pxH);
    applyCanvasSize(fxCanvas, initSize.w, initSize.h, initSize.pxW, initSize.pxH);

    NOEL.events.on('quality-change', function (payload) {
      var q = typeof payload === 'string' ? payload : (payload && payload.quality);
      if (q !== '2k' && q !== 'hd' && q !== 'smooth') return;
      NOEL.state.custom.quality = q;
      handleResize();
      renderImmediate(0);
    });

    if (NOEL.glScene && typeof NOEL.glScene.init === 'function') {
      try {
        var glResult = NOEL.glScene.init(glCanvas);
        webglActive = glResult !== false;
        if (!webglActive) {
          recordError('glScene', 'init', new Error('WebGL2 initialization returned false; running 2D fallback'));
        }
      } catch (err) {
        webglActive = false;
        recordError('glScene', 'init', err);
      }
    }

    if (NOEL.fxCanvas && typeof NOEL.fxCanvas.init === 'function') {
      safeCall('fxCanvas', 'init', NOEL.fxCanvas.init, fxCanvas);
    }

    if (NOEL.ui && typeof NOEL.ui.init === 'function') {
      safeCall('ui', 'init', NOEL.ui.init);
    }

    if (NOEL.audio && typeof NOEL.audio.init === 'function') {
      safeCall('audio', 'init', NOEL.audio.init);
    }

    handleResize();

    global.addEventListener('resize', handleResize);
    if (typeof global.ResizeObserver === 'function' && document.documentElement) {
      try {
        resizeObserver = new global.ResizeObserver(function () {
          handleResize();
        });
        resizeObserver.observe(document.documentElement);
      } catch (err) {
        recordError('main', 'ResizeObserver', err);
      }
    }

    // Render initial frame at t = 0 immediately before first rAF tick
    renderImmediate(0);
    lastFrameMs = 0;
    rafId = global.requestAnimationFrame(loop);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})(window);
