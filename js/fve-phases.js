(function () {
  const phases = document.querySelectorAll('#fvePhases .fve-phase');

  var acc = document.getElementById('fvePhases');
  var fitTimer = null;

  // Volitelné (data-autoheight): výška akordeonu se přizpůsobí délce textu rozbalené karty,
  // aby šipky pro přechod mezi fázemi nezasahovaly do textu.
  function fit() {
    if (!acc || !acc.hasAttribute('data-autoheight')) return;
    acc.style.height = '';
    var active = acc.querySelector('.fve-phase.is-active');
    if (!active) return;
    var nav = active.querySelector('.fve-phase__nav');
    var list = active.querySelector('.fve-phase__elist');
    var box = active.querySelector('.fve-phase__expanded');
    if (!nav || !list || !box || getComputedStyle(nav).position !== 'absolute') return;
    var lastItem = list.lastElementChild || list; // seznam se roztahuje na celou výšku, proto se měří poslední položka
    var need = Math.ceil(lastItem.getBoundingClientRect().bottom - box.getBoundingClientRect().top +
      24 + nav.offsetHeight + parseFloat(getComputedStyle(nav).bottom));
    if (need > acc.offsetHeight) acc.style.height = need + 'px';
  }

  function scheduleFit() {
    clearTimeout(fitTimer);
    fitTimer = setTimeout(fit, 620); // až po dokončení animace šířky karty
  }

  function activate(index) {
    phases.forEach(function (p, i) {
      p.classList.toggle('is-active', i === index);
    });
    scheduleFit();
  }

  phases.forEach(function (phase, i) {
    // klik na zabalenou kartu ji rozbalí
    phase.addEventListener('click', function () {
      if (!phase.classList.contains('is-active')) activate(i);
    });

    // šipky v těle karty
    phase.querySelectorAll('.fve-phase__btn').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (btn.classList.contains('fve-phase__btn--next')) {
          activate(i + 1);
        } else {
          activate(i - 1);
        }
      });
    });
  });
  if (acc) {
    // přesné měření až po dokončení animace šířky karty
    acc.addEventListener('transitionend', function (e) {
      if (e.propertyName === 'flex-grow') fit();
    });
  }
  window.addEventListener('resize', scheduleFit);
  window.addEventListener('load', scheduleFit);
})();
