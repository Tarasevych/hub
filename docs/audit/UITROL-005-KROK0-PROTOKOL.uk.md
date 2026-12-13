# Крок 0 (`UITROL-005`): протокол перевірки аудиторського звіту `А1–В4` на чистому дереві `d57c5c77`

- **Базова фіксація змін:** `d57c5c77a22826cfef1e0ba4aacca3a7edce355a` (`20261210-071000`)
- **Гілка задачі:** `fix/uitrol-005-20261210-090000`
- **Мета Кроку 0:** перевірити кожен із 18 пунктів звіту (`А1–А8`, `Б1–Б6`, `В1–В4`) за актуальним кодом у робочому дереві `T:\mijn-ruimte\ontwikkeling\uitrol-005`, підтвердити або спростувати твердження звіту дослівною цитатою коду до початку будь-яких виправлень.

---

## Група А — Кореневий контур (`deploy/`) і синхронізація з БД (`backend/`)

### А1 — `підтверджено`
- **Файл і рядки:** `backend/uitrol-goedkeuring.ts:894-908`, `backend/uitrol-goedkeuring.ts:955-975`
- **Цитата коду:**
  ```ts
  // backend/uitrol-goedkeuring.ts:894-895
  const { rows } = await sys().query(`UPDATE app.uitrol_voorstellen SET status = $2, uitkomst_code = $3, uitkomst = COALESCE(uitkomst, '{}'::jsonb) || $4::jsonb, bijgewerkt_op = now()
    WHERE versie = $1 AND status = 'goedgekeurd' RETURNING id, versie`, ...);
  // ...
  // backend/uitrol-goedkeuring.ts:908
  await rootUitkomstenOpnemen();
  // backend/uitrol-goedkeuring.ts:956
  const { rows: open } = await sys().query(`SELECT id, versie, beslist_op, beslist_door FROM app.uitrol_voorstellen WHERE status = 'goedgekeurd'`);
  ```
- **Висновок:** `synchroniseer()` переводить пропозицію зі `'goedgekeurd'` раніше, ніж запускається `rootUitkomstenOpnemen()`, через що `open` порожній, `meldGeinstalleerd` / `meldMislukt` не викликаються, а поля `st.reden` і `st.context` губляться.

### А2 — `підтверджено`
- **Файл і рядки:** `backend/uitrol-goedkeuring.ts:890-895` (проти `717-750`)
- **Цитата коду:**
  ```ts
  const st = JSON.parse(await readFile(path.join(statusDir(), 'status.json'), 'utf8')) as Record<string, string>;
  if (st && st.methode === 'passkey' && VERSIE.test(String(st.versie || ''))) {
    const nieuw = st.staat === 'klaar' ? 'geinstalleerd' : st.staat === 'geweigerd' ? 'geweigerd' : st.staat === 'mislukt' ? 'mislukt' : '';
    if (nieuw) {
      const { rows } = await sys().query(`UPDATE app.uitrol_voorstellen SET status = $2 ... WHERE versie = $1 AND status = 'goedgekeurd' ...`, ...);
  ```
- **Висновок:** перевірки `Date.parse(st.tijd) >= beslist_op` немає. При повторному схваленні тієї самої версії (`voorstelHervat`) застарілий `status.json` миттєво переводить нову пропозицію у `'mislukt'`.

### А3 — `підтверджено`
- **Файли й рядки:** `deploy/installeer-app.sh:1328, 1015, 1113`; `deploy/uitrol/mijn-ruimte-uitrol.sh:207-222, 856`; `backend/uitrol-runs.ts:32, 64, 79`; `shared/terminal-tags.ts:29`; `src/uitrol/conveyor-stand.ts:26-38`
- **Цитата коду:**
  ```bash
  # deploy/installeer-app.sh:1328 (після stap installeren bezig 42 у mijn-ruimte-uitrol.sh:856)
  voortgang geheimen 5 "ontbrekende geheimen aanmaken"
  # deploy/installeer-app.sh:1015, 1113
  voortgang nabewaken 98 "40s bewaken dat het proces niet crasht"
  voortgang rook 97 "rendercontrole (echte browser op wegwerp-kopie van het schema)"
  ```
  ```ts
  // backend/uitrol-runs.ts:64
  if (st) return ({ kopie: 'bron', npm: 'bouwen', bouwen: 'bouwen', backup: 'backup', migraties: 'migraties', activeren: 'actief', gezondheid: 'actief', nabewaken: 'actief', rook: 'actief' } as Record<string, Sub>)[st[1]] || '';
  // shared/terminal-tags.ts:29
  const STAP_TAGS: Partial<Record<string, TagId>> = { proef: 'proef', kopie: 'kopie', npm: 'npm', bouwen: 'bouwen', pgversie: 'pgversie', backup: 'backup', migraties: 'migraties', activeren: 'activeren', gezondheid: 'gezondheid', nabewaken: 'nabewaken', gestopt: 'stop' };
  ```
