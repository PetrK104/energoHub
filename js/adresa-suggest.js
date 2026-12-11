/* Našeptávač adres (Mapy.cz přes /.netlify/functions/mapy-suggest). Jen pomáhá s vyplněním,
   pole zůstává obyčejné textové a hodnota se odesílá jako dosud. */
(function () {
  var IDS = ['fAdresa', 'quizAddress'];
  var URL = '/.netlify/functions/mapy-suggest?q=';

  function attach(input) {
    var wrap = input.closest('.fve-calc__field,.fve-form__field,.jom-quiz__field') || input.parentNode;
    var list = document.createElement('ul');
    list.className = 'adr-sug';
    list.id = input.id + 'Sug';
    list.setAttribute('role', 'listbox');
    list.hidden = true;
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    input.setAttribute('aria-controls', list.id);
    input.setAttribute('autocomplete', 'off');
    if (getComputedStyle(wrap).position === 'static') wrap.style.position = 'relative';
    wrap.appendChild(list);

    var timer, ctrl, active = -1, items = [];

    function close() { list.hidden = true; input.setAttribute('aria-expanded', 'false'); active = -1; }
    function mark(i) {
      var lis = list.querySelectorAll('[role=option]');
      for (var k = 0; k < lis.length; k++) lis[k].classList.toggle('is-active', k === i);
      active = i;
    }
    function pick(text) {
      input.value = text;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      close();
    }
    function render(arr) {
      items = arr;
      list.innerHTML = '';
      if (!arr.length) { close(); return; }
      arr.forEach(function (it, i) {
        var li = document.createElement('li');
        li.setAttribute('role', 'option');
        li.textContent = it.text;
        li.addEventListener('mousedown', function (e) { e.preventDefault(); pick(it.text); });
        li.addEventListener('mousemove', function () { mark(i); });
        list.appendChild(li);
      });
      var by = document.createElement('li');
      by.className = 'adr-sug__by';
      by.setAttribute('role', 'presentation');
      by.innerHTML = '<a href="https://mapy.com/" target="_blank" rel="noopener">Hledají <img src="https://api.mapy.com/img/api/logo_green.svg" alt="Mapy.com" height="22"></a>';
      by.addEventListener('mousedown', function (e) { e.preventDefault(); });
      list.appendChild(by);
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      active = -1;
    }
    function fetchSug(q) {
      if (ctrl) ctrl.abort();
      ctrl = new AbortController();
      fetch(URL + encodeURIComponent(q), { signal: ctrl.signal })
        .then(function (r) { return r.ok ? r.json() : { items: [] }; })
        .then(function (d) {
          if (input.value.trim() === q) render(d.items || []);
        })
        .catch(function () {});
    }

    input.addEventListener('input', function () {
      clearTimeout(timer);
      var q = input.value.trim();
      if (q.length < 3) { close(); return; }
      timer = setTimeout(function () { fetchSug(q); }, 250);
    });
    input.addEventListener('keydown', function (e) {
      if (list.hidden) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); mark((active + 1) % items.length); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); mark((active - 1 + items.length) % items.length); }
      else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); pick(items[active].text); }
      else if (e.key === 'Escape') { close(); }
    });
    input.addEventListener('blur', function () { setTimeout(close, 120); });
  }

  function init() {
    IDS.forEach(function (id) { var el = document.getElementById(id); if (el) attach(el); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
