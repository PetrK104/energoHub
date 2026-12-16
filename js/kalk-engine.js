/* Společné jádro výpočtu hlavní kalkulačky. Všechny konstanty jsou v js/kalk-constants.js
   a ceny v js/kalk-ceny.js. Částky jsou včetně DPH. */
var KALK_ENGINE = (function () {

  // Regulované platby domu za rok (s DPH): jistič, distribuce, systémové služby, POZE, provoz měření.
  // Výchozí předpoklad: ČEZ Distribuce, sazba D02d, jistič 1×25 A (ceník 2026, js/kalk-ceny.js).
  function regulovane(byty, spotrebaKwh) {
    var c = (typeof KALK_CENY !== 'undefined') ? KALK_CENY : null;
    var t = c && c.distribuce && c.distribuce.cez && c.distribuce.cez.D02d;
    if (!t || t.jistic['1x25'] == null) return byty * KALK.REGULOVANE_NA_BYT;
    var mwhNaByt = spotrebaKwh / byty / 1000;
    var pevne = (t.jistic['1x25'] + c.provoz_nesitove_infrastruktury) * 12;
    var promenne = (t.vt + c.systemove_sluzby) * mwhNaByt;
    var poze = Math.min(c.poze_jistic * 25 * 12, c.poze_spotreba * mwhNaByt);
    return byty * (pevne + promenne + poze) * KALK.DPH;
  }

  // ── Dotazník JOM: čistá roční bilance (částky včetně DPH) ──
  // o = { byty, zona: '' | 'cez' | 'egd' | 'pre' (prázdné = průměr),
  //       skupiny: [{ faze: 1 | 3, a: 25, pocet: 12 }, ...]  jistič před elektroměrem v bytech (součet pocet = byty),
  //       topeni: true = byty s elektrickým topením (větší hlavní jistič),
  //       spolecne: { faze: 1 | 3, a: 16 }  elektroměr a jistič společných prostor domu (výtah, osvětlení; sazba D02d), bez zadání jistič z KALK_CENY.spolecne_om_jistic,
  //       vareni: '' | 'plyn' | 'el'  starší zadání bez skupin (plyn = 1×25 A, el = 3×20 A, prázdné = průměr obojího),
  //       fve: 'none' | 'plan' | 'have' }
  // Dnes: jistič (sazba D02d) a provoz měření každého bytu + stálá platba dodavateli za každý byt + společný elektroměr domu.
  // Po JOM: hlavní jistič v sazbě C02d (JOM dodává elektřinu i do bytů) + provoz + jedna stálá platba + rozúčtování podružných měřidel.
  // Velikost hlavního jističe: ODHAD podle počtu bytů (tabulka níže, údaj majitele webu), skutečný určí projektant.
  var PASMA_A = [16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160];
  function hlavniJisticB(byty, vareni) {
    if (vareni === 'plyn') return byty <= 15 ? 40 : byty <= 30 ? 63 : byty <= 50 ? 80 : 125;
    return byty <= 15 ? 63 : byty <= 30 ? 100 : byty <= 50 ? 125 : 160;
  }
  // Jednofázový jistič do 1×25 A má jednu cenu, třífázový podle hodnoty (3×16, 3×20, 3×25, 3×32 A)
  function klicJistice(faze, a) { return faze === 1 ? '1x25' : '3x' + a; }
  // Platba za hlavní jistič 3×a A: cena nejbližšího pásma nahoru, nad 3×160 A se platí za každý 1 A
  function cenaHlavni(t, a) {
    for (var i = 0; i < PASMA_A.length; i++) if (PASMA_A[i] >= a) return t.jistic['3x' + PASMA_A[i]];
    return t.kc_na_a != null ? a * t.kc_na_a : null;
  }
  // Hlavní jistič JOM podle podílu třífázových bytů: od řádku „plyn“ (jen jednofázové) po řádek „elektřina“ (jen třífázové)
  // nebo byty s elektrickým topením; výsledek se zaokrouhlí na nejbližší pásmo nahoru
  function hlavniPodleSkupin(byty, skupiny, topeni) {
    var tri = 0;
    skupiny.forEach(function (g) { if (g.faze === 3) tri += g.pocet; });
    var podil = topeni ? 1 : (byty ? tri / byty : 0);
    var plyn = hlavniJisticB(byty, 'plyn'), el = hlavniJisticB(byty, 'el');
    var a = plyn + (el - plyn) * podil;
    for (var i = 0; i < PASMA_A.length; i++) if (PASMA_A[i] >= a - 1e-9 && PASMA_A[i] >= 40) return PASMA_A[i];
    return PASMA_A[PASMA_A.length - 1];
  }
  function jomBilance(o) {
    var c = (typeof KALK_CENY !== 'undefined') ? KALK_CENY : null;
    if (!c || c.provoz_nesitove_infrastruktury == null || c.dodavatel_stala_platba == null || c.rozuctovani_na_byt == null || c.rozuctovani_dum == null) return null;
    var zones = o.zona ? [o.zona] : ['cez', 'egd', 'pre'];
    var skup = o.skupiny && o.skupiny.length ? o.skupiny : null;
    var vars = skup ? ['skupiny'] : (o.vareni ? [o.vareni] : ['plyn', 'el']);
    var provoz = c.provoz_nesitove_infrastruktury, D = KALK.DPH, byty = o.byty;
    var sum = null, n = 0, aLo = Infinity, aHi = 0;
    zones.forEach(function (zk) {
      var d = c.distribuce[zk], t = d && d.D02d, tc = d && d.C02d;
      vars.forEach(function (v) {
        var kSpol = o.spolecne === null ? null : (o.spolecne ? klicJistice(o.spolecne.faze, o.spolecne.a) : c.spolecne_om_jistic);
        if (!t || !tc || (kSpol && t.jistic[kSpol] == null)) return;
        var groups = skup || [v === 'plyn' ? { faze: 1, a: 25, pocet: byty } : { faze: 3, a: 20, pocet: byty }];
        var a = skup ? hlavniPodleSkupin(byty, skup, o.topeni) : hlavniJisticB(byty, v);
        var hlavni = cenaHlavni(tc, a), jistice = 0, bad = hlavni == null;
        groups.forEach(function (g) {
          var cena = t.jistic[klicJistice(g.faze, g.a)];
          if (cena == null) bad = true; else jistice += g.pocet * (cena + provoz);
        });
        if (bad) return;
        var r = {
          jistice_dnes: jistice * 12 * D,
          dodavatel_dnes: byty * c.dodavatel_stala_platba * 12 * D,
          spolecne_dnes: kSpol ? (t.jistic[kSpol] + provoz + c.dodavatel_stala_platba) * 12 * D : 0,
          jistic_po: (hlavni + provoz) * 12 * D,
          dodavatel_po: c.dodavatel_stala_platba * 12 * D,
          rozuctovani: (c.rozuctovani_dum + byty * c.rozuctovani_na_byt) * 12 * D
        };
        if (!sum) sum = { jistice_dnes: 0, dodavatel_dnes: 0, spolecne_dnes: 0, jistic_po: 0, dodavatel_po: 0, rozuctovani: 0 };
        Object.keys(sum).forEach(function (k) { sum[k] += r[k]; });
        n++; aLo = Math.min(aLo, a); aHi = Math.max(aHi, a);
      });
    });
    if (!n) return null;
    Object.keys(sum).forEach(function (k) { sum[k] /= n; });
    sum.dnes = sum.jistice_dnes + sum.dodavatel_dnes + sum.spolecne_dnes;
    sum.po = sum.jistic_po + sum.dodavatel_po + sum.rozuctovani;
    sum.cista = sum.dnes - sum.po;
    sum.hlavni_a_lo = aLo; sum.hlavni_a_hi = aHi;
    sum.sazba_po = 'C02d';
    // FVE: jen při „Již máme“ (starší zadání); výkon neznáme, odhad 1 kWp na byt
    var B = KALK.JOM_B;
    sum.fve = 0;
    if (o.fve === 'have') {
      sum.fve_kwp = byty * B.kwp_na_byt;
      sum.fve = sum.fve_kwp * KALK.FVE_VYROBA_NA_KWP * (B.vlastni_s_jom - B.vlastni_bez_jom) * (B.kc_kwh - B.vykup_kwh);
    }
    sum.celkem = sum.cista + sum.fve;
    // Neznámé vstupy rozšiřují rozpětí (pravidlo ±15 % / ±25 %)
    sum.neznamych = (o.zona ? 0 : 1) + (skup || o.vareni ? 0 : 1) + (o.fve === 'have' ? 1 : 0);
    return sum;
  }

  function compute(inp) {
    var N = KALK.NZU;
    var byty = inp.byty, spotreba = inp.spotreba;
    var orient = inp.orient || 1.0, cena = inp.cenaEl || KALK.FVE_CENA_EL;
    var sel = inp.selected;

    // JOM
    // Úspora JOM = čistá roční bilance jako v dotazníku JOM (distribuční území a připojení bytů; když je uživatel
    // nezná, počítá se průměrem). Bez ověřených cen se použije pevná úspora na byt.
    var PRIP = { '1x25': 'plyn', '3x20': 'el' };
    // Hlavní kalkulačka: skupiny bytů (elektroměr a jistič, výjimky) a společné prostory jako v dotazníku JOM; bez nich průměr
    var jomO = { byty: byty, zona: inp.jomZona || '', fve: 'none' };
    if (inp.jomSkupiny && inp.jomSkupiny.length) { jomO.skupiny = inp.jomSkupiny; jomO.topeni = !!inp.jomTopeni; }
    else jomO.vareni = PRIP[inp.jomPripojeni] || '';
    if (inp.jomSpolecne) jomO.spolecne = inp.jomSpolecne;
    var jomBil        = jomBilance(jomO);
    var uspora_jom    = jomBil ? jomBil.cista : byty * KALK.JOM_NA_BYT;
    var naklady_bez   = regulovane(byty, spotreba);
    var naklady_s_jom = naklady_bez - uspora_jom;
    var jom_investice = KALK.jomInvestice(byty);
    var jom_navratnost = jom_investice.mid / uspora_jom;

    // FVE: výkon dopočítaný ze spotřeby, v mezích NZÚ (min. 5 kWp, max. 3 kWp na byt)
    var bonusBat   = inp.baterie ? KALK.BATERIE_PODIL : 0;
    var podilS     = KALK.FVE_VLASTNI_PODIL + bonusBat;
    var podilBez   = KALK.FVE_VLASTNI_BEZ_JOM + bonusBat;
    var vykonIdeal = spotreba * podilS / (KALK.FVE_VYROBA_NA_KWP * orient);
    // Horní mez: NZÚ (3 kWp na byt), střecha (asi 1,5 kWp na byt) a 99 kWp (limit bez licence ERÚ)
    // Střecha: zadaná plocha (inp.strechaKwp = výkon, který se na ni vejde) nahrazuje odhad 1,5 kWp na byt
    var strechaKwp = inp.strechaKwp > 0 ? inp.strechaKwp : byty * KALK.FVE_STRECHA_KWP_NA_BYT;
    var vykonMax   = Math.min(byty * N.MAX_KWP_NA_BYT, strechaKwp, KALK.FVE_MAX_KWP);
    var vykon      = Math.round(Math.max(N.MIN_KWP, Math.min(vykonIdeal, vykonMax)));
    var fveOmezeni = vykonIdeal > vykonMax ? 'max' : (vykonIdeal < N.MIN_KWP ? 'min' : '');
    // Existující systém (zadaný výkon) přebije dopočtený výkon
    if (inp.vykonFix > 0) { vykon = inp.vykonFix; fveOmezeni = ''; }
    var vyroba     = vykon * KALK.FVE_VYROBA_NA_KWP * orient;
    // Využitá výroba = pevný podíl výroby (souběh se spotřebou), zbytek jsou přetoky se symbolickým výkupem
    // S JOM: podíl využité výroby klesá s poměrem výroby ke spotřebě domu (u zastropované FVE v domě s velkou spotřebou je vyšší)
    var pomerVyrobaSpotreba = spotreba > 0 ? vyroba / spotreba : 0;
    // Proměnný podíl je zapnutý jen v hlavní kalkulačce (inp.promennyPodil); ostatní stránky počítají s pevným podílem
    var podilJomVyuziti = inp.promennyPodil ? Math.min(1, KALK.vlastniPodilJom(pomerVyrobaSpotreba) + bonusBat) : podilS;
    var vlastni_s_jom   = vyroba * podilJomVyuziti;
    var vlastni_bez_jom = vyroba * podilBez;
    // Hodnota 1 kWh z FVE: ocenění KALK.FVE_OCENENI_KWH, při ruční změně ceny elektřiny úměrně upravené
    var hodnotaKwh      = KALK.FVE_OCENENI_KWH * (cena / KALK.FVE_CENA_EL);
    var vykup           = KALK.FVE_VYKUP_KWH;
    var investice_fve_sam = vykon * KALK.FVE_CENA_KWP * KALK.DPH_SNIZENA;
    var jomInv          = KALK.jomInvestice(byty);
    var investice_baterie = inp.baterie ? byty * KALK.BATERIE_NA_BYT * KALK.DPH_SNIZENA : 0;
    var investice_fve_bez_jom = investice_fve_sam + investice_baterie;
    var investice_fve   = investice_fve_bez_jom + jomInv.mid;
    // Provoz FVE (servis, revize, konektivita) se odečítá od úspory
    var provoz_fve      = Math.max(KALK.FVE_PROVOZ_MIN, KALK.FVE_PROVOZ_PODIL * investice_fve_bez_jom);
    var uspora_fve_hruba = vlastni_s_jom * hodnotaKwh + (vyroba - vlastni_s_jom) * vykup;
    var uspora_fve      = uspora_fve_hruba - provoz_fve;
    var uspora_celkem   = uspora_fve + uspora_jom;
    var uspora_bez_jom  = vlastni_bez_jom * hodnotaKwh + (vyroba - vlastni_bez_jom) * vykup - provoz_fve;
    var navratnost_fve  = investice_fve / uspora_celkem;

    // Bezúročný úvěr NZÚ: menší z investice a vzorce, jen jistina
    var uverVzorec = N.ZAKLAD + N.ZA_KWP * Math.max(0, vykon - N.ZAKLAD_KWP);
    var uver       = Math.max(N.MIN_UVER, Math.min(investice_fve_sam, uverVzorec));
    var splatnostLet = uver <= N.LIMIT_KRATSI ? N.SPLATNOST_KRATSI : N.SPLATNOST_DELSI;
    var splatka_mes  = uver / (splatnostLet * 12);
    var pokryti      = Math.round(uspora_jom / (splatka_mes * 12) * 100);

    // Teplo: dnešní náklady zadává uživatel (bez nich se úspora ani návratnost nepočítá).
    // TČ se vždy počítá za cenu elektřiny ze sítě, přínos FVE je započten jen v kroku FVE.
    var teplo_na_byt   = inp.domZateplen === false ? KALK.TEPLO_KWH_NEZATEPLENY : KALK.TEPLO_KWH_ZATEPLENY;
    var teplo_kwh      = byty * teplo_na_byt;
    var tc_el_kwh      = teplo_kwh / KALK.TC_COP;
    var naklady_dnes   = inp.tcNakladyRucne > 0 ? inp.tcNakladyRucne : 0;
    var tcZnamo        = naklady_dnes > 0;
    var naklady_tc     = tc_el_kwh * cena;
    var uspora_tc      = tcZnamo ? naklady_dnes - naklady_tc : 0;
    var tc_investice   = KALK.tcInvestice(byty);

    // Bezúročný úvěr NZÚ na TČ: menší z investice a limitu na byt, jen jistina
    var tc_uver        = Math.max(N.MIN_UVER, Math.min(tc_investice.mid, KALK.NZU_TC.UVER_NA_BYT * byty));
    var tc_splatnost   = tc_uver <= N.LIMIT_KRATSI ? N.SPLATNOST_KRATSI : N.SPLATNOST_DELSI;
    var tc_splatka_mes = tc_uver / (tc_splatnost * 12);

    // Okna a dveře: základ je dnešní náklad na teplo (po TČ, je-li vybrané)
    var zakladZat      = tcZnamo ? (sel.tc ? naklady_tc : naklady_dnes) : 0;
    var stav           = KALK.OKNA_USPORA[inp.zatStav] || KALK.OKNA_USPORA.stara;
    var uspora_zat_lo  = zakladZat * stav.lo;
    var uspora_zat_hi  = zakladZat * stav.hi;
    var uspora_zatepleni = (uspora_zat_lo + uspora_zat_hi) / 2;
    var naklady_po_zat   = zakladZat - uspora_zatepleni;
    var plocha_byt     = inp.zatPlocha > 0 ? inp.zatPlocha : KALK.OKNA_PLOCHA_NA_BYT;
    var zat_investice  = {
      lo: byty * plocha_byt * KALK.OKNA_CENA_M2.lo * KALK.DPH_SNIZENA,
      hi: byty * plocha_byt * KALK.OKNA_CENA_M2.hi * KALK.DPH_SNIZENA
    };
    zat_investice.mid  = (zat_investice.lo + zat_investice.hi) / 2;
    var zat_uver       = Math.max(N.MIN_UVER, Math.min(zat_investice.mid, KALK.OKNA_NZU_KC_M2 * plocha_byt * byty, KALK.NZU_DILCI_NA_BYT * byty));
    var zat_splatnost  = zat_uver <= N.LIMIT_KRATSI ? N.SPLATNOST_KRATSI : N.SPLATNOST_DELSI;
    var zat_splatka_mes = zat_uver / (zat_splatnost * 12);

    // Souhrn plánu: investice, úspora, návratnost a financování po vybraných krocích
    var RPk = inp.rozpeti || KALK.ROZPETI;
    function band(c) { var a = c * (1 - RPk), b = c * (1 + RPk); return { lo: Math.min(a, b), hi: Math.max(a, b) }; }
    var RPj = inp.rozpetiJom != null ? inp.rozpetiJom : RPk;
    var rows = [];
    if (sel.jom) rows.push({ key: 'jom', name: 'JOM', odhad: false, inv: { lo: jom_investice.lo, hi: jom_investice.hi }, us: { lo: uspora_jom * (1 - RPj), hi: uspora_jom * (1 + RPj) } });
    if (sel.fve) {
      var fveInv = band(investice_fve_sam), withJom = !sel.jom;
      rows.push({
        key: 'fve', name: withJom ? 'FVE a JOM' : 'FVE', odhad: false,
        inv: { lo: fveInv.lo + (withJom ? jom_investice.lo : 0), hi: fveInv.hi + (withJom ? jom_investice.hi : 0) },
        us: band(uspora_fve + (withJom ? uspora_jom : 0))
      });
    }
    if (sel.tc) rows.push({ key: 'tc', name: 'Teplo a TUV', odhad: true, inv: { lo: tc_investice.lo, hi: tc_investice.hi },
      us: tcZnamo ? band(uspora_tc) : null });
    if (sel.zatepleni) rows.push({ key: 'zat', name: 'Okna a dveře', odhad: true, inv: { lo: zat_investice.lo, hi: zat_investice.hi },
      us: tcZnamo ? { lo: uspora_zat_lo, hi: uspora_zat_hi } : null });
    var pInv = { lo: 0, hi: 0 }, pUs = { lo: 0, hi: 0 }, vseZname = true;
    rows.forEach(function (rw) {
      pInv.lo += rw.inv.lo; pInv.hi += rw.inv.hi;
      if (rw.us) { pUs.lo += rw.us.lo; pUs.hi += rw.us.hi; } else { vseZname = false; }
      rw.nav = (rw.us && rw.us.hi > 0) ? { lo: rw.inv.lo / rw.us.hi, hi: rw.us.lo > 0 ? rw.inv.hi / rw.us.lo : Infinity } : null;
    });
    var pNav = (vseZname && pUs.hi > 0 && rows.length) ? { lo: pInv.lo / pUs.hi, hi: pUs.lo > 0 ? pInv.hi / pUs.lo : Infinity } : null;

    // Úvěr NZÚ: součet úvěrů na FVE, TČ a okna, nejvýše 250 000 Kč na byt u dílčích opatření
    var uverSoucet = (sel.fve ? uver : 0) + (sel.tc ? tc_uver : 0) + (sel.zatepleni ? zat_uver : 0);
    var uverStrop  = KALK.NZU_DILCI_NA_BYT * byty;
    var pUver      = Math.min(uverSoucet, uverStrop);
    var pSplatnost = pUver <= N.LIMIT_KRATSI ? N.SPLATNOST_KRATSI : N.SPLATNOST_DELSI;
    var plan = {
      rows: rows, inv: pInv, us: pUs, vseZname: vseZname, nav: pNav,
      naBytMes: { lo: pUs.lo / 12 / byty, hi: pUs.hi / 12 / byty },
      uver: pUver, uverOmezen: uverSoucet > uverStrop, splatnost: pSplatnost,
      splatka_mes: pUver > 0 ? pUver / (pSplatnost * 12) : 0
    };

    var celkova_uspora =
      (sel.jom       ? uspora_jom       : 0) +
      (sel.fve       ? uspora_fve       : 0) +
      (sel.tc        ? uspora_tc        : 0) +
      (sel.zatepleni ? uspora_zatepleni : 0);

    return {
      uspora_jom: uspora_jom, jomBil: jomBil, naklady_bez: naklady_bez, naklady_s_jom: naklady_s_jom,
      jom_investice: jom_investice, jom_navratnost: jom_navratnost,
      vykon: vykon, vyroba: vyroba, fveOmezeni: fveOmezeni, vykonIdeal: vykonIdeal, vykonMax: vykonMax,
      vlastni_bez_jom: vlastni_bez_jom, vlastni_s_jom: vlastni_s_jom, podilJomVyuziti: podilJomVyuziti, pomerVyrobaSpotreba: pomerVyrobaSpotreba,
      investice_baterie: investice_baterie, investice_fve_bez_jom: investice_fve_bez_jom,
      uspora_fve: uspora_fve, uspora_fve_hruba: uspora_fve_hruba, provoz_fve: provoz_fve, uspora_celkem: uspora_celkem, uspora_bez_jom: uspora_bez_jom, investice_fve: investice_fve, navratnost_fve: navratnost_fve,
      uver: uver, uverVzorec: uverVzorec, splatnostLet: splatnostLet, splatka_mes: splatka_mes,
      splatka: splatka_mes * 12, pokryti: pokryti,
      tcZnamo: tcZnamo, teplo_na_byt: teplo_na_byt, naklady_dnes: naklady_dnes, naklady_tc: naklady_tc, tc_el_kwh: tc_el_kwh, uspora_tc: uspora_tc,
      tc_investice: tc_investice, tc_uver: tc_uver, tc_splatnost: tc_splatnost, tc_splatka_mes: tc_splatka_mes,
      zakladZat: zakladZat, uspora_zatepleni: uspora_zatepleni, naklady_po_zat: naklady_po_zat,
      uspora_zat_lo: uspora_zat_lo, uspora_zat_hi: uspora_zat_hi, zat_investice: zat_investice,
      zat_uver: zat_uver, zat_splatnost: zat_splatnost, zat_splatka_mes: zat_splatka_mes, plocha_byt: plocha_byt,
      celkova_uspora: celkova_uspora, plan: plan
    };
  }


  // ── Export pro uložení (Supabase): přehledná struktura jen pro vybrané kroky + věta „summary“ ──
  // Částky jsou v Kč s DPH, doby v letech; rozpětí mají tvar { lo, hi }. Nekonečno se ukládá jako null.
  function _n(v) { return (v == null || !isFinite(v)) ? null : v; }
  function _kc(v) { v = _n(v); return v == null ? null : Math.round(v); }
  function _let(v) { v = _n(v); return v == null ? null : Math.round(v * 10) / 10; }
  function _rk(o) { return o ? { lo: _kc(o.lo), hi: _kc(o.hi) } : null; }
  function _rl(o) { return o ? { lo: _let(o.lo), hi: _let(o.hi) } : null; }
  function _cz(n, d) { return n.toLocaleString('cs-CZ', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }

  // Rozpětí částky větou: „306 – 414 tis. Kč“ nebo „1,4 – 2,0 mil. Kč“
  function fmtKc(lo, hi) {
    if (_n(lo) == null || _n(hi) == null) return 'neurčeno';
    var nb = ' ';
    if (lo >= 1e6) return _cz(lo / 1e6, 1) + nb + '–' + nb + _cz(hi / 1e6, 1) + ' mil. Kč';
    return _cz(Math.round(lo / 1000)) + nb + '–' + nb + _cz(Math.round(hi / 1000)) + ' tis. Kč';
  }
  function fmtLet(lo, hi) {
    if (_n(lo) == null) return 'neurčeno';
    var nb = ' ';
    return _cz(lo, 1) + (_n(hi) == null ? nb + '+' : nb + '–' + nb + _cz(hi, 1)) + ' let';
  }

  var KROKY = { jom: 'JOM', fve: 'FVE', tc: 'Teplo a TUV', zatepleni: 'Okna a dveře' };

  // inp = vstup do compute(), r = výsledek compute(), extra = { spotrebaZadana, spotrebaOdhad, orientKlic, orientTouched }
  function exportUlozeni(inp, r, extra) {
    extra = extra || {};
    var sel = inp.selected || {};
    var kroky = ['jom', 'fve', 'tc', 'zatepleni'].filter(function (k) { return sel[k]; });
    var plan = r.plan, rows = {};
    plan.rows.forEach(function (rw) { rows[rw.key] = rw; });

    var inputs = {
      schema: 2,
      apartments: inp.byty,
      annual_consumption_kwh: _kc(inp.spotreba),
      consumption_estimated: !!extra.spotrebaOdhad,
      monthly_advance_czk: extra.zaloha > 0 ? _kc(extra.zaloha) : null,
      elevator_or_common_boiler: extra.vytah == null ? null : !!extra.vytah,
      common_consumption_kwh: extra.spolecneKwh > 0 ? _kc(extra.spolecneKwh) : null,
      selected: kroky.map(function (k) { return k === 'zatepleni' ? 'windows' : k; }),
      orientation: extra.orientKlic || null,
      orientation_touched: !!extra.orientTouched,
      electricity_price_czk_kwh: inp.cenaEl,
      spread: inp.rozpeti
    };
    if (sel.tc || sel.zatepleni) {
      inputs.heat = { annual_cost_czk: inp.tcNakladyRucne > 0 ? _kc(inp.tcNakladyRucne) : null, house_insulated: inp.domZateplen !== false };
    }
    if (sel.zatepleni) {
      inputs.windows = { state: inp.zatStav || 'stara', area_m2_per_apartment: r.plocha_byt };
    }
    if (sel.jom) inputs.connection = { distributor: extra.jomDistributor || null, apartment_connection: extra.jomPripojeni || null };
    if (extra.jomSkupiny && extra.jomSkupiny.length && inputs.connection) {
      inputs.connection.groups = extra.jomSkupiny.map(function (g) { return { phases: g.faze, breaker_a: g.a, apartments: g.pocet }; });
    }
    if (extra.jomSpolecne && inputs.connection) inputs.connection.common_area = { phases: extra.jomSpolecne.faze, breaker_a: extra.jomSpolecne.a };
    if (extra.strechaM2 > 0) inputs.roof_area_m2 = _kc(extra.strechaM2);
    if (extra.spotrebaNaByt > 0) inputs.consumption_per_apartment_kwh = _kc(extra.spotrebaNaByt);
    if (extra.spotrebaTyp) inputs.consumption_type = extra.spotrebaTyp;
    if (typeof KALK !== 'undefined' && KALK.predpoklady) inputs.assumptions = KALK.predpoklady();

    function krok(rw) { return rw ? { investment_czk: _rk(rw.inv), saving_year_czk: _rk(rw.us), payback_years: _rl(rw.nav) } : null; }
    var result = { schema: 2 };
    if (sel.jom) result.jom = krok(rows.jom);
    if (sel.fve) {
      result.fve = krok(rows.fve);
      result.fve.fve_kwp = r.vykon;
      result.fve.limited_by = r.fveOmezeni || null;
      result.fve.includes_jom = !sel.jom;
      result.fve.nzu_loan_czk = _kc(r.uver);
      result.fve.loan_years = r.splatnostLet;
      result.fve.loan_monthly_czk = _kc(r.splatka_mes);
    }
    if (sel.tc) {
      result.tc = krok(rows.tc);
      result.tc.heat_cost_today_czk = r.tcZnamo ? _kc(r.naklady_dnes) : null;
      result.tc.heat_cost_with_heat_pump_czk = r.tcZnamo ? _kc(r.naklady_tc) : null;
      result.tc.heat_pump_electricity_kwh = _kc(r.tc_el_kwh);
      result.tc.nzu_loan_czk = _kc(r.tc_uver);
      result.tc.loan_years = r.tc_splatnost;
      result.tc.loan_monthly_czk = _kc(r.tc_splatka_mes);
    }
    if (sel.zatepleni) {
      result.windows = krok(rows.zat);
      result.windows.nzu_loan_czk = _kc(r.zat_uver);
      result.windows.loan_years = r.zat_splatnost;
      result.windows.loan_monthly_czk = _kc(r.zat_splatka_mes);
    }
    result.total = {
      investment_czk: _rk(plan.inv),
      saving_year_czk: plan.vseZname ? _rk(plan.us) : null,
      saving_apt_month_czk: plan.vseZname ? _rk(plan.naBytMes) : null,
      payback_years: plan.vseZname ? _rl(plan.nav) : null,
      all_steps_known: !!plan.vseZname,
      nzu_loan_czk: plan.uver > 0 ? _kc(plan.uver) : null,
      nzu_loan_capped: !!plan.uverOmezen,
      loan_years: plan.uver > 0 ? plan.splatnost : null,
      loan_monthly_czk: plan.uver > 0 ? _kc(plan.splatka_mes) : null
    };

    // ── Sloupce tabulky poptavky_uspora (rozpětí od–do) ──
    var nav = plan.vseZname ? _rl(plan.nav) : null;
    var inv = _rk(plan.inv), us = plan.vseZname ? _rk(plan.us) : null;
    var sloupce = {
      pocet_bytu: inp.byty,
      rocni_spotreba_kwh: extra.spotrebaOdhad ? null : _kc(inp.spotreba),
      vybrane_kroky: kroky.map(function (k) { return KROKY[k]; }).join(' + '),
      investice_od_kc: inv.lo, investice_do_kc: inv.hi,
      uspora_rocne_od_kc: us ? us.lo : null, uspora_rocne_do_kc: us ? us.hi : null,
      navratnost_od_roky: nav ? nav.lo : null, navratnost_do_roky: nav ? nav.hi : null,
      verze_vypoctu: (typeof KALK !== 'undefined' && KALK.VERZE) || null
    };

    // ── Přehledné shrnutí na více řádků (sloupec shrnuti) ──
    var STAV = { stara: 'stará okna (před rokem 1990)', castecne: 'částečně vyměněná (1990–2010)', nova: 'nová okna (po roce 2010)' };
    function krokTxt(rw) {
      var t = 'investice ' + fmtKc(rw.inv.lo, rw.inv.hi);
      if (rw.us) {
        t += ', úspora ' + fmtKc(rw.us.lo, rw.us.hi) + ' ročně';
        if (rw.nav) t += ', návratnost ' + fmtLet(rw.nav.lo, rw.nav.hi);
      } else t += ', úspora neurčena (nezadané náklady na teplo)';
      return t;
    }
    var L = [];
    L.push('Vstupy: ' + inp.byty + ' bytů, roční spotřeba ' +
      (_cz(Math.round(inp.spotreba / 1000)) + ' MWh (' + (extra.zaloha > 0 ? 'ze zálohy ' + _cz(extra.zaloha) + ' Kč/měs. na byt' : extra.spotrebaNaByt > 0 ? _cz(extra.spotrebaNaByt) + ' kWh na byt' : 'odhad z počtu bytů') + (extra.spolecneKwh > 0 ? ' a společné spotřeby, ' + (extra.vytah ? 'dům má výtah nebo společnou kotelnu' : extra.vytah == null ? 'výtah a kotelna neuvedeny, počítáno bez nich' : 'bez výtahu a společné kotelny') : '') + ')') +
      (KALK.orientVeta(extra.orientKlic) ? ', ' + KALK.orientVeta(extra.orientKlic) + (extra.orientTouched ? '' : ' (nezměněno)') : '') +
      (extra.strechaM2 > 0 ? ', plocha střechy ' + _cz(extra.strechaM2) + ' m²' : '') +
      (inp.cenaEl ? ', cena elektřiny ' + _cz(inp.cenaEl, 2) + ' Kč/kWh' : '') + '.');
    L.push('Vybrané kroky: ' + kroky.map(function (k) { return KROKY[k]; }).join(' + ') + '.');
    if (sel.tc || sel.zatepleni) {
      L.push('Teplo: ' + (inp.tcNakladyRucne > 0 ? 'náklady ' + _cz(Math.round(inp.tcNakladyRucne / 1000)) + ' tis. Kč ročně' : 'náklady nezadány') +
        ', dům ' + (inp.domZateplen === false ? 'nezateplený' : 'zateplený') + '.');
    }
    if (sel.zatepleni) L.push('Stav oken a dveří: ' + (STAV[inp.zatStav] || STAV.stara) + ', plocha ' + _cz(r.plocha_byt, 1) + ' m² na byt.');
    if (rows.jom) L.push('JOM: ' + krokTxt(rows.jom) + '.');
    if (sel.jom && (extra.jomDistributor || extra.jomPripojeni || (extra.jomSkupiny && extra.jomSkupiny.length))) {
      var DISTR = { cez: 'ČEZ Distribuce', egd: 'EG.D (E.ON)', pre: 'PREdistribuce' }, PRIP = { '1x25': '1×25 A', '3x20': '3×20 A' };
      var kombi = function (g) { return (g.faze === 1 ? 'jednofázový ' : 'třífázový ') + g.faze + '×' + g.a + ' A'; };
      var sk = extra.jomSkupiny && extra.jomSkupiny.length
        ? extra.jomSkupiny.map(function (g) { return (extra.jomSkupiny.length > 1 ? g.pocet + '× ' : '') + kombi(g); }).join(', ')
        : (PRIP[extra.jomPripojeni] || 'různé / neuvedeno');
      L.push('Upřesnění k JOM: distribuční území ' + (DISTR[extra.jomDistributor] || 'neuvedeno') + ', elektroměr v bytech ' + sk +
        (extra.jomSpolecne ? ', společné prostory ' + kombi(extra.jomSpolecne) : '') + '.');
    }
    if (rows.fve) {
      L.push('FVE' + (rows.fve.name.indexOf('JOM') > -1 ? ' včetně JOM' : '') + ': ' + _cz(r.vykon, 1) + ' kWp' +
        (r.fveOmezeni === 'max' ? ' (horní mez výkonu)' : r.fveOmezeni === 'min' ? ' (spodní mez výkonu)' : '') + ', ' + krokTxt(rows.fve) + '.');
    }
    if (rows.tc)  L.push('Teplo a TUV (tepelné čerpadlo): ' + krokTxt(rows.tc) + '.');
    if (rows.zat) L.push('Okna a dveře: ' + krokTxt(rows.zat) + '.');
    if (plan.vseZname) {
      L.push('Celkem: investice ' + fmtKc(plan.inv.lo, plan.inv.hi) + ', úspora ' + fmtKc(plan.us.lo, plan.us.hi) + ' ročně (' +
        _cz(Math.round(plan.naBytMes.lo)) + ' – ' + _cz(Math.round(plan.naBytMes.hi)) + ' Kč na byt měsíčně)' +
        (plan.nav ? ', návratnost ' + fmtLet(plan.nav.lo, plan.nav.hi) : '') + '.');
    } else {
      L.push('Celkem: investice ' + fmtKc(plan.inv.lo, plan.inv.hi) + '; úspora a návratnost neúplné (nezadané náklady na teplo).');
    }
    if (plan.uver > 0) L.push('Úvěr NZÚ: ' + _cz(Math.round(plan.uver / 1000)) + ' tis. Kč na ' + plan.splatnost + ' let, splátka ' + _cz(Math.round(plan.splatka_mes)) + ' Kč měsíčně' + (plan.uverOmezen ? ' (omezeno stropem na byt)' : '') + '.');
    L.push('Rozpětí výpočtu ±' + Math.round((inp.rozpeti || 0) * 100) + ' %, částky včetně DPH, verze výpočtu ' + (sloupce.verze_vypoctu || '?') + '.');
    var txt = L.join('\n');
    return { inputs: inputs, result: result, summary: txt, sloupce: sloupce };
  }

  return { compute: compute, regulovane: regulovane, jomBilance: jomBilance, exportUlozeni: exportUlozeni, fmtKc: fmtKc, fmtLet: fmtLet, rk: _rk, rl: _rl, kc: _kc, let: _let };
})();