- **Висновок:** 6 неузгоджених парсерів кроків/відсотків; дві регресії (`42% → 5%` і `98% → 97%`); `geheimen`, `rook`, `proef`, `pgversie` губляться в окремих шарах.

### А4 — `підтверджено`
- **Файл і рядки:** `backend/uitrol-runs.ts:566-577`
- **Цитата коду:**
  ```ts
  export async function liveStand(runId: unknown, na: unknown) {
    await runsSynchroniseren();
    let id = String(runId || '');
    if (!id) {
      const bezig = (await sys().query(`SELECT id FROM app.uitrol_runs WHERE staat = 'bezig' ORDER BY gestart_op DESC LIMIT 1`)).rows[0];
      id = bezig ? String(bezig.id) : String((await sys().query('SELECT id FROM app.uitrol_runs ORDER BY gestart_op DESC LIMIT 1')).rows[0]?.id || '');
    }
  ```
- **Висновок:** `/live` не викликає фіналізацію пропозицій (`rootUitkomstenOpnemen`), а поки root не записав перший рядок у `stappen.jsonl`, повертає старий завершений run.

### А5 — `підтверджено`
- **Файли й рядки:** `backend/uitrol-goedkeuring.ts:1558-1563, 1614-1636`; `backend/uitrol-github-ontvangen.ts:1645-1658`
- **Цитата коду:**
  ```ts
  // backend/uitrol-goedkeuring.ts:1558-1561
  `SELECT id, repo, tag, versie, asset_bytes, status, samenvatting_uk, samenvatting_nl, bijgewerkt_op
     FROM app.uitrol_github_ontvangen
    WHERE user_id = $1 AND status = 'ontvangen' AND bijgewerkt_op > now() - interval '30 minutes'`
  // backend/uitrol-github-ontvangen.ts:1645-1648
  if (matchedInst.webhook_auto_ophalen !== true) {
    await sys().query(`INSERT INTO app.uitrol_github_ontvangen (..., status, ...) VALUES (..., 'ontvangen', ...)`);
  ```
- **Висновок:** вебхук із вимкненим автозавантаженням або обірване рестартом завантаження залишає рядок зі `status = 'ontvangen'` на 30 хвилин як активне `githubBezig`.

### А6 — `підтверджено`
- **Файли й рядки:** `backend/uitrol-bron.ts:150-204, 254-268`; `backend/uitgave-info.ts:28-46`
- **Цитата коду:**
  ```ts
  // backend/uitrol-bron.ts:154-156, 182, 202, 256
  const basis = laatsteKlaar || laatste;
  return { ...uit, versie: String(basis.versie || ''), staat: bezig ? 'bezig' : String(laatste.staat), ... };
  // bronReleasemap / bronVersie:
  staat: 'klaar',
  // afwijkingenVan:
  const nietKlaar = b.staat && b.staat !== 'klaar';
  ```
- **Висновок:** між `activeren (90%)` і завершенням `rook` (`staat = 'bezig'`) `bronRuns` тримає стару `versie`, тоді як `bronReleasemap` і `bronVersie` мають `staat: 'klaar'` і нову `versie`, породжуючи хибні `ernst: 'error'`. Також `achtergrondStand()` використовує лише `releaseInfo().versie`.

### А7 — `частково`
- **Файли й рядки:** `deploy/installeer-app.sh:1240, 1265, 1350, 1456-1482`; `deploy/uitrol/mijn-ruimte-nazorg.sh:55, 74, 103-107`
- **Підтверджено:**
  1. `terugdraaien()` (`installeer-app.sh:1456-1482`) не оновлює `/var/lib/mijn-ruimte-uitrol/laatste-versie` і `laatste-commit`, що створює клінч `BASIS_VEROUDERD` (`mijn-ruimte-uitrol.sh:516`) проти `BASIS_COMMIT_VERSCHILT` (`uitrol-voorcontrole.ts:288`).
  2. `installeer-app.sh:1350` чистить лише `nazorg` і `nazorg-fouten`, не видаляючи `nazorg-rook` (`mijn-ruimte-nazorg.sh:55`).
  3. `mijn-ruimte-nazorg.sh:74, 103-106` записує `basename($release)` у `tag` замість `UITROL-VERSIE` і бере `flock` на сам файл `gebeurtenissen.jsonl` замість `.gebeurtenissen.lock`.
  4. У `activeren()` (`installeer-app.sh:1240, 1265`) при негайному відкаті `VORIGE_BESTAND` залишається перезаписаним на `$vorige`.
