/* Okno „Nahrát vyúčtování“ v dotazníku JOM: kontakt + soubory (PDF, JPG, PNG) → Netlify funkce upload-vyuctovani.
   Fotky se v prohlížeči zmenší, aby se vešly do limitu požadavku (celkem 4 MB). */
(function () {
  'use strict';
  var modal = document.getElementById('uploadModal');
  var openBtn = document.getElementById('quizUpload');
  if (!modal || !openBtn) return;
  function $(id) { return document.getElementById(id); }

  var MAX_FILES = 3, MAX_TOTAL = 4 * 1024 * 1024, MAX_SIDE = 2200;
  var form = $('uploadForm'), done = $('upDone'), err = $('upError'), list = $('upList'), input = $('upFile');
  var files = [];   // { name, type, blob }
  var lastFocus = null;

  function show(msg) { err.textContent = msg; err.hidden = !msg; }

  function open() {
    lastFocus = document.activeElement;
    form.hidden = false; done.hidden = true; show('');
    modal.hidden = false;
    document.body.classList.add('jq-modal-open');
    $('upName').focus();
  }
  function close() {
    modal.hidden = true;
    document.body.classList.remove('jq-modal-open');
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  openBtn.addEventListener('click', open);
  modal.addEventListener('click', function (e) { if (e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !modal.hidden) close(); });

  // Zmenší fotku (JPG/PNG) na delší stranu max 2200 px a uloží jako JPEG; PDF zůstává beze změny
  function shrink(file) {
    if (!/^image\//.test(file.type)) return Promise.resolve({ name: file.name, type: file.type, blob: file });
    return new Promise(function (resolve) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var k = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
        if (k === 1 && file.size <= 1.5 * 1024 * 1024) { URL.revokeObjectURL(url); resolve({ name: file.name, type: file.type, blob: file }); return; }
        var c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { resolve({ name: file.name.replace(/\.\w+$/, '') + '.jpg', type: 'image/jpeg', blob: b || file }); }, 'image/jpeg', 0.85);
      };
      img.onerror = function () { URL.revokeObjectURL(url); resolve({ name: file.name, type: file.type, blob: file }); };
      img.src = url;
    });
  }

  function size(n) { return n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' kB'; }

  function render() {
    list.innerHTML = '';
    list.hidden = !files.length;
    files.forEach(function (f, i) {
      var li = document.createElement('li');
      li.className = 'jq-files__item';
      var t = document.createElement('span'); t.className = 'jq-files__name'; t.textContent = f.name;
      var s = document.createElement('span'); s.className = 'jq-files__size'; s.textContent = size(f.blob.size);
      var b = document.createElement('button'); b.type = 'button'; b.className = 'jq-files__del';
      b.setAttribute('aria-label', 'Odebrat soubor ' + f.name);
      b.innerHTML = '<span class="ms-icon" aria-hidden="true">close</span>';
      b.addEventListener('click', function () { files.splice(i, 1); render(); show(''); });
      li.appendChild(t); li.appendChild(s); li.appendChild(b); list.appendChild(li);
    });
  }

  $('upPick').addEventListener('click', function () { input.click(); });
  input.addEventListener('change', function () {
    var picked = Array.prototype.slice.call(input.files);
    input.value = '';
    show('');
    var ok = picked.filter(function (f) { return /^(application\/pdf|image\/(jpeg|png))$/.test(f.type) || /\.(pdf|jpe?g|png)$/i.test(f.name); });
    if (ok.length < picked.length) show('Povolené jsou soubory PDF, JPG a PNG.');
    Promise.all(ok.map(shrink)).then(function (res) {
      res.forEach(function (r) { if (files.length < MAX_FILES) files.push(r); else show('Nahrát lze nejvýše ' + MAX_FILES + ' soubory.'); });
      render();
    });
  });

  function toBase64(blob) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result).split(',')[1] || ''); };
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
  }

  // Co uživatel stihl vyplnit v dotazníku (přiloží se k vyúčtování)
  function quizInputs() {
    var v = function (id) { var e = $(id); return e && e.value ? e.value : null; };
    var o = { pocet_bytu: v('quizApts'), distributor: v('quizDistributor'), elektromer_bytu: v('quizPhase'), jistic_bytu: v('quizBreaker'), spotreba: v('quizUse') === 'vlastni' ? v('quizUseCustom') : v('quizUse'), elektromer_spolecne: v('quizCPhase'), jistic_spolecne: v('quizCBreaker') };
    return o;
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    show('');
    var name = $('upName').value.trim(), email = $('upEmail').value.trim(), phone = $('upPhone').value.trim();
    if (!name || !email || !phone) { show('Vyplňte jméno, e-mail a telefon.'); return; }
    if (!$('upEmail').checkValidity()) { show('Zadejte platný e-mail.'); return; }
    if (!/^(\+\d{3})?\d{9}$/.test(phone.replace(/\s/g, ''))) { show('Zadejte telefon o 9 číslicích, případně s předvolbou, např. +420 777 123 456.'); return; }
    if (!files.length) { show('Přiložte alespoň jeden soubor.'); return; }
    var total = files.reduce(function (s, f) { return s + f.blob.size; }, 0);
    if (total > MAX_TOTAL) { show('Soubory jsou dohromady větší než 4 MB. Odeberte některý nebo použijte menší.'); return; }
    if (!$('upConsent').checked) { show('Je potřeba souhlas se zpracováním osobních údajů.'); return; }

    var btn = form.querySelector('button[type="submit"]');
    btn.disabled = true; btn.setAttribute('aria-busy', 'true');
    var hp = form.querySelector('input[name="website"]');
    Promise.all(files.map(function (f) { return toBase64(f.blob).then(function (d) { return { name: f.name, data: d }; }); }))
      .then(function (enc) {
        return fetch('/.netlify/functions/upload-vyuctovani', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: name, email: email, phone: phone, files: enc, vstupy: quizInputs(),
            consent: true, consent_text: $('upConsentText').textContent.trim(),
            page_url: location.href, website: hp ? hp.value : ''
          })
        });
      })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (b) {
          if (res.ok && b.ok) return;
          throw new Error(res.status === 400 && b.error ? b.error : 'Vyúčtování se nepodařilo odeslat. Zkuste to prosím znovu, případně nám napište na info@energohub.cz.');
        });
      })
      .then(function () {
        files = []; render(); form.reset();
        form.hidden = true; done.hidden = false;
        var t = $('upDoneTitle'); if (t) t.focus();
      })
      .catch(function (er) { show(er.message || 'Vyúčtování se nepodařilo odeslat.'); })
      .then(function () { btn.disabled = false; btn.removeAttribute('aria-busy'); });
  });
})();
