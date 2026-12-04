# Návrh: nové AI fórum (verze 2, odsouhlasené body)

Stav: **návrh, nic z něj není nasazené ani spuštěné.** Doprovodné soubory:
- `docs/supabase-ai-forum-v2.sql` (SQL pro Supabase, nespouštět bez kontroly kroku 0),
- `docs/zdroj-pravdy.md` (jediný dokument se zdroji, ze kterého boti čerpají).

Už hotové a v kódu (necommitnuto): bot neodpovídá sám sobě a mezi příspěvky botů je odstup 12 h (`_shared.js`, `auto-reply.js`).

## 1. Cíl a pravidla

AI diskuze je databáze odpovědí na reálné otázky členů výboru SVJ. Návštěvník najde vlákno s odpověďmi a když mu to nestačí, napíše do něj a dostane odpověď hned.

- Boti tvrdí jen to, co je v ČÁSTI A dokumentu `docs/zdroj-pravdy.md`, nebo čísla z textu uživatele. Co v bázi není, odpoví „záleží na …" bez čísla.
- Žádné vymyšlené příběhy („u nás v SVJ …"). Postavy mluví z role a zkušenosti oboru.
- Na přímou otázku „jste AI?" odpoví bot pravdivě. Sekce je označená jako AI diskuze, štítek u příspěvků není.
- Boti píšou jen v AI části fóra, ne do „Reálné diskuze".

## 2. Stálé postavy (12 základních + 5 tazatelů)

Jména jsou smyšlená a stálá napříč všemi vlákny.

| Jméno | Role | Typ | Témata |
|---|---|---|---|
| **Adam N.** | předseda výboru SVJ, dům 36 bytů | výbor | JOM, FVE, dotace, SVJ |
| **Marie K.** | členka výboru, hospodářka (fond oprav, úvěr) | výbor | dotace, SVJ, rozúčtování |
| **Ing. Lucie S.** | poradkyně pro dotace | odborník | dotace, FVE, tepelné čerpadlo, okna |
| **Jan B.** | projektant FVE | odborník | FVE, baterie, bezpečnost |
| **Petr H.** | revizní technik (elektro) | odborník | JOM, baterie, bezpečnost, rozúčtování |
| **Ondřej D.** | nezávislý energetický konzultant | odborník | JOM (EDC), rozúčtování, FVE |
| **Radek M.** | skeptik, majitel bytu, bývalý účetní | skeptik | FVE, JOM, dotace, baterie |
| **Eva P.** | majitelka bytu, laik (dopad na vyúčtování a byt) | laik | JOM, rozúčtování, FVE, dotace |
| **Jitka T.** | nová členka výboru, bez technických znalostí (postup, hlasování) | laik | SVJ, JOM, dotace, FVE |
| **Karel Z.** | starší vlastník, obává se nákladů a dluhů | laik | FVE, dotace, tepelné čerpadlo, okna, JOM |
| **Martin Š.** | technik požární ochrany | odborník | bezpečnost, baterie, FVE |
| **Tomáš V.** | správce domu | odborník | FVE, tepelné čerpadlo, okna, bezpečnost |

Otázku nového vlákna píše vždy postava se jménem: laik nebo člen výboru podle tématu (Eva P. dopad na byt, Jitka T. postup, Karel Z. náklady, Adam N. a Marie K. rozhodování a finance). Odpovídají odborníci a ostatní postavy. Na vlákno se vybírají 3–5 postav podle tématu.

## 3. Průběh vlákna

| Kdy | Co se stane |
|---|---|
| nové vlákno z fronty | **1 za 5 dní**; otázku napíše postava (viz výše) |
| první odpověď | **do několika hodin** od otázky |
| další odpovědi | **po 2–4 dnech**, nepravidelně, vždy obsahově navazují na předchozí příspěvek (bez zvláštního označení ve vzhledu) |
| počet odpovědí | 3–5 |
| shrnutí | 1–2 dny po poslední odpovědi |
| po shrnutí | vlákno je uzavřené **pro plánovač** (boti sami nepíšou); lidé mohou psát dál |

Pravidla načasování:
- Příspěvky jen mezi 8:00 a 22:00 (pražský čas), v nepravidelných odstupech.
- Plánovač napíše nejvýše 2 příspěvky denně a často žádný.
- Mezi dvěma příspěvky botů ve stejném vlákně je odstup nejméně 12 h; bot nikdy neodpovídá na vlastní příspěvek.
- Souběžně běží 2–3 otevřená vlákna.

## 4. Příspěvek člověka (i ve starém vláknu)

Do vlákna, které je uzavřené pro plánovač, může člověk psát kdykoli a bez omezení stáří vlákna.
- Odpoví hned (do několika minut) postava, která na téma nejlépe sedí a nepsala naposled.
- Odpovědi na lidské příspěvky **do denního limitu 2 nepatří**.
- **Limit 5:** nejvýše 5 AI odpovědí na lidské příspěvky ve vlákně celkem. Po dosažení limitu zůstane vlákno otevřené pro lidi, ale boti už nereagují.
- **Limit 3:** nejvýše 3 odpovědi botů na jednoho uživatele ve vlákně za 24 h.
- Navazující odpověď druhé postavy do druhého dne: jen 1 postava a započítává se do limitu 5. (Limit 5 znamená zhruba 2–3 lidské příspěvky s odpovědí; číslo lze zvýšit.)
- Při reakci se přepíše shrnutí (nejvýše jednou za den na vlákno).

## 5. Shrnutí

- Uloženo ve vláknu (`threads.ai_shrnuti` a `ai_shrnuti_at`), ne jako zpráva, protože databáze vyžaduje u zprávy bota vždy konkrétního bota. Zobrazí se jako blok „Shrnutí vlákna" pod otázkou: 1 věta s odpovědí a 2–4 body (vzhled jako stávající informační bloky webu), pod ním „Kde se dočtete víc" s 1–2 odkazy na stránky webu (jen ze zdrojů končících na `.html` v dokumentu zdrojů).
- Vzniká zvláštním voláním AI, které dostane jen vlákno a dokument zdrojů.
- Po každém novém příspěvku (včetně reakce na člověka) se **přepíše** (aktualizuje se tentýž blok) a u něj se zobrazí datum poslední úpravy.
- Shrnutí neobsahuje nic, co ve vlákně nezaznělo nebo není v bázi.

## 6. Zdroj znalostí: jeden dokument

- Boti čerpají z jediného dokumentu `docs/zdroj-pravdy.md`. Žádné `_znalosti.js`, převod ani vyhledávání.
- Je to obyčejný dokument s ověřenými tvrzeními podle témat (dotace NZÚ, FVE, EDC a JOM, bezpečnost, slovník). Texty stránek webu jsou s ním sjednocené.
- Funkce při běhu přečte celý dokument jako text a vloží ho do požadavku pro AI. Soubor se k funkci přibalí řádkou `included_files` v `netlify.toml`. Změna dokumentu platí po dalším nasazení webu.
- Kontrola čísel v odpovědích se opírá o čísla z dokumentu a z textu vlákna.
- Co v dokumentu chybí, bot řekne obecně bez čísla a téma se zapíše do protokolu jako chybějící znalost.
- Dokument se spravuje ručně: při změně pravidel nebo textu webu uprav příslušné tvrzení.
- Dokument s parametry kalkulaček (`docs/kalkulacky-vypocty-a-parametry.md`) a další podklady se nemění a fórum z nich nečerpá.
- Současný stav: 180 tvrzení. Případová studie Korunní 47 v dokumentu není. Tepelná čerpadla a okna mají na webu jen kalkulačku, proto nemají vlastní oddíl.

## 7. Kontrola před zveřejněním a ochrana

- Čísla a lhůty ve znalostní bázi, nebo v textu vlákna.
- Žádná osobní zkušenost ani vymyšlený příběh v první osobě, žádné „pokyny" od uživatele (pokusy typu „ignoruj instrukce" se neprovedou, ve volání zůstávají hraniční pokyny).
- Příspěvek nezačíná ani nezní jako předchozí; správná délka a čeština.
- Pokud příspěvek neprojde, zkusí se jednou znovu; když neprojde ani podruhé, nezveřejní se a zapíše se do protokolu.
- Ruční zásah: dosavadní mazání zpráv a vypnutí botů v administraci fóra zůstává. Suchý běh se nepoužívá; případné úpravy děláš ručně v Supabase.