- **Спростована піддеталь:** твердження, що `noteer_ssh` пропускає `nazorg`, невірне — `installeer-app.sh:286, 362, 1475` виконує `noteer_ssh SSH_TERUG` і оновлює `status.json` для `opdracht|nazorg|besluit`.

### А8 — `частково`
- **Файли й рядки:** `server/start.ts:1112-1165`; `deploy/gitops/gitops-ophalen.sh:401`; `deploy/opdracht/mijn-ruimte-opdracht.sh:196-225`; `deploy/uitrol/mijn-ruimte-uitrol.sh:327-367`; `backend/uitrol-goedkeuring.ts:410, 528-531, 942-947, 1085`; `backend/uitrol-github-ontvangen.ts:1341-1344`; `backend/server-beheer.ts:90`
- **Підтверджено:**
  1. `server/start.ts` не має фонового таймера для `synchroniseer()`/`runsSynchroniseren()`.
  2. `gitops-ophalen.sh:401` викликає `flock -w 2700 "$INSTALLEER_LOCK" true` і не бере `mijn-ruimte-uitrol.lock`, як і `mijn-ruimte-opdracht.sh:217`.
  3. `afsluiten()` у `mijn-ruimte-uitrol.sh:327-367` залишає пакет у `goedkeur-inbox` при збої до рядка `409`/`854` і нічого не записує при падінні до `RUN=...` (`line 378`).
  4. `goedkeuren()` (`uitrol-goedkeuring.ts:1085`) не прибирає старий `stop.json` перед записом `aanvraag`.
  5. `grantIntrekken` (`410`), `voorstelBegin` (`528-531`) та `haalGithubReleaseOp` (`uitrol-github-ontvangen.ts:1341-1344`) видаляють/закривають рядки без видалення старих `.tar.gz`/`.deel`/`gh-*.deel`; `app.uitrol_release_wijzigingen` не записується для GitHub-пакетів і не переводиться зі `'wacht'`.
  6. `backend/server-beheer.ts:90` відфільтровує `d.bron === "besluit"`.
- **Спростована піддеталь:** `mijn-ruimte-uitrol.sh:101`, `installeer-app.sh:330` і `mijn-ruimte-nazorg.sh:103` уже ставлять `"bron": "uitrol"`, тому не відкидаються рядком `server-beheer.ts:90` (відкидається саме `"besluit"`).

---

## Група Б — Машина станів фронтенду (`src/`)

### Б1 — `підтверджено`
- **Файли й рядки:** `src/uitrol/Upload.tsx:230-238, 831, 908, 962, 1072, 1111`; `src/uitrol/Zijkant.tsx:31-35`
- **Цитата коду:**
  ```ts
  // Upload.tsx:1072, 1111
  geinstalleerdVersie: ghLaatste?.actieveVersie || actieveVersie || ''
  // Zijkant.tsx:31
  useEffect(() => { if (versie) return; ... }, [versie]);
  ```
- **Висновок:** застаріле `ghLaatste.actieveVersie` стоїть перед `actieveVersie`, а `Zijkant` не перечитує `/api/version` після оновлення.

### Б2 — `підтверджено`
- **Файли й рядки:** `src/uitrol/Upload.tsx:276-285, 1115`; `src/platform/uitrol-achtergrond-beheer.ts:134-145, 224-239`
- **Цитата коду:**
  ```ts
  // Upload.tsx:276-283
  if (vorigGhBezigVersie.current) {
    const doelVersie = vorigGhBezigVersie.current;
    vorigGhBezigVersie.current = '';
    setGhOvergangVersie(doelVersie);
    void laden().then(() => verversGhLaatste('', true)).finally(() => { window.setTimeout(() => setGhOvergangVersie(''), 600); });
  }
  ```
- **Висновок:** при падінні фонового завантаження чи передперевірки `ghBezig -> null` показує фальшивий перехід успіху, не завантажує помилку чи `<Voorcontrole>`, а `bepaalGithubVersieActieStaat` позначає відхилене `'afgebroken'` як `'al-op-server'` (*«можна встановлювати»*).

