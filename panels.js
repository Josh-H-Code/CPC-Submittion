(function () {
  // Flip cards for all 3 information boxes
  let barsPlayed = false;
  document.querySelectorAll('.flip-card').forEach(card => {
    function toggleFlip() {
      const flipped = card.classList.toggle('is-flipped');
      card.setAttribute('aria-pressed', String(flipped));
      if (flipped && card.id === 'top-emitters' && !barsPlayed) {
        barsPlayed = true;
        setTimeout(play, 220); // animate bars right as the back face turns into view
      }
    }
    card.addEventListener('click', e => {
      if (e.target.closest('button, a')) return;
      toggleFlip();
    });
    card.addEventListener('keydown', e => {
      if (e.target !== card) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleFlip(); }
    });
  });

  // Top emitters bar chart (2023, from data.js), animated with GSAP
  const top = ['CHN', 'USA', 'IND'].map(i => EMISSIONS_2023.find(d => d.iso === i));
  const max = Math.max.apply(null, top.map(d => d.v));
  const box = document.getElementById('bars');
  const rows = top.map(d => {
    const row = document.createElement('div');
    row.className = 'bar'; row.setAttribute('role', 'listitem');
    row.innerHTML = '<div class="bar__label"><span>' + d.name + '</span><span class="bar__val">0</span></div><div class="bar__track" aria-hidden="true"><div class="bar__fill"></div></div>';
    box.appendChild(row);
    return { d, row, fill: row.querySelector('.bar__fill'), val: row.querySelector('.bar__val') };
  });

  // China vs USA comparison
  const china = top[0], usa = top[1];
  const ratio = china.v / usa.v;
  const ratioTxt = ratio.toFixed(1);
  document.getElementById('ratio-text').textContent =
    'China\u2019s emissions are ' + ratioTxt + ' times larger than the United States\u2019.';
  const marker = document.createElement('div');
  marker.className = 'bar__marker'; marker.setAttribute('aria-hidden', 'true');
  marker.innerHTML = '<span>USA level</span>';
  rows[0].row.querySelector('.bar__track').appendChild(marker);
  marker.style.left = (usa.v / max * 100) + '%';

  const heat = gsap.utils.interpolate(['#ffd34d', '#ff9800', '#e00000']);
  const fmt = v => Math.round(v).toLocaleString();
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const numEl = document.getElementById('ratio-num');

  function finalState() {
    rows.forEach(r => {
      r.fill.style.width = (r.d.v / max * 100) + '%';
      r.fill.style.background = heat(r.d.v / max);
      r.val.textContent = fmt(r.d.v);
    });
    numEl.textContent = ratioTxt; marker.style.opacity = 1;
  }

  function play() {
    if (reduce) { finalState(); return; }
    const tl = gsap.timeline();
    rows.forEach((r, i) => {
      const o = { p: 0 };
      tl.to(o, {
        p: 1, duration: 2.2, ease: 'power2.out',
        onUpdate() {
          const frac = r.d.v / max * o.p;                  // current length as share of the largest bar
          r.fill.style.width = (frac * 100) + '%';
          r.fill.style.background = heat(frac);            // colour heats up as the bar grows
          r.val.textContent = fmt(r.d.v * o.p);
        }
      }, i * 0.25);
    });
    // ratio counts up once the bars have grown
    const c = { n: 1 };
    gsap.set(marker, { opacity: 0 });
    tl.to(marker, { opacity: 1, duration: 0.4 }, '>-0.2')
      .to(c, { n: ratio, duration: 1.2, ease: 'power2.out', onUpdate() { numEl.textContent = c.n.toFixed(1); } }, '<')
      .fromTo('#ratio', { scale: 1 }, { scale: 1.06, duration: 0.25, yoyo: true, repeat: 1, ease: 'power1.inOut' }, '>-0.3');
  }

  // Bar chart starts in final state only for reduced motion; otherwise plays when flipped open
  if (reduce) finalState();

  // Interactive data table: ranked, heat-coloured bars, search + sort
  const WORLD = 50802.9; // World total 2023 (MtCO2e) from historical_emissions.csv
  const tb = document.querySelector('#data-table tbody');
  const ranked = EMISSIONS_2023.slice().sort((a, b) => b.v - a.v).map((d, i) => Object.assign({ rank: i + 1 }, d));
  const tmax = ranked[0].v;
  const medal = { 1: '🥇', 2: '🥈', 3: '🥉' };
  const lowGrad = gsap.utils.interpolate(['#ffffe6', '#fff066', '#ffc414', '#ff8c00']);
  const highGrad = gsap.utils.interpolate(['#ff8c00', '#e62e00', '#a80000']);
  const rowsEls = ranked.map(d => {
    const tr = document.createElement('tr');
    const frac = Math.max(d.v, 0) / tmax;
    let col;
    if (d.v < 0) {
      col = '#2ecc40';
    } else if (d.v <= 500) {
      const t = Math.log10(1 + Math.max(0, d.v)) / Math.log10(501);
      col = lowGrad(t);
    } else {
      col = highGrad(Math.pow((d.v - 500) / (tmax - 500), 0.4));
    }
    if (d.rank <= 3) tr.className = 'top3';
    tr.innerHTML = '<td class="c-rank">' + (medal[d.rank] ? '<span aria-hidden="true">' + medal[d.rank] + '</span><span class="sr-only">' + d.rank + '</span>' : d.rank) + '</td>' +
      '<th scope="row" class="c-name"></th>' +
      '<td class="c-bar" aria-hidden="true"><div class="mini"><div class="mini__fill" style="width:' + Math.max(frac * 100, d.v > 0 ? 1.5 : 0) + '%;background:' + col + '"></div></div></td>' +
      '<td class="c-val">' + d.v.toLocaleString(undefined, { maximumFractionDigits: 1 }) + '</td>' +
      '<td class="c-share">' + (d.v / WORLD * 100).toFixed(2) + '%</td>';
    const nameEl = tr.querySelector('.c-name');
    nameEl.textContent = d.name;
    tb.appendChild(tr);
    return { d, tr, nameEl, split: null, animated: false };
  });

  // GSAP SplitText animation for country names in the table
  if (typeof SplitText !== 'undefined') gsap.registerPlugin(SplitText);
  const tableScroll = document.querySelector('.data-table__scroll');
  let tableInPage = false;

  function ensureSplit(row) {
    if (!row.split && typeof SplitText !== 'undefined') {
      row.split = SplitText.create(row.nameEl, { type: 'chars', mask: 'chars', aria: 'auto' });
    }
    return row.split;
  }

  function animateRowName(row, delay) {
    if (reduce || window.motionPaused) return;
    const split = ensureSplit(row);
    if (!split) return;
    gsap.fromTo(split.chars,
      { yPercent: 115, opacity: 0 },
      { yPercent: 0, opacity: 1, duration: 0.45, ease: 'power3.out', stagger: 0.018, delay: delay || 0, overwrite: 'auto' }
    );
  }

  // Subtle SplitText wave + bar grow animation when hovering any country row
  rowsEls.forEach(row => {
    const barFill = row.tr.querySelector('.mini__fill');
    row.tr.addEventListener('mouseenter', () => {
      if (reduce || window.motionPaused) return;
      const split = ensureSplit(row);
      if (split) {
        gsap.fromTo(split.chars, { y: 0 }, { y: -5, duration: 0.2, stagger: { each: 0.02, yoyo: true, repeat: 1 }, ease: 'power2.out', overwrite: 'auto' });
      }
      if (barFill) {
        gsap.fromTo(barFill,
          { scaleX: 0, filter: 'brightness(1.35)' },
          { scaleX: 1, filter: 'brightness(1.15)', duration: 0.55, ease: 'power3.out', transformOrigin: 'left center', overwrite: 'auto' }
        );
      }
    });
    row.tr.addEventListener('mouseleave', () => {
      if (!barFill) return;
      gsap.to(barFill, { scaleX: 1, filter: 'brightness(1)', duration: 0.25, ease: 'power2.out', overwrite: 'auto' });
    });
  });

  const rowMap = new Map(rowsEls.map(r => [r.tr, r]));
  let rowObs = null;
  if (!reduce && 'IntersectionObserver' in window && tableScroll) {
    rowObs = new IntersectionObserver(entries => {
      if (!tableInPage) return;
      let idx = 0;
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        const row = rowMap.get(entry.target);
        if (!row || row.animated || row.tr.hidden) return;
        row.animated = true;
        animateRowName(row, Math.min(idx, 10) * 0.04);
        idx++;
      });
    }, { root: tableScroll, threshold: 0.1 });

    new IntersectionObserver((entries, obs) => {
      if (!entries[0].isIntersecting) return;
      obs.disconnect();
      tableInPage = true;
      rowsEls.forEach(r => rowObs.observe(r.tr));
    }, { threshold: 0.15 }).observe(tableScroll);
  }

  const search = document.getElementById('table-search');
  const count = document.getElementById('table-count');
  let sortKey = 'rank', asc = true;
  function render() {
    const q = search.value.trim().toLowerCase();
    const list = rowsEls.filter(r => r.d.name.toLowerCase().includes(q));
    list.sort((x, y) => {
      const a = x.d[sortKey], b = y.d[sortKey];
      const c = typeof a === 'string' ? a.localeCompare(b) : a - b;
      return asc ? c : -c;
    });
    rowsEls.forEach(r => r.tr.hidden = true);
    list.forEach(r => { r.tr.hidden = false; tb.appendChild(r.tr); });
    count.textContent = list.length === ranked.length ? ranked.length + ' countries' : list.length + ' of ' + ranked.length + ' countries';
    if (tableInPage && !reduce && !window.motionPaused) {
      list.slice(0, 12).forEach((r, i) => { r.animated = true; animateRowName(r, i * 0.03); });
    }
  }
  document.querySelectorAll('#data-table [data-sort]').forEach(btn => btn.addEventListener('click', () => {
    const k = btn.dataset.sort;
    if (sortKey === k) asc = !asc; else { sortKey = k; asc = (k === 'rank' || k === 'name'); }
    if (k === 'v' && sortKey === 'v' && asc && !btn.dataset.touched) { asc = false; }
    btn.dataset.touched = '1';
    document.querySelectorAll('#data-table thead th').forEach(th => th.removeAttribute('aria-sort'));
    btn.closest('th').setAttribute('aria-sort', asc ? 'ascending' : 'descending');
    render();
  }));
  search.addEventListener('input', render);
  render();

  // Countries with negative (or zero) 2023 emissions
  const neg = EMISSIONS_2023.filter(d => d.v <= 0).sort((a, b) => a.v - b.v);
  const nl = document.getElementById('neg-list');
  neg.forEach(d => {
    const li = document.createElement('li');
    li.innerHTML = '<span class="neg__name"></span><span class="neg__val"></span>';
    li.querySelector('.neg__name').textContent = d.name;
    li.querySelector('.neg__val').textContent = d.v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    nl.appendChild(li);
  });
  document.getElementById('neg-note').textContent = neg.length
    ? 'MtCO\u2082e. Negative means forests and land absorb more greenhouse gas than the country emits.'
    : 'No countries have negative or zero emissions in the data.';
})();
