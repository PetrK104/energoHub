(function () {
  var stepCalc  = document.getElementById('stepCalc');
  var stepForm  = document.getElementById('stepForm');
  var btnToForm = document.getElementById('btnToForm');
  var btnBack   = document.getElementById('btnBack');
  var form      = document.getElementById('fveForm');
  var thanks    = document.getElementById('formThanks');

  if (!stepCalc || !stepForm) return;

  function markStepper(step) {
    document.querySelectorAll('#fveStepper .fve-calc__step-item').forEach(function (el) {
      var n = parseInt(el.dataset.step, 10);
      el.classList.remove('is-active', 'is-done');
      if (n === step) el.classList.add('is-active');
      else if (n < step) el.classList.add('is-done');
      if (n === step) el.setAttribute('aria-current', 'step'); else el.removeAttribute('aria-current');
    });
  }

  // Kroky nahoře jsou navigace (myš, dotyk, Enter a mezerník), stejně jako v hlavní kalkulačce
  document.querySelectorAll('#fveStepper .fve-calc__step-item').forEach(function (el) {
    var lab = el.querySelector('.fve-calc__step-label');
    el.setAttribute('role', 'button');
    el.setAttribute('tabindex', '0');
    el.setAttribute('aria-label', 'Přejít na krok ' + el.dataset.step + ': ' + (lab ? lab.textContent.trim() : ''));
    function go() { showStep(parseInt(el.dataset.step, 10)); }
    el.addEventListener('click', go);
    el.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); }
    });
  });

  var done = false;  // po odeslání poptávky se do kroků nedá vracet
  function showStep(step) {
    if (done) return;
    if (step === 2 && !window.EH_FVE_LAST) return;   // výsledky existují až po vyplnění povinných polí
    markStepper(step);
    if (step === 1) {
      stepCalc.hidden = false;
      stepForm.hidden = true;
    } else {
      fillSummary();
      fillResults();
      stepCalc.hidden = true;
      stepForm.hidden = false;
      document.querySelector('.fve-calc').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function fillSummary() {
    var list = document.getElementById('formSummaryList');
    if (!list) return;
    var $ = function (id) { return document.getElementById(id); };
    var chk = function (id) { var e = $(id); return !!(e && e.checked); };
    var val = function (id) { var e = $(id); return e && e.value ? e.value : ''; };
    var rad = function (n) { return document.querySelector('input[name="' + n + '"]:checked'); };
    var txt = function (r) { var sp = r && r.parentNode.querySelector('span'); return sp ? sp.textContent.trim() : ''; };
    var nbsp = function (n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0'); };
    var variant = rad('calcVariant'), v = variant ? variant.value : 'A';
    var varLabel = { A: 'Fotovoltaika', B: 'FVE + baterie pro společné prostory', C: 'FVE + baterie + dobíjecí stanice' };
    var orientLabel = { N: 'Nevím', J: 'J – jih', JV: 'JV / JZ – jihovýchod / jihozápad', V: 'V / Z – východ / západ', S: 'S – sever', P: 'Plochá střecha' };
    var orient = rad('calcOrient'), ev = rad('calcEv'), pay = rad('calcEvPay'), jom = rad('calcJom');
    var rows = [
      ['Varianta řešení', varLabel[v]],
      ['Počet bytových jednotek', val('calcAptsNum')],
      ['Záloha na elektřinu', chk('calcConsumptionUnknown') ? 'neznámá' : (val('calcAdvance') ? nbsp(val('calcAdvance')) + ' Kč / měsíc na byt' : '')]
    ];
    if (v === 'B' || v === 'C') rows.push(['Společné prostory', chk('calcCommonUnknown') ? 'neznámé' : (val('calcCommon') ? nbsp(val('calcCommon')) + ' Kč / rok' : '')]);
    if (v === 'C') {
      rows.push(['Stání k nabíjení', chk('calcSpotsUnknown') ? 'neznámý počet' : (val('calcSpots') ? nbsp(val('calcSpots')) + ' stání' : '')]);
      rows.push(['Zájem o nabíjení', txt(ev)]);
      rows.push(['Platba za nabíjení', txt(pay)]);
    }
    rows.push(['Orientace střechy', orient ? (orientLabel[orient.value] || txt(orient)) : '']);
    rows.push(['Plocha střechy', val('calcRoof') ? nbsp(val('calcRoof')) + ' m²' : '']);
    rows.push(['Počet pater', val('calcFloors')]);
    rows.push(['Sdílení (JOM)', jom && jom.value === 'no' ? 'Bez JOM' : 'S JOM']);
    list.innerHTML = rows.filter(function (r) { return r[1]; }).map(function (r) {
      return '<div><dt>' + r[0] + '</dt><dd>' + r[1].charAt(0).toUpperCase() + r[1].slice(1) + '</dd></div>';
    }).join('');
  }

  // Výsledky z kalkulačky: velká čísla v jednom řádku (hodnoty, jednotky i popisky se čtou přímo z kroku 1)
  var RESULT_IDS = ['resPayback', 'resSavingsYear', 'resSavingsMth', 'resCostTotal'];

  function readResults() {
    return RESULT_IDS.map(function (id) {
      var el = document.getElementById(id);
      var box = el ? el.closest('.fve-calc__result') : null;
      var text = function (sel) {
        var n = box && box.querySelector(sel);
        return n ? n.textContent.replace(/\s+/g, ' ').trim() : '';
      };
      return {
        value: el ? el.textContent.replace(/\s+/g, ' ').trim() : '',
        unit: text('.fve-calc__result-unit'),
        label: text('.fve-calc__result-label')
      };
    });
  }

  // Přehledné shrnutí na více řádků (sloupec shrnuti v Supabase): co uživatel spočítal a jak chce postupovat
  function fveSummary(last) {
    var L = [];
    if (last) {
      var i = last.inputs, f = last.result.fve, c = last.result.comparison, E = KALK_ENGINE;
      var cz = function (n) { return n.toLocaleString('cs-CZ'); };
      L.push('Vstupy: ' + i.apartments + ' bytů, roční spotřeba ' +
        (i.monthly_advance_czk ? cz(Math.round(i.annual_consumption_kwh / 1000)) + ' MWh (odhad ze zálohy ' + cz(i.monthly_advance_czk) + ' Kč/měs. na byt)' : i.annual_consumption_kwh ? cz(Math.round(i.annual_consumption_kwh / 1000)) + ' MWh (zadáno)' : 'odhadnutá') +
        (KALK.orientVeta(i.orientation) ? ', ' + KALK.orientVeta(i.orientation) + (i.orientation_touched ? '' : ' (nezměněno)') : '') + '.');
      var varName = { A: 'Fotovoltaika', B: 'FVE + baterie pro společné prostory', C: 'FVE + baterie + dobíjecí stanice' }[i.variant] || 'Fotovoltaika';
      L.push('Varianta: ' + varName + ' – FVE ' + cz(f.fve_kwp) + ' kWp' + (f.limited_by === 'max' ? ' (horní mez výkonu)' : f.limited_by === 'min' ? ' (spodní mez výkonu)' : '') +
        ', ' + (f.includes_jom ? 's JOM' : 'bez JOM') + ', ' + (f.battery ? 's baterií' + (i.battery_kwh ? ' asi ' + cz(i.battery_kwh) + ' kWh' : '') : 'bez baterie') + '.');
      if (i.variant === 'B' || i.variant === 'C') {
        L.push('Společné prostory: ' + (i.common_unknown || !i.common_electricity_czk_year ? 'náklad neznámý (odhad 300 kWh na byt ročně)' : cz(i.common_electricity_czk_year) + ' Kč ročně') + '.');
      }
      if (i.variant === 'C') {
        var evTxt = { few: 'pár bytů', tenth: 'asi 10 % bytů', more: 'víc než 10 % bytů', unknown: 'neznámý (počítáno nejnižší podíl)' }[i.ev_interest] || '—';
        L.push('Nabíjení: zájem ' + evTxt + ', ' + (i.ev_spots_unknown || !i.ev_parking_spots ? 'počet stání neznámý' : cz(i.ev_parking_spots) + ' stání') +
          ', ' + (i.ev_stations ? cz(i.ev_stations) + (i.ev_stations === 1 ? ' stanice, ' : i.ev_stations < 5 ? ' stanice, ' : ' stanic, ') : '') + (i.ev_count ? cz(i.ev_count) + (i.ev_count === 1 ? ' auto, ' : i.ev_count < 5 ? ' auta, ' : ' aut, ') : '') + (i.ev_payer === 'house' ? 'nabíjení platí dům' : 'nabíjení platí uživatel') + '.');
      }
      if (i.roof_area_m2 || i.floors) {
        L.push('Dům: ' + [i.roof_area_m2 ? 'plocha střechy ' + cz(i.roof_area_m2) + ' m²' : '', i.floors ? cz(i.floors) + ' pater' : ''].filter(Boolean).join(', ') + '.');
      }
      L.push('Investice ' + E.fmtKc(f.investment_czk.lo, f.investment_czk.hi) + ', úspora ' + E.fmtKc(f.saving_year_czk.lo, f.saving_year_czk.hi) +
        ' ročně (' + cz(f.saving_apt_month_czk.lo) + ' – ' + cz(f.saving_apt_month_czk.hi) + ' Kč na byt měsíčně), návratnost ' +
        E.fmtLet(f.payback_years.lo, f.payback_years.hi) + '.');
      var bd = f.saving_breakdown_czk;
      if (bd) {
        var bdNames = { common: 'společné prostory', flats: 'byty', battery: 'baterie', ev: 'nabíjení aut' };
        var bdTxt = Object.keys(bdNames).filter(function (k) { return bd[k]; }).map(function (k) { return bdNames[k] + ' ' + E.fmtKc(bd[k].lo, bd[k].hi); });
        if (bdTxt.length) L.push('Z čeho úspora vzniká: ' + bdTxt.join(', ') + ' ročně.');
      }
      if (c && c.saving_with_jom_czk != null && c.saving_without_jom_czk != null) {
        L.push('Srovnání: úspora s JOM ' + cz(c.saving_with_jom_czk) + ' Kč ročně, bez JOM ' + cz(c.saving_without_jom_czk) + ' Kč ročně.');
      }
      L.push('Rozpětí výpočtu ±' + Math.round((i.spread || 0) * 100) + ' %, částky včetně DPH, verze výpočtu ' + ((window.KALK && KALK.VERZE) || '?') + '.');
    } else L.push('Výpočet nebyl k dispozici.');
    return L.join('\n');
  }

  // Hodnoty pro samostatné sloupce tabulky poptavky_fve
  function fveColumns(last) {
    if (!last) return {};
    var i = last.inputs, f = last.result.fve;
    return {
      pocet_bytu: i.apartments,
      rocni_spotreba_kwh: i.annual_consumption_kwh,
      zaloha_na_byt_mesicne_kc: i.monthly_advance_czk || null,   // sloupec v poptavky_fve; null = uživatel zálohu neznal
      vykon_kwp: f.fve_kwp,
      investice_od_kc: f.investment_czk.lo, investice_do_kc: f.investment_czk.hi,
      uspora_rocne_od_kc: f.saving_year_czk.lo, uspora_rocne_do_kc: f.saving_year_czk.hi,
      navratnost_od_roky: f.payback_years.lo, navratnost_do_roky: f.payback_years.hi,
      varianta: { A: 'FVE', B: 'FVE + baterie', C: 'FVE + baterie + nabíjení' }[i.variant] || 'FVE',
      jom: f.includes_jom ? 's JOM' : 'bez JOM',
      baterie_kwh: i.battery_kwh || null,
      nabijeci_stanice: i.ev_stations || null,
      verze_vypoctu: (window.KALK && KALK.VERZE) || null
    };
  }

  function fillResults() {
    var row = document.getElementById('formResultsRow');
    if (!row) return;
    row.innerHTML = readResults().map(function (r) {
      return '<div class="fve-form__result"><span class="fve-form__result-value">' + r.value + '</span>' +
        '<span class="fve-form__result-unit">' + r.unit + '</span>' +
        '<span class="fve-form__result-label">' + r.label + '</span></div>';
    }).join('');
  }

  if (btnToForm) btnToForm.addEventListener('click', function () { if (window.EH_FVE_LAST) showStep(2); });
  if (btnBack)   btnBack.addEventListener('click',   function () { showStep(1); });

  if (form && thanks) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!form.checkValidity()) { form.reportValidity(); return; }
      var ui = EH.formUi(form);
      var hp = form.querySelector('input[name="website"]');
      var consentEl = document.getElementById('fveConsentText');
      var field = function (name) { var el = form.elements[name]; return el && el.value ? el.value.trim() : ''; };
      var last = window.EH_FVE_LAST || null;
      if (!last) { ui.fail('Nejdřív vyplňte kalkulačku, výsledky se přiloží k poptávce.'); return; }
      var assumptions = (window.KALK && KALK.predpoklady) ? KALK.predpoklady() : null;
      var inputsOut = last ? Object.assign({}, last.inputs, { assumptions: assumptions }) : { apartments: EH.val('calcAptsNum'), assumptions: assumptions };
      var calcInputs = {
        schema: 3,
        inputs: inputsOut,
        result: last ? last.result : null,
        displayed: readResults().map(function (r) { return r.label + ': ' + r.value + ' ' + r.unit.replace(/\s*(návratnost|instalace)$/, ''); })
      };
      var summary = fveSummary(last);
      var pdfData = { inputs: inputsOut, result: last ? last.result : null };
      var pdfContact = {
        name: field('jmeno'), email: field('email'), phone: field('telefon'),
        address: field('adresa'),
        note: field('poznamka')
      };
      ui.start();
      EH.submitForm('fve', {
        name: field('jmeno'),
        email: field('email'),
        phone: field('telefon'),
        address: field('adresa'),
        note: field('poznamka'),
        vstupy: inputsOut,
        vysledek: { schema: 3, vypocet: last ? last.result : null, zobrazeno: calcInputs.displayed },
        sloupce: fveColumns(last),
        summary: summary,
        consent: form.elements['gdpr'].checked,
        consent_text: consentEl ? consentEl.textContent.trim() : ''
      }, hp && hp.value).then(function () {
        done = true;
        if (window.KALK_PDF) KALK_PDF.tlacitko('fvePdfBtn', 'fvePdfError', pdfData, pdfContact, 'fve');
        ui.done();
        form.hidden = true;
        thanks.hidden = false;
        var fs = document.getElementById('fveStepper'); if (fs) fs.style.display = 'none';
        // Po odeslání zůstane vidět jen poděkování: schová se hlavička, výsledky i souhrn zadání
        var hd = document.querySelector('#kalkulacka .fve-calc__header'); if (hd) hd.style.display = 'none';
        Array.prototype.forEach.call(thanks.parentElement.children, function (c) { if (c !== thanks) c.style.display = 'none'; });
        var tt = thanks.querySelector('.fve-form__thanks-title'); if (tt) { tt.setAttribute('tabindex', '-1'); tt.focus(); }
      }).catch(function (err) {
        ui.fail(err.message);
      });
    });
  }
})();