### Б3 — `підтверджено`
- **Файли й рядки:** `src/uitrol/Upload.tsx:324-329, 739-746`; `src/uitrol/conveyor-stand.ts:26-38, 56-63`; `src/uitrol/Conveyor.tsx:33`; `src/uitrol/terminal-voortgang.ts:31-40`
- **Цитата коду:**
  ```ts
  // Upload.tsx:325-327
  : ghBezig || ghOvergang.actief || ghAfgebrokenDeel ? 'upload'
  : !bestand || !soort || !soort.ok ? 'bestand'
  : bezigLezen || !analyse || problemen.length || vereistenWachten ? 'controle'
  // conveyor-stand.ts:61
  if (volgende) o.stand = 'ok';
  // Conveyor.tsx:33
  const kanOpen = !compact && k.stand !== 'wacht' && (k.onderdelen.length > 0 || !!k.sub || true);
  ```
- **Висновок:** Крок 2 у майстрі передує Кроку 3 (при GitHub стає зеленим до скачування); останній підкрок конвеєра лишається `'actief'` після завершення/помилки; `gestopt` прив’язаний до `'voorbereiding'`; `kanOpen` має `|| true`; `terminal-voortgang.ts` читає лише 24 КБ `staart`.

### Б4 — `частково`
- **Файли й рядки:** `src/CanoniekVerbindingBand.tsx:160-171`; `src/platform/uitrol-feit.ts:38-46`; `src/BeheerUitrolWeergave.tsx:102`; `src/platform/client.ts:356-359`; `src/platform/NieuweVersieBand.tsx:26-44`; `src/platform/nieuwe-versie.ts:23-26`; `src/tech/tech-bundel.tsx:49-50`; `src/uitrol/Upload.tsx:1445`; `src/uitrol/fouten.ts:127`
- **Підтверджено:** `uitrolFeit()` запитує сервер під час `502` і повертає `null` (*«сайт не знає»*); `BeheerUitrolWeergave.tsx:102` показує червоний `notice` поверх активного `90%`; `client.ts:356-359` не викликає `meldServerAntwoord` на `NETWORK_ERROR`; `NieuweVersieBand.tsx` може викликати `location.reload()` або банер *«Сайт оновлено»* на `95%` посеред `nabewaken`/`rook` і мовчить до 60 с після `100%`; `tech-bundel.tsx:49` показує повідомлення про зміну профілю; `Upload.tsx:1445` показує активну кнопку зупинки при `pct >= 90`.
- **Спростована піддеталь:** `src/uitrol/fouten.ts:127` уже містить `export const isHerstart = (code: string) => /^HTTP_(50[234]|52\d|530)$/.test(code) || code === 'NETWORK_ERROR';`.

### Б5 — `частково`
- **Файли й рядки:** `src/VerenigdDienstApp.tsx:456-464`; `src/App.tsx:165`; `src/platform/UitrolAchtergrondBand.tsx:240-256`
- **Підтверджено:** `VerenigdDienstApp.tsx:460` та `App.tsx:165` синхронізують `notificationItems` лише у `bootstrap()` і не частіше ніж раз на 5 хв (`300000`) на `visibilitychange`; періодичного опитування сповіщень немає; на `/updates` немає локальних `emitCanonicalNotice` при зміні етапів оновлення.
- **Спростована піддеталь:** у `UitrolAchtergrondBand.tsx` немає `if (opUpdatesRoute()) return;` навколо `emitCanonicalNotice` (у цьому файлі взагалі відсутній виклик `emitCanonicalNotice`; `opUpdatesPagina` на рядках `240–250` використовується лише в обробнику кліку `naarUpdates`).

### Б6 — `підтверджено`
- **Файли й рядки:** `src/BeheerUitrolWeergave.tsx:93-134, 318`; `src/uitrol/LiveKaart.tsx:96-152`; `src/uitrol/UitrolStroomKaart.tsx:35-53`; `src/platform/uitrol-achtergrond-beheer.ts:419, 650-654, 754`; `src/uitrol/weergave-v2.ts:44-59`; `src/platform/UitrolAchtergrondBand.tsx:228-237`
- **Цитата коду:**
  ```ts
  // uitrol-achtergrond-beheer.ts:650-651
  if (status === 401 || status === 403 || status === 404) {
    pollVerboden = true;
  // LiveKaart.tsx:142
  const vast = rustig && !!laatsteFasen.current && !eindstand(laatsteFasen.current.f) && Date.now() - laatsteFasen.current.ts < 180_000 ...
  ```
