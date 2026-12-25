// 0.9.5 (EXTUI-001, рішення власника 16.11.2026): «Сайти ШІ» — опція, типово «Вимкнено».
// «Завжди» → chrome.permissions.request (лише з кліку, як вимагає Chrome); «Вимкнено» → chrome.permissions.remove (дозвіл одразу
// повертається Chrome). Стан читаємо в Chrome, а не в сховищі: єдине джерело правди. Запис у центр сповіщень робить background.js
// (permissions.onAdded/onRemoved). AI-sites: optie, standaard uit; het recht vraagt/geeft de extensie terug aan Chrome.
(() => {
  const UI = globalThis.MR_UI;
  const sel = document.getElementById('ai-sites');
  const stand = document.getElementById('ai-sites-stand');
  if (!UI || !sel || !stand) return;
  const t = UI.t;
  const origins = (chrome.runtime.getManifest().optional_host_permissions || []).slice();
  const toon = async () => {
    let aan = false;
    try { aan = await chrome.permissions.contains({ origins }); } catch { aan = false; }
    sel.value = aan ? 'altijd' : 'uit';
    stand.className = `diag-werkelijk ${aan ? 'ok' : 'fout'}`;
    stand.textContent = aan
      ? t('Дозвіл Chrome надано: агенти можуть виконувати на позначених у приватному слоті сайтах ШІ ті дії, які ви дозволили в матриці «Оглядач і агенти» (з підсвіткою вікна та курсора кольором агента).', 'Chrome-toestemming verleend: agenten mogen op in het privéslot aangevinkte AI-sites de acties uitvoeren die u in de matrix «Browser en agenten» toestond (met vensterrand en aanwijzer in de kleur van de agent).')
      : t('Вимкнено: Chrome ще не надав розширенню доступу до зовнішніх сайтів ШІ.', 'Uit: Chrome heeft de extensie nog geen toegang tot externe AI-sites gegeven.');
  };
  sel.addEventListener('change', () => {
    // Запит МАЄ йти синхронно з жесту користувача, тож без await перед ним. Het verzoek moet rechtstreeks uit de klik komen.
    const p = sel.value === 'altijd' ? chrome.permissions.request({ origins }) : chrome.permissions.remove({ origins });
    sel.setAttribute('aria-busy', 'true');
    Promise.resolve(p).catch(() => false).finally(() => { sel.removeAttribute('aria-busy'); void toon(); });
  });
  void toon().then(() => {
    if (typeof location !== 'undefined' && location.hash === '#ai-sites') {
      try { sel.scrollIntoView({ block: 'center', behavior: 'smooth' }); sel.focus(); } catch {}
    }
  });
})();
