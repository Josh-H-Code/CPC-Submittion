(function () {
  const R = 1;
  const MIN_ZOOM = 0.52, MAX_ZOOM = 1.65;
  const vals = EMISSIONS_2023.map(d => Math.abs(d.v));
  const maxV = Math.max.apply(null, vals);
  const c0 = new THREE.Color(0xffffe6), c1 = new THREE.Color(0xfff066), c2 = new THREE.Color(0xffc414), c3 = new THREE.Color(0xff8c00), c4 = new THREE.Color(0xe62e00), c5 = new THREE.Color(0xa80000);
  const lerpStops = (stops, t) => {
    const s = Math.max(0, Math.min(1, t)) * (stops.length - 1);
    const i = Math.min(Math.floor(s), stops.length - 2);
    return stops[i].clone().lerp(stops[i + 1], s - i);
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // lat/lon (degrees) -> point on sphere matching an equirectangular texture
  function toVec(lat, lon, r) {
    const phi = (90 - lat) * Math.PI / 180, th = (lon + 180) * Math.PI / 180;
    return new THREE.Vector3(-r * Math.sin(phi) * Math.cos(th), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(th));
  }

  function rotYForIso(iso) {
    const d = EMISSIONS_2023.find(x => x.iso === iso);
    const v = d ? toVec(d.lat, d.lon, 1) : new THREE.Vector3(0, 0, 1);
    return -Math.atan2(v.x, v.z);
  }

  function createGlobe(stageEl, opts) {
    if (!stageEl) return null;
    const canvas = stageEl.querySelector('.globe-canvas');
    const wrap = stageEl.querySelector('.globe-wrap');
    const tip = stageEl.querySelector('.globe-tip');
    const viewToggle = stageEl.querySelector('.globe-view-btn');
    const focusBtn = stageEl.querySelector('.focus-country-btn');

    let fullView = false;
    let baseZ = 2.6;
    let zoomScale = 1;
    let scrollProgress = reduce ? 1 : 0; // 0 = zoomed directly onto featured country bubble, 1 = half-Earth view
    let smoothProgress = scrollProgress;
    let targetZ = baseZ;
    let inView = true;

    const getTargetZ = () => baseZ * zoomScale;

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.z = baseZ;

    scene.add(new THREE.AmbientLight(0xffffff, 0.9));
    const sun = new THREE.DirectionalLight(0xffffff, 0.6);
    sun.position.set(5, 3, 5);
    scene.add(sun);

    const globe = new THREE.Group();
    scene.add(globe);

    // Unified monochrome shader graph:
    // Earth Map.jpg -> Luminance -> Contrast Curve -> 3-Stop Monochrome Ramp -> Half-Lambert Sun -> Fresnel Rim
    const pal = opts.palette || { shadow: 0x162b18, mid: 0x336838, highlight: 0x9fbfa2, rim: 0x9fbfa2 };
    new THREE.TextureLoader().load(EARTH_MAP_DATA_URL, function (tex) {
      tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      const monoMat = new THREE.ShaderMaterial({
        uniforms: {
          uMap: { value: tex },
          uShadow: { value: new THREE.Color(pal.shadow) },
          uMid: { value: new THREE.Color(pal.mid) },
          uHighlight: { value: new THREE.Color(pal.highlight) },
          uRim: { value: new THREE.Color(pal.rim) },
          uSunDir: { value: new THREE.Vector3(5, 3, 5).normalize() }
        },
        vertexShader: `
          varying vec2 vUv;
          varying vec3 vNormalWorld;
          varying vec3 vNormalView;
          varying vec3 vViewPos;
          void main() {
            vUv = uv;
            vNormalWorld = normalize(mat3(modelMatrix) * normal);
            vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
            vViewPos = -mvPos.xyz;
            vNormalView = normalize(normalMatrix * normal);
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: `
          uniform sampler2D uMap;
          uniform vec3 uShadow;
          uniform vec3 uMid;
          uniform vec3 uHighlight;
          uniform vec3 uRim;
          uniform vec3 uSunDir;
          varying vec2 vUv;
          varying vec3 vNormalWorld;
          varying vec3 vNormalView;
          varying vec3 vViewPos;

          void main() {
            // 1. Texture sample -> Luminance (desaturate)
            vec3 texCol = texture2D(uMap, vUv).rgb;
            float luma = dot(texCol, vec3(0.299, 0.587, 0.114));

            // 2. Contrast & levels curve to separate dark oceans from crisp landmasses
            float level = smoothstep(0.025, 0.72, luma);
            level = pow(level, 0.75);

            // 3. 3-stop monochrome color ramp (shadow -> midtone -> highlight)
            vec3 baseCol = level < 0.5
              ? mix(uShadow, uMid, level * 2.0)
              : mix(uMid, uHighlight, (level - 0.5) * 2.0);

            // 4. Half-Lambert directional sun shading for smooth 3D volume
            float ndotl = dot(normalize(vNormalWorld), normalize(uSunDir));
            float light = 0.58 + 0.42 * (ndotl * 0.5 + 0.5);
            vec3 shaded = baseCol * light;

            // 5. Fresnel atmospheric rim glow
            float rim = 1.0 - max(0.0, dot(normalize(vNormalView), normalize(vViewPos)));
            vec3 finalCol = shaded + uRim * pow(rim, 2.3) * 0.62;

            gl_FragColor = vec4(finalCol, 1.0);
          }
        `
      });
      globe.add(new THREE.Mesh(new THREE.SphereGeometry(R, 64, 64), monoMat));
    });

    // 3D particle effects streaming off the globe into the background
    const pCfg = opts.particles || { count: 140, colorA: pal.rim, colorB: pal.highlight, speed: 0.22 };
    const pCount = pCfg.count;
    const pDirs = new Float32Array(pCount * 3);
    const pSeeds = new Float32Array(pCount * 3); // x: phase, y: size, z: speed multiplier
    for (let i = 0; i < pCount; i++) {
      // Sample directions biased toward the upper hemisphere & horizon rim so particles visibly lift off the globe
      const theta = Math.random() * Math.PI * 2;
      const u = -0.15 + Math.random() * 1.15; // mostly upper half
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      pDirs[i * 3]     = s * Math.cos(theta);
      pDirs[i * 3 + 1] = u;
      pDirs[i * 3 + 2] = s * Math.sin(theta) * 0.65 - 0.15; // slightly behind/around horizon
      const len = Math.hypot(pDirs[i * 3], pDirs[i * 3 + 1], pDirs[i * 3 + 2]) || 1;
      pDirs[i * 3] /= len; pDirs[i * 3 + 1] /= len; pDirs[i * 3 + 2] /= len;

      pSeeds[i * 3]     = Math.random();                // starting phase 0..1
      pSeeds[i * 3 + 1] = 0.55 + Math.random() * 1.15;  // size variation
      pSeeds[i * 3 + 2] = 0.65 + Math.random() * 0.85;  // speed variation
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pDirs, 3));
    pGeo.setAttribute('aSeed', new THREE.BufferAttribute(pSeeds, 3));
    const pMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uSpeed: { value: pCfg.speed },
        uColorA: { value: new THREE.Color(pCfg.colorA) },
        uColorB: { value: new THREE.Color(pCfg.colorB) },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) }
      },
      vertexShader: `
        attribute vec3 aSeed;
        uniform float uTime;
        uniform float uSpeed;
        uniform float uPixelRatio;
        varying float vLife;
        varying float vMix;
        void main() {
          float life = fract(aSeed.x + uTime * uSpeed * aSeed.z);
          vLife = life;
          vMix = fract(aSeed.x * 7.31);
          // Start right on the sphere surface and drift radially outward + gently upward
          vec3 dir = normalize(position);
          float swirl = life * 0.55 * (aSeed.x - 0.5);
          vec3 pos = dir * (1.01 + life * 0.42);
          pos.x += sin(uTime * 0.8 + aSeed.x * 12.0) * 0.035 * life + swirl * 0.12;
          pos.y += life * 0.14;
          vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPos;
          float size = (9.0 + 13.0 * aSeed.y) * (1.0 - 0.45 * life) * uPixelRatio;
          gl_PointSize = size * (2.4 / max(0.8, -mvPos.z));
        }
      `,
      fragmentShader: `
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        varying float vLife;
        varying float vMix;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          // Soft glowing orb falloff
          float soft = pow(1.0 - d * 2.0, 1.8);
          // Fade in quickly off the globe surface, then dissipate smoothly into the background
          float alpha = smoothstep(0.0, 0.15, vLife) * (1.0 - smoothstep(0.45, 1.0, vLife));
          vec3 col = mix(uColorA, uColorB, vMix);
          gl_FragColor = vec4(col, soft * alpha * 0.82);
        }
      `
    });
    const particles = new THREE.Points(pGeo, pMat);
    particles.renderOrder = -1;
    scene.add(particles);

    // data points
    const markers = [];
    EMISSIONS_2023.forEach(d => {
      let col;
      if (d.v < 0) {
        col = new THREE.Color(0x2ecc40); // net-negative emitters are green
      } else if (d.v <= 500) {
        // Log scale spreads 0.00–500 across pale ivory -> lemon -> gold -> amber for strong contrast
        const t = Math.log10(1 + Math.max(0, d.v)) / Math.log10(501);
        col = lerpStops([c0, c1, c2, c3], t);
      } else {
        const t = Math.pow((d.v - 500) / (maxV - 500), 0.4);
        col = lerpStops([c3, c4, c5], t);
      }
      const size = 0.008 + 0.045 * Math.pow(Math.abs(d.v) / maxV, 0.5);
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(size, 16, 16),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.96 })
      );
      m.position.copy(toVec(d.lat, d.lon, R + 0.005));
      m.userData = d;
      globe.add(m);
      markers.push(m);
    });

    const FOCUS_ROT_Y = rotYForIso(opts.focusIso);
    const FOCUS_ROT_X = opts.focusRotX != null ? opts.focusRotX : 0.08;
    const START_ROT_Y = (!reduce && opts.startIso) ? rotYForIso(opts.startIso) : FOCUS_ROT_Y;
    const focusMarker = markers.find(m => m.userData.iso === opts.focusIso) || markers[0];
    globe.rotation.y = START_ROT_Y;
    globe.rotation.x = FOCUS_ROT_X;

    let focusAnim = null;
    function focusCountry(speed) {
      idle = 0;
      zoomScale = 1;
      targetZ = getTargetZ();
      const curY = globe.rotation.y;
      const diffY = Math.atan2(Math.sin(FOCUS_ROT_Y - curY), Math.cos(FOCUS_ROT_Y - curY));
      focusAnim = { startY: curY, endY: curY + diffY, startX: globe.rotation.x, endX: FOCUS_ROT_X, t: 0, speed: speed || 2.2 };
    }
    if (focusBtn) focusBtn.addEventListener('click', () => focusCountry(2.2));

    // country name labels (HTML overlay, projected from each dot every frame)
    const labelLayer = document.createElement('div');
    labelLayer.className = 'globe-labels'; labelLayer.setAttribute('aria-hidden', 'true');
    wrap.insertBefore(labelLayer, wrap.querySelector('.globe-rotate'));
    const labels = markers.map(m => {
      const el = document.createElement('span');
      el.className = 'globe-label'; el.textContent = m.userData.name;
      labelLayer.appendChild(el);
      return { m, el, w: 0, h: 0, shown: false, size: m.geometry.parameters.radius };
    }).sort((a, b) => Math.abs(b.m.userData.v) - Math.abs(a.m.userData.v));
    const wp = new THREE.Vector3(), toCam = new THREE.Vector3(), sp = new THREE.Vector3();
    function updateLabels() {
      const W = wrap.clientWidth, H = wrap.clientHeight;
      const refH = fullView ? H : W;
      const halfTan = Math.tan(camera.fov * Math.PI / 360);
      const placed = [];
      labels.forEach(L => {
        if (!L.w) { L.w = L.el.offsetWidth; L.h = L.el.offsetHeight; if (!L.w) return; }
        L.m.getWorldPosition(wp);
        toCam.copy(camera.position).sub(wp).normalize();
        const facing = wp.clone().normalize().dot(toCam) > 0.12;
        let show = false, x = 0, y = 0;
        if (facing) {
          sp.copy(wp).project(camera);
          const cx = (sp.x * 0.5 + 0.5) * W, cy = (-sp.y * 0.5 + 0.5) * H;
          if (cx >= -20 && cx <= W + 20 && cy >= -10 && cy <= H + 10) {
            const dist = Math.max(0.25, camera.position.distanceTo(wp));
            const r = L.size * ((refH / 2) / (halfTan * dist));
            x = cx - L.w / 2; y = cy - r - L.h - 1;
            const rect = { x1: x - 2, y1: y - 1, x2: x + L.w + 2, y2: y + L.h + 1 };
            show = !placed.some(p => rect.x1 < p.x2 && rect.x2 > p.x1 && rect.y1 < p.y2 && rect.y2 > p.y1);
            if (show) placed.push(rect);
          }
        }
        if (show) L.el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
        if (show !== L.shown) { L.el.style.opacity = show ? 1 : 0; L.shown = show; }
      });
    }

    // interaction: drag rotate (both axes), pinch/button zoom
    let dragging = false, lastX = 0, lastY = 0, moved = 0, idle = 0;
    const pointers = new Map();
    let pinchDist = 0;
    const setZoomScale = s => { zoomScale = clamp(s, MIN_ZOOM, MAX_ZOOM); targetZ = getTargetZ(); };

    canvas.addEventListener('pointerdown', e => {
      focusAnim = null;
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      dragging = true; moved = 0; lastX = e.clientX; lastY = e.clientY;
      canvas.classList.add('dragging');
      if (pointers.size === 2) { const p = [...pointers.values()]; pinchDist = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y); }
    });
    canvas.addEventListener('pointermove', e => {
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const p = [...pointers.values()], d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
        setZoomScale(zoomScale * pinchDist / d); pinchDist = d; return;
      }
      if (dragging) {
        const k = 0.005 * (camera.position.z / baseZ);
        const dx = e.clientX - lastX, dy = e.clientY - lastY;
        globe.rotation.y += dx * k;
        globe.rotation.x = clamp(globe.rotation.x + dy * k, -Math.PI / 2, Math.PI / 2);
        moved += Math.abs(dx) + Math.abs(dy);
        lastX = e.clientX; lastY = e.clientY; idle = 0;
        tip.hidden = true;
      } else hover(e);
    });
    const end = e => {
      pointers.delete(e.pointerId);
      if (!pointers.size) { dragging = false; canvas.classList.remove('dragging'); }
      if (e.type === 'pointerup' && moved < 5) hover(e);
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('pointerleave', () => { if (!dragging) tip.hidden = true; });
    canvas.addEventListener('wheel', e => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoomScale(zoomScale * (1 + e.deltaY * 0.003));
      idle = 0;
    }, { passive: false });
    stageEl.querySelector('.zoom-in').onclick = () => setZoomScale(zoomScale - 0.16);
    stageEl.querySelector('.zoom-out').onclick = () => setZoomScale(zoomScale + 0.16);

    // keyboard + button alternatives to dragging / wheel
    const STEP = 0.2;
    const rotate = (dy, dx) => {
      focusAnim = null;
      globe.rotation.y += dy; globe.rotation.x = clamp(globe.rotation.x + dx, -Math.PI / 2, Math.PI / 2); idle = 0;
    };
    stageEl.querySelector('.rot-left').onclick = () => rotate(-STEP, 0);
    stageEl.querySelector('.rot-right').onclick = () => rotate(STEP, 0);
    stageEl.querySelector('.rot-up').onclick = () => rotate(0, -STEP);
    stageEl.querySelector('.rot-down').onclick = () => rotate(0, STEP);
    canvas.addEventListener('keydown', e => {
      const map = { ArrowLeft: () => rotate(-STEP, 0), ArrowRight: () => rotate(STEP, 0), ArrowUp: () => rotate(0, -STEP), ArrowDown: () => rotate(0, STEP),
        '+': () => setZoomScale(zoomScale - 0.16), '=': () => setZoomScale(zoomScale - 0.16), '-': () => setZoomScale(zoomScale + 0.16), '_': () => setZoomScale(zoomScale + 0.16) };
      if (map[e.key]) { e.preventDefault(); map[e.key](); }
      if (e.key === 'Escape') tip.hidden = true;
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') tip.hidden = true; });

    // hover / tap tooltip
    const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
    function hover(e) {
      const r = canvas.getBoundingClientRect();
      mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(mouse, camera);
      const hits = ray.intersectObjects(globe.children, false);
      const hit = hits.find(h => h.object.userData && h.object.userData.name);
      if (hit && hits[0] === hit) {
        const d = hit.object.userData;
        tip.textContent = d.name + ': ' + d.v.toLocaleString(undefined, { maximumFractionDigits: 1 }) + ' MtCO₂e';
        tip.style.left = (e.clientX - r.left) + 'px';
        tip.style.top = (e.clientY - r.top) + 'px';
        tip.hidden = false;
      } else tip.hidden = true;
    }

    const bubblePos = new THREE.Vector3(), camClose = new THREE.Vector3(), camFar = new THREE.Vector3(), lookAtPt = new THREE.Vector3();
    let curW = 1, curH = 1;
    function applyCamera(p) {
      if (fullView || p >= 0.999) {
        if (!fullView) {
          const topPad = Math.round(curW * 0.035);
          camera.setViewOffset(curW, curW, 0, -topPad, curW, curH);
        }
        camera.position.set(0, 0, camera.position.z || targetZ);
        camera.lookAt(0, 0, 0);
        return;
      }
      // Interpolate between close-up centered directly on the featured country bubble (p = 0)
      // and the full half-Earth view (p = 1)
      globe.updateMatrixWorld(true);
      focusMarker.getWorldPosition(bubblePos);
      camClose.copy(bubblePos).normalize().multiplyScalar(R + 0.42);
      camFar.set(0, 0, targetZ);
      camera.position.lerpVectors(camClose, camFar, p);
      lookAtPt.copy(bubblePos).multiplyScalar(1 - p);
      camera.lookAt(lookAtPt);
      const topPad = Math.round(curW * 0.035);
      const centeredOffsetY = (curW - curH) / 2;
      const offsetY = centeredOffsetY + (-topPad - centeredOffsetY) * p;
      camera.setViewOffset(curW, curW, 0, offsetY, curW, curH);
    }

    function resize() {
      const w = wrap.clientWidth, h = wrap.clientHeight;
      if (!w || !h) return;
      curW = w; curH = h;
      renderer.setSize(w, h, false);
      const halfFov = camera.fov * Math.PI / 360;
      const t = Math.tan(halfFov);

      if (fullView) {
        camera.clearViewOffset();
        camera.aspect = w / h;
        const tanFit = Math.min(t, t * (w / h));
        baseZ = R * Math.sqrt(1 + 1 / Math.pow(0.88 * tanFit, 2));
      } else {
        const fill = 1.03;
        baseZ = R * Math.sqrt(1 + 1 / Math.pow(fill * t, 2));
        camera.aspect = 1;
      }

      targetZ = getTargetZ();
      camera.position.z = targetZ;
      applyCamera(smoothProgress);
      camera.updateProjectionMatrix();
    }

    if (viewToggle) {
      viewToggle.addEventListener('click', () => {
        fullView = !fullView;
        wrap.classList.toggle('is-full', fullView);
        viewToggle.setAttribute('aria-pressed', String(fullView));
        viewToggle.textContent = fullView ? 'Top half' : 'Full globe';
        zoomScale = 1;
        resize();
        if (window.ScrollTrigger) ScrollTrigger.refresh();
      });
    }

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(entries => {
        inView = entries[0].isIntersecting;
      }, { rootMargin: '200px' }).observe(wrap);
    }

    window.addEventListener('resize', resize);
    if ('ResizeObserver' in window) new ResizeObserver(resize).observe(wrap);
    resize();

    const SPIN_DELAY = 2; // seconds to pause on the focused globe before spinning
    let isFocused = false;
    let last = performance.now();
    (function loop(now) {
      requestAnimationFrame(loop);
      const dt = Math.min((now - last) / 1000, 0.1); last = now;
      idle += dt;
      if (focusAnim) {
        focusAnim.t = Math.min(1, focusAnim.t + dt * focusAnim.speed);
        const ease = 1 - Math.pow(1 - focusAnim.t, 3);
        globe.rotation.y = focusAnim.startY + (focusAnim.endY - focusAnim.startY) * ease;
        globe.rotation.x = focusAnim.startX + (focusAnim.endX - focusAnim.startX) * ease;
        if (focusAnim.t >= 1) { focusAnim = null; idle = 0; }
      } else if (isFocused && !dragging && !reduce && !window.motionPaused && idle > SPIN_DELAY) {
        globe.rotation.y += 0.15 * dt;
      }
      if (!inView && !focusAnim) return;
      if (!reduce && !window.motionPaused) {
        pMat.uniforms.uTime.value += dt;
      }
      smoothProgress += (scrollProgress - smoothProgress) * Math.min(1, dt * 10);
      if (fullView || smoothProgress >= 0.999) {
        camera.position.z += (targetZ - camera.position.z) * Math.min(1, dt * 8);
        applyCamera(1);
      } else {
        applyCamera(smoothProgress);
      }
      renderer.render(scene, camera);
      updateLabels();
    })(last);

    return {
      el: stageEl,
      setFocused(f) {
        const wasFocused = isFocused;
        isFocused = f;
        if (f && !wasFocused) {
          idle = 0;
        } else if (!f && wasFocused) {
          // When scrolled off this globe, return it to its featured country
          if (reduce) {
            focusAnim = null;
            globe.rotation.y = FOCUS_ROT_Y;
            globe.rotation.x = FOCUS_ROT_X;
            zoomScale = 1;
            targetZ = baseZ;
            camera.position.z = baseZ;
            applyCamera(1);
            renderer.render(scene, camera);
            updateLabels();
          } else {
            focusCountry(2.2);
          }
        }
      },
      startHold() { idle = 0; },
      setScrollProgress(p) {
        scrollProgress = clamp(p, 0, 1);
      },
      flyToFocus(speed) {
        if (reduce) return;
        focusCountry(speed || 0.85);
      }
    };
  }

  window.chinaGlobe = createGlobe(document.getElementById('globe-stage'), {
    focusIso: 'CHN', focusRotX: 0.08,
    palette: { shadow: 0x2b0706, mid: 0xb81d13, highlight: 0xff6b57, rim: 0xff3b1f },
    particles: { count: 190, colorA: 0xdc1f14, colorB: 0xff8c42, speed: 0.24 }
  });
  window.usaGlobe = createGlobe(document.getElementById('usa-stage'), {
    focusIso: 'USA', focusRotX: 0.08,
    palette: { shadow: 0x2e1204, mid: 0xd95b07, highlight: 0xffb347, rim: 0xff9505 },
    particles: { count: 140, colorA: 0xe85d04, colorB: 0xffc44d, speed: 0.20 }
  });
  window.indiaGlobe = createGlobe(document.getElementById('india-stage'), {
    focusIso: 'IND', focusRotX: -0.15,
    palette: { shadow: 0x2e1d05, mid: 0xd6891a, highlight: 0xffe082, rim: 0xffd166 },
    particles: { count: 100, colorA: 0xf09318, colorB: 0xffe082, speed: 0.16 }
  });

  // Track which globe is currently in focus; when you scroll off a globe it returns
  // to its featured country (China, USA, or India) and waits for you to return.
  const allGlobes = [window.chinaGlobe, window.usaGlobe, window.indiaGlobe].filter(Boolean);
  let activeGlobe = null;
  function updateActiveGlobe() {
    const vh = window.innerHeight;
    const mid = vh / 2;
    let best = null, bestDist = Infinity;
    allGlobes.forEach(g => {
      const r = g.el.getBoundingClientRect();
      if (r.bottom <= 0 || r.top >= vh) return;
      const dist = Math.abs((r.top + r.bottom) / 2 - mid);
      if (dist < bestDist) { bestDist = dist; best = g; }
    });
    if (best !== activeGlobe) {
      activeGlobe = best;
      allGlobes.forEach(g => g.setFocused(g === activeGlobe));
      if (activeGlobe) activeGlobe.startHold();
    }
  }
  window.addEventListener('scroll', updateActiveGlobe, { passive: true });
  window.addEventListener('resize', updateActiveGlobe, { passive: true });
  updateActiveGlobe();
})();