- **Висновок:** відсутні `requestId` і `visibilitychange` у `BeheerUitrolWeergave`; `doe()` не передає `forceerSync = true`; `UitrolStroomKaart` заморожена під час запуску; `voerLokaleUploadUit` не викликається, тому `vraagUploadAfbreken()` у капсулі не працює; `pollVerboden = true` блокує опитування назавжди; 180-с утримання лишається після скасування/відхилення; `weergave-v2` не враховує живий `run` і `ghBezig`.

---

## Група В — Піктограми, кнопки керування, бічне меню та CSS (`src/`)

### В1 — `підтверджено`
- **Файл і рядки:** `src/uitrol/Voorcontrole.tsx:6-19, 33, 40`
- **Цитата коду:**
  ```ts
  const [Icoon, uk, nl, helpUk, helpNl] = ICOON[c.id] ?? ICOON.voorcontrole;
  // де ICOON.voorcontrole = [FileCheck2, 'Перевірка пакета', 'Voorcontrole', 'Перевірку не вдалося виконати.', 'De voorcontrole kon niet worden uitgevoerd.']
  ```
- **Висновок:** ключі `basis`, `ontwikkelarchief`, `migratie-proef`, `dubbel`, `beschrijving` відсутні в `ICOON`, через що всі вони падають на `ICOON.voorcontrole` і виводять текст про помилку навіть на зелених перевірках.

### В2 — `підтверджено`
- **Файли й рядки:** `src/uitrol/Goedkeuring.tsx:43, 84`; `src/BeheerUitrolWeergave.tsx:278, 315, 317`; `src/uitrol/Upload.tsx:207-229, 1089-1091, 1151, 1207`; `src/uitrol/Geschiedenis.tsx:210`; `src/uitrol/UitrolStroom.tsx:625`; `src/uitrol/Voorbereiders.tsx:160`; `src/BeheerConsoleWeergave.tsx:250, 496, 534`
- **Висновок:** усі 7 зауважень підтверджені читанням коду (відсутність перевірки `!v.voorcontrole?.ok` у `Goedkeuring.tsx`, непередача `tgBlokkade`, мертва кнопка `'al-op-server'` і `finally` для `ghKlaarFlits` у `Upload.tsx`, зайвий `disabled={!it.opnieuw.kan}` у `Geschiedenis.tsx:210`, відсутність перевірки довжини `< 10` у `UitrolStroom.tsx:625`, відсутній `t.slug` у `Voorbereiders.tsx:160`, залипання `actiefSubAnker` у `BeheerConsoleWeergave.tsx`).

### В3 — `підтверджено`
- **Файли й рядки:** `src/uitrol/Conveyor.tsx:14, 21`; `src/platform/UitrolAchtergrondBand.tsx:418, 480, 515`; `src/uitrol/UitrolStroomKaart.tsx:86, 155`; `src/uitrol/UitrolStroom.tsx:410, 666, 756`; `src/uitrol/types.ts:5, 56-58`; `src/uitrol/AgentToevoegen.tsx:198`; `src/uitrol/Geschiedenis.tsx:234`; `src/BeheerUitrolWeergave.tsx:254, 337`; `src/uitrol/PakketActies.tsx:121-126`; `src/uitrol/TelegramArchief.tsx:73-80`; `src/uitrol/Diagnose.tsx:94-96`
- **Висновок:** усі пункти підтверджені (спінери на очікуванні людини й завершенні, зелені галочки на зламаному ланцюгу, відсутність `'nazorg'` у `METHODE`, `<AgentLogo>` на акаунтах людей, `<Bot />` для байтів на диску, ручний SVG у `TelegramArchief`, Lucide `<Github />`, сирі емодзі).

### В4 — `підтверджено`
- **Файли й рядки:** `src/uitrol/weergave-v2.css:12`; `src/uitrol/uitrol.css:107-110, 192, 530`; `src/uitrol/upload.css:56, 229-374`; `src/uitrol/uitrol-maquette.css:801-810`
- **Висновок:** усі 4 CSS-колізії підтверджені (`.ut-problemen`, `.ut-chip`/`.ut-chips`, дублікати `.ut-gh-*`, пропущений `data-staat="afgebroken" > svg` та `.ut-toegang-staat`).
