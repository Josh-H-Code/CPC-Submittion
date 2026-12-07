// Scroll-revealed typewriter effect powered by Motion.js (Motion.scroll + Motion.animate)
// Reveals un-animated text character-by-character as the user scrolls down the page.
(function () {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (!window.Motion || !Motion.scroll || !Motion.animate) return;

  const { scroll, animate } = Motion;

  // Wrap every character in text nodes while preserving <strong>, icons, and exact layout
  function prepare(el) {
    if (!el || el.dataset.twReady) return null;
    const fullText = el.textContent.replace(/\s+/g, " ").trim();
    if (!fullText) return null;
    el.dataset.twReady = "1";
    if (!el.getAttribute("aria-label")) el.setAttribute("aria-label", fullText);

    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    let node;
    while ((node = walker.nextNode())) {
      if (node.parentElement && node.parentElement.closest("svg")) continue;
      if (node.nodeValue && node.nodeValue.trim().length > 0) textNodes.push(node);
    }

    const chars = [];
    textNodes.forEach(tn => {
      const frag = document.createDocumentFragment();
      const str = tn.nodeValue.replace(/\s+/g, " ");
      for (const ch of Array.from(str)) {
        const span = document.createElement("span");
        span.className = "tw-ch";
        span.setAttribute("aria-hidden", "true");
        span.textContent = ch;
        frag.appendChild(span);
        chars.push(span);
      }
      tn.parentNode.replaceChild(frag, tn);
    });

    const caret = document.createElement("span");
    caret.className = "tw-caret";
    caret.setAttribute("aria-hidden", "true");
    return { el, chars, caret, lastCount: -1, ctrl: null };
  }

  function renderCount(state, count) {
    if (count === state.lastCount) return;
    state.lastCount = count;
    const { chars, caret } = state;
    for (let i = 0; i < chars.length; i++) {
      chars[i].style.visibility = i < count ? "visible" : "hidden";
    }
    if (count > 0 && count < chars.length) {
      chars[count - 1].after(caret);
    } else {
      caret.remove();
    }
  }

  // Timed typewriter (used for the modal popup which opens on click)
  function runTimedTypewriter(state) {
    if (!state || !state.chars.length) return;
    if (state.ctrl) state.ctrl.stop();
    if (window.motionPaused) {
      renderCount(state, state.chars.length);
      return;
    }
    renderCount(state, 0);
    const duration = Math.min(2.0, Math.max(0.45, state.chars.length * 0.022));
    state.ctrl = animate(0, state.chars.length, {
      duration,
      ease: "linear",
      onUpdate(latest) {
        renderCount(state, Math.min(state.chars.length, Math.floor(latest)));
      },
      onComplete() {
        renderCount(state, state.chars.length);
      }
    });
  }

  // All text on the page that doesn't already have its own text animation
  const selectors = [
    ".china-spotlight__kicker",
    ".china-spotlight__desc",
    ".globe-intro",
    ".stage-bridge__caption",
    "#table-title",
    ".globe-source",
    ".footer__question"
  ];

  const scrollStates = [];
  selectors.forEach(sel => {
    document.querySelectorAll(sel).forEach(el => {
      const state = prepare(el);
      if (!state) return;
      scrollStates.push(state);

      // Bottom-of-page elements finish typing by the time you reach the bottom
      const nearBottom = el.matches(".footer__question, .globe-source");
      const offset = nearBottom ? ["start 0.98", "end 0.98"] : ["start 0.94", "start 0.52"];

      scroll(progress => {
        if (window.motionPaused) {
          renderCount(state, state.chars.length);
          return;
        }
        const count = Math.round(Math.max(0, Math.min(1, progress)) * state.chars.length);
        renderCount(state, count);
      }, { target: el, offset });
    });
  });

  // If the user toggles "Pause animations", reveal all text immediately
  const toggleBtn = document.getElementById("motion-toggle");
  if (toggleBtn) {
    toggleBtn.addEventListener("click", () => {
      if (window.motionPaused) {
        scrollStates.forEach(s => renderCount(s, s.chars.length));
      }
    });
  }
})();