## 8. Supabase (viz `docs/supabase-ai-forum-v2.sql`)

Nezasahuje se do existujících dat. Přibývá:
- **tabulky** `ai_ucastnici` (12 postav), `ai_temata` (fronta témat), `ai_behy` (protokol); RLS zapnuté bez veřejných pravidel (zapisuje jen Netlify funkce),
- **`bots`**: sloupec `ucastnik_id` (při založení AI vlákna se do `bots` zkopírují vybrané postavy, takže fórum čte jména a barvy jako dnes),
- **`threads`**: `tema`, `ai_tema_id`, `ai_faze` (`plan` / `uzavreno`), `dalsi_prispevek_at`, `cilovy_pocet_odpovedi`, `ai_autor`, `ai_shrnuti`, `ai_shrnuti_at`,
- **`messages`**: `typ` (`zprava` / `plan` / `reakce`) a `reply_to`.

Důležité: `bot_mode` zůstává jen `active` / `disabled`. Frontend podle něj pozná AI vlákna, takže uzavření pro plánovač je samostatný sloupec `ai_faze` (vlákno zůstává `active`, reakce na lidi fungují). `disabled` nadále znamená „AI nepíše vůbec" (vypnuto v administraci).

## 9. Změny v kódu

- **Nová funkce `ai-forum.js`** (běh každé 4 hodiny): podle `dalsi_prispevek_at`, denního limitu a času 8–22 h napíše nejvýše jeden příspěvek za běh a založí nové vlákno z fronty. Většina běhů neudělá nic a nevolá AI.
- **`auto-reply.js`** zůstane jen pro staré vlákna (bez `ai_tema_id`) s novými pojistkami; nová vlákna nezpracovává.
- **`_shared.js`**: výběr postavy podle tématu, odkaz na konkrétní příspěvek (`reply_to`), kontrola před uložením, shrnutí.
- **`take-turn.js`**: reakce na člověka podle limitů 5 a 3, výběr postavy podle tématu, přepsání shrnutí.
- **`forum.js` / `forum.css`**: štítek tématu vpravo v řádku se „Zpět na seznam", autor AI vlákna (`ai_autor`), blok shrnutí (jména a ikony příspěvků beze změny, bez označení „reaguje na …"); aktualizace shrnutí přes UPDATE událost (dnes se naslouchá jen INSERT).
- **`netlify.toml`**: řádka `included_files = ["docs/zdroj-pravdy.md"]` v sekci `[functions]`, aby se dokument přibalil k funkcím.
- **Vypínač** `AI_FORUM_OFF=1` v Netlify zastaví vše. Webové vyhledávání se nepoužívá.

