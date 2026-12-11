/* Ceny pro kalkulačky a dotazníky. Všechny ceny jsou v Kč bez DPH.
   JEDINÉ místo, kde se ceny mění. Hodnota null = cena zatím není ověřená:
   výstup, který by ji potřeboval, se nezobrazí (nic se nedomýšlí). */
var KALK_CENY = {
  platnost: 'od 1. 1. 2027',
  zdroj: 'Regulované ceny dle cenových výměrů ERÚ č. 11/2026 (ERV 13/2026, celostátní položky) a č. 12/2026 (ERV 14/2026, distribuce NN), platné od 1. 1. 2027. Údaje dodal majitel webu z oficiálních dokumentů ERÚ.',

  // Měsíční plat za hlavní jistič před elektroměrem (Kč/měsíc bez DPH) podle pásma a sazby. Klíče pásem:
  // '1x25' = do 3×10 A a do 1×25 A včetně, '3x16' = nad 3×10 do 3×16 A, '3x20' = nad 3×16 do 3×20 A atd. (horní hranice pásma).
  // kc_na_a: nad 3×160 A se platí za každý 1 A. vt = cena distribuce ve vysokém tarifu (Kč/MWh).
  // D02d = domácnosti a společné části domu (samostatné odběrné místo). C02d = JOM, který dodává elektřinu i do bytů
  // (ERÚ ho nepovažuje za odběr kategorie D): hlavní jistič JOM se počítá v C02d.
  distribuce: {
    cez: {
      nazev: 'ČEZ Distribuce',
      D02d: { jistic: { '1x25': 107, '3x16': 171, '3x20': 213, '3x25': 266, '3x32': 341, '3x40': 427, '3x50': 536, '3x63': 683, '3x80': 889, '3x100': 1156, '3x125': 1543, '3x160': 2217 }, kc_na_a: 13.86, vt: 2179.47 },
      C02d: { jistic: { '1x25': 143, '3x16': 228, '3x20': 285, '3x25': 356, '3x32': 456, '3x40': 571, '3x50': 717, '3x63': 914, '3x80': 1189, '3x100': 1546, '3x125': 2064, '3x160': 2965 }, kc_na_a: 18.53 }
    },
    egd: {
      nazev: 'EG.D',
      D02d: { jistic: { '1x25': 104, '3x16': 167, '3x20': 209, '3x25': 261, '3x32': 334, '3x40': 418, '3x50': 525, '3x63': 669, '3x80': 870, '3x100': 1131, '3x125': 1510, '3x160': 2170 }, kc_na_a: 13.56, vt: 2369.16 },
      C02d: { jistic: { '1x25': 151, '3x16': 241, '3x20': 302, '3x25': 377, '3x32': 483, '3x40': 604, '3x50': 759, '3x63': 967, '3x80': 1258, '3x100': 1636, '3x125': 2184, '3x160': 3138 }, kc_na_a: 19.61 }
    },
    pre: {
      nazev: 'PRE',
      D02d: { jistic: { '1x25': 88, '3x16': 141, '3x20': 176, '3x25': 221, '3x32': 282, '3x40': 353, '3x50': 444, '3x63': 565, '3x80': 735, '3x100': 957, '3x125': 1277, '3x160': 1835 }, kc_na_a: 11.47, vt: 1573.70 },
      C02d: { jistic: { '1x25': 118, '3x16': 188, '3x20': 235, '3x25': 294, '3x32': 376, '3x40': 471, '3x50': 591, '3x63': 753, '3x80': 980, '3x100': 1275, '3x125': 1702, '3x160': 2444 }, kc_na_a: 15.28 }
    }
  },

  // Odhady pro dotazník JOM (Kč za měsíc, bez DPH). NEOVĚŘENO, jen odhad zadaný majitelem webu (listopad 2026):
  // stálá měsíční platba dodavateli elektřiny za odběrné místo (nejlevnější tarify 100 Kč, běžně 120 až 145 Kč),
  // rozúčtování podružných měřidel: pevná část za dům + část za byt (u 12 bytů vychází 70 Kč na byt).
  // Společné odběrné místo domu (jistič 3×16 A, sazba D02d) po zavedení JOM zaniká, počítá se jen v „Dnes“.
  dodavatel_stala_platba: 120,
  rozuctovani_dum:        300,
  rozuctovani_na_byt:      45,
  spolecne_om_jistic:    '3x16',

  // Platby společné pro všechny sazby (cenový výměr ERÚ č. 11/2026, od 1. 1. 2027)
  provoz_nesitove_infrastruktury: 14.88, // Kč / odběrné místo / měsíc
  // POZE: od 1. 1. 2026 hradí stát, odběratelé neplatí (změnový cenový výměr č. 15/2025; i pro rok 2027 0,00 Kč/A a 0,00 Kč/MWh dle č. 11/2026)
  poze_jistic:                      0,   // Kč / A / fáze / měsíc
  poze_spotreba:                    0,   // Kč / MWh
  systemove_sluzby:            121.44,   // Kč / MWh
  dan_z_elektriny:              28.30,   // Kč / MWh

  // Investice do JOM (údaje majitele webu, listopad 2026, jednorázové ceny BEZ DPH; elektroměry jen orientačně).
  // DPH se přičítá ve výpočtu (KALK.jomInvestice): 12 % práce, 21 % zboží a projekt. Bez připojovacího poplatku distributora (630 Kč/A).
  // Celý dům: gateway, projekt, hlavní jistič. Na byt: montáž a podružný elektroměr (jednofázový až třífázový).
  investice: {
    elektromer_1f: 1450, // M-Bus podružný, jednofázový (maloobchodní cena z e-shopu, jen orientačně)
    elektromer_3f: 4300, // M-Bus podružný, třífázový (maloobchodní cena z e-shopu, jen orientačně)
    gateway:       15000,                      // datová brána, celý dům
    montaz_na_byt: { lo: 2500, hi: 4000 },     // montáž na bytovou jednotku
    projekt:       35000,                      // projekt, celý dům
    hlavni_jistic: { lo: 8000, hi: 16000 }     // hlavní jistič JOM, celý dům
  }
};
