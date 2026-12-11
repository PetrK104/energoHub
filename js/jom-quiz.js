// Dotazník JOM (sekce #dotaznik): čistá roční bilance (jističe bytů + stálé platby dodavatele − hlavní jistič JOM v sazbě C02d
// − rozúčtování), hlavní jistič podle počtu bytů a podílu třífázových bytů a hodnocení finančního přínosu.
// Výpočet je v KALK_ENGINE.jomBilance. Je to samostatná sekce, na dotazník nahoře (jom-quiz.js) ani na zbytek webu nemá vliv.
(function () {
  var root = document.getElementById('dotaznik');
  var form = document.getElementById('quizForm');
  if (!root || !form || typeof KALK === 'undefined' || typeof KALK_ENGINE === 'undefined' || typeof EH === 'undefined') return;

  var NDASH = ' – ';
  var submitted = false;
  var last = null;   // poslední výsledek (pro uložení)

  function $(id) { return document.getElementById(id); }
  function fmt(n) { return Math.round(n).toLocaleString('cs-CZ'); }
  function roundTo(n, step) { return Math.round(n / step) * step; }
  function yearStep(n) { return Math.abs(n) < 20000 ? 500 : 1000; }
  function monthStep(n) { return Math.abs(n) < 1000 ? 50 : 100; }

  // ── Vstupy: elektroměr a jistič v bytech ──
  // Jednofázově je do 1×25 A jedna cena, třífázově záleží na hodnotě jističe (3×20, 3×25, 3×32 A)
  var BREAKERS = { '1': [16, 20, 25], '3': [20, 25, 32] };
  var COMBOS = [
    { k: '1-16', faze: 1, a: 16 }, { k: '1-20', faze: 1, a: 20 }, { k: '1-25', faze: 1, a: 25 },
    { k: '3-20', faze: 3, a: 20 }, { k: '3-25', faze: 3, a: 25 }, { k: '3-32', faze: 3, a: 32 }
  ];
  // Společné prostory domu: vlastní odběrné místo v sazbě D02d, nabídka třífázových jističů jako u kalkulačky Helioware (3×16 A a výš)
  var BREAKERS_COMMON = { '1': [16, 20, 25], '3': [16, 20, 25, 32, 40, 50, 63, 80, 100] };
  var MAX_EXC = 4;
  // Spotřeba na byt (kWh ročně): orientační údaje majitele webu (bez topení 2 až 2,5 MWh, s elektrickým topením asi 6 MWh)
  var USE = { bez: { lo: 2000, hi: 2500 }, topeni: { lo: 6000, hi: 6000 } };

  function comboText(g) { return (g.faze === 1 ? 'jednofázový ' : 'třífázový ') + g.faze + '×' + g.a + ' A'; }
  function comboLabel(g) { return (g.faze === 1 ? 'Jednofázový, ' : 'Třífázový, ') + g.faze + '×' + g.a + ' A'; }

  function bytyValue() { var v = parseInt($('quizApts').value, 10); return v >= KALK.BYTY_MIN && v <= KALK.BYTY_MAX ? v : 0; }

  // Výjimky: řádky „jiná kombinace + počet bytů“; vrací jen vyplněné řádky
  function readExceptions() {
    var out = [];
    $('quizExcRows').querySelectorAll('.jom-quiz__exc-row').forEach(function (row) {
      var c = COMBOS.filter(function (x) { return x.k === row.querySelector('select').value; })[0];
      var n = parseInt(row.querySelector('input').value, 10) || 0;
      out.push({ faze: c.faze, a: c.a, pocet: n });
    });
    return out;
  }

  function readInputs() {
    var byty = bytyValue();
    var faze = parseInt($('quizPhase').value, 10) || 0;
    var a = parseInt($('quizBreaker').value, 10) || 0;
    var exc = readExceptions();
    var inExc = exc.reduce(function (s, g) { return s + g.pocet; }, 0);
    var skupiny = [];
    if (byty - inExc > 0) skupiny.push({ faze: faze, a: a, pocet: byty - inExc });
    exc.forEach(function (g) { if (g.pocet > 0) skupiny.push(g); });
    var use = $('quizUse').value;
    var cf = parseInt($('quizCPhase').value, 10) || 0, ca = parseInt($('quizCBreaker').value, 10) || 0;
    var kwh = use === 'vlastni' ? (parseInt($('quizUseCustom').value, 10) || 0) : (USE[use] ? USE[use].lo : 0);
    return { byty: byty, zona: $('quizDistributor').value, faze: faze, a: a, vyjimky: exc, skupiny: skupiny, spolecne: (!$('quizDetail').hidden && cf && ca) ? { faze: cf, a: ca } : null, spotreba_typ: use, spotreba_kwh: kwh, topeni: use === 'topeni' };
  }

  function calc() {
    var o = readInputs();
    var b = KALK_ENGINE.jomBilance({ byty: o.byty, zona: o.zona, skupiny: o.skupiny, topeni: o.topeni, spolecne: o.spolecne, fve: 'none' });
    if (!b) return null;
    var r = KALK.rozpeti(b.neznamych);
    var c = b.celkem, lo = c * (1 - r), hi = c * (1 + r);
    return {
      inputs: o, b: b, spread: r, center: c,
      year_lo: roundTo(lo, yearStep(lo)), year_hi: roundTo(hi, yearStep(hi)),
      month_lo: roundTo(lo / 12, monthStep(lo / 12)), month_hi: roundTo(hi / 12, monthStep(hi / 12)),
      apt_lo: roundTo(lo / 12 / o.byty, 10), apt_hi: roundTo(hi / 12 / o.byty, 10),
      money: c >= 50000 ? 'high' : c < 25000 ? 'low' : 'mid'
    };
  }

  // Verdikt „Vyplatí se JOM?“ podle čisté úspory (nad 50 000 Kč vysoká, pod 25 000 Kč nízká, bez úspory se nevyplatí)
  var VERDICT = {
    high: { title: 'Ano, úspora je velmi zajímavá', icon: 'check_circle', text: '' },
    mid: { title: 'Ano, úspora je přijatelná', icon: 'info', text: '' },
    low: { title: 'Sporné, úspora je nízká', icon: 'info', text: 'Při takové částce může investice a organizace převážit přínos.' },
    none: { title: 'Ne, úsporu to nepřinese', icon: 'info', text: 'Při zadaných parametrech by JOM podle tohoto odhadu úsporu nepřineslo.' }
  };

  // ── Zobrazení ──
  function setVerdict(level) {
    var v = VERDICT[level];
    var el = $('quizVerdict');
    el.className = 'jomb-verdict jomb-verdict--' + level;
    $('quizVerdictIcon').textContent = v.icon;
    $('quizVerdictTitle').textContent = v.title;
    var t = $('quizVerdictText');
    t.textContent = v.text;
    t.hidden = !v.text;
  }

  function kc(n) { return fmt(n) + ' Kč'; }


  // ── Graf: čistá úspora podle počtu bytů, jednofázový × třífázový elektroměr ──
  var NS = 'http://www.w3.org/2000/svg';
  function svgEl(name, attrs, text) {
    var el = document.createElementNS(NS, name);
    Object.keys(attrs || {}).forEach(function (k) { el.setAttribute(k, attrs[k]); });
    if (text != null) el.textContent = text;
    return el;
  }
  // Řada čar: skupiny bytů se pro jiný počet bytů přepočítají poměrově; pro zadaný počet bytů jsou přesně ty, které uživatel zadal.
  function scaleGroups(groups, n, nOrig) {
    if (n === nOrig) return groups;
    var res = groups.map(function (g) { return { faze: g.faze, a: g.a, pocet: Math.floor(g.pocet * n / nOrig) }; });
    var rest = n - res.reduce(function (s, g) { return s + g.pocet; }, 0);
    var order = groups.map(function (g, i) { return { i: i, f: (g.pocet * n / nOrig) % 1 }; }).sort(function (x, y) { return y.f - x.f; });
    for (var k = 0; rest > 0 && k < order.length; k++, rest--) res[order[k].i].pocet++;
    return res.filter(function (g) { return g.pocet > 0; });
  }
  function seriesFor(o, groupsFn, n0, n1) {
    var pts = [];
    for (var n = n0; n <= n1; n++) {
      var b = KALK_ENGINE.jomBilance({ byty: n, zona: o.zona, skupiny: groupsFn(n), topeni: o.topeni, spolecne: o.spolecne, fve: 'none' });
      if (b) pts.push({ x: n, y: b.celkem });
    }
    return pts;
  }
  function niceStep(range, parts) {
    var raw = range / parts, mag = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), m = raw / mag;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * mag;
  }
  function drawChart() {
    var e = last; if (!e) return;
    var o = e.inputs, host = $('quizChart');
    // Vaše zadání (čára 1) a porovnání s opačným typem elektroměru (čára 2, vždy všechny byty)
    var single = o.skupiny.length === 1;
    var other = (single ? o.skupiny[0].faze : o.faze) === 1 ? { faze: 3, a: 25 } : { faze: 1, a: 25 };
    var mine = function (n) { return scaleGroups(o.skupiny, n, o.byty); };
    var cmp = function (n) { return [{ faze: other.faze, a: other.a, pocet: n }]; };
    // Osa: okolí zadaného počtu bytů
    var span = Math.max(10, Math.round(o.byty * 0.5));
    var n0 = Math.max(KALK.BYTY_MIN, o.byty - span), n1 = Math.min(KALK.BYTY_MAX, o.byty + span);
    var s1 = seriesFor(o, mine, n0, n1), s2 = seriesFor(o, cmp, n0, n1);
    if (!s1.length || !s2.length) { host.textContent = ''; return; }
    var all = s1.concat(s2).map(function (p) { return p.y; });
    var yMin = Math.min(0, Math.min.apply(null, all)), yMax = Math.max.apply(null, all);
    var step = niceStep(yMax - yMin || 1, 4);
    yMin = Math.floor(yMin / step) * step; yMax = Math.ceil(yMax / step) * step;
    var W = Math.max(280, host.clientWidth || 640), H = W < 520 ? 240 : 300;
    var pl = W < 520 ? 44 : 56, pr = 16, pt = 20, pb = 48;
    function X(v) { return pl + (v - n0) / (n1 - n0) * (W - pl - pr); }
    function Y(v) { return H - pb - (v - yMin) / (yMax - yMin) * (H - pt - pb); }
    var i0 = o.byty - n0, y1 = s1[i0].y, y2 = s2[i0].y;
    var mineTxt = single ? (o.skupiny[0].faze === 1 ? 'jednofázový' : 'třífázový') + ' elektroměr (' + o.skupiny[0].faze + '×' + o.skupiny[0].a + ' A)' : 'vaše kombinace elektroměrů a jističů';
    var cmpTxt = (other.faze === 1 ? 'jednofázový' : 'třífázový') + ' elektroměr (' + other.faze + '×' + other.a + ' A)';
    var cap = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); };
    var svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'class': 'jomb-chart__svg',
      'aria-label': 'Čistá úspora podle počtu bytů. Vaše zadání, ' + mineTxt + ': ' + fmt(y1) + ' Kč ročně při ' + o.byty + ' bytech. Pro porovnání, ' + cmpTxt + ' ve všech bytech: ' + fmt(y2) + ' Kč ročně.' });
    for (var v = yMin; v <= yMax + 1e-6; v += step) {
      svg.appendChild(svgEl('line', { x1: pl, x2: W - pr, y1: Y(v), y2: Y(v), 'class': v === 0 ? 'jomb-chart__zero' : 'jomb-chart__grid' }));
      svg.appendChild(svgEl('text', { x: pl - 8, y: Y(v) + 4, 'text-anchor': 'end', 'class': 'jomb-chart__tick' }, (Math.round(v / 100) / 10).toLocaleString('cs-CZ') + ' tis.'));
    }
    var xs = niceStep(n1 - n0, 5); if (xs < 1) xs = 1;
    for (var t = Math.ceil(n0 / xs) * xs; t <= n1; t += xs) svg.appendChild(svgEl('text', { x: X(t), y: H - pb + 20, 'text-anchor': 'middle', 'class': 'jomb-chart__tick' }, String(t)));
    svg.appendChild(svgEl('text', { x: W - pr, y: H - 6, 'text-anchor': 'end', 'class': 'jomb-chart__axis' }, 'počet bytů v domě'));
    function path(ps) { return ps.map(function (p, i) { return (i ? 'L' : 'M') + X(p.x).toFixed(1) + ' ' + Y(p.y).toFixed(1); }).join(' '); }
    svg.appendChild(svgEl('path', { d: path(s2), 'class': 'jomb-chart__line jomb-chart__line--cmp' }));
    svg.appendChild(svgEl('path', { d: path(s1), 'class': 'jomb-chart__line jomb-chart__line--mine' }));
    host.textContent = ''; host.appendChild(svg);
    var tip = document.createElement('div');
    tip.className = 'jomb-chart__tip'; tip.hidden = true; tip.setAttribute('role', 'status');
    host.appendChild(tip);
    function range(y) { var lo = y * (1 - e.spread), hi = y * (1 + e.spread); return fmt(Math.max(0, roundTo(lo, yearStep(lo)))) + NDASH + fmt(roundTo(hi, yearStep(hi))) + ' Kč ročně'; }
    var mixTxt = single ? comboLabel(o.skupiny[0]) : o.skupiny.map(function (g) { return g.pocet + '× ' + comboLabel(g); }).join(', ');
    function addDot(cls, y, title, meter, value) {
      var cx = X(o.byty), cy = Y(y);
      svg.appendChild(svgEl('circle', { cx: cx, cy: cy, r: 5, 'class': 'jomb-chart__dot jomb-chart__dot--' + cls }));
      var hit = svgEl('circle', { cx: cx, cy: cy, r: 16, 'class': 'jomb-chart__hit', tabindex: '0', 'aria-label': title + ': ' + meter + ', ' + o.byty + ' bytů, čistá úspora ' + value });
      function show() {
        tip.innerHTML = '<strong>' + title + '</strong><span>' + meter + '</span><span>Počet bytů: ' + o.byty + '</span><span>Čistá úspora: <b>' + value + '</b></span>';
        tip.hidden = false;
        var w = tip.offsetWidth, h = tip.offsetHeight;
        var left = Math.min(Math.max(cx - w / 2, 0), W - w);
        var top = cls === 'cmp' ? cy + 14 : cy - h - 14; if (top < 0) top = cy + 14; if (top + h > H) top = Math.max(0, cy - h - 14);
        tip.style.left = left + 'px'; tip.style.top = top + 'px';
      }
      function hide() { tip.hidden = true; }
      hit.addEventListener('mouseenter', show); hit.addEventListener('focus', show);
      hit.addEventListener('mouseleave', hide); hit.addEventListener('blur', hide);
      hit.addEventListener('click', function (ev) { ev.stopPropagation(); if (tip.hidden) show(); else hide(); });
      svg.appendChild(hit);
    }
    addDot('cmp', y2, 'Pro porovnání', cap(cmpTxt), range(y2));
    addDot('mine', y1, 'Vaše zadání', single ? cap(mineTxt) : mixTxt, range(y1));
    svg.addEventListener('click', function () { tip.hidden = true; });
    $('quizChartLegend').innerHTML = '<span class="jomb-chart__key"><i class="jomb-chart__sw jomb-chart__sw--mine"></i><span class="jomb-chart__key-text"><strong>Vaše zadání</strong><span>' + (single ? cap(mineTxt) : mixTxt) + '</span></span></span>' +
      '<span class="jomb-chart__key"><i class="jomb-chart__sw jomb-chart__sw--cmp"></i><span class="jomb-chart__key-text"><strong>Pro porovnání</strong><span>' + cap(cmpTxt) + ' ve všech bytech</span></span></span>';
  }
  function setView(chart) {
    $('quizBalance').hidden = chart; $('quizChartBox').hidden = !chart;
    $('quizViewTable').classList.toggle('is-active', !chart); $('quizViewChart').classList.toggle('is-active', chart);
    $('quizViewTable').setAttribute('aria-pressed', String(!chart)); $('quizViewChart').setAttribute('aria-pressed', String(chart));
    $('quizBalanceTitle').innerHTML = chart ? 'Úspora podle počtu bytů <span>(Kč/rok)</span>' : 'Roční bilance <span>(včetně DPH)</span>';
    if (chart) drawChart();
  }
  $('quizViewTable').addEventListener('click', function () { setView(false); });
  $('quizViewChart').addEventListener('click', function () { setView(true); });
  window.addEventListener('resize', function () { if (!$('quizChartBox').hidden) drawChart(); });

  function render() {
    last = calc();
    var box = $('quizEstimate');
    if (!last) { box.hidden = true; return; }
    var e = last, b = e.b, o = e.inputs;

    // Přínos je kladný? Jinak ukážeme poctivě nulu a verdikt „Ne“
    var positive = e.year_hi > 0;
    setVerdict(positive ? e.money : 'none');
    $('quizEstYear').textContent = positive ? fmt(Math.max(0, e.year_lo)) + NDASH + fmt(e.year_hi) : '0';
    $('quizEstMonth').textContent = positive ? fmt(Math.max(0, e.month_lo)) + NDASH + fmt(e.month_hi) : '0';
    // Na mobilu se měsíční částka ukáže v tisících Kč (8,6 – 11,6 tis. Kč), aby se vešla na jeden řádek
    function tis(n) { return (Math.round(n / 100) / 10).toLocaleString('cs-CZ', { maximumFractionDigits: 1 }); }
    $('quizEstMonthShort').textContent = positive ? tis(Math.max(0, e.month_lo)) + NDASH + tis(e.month_hi) : '0';
    $('quizEstApt').textContent = positive ? fmt(Math.max(0, e.apt_lo)) + NDASH + fmt(e.apt_hi) : '0';
    $('quizEstFve').hidden = true;

    function line(label, value, cls) { return '<div class="jomb-line' + (cls ? ' ' + cls : '') + '"><span>' + label + '</span><span>' + value + '</span></div>'; }
    var html = '<div class="jomb-col"><p class="jomb-col__head">Dnes</p>' +
      line('Jističe bytů a provoz měření', kc(b.jistice_dnes)) +
      line('Stálé platby dodavatelům (každý byt)', kc(b.dodavatel_dnes)) +
      (o.spolecne ? line('Společné prostory domu (jistič ' + o.spolecne.faze + '×' + o.spolecne.a + ' A, stálá platba)', kc(b.spolecne_dnes)) : '') +
      line('Celkem dnes', kc(b.dnes), 'jomb-line--sum') + '</div>' +
      '<div class="jomb-col"><p class="jomb-col__head">Po JOM</p>' +
      line('Hlavní jistič JOM (sazba C02d) a provoz měření', kc(b.jistic_po)) +
      line('Stálá platba dodavateli (jedna)', kc(b.dodavatel_po)) +
      line('Rozúčtování podružných měřidel', kc(b.rozuctovani)) +
      line('Celkem po JOM', kc(b.po), 'jomb-line--sum') + '</div>' +
      '<div class="jomb-net">' + line('Čistá úspora', kc(b.cista) + '<small class="jomb-line__sub">ročně za celý dům</small>', 'jomb-line--sum jomb-line--main') + '</div>';
    $('quizBalance').innerHTML = html;
    if (!$('quizChartBox').hidden) drawChart();

    var aTxt = b.hlavni_a_lo === b.hlavni_a_hi ? '3×' + b.hlavni_a_lo + ' A' : '3×' + b.hlavni_a_lo + ' až 3×' + b.hlavni_a_hi + ' A';
    var note = 'Orientační odhad pro ' + o.byty + ' bytů, regulované ceny platné od 1. 1. 2027, částky včetně DPH, rozpětí ±' + Math.round(e.spread * 100) + ' %. ' +
      'Hlavní jistič JOM ' + aTxt + ' je odhad podle počtu bytů a podílu třífázových bytů, skutečný určí projektant. ' +
      'JOM, který dodává elektřinu i do bytů, se podle ERÚ počítá v sazbě C02d, společný elektroměr domu zůstává v sazbě D02d a po zavedení JOM zaniká. ' +
      'Počítáme se stálou platbou dodavateli ' + KALK_CENY.dodavatel_stala_platba + ' Kč za odběrné místo a rozúčtováním ' + KALK_CENY.rozuctovani_dum + ' Kč za dům + ' + KALK_CENY.rozuctovani_na_byt + ' Kč za byt měsíčně (bez DPH, odhad). ' +
      'Spotřeba úsporu sama neovlivní, protože příspěvek na POZE od roku 2026 hradí stát.';
    if (o.topeni) note += ' Při elektrickém topení může být potřeba větší hlavní jistič, skutečná úspora pak bude nižší.';
    $('quizEstNote').textContent = note;
    box.hidden = false;
  }

  // ── Kroky a kontrola ──
  function fieldError(id, errId, bad, msg) {
    var el = $(id), err = $(errId);
    if (err) { err.textContent = bad ? msg : ''; err.hidden = !bad; }
    if (bad) { el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', errId); }
    else { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); }
  }

  function showStep(n) {
    if (submitted) return;
    for (var i = 1; i <= 2; i++) { var p = $('quizPanel' + i); if (p) p.hidden = (i !== n); }
    root.querySelectorAll('.jom-quiz__step-item').forEach(function (el) {
      var s = parseInt(el.dataset.step, 10);
      el.classList.remove('is-active', 'is-done');
      if (s === n) el.classList.add('is-active'); else if (s < n) el.classList.add('is-done');
      if (s === n) el.setAttribute('aria-current', 'step'); else el.removeAttribute('aria-current');
    });
  }

  // Nabídka jističe podle typu elektroměru (byty, společné prostory)
  function fillBreakers(phaseId, breakerId, map) {
    var f = $(phaseId).value, sel = $(breakerId);
    sel.innerHTML = '';
    var ph = document.createElement('option');
    ph.value = ''; ph.disabled = true; ph.selected = true;
    ph.textContent = f ? 'Vyberte jistič' : 'Vyberte elektroměr';
    sel.appendChild(ph);
    (map[f] || []).forEach(function (a) {
      var op = document.createElement('option');
      op.value = String(a); op.textContent = f + '×' + a + ' A';
      sel.appendChild(op);
    });
    sel.disabled = !f;
  }

  // Vlastní hodnota spotřeby se ukáže jen při volbě „Zadám vlastní hodnotu“
  function updateUseHint() {
    $('quizUseCustom').hidden = $('quizUse').value !== 'vlastni';
  }

  // ── Výjimky: byty s jiným elektroměrem nebo jističem ──
  function updateExcButton() {
    var rows = $('quizExcRows').children.length;
    var btn = $('quizExcAdd');
    btn.disabled = !bytyValue() || rows >= MAX_EXC;
    btn.hidden = rows >= MAX_EXC;
    $('quizExcAddText').textContent = rows ? 'Přidat další skupinu bytů' : 'Některé byty mají jiný elektroměr nebo jistič';
  }
  function addExcRow() {
    var row = document.createElement('div');
    row.className = 'jom-quiz__exc-row';
    var sel = document.createElement('select');
    sel.className = 'jom-quiz__select';
    sel.setAttribute('aria-label', 'Elektroměr a jistič skupiny bytů');
    COMBOS.forEach(function (c) { var op = document.createElement('option'); op.value = c.k; op.textContent = comboLabel(c); sel.appendChild(op); });
    var num = document.createElement('input');
    num.type = 'number'; num.className = 'jom-quiz__input'; num.min = '1'; num.placeholder = 'Počet bytů';
    num.setAttribute('inputmode', 'numeric'); num.setAttribute('data-input', 'int'); num.setAttribute('aria-label', 'Počet bytů ve skupině');
    var del = document.createElement('button');
    del.type = 'button'; del.className = 'jom-quiz__exc-del'; del.setAttribute('aria-label', 'Odebrat skupinu bytů');
    del.innerHTML = '<span class="ms-icon" aria-hidden="true">close</span>';
    del.addEventListener('click', function () { row.remove(); $('quizExcErr').hidden = true; updateExcButton(); $('quizExcAdd').focus(); });
    [sel, num].forEach(function (el) { el.addEventListener('input', function () { $('quizExcErr').hidden = true; }); });
    row.appendChild(sel); row.appendChild(num); row.appendChild(del);
    $('quizExcRows').appendChild(row);
    updateExcButton();
    num.focus();
  }
  $('quizExcAdd').addEventListener('click', addExcRow);

  function checkInputs() {
    var apts = $('quizApts'), dist = $('quizDistributor'), ph = $('quizPhase'), br = $('quizBreaker'), use = $('quizUse'), custom = $('quizUseCustom');
    var cph = $('quizCPhase'), cbr = $('quizCBreaker');
    var v = parseInt(apts.value, 10);
    var badApts = !v || v < KALK.BYTY_MIN || v > KALK.BYTY_MAX;
    fieldError('quizApts', 'quizAptsErr', badApts, 'Zadejte počet bytů od ' + KALK.BYTY_MIN + ' do ' + KALK.BYTY_MAX + '.');
    fieldError('quizDistributor', 'quizDistributorErr', !dist.value, 'Vyberte distributora.');
    fieldError('quizPhase', 'quizPhaseErr', !ph.value, 'Vyberte typ elektroměru.');
    fieldError('quizBreaker', 'quizBreakerErr', !br.value, 'Vyberte jistič.');
    var detailOn = !$('quizDetail').hidden, cPart = detailOn && (cph.value || cbr.value);
    fieldError('quizCPhase', 'quizCPhaseErr', cPart && !cph.value, 'Vyberte typ elektroměru.');
    fieldError('quizCBreaker', 'quizCBreakerErr', cPart && !cbr.value, 'Vyberte jistič.');
    var kwh = parseInt(custom.value, 10);
    var badUse = !use.value || (use.value === 'vlastni' && !(kwh >= 500 && kwh <= 30000));
    fieldError(use.value === 'vlastni' ? 'quizUseCustom' : 'quizUse', 'quizUseErr', badUse, use.value === 'vlastni' ? 'Zadejte spotřebu na byt od 500 do 30 000 kWh ročně.' : 'Vyberte spotřebu.');
    // Výjimky: každý řádek má počet bytů a součet nepřesáhne počet bytů v domě
    var exc = readExceptions(), sum = exc.reduce(function (s, g) { return s + g.pocet; }, 0), badExc = false, excMsg = '';
    if (exc.some(function (g) { return g.pocet < 1; })) { badExc = true; excMsg = 'Doplňte u každé skupiny počet bytů.'; }
    else if (!badApts && sum > v) { badExc = true; excMsg = 'Součet bytů ve výjimkách (' + sum + ') je vyšší než počet bytů v domě (' + v + ').'; }
    var excErr = $('quizExcErr'); excErr.textContent = excMsg; excErr.hidden = !badExc;
    var first = badApts ? apts : !dist.value ? dist : badUse ? (use.value === 'vlastni' ? custom : use) : !ph.value ? ph : !br.value ? br : badExc ? $('quizExcAdd') : (cPart && !cph.value) ? cph : (cPart && !cbr.value) ? cbr : null;
    if (first) { showStep(1); first.focus(); }
    return !first;
  }

  [['quizApts', 'quizAptsErr', 'input'], ['quizDistributor', 'quizDistributorErr', 'change'], ['quizPhase', 'quizPhaseErr', 'change'],
   ['quizBreaker', 'quizBreakerErr', 'change'], ['quizCPhase', 'quizCPhaseErr', 'change'], ['quizCBreaker', 'quizCBreakerErr', 'change'], ['quizUse', 'quizUseErr', 'change'], ['quizUseCustom', 'quizUseErr', 'input']].forEach(function (f) {
    $(f[0]).addEventListener(f[2], function () { var err = $(f[1]); if (err) err.hidden = true; $(f[0]).removeAttribute('aria-invalid'); });
  });
  $('quizPhase').addEventListener('change', function () { fillBreakers('quizPhase', 'quizBreaker', BREAKERS); });
  $('quizCPhase').addEventListener('change', function () { fillBreakers('quizCPhase', 'quizCBreaker', BREAKERS_COMMON); });
  $('quizApts').addEventListener('input', function () { updateUseHint(); updateExcButton(); });
  $('quizUse').addEventListener('change', updateUseHint);
  $('quizUseCustom').addEventListener('input', updateUseHint);
  fillBreakers('quizPhase', 'quizBreaker', BREAKERS);
  fillBreakers('quizCPhase', 'quizCBreaker', BREAKERS_COMMON);
  updateUseHint();
  updateExcButton();
  $('quizDetailToggle').addEventListener('click', function () {
    var d = $('quizDetail'), open = d.hidden;
    d.hidden = !open;
    this.setAttribute('aria-expanded', open ? 'true' : 'false');
  });

  function go(n) {
    if (n === 2) { if (!checkInputs()) return; render(); }
    showStep(n);
  }
  root.querySelectorAll('.jom-quiz__step-item').forEach(function (el) {
    var lab = el.querySelector('.jom-quiz__step-label');
    el.setAttribute('role', 'button');
    el.setAttribute('tabindex', '0');
    el.setAttribute('aria-label', 'Přejít na krok ' + el.dataset.step + ': ' + (lab ? lab.textContent.trim() : ''));
    el.addEventListener('click', function () { go(parseInt(el.dataset.step, 10)); });
    el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(parseInt(el.dataset.step, 10)); } });
  });
  root.querySelectorAll('.jom-quiz__btn-next').forEach(function (btn) {
    btn.addEventListener('click', function () { go(parseInt(btn.dataset.next, 10)); });
  });

  // ── Odeslání poptávky ──
  var DIST = { cez: 'ČEZ Distribuce', egd: 'EG.D (E.ON)', pre: 'PREdistribuce' };
  var USE_TXT = { bez: 'bez el. topení (přibližně 2–2,5 MWh na byt ročně)', topeni: 's elektrickým topením (přibližně 6 MWh na byt ročně)' };
  var LEVEL = { high: 'vysoká', mid: 'střední', low: 'nízká' };

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (!checkInputs()) return;
    if (!form.checkValidity()) { form.reportValidity(); return; }
    if (!last) render();
    var e = last;
    if (!e) return;
    var b = e.b, o = e.inputs;
    var ui = EH.formUi(form);
    var hp = form.querySelector('input[name="website"]');
    var consentEl = $('quizConsentText');

    var base = { faze: o.faze, a: o.a };
    var excTxt = o.vyjimky.filter(function (g) { return g.pocet > 0; }).map(function (g) { return g.pocet + '× ' + comboText(g); }).join(', ');
    var useTxt = o.spotreba_typ === 'vlastni' ? 'vlastní hodnota ' + fmt(o.spotreba_kwh) + ' kWh na byt ročně' : USE_TXT[o.spotreba_typ];
    var positive = e.year_hi > 0;
    // V tabulce jsou vstupy i výsledky ve sloupcích; do JSON jde jen rozpis bilance a použité předpoklady (pro pozdější ověření)
    var detail = {
      schema: 'v5',
      groups: o.skupiny.map(function (g) { return { phases: g.faze, breaker_a: g.a, apartments: g.pocet }; }),
      common_area: o.spolecne ? { phases: o.spolecne.faze, breaker_a: o.spolecne.a } : null,
      consumption_kwh_per_apartment: o.spotreba_kwh,
      electric_heating: o.topeni,
      balance_czk: { jistice_dnes: Math.round(b.jistice_dnes), dodavatel_dnes: Math.round(b.dodavatel_dnes), spolecne_dnes: Math.round(b.spolecne_dnes), jistic_po: Math.round(b.jistic_po),
        dodavatel_po: Math.round(b.dodavatel_po), rozuctovani: Math.round(b.rozuctovani) },
      assumptions: (KALK.predpoklady ? KALK.predpoklady() : null)
    };
    // Data pro PDF (stejná čísla jako na obrazovce a v tabulce poptavky_jom)
    var pdfData = {
      inputs: { apartments: o.byty, distributor: o.zona, meter: o.faze === 1 ? 'jednofázový' : 'třífázový', breaker: o.faze + '×' + o.a + ' A', exceptions: excTxt, common: o.spolecne ? o.spolecne.faze + '×' + o.spolecne.a + ' A (' + (o.spolecne.faze === 1 ? 'jednofázový' : 'třífázový') + ')' : null, consumption: useTxt,
        assumptions: (KALK.predpoklady ? KALK.predpoklady() : null) },
      result: {
        level: positive ? e.money : 'none',
        balance_czk: { jistice_dnes: Math.round(b.jistice_dnes), dodavatel_dnes: Math.round(b.dodavatel_dnes), spolecne_dnes: Math.round(b.spolecne_dnes), dnes: Math.round(b.dnes),
          jistic_po: Math.round(b.jistic_po), dodavatel_po: Math.round(b.dodavatel_po), rozuctovani: Math.round(b.rozuctovani), po: Math.round(b.po),
          cista: Math.round(b.cista) },
        year: { lo: Math.max(0, e.year_lo), hi: e.year_hi },
        month: { lo: Math.max(0, e.month_lo), hi: e.month_hi },
        apt_month: { lo: Math.max(0, e.apt_lo), hi: e.apt_hi },
        spread: e.spread,
        electric_heating: o.topeni,
        breaker_a: { lo: b.hlavni_a_lo, hi: b.hlavni_a_hi }
      }
    };
    var pdfContact = { name: EH.val('quizName'), email: EH.val('quizEmail'), phone: EH.val('quizPhone'), address: EH.val('quizAddress') };
    var L = [];
    L.push('Dům: ' + o.byty + ' bytů, distributor ' + DIST[o.zona] + ', elektroměr ' + (base.faze === 1 ? 'jednofázový' : 'třífázový') + ', jistič ' + base.faze + '×' + base.a + ' A' + (excTxt ? ', výjimky: ' + excTxt : '') + '.');
    L.push((o.spolecne ? 'Společné prostory: elektroměr ' + (o.spolecne.faze === 1 ? 'jednofázový' : 'třífázový') + ', jistič ' + o.spolecne.faze + '×' + o.spolecne.a + ' A. ' : 'Společné prostory nezadány. ') + 'Spotřeba: ' + useTxt + '.');
    L.push('Verdikt: ' + (positive ? { high: 'velmi zajímavá úspora', mid: 'přijatelná úspora', low: 'sporná úspora' }[e.money] : 'úspora se nepředpokládá') + '.');
    L.push('Čistá roční úspora: ' + KALK_ENGINE.fmtKc(e.year_lo, e.year_hi) + ' (dnes ' + fmt(b.dnes) + ' Kč, po JOM ' + fmt(b.po) + ' Kč), rozpětí ±' + Math.round(e.spread * 100) + ' %.');
    L.push('Hlavní jistič JOM v odhadu: 3×' + b.hlavni_a_lo + ' A (sazba C02d). Částky včetně DPH, ceny od 1. 1. 2027, verze výpočtu ' + KALK.VERZE + '.');

    ui.start();
    EH.submitForm('jom_quiz', {
      name: EH.val('quizName'),
      email: EH.val('quizEmail'),
      phone: EH.val('quizPhone'),
      address: EH.val('quizAddress'),
      vysledek: detail,
      sloupce: {
        pocet_bytu: o.byty,
        distributor: DIST[o.zona],
        elektromer_bytu: base.faze === 1 ? 'jednofázový' : 'třífázový',
        jistic_bytu: base.faze + '×' + base.a + ' A',
        vyjimky_bytu: excTxt || null,
        elektromer_spolecne: o.spolecne ? (o.spolecne.faze === 1 ? 'jednofázový' : 'třífázový') : null,
        jistic_spolecne: o.spolecne ? o.spolecne.faze + '×' + o.spolecne.a + ' A' : null,
        spotreba_na_byt_kwh: o.spotreba_kwh,
        spotreba_typ: useTxt,
        hlavni_jistic_a: b.hlavni_a_lo,
        vyhodnoceni: positive ? LEVEL[e.money] : null,
        uspora_rocne_od_kc: e.year_lo,
        uspora_rocne_do_kc: e.year_hi,
        uspora_mesicne_od_kc: e.month_lo,
        uspora_mesicne_do_kc: e.month_hi,
        uspora_na_byt_mesicne_od_kc: e.apt_lo,
        uspora_na_byt_mesicne_do_kc: e.apt_hi,
        naklady_dnes_kc: Math.round(b.dnes),
        naklady_po_jom_kc: Math.round(b.po),
        cista_uspora_kc: Math.round(b.cista),
        rozpeti_procent: Math.round(e.spread * 100),
        verze_vypoctu: KALK.VERZE
      },
      summary: L.join('\n'),
      consent: $('quizConsent').checked,
      consent_text: consentEl ? consentEl.textContent.trim() : ''
    }, hp && hp.value).then(function () {
      submitted = true;
      if (window.KALK_PDF) KALK_PDF.tlacitko('quizPdfBtn', 'quizPdfError', pdfData, pdfContact, 'jom');
      ui.done();
      $('quizPanel2').hidden = true;
      $('quizThankyou').hidden = false;
      var st = root.querySelector('.jom-quiz__stepper'); if (st) st.style.display = 'none';
      ['.jom-quiz__header', '.jom-quiz__disclaimer'].forEach(function (sel) { var el = root.querySelector(sel); if (el) el.style.display = 'none'; });
      var t = root.querySelector('.jom-quiz__thankyou-title'); if (t) { t.setAttribute('tabindex', '-1'); t.focus(); }
    }).catch(function (err) { ui.fail(err.message); });
  });
})();
