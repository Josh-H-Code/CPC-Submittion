// Scroll-triggered fade-ins (GSAP ScrollTrigger). Each part of the page fades in as it enters the viewport.
(function () {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return; // content simply stays visible
  gsap.registerPlugin(ScrollTrigger, SplitText);

  // Smooth scroll-scrubbed fade-in: every part of the page fades in as you scroll into it
  const reveal = (targets, vars, trigger, start, end) => {
    const els = gsap.utils.toArray(targets);
    if (!els.length) return;
    gsap.fromTo(els,
      Object.assign({ opacity: 0, y: 28 }, vars && vars.from ? vars.from : {}),
      Object.assign({
        opacity: 1, y: 0, x: 0, scale: 1, ease: "power2.out",
        scrollTrigger: {
          trigger: trigger || els[0],
          start: start || "top 95%",
          end: end || "top 58%",
          scrub: 0.5
        }
      }, vars && vars.to ? vars.to : {})
    );
  };

  // Hero: fades in smoothly as the page loads
  gsap.from(".banner", { opacity: 0, duration: 0.8, ease: "power2.out", clearProps: "opacity" });
  gsap.from(".hero__title", { opacity: 0, y: 30, duration: 1.1, ease: "power2.out", delay: 0.15, clearProps: "opacity,transform" });
  gsap.from(".motion-toggle", { opacity: 0, duration: 0.8, delay: 0.45, clearProps: "opacity" });
  gsap.from(".hero .deco", { opacity: 0, y: 25, duration: 1.1, delay: 0.25, ease: "power2.out", clearProps: "opacity,transform" });

  // Webflow IX2 "THE WORLD WIDE WEB" style scroll-scrubbed fade + continuous zoom-in
  function zoomTitle(stageSelector) {
    const heading = document.querySelector(stageSelector + " .spotlight-heading");
    if (!heading) return;
    const tl = gsap.timeline({
      scrollTrigger: {
        trigger: heading,
        start: "top 100%",
        end: "bottom 10%",
        scrub: 0.4
      }
    });
    tl.fromTo(heading, { opacity: 0 }, { opacity: 1, duration: 0.25, ease: "power1.out" }, 0)
      .fromTo(heading, { scale: 0.42 }, { scale: 1.3, duration: 1, ease: "none" }, 0);
  }

  // China, USA, and India globe sections
  const stageGlobes = [
    ["#globe-stage", () => window.chinaGlobe],
    ["#usa-stage", () => window.usaGlobe],
    ["#india-stage", () => window.indiaGlobe]
  ];
  stageGlobes.forEach(([stage, getGlobe]) => {
    reveal(stage + " .china-spotlight__rule, " + stage + " .china-spotlight__kicker", { from: { y: 24 }, to: { stagger: 0.08 } }, stage, "top 96%", "top 68%");
    zoomTitle(stage);
    reveal(stage + " .china-spotlight__desc, " + stage + " .china-spotlight__actions, " + stage + " .globe-intro", { from: { y: 26 }, to: { stagger: 0.1 } }, stage + " .china-spotlight__desc", "top 96%", "top 62%");
    reveal(stage + " .globe-wrap", { from: { y: 40, scale: 0.95 } }, stage + " .globe-wrap", "top 98%", "top 60%");

    // Start zoomed directly onto the featured country's bubble (0) and smoothly zoom out to half-Earth (1) as you scroll
    const zState = { p: 0 };
    gsap.to(zState, {
      p: 1,
      ease: "power1.out",
      scrollTrigger: {
        trigger: stage + " .globe-wrap",
        start: "top 92%",
        end: "top 18%",
        scrub: 0.45
      },
      onUpdate() {
        const g = getGlobe();
        if (g && g.setScrollProgress) g.setScrollProgress(zState.p);
      }
    });
  });

  // Reusable scroll-scrubbed flight-arc bridge animation (also fades in as you scroll to it)
  function animateBridge(bridgeId) {
    const bridge = document.getElementById(bridgeId);
    if (!bridge) return;
    reveal(bridge, { from: { y: 20 } }, bridge, "top 98%", "top 72%");
    const arc = bridge.querySelector(".stage-bridge__arc");
    const dot = bridge.querySelector(".stage-bridge__dot");
    if (!arc) return;
    const len = arc.getTotalLength();
    gsap.set(arc, { strokeDasharray: len, strokeDashoffset: len });
    const prog = { t: 0 };
    const tl = gsap.timeline({
      scrollTrigger: { trigger: bridge, start: "top 88%", end: "bottom 35%", scrub: 0.4 }
    });
    tl.to(arc, { strokeDashoffset: 0, ease: "none" }, 0)
      .to(prog, {
        t: 1, ease: "none",
        onUpdate() {
          const pt = arc.getPointAtLength(len * prog.t);
          dot.setAttribute("cx", pt.x.toFixed(1));
          dot.setAttribute("cy", pt.y.toFixed(1));
        }
      }, 0)
      .fromTo(bridge.querySelector(".stage-bridge__tag--from"), { scale: 1.06 }, { scale: 0.94, opacity: 0.7, ease: "none" }, 0)
      .fromTo(bridge.querySelector(".stage-bridge__tag--to"), { scale: 0.92, opacity: 0.55 }, { scale: 1.06, opacity: 1, ease: "none" }, 0);
  }
  animateBridge("stage-bridge");
  animateBridge("stage-bridge-india");

  // Legend, info panels, data table, and source
  reveal(".legend", { from: { y: 20 } }, ".legend", "top 96%", "top 72%");
  reveal(".panels-grid .panel", { from: { y: 36 }, to: { stagger: 0.14 } }, ".panels-grid", "top 96%", "top 58%");
  reveal(".data-table", { from: { y: 30 } }, ".data-table", "top 96%", "top 65%");
  reveal(".globe-source", { from: { y: 16 } }, ".globe-source", "top 98%", "bottom 95%");

  // Decorative hills / leaves
  reveal(".main-deco", { from: { y: 0 } }, ".globe-content", "top 98%", "top 60%");

  // Footer banner (reaches full opacity as soon as you scroll to the bottom)
  reveal(".footer__question", { from: { x: -35, y: 0 } }, ".footer", "top 98%", "bottom 98%");
  reveal(".tip", { from: { y: 28 }, to: { stagger: 0.12 } }, ".footer", "top 98%", "bottom 98%");

  // Leaves sway left and right as the page scrolls (scrubbed to scroll position)
  gsap.utils.toArray(".deco use").forEach((leaf, i) => {
    const amp = 5 + (i % 3) * 2;           // slightly different sway per leaf cluster
    const dir = i % 2 ? -1 : 1;
    gsap.set(leaf, { svgOrigin: "100 290" });  // pivot at the base of the cluster
    gsap.to(leaf, {
      keyframes: [{ rotation: -amp * dir }, { rotation: amp * dir }, { rotation: -amp * dir }, { rotation: amp * dir }, { rotation: 0 }],
      ease: "sine.inOut",
      scrollTrigger: { trigger: document.body, start: "top top", end: "bottom bottom", scrub: 0.3 }
    });
  });

  // Idle sway: leaves also drift gently on their own when the page is still
  gsap.utils.toArray(".deco use").forEach((leaf, i) => {
    const t = gsap.to(leaf, { skewX: (i % 2 ? -1 : 1) * (4 + (i % 3)), duration: 1.1 + i * 0.15, ease: "sine.inOut", yoyo: true, repeat: -1 });
    if (typeof motionTweens !== "undefined") { motionTweens.push(t); if (window.motionPaused) t.paused(true); }
  });

  window.addEventListener("load", () => ScrollTrigger.refresh());
})();
