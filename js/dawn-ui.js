/*
 * Required Notice: Copyright 2026 清晨方白晓 (Fang Baixiao in the morning)
 * Adapted micro-interactions from DawnUI (PolyForm Noncommercial License 1.0.0)
 * Selected components:
 *  - 01 Elastic · Gooey Tab Bar (gooey-tab-bar)
 *  - 01 Elastic · Bell Toggle (bell-toggle)
 *  - 01 Elastic · Squash Play (squash-play)
 *  - 02 Instant · Star Spark (star-spark)
 *  - 02 Instant · Equalizer (equalizer)
 *  - 02 Instant · Toast Stack (toast-stack)
 *  - 08 Tactile · Wave/Liquid Fader (wave-fader / liquid-fader)
 *
 * Notice: Noncommercial use only under PolyForm Noncommercial 1.0.0.
 * Commercial use requires permission from 清晨方白晓.
 */
(function (global) {
  'use strict';

  var NOEL = global.NOEL = global.NOEL || {};
  var SPRING = 'cubic-bezier(0.34, 1.56, 0.64, 1)';
  var LEAD_EASE = 'cubic-bezier(0.5, 0, 0.2, 1)';

  var TOAST_ICONS = {
    star: '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M8 1.2l1.8 4.4 4.7.4-3.6 3.1 1.1 4.6L8 11.2 4 13.7l1.1-4.6L1.5 6l4.7-.4z" fill="currentColor"/></svg>',
    bell: '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4.2 10.6V6.8a3.8 3.8 0 0 1 7.6 0v3.8l1.2 1.4H3z"/><path d="M6.6 13.8a1.5 1.5 0 0 0 2.8 0"/></svg>',
    music: '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6.2 12.2V4.3l6.6-1.5v7.9"/><circle cx="4.5" cy="12.2" r="1.7" fill="currentColor"/><circle cx="11.1" cy="10.7" r="1.7" fill="currentColor"/></svg>',
    snow: '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M8 1.5v13M2.4 4.8l11.2 6.4M13.6 4.8L2.4 11.2"/></svg>',
    spark: '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M8 0.8L9.6 6.4L15.2 8L9.6 9.6L8 15.2L6.4 9.6L0.8 8L6.4 6.4Z" fill="currentColor"/></svg>'
  };

  function isReducedMotion() {
    if (NOEL.state && typeof NOEL.state.reducedMotion === 'boolean') {
      return NOEL.state.reducedMotion;
    }
    return Boolean(
      typeof global.matchMedia === 'function' &&
      global.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  // ---------------------------------------------------------------------------
  // 1. Modern Web Guidance Top-Layer Popover Helpers
  // ---------------------------------------------------------------------------
  var _supportsDisplayTransition;

  function supportsPopover() {
    return typeof HTMLElement !== 'undefined' &&
      Object.prototype.hasOwnProperty.call(HTMLElement.prototype, 'popover');
  }

  function canTransitionDisplay() {
    if (_supportsDisplayTransition !== undefined) return _supportsDisplayTransition;
    if (!global.CSS || typeof global.CSS.supports !== 'function' ||
        !global.CSS.supports('transition-behavior', 'allow-discrete') || !document.body) {
      return false;
    }
    var probe = document.createElement('div');
    probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
    document.body.appendChild(probe);
    global.getComputedStyle(probe).display;
    probe.style.display = 'none';
    _supportsDisplayTransition = global.getComputedStyle(probe).display === 'block';
    probe.remove();
    return _supportsDisplayTransition;
  }

  function supportsTopLayerExit() {
    return Boolean(
      global.CSS &&
      typeof global.CSS.supports === 'function' &&
      global.CSS.supports('overlay', 'auto') &&
      canTransitionDisplay()
    );
  }

  function openPopoverSafe(el) {
    if (!el) return;
    el.removeAttribute('data-closing');
    if (supportsPopover() && typeof el.showPopover === 'function') {
      try {
        if (!el.matches(':popover-open')) {
          el.showPopover();
        }
      } catch (e) {
        el.classList.add('is-open');
      }
    } else {
      el.classList.add('is-open');
    }
    el.setAttribute('aria-hidden', 'false');
  }

  function closePopoverSafe(el) {
    if (!el) return Promise.resolve();
    var useNative = supportsPopover() && typeof el.hidePopover === 'function';
    var isCurrentlyOpen = useNative
      ? (function () { try { return el.matches(':popover-open'); } catch (e) { return el.classList.contains('is-open'); } })()
      : el.classList.contains('is-open');

    if (!isCurrentlyOpen) return Promise.resolve();

    var finalize = function () {
      el.removeAttribute('data-closing');
      if (useNative) {
        try {
          if (el.matches(':popover-open')) el.hidePopover();
        } catch (e) { /* ignore */ }
      }
      el.classList.remove('is-open');
      el.setAttribute('aria-hidden', 'true');
    };

    if (!useNative || !supportsTopLayerExit()) {
      el.setAttribute('data-closing', '');
      var animations = typeof el.getAnimations === 'function'
        ? el.getAnimations({ subtree: true })
        : [];
      if (animations.length === 0 || isReducedMotion()) {
        return new Promise(function (resolve) {
          global.setTimeout(function () {
            if (!el.hasAttribute('data-closing')) return resolve();
            finalize();
            resolve();
          }, isReducedMotion() ? 100 : 180);
        });
      }
      return Promise.race([
        Promise.allSettled(animations.map(function (a) { return a.finished; })),
        new Promise(function (r) { global.setTimeout(r, 600); })
      ]).then(function () {
        if (!el.hasAttribute('data-closing')) return;
        finalize();
      });
    }

    finalize();
    return Promise.resolve();
  }

  // ---------------------------------------------------------------------------
  // 2. DawnUI Gooey Tab Bar (worm-stretch sliding capsule indicator)
  // ---------------------------------------------------------------------------
  var gooeyRegistry = [];

  function measureAndMoveGooey(entry, snap) {
    var container = entry.container;
    var ind = entry.ind;
    if (!container || !ind) return;
    var buttons = container.querySelectorAll(entry.selector);
    var activeBtn = null;
    var activeIdx = -1;
    for (var i = 0; i < buttons.length; i++) {
      if (buttons[i].classList.contains('is-active')) {
        activeBtn = buttons[i];
        activeIdx = i;
        break;
      }
    }
    if (!activeBtn) {
      ind.style.opacity = '0';
      return;
    }

    var cw = container.clientWidth;
    if (cw <= 0) return;

    var cRect = container.getBoundingClientRect();
    var bRect = activeBtn.getBoundingClientRect();
    var left = Math.max(0, bRect.left - cRect.left);
    var right = Math.max(0, cRect.right - bRect.right);

    ind.style.opacity = '1';
    if (snap || isReducedMotion() || entry.lastIdx < 0 || entry.lastIdx === activeIdx) {
      ind.style.transition = 'opacity 0.18s ease';
      ind.style.left = left.toFixed(1) + 'px';
      ind.style.right = right.toFixed(1) + 'px';
    } else {
      var dir = activeIdx > entry.lastIdx ? 1 : -1;
      var lead = dir > 0 ? 'right' : 'left';
      var trail = dir > 0 ? 'left' : 'right';
      ind.style.transition =
        lead + ' 0.24s ' + LEAD_EASE + ', ' +
        trail + ' 0.46s ' + SPRING + ' 0.06s, ' +
        'opacity 0.18s ease';
      ind.style.left = left.toFixed(1) + 'px';
      ind.style.right = right.toFixed(1) + 'px';
    }
    entry.lastIdx = activeIdx;
  }

  function initGooeyTabs(containerEl, buttonSelector) {
    if (!containerEl) return null;
    var existing = gooeyRegistry.find(function (e) { return e.container === containerEl; });
    if (existing) {
      measureAndMoveGooey(existing, false);
      return existing;
    }

    var ind = containerEl.querySelector('.dawn-gooey-ind');
    if (!ind) {
      ind = document.createElement('span');
      ind.className = 'dawn-gooey-ind';
      ind.setAttribute('aria-hidden', 'true');
      containerEl.insertBefore(ind, containerEl.firstChild);
    }
    containerEl.classList.add('has-gooey-ind');

    var entry = {
      container: containerEl,
      selector: buttonSelector,
      ind: ind,
      lastIdx: -1,
      ro: null
    };
    gooeyRegistry.push(entry);

    if (typeof global.ResizeObserver === 'function') {
      entry.ro = new global.ResizeObserver(function () {
        measureAndMoveGooey(entry, true);
      });
      entry.ro.observe(containerEl);
    }

    global.requestAnimationFrame(function () {
      measureAndMoveGooey(entry, true);
    });
    return entry;
  }

  function syncGooeyTabs(containerEl, snap) {
    if (!containerEl) {
      for (var i = 0; i < gooeyRegistry.length; i++) {
        measureAndMoveGooey(gooeyRegistry[i], Boolean(snap));
      }
      return;
    }
    for (var j = 0; j < gooeyRegistry.length; j++) {
      if (gooeyRegistry[j].container === containerEl) {
        measureAndMoveGooey(gooeyRegistry[j], Boolean(snap));
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 3. DawnUI Star Spark (dual-layer star rotation + 6 radial WAAPI spark rays)
  // ---------------------------------------------------------------------------
  function triggerStarSpark(buttonEl, forceOn) {
    if (!buttonEl) return;
    var wrap = buttonEl.querySelector('.dawn-star-spark');
    if (!wrap) return;
    var isOn = typeof forceOn === 'boolean'
      ? forceOn
      : buttonEl.classList.contains('is-active');
    wrap.classList.toggle('is-spark-on', isOn);

    if (!isOn || isReducedMotion()) return;
    var rays = wrap.querySelectorAll('i');
    for (var i = 0; i < rays.length; i++) {
      var ray = rays[i];
      var ang = (i * 60 - 90) * (Math.PI / 180);
      var dx = Math.cos(ang) * 14;
      var dy = Math.sin(ang) * 14;
      var rot = i * 60;
      if (typeof ray.animate === 'function') {
        ray.animate(
          [
            { opacity: 0, transform: 'translate(0px, 0px) rotate(' + rot + 'deg) scaleY(0.4)' },
            { opacity: 1, transform: 'translate(' + (dx * 0.55).toFixed(1) + 'px, ' + (dy * 0.55).toFixed(1) + 'px) rotate(' + rot + 'deg) scaleY(1.2)', offset: 0.35 },
            { opacity: 0, transform: 'translate(' + dx.toFixed(1) + 'px, ' + dy.toFixed(1) + 'px) rotate(' + rot + 'deg) scaleY(0.3)' }
          ],
          { duration: 520, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
        );
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 4. DawnUI Bell Toggle & Live Beat Equalizer
  // ---------------------------------------------------------------------------
  var lastBellRingAt = 0;

  function ringBell(buttonEl, minIntervalMs) {
    if (!buttonEl || isReducedMotion()) return;
    var now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    var cooldown = typeof minIntervalMs === 'number' ? minIntervalMs : 480;
    if (now - lastBellRingAt < cooldown) return;
    lastBellRingAt = now;

    var bell = buttonEl.querySelector('.dawn-bell-ic');
    if (!bell) return;
    bell.classList.remove('is-ringing');
    void bell.offsetWidth;
    bell.classList.add('is-ringing');
  }

  function updateEqualizer(eqEl, eqBars, isPlaying, muted) {
    if (!eqEl) return;
    var bars = eqEl.querySelectorAll('i');
    var active = Boolean(isPlaying && !muted);
    eqEl.classList.toggle('is-paused', !active);
    for (var i = 0; i < bars.length; i++) {
      var val = active && eqBars && typeof eqBars[i] === 'number'
        ? Math.max(0.14, Math.min(1, eqBars[i]))
        : 0.16;
      bars[i].style.transform = 'scaleY(' + val.toFixed(3) + ')';
    }
  }

  // ---------------------------------------------------------------------------
  // 5. DawnUI Squash Play & Snowflake Rewind Spin
  // ---------------------------------------------------------------------------
  function attachSquashPress(el) {
    if (!el || el.dataset.dawnSquashBound === '1') return;
    el.dataset.dawnSquashBound = '1';

    var release = function () {
      if (isReducedMotion()) {
        el.style.removeProperty('--squash-sx');
        el.style.removeProperty('--squash-sy');
        return;
      }
      el.classList.remove('is-squashed');
    };

    el.addEventListener('pointerdown', function () {
      if (isReducedMotion()) return;
      el.classList.add('is-squashed');
    });
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('pointerleave', release);
  }

  function spinRewindIcon(buttonEl) {
    if (!buttonEl || isReducedMotion()) return;
    var ic = buttonEl.querySelector('.dawn-rewind-ic');
    if (!ic) return;
    if (typeof ic.animate === 'function') {
      ic.animate(
        [
          { transform: 'rotate(0deg)' },
          { transform: 'rotate(-360deg)' }
        ],
        { duration: 540, easing: SPRING }
      );
    } else {
      ic.classList.remove('is-spinning');
      void ic.offsetWidth;
      ic.classList.add('is-spinning');
    }
  }

  // ---------------------------------------------------------------------------
  // 6. DawnUI Toast Stack (max 2 stacked festive notifications)
  // ---------------------------------------------------------------------------
  var toastContainer = null;
  var activeToasts = [];

  function layoutToasts() {
    for (var i = 0; i < activeToasts.length; i++) {
      var idxFromFront = activeToasts.length - 1 - i;
      var item = activeToasts[i];
      item.el.dataset.stackIndex = String(idxFromFront);
      if (idxFromFront === 0) {
        item.el.classList.add('is-front');
        item.el.classList.remove('is-behind');
      } else {
        item.el.classList.remove('is-front');
        item.el.classList.add('is-behind');
      }
    }
    if (toastContainer) {
      toastContainer.classList.toggle('is-visible', activeToasts.length > 0);
    }
  }

  function removeToastEntry(entry) {
    if (!entry || entry.removed) return;
    entry.removed = true;
    if (entry.timer) {
      global.clearTimeout(entry.timer);
      entry.timer = 0;
    }
    entry.el.classList.add('is-exiting');
    var idx = activeToasts.indexOf(entry);
    if (idx !== -1) activeToasts.splice(idx, 1);
    layoutToasts();

    global.setTimeout(function () {
      if (entry.el.parentNode) entry.el.parentNode.removeChild(entry.el);
    }, isReducedMotion() ? 140 : 320);
  }

  function pushToast(message, options) {
    var opts = options || {};
    toastContainer = toastContainer || document.getElementById('hud-hint');
    if (!toastContainer || !message) return null;

    var isUnlock = Boolean(opts.isUnlockHint);
    var durationMs = typeof opts.durationMs === 'number' ? opts.durationMs : 3200;
    var iconKind = opts.icon || (isUnlock ? 'bell' : 'spark');

    if (isUnlock) {
      for (var u = activeToasts.length - 1; u >= 0; u--) {
        if (activeToasts[u].isUnlock) return activeToasts[u];
      }
    } else {
      // Remove duplicate identical non-unlock toast
      for (var d = activeToasts.length - 1; d >= 0; d--) {
        if (activeToasts[d].message === message) {
          removeToastEntry(activeToasts[d]);
        }
      }
    }

    // Keep max 2 visible cards (drop oldest)
    while (activeToasts.length >= 2) {
      removeToastEntry(activeToasts[0]);
    }

    var card = document.createElement('div');
    card.className = 'dawn-toast-item';
    var icSpan = document.createElement('span');
    icSpan.className = 'dawn-toast-ic';
    icSpan.innerHTML = TOAST_ICONS[iconKind] || TOAST_ICONS.spark;
    var txSpan = document.createElement('span');
    txSpan.className = 'dawn-toast-text';
    txSpan.textContent = message;
    card.appendChild(icSpan);
    card.appendChild(txSpan);

    toastContainer.appendChild(card);

    var entry = {
      el: card,
      message: message,
      isUnlock: isUnlock,
      removed: false,
      timer: 0
    };
    activeToasts.push(entry);

    global.requestAnimationFrame(function () {
      card.classList.add('is-entered');
      layoutToasts();
    });

    if (durationMs > 0) {
      entry.timer = global.setTimeout(function () {
        removeToastEntry(entry);
      }, durationMs);
    }

    return entry;
  }

  function clearUnlockToast() {
    for (var i = activeToasts.length - 1; i >= 0; i--) {
      if (activeToasts[i].isUnlock) {
        removeToastEntry(activeToasts[i]);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 7. DawnUI Liquid Faders (velocity-reactive fluid level & sheen)
  // ---------------------------------------------------------------------------
  var faderStates = [];

  function syncLiquidFader(inputEl) {
    if (!inputEl) return;
    var wrap = inputEl.closest('.liquid-fader-wrap');
    if (!wrap) return;
    var min = parseFloat(inputEl.min || '0');
    var max = parseFloat(inputEl.max || '100');
    var val = parseFloat(inputEl.value || '0');
    var pct = max > min ? Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100)) : 0;
    wrap.style.setProperty('--fill-pct', pct.toFixed(2) + '%');
  }

  function initLiquidFaders(rootEl) {
    var root = rootEl || document;
    var inputs = root.querySelectorAll('.liquid-fader-wrap input[type="range"]');
    for (var i = 0; i < inputs.length; i++) {
      (function (inputEl) {
        if (inputEl.dataset.dawnFaderBound === '1') {
          syncLiquidFader(inputEl);
          return;
        }
        inputEl.dataset.dawnFaderBound = '1';
        var wrap = inputEl.closest('.liquid-fader-wrap');
        var prevVal = parseFloat(inputEl.value || '0');
        var settleTimer = 0;
        syncLiquidFader(inputEl);

        inputEl.addEventListener('input', function () {
          var nextVal = parseFloat(inputEl.value || '0');
          var min = parseFloat(inputEl.min || '0');
          var max = parseFloat(inputEl.max || '100');
          var span = Math.max(0.0001, max - min);
          var delta = (nextVal - prevVal) / span;
          prevVal = nextVal;
          syncLiquidFader(inputEl);

          if (!isReducedMotion() && wrap) {
            var tilt = Math.max(-7, Math.min(7, delta * 68));
            wrap.style.setProperty('--tilt', tilt.toFixed(2) + 'deg');
            wrap.classList.add('is-dragging');
            if (settleTimer) global.clearTimeout(settleTimer);
            settleTimer = global.setTimeout(function () {
              wrap.style.setProperty('--tilt', '0deg');
              wrap.classList.remove('is-dragging');
            }, 140);
          }
        });

        inputEl.addEventListener('pointerup', function () {
          if (wrap) {
            wrap.style.setProperty('--tilt', '0deg');
            wrap.classList.remove('is-dragging');
          }
        });

        faderStates.push(inputEl);
      })(inputs[i]);
    }
  }

  function syncAllLiquidFaders() {
    for (var i = 0; i < faderStates.length; i++) {
      syncLiquidFader(faderStates[i]);
    }
  }

  NOEL.dawnUI = {
    supportsPopover: supportsPopover,
    canTransitionDisplay: canTransitionDisplay,
    supportsTopLayerExit: supportsTopLayerExit,
    openPopoverSafe: openPopoverSafe,
    closePopoverSafe: closePopoverSafe,
    initGooeyTabs: initGooeyTabs,
    syncGooeyTabs: syncGooeyTabs,
    triggerStarSpark: triggerStarSpark,
    ringBell: ringBell,
    updateEqualizer: updateEqualizer,
    attachSquashPress: attachSquashPress,
    spinRewindIcon: spinRewindIcon,
    pushToast: pushToast,
    clearUnlockToast: clearUnlockToast,
    initLiquidFaders: initLiquidFaders,
    syncLiquidFader: syncLiquidFader,
    syncAllLiquidFaders: syncAllLiquidFaders
  };
})(window);
