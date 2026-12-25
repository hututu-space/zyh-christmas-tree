(function (global) {
  'use strict';

  var NOEL = global.NOEL = global.NOEL || {};

  var DEFAULT_CODE_LINES = [
    { num: 1,  text: '// Aurora on ice',            start: 0.00, end: 0.00 },
    { num: 2,  text: 'const tree = new Pine();',    start: 0.00, end: 0.00 },
    { num: 3,  text: '',                            start: 0.00, end: 0.00 },
    { num: 4,  text: 'const light = ice.spark();',  start: 0.06, end: 0.96 },
    { num: 5,  text: 'await light.traceLove();',    start: 1.02, end: 1.97 },
    { num: 6,  text: 'const dust = light.burst();', start: 2.02, end: 2.98 },
    { num: 7,  text: 'dust.unfold(aurora);',        start: 3.03, end: 3.74 },
    { num: 8,  text: 'tree.gather(dust);',          start: 3.80, end: 4.72 },
    { num: 9,  text: 'await tree.weave();',         start: 4.78, end: 5.47 },
    { num: 10, text: '',                            start: 5.50, end: 5.50 },
    { num: 11, text: 'tree.tip = star(dust);',      start: 5.54, end: 6.24 },
    { num: 12, text: 'sky.bloom(tree.tip);',        start: 6.28, end: 6.97 },
    { num: 13, text: 'write("Merry Christmas");',   start: 7.01, end: 7.72 }
  ];

  var DEFAULT_BLESSING_BODY = '圣诞快乐！\n愿这个冬天，星光与温柔如约而至，\n在往后的每一个日子里，\n烦恼皆散，所遇皆甜。\n愿你永远快乐，不止圣诞，不止今冬。\n—— 小胡';

  var DEFAULT_CUSTOM = {
    hueShift: 0,
    auroraIntensity: 1.0,
    bloomIntensity: 1.0,
    snowDensity: 2.0,
    ribbonSpeed: 1.0,
    volume: 0.85,
    quality: '2k',
    skyText: '圣诞快乐',
    blessingTitle: 'TO: 张翼航',
    blessingBody: DEFAULT_BLESSING_BODY
  };

  function clamp(v, min, max) {
    return v < min ? min : (v > max ? max : v);
  }

  function easeOutCubic(x) {
    var u = clamp(x, 0, 1);
    var inv = 1 - u;
    return 1 - inv * inv * inv;
  }

  function smoothstep(edge0, edge1, x) {
    if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
    var t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function seg(t, t0, t1) {
    if (NOEL.timeline && typeof NOEL.timeline.seg === 'function') {
      return NOEL.timeline.seg(t0, t1);
    }
    if (t1 <= t0) return t >= t1 ? 1 : 0;
    return clamp((t - t0) / (t1 - t0), 0, 1);
  }

  function smooth(t, t0, t1) {
    if (NOEL.timeline && typeof NOEL.timeline.smooth === 'function') {
      return NOEL.timeline.smooth(t0, t1);
    }
    return smoothstep(t0, t1, t);
  }

  function emitEvent(name, payload) {
    if (NOEL.events && typeof NOEL.events.emit === 'function') {
      NOEL.events.emit(name, payload);
    }
  }

  function onEvent(name, fn) {
    if (NOEL.events && typeof NOEL.events.on === 'function') {
      NOEL.events.on(name, fn);
    }
  }

  /* ========================================================================
     Syntax Highlighter (Prefix-safe DOM Fragment Builder)
     ======================================================================== */
  var KEYWORDS = { 'const': true, 'new': true, 'await': true };
  var FUNCTIONS = {
    'Pine': true, 'spark': true, 'traceLove': true, 'burst': true,
    'unfold': true, 'gather': true, 'weave': true, 'star': true,
    'bloom': true, 'write': true
  };

  function appendTokenSpan(frag, cls, text, isFresh) {
    var span = document.createElement('span');
    span.className = isFresh ? (cls + ' char-fresh') : cls;
    span.textContent = text;
    frag.appendChild(span);
  }

  function buildHighlightedNodes(text, showCaret, highlightFresh) {
    var frag = document.createDocumentFragment();
    if (!text) {
      if (showCaret) {
        var emptyCaret = document.createElement('span');
        emptyCaret.className = 'code-caret';
        frag.appendChild(emptyCaret);
      }
      return frag;
    }

    var freshIdx = (highlightFresh && text.length > 0) ? (text.length - 1) : -1;

    function pushSegment(cls, segStart, segText) {
      if (!segText) return;
      if (freshIdx >= segStart && freshIdx < segStart + segText.length) {
        var localIdx = freshIdx - segStart;
        if (localIdx > 0) {
          appendTokenSpan(frag, cls, segText.slice(0, localIdx), false);
        }
        appendTokenSpan(frag, cls, segText.slice(localIdx, localIdx + 1), true);
        if (localIdx + 1 < segText.length) {
          appendTokenSpan(frag, cls, segText.slice(localIdx + 1), false);
        }
      } else {
        appendTokenSpan(frag, cls, segText, false);
      }
    }

    if (text.slice(0, 2) === '//' || text.slice(0, 1) === '/') {
      pushSegment('tok-comment', 0, text);
    } else {
      var i = 0;
      var len = text.length;
      while (i < len) {
        var ch = text[i];

        if (ch === '"') {
          var endStr = text.indexOf('"', i + 1);
          var strSlice = endStr === -1 ? text.slice(i) : text.slice(i, endStr + 1);
          pushSegment('tok-string', i, strSlice);
          i += strSlice.length;
          continue;
        }

        if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_') {
          var j = i + 1;
          while (j < len && ((text[j] >= 'a' && text[j] <= 'z') || (text[j] >= 'A' && text[j] <= 'Z') || (text[j] >= '0' && text[j] <= '9') || text[j] === '_')) {
            j++;
          }
          var word = text.slice(i, j);
          var cls = KEYWORDS[word] ? 'tok-keyword' : (FUNCTIONS[word] ? 'tok-fn' : 'tok-ident');
          pushSegment(cls, i, word);
          i = j;
          continue;
        }

        var k = i + 1;
        while (k < len && text[k] !== '"' && !((text[k] >= 'a' && text[k] <= 'z') || (text[k] >= 'A' && text[k] <= 'Z') || text[k] === '_')) {
          k++;
        }
        pushSegment('tok-punct', i, text.slice(i, k));
        i = k;
      }
    }

    if (showCaret) {
      var caret = document.createElement('span');
      caret.className = 'code-caret';
      frag.appendChild(caret);
    }
    return frag;
  }

  /* ========================================================================
     NOEL.ui — DOM Sync, Studio Customizer, Pointer/3D Orbit Controller
     ======================================================================== */
  var dom = {};
  var useSynthFallback = false;
  var codeItems = [];
  var codeCache = [];
  var studioOpen = false;
  var hintTimer = 0;
  var showingUnlockHint = false;
  var shownSkyHint = false;
  var lastTime = 0;
  var lastOverlookCss = -1;
  var lastMerryReveal = -1;

  function showHint(message, durationMs, isUnlockHint, iconKind) {
    showingUnlockHint = !!isUnlockHint;
    if (NOEL.dawnUI && typeof NOEL.dawnUI.pushToast === 'function') {
      var inferredIcon = iconKind || (isUnlockHint ? 'bell' : (message.indexOf('画质') !== -1 ? 'snow' : (message.indexOf('星海') !== -1 ? 'star' : (message.indexOf('壁纸') !== -1 ? 'snow' : 'spark'))));
      NOEL.dawnUI.pushToast(message, {
        durationMs: durationMs === 0 ? 0 : (durationMs || 3400),
        isUnlockHint: !!isUnlockHint,
        icon: inferredIcon
      });
      return;
    }
    if (!dom.hudHint) return;
    dom.hudHint.textContent = message;
    dom.hudHint.classList.add('is-visible');
    if (hintTimer) {
      global.clearTimeout(hintTimer);
      hintTimer = 0;
    }
    if (durationMs !== 0) {
      hintTimer = global.setTimeout(function () {
        if (dom.hudHint) dom.hudHint.classList.remove('is-visible');
        showingUnlockHint = false;
        hintTimer = 0;
      }, durationMs || 3400);
    }
  }

  function hideUnlockHint() {
    if (!showingUnlockHint) return;
    showingUnlockHint = false;
    if (NOEL.dawnUI && typeof NOEL.dawnUI.clearUnlockToast === 'function') {
      NOEL.dawnUI.clearUnlockToast();
      return;
    }
    if (!dom.hudHint) return;
    dom.hudHint.classList.remove('is-visible');
    if (hintTimer) {
      global.clearTimeout(hintTimer);
      hintTimer = 0;
    }
  }

  var blessingTitleData = { chars: [], prev: [] };
  var blessingLineData = [];
  var customEditStartMs = null;
  var lastHeaderAnim = -1;
  var lastRuleAnim = -1;
  var lastMerrySettle = -1;
  var lastBlessingRule = -1;
  var lastOverlookSpark = false;
  var replayTransitionActive = false;
  var replayStartMs = 0;
  var replayTimer = 0;
  var studioBlessingFade = 0;

  var BLESSING_LINE_WINDOWS = [
    [13.15, 13.75],
    [13.90, 14.95],
    [15.00, 15.75],
    [15.85, 16.55],
    [16.65, 17.50],
    [17.65, 18.30]
  ];

  function createCharSpans(container, text) {
    var chars = [];
    var prev = [];
    container.textContent = '';
    var arr = Array.from(text || '');
    if (arr.length === 0) {
      var spacer = document.createElement('span');
      spacer.className = 'b-char';
      spacer.textContent = '\u00A0';
      container.appendChild(spacer);
      chars.push(spacer);
      prev.push(-1);
      return { chars: chars, prev: prev };
    }
    var frag = document.createDocumentFragment();
    for (var i = 0; i < arr.length; i++) {
      var sp = document.createElement('span');
      sp.className = 'b-char';
      sp.textContent = arr[i] === ' ' ? '\u00A0' : arr[i];
      frag.appendChild(sp);
      chars.push(sp);
      prev.push(-1);
    }
    container.appendChild(frag);
    return { chars: chars, prev: prev };
  }

  function applyCharWave(entry, clockSec, wStart, wEnd, charDur, reduced, exitProgress, lineIndex, totalLines) {
    var chars = entry.chars;
    var prev = entry.prev;
    var count = chars.length;
    if (count === 0) return;
    var staggerDur = Math.max(0.16, (wEnd - wStart) * 0.72);
    var denom = count > 1 ? (count - 1) : 1;
    var exitP = clamp(exitProgress || 0, 0, 1);
    var linesN = Math.max(1, totalLines || 1);
    // Reverse cascade: bottom signature dissolves first (order=0), title last (order=1)
    var lineOrder = lineIndex < 0 ? 1.0 : (linesN - 1 - lineIndex) / Math.max(1, linesN);

    for (var i = 0; i < count; i++) {
      var cStart = wStart + (count > 1 ? (i / denom) * staggerDur : 0);
      var enterRaw = reduced
        ? (clockSec >= wStart ? 1 : 0)
        : clamp((clockSec - cStart) / charDur, 0, 1);
      var enterE = reduced ? enterRaw : easeOutCubic(enterRaw);

      var exitD = 0;
      if (exitP > 0.001) {
        if (reduced) {
          exitD = exitP;
        } else {
          // Right-to-left peel within each line + reverse line stagger
          var charRev = count > 1 ? (count - 1 - i) / denom : 0;
          var dStart = lineOrder * 0.34 + charRev * 0.22;
          exitD = easeOutCubic(clamp((exitP - dStart) / 0.44, 0, 1));
        }
      }

      var vis = enterE * (1 - exitD);
      var qEnter = Math.round(enterE * 500);
      var qExit = Math.round(exitD * 500);
      var qKey = qEnter * 1000 + qExit;
      if (prev[i] === qKey) continue;
      prev[i] = qKey;

      var el = chars[i];
      if (vis <= 0.002) {
        el.style.opacity = '0';
        if (exitD > 0.001 && !reduced) {
          el.style.transform = 'translate3d(5px, -12px, 0) scale(0.95)';
          el.style.filter = 'blur(1.6px)';
        } else {
          el.style.transform = reduced ? 'none' : 'translate3d(0, 8px, 0) scale(0.97)';
          el.style.filter = 'none';
        }
      } else if (vis >= 0.998 && exitD <= 0.001) {
        el.style.opacity = '1';
        el.style.transform = 'none';
        el.style.filter = 'none';
      } else if (exitD > 0.001 && !reduced) {
        var driftX = (exitD * 5).toFixed(2);
        var driftY = (-exitD * 12).toFixed(2);
        var sc = (1 - 0.05 * exitD).toFixed(3);
        var eBlur = exitD > 0.35 ? ('blur(' + ((exitD - 0.35) * 2.5).toFixed(2) + 'px)') : 'none';
        el.style.opacity = vis.toFixed(3);
        el.style.transform = 'translate3d(' + driftX + 'px, ' + driftY + 'px, 0) scale(' + sc + ')';
        el.style.filter = eBlur;
      } else if (!reduced) {
        var y = ((1 - enterE) * 8).toFixed(2);
        var scIn = (0.97 + 0.03 * enterE).toFixed(3);
        el.style.opacity = vis.toFixed(3);
        el.style.transform = 'translate3d(0, ' + y + 'px, 0) scale(' + scIn + ')';
        el.style.filter = 'none';
      } else {
        el.style.opacity = vis.toFixed(3);
        el.style.transform = 'none';
        el.style.filter = 'none';
      }
    }
  }

  function renderBlessingLines(animateFromNow) {
    if (!dom.blessingLines || !dom.blessingTitle) return;
    var custom = (NOEL.state && NOEL.state.custom) || DEFAULT_CUSTOM;
    var titleText = custom.blessingTitle != null ? String(custom.blessingTitle) : DEFAULT_CUSTOM.blessingTitle;
    var bodyText = custom.blessingBody != null ? String(custom.blessingBody) : DEFAULT_CUSTOM.blessingBody;

    blessingTitleData = createCharSpans(dom.blessingTitle, titleText);
    dom.blessingLines.innerHTML = '';
    blessingLineData = [];

    var rawLines = bodyText.split(/\r?\n/);
    for (var i = 0; i < rawLines.length; i++) {
      var p = document.createElement('p');
      p.className = 'blessing-line';
      var trimmed = rawLines[i].trim();
      if (i === rawLines.length - 1 && (trimmed.indexOf('——') === 0 || trimmed.indexOf('—') === 0)) {
        p.classList.add('is-signature');
      }
      var built = createCharSpans(p, rawLines[i]);
      dom.blessingLines.appendChild(p);
      blessingLineData.push(built);
    }

    if (animateFromNow && NOEL.timeline && NOEL.timeline.time > 17.1) {
      customEditStartMs = performance.now();
    } else {
      customEditStartMs = null;
    }
  }

  function setStudioOpen(open) {
    studioOpen = !!open;
    if (!dom.studioPanel || !dom.btnStudio) return;
    if (NOEL.dawnUI && typeof NOEL.dawnUI.openPopoverSafe === 'function') {
      if (studioOpen) {
        NOEL.dawnUI.openPopoverSafe(dom.studioPanel);
        if (dom.qualityGroup) NOEL.dawnUI.syncGooeyTabs(dom.qualityGroup, true);
        if (typeof NOEL.dawnUI.syncAllLiquidFaders === 'function') NOEL.dawnUI.syncAllLiquidFaders();
      } else {
        NOEL.dawnUI.closePopoverSafe(dom.studioPanel);
      }
    } else {
      dom.studioPanel.classList.toggle('is-open', studioOpen);
      dom.studioPanel.setAttribute('aria-hidden', studioOpen ? 'false' : 'true');
    }
    dom.btnStudio.setAttribute('aria-expanded', studioOpen ? 'true' : 'false');
    dom.btnStudio.classList.toggle('is-active', studioOpen);
  }

  function setTheme(themeId) {
    if (!NOEL.state) return;
    if (NOEL.state.themeId === themeId) return;
    NOEL.state.themeId = themeId;
    document.documentElement.setAttribute('data-theme', themeId);
    emitEvent('theme-change', themeId);
    ui.syncControls();
  }

  function setQuality(qualityId) {
    if (!qualityId) return;
    if (NOEL.state) {
      NOEL.state.custom = NOEL.state.custom || {};
      if (NOEL.state.custom.quality === qualityId) return;
      NOEL.state.custom.quality = qualityId;
    }
    emitEvent('quality-change', qualityId);
    ui.syncControls();
    var labels = { '2k': '2K 超清', 'hd': '1080P', 'smooth': '流畅' };
    showHint('已切换画质模式：' + (labels[qualityId] || qualityId), 2000);
  }

  function setViewMode(mode) {
    if (!NOEL.state) return;
    NOEL.state.userTookControl = true;
    NOEL.state.viewMode = mode;
    NOEL.state.orbit3dActive = false;

    if (mode === 'overlook') {
      showHint('星海远眺全景 · 再次点击返回主视角', 2800);
    }

    emitEvent('view-change', mode);
    ui.syncControls();
  }

  function resetCustomDefaults() {
    if (!NOEL.state || !NOEL.state.custom) return;
    var c = NOEL.state.custom;
    c.hueShift = DEFAULT_CUSTOM.hueShift;
    c.auroraIntensity = DEFAULT_CUSTOM.auroraIntensity;
    c.bloomIntensity = DEFAULT_CUSTOM.bloomIntensity;
    c.snowDensity = DEFAULT_CUSTOM.snowDensity;
    c.ribbonSpeed = DEFAULT_CUSTOM.ribbonSpeed;
    c.volume = DEFAULT_CUSTOM.volume;
    c.quality = DEFAULT_CUSTOM.quality;
    c.skyText = DEFAULT_CUSTOM.skyText;
    c.blessingTitle = DEFAULT_CUSTOM.blessingTitle;
    c.blessingBody = DEFAULT_CUSTOM.blessingBody;

    setTheme('aurora');
    emitEvent('quality-change', c.quality);
    renderBlessingLines(false);
    emitEvent('blessing-change', { title: c.blessingTitle, body: c.blessingBody });
    if (NOEL.glScene && typeof NOEL.glScene.rebuildSkyText === 'function') {
      NOEL.glScene.rebuildSkyText(c.skyText);
    }
    ui.syncControls();
    showHint('已重置为极光烟花默认参数', 2200);
  }

  function triggerSkyText(text) {
    var finalStr = (text || (NOEL.state && NOEL.state.custom && NOEL.state.custom.skyText) || '圣诞快乐').trim();
    if (!finalStr) finalStr = '圣诞快乐';
    if (NOEL.state && NOEL.state.custom) {
      NOEL.state.custom.skyText = finalStr;
    }
    if (NOEL.state) {
      NOEL.state.skyTextTriggerCount = (NOEL.state.skyTextTriggerCount || 0) + 1;
      NOEL.state.skyTextLastTriggerTime = NOEL.timeline ? NOEL.timeline.time : 0;
    }
    if (NOEL.events && typeof NOEL.events.hasListeners === 'function' && NOEL.events.hasListeners('sky-text')) {
      emitEvent('sky-text', { text: finalStr });
    } else {
      if (NOEL.glScene && typeof NOEL.glScene.triggerSkyText === 'function') {
        NOEL.glScene.triggerSkyText(finalStr);
      }
      emitEvent('sky-text', { text: finalStr });
    }
  }

  function buildCodeLines() {
    if (!dom.codeLines) return;
    var lines = (NOEL.CODE_LINES && NOEL.CODE_LINES.length) ? NOEL.CODE_LINES : DEFAULT_CODE_LINES;
    dom.codeLines.innerHTML = '';
    codeItems = [];
    codeCache = [];

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var li = document.createElement('li');
      li.className = 'code-line';

      var numSpan = document.createElement('span');
      numSpan.className = 'code-num';
      numSpan.textContent = String(line.num);

      var textSpan = document.createElement('span');
      textSpan.className = 'code-text';

      li.appendChild(numSpan);
      li.appendChild(textSpan);
      dom.codeLines.appendChild(li);

      codeItems.push({ li: li, textSpan: textSpan, spec: line });
      codeCache.push({ visible: false, active: false, chars: -1, caret: false });
    }
  }

  var consumedStartPointerId = null;
  var startingExperience = false;

  function isExperienceStarted() {
    var st = NOEL.state;
    var t = NOEL.timeline ? NOEL.timeline.time : 0;
    if (st && st.started === false) {
      return t > 0.01;
    }
    return true;
  }

  /* ========================================================================
     Mobile Gyroscope Parallax
     ======================================================================== */
  var gyroState = {
    bound: false,
    permissionRequested: false,
    hasBase: false,
    baseBeta: 45,
    baseGamma: 0,
    baseX: 0,
    baseY: 45,
    smoothX: 0,
    smoothY: 0,
    fallbackAttached: false
  };

  function isTouchGyroCapable() {
    if (typeof global.DeviceOrientationEvent === 'undefined') return false;
    return Boolean(
      (global.matchMedia && global.matchMedia('(pointer: coarse)').matches) ||
      ('ontouchstart' in global) ||
      (global.navigator && global.navigator.maxTouchPoints > 0)
    );
  }

  function onDeviceOrientation(e) {
    if (!NOEL.state || !NOEL.state.gyro || NOEL.state.reducedMotion) return;
    if (typeof e.beta !== 'number' || typeof e.gamma !== 'number' || !isFinite(e.beta) || !isFinite(e.gamma)) return;

    var angle = (global.screen && global.screen.orientation && typeof global.screen.orientation.angle === 'number')
      ? global.screen.orientation.angle
      : (typeof global.orientation === 'number' ? global.orientation : 0);

    var tiltX = e.gamma;
    var tiltY = e.beta;
    if (angle === 90) {
      tiltX = e.beta;
      tiltY = -e.gamma;
    } else if (angle === -90 || angle === 270) {
      tiltX = -e.beta;
      tiltY = e.gamma;
    } else if (angle === 180 || angle === -180) {
      tiltX = -e.gamma;
      tiltY = -e.beta;
    }

    if (!gyroState.hasBase) {
      gyroState.hasBase = true;
      gyroState.baseX = tiltX;
      gyroState.baseY = tiltY;
      gyroState.baseBeta = e.beta;
      gyroState.baseGamma = e.gamma;
    } else {
      gyroState.baseX += (tiltX - gyroState.baseX) * 0.004;
      gyroState.baseY += (tiltY - gyroState.baseY) * 0.004;
    }

    var tx = clamp((tiltX - gyroState.baseX) / 26, -1, 1);
    var ty = clamp(-(tiltY - gyroState.baseY) / 20, -1, 1);
    gyroState.smoothX += (tx - gyroState.smoothX) * 0.16;
    gyroState.smoothY += (ty - gyroState.smoothY) * 0.16;

    NOEL.state.gyro.nx = gyroState.smoothX;
    NOEL.state.gyro.ny = gyroState.smoothY;
    NOEL.state.gyro.active = true;
  }

  function attachGyroListener() {
    if (gyroState.bound) return;
    gyroState.bound = true;
    global.addEventListener('deviceorientation', onDeviceOrientation, true);
    if (NOEL.state && NOEL.state.gyro) {
      NOEL.state.gyro.enabled = true;
    }
  }

  function requestGyroPermissionFromGesture() {
    if (typeof global.DeviceOrientationEvent === 'undefined') return;
    if (typeof global.DeviceOrientationEvent.requestPermission === 'function') {
      if (!gyroState.permissionRequested) {
        gyroState.permissionRequested = true;
        try {
          var perm = global.DeviceOrientationEvent.requestPermission();
          if (perm && typeof perm.then === 'function') {
            perm.then(function (res) {
              if (res === 'granted') attachGyroListener();
            }).catch(function () { /* ignore */ });
          }
        } catch (err) { /* ignore */ }
      }
    } else if (isTouchGyroCapable()) {
      attachGyroListener();
    }
  }

  function initGyroParallax() {
    if (typeof global.DeviceOrientationEvent === 'undefined') return;
    if (typeof global.DeviceOrientationEvent.requestPermission !== 'function') {
      if (isTouchGyroCapable()) {
        attachGyroListener();
      }
      return;
    }
    if (!gyroState.fallbackAttached) {
      gyroState.fallbackAttached = true;
      var onFirstGesture = function () {
        global.removeEventListener('touchend', onFirstGesture, true);
        global.removeEventListener('click', onFirstGesture, true);
        if (!gyroState.permissionRequested) {
          requestGyroPermissionFromGesture();
        }
      };
      global.addEventListener('touchend', onFirstGesture, true);
      global.addEventListener('click', onFirstGesture, true);
    }
  }

  function startExperience() {
    if (NOEL.state && NOEL.state.started) return false;
    if (NOEL.state) {
      NOEL.state.started = true;
    }

    requestGyroPermissionFromGesture();

    startingExperience = true;
    try {
      if (NOEL.timeline && typeof NOEL.timeline.start === 'function') {
        NOEL.timeline.start();
      } else {
        if (NOEL.timeline) {
          NOEL.timeline.paused = false;
          NOEL.timeline.time = 0;
        }
        emitEvent('start');
      }
    } finally {
      startingExperience = false;
    }

    // Synchronous audio launch inside the exact user gesture call stack
    if (bgmEl && !useSynthFallback) {
      pendingUnlock = false;
      removeUnlockListeners();
      hideUnlockHint();
      if (!(NOEL.state && NOEL.state.muted)) {
        bgmEl.muted = false;
        syncBgmTime(0);
        bgmEl.volume = getTargetVolume();
        volumeRampActive = false;
        try {
          var p = bgmEl.play();
          if (p && typeof p.then === 'function') {
            p.then(function () {
              if (NOEL.dawnUI && dom.btnAudio) NOEL.dawnUI.ringBell(dom.btnAudio, 200);
              ensureBgmAnalyser();
            }).catch(function () {
              if (NOEL.state && NOEL.state.muted) return;
              pendingUnlock = true;
              showHint('点击屏幕任意位置开启原声音乐', 0, true, 'bell');
              attachUnlockListeners();
              ui.syncControls();
            });
          }
        } catch (err) { /* ignore */ }
      }
    } else if (useSynthFallback && !(NOEL.state && NOEL.state.muted)) {
      audio.setMuted(false);
    }

    ui.syncControls();
    ui.update(0, NOEL.timeline ? NOEL.timeline.time : 0);
    return true;
  }

  function wireControls() {
    // Start prompt click & keyboard activation
    if (dom.startPrompt) {
      dom.startPrompt.addEventListener('click', function (e) {
        e.stopPropagation();
        startExperience();
      });
      dom.startPrompt.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          startExperience();
        }
      });
    }

    document.addEventListener('keydown', function (e) {
      if (!isExperienceStarted() && (e.key === ' ' || e.key === 'Enter')) {
        var active = document.activeElement;
        if (active && active !== document.body && active !== dom.startPrompt && (active.tagName === 'BUTTON' || active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
          return;
        }
        e.preventDefault();
        startExperience();
      }
    });

    // Bottom-left theme switcher
    if (dom.themeSwitcher) {
      dom.themeSwitcher.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-theme-btn]');
        if (!btn) return;
        setTheme(btn.getAttribute('data-theme-btn'));
      });
    }

    // Top-right overlook toggle
    if (dom.btnOverlook) {
      dom.btnOverlook.addEventListener('click', function () {
        var isOverlook = NOEL.state && NOEL.state.viewMode === 'overlook';
        setViewMode(isOverlook ? 'hero' : 'overlook');
      });
    }

    // Studio toggle (native popovertarget handles open/close & light-dismiss when supported)
    var nativePopover = Boolean(NOEL.dawnUI && typeof NOEL.dawnUI.supportsPopover === 'function' && NOEL.dawnUI.supportsPopover());
    if (dom.btnStudio && !nativePopover) {
      dom.btnStudio.addEventListener('click', function (e) {
        e.stopPropagation();
        setStudioOpen(!studioOpen);
      });
    }

    if (dom.studioPanel && nativePopover) {
      dom.studioPanel.addEventListener('toggle', function (e) {
        var isOpenNow = e.newState === 'open';
        studioOpen = isOpenNow;
        dom.studioPanel.setAttribute('aria-hidden', isOpenNow ? 'false' : 'true');
        if (dom.btnStudio) {
          dom.btnStudio.setAttribute('aria-expanded', isOpenNow ? 'true' : 'false');
          dom.btnStudio.classList.toggle('is-active', isOpenNow);
        }
        if (isOpenNow && NOEL.dawnUI) {
          if (dom.qualityGroup) NOEL.dawnUI.syncGooeyTabs(dom.qualityGroup, true);
          if (typeof NOEL.dawnUI.syncAllLiquidFaders === 'function') NOEL.dawnUI.syncAllLiquidFaders();
        }
      });
    }

    // Audio mute/unmute + DawnUI Bell Toggle
    if (dom.btnAudio) {
      dom.btnAudio.addEventListener('click', function () {
        if (audio.isPendingUnlock && audio.isPendingUnlock()) {
          audio.setMuted(false);
          if (NOEL.dawnUI) NOEL.dawnUI.ringBell(dom.btnAudio, 150);
        } else {
          var currentlyMuted = NOEL.state ? NOEL.state.muted : false;
          audio.setMuted(!currentlyMuted);
          if (currentlyMuted && NOEL.dawnUI) NOEL.dawnUI.ringBell(dom.btnAudio, 150);
        }
        ui.syncControls();
      });
    }

    // Replay with graceful 380ms poetic exit dissolve & DawnUI rewind spin
    if (dom.btnReplay) {
      dom.btnReplay.addEventListener('click', function () {
        if (replayTransitionActive) return;
        if (NOEL.dawnUI) NOEL.dawnUI.spinRewindIcon(dom.btnReplay);

        var executeReplay = function () {
          replayTransitionActive = false;
          replayTimer = 0;
          if (NOEL.state) {
            NOEL.state.userTookControl = false;
            NOEL.state.orbit3dActive = false;
            NOEL.state.viewMode = 'hero';
          }
          if (NOEL.camera) {
            NOEL.camera.orbitYaw = 0;
            NOEL.camera.orbitPitch = 0;
            NOEL.camera.orbitDistance = 0;
          }
          shownSkyHint = false;
          if (NOEL.timeline && typeof NOEL.timeline.replay === 'function') {
            NOEL.timeline.replay();
          } else {
            emitEvent('replay');
          }
          ui.syncControls();
        };

        var reducedNow = Boolean(NOEL.state && NOEL.state.reducedMotion);
        var curT = NOEL.timeline ? NOEL.timeline.time : 0;
        if (reducedNow || curT < 0.8) {
          executeReplay();
          return;
        }
        replayTransitionActive = true;
        replayStartMs = performance.now();
        replayTimer = global.setTimeout(executeReplay, 380);
      });
    }

    // Studio popover controls
    if (dom.studioPanel) {
      var stopProp = function (e) { e.stopPropagation(); };
      dom.studioPanel.addEventListener('pointerdown', stopProp);
      dom.studioPanel.addEventListener('wheel', stopProp, { passive: true });

      dom.studioPanel.addEventListener('click', function (e) {
        var chip = e.target.closest('[data-preset]');
        if (chip) {
          setTheme(chip.getAttribute('data-preset'));
          return;
        }
        var qBtn = e.target.closest('[data-quality]');
        if (qBtn) {
          setQuality(qBtn.getAttribute('data-quality'));
        }
      });
    }

    if (dom.btnStudioClose) {
      dom.btnStudioClose.addEventListener('click', function () {
        setStudioOpen(false);
      });
    }

    if (dom.btnStudioReset) {
      dom.btnStudioReset.addEventListener('click', resetCustomDefaults);
    }

    // Light dismiss & Escape fallback only when native Popover API is unavailable
    if (!nativePopover) {
      document.addEventListener('pointerdown', function (e) {
        if (!studioOpen) return;
        if (dom.studioPanel && dom.studioPanel.contains(e.target)) return;
        if (dom.btnStudio && dom.btnStudio.contains(e.target)) return;
        setStudioOpen(false);
      });

      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && studioOpen) {
          setStudioOpen(false);
        }
      });
    }

    // Range sliders
    function bindSlider(inputEl, key, formatFn) {
      if (!inputEl) return;
      inputEl.addEventListener('input', function () {
        if (!NOEL.state || !NOEL.state.custom) return;
        NOEL.state.custom[key] = parseFloat(inputEl.value);
        ui.syncControls();
      });
    }

    bindSlider(dom.sliderHue, 'hueShift');
    bindSlider(dom.sliderAurora, 'auroraIntensity');
    bindSlider(dom.sliderBloom, 'bloomIntensity');
    bindSlider(dom.sliderSnow, 'snowDensity');
    bindSlider(dom.sliderRibbon, 'ribbonSpeed');
    bindSlider(dom.sliderVolume, 'volume');

    // Festive action buttons
    if (dom.btnTriggerSkyText) {
      dom.btnTriggerSkyText.addEventListener('click', function () {
        var txt = dom.inputSkyText ? dom.inputSkyText.value : (NOEL.state && NOEL.state.custom && NOEL.state.custom.skyText);
        triggerSkyText(txt);
      });
    }

    if (dom.btnApplySkyText) {
      dom.btnApplySkyText.addEventListener('click', function () {
        triggerSkyText(dom.inputSkyText ? dom.inputSkyText.value : '圣诞快乐');
      });
    }

    if (dom.inputSkyText) {
      dom.inputSkyText.addEventListener('input', function () {
        if (NOEL.state && NOEL.state.custom) {
          NOEL.state.custom.skyText = dom.inputSkyText.value.trim() || '圣诞快乐';
        }
      });
      dom.inputSkyText.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          triggerSkyText(dom.inputSkyText.value);
        }
      });
    }

    if (dom.btnTriggerSalvo) {
      dom.btnTriggerSalvo.addEventListener('click', function () {
        emitEvent('firework-salvo', { type: 'grand' });
        audio.triggerChime('firework');
      });
    }

    if (dom.btnExportWallpaper) {
      dom.btnExportWallpaper.addEventListener('click', function () {
        if (typeof NOEL.exportSnapshot === 'function') {
          NOEL.exportSnapshot();
        }
        showHint('已导出 2K 超清壁纸 PNG', 2800);
      });
    }

    // Live blessing editors
    function onBlessingInput() {
      if (!NOEL.state || !NOEL.state.custom) return;
      NOEL.state.custom.blessingTitle = dom.inputBlessingTitle ? dom.inputBlessingTitle.value : DEFAULT_CUSTOM.blessingTitle;
      NOEL.state.custom.blessingBody = dom.inputBlessingBody ? dom.inputBlessingBody.value : DEFAULT_CUSTOM.blessingBody;
      renderBlessingLines(true);
      emitEvent('blessing-change', {
        title: NOEL.state.custom.blessingTitle,
        body: NOEL.state.custom.blessingBody
      });
      ui.update(0, NOEL.timeline ? NOEL.timeline.time : lastTime);
    }

    if (dom.inputBlessingTitle) {
      dom.inputBlessingTitle.addEventListener('input', onBlessingInput);
    }
    if (dom.inputBlessingBody) {
      dom.inputBlessingBody.addEventListener('input', onBlessingInput);
    }
  }

  function wireCanvasInteraction() {
    var canvas = dom.fxCanvas || document.getElementById('fx-canvas');
    if (!canvas) return;

    var downMap = new Map();
    var lastTapTime = 0;
    var lastTapX = 0;
    var lastTapY = 0;

    function updatePointerState(clientX, clientY, isActive) {
      if (!NOEL.state || !NOEL.state.pointer) return;
      var w = Math.max(1, global.innerWidth || NOEL.state.width || 1280);
      var h = Math.max(1, global.innerHeight || NOEL.state.height || 720);
      var x = clamp(clientX / w, 0, 1);
      var y = clamp(clientY / h, 0, 1);
      NOEL.state.pointer.x = x;
      NOEL.state.pointer.y = y;
      NOEL.state.pointer.nx = x * 2 - 1;
      NOEL.state.pointer.ny = -(y * 2 - 1);
      NOEL.state.pointer.active = isActive;
    }

    canvas.addEventListener('pointerdown', function (e) {
      updatePointerState(e.clientX, e.clientY, true);
      if (!isExperienceStarted()) {
        consumedStartPointerId = e.pointerId;
        startExperience();
        return;
      }
      downMap.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() });
    });

    canvas.addEventListener('pointermove', function (e) {
      updatePointerState(e.clientX, e.clientY, true);
    });

    function onPointerEnd(e) {
      if (consumedStartPointerId !== null && e.pointerId === consumedStartPointerId) {
        consumedStartPointerId = null;
        downMap.delete(e.pointerId);
        return;
      }

      var downInfo = downMap.get(e.pointerId);
      downMap.delete(e.pointerId);

      if (e.type !== 'pointerup' || !downInfo) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      var moveDist = Math.hypot(e.clientX - downInfo.x, e.clientY - downInfo.y);
      if (moveDist > 24) return;

      if (e.pointerType !== 'mouse') {
        var now = performance.now();
        if (lastTapTime > 0 && (now - lastTapTime) < 320 && Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY) < 28) {
          lastTapTime = 0;
          triggerSkyText();
          return;
        }
        lastTapTime = now;
        lastTapX = e.clientX;
        lastTapY = e.clientY;
      }

      emitEvent('firework-click', { sx: e.clientX, sy: e.clientY, style: 'click' });
    }

    canvas.addEventListener('pointerup', onPointerEnd);
    canvas.addEventListener('pointercancel', onPointerEnd);
    canvas.addEventListener('pointerleave', function () {
      if (NOEL.state && NOEL.state.pointer && downMap.size === 0) {
        NOEL.state.pointer.active = false;
      }
    });

    canvas.addEventListener('dblclick', function () {
      if (!isExperienceStarted()) return;
      triggerSkyText();
    });
  }

  var ui = {
    init: function () {
      dom.fxCanvas = document.getElementById('fx-canvas');
      dom.codePanel = document.getElementById('code-panel');
      dom.codeFilename = dom.codePanel ? dom.codePanel.querySelector('.code-filename') : null;
      dom.codeRule = dom.codePanel ? dom.codePanel.querySelector('.code-rule') : null;
      dom.codeViewport = document.getElementById('code-viewport');
      dom.codeLines = document.getElementById('code-lines');
      dom.btnOverlook = document.getElementById('btn-overlook');
      dom.merryTitle = document.getElementById('merry-title');
      dom.blessingCard = document.getElementById('blessing-card');
      dom.blessingTitle = document.getElementById('blessing-title');
      dom.blessingCrest = document.getElementById('blessing-crest');
      dom.blessingRule = document.getElementById('blessing-rule');
      dom.blessingLines = document.getElementById('blessing-lines');
      dom.hudHint = document.getElementById('hud-hint');
      dom.startPrompt = document.getElementById('start-prompt');
      dom.themeSwitcher = document.getElementById('theme-switcher');
      dom.btnStudio = document.getElementById('btn-studio');
      dom.btnAudio = document.getElementById('btn-audio');
      dom.audioEq = document.getElementById('audio-eq');
      dom.audioLabel = document.getElementById('audio-label');
      dom.btnReplay = document.getElementById('btn-replay');

      dom.studioPanel = document.getElementById('studio-panel');
      dom.qualityGroup = document.getElementById('quality-group');
      dom.btnStudioReset = document.getElementById('btn-studio-reset');
      dom.btnStudioClose = document.getElementById('btn-studio-close');
      dom.sliderHue = document.getElementById('slider-hue');
      dom.valHue = document.getElementById('val-hue');
      dom.sliderAurora = document.getElementById('slider-aurora');
      dom.valAurora = document.getElementById('val-aurora');
      dom.sliderBloom = document.getElementById('slider-bloom');
      dom.valBloom = document.getElementById('val-bloom');
      dom.sliderSnow = document.getElementById('slider-snow');
      dom.valSnow = document.getElementById('val-snow');
      dom.sliderRibbon = document.getElementById('slider-ribbon');
      dom.valRibbon = document.getElementById('val-ribbon');
      dom.sliderVolume = document.getElementById('slider-volume');
      dom.valVolume = document.getElementById('val-volume');
      dom.btnTriggerSkyText = document.getElementById('btn-trigger-skytext');
      dom.btnApplySkyText = document.getElementById('btn-apply-skytext');
      dom.btnTriggerSalvo = document.getElementById('btn-trigger-salvo');
      dom.btnExportWallpaper = document.getElementById('btn-export-wallpaper');
      dom.inputSkyText = document.getElementById('input-sky-text');
      dom.inputBlessingTitle = document.getElementById('input-blessing-title');
      dom.inputBlessingBody = document.getElementById('input-blessing-body');

      var isDebugMode = false;
      try {
        var params = new URLSearchParams(window.location.search || '');
        var dbg = (params.get('debug') || '').toLowerCase();
        isDebugMode = dbg === '1' || dbg === 'true';
      } catch (e) {
        isDebugMode = /[?&]debug=(1|true)(?:&|$)/i.test(window.location.search || '');
      }
      dom.studioCustomTextSection = document.getElementById('studio-custom-text-section');
      if (dom.studioCustomTextSection) {
        dom.studioCustomTextSection.hidden = !isDebugMode;
      }

      buildCodeLines();
      renderBlessingLines();
      wireControls();
      wireCanvasInteraction();
      initGyroParallax();

      if (NOEL.dawnUI) {
        NOEL.dawnUI.initGooeyTabs(dom.themeSwitcher, '[data-theme-btn]');
        NOEL.dawnUI.initGooeyTabs(dom.qualityGroup, '[data-quality]');
        NOEL.dawnUI.initLiquidFaders(dom.studioPanel);
        NOEL.dawnUI.attachSquashPress(dom.startPrompt);
        NOEL.dawnUI.attachSquashPress(dom.btnOverlook);
        NOEL.dawnUI.attachSquashPress(dom.btnStudio);
        NOEL.dawnUI.attachSquashPress(dom.btnAudio);
        NOEL.dawnUI.attachSquashPress(dom.btnReplay);
      }

      onEvent('start', function () {
        if (NOEL.state) NOEL.state.started = true;
        ui.syncControls();
        ui.update(0, NOEL.timeline ? NOEL.timeline.time : 0);
      });

      onEvent('replay', function () {
        if (replayTimer) {
          global.clearTimeout(replayTimer);
          replayTimer = 0;
        }
        replayTransitionActive = false;
        shownSkyHint = false;
        customEditStartMs = null;
        ui.syncControls();
        ui.update(0, 0);
      });

      onEvent('seek', function (payload) {
        customEditStartMs = null;
        ui.syncControls();
        ui.update(0, payload && typeof payload.time === 'number' ? payload.time : (NOEL.timeline ? NOEL.timeline.time : 0));
      });

      onEvent('theme-change', function (themeId) {
        if (themeId) {
          document.documentElement.setAttribute('data-theme', themeId);
        }
        ui.syncControls();
      });

      onEvent('quality-change', function () {
        ui.syncControls();
      });

      onEvent('view-change', function () {
        ui.syncControls();
      });

      onEvent('blessing-change', function () {
        var curT = NOEL.timeline ? NOEL.timeline.time : lastTime;
        renderBlessingLines(curT > 17.1);
        ui.update(0, curT);
      });

      onEvent('act-change', function (payload) {
        var act = payload && payload.act;
        if (act === 8 && !shownSkyHint && !(audio.isPendingUnlock && audio.isPendingUnlock())) {
          shownSkyHint = true;
          showHint('轻触夜空可燃放烟花 · 双击绽放祝福文字', 3600);
        }
        if (act && act > 1 && useSynthFallback) {
          audio.triggerChime(act === 9 ? 'sky-text' : 'act');
        }
      });

      ui.syncControls();
      ui.update(0, NOEL.timeline ? NOEL.timeline.time : 0);
    },

    syncControls: function () {
      var state = NOEL.state || {};
      var themeId = state.themeId || 'aurora';
      var custom = state.custom || DEFAULT_CUSTOM;

      document.documentElement.setAttribute('data-theme', themeId);

      if (dom.themeSwitcher) {
        var themeBtns = dom.themeSwitcher.querySelectorAll('[data-theme-btn]');
        for (var i = 0; i < themeBtns.length; i++) {
          var isMatch = themeBtns[i].getAttribute('data-theme-btn') === themeId;
          themeBtns[i].classList.toggle('is-active', isMatch);
          themeBtns[i].setAttribute('aria-pressed', isMatch ? 'true' : 'false');
        }
      }

      if (dom.studioPanel) {
        var chips = dom.studioPanel.querySelectorAll('[data-preset]');
        for (var j = 0; j < chips.length; j++) {
          chips[j].classList.toggle('is-active', chips[j].getAttribute('data-preset') === themeId);
        }

        var currentQuality = custom.quality || DEFAULT_CUSTOM.quality;
        var qualityBtns = dom.studioPanel.querySelectorAll('[data-quality]');
        for (var q = 0; q < qualityBtns.length; q++) {
          var qActive = qualityBtns[q].getAttribute('data-quality') === currentQuality;
          qualityBtns[q].classList.toggle('is-active', qActive);
          qualityBtns[q].setAttribute('aria-pressed', qActive ? 'true' : 'false');
        }
      }

      var overlookActive = state.viewMode === 'overlook' || ((state.overlookMix || 0) > 0.5);
      if (dom.btnOverlook) {
        dom.btnOverlook.classList.toggle('is-active', overlookActive);
        dom.btnOverlook.setAttribute('aria-pressed', state.viewMode === 'overlook' ? 'true' : 'false');
        if (NOEL.dawnUI && overlookActive !== lastOverlookSpark) {
          lastOverlookSpark = overlookActive;
          NOEL.dawnUI.triggerStarSpark(dom.btnOverlook, overlookActive);
        }
      }

      if (dom.btnAudio) {
        var isPending = audio.isPendingUnlock && audio.isPendingUnlock();
        var isMuted = Boolean(state.muted);
        var labelTarget = dom.audioLabel || dom.btnAudio;
        if (isPending && !isMuted) {
          labelTarget.textContent = '开启声音';
          dom.btnAudio.title = '点击开启原声音乐';
          dom.btnAudio.classList.add('is-pending-unlock');
          dom.btnAudio.classList.remove('is-muted');
          dom.btnAudio.classList.remove('is-active');
          dom.btnAudio.setAttribute('aria-pressed', 'false');
        } else if (isMuted) {
          labelTarget.textContent = '已静音';
          dom.btnAudio.title = '恢复原声音乐';
          dom.btnAudio.classList.remove('is-pending-unlock');
          dom.btnAudio.classList.add('is-muted');
          dom.btnAudio.classList.remove('is-active');
          dom.btnAudio.setAttribute('aria-pressed', 'true');
        } else {
          labelTarget.textContent = '音乐';
          dom.btnAudio.title = '静音原声音乐';
          dom.btnAudio.classList.remove('is-pending-unlock');
          dom.btnAudio.classList.remove('is-muted');
          dom.btnAudio.classList.remove('is-active');
          dom.btnAudio.setAttribute('aria-pressed', 'false');
        }
      }

      if (NOEL.dawnUI) {
        NOEL.dawnUI.syncGooeyTabs(dom.themeSwitcher, false);
        NOEL.dawnUI.syncGooeyTabs(dom.qualityGroup, false);
        NOEL.dawnUI.updateEqualizer(
          dom.audioEq,
          state.beat && state.beat.eqBars,
          Boolean(audio.isPlaying && audio.isPlaying()),
          Boolean(state.muted)
        );
      }

      if (dom.sliderHue) {
        dom.sliderHue.value = String(custom.hueShift != null ? custom.hueShift : 0);
        if (dom.valHue) dom.valHue.textContent = Math.round(Number(dom.sliderHue.value)) + '°';
      }
      if (dom.sliderAurora) {
        dom.sliderAurora.value = String(custom.auroraIntensity != null ? custom.auroraIntensity : 1);
        if (dom.valAurora) dom.valAurora.textContent = Number(dom.sliderAurora.value).toFixed(2) + 'x';
      }
      if (dom.sliderBloom) {
        dom.sliderBloom.value = String(custom.bloomIntensity != null ? custom.bloomIntensity : 1);
        if (dom.valBloom) dom.valBloom.textContent = Number(dom.sliderBloom.value).toFixed(2) + 'x';
      }
      if (dom.sliderSnow) {
        dom.sliderSnow.value = String(custom.snowDensity != null ? custom.snowDensity : 2);
        if (dom.valSnow) dom.valSnow.textContent = Number(dom.sliderSnow.value).toFixed(2) + 'x';
      }
      if (dom.sliderRibbon) {
        dom.sliderRibbon.value = String(custom.ribbonSpeed != null ? custom.ribbonSpeed : 1);
        if (dom.valRibbon) dom.valRibbon.textContent = Number(dom.sliderRibbon.value).toFixed(2) + 'x';
      }
      if (dom.sliderVolume) {
        var volVal = custom.volume != null ? Number(custom.volume) : DEFAULT_CUSTOM.volume;
        dom.sliderVolume.value = String(clamp(volVal, 0, 1));
        if (dom.valVolume) dom.valVolume.textContent = Math.round(clamp(volVal, 0, 1) * 100) + '%';
      }
      if (NOEL.dawnUI && typeof NOEL.dawnUI.syncAllLiquidFaders === 'function') {
        NOEL.dawnUI.syncAllLiquidFaders();
      }

      if (dom.inputSkyText && document.activeElement !== dom.inputSkyText) {
        dom.inputSkyText.value = custom.skyText || DEFAULT_CUSTOM.skyText;
      }
      if (dom.inputBlessingTitle && document.activeElement !== dom.inputBlessingTitle) {
        dom.inputBlessingTitle.value = custom.blessingTitle != null ? custom.blessingTitle : DEFAULT_CUSTOM.blessingTitle;
      }
      if (dom.inputBlessingBody && document.activeElement !== dom.inputBlessingBody) {
        dom.inputBlessingBody.value = custom.blessingBody != null ? custom.blessingBody : DEFAULT_CUSTOM.blessingBody;
      }
    },

    update: function (dt, t) {
      var time = typeof t === 'number' ? t : (NOEL.timeline ? NOEL.timeline.time : 0);
      lastTime = time;
      var state = NOEL.state || {};
      var reduced = Boolean(state.reducedMotion);
      var isStarted = !(state.started === false && time <= 0.01);
      var overlookMix = clamp(state.overlookMix || 0, 0, 1);
      var amb = state.ambientTime || 0;

      document.body.classList.toggle('is-started', isStarted);
      if (dom.startPrompt) {
        dom.startPrompt.classList.toggle('is-hidden', isStarted);
      }

      // 0. Smooth opening animation for noel.js filename & rose/cyan rule
      var headerProg = (isStarted || reduced) ? 1 : easeOutCubic(clamp(amb / 0.65, 0, 1));
      var headerKey = Math.round(headerProg * 1000);
      if (dom.codeFilename && headerKey !== lastHeaderAnim) {
        lastHeaderAnim = headerKey;
        dom.codeFilename.style.opacity = headerProg.toFixed(3);
        dom.codeFilename.style.transform = headerKey >= 1000
          ? 'none'
          : 'translateX(' + ((1 - headerProg) * -10).toFixed(2) + 'px)';
      }

      var ruleProg = (isStarted || reduced) ? 1 : easeOutCubic(clamp((amb - 0.12) / 0.72, 0, 1));
      var ruleKey = Math.round(ruleProg * 1000);
      if (dom.codeRule && ruleKey !== lastRuleAnim) {
        lastRuleAnim = ruleKey;
        dom.codeRule.style.opacity = (ruleProg * 0.9).toFixed(3);
        dom.codeRule.style.transform = 'scaleX(' + ruleProg.toFixed(4) + ')';
      }

      // 1. Deterministic noel.js code typing & active line indicator
      if (!isStarted) {
        var preActive = reduced || amb >= 1.02 ? 2 : (amb >= 0.48 ? 1 : 0);
        for (var p = 0; p < codeItems.length; p++) {
          var pItem = codeItems[p];
          var pCache = codeCache[p];
          var pSpec = pItem.spec;
          var pVisible = false;
          var pChars = 0;

          if (p === 0) {
            pVisible = reduced || amb >= 0.12;
            pChars = pVisible ? (reduced ? pSpec.text.length : Math.round(seg(amb, 0.12, 0.56) * pSpec.text.length)) : 0;
          } else if (p === 1) {
            pVisible = reduced || amb >= 0.48;
            pChars = pVisible ? (reduced ? pSpec.text.length : Math.round(seg(amb, 0.48, 1.02) * pSpec.text.length)) : 0;
          } else if (p === 2) {
            pVisible = reduced || amb >= 1.02;
            pChars = 0;
          }

          var pActive = p === preActive;
          var pCaret = pActive && (!reduced ? true : p === 2);
          var pFresh = !reduced && p < 2 && pChars > 0 && pChars < pSpec.text.length;

          if (pCache.visible !== pVisible) {
            pItem.li.classList.toggle('is-visible', pVisible);
            pCache.visible = pVisible;
          }
          if (pCache.active !== pActive) {
            pItem.li.classList.toggle('is-active', pActive);
            pCache.active = pActive;
          }
          if (pCache.chars !== pChars || pCache.caret !== pCaret) {
            pItem.textSpan.textContent = '';
            pItem.textSpan.appendChild(buildHighlightedNodes(pSpec.text.slice(0, pChars), pCaret, pFresh));
            pCache.chars = pChars;
            pCache.caret = pCaret;
          }
        }
      } else {
        var activeIndex = -1;
        for (var i = 0; i < codeItems.length; i++) {
          var spec = codeItems[i].spec;
          if (time >= spec.start && spec.text.length > 0) {
            activeIndex = i;
          }
        }

        for (var j = 0; j < codeItems.length; j++) {
          var item = codeItems[j];
          var cache = codeCache[j];
          var s = item.spec;
          var visible = time >= s.start;
          var len = s.text.length;
          var chars = 0;
          if (visible && len > 0) {
            chars = Math.round(seg(time, s.start, s.end) * len);
          }
          var isActive = j === activeIndex;
          var showCaret = isActive && visible && time < s.end;
          var isFresh = !reduced && showCaret && chars > 0 && j >= 3;

          if (cache.visible !== visible) {
            item.li.classList.toggle('is-visible', visible);
            cache.visible = visible;
          }
          if (cache.active !== isActive) {
            item.li.classList.toggle('is-active', isActive);
            cache.active = isActive;
          }
          if (cache.chars !== chars || cache.caret !== showCaret) {
            item.textSpan.textContent = '';
            item.textSpan.appendChild(buildHighlightedNodes(s.text.slice(0, chars), showCaret, isFresh));
            cache.chars = chars;
            cache.caret = showCaret;
          }
        }
      }

      var replayDissolve = 0;
      if (replayTransitionActive) {
        replayDissolve = easeOutCubic(clamp((performance.now() - replayStartMs) / 380, 0, 1));
      }

      // Beat-reactive UI glow & DawnUI live equalizer
      var beatPulse = (isStarted && !reduced && state.beat) ? (state.beat.pulse || 0) : 0;
      document.documentElement.style.setProperty('--beat-glow', beatPulse.toFixed(3));
      if (NOEL.dawnUI) {
        var playingNow = Boolean(audio.isPlaying && audio.isPlaying());
        NOEL.dawnUI.updateEqualizer(dom.audioEq, state.beat && state.beat.eqBars, playingNow, Boolean(state.muted));
      }

      // 1B. Music-synced upward scroll inside #code-viewport
      var isPhone = state.deviceClass === 'phone' || (state.width && state.width <= 640);
      if (dom.codeLines) {
        if (!isStarted) {
          dom.codeLines.style.transform = 'translate3d(0, 0, 0)';
          if (dom.codeViewport) dom.codeViewport.classList.remove('is-scrolling');
        } else {
          var progressLines = 0;
          for (var k = 0; k < codeItems.length; k++) {
            var kSpec = codeItems[k].spec;
            if (time >= kSpec.start) {
              var kSpan = kSpec.text.length === 0 ? 0.25 : Math.max(0.28, (kSpec.end - kSpec.start) * 0.72);
              progressLines += easeOutCubic(clamp((time - kSpec.start) / kSpan, 0, 1));
            }
          }
          var maxVisible = isPhone ? 5.2 : 6.0;
          var scrollRows = Math.max(0, progressLines - maxVisible);
          var lineH = (codeItems[0] && codeItems[0].li && codeItems[0].li.offsetHeight > 0)
            ? codeItems[0].li.offsetHeight
            : (isPhone ? 15.2 : 22.0);
          var scrollPx = scrollRows * lineH;
          dom.codeLines.style.transform = scrollPx > 0.05
            ? 'translate3d(0, ' + (-scrollPx).toFixed(2) + 'px, 0)'
            : 'translate3d(0, 0, 0)';
          if (dom.codeViewport) {
            dom.codeViewport.classList.toggle('is-scrolling', scrollRows > 0.08);
          }
        }
      }

      // 2. noel.js post-tree poetic dissolve ("圣诞树出来之后隐约消失就好了")
      if (dom.codePanel) {
        var stage1 = 1 - 0.74 * smooth(time, 7.60, 10.20);
        var stage2 = 1 - smooth(time, 10.20, 14.40);
        var treeFade = isStarted ? (stage1 * stage2) : 1;
        var overlookFade = clamp(1 - overlookMix * 3.2, 0, 1);
        var finalCodeOp = treeFade * overlookFade * (1 - replayDissolve);
        dom.codePanel.style.opacity = finalCodeOp.toFixed(3);
        var mistDrift = isStarted ? (-10 * smooth(time, 8.20, 14.40)) : 0;
        dom.codePanel.style.transform = Math.abs(mistDrift) < 0.05
          ? 'none'
          : 'translate3d(0, ' + mistDrift.toFixed(2) + 'px, 0)';
      }

      // 3. Calligraphic Merry Christmas soft-feather reveal (10.8 - 13.0s) & Hero -> Overlook glide
      if (dom.merryTitle) {
        var reveal = isStarted ? (reduced ? (time >= 10.8 ? 1 : 0) : smooth(time, 10.8, 13.0)) : 0;
        var settle = isStarted ? (reduced ? (time >= 10.8 ? 1 : 0) : easeOutCubic(clamp((time - 10.8) / 1.55, 0, 1))) : 0;
        dom.merryTitle.style.opacity = (clamp(reveal * 5.0, 0, 1) * (1 - replayDissolve)).toFixed(3);
        if (Math.abs(reveal - lastMerryReveal) > 0.0005) {
          dom.merryTitle.style.setProperty('--reveal', reveal.toFixed(4));
          lastMerryReveal = reveal;
        }
        if (Math.abs(settle - lastMerrySettle) > 0.0005) {
          dom.merryTitle.style.setProperty('--settle', settle.toFixed(4));
          lastMerrySettle = settle;
        }
        if (Math.abs(overlookMix - lastOverlookCss) > 0.0005) {
          dom.merryTitle.style.setProperty('--overlook', overlookMix.toFixed(4));
          lastOverlookCss = overlookMix;
        }
      }

      // 4. Lower-right Blessing Card bidirectional per-character appear & dissolve wave
      // Smoothly yield (dissolve out) while the Studio popover is open so there is zero text collision
      var targetStudioFade = studioOpen ? 1 : 0;
      var stepDt = clamp(typeof dt === 'number' ? dt : 0.016, 0, 0.1);
      if (reduced || stepDt <= 0) {
        studioBlessingFade = targetStudioFade;
      } else {
        studioBlessingFade = studioBlessingFade + (targetStudioFade - studioBlessingFade) * (1 - Math.exp(-12.0 * stepDt));
        if (Math.abs(studioBlessingFade - targetStudioFade) < 0.004) studioBlessingFade = targetStudioFade;
      }

      if (dom.blessingCard) {
        var cardVisible = isStarted && time >= 12.05;
        var exitOverlook = clamp((overlookMix - 0.02) / 0.54, 0, 1);
        var exitProgress = Math.max(exitOverlook, replayDissolve, studioBlessingFade);
        var cardOpacity = cardVisible ? (1 - smoothstep(0.72, 1.0, exitProgress)) : 0;
        dom.blessingCard.style.opacity = cardOpacity.toFixed(3);
        dom.blessingCard.style.setProperty('--blessing-y', exitProgress > 0.001 ? (((exitProgress) * -6).toFixed(2) + 'px') : '0px');

        var bRuleBase = isStarted ? (reduced ? (time >= 12.60 ? 1 : 0) : easeOutCubic(clamp((time - 12.60) / 0.70, 0, 1))) : 0;
        var bRule = bRuleBase * (1 - easeOutCubic(clamp(exitProgress * 1.15, 0, 1)));
        var bRuleKey = Math.round(bRule * 1000);
        if (bRuleKey !== lastBlessingRule) {
          lastBlessingRule = bRuleKey;
          if (dom.blessingRule) {
            dom.blessingRule.style.opacity = (bRule * 0.92).toFixed(3);
            dom.blessingRule.style.transform = 'scaleX(' + bRule.toFixed(4) + ')';
          }
          if (dom.blessingCrest) {
            dom.blessingCrest.style.opacity = bRule.toFixed(3);
            var cScale = (0.55 + 0.45 * bRule).toFixed(3);
            var cRot = ((-35 * (1 - bRule))).toFixed(1);
            dom.blessingCrest.style.transform = 'scale(' + cScale + ') rotate(' + cRot + 'deg)';
          }
        }

        if (!isStarted) {
          applyCharWave(blessingTitleData, 0, 12.10, 12.95, 0.72, reduced, 0, -1, blessingLineData.length);
          for (var z = 0; z < blessingLineData.length; z++) {
            applyCharWave(blessingLineData[z], 0, 13.15, 18.30, 0.72, reduced, 0, z, blessingLineData.length);
          }
        } else if (customEditStartMs !== null) {
          var editClock = (performance.now() - customEditStartMs) * 0.001;
          applyCharWave(blessingTitleData, editClock, 0.0, 0.40, 0.35, reduced, exitProgress, -1, blessingLineData.length);
          var cLen = blessingLineData.length;
          for (var cIdx = 0; cIdx < cLen; cIdx++) {
            var eStart = 0.08 + (cIdx / Math.max(cLen, 1)) * 0.35;
            applyCharWave(blessingLineData[cIdx], editClock, eStart, eStart + 0.35, 0.38, reduced, exitProgress, cIdx, cLen);
          }
        } else {
          applyCharWave(blessingTitleData, time, 12.10, 12.95, 0.72, reduced, exitProgress, -1, blessingLineData.length);
          var lineCount = blessingLineData.length;
          for (var b = 0; b < lineCount; b++) {
            var wStart, wEnd;
            if (lineCount === 5 || lineCount === 6) {
              wStart = BLESSING_LINE_WINDOWS[b][0];
              wEnd = BLESSING_LINE_WINDOWS[b][1];
            } else {
              var span = 18.30 - 13.15;
              wStart = 13.15 + (span * b) / Math.max(lineCount, 1);
              wEnd = Math.min(18.30, wStart + Math.max(0.55, span / lineCount + 0.12));
            }
            applyCharWave(blessingLineData[b], time, wStart, wEnd, 0.72, reduced, exitProgress, b, lineCount);
          }
        }
      }

      // 5. Gated corner controls appear at Act 8 (t >= 10.5s)
      var gatedOpen = isStarted && time >= 10.5;
      if (dom.btnOverlook) dom.btnOverlook.classList.toggle('is-revealed', gatedOpen);
      if (dom.btnStudio) dom.btnStudio.classList.toggle('is-revealed', gatedOpen);
      if (!gatedOpen && studioOpen) {
        setStudioOpen(false);
      }

      // Keep top-right 星海远眺 pill highlight & DawnUI star-spark synced during Act 10 auto-demo
      if (dom.btnOverlook && state.viewMode !== 'overlook') {
        var autoOver = overlookMix > 0.5;
        dom.btnOverlook.classList.toggle('is-active', autoOver);
        if (NOEL.dawnUI && autoOver !== lastOverlookSpark) {
          lastOverlookSpark = autoOver;
          NOEL.dawnUI.triggerStarSpark(dom.btnOverlook, autoOver);
        }
      }
    }
  };

  /* ========================================================================
     NOEL.audio — Procedural Web Audio Winter Music Box & Reactive Chimes
     ======================================================================== */
  var ctx = null;
  var masterGain = null;
  var musicGain = null;
  var sfxGain = null;
  var delayNode = null;
  var padOscA = null;
  var padOscB = null;
  var padFilter = null;
  var padGain = null;
  var noiseBuffer = null;
  var bgmSourceConnected = false;
  var bgmAnalyser = null;
  var bgmFreqData = null;

  function ensureBgmAnalyser() {
    if (!bgmEl || useSynthFallback || bgmSourceConnected) return;
    if (global.location && global.location.protocol === 'file:') return;
    try {
      if (!ensureAudioContext() || !ctx) return;
      if (ctx.state === 'suspended') {
        var r = ctx.resume();
        if (r && typeof r.then === 'function') {
          r.then(function () {
            if (ctx.state === 'running') ensureBgmAnalyser();
          }).catch(function () { /* keep deterministic beat fallback */ });
        }
        return;
      }
      if (ctx.state !== 'running') return;
      var src = ctx.createMediaElementSource(bgmEl);
      bgmAnalyser = ctx.createAnalyser();
      bgmAnalyser.fftSize = 256;
      bgmAnalyser.smoothingTimeConstant = 0.72;
      src.connect(bgmAnalyser);
      bgmAnalyser.connect(ctx.destination);
      bgmFreqData = new Uint8Array(bgmAnalyser.frequencyBinCount);
      bgmSourceConnected = true;
    } catch (e) {
      // Safe fallback: leave HTML5 audio routing untouched and use Layer B beat cues
      bgmAnalyser = null;
      bgmFreqData = null;
      bgmSourceConnected = false;
    }
  }

  var stepIndex = 0;
  var nextNoteTime = 0;
  var lastFireworkChimeAt = 0;
  var STEP_DURATION = 0.38;

  // D major / B minor winter celesta music box pattern (MIDI note numbers, 0 = rest)
  var MELODY_STEPS = [
    74, 78, 81, 0,  83, 81,
    78, 0,  76, 74, 76, 78,
    74, 0,  71, 74, 78, 81,
    79, 78, 76, 0,  74, 73,
    74, 78, 81, 86, 85, 81,
    83, 81, 78, 76, 74, 0,
    71, 74, 79, 78, 76, 74,
    76, 0,  73, 74, 0,  0
  ];

  // Gentle lower accompaniment notes (MIDI)
  var ARP_STEPS = [
    50, 57, 62, 66, 62, 57,
    45, 52, 57, 61, 57, 52,
    47, 54, 59, 62, 59, 54,
    42, 49, 54, 57, 54, 49,
    43, 50, 55, 59, 55, 50,
    50, 57, 62, 66, 62, 57,
    40, 47, 52, 55, 52, 47,
    45, 52, 57, 61, 57, 52
  ];

  // Warm ambient pad root chord pairs (every 6 steps)
  var PAD_CHORDS = [
    [50, 57], // D
    [45, 52], // A
    [47, 54], // Bm
    [42, 49], // F#m
    [43, 50], // G
    [50, 57], // D
    [40, 47], // Em
    [45, 52]  // A
  ];

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function ensureAudioContext() {
    if (ctx) return true;
    var AudioCtx = global.AudioContext || global.webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      ctx = new AudioCtx();
    } catch (e) {
      return false;
    }

    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 18;
    comp.ratio.value = 3;
    comp.attack.value = 0.008;
    comp.release.value = 0.2;
    comp.connect(ctx.destination);

    masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;
    masterGain.connect(comp);

    musicGain = ctx.createGain();
    musicGain.gain.value = 0.65;
    musicGain.connect(masterGain);

    sfxGain = ctx.createGain();
    sfxGain.gain.value = 0.72;
    sfxGain.connect(masterGain);

    // Shimmer delay tail for icy concert resonance
    delayNode = ctx.createDelay(1.0);
    delayNode.delayTime.value = 0.36;
    var delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 2200;
    var delayFeedback = ctx.createGain();
    delayFeedback.gain.value = 0.26;
    var delayWet = ctx.createGain();
    delayWet.gain.value = 0.32;

    delayNode.connect(delayFilter);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(delayNode);
    delayFilter.connect(delayWet);
    delayWet.connect(masterGain);

    // Soft warm low-passed pad
    padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 460;
    padGain = ctx.createGain();
    padGain.gain.value = 0.045;

    padOscA = ctx.createOscillator();
    padOscA.type = 'triangle';
    padOscA.frequency.value = midiToFreq(50);

    padOscB = ctx.createOscillator();
    padOscB.type = 'sine';
    padOscB.frequency.value = midiToFreq(57);

    padOscA.connect(padFilter);
    padOscB.connect(padFilter);
    padFilter.connect(padGain);
    padGain.connect(musicGain);

    padOscA.start();
    padOscB.start();

    // Pre-build short noise buffer for airy firework pops
    var sr = ctx.sampleRate;
    noiseBuffer = ctx.createBuffer(1, Math.floor(sr * 0.22), sr);
    var data = noiseBuffer.getChannelData(0);
    for (var i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * 0.05));
    }

    nextNoteTime = ctx.currentTime + 0.06;
    return true;
  }

  function playCelestaNote(freq, when, gainAmount, decaySec, targetNode) {
    if (!ctx || !musicGain) return;
    var out = targetNode || musicGain;

    var osc1 = ctx.createOscillator();
    var osc2 = ctx.createOscillator();
    var env = ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, when);

    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, when);

    var overtoneGain = ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.16, when);
    overtoneGain.gain.exponentialRampToValueAtTime(0.01, when + Math.min(0.28, decaySec * 0.4));

    env.gain.setValueAtTime(0.0001, when);
    env.gain.linearRampToValueAtTime(gainAmount, when + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, when + decaySec);

    osc1.connect(env);
    osc2.connect(overtoneGain);
    overtoneGain.connect(env);

    env.connect(out);
    if (delayNode) env.connect(delayNode);

    osc1.start(when);
    osc2.start(when);
    osc1.stop(when + decaySec + 0.03);
    osc2.stop(when + decaySec + 0.03);
  }

  function scheduleStep(idx, when) {
    var mIdx = idx % MELODY_STEPS.length;
    var mel = MELODY_STEPS[mIdx];
    var arp = ARP_STEPS[mIdx];

    if (mel > 0) {
      playCelestaNote(midiToFreq(mel), when, 0.095, 1.85, musicGain);
    }
    if (arp > 0) {
      playCelestaNote(midiToFreq(arp), when, 0.042, 1.35, musicGain);
    }

    if (mIdx % 6 === 0 && padOscA && padOscB) {
      var chord = PAD_CHORDS[Math.floor(mIdx / 6) % PAD_CHORDS.length];
      padOscA.frequency.setTargetAtTime(midiToFreq(chord[0]), when, 0.25);
      padOscB.frequency.setTargetAtTime(midiToFreq(chord[1]), when, 0.25);
    }
  }

  var bgmEl = null;
  var pendingUnlock = false;
  var unlockListenersAttached = false;
  var pendingSeekTime = null;
  var volumeRampActive = false;

  function getTargetVolume() {
    var v = (NOEL.state && NOEL.state.custom && NOEL.state.custom.volume != null)
      ? Number(NOEL.state.custom.volume)
      : DEFAULT_CUSTOM.volume;
    return clamp(Number.isFinite(v) ? v : DEFAULT_CUSTOM.volume, 0, 1);
  }

  function getBgmDuration() {
    if (bgmEl && Number.isFinite(bgmEl.duration) && bgmEl.duration > 0) {
      return bgmEl.duration;
    }
    return 150.3;
  }

  function syncBgmTime(seconds) {
    if (!bgmEl) return;
    var dur = getBgmDuration();
    var target = ((Number(seconds) || 0) % dur + dur) % dur;
    if (bgmEl.readyState >= 1) {
      try {
        bgmEl.currentTime = target;
        pendingSeekTime = null;
      } catch (e) {
        pendingSeekTime = target;
      }
    } else {
      pendingSeekTime = target;
    }
  }

  function removeUnlockListeners() {
    if (!unlockListenersAttached) return;
    unlockListenersAttached = false;
    global.removeEventListener('pointerdown', onFirstGesture, true);
    global.removeEventListener('keydown', onFirstGesture, true);
    global.removeEventListener('touchstart', onFirstGesture, true);
  }

  function onFirstGesture(e) {
    removeUnlockListeners();
    var target = e && e.target;
    if (target && target.closest && target.closest('#btn-audio')) {
      pendingUnlock = false;
      hideUnlockHint();
      return;
    }
    if (NOEL.state && NOEL.state.muted) {
      pendingUnlock = false;
      hideUnlockHint();
      return;
    }
    pendingUnlock = false;
    hideUnlockHint();
    if (bgmEl && !useSynthFallback) {
      bgmEl.muted = false;
      syncBgmTime(NOEL.timeline ? NOEL.timeline.time : 0);
      bgmEl.volume = 0;
      volumeRampActive = true;
      try {
        var p = bgmEl.play();
        if (p && typeof p.catch === 'function') {
          p.catch(function () { /* ignore */ });
        }
      } catch (err) { /* ignore */ }
    } else if (useSynthFallback) {
      audio.setMuted(false);
    }
    ui.syncControls();
  }

  function attachUnlockListeners() {
    if (unlockListenersAttached) return;
    unlockListenersAttached = true;
    global.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true });
    global.addEventListener('keydown', onFirstGesture, { capture: true, passive: true });
    global.addEventListener('touchstart', onFirstGesture, { capture: true, passive: true });
  }

  var audio = {
    init: function () {
      if (NOEL.state) {
        NOEL.state.muted = false;
        NOEL.state.custom = NOEL.state.custom || {};
        if (NOEL.state.custom.volume == null) {
          NOEL.state.custom.volume = DEFAULT_CUSTOM.volume;
        }
      }

      bgmEl = document.getElementById('bgm-audio');
      if (bgmEl) {
        bgmEl.loop = true;
        bgmEl.muted = false;
        bgmEl.volume = getTargetVolume();

        bgmEl.addEventListener('loadedmetadata', function () {
          if (pendingSeekTime !== null) {
            syncBgmTime(pendingSeekTime);
          }
        });

        bgmEl.addEventListener('error', function () {
          useSynthFallback = true;
          pendingUnlock = false;
          removeUnlockListeners();
          hideUnlockHint();
          ui.syncControls();
        });

        // Only auto-start playback if already started (e.g. programmatic start/seek);
        // otherwise await click-to-play so the start screen stays clean with zero warnings.
        if (isExperienceStarted()) {
          try {
            var playPromise = bgmEl.play();
            if (playPromise && typeof playPromise.then === 'function') {
              playPromise.then(function () {
                pendingUnlock = false;
                removeUnlockListeners();
                hideUnlockHint();
                ui.syncControls();
              }).catch(function () {
                if (NOEL.state && NOEL.state.muted) return;
                pendingUnlock = true;
                showHint('点击屏幕任意位置开启原声音乐 ♫', 0, true);
                attachUnlockListeners();
                ui.syncControls();
              });
            }
          } catch (err) {
            if (!(NOEL.state && NOEL.state.muted)) {
              pendingUnlock = true;
              showHint('点击屏幕任意位置开启原声音乐 ♫', 0, true);
              attachUnlockListeners();
            }
          }
        }
      } else {
        useSynthFallback = true;
      }

      onEvent('start', function () {
        if (startingExperience) return;
        if (bgmEl && !useSynthFallback && bgmEl.paused && NOEL.state && !NOEL.state.muted) {
          syncBgmTime(NOEL.timeline ? NOEL.timeline.time : 0);
          bgmEl.volume = getTargetVolume();
          try {
            var sp = bgmEl.play();
            if (sp && typeof sp.catch === 'function') {
              sp.catch(function () {
                if (NOEL.state && NOEL.state.muted) return;
                pendingUnlock = true;
                showHint('点击屏幕任意位置开启原声音乐 ♫', 0, true);
                attachUnlockListeners();
                ui.syncControls();
              });
            }
          } catch (e) { /* ignore */ }
        }
      });

      onEvent('firework-click', function () {
        audio.triggerChime('firework');
      });

      onEvent('sky-text', function () {
        if (useSynthFallback) {
          audio.triggerChime('sky-text');
        }
      });

      onEvent('start', function () {
        if (NOEL.state) NOEL.state.started = true;
        ui.syncControls();
        ui.update(0, NOEL.timeline ? NOEL.timeline.time : 0);
      });

      onEvent('replay', function () {
        stepIndex = 0;
        if (bgmEl && !useSynthFallback) {
          syncBgmTime(0);
          if (NOEL.state && !NOEL.state.muted && !pendingUnlock) {
            try {
              var rp = bgmEl.play();
              if (rp && typeof rp.catch === 'function') {
                rp.catch(function () { /* ignore */ });
              }
            } catch (e) { /* ignore */ }
          }
        } else if (ctx && NOEL.state && !NOEL.state.muted) {
          nextNoteTime = ctx.currentTime + 0.08;
        }
      });

      onEvent('seek', function (payload) {
        var seekT = payload && typeof payload.time === 'number' ? payload.time : (NOEL.timeline ? NOEL.timeline.time : 0);
        if (bgmEl && !useSynthFallback) {
          syncBgmTime(seekT);
        }
      });

      ui.syncControls();
    },

    setMuted: function (muted) {
      var nextMuted = !!muted;
      if (NOEL.state) {
        NOEL.state.muted = nextMuted;
      }
      pendingUnlock = false;
      removeUnlockListeners();
      hideUnlockHint();

      if (!nextMuted) {
        if (bgmEl && !useSynthFallback) {
          bgmEl.muted = false;
          syncBgmTime(NOEL.timeline ? NOEL.timeline.time : 0);
          bgmEl.volume = 0;
          volumeRampActive = true;
          try {
            var p = bgmEl.play();
            if (p && typeof p.then === 'function') {
              p.then(function () {
                ensureBgmAnalyser();
              }).catch(function () { /* ignore */ });
            }
          } catch (e) { /* ignore */ }
        } else {
          if (!ensureAudioContext()) return;
          if (ctx.state === 'suspended') {
            ctx.resume();
          }
          var now = ctx.currentTime;
          musicGain.gain.setValueAtTime(0.65, now);
          masterGain.gain.cancelScheduledValues(now);
          masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), now);
          masterGain.gain.linearRampToValueAtTime(0.55 * getTargetVolume(), now + 0.18);
          nextNoteTime = Math.max(nextNoteTime, now + 0.05);
        }
      } else {
        volumeRampActive = false;
        if (bgmEl && !useSynthFallback) {
          if (bgmEl.paused || bgmEl.volume <= 0.005) {
            bgmEl.volume = 0;
            bgmEl.pause();
          }
        }
        if (ctx && masterGain) {
          var stopAt = ctx.currentTime;
          masterGain.gain.cancelScheduledValues(stopAt);
          masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), stopAt);
          masterGain.gain.linearRampToValueAtTime(0.0001, stopAt + 0.15);
        }
      }
    },

    triggerChime: function (kind) {
      if (!NOEL.state || NOEL.state.muted || pendingUnlock) return;
      if (!useSynthFallback && kind !== 'firework') return;

      if (kind === 'firework') {
        if (!ensureAudioContext()) return;
        if (ctx.state === 'suspended') {
          ctx.resume();
        }
        if (!sfxGain || !masterGain) return;
        var now = ctx.currentTime;
        if (now - lastFireworkChimeAt < 0.06) return;
        lastFireworkChimeAt = now;

        var vol = getTargetVolume();
        if (vol <= 0.001) return;

        if (!useSynthFallback) {
          musicGain.gain.setValueAtTime(0, now);
          masterGain.gain.setTargetAtTime(1.0, now, 0.015);
          sfxGain.gain.setTargetAtTime(0.16 * vol, now, 0.015);
        } else {
          sfxGain.gain.setTargetAtTime(0.72 * vol, now, 0.015);
        }

        if (noiseBuffer) {
          var src = ctx.createBufferSource();
          src.buffer = noiseBuffer;
          var bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(1650 + Math.random() * 650, now);
          bp.Q.value = 1.4;
          var nGain = ctx.createGain();
          nGain.gain.setValueAtTime(0.07, now);
          nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
          src.connect(bp);
          bp.connect(nGain);
          nGain.connect(sfxGain);
          src.start(now);
        }

        var sparkleNotes = [86, 90, 93];
        var note = sparkleNotes[Math.floor(Math.random() * sparkleNotes.length)];
        playCelestaNote(midiToFreq(note), now + 0.015, 0.05, 0.9, sfxGain);
        playCelestaNote(midiToFreq(note + 4), now + 0.06, 0.034, 0.8, sfxGain);
        return;
      }

      if (!ctx || ctx.state !== 'running' || !sfxGain) return;
      var tNow = ctx.currentTime;

      if (kind === 'sky-text') {
        var bloomNotes = [74, 78, 81, 85, 88];
        for (var i = 0; i < bloomNotes.length; i++) {
          playCelestaNote(midiToFreq(bloomNotes[i]), tNow + i * 0.048, 0.065, 1.8, sfxGain);
        }
        return;
      }

      // Fallback act chimes
      var harpNotes = [74, 78, 81, 83, 86];
      for (var k = 0; k < harpNotes.length; k++) {
        playCelestaNote(midiToFreq(harpNotes[k]), tNow + k * 0.055, 0.045, 1.3, sfxGain);
      }
    },

    update: function (dt, t) {
      if (!isExperienceStarted()) return;
      var stepDt = clamp(typeof dt === 'number' ? dt : 0.016, 0, 0.1);
      var muted = Boolean(NOEL.state && NOEL.state.muted);
      var targetVol = muted ? 0 : getTargetVolume();

      if (bgmEl && !useSynthFallback) {
        if (!muted && !pendingUnlock) {
          if (bgmEl.paused) {
            syncBgmTime(typeof t === 'number' ? t : (NOEL.timeline ? NOEL.timeline.time : 0));
            try {
              var p = bgmEl.play();
              if (p && typeof p.then === 'function') {
                p.then(function () { ensureBgmAnalyser(); }).catch(function () { /* ignore */ });
              }
            } catch (e) { /* ignore */ }
          }
          var rampRate = volumeRampActive ? Math.max(0.4, targetVol / 0.25) : 6.0;
          var diff = targetVol - bgmEl.volume;
          if (Math.abs(diff) <= 0.005) {
            bgmEl.volume = targetVol;
            volumeRampActive = false;
          } else {
            var delta = Math.sign(diff) * Math.min(Math.abs(diff), stepDt * rampRate);
            bgmEl.volume = clamp(bgmEl.volume + delta, 0, 1);
          }
          // Sample live FFT energy into NOEL.state.liveAudio when AnalyserNode is active
          if (bgmAnalyser && bgmFreqData && bgmSourceConnected && !bgmEl.paused && NOEL.state && NOEL.state.liveAudio) {
            bgmAnalyser.getByteFrequencyData(bgmFreqData);
            var nBins = bgmFreqData.length;
            var sumBass = 0, sumMid = 0, sumTreb = 0;
            var bEnd = Math.min(nBins, 6);
            var mEnd = Math.min(nBins, 28);
            var tEnd = Math.min(nBins, 72);
            for (var bi = 0; bi < bEnd; bi++) sumBass += bgmFreqData[bi];
            for (var mi = bEnd; mi < mEnd; mi++) sumMid += bgmFreqData[mi];
            for (var ti = mEnd; ti < tEnd; ti++) sumTreb += bgmFreqData[ti];
            var bassN = bEnd > 0 ? sumBass / (bEnd * 255) : 0;
            var midN = mEnd > bEnd ? sumMid / ((mEnd - bEnd) * 255) : 0;
            var trebN = tEnd > mEnd ? sumTreb / ((tEnd - mEnd) * 255) : 0;
            NOEL.state.liveAudio.bass = clamp(bassN * 1.25, 0, 1);
            NOEL.state.liveAudio.mid = clamp(midN * 1.35, 0, 1);
            NOEL.state.liveAudio.treble = clamp(trebN * 1.55, 0, 1);
            NOEL.state.liveAudio.energy = clamp(bassN * 0.52 + midN * 0.30 + trebN * 0.18, 0, 1);
            NOEL.state.liveAudio.active = true;
          } else if (NOEL.state && NOEL.state.liveAudio) {
            NOEL.state.liveAudio.active = false;
          }
        } else if (muted) {
          if (NOEL.state && NOEL.state.liveAudio) NOEL.state.liveAudio.active = false;
          if (!bgmEl.paused) {
            var fadeStep = stepDt * 5.5;
            if (bgmEl.volume <= fadeStep + 0.005) {
              bgmEl.volume = 0;
              bgmEl.pause();
            } else {
              bgmEl.volume = clamp(bgmEl.volume - fadeStep, 0, 1);
            }
          }
        }
        return;
      }

      // Fallback Web Audio music-box scheduler if bgm.mp3 fails to load
      if (muted || !ctx || ctx.state !== 'running') return;
      if (masterGain) {
        masterGain.gain.setTargetAtTime(0.55 * targetVol, ctx.currentTime, 0.04);
      }
      var horizon = ctx.currentTime + 0.14;
      if (nextNoteTime < ctx.currentTime - 0.5) {
        nextNoteTime = ctx.currentTime + 0.04;
      }
      while (nextNoteTime < horizon) {
        scheduleStep(stepIndex, nextNoteTime);
        stepIndex = (stepIndex + 1) % MELODY_STEPS.length;
        nextNoteTime += STEP_DURATION;
      }
    },

    isPlaying: function () {
      if (!NOEL.state || NOEL.state.muted) return false;
      if (bgmEl && !useSynthFallback) {
        return !bgmEl.paused;
      }
      return Boolean(useSynthFallback && ctx && ctx.state === 'running');
    },

    isPendingUnlock: function () {
      return Boolean(pendingUnlock);
    },

    getPlaybackTime: function () {
      if (bgmEl && !useSynthFallback && !bgmEl.paused && !(NOEL.state && NOEL.state.muted) && Number.isFinite(bgmEl.currentTime)) {
        return bgmEl.currentTime;
      }
      return -1;
    }
  };

  NOEL.ui = ui;
  NOEL.audio = audio;
})(window);
