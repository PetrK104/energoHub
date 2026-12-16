/* Dotazník JOM: vzhledová vrstva (posuvník a dlaždice) nad původními poli.
   Hodnoty zůstávají v původních prvcích (#quizApts, selecty), logika v jom-quiz.js se nemění. */
(function () {
  'use strict';
  var root = document.getElementById('dotaznik');
  if (!root) return;
  function $(id) { return document.getElementById(id); }

  // Počet bytů: posuvník + číselné pole (stejně jako ve FVE kalkulačce)
  var num = $('quizApts');
  if (num && !num.hasAttribute('data-no-slider')) {
    var min = parseInt(num.min, 10) || 4, max = parseInt(num.max, 10) || 120;
    var row = document.createElement('div');
    row.className = 'jq-slider-row';
    var sl = document.createElement('input');
    sl.type = 'range'; sl.className = 'jq-slider'; sl.min = min; sl.max = max; sl.step = 1; sl.value = 12;
    sl.setAttribute('aria-label', 'Počet bytů v domě (posuvník)');
    num.parentNode.insertBefore(row, num);
    row.appendChild(sl); row.appendChild(num);
    num.classList.add('jq-slider-num'); num.setAttribute('data-no-clear', ''); num.removeAttribute('placeholder');
    var paint = function () {
      var v = parseInt(sl.value, 10);
      sl.style.setProperty('--jq-fill', ((v - min) / (max - min) * 100) + '%');
    };
    var fromNum = function () {
      var v = parseInt(num.value, 10);
      if (v >= min && v <= max) sl.value = v;
      sl.classList.toggle('is-empty', !(v >= min && v <= max));
      paint();
    };
    sl.addEventListener('input', function () {
      num.value = sl.value; paint(); sl.classList.remove('is-empty');
      num.dispatchEvent(new Event('input', { bubbles: true }));
    });
    num.addEventListener('input', fromNum);
    if (!num.value) { num.value = 12; num.dispatchEvent(new Event('input', { bubbles: true })); }
    fromNum();
  }

  // Dlaždice místo rozbalovacích seznamů (select zůstává jako zdroj hodnoty)
  function tiles(selId) {
    var sel = $(selId);
    if (!sel) return;
    sel.classList.add('jq-sr');
    var seg = document.createElement('div');
    seg.className = 'jq-seg';
    seg.setAttribute('role', 'radiogroup');
    var lab = sel.id && root.querySelector('label[for="' + sel.id + '"]');
    if (lab) { if (!lab.id) lab.id = selId + 'Lab'; seg.setAttribute('aria-labelledby', lab.id); }
    sel.parentNode.insertBefore(seg, sel.nextSibling);
    sel.setAttribute('tabindex', '-1');
    function build() {
      seg.innerHTML = '';
      var opts = Array.prototype.filter.call(sel.options, function (o) { return o.value !== ''; });
      seg.classList.toggle('is-disabled', sel.disabled);
      if (!opts.length) {
        var hint = document.createElement('span');
        hint.className = 'jq-seg__hint';
        hint.textContent = 'Nejdřív vyberte elektroměr';
        seg.appendChild(hint);
        return;
      }
      opts.forEach(function (o) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'jq-seg__opt';
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', sel.value === o.value ? 'true' : 'false');
        if (sel.value === o.value) b.classList.add('is-on');
        b.textContent = o.textContent;
        b.addEventListener('click', function () {
          sel.value = o.value;
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          Array.prototype.forEach.call(seg.children, function (c) {
            var on = c === b; c.classList.toggle('is-on', on); c.setAttribute('aria-checked', on ? 'true' : 'false');
          });
        });
        seg.appendChild(b);
      });
    }
    new MutationObserver(build).observe(sel, { childList: true, attributes: true, attributeFilter: ['disabled'] });
    build();
  }
  ['quizPhase', 'quizBreaker', 'quizCPhase'].forEach(tiles);

  // Průměrná spotřeba: dropdown, „vlastní hodnota“ se zapíná přepínačem a nahradí dropdown jedním polem
  var use = $('quizUse'), sw = $('quizUseSwitch'), custom = $('quizUseCustom');
  if (use && sw && custom) {
    var own = Array.prototype.filter.call(use.options, function (o) { return o.value === 'vlastni'; })[0];
    // Mobilní prohlížeče ignorují option.hidden, proto se možnost z dropdownu úplně odebere a vrací se jen při zapnutém přepínači
    if (own && own.parentNode) own.parentNode.removeChild(own);
    var prev = '';
    var apply = function () {
      if (sw.checked) {
        if (use.value !== 'vlastni') prev = use.value;
        if (own && !own.parentNode) use.appendChild(own);
        use.value = 'vlastni';
      } else if (use.value === 'vlastni') {
        use.value = prev;
        if (own && own.parentNode) own.parentNode.removeChild(own);
      }
      use.dispatchEvent(new Event('change', { bubbles: true }));
      use.hidden = sw.checked;
      use.style.display = sw.checked ? 'none' : '';
      if (sw.checked) custom.focus();
    };
    sw.addEventListener('change', apply);
  }

  // Tlačítko „Ukázat výsledek“ je aktivní až po vyplnění povinných údajů (stejně jako ve FVE kalkulačce)
  var next = root.querySelector('.jom-quiz__btn-next');
  if (next) {
    var val = function (id) { var e = $(id); return e ? e.value : ''; };
    var check = function () {
      var miss = [];
      var n = parseInt(val('quizApts'), 10);
      var okApts = n >= KALK.BYTY_MIN && n <= KALK.BYTY_MAX;
      if (!val('quizDistributor')) miss.push('distribuční území');
      if (!okApts) miss.push('počet bytů');
      var kwh = parseInt(val('quizUseCustom'), 10);
      if (!val('quizUse') || (val('quizUse') === 'vlastni' && !(kwh >= 500 && kwh <= 30000))) miss.push('spotřebu na byt');
      if (!val('quizPhase')) miss.push('elektroměr v bytech');
      if (!val('quizBreaker')) miss.push('jistič bytů');
      var sum = 0, badRow = false;
      root.querySelectorAll('.jom-quiz__exc-row input').forEach(function (i) { var p = parseInt(i.value, 10) || 0; if (p < 1) badRow = true; sum += p; });
      if (badRow || (okApts && sum > n)) miss.push('počet bytů ve skupinách s jiným elektroměrem');
      var det = $('quizDetail');
      if (det && !det.hidden && (val('quizCPhase') || val('quizCBreaker')) && !(val('quizCPhase') && val('quizCBreaker'))) miss.push('elektroměr a jistič společných prostor');
      var ready = !miss.length;
      next.disabled = !ready;
      next.setAttribute('aria-disabled', ready ? 'false' : 'true');
    };
    root.addEventListener('input', check);
    root.addEventListener('change', check);
    root.addEventListener('click', function () { setTimeout(check, 0); });
    new MutationObserver(check).observe($('quizExcRows') || root, { childList: true, subtree: true });
    check();
  }
})();
