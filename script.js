const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
window.motionPaused = false;

// Rotating banner (seamless marquee: two identical groups, move -50%)
const marquee = gsap.to(".banner__track", { xPercent: -50, duration: 25, ease: "none", repeat: -1 });

// "warming": colour heats orange -> red while bouncing, forever.
// White #f2f2f2 (5.9:1) -> orange #ff9800 (3.07:1) on #336838: both pass AA for large text.
const warmColour = gsap.fromTo(".warming", { color: "#f2f2f2" },
  { color: "#ff9800", duration: 2.5, ease: "power1.inOut", repeat: -1, yoyo: true });
const warmBounce = reduceMotion ? null : gsap.to(".warming", { y: -18, duration: 0.45, ease: "power2.out", repeat: -1, yoyo: true });

// WCAG 2.2.2: users can pause moving content. Reduced-motion users start paused.
const motionTweens = [marquee, warmBounce].filter(Boolean);
const toggle = document.getElementById("motion-toggle");
function setPaused(p) {
  window.motionPaused = p;
  document.body.classList.toggle("motion-paused", p);
  motionTweens.forEach(t => t.paused(p));
  toggle.setAttribute("aria-pressed", String(p));
  toggle.textContent = p ? "Play animations" : "Pause animations";
}
toggle.addEventListener("click", () => setPaused(!window.motionPaused));
if (reduceMotion) setPaused(true);

// Footer tips: GSAP SplitText
gsap.registerPlugin(SplitText);
const tipSplits = [];
document.querySelectorAll(".tip__text").forEach(el => {
  const split = SplitText.create(el, { type: "chars,words", aria: "auto" });
  tipSplits.push({ el, split });
  if (!reduceMotion) gsap.set(split.chars, { opacity: 0, y: 30 });
  el.closest(".tip").addEventListener("mouseenter", () => {
    if (reduceMotion || window.motionPaused) return;
    gsap.fromTo(split.chars, { y: 0 }, { y: -10, duration: 0.25, stagger: { each: 0.03, yoyo: true, repeat: 1 }, ease: "power2.out", overwrite: "auto" });
  });
});
if (!reduceMotion) {
  new IntersectionObserver((entries, obs) => {
    if (!entries[0].isIntersecting) return;
    obs.disconnect();
    tipSplits.forEach(({ split }, i) =>
      gsap.to(split.chars, { opacity: 1, y: 0, duration: 0.6, ease: "back.out(2)", stagger: 0.04, delay: i * 0.25 }));
  }, { threshold: 0.4 }).observe(document.querySelector(".footer"));
}