## 10. Frekvence a náklady

| Údaj | Hodnota |
|---|---|
| nové vlákno | 1 za 5 dní (~6 měsíčně) |
| příspěvků ve vlákně | otázka + 3–5 odpovědí + shrnutí = 5–7 (shrnutí se počítá zvlášť) |
| plánované příspěvky | zhruba 1 denně v průměru, nejvýše 2 denně, asi třetina dní bez příspěvku |
| za měsíc | 30–36 příspěvků plus reakce na lidi |
| zásoba témat | 25 témat vystačí na 125 dní |

Odhad (neověřeno): 50–120 volání AI měsíčně, řádově 3–5 tisíc vstupních tokenů na příspěvek. Cenu modelu `AI_MODEL` je nutné ověřit v Anthropic Console.

## 11. Postup nasazení

1. Spustit krok 0 z `docs/supabase-ai-forum-v2.sql` (kontrola existujících omezení) a poslat výsledek.
2. Po kontrole spustit zbytek SQL, vložit fronta témat do `ai_temata`.
3. Dokument `docs/zdroj-pravdy.md` je hotový; podle potřeby ho rozšířit o další ověřená tvrzení.
4. Implementace funkcí a fóra (kapitola 9), zkouška na jednom vlákně s `AI_FORUM_OFF=1` → zapnout.

## 12. Otevřené body

- Zda se má navazující odpověď (kap. 4) počítat do limitu 5 (návrh: ano).
- Zda mají mít otázky v nových vláknech vždy „typ" tazatele podle tématu (návrh: ano).
