// Повноцінний блок «Останні розгортання» v3 (UITROL-007, прапорець uitrol-recent-v3).
// Повністю замінює стару картку <section class="ut-kaart" aria-labelledby="ut-recent-titel"> на вкладці «Огляд» /updates,
// вбудовуючи затверджений власником інтерфейс (R1–R14, 5.1–5.8, мобільне спливне розширення кнопок підтвердження #ut-mob-expand-confirm)
// із підключенням до справжніх даних сервера, журналів встановлення, PostgreSQL 18.6 та єдиного реєстру логотипів <Merk>.

import { useEffect, useMemo, useRef } from 'react';
import { CANONICAL_NOTICE_EVENT, publiceerPaginaSignaal, type CanonicalNoticeInput } from '../../canoniek-meldingen';
import { api, isAfgebroken } from '../../platform/client';
import { leesSha256 } from '../../../shared/bestand-lezen';
import type { UitrolToon, UitrolVerkennenArtefact } from '../../../shared/uitrol-opmerkingen';
import type { PogingUit } from '../../../shared/uitrol-pogingen';
import { berekenAdaptiefProfiel, leesToestelNetwerkSignalen } from '../adaptief-laden';
import { tr, type Lang, type Overzicht, type Run, type Voorstel } from '../typen';
import {
  bouwReeleDeelnemers,
  bouwServerReleaseItems,
  haalRunVolledigLogboek,
  uitrolOpmerkingenApi,
  wachtrijApi,
  type RuntimeReleaseItem,
} from './uitrol-recent-v3-adapter';
import {
  renderMerkAvatarDataUri,
  renderMerkBadgeHtml,
  renderMerkGliefjeHtml,
  voorlaadUitrolMerken,
} from './uitrol-recent-v3-merk';
import type {
  UitrolRecentV3Bridge,
  UitrolRecentV3Handle,
} from './uitrol-recent-v3-looptijd';
import './uitrol-recent-v3.css';

function escHtml(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function snelleBadgeKlas(it: RuntimeReleaseItem): string {
  if (it.kind === 'klaar') return 'ut-p-badge-green';
  if (it.kind === 'bezig') return 'ut-p-badge-blue';
  if (it.kind === 'wacht' || it.kind === 'wachtrij' || it.kind === 'pauze') return 'ut-p-badge-warn';
  if (it.kind === 'mislukt' || it.kind === 'afgebroken') return 'ut-p-badge-red';
  return 'ut-p-badge-muted';
}

export function tekenSnelleRijen(host: HTMLElement | null, items: readonly RuntimeReleaseItem[], lang: Lang, donker: boolean): void {
  if (!host || host.dataset.utRuntimeActive === 'true') return;
  host.classList.toggle('dark', donker);
  host.setAttribute('data-dark', donker ? 'true' : 'false');

  const nl = lang === 'nl';
  const heading = host.querySelector('#ut-recent-heading');
  if (heading) heading.textContent = nl ? 'Recente uitrollen' : 'Останні розгортання';
  const relTabLbl = host.querySelector('[data-ws-tab="releases"] > span:first-child');
  if (relTabLbl) relTabLbl.textContent = nl ? '🚀 Uitrollen en chats' : '🚀 Розгортання і чати';
  const expLbl = host.querySelector('#ws-tab-explore-label');
  if (expLbl) expLbl.textContent = nl ? '🧭 Verkennen · Teamartefacten' : '🧭 Огляд · Напрацювання команди';
  const wsNav = host.querySelector('#ut-ws-nav');
  if (wsNav) wsNav.setAttribute('aria-label', nl ? 'Onderdelen van de werkruimte' : 'Розділи робочого простору');
  const expPanel = host.querySelector('#view-explore-panel');
  if (expPanel) expPanel.setAttribute('aria-label', nl ? 'Verkennen · Teamartefacten zoeken en aanpassen' : 'Огляд · Пошук та адаптація напрацювань колег');
  const qGroup = host.querySelector('#queue-mode-group');
  if (qGroup) qGroup.setAttribute('aria-label', nl ? 'Wachtrijmodus van installatie' : 'Режим черги встановлення');
  const qSmart = host.querySelector('[data-queue-mode="smart"]');
  if (qSmart) {
    const sp = qSmart.querySelector('span');
    if (sp) sp.textContent = nl ? 'Slim' : 'Розумна';
    qSmart.setAttribute('data-tip-title', nl ? 'Slimme wachtrij' : 'Розумна черга');
    qSmart.setAttribute('data-tip-meta', nl ? 'Nieuwe versie haalt archief op de achtergrond op; zware stappen lopen na elkaar' : 'Нова версія довантажує архів у фоні; важкі етапи йдуть по черзі');
  }
  const qStrict = host.querySelector('[data-queue-mode="strict"]');
  if (qStrict) {
    const sp = qStrict.querySelector('span');
    if (sp) sp.textContent = nl ? 'Per 1' : 'По 1';
    qStrict.setAttribute('data-tip-title', nl ? 'Volgordelijk per 1' : 'Послідовно по 1');
    qStrict.setAttribute('data-tip-meta', nl ? 'Strikt één uitrol van begin tot eind' : 'Суворо по одному випуску від початку до кінця');
  }
  const qPar = host.querySelector('[data-queue-mode="parallel"]');
  if (qPar) {
    const sp = qPar.querySelector('span');
    if (sp) sp.textContent = nl ? 'Samen' : 'Разом';
    qPar.setAttribute('data-tip-title', nl ? 'Tegelijk uitvoeren' : 'Одночасно всі');
    qPar.setAttribute('data-tip-meta', nl ? 'Keuze van beheerder: alle uitrollen direct zonder wachten starten' : 'Вибір адміністратора: виконувати всі випуски без очікування');
  }
  const notifLbl = host.querySelector('#site-notif-btn-label');
  if (notifLbl) notifLbl.textContent = nl ? 'Meldingencentrum' : 'Центр сповіщень';
  const histLbl = host.querySelector('#btn-full-history .ut-hdr-lbl');
  if (histLbl) histLbl.textContent = nl ? 'Volledige historie' : 'Уся історія';
  const failBtn = host.querySelector('#btn-group-fails');
  if (failBtn) {
    failBtn.setAttribute('data-tip-title', nl ? 'Reeksen fouten groeperen' : 'Групувати серії збоїв');
    failBtn.setAttribute('data-tip-meta', nl ? '2+ opeenvolgende afgebroken of mislukte runs samenvouwen tot 1 rij' : 'Згортати 2+ сусідніх обірваних чи невдалих випуски в 1 рядок');
  }
  const failLbl = host.querySelector('#btn-group-fails .ut-hdr-lbl');
  if (failLbl) failLbl.textContent = nl ? 'Fouten groeperen' : 'Збої в групі';
  const pageWord = host.querySelector('#rows-page-nav label > span:first-child');
  if (pageWord) pageWord.textContent = nl ? 'Pag.' : 'Стор.';

  const relCount = host.querySelector('#ws-rel-count');
  if (relCount) relCount.textContent = String(items.length);

  const actCount = items.filter((x) => x.kind === 'bezig' || x.kind === 'wacht' || x.kind === 'pauze').length;
  const qCount = items.filter((x) => x.kind === 'wachtrij').length;
  const actPill = host.querySelector<HTMLElement>('#active-counter-pill');
  if (actPill) {
    if (actCount > 0) {
      actPill.textContent = `${nl ? 'Nu actief: ' : 'Активних зараз: '}${actCount}`;
      actPill.classList.remove('hidden');
    } else {
      actPill.textContent = '';
      actPill.classList.add('hidden');
    }
  }
  const qPill = host.querySelector<HTMLElement>('#queued-counter-pill');
  if (qPill) {
    if (qCount > 0) {
      qPill.textContent = `${nl ? 'In wachtrij: ' : 'У черзі: '}${qCount}`;
      qPill.classList.remove('hidden');
    } else {
      qPill.textContent = '';
      qPill.classList.add('hidden');
    }
  }

  const getoond = items.slice(0, 5);
  const visSummary = host.querySelector('#visible-summary');
  if (visSummary) {
    visSummary.textContent = items.length
      ? `${getoond.length} ${nl ? 'van' : 'з'} ${items.length}`
      : nl ? '0 items' : '0 записів';
  }
  const pgInfo = host.querySelector('#rows-pagination-info');
  if (pgInfo) {
    pgInfo.textContent = items.length
      ? `${nl ? 'Getoond' : 'Показано'} 1–${getoond.length} ${nl ? 'van' : 'з'} ${items.length}`
      : nl ? 'Geen uitrollen' : 'Немає записів';
  }
  const pgTotal = host.querySelector('#page-total-label');
  const totaalPaginas = Math.max(1, Math.ceil(items.length / 5));
  if (pgTotal) pgTotal.textContent = `/ ${totaalPaginas}`;
  const pgFill = host.querySelector<HTMLElement>('#rows-pagination-fill');
  if (pgFill) {
    const pct = items.length ? Math.min(100, Math.round((getoond.length / items.length) * 100)) : 100;
    pgFill.style.width = `${pct}%`;
  }
  const pgBar = host.querySelector<HTMLElement>('#rows-pagination-bar');
  if (pgBar) pgBar.classList.toggle('hidden', items.length <= 5);
  const pgNav = host.querySelector<HTMLElement>('#rows-page-nav');
  if (pgNav) pgNav.classList.toggle('hidden', totaalPaginas <= 1);
  const bFirst = host.querySelector<HTMLButtonElement>('#btn-page-first');
  const bPrev = host.querySelector<HTMLButtonElement>('#btn-page-prev');
  const bNext = host.querySelector<HTMLButtonElement>('#btn-page-next');
  const bLast = host.querySelector<HTMLButtonElement>('#btn-page-last');
  if (bFirst) bFirst.disabled = true;
  if (bPrev) bPrev.disabled = true;
  if (bNext) bNext.disabled = totaalPaginas <= 1;
  if (bLast) bLast.disabled = totaalPaginas <= 1;
  const bMore = host.querySelector<HTMLElement>('#btn-rows-more');
  if (bMore) {
    const stepDelta = Math.min(5, Math.max(0, items.length - 5));
    bMore.classList.toggle('hidden', stepDelta <= 0);
    bMore.style.display = stepDelta > 0 ? '' : 'none';
    if (stepDelta > 0) bMore.textContent = `+${stepDelta} ${nl ? 'p/pag' : 'на ст.'}`;
  }
  const bAll = host.querySelector<HTMLElement>('#btn-rows-all');
  if (bAll) {
    const toonAlles = items.length - 5 > 5;
    bAll.classList.toggle('hidden', !toonAlles);
    bAll.style.display = toonAlles ? '' : 'none';
    if (toonAlles) bAll.textContent = `${nl ? 'Alles ' : 'Усі '}${items.length}`;
  }
  const bCol = host.querySelector<HTMLElement>('#btn-rows-collapse');
  if (bCol) {
    bCol.classList.add('hidden');
    bCol.style.display = 'none';
  }

  const rowsEl = host.querySelector('#rows-container');
  if (!rowsEl) return;
  if (!getoond.length) {
    rowsEl.innerHTML = `<div class="px-4 py-6 text-xs text-[var(--muted-foreground)]">${escHtml(
      nl ? 'Nog geen recente uitrollen gevonden.' : 'Останніх розгортань ще немає.',
    )}</div>`;
    return;
  }

  rowsEl.innerHTML = getoond
    .map((it, idx) => {
      const isLive = idx === 0 && it.kind === 'klaar';
      const rowTone =
        it.kind === 'bezig'
          ? 'ut-p-row-live'
          : it.kind === 'wacht'
            ? 'ut-p-row-wait'
            : isLive
              ? 'ut-p-row-active-site'
              : '';
      const segs = Array.from({ length: 8 }, (_, sIdx) => {
        const klaar = it.kind === 'klaar' || sIdx < it.stageIndex;
        const actief = sIdx === it.stageIndex && (it.kind === 'bezig' || it.kind === 'wacht');
        const fout = sIdx === it.stageIndex && (it.kind === 'mislukt' || it.kind === 'afgebroken');
        const bg = fout
          ? '#dc2626'
          : actief
            ? '#2563eb'
            : klaar
              ? '#16a34a'
              : 'color-mix(in srgb, var(--muted-foreground) 25%, transparent)';
        return `<span style="display:inline-block;width:7px;height:5px;border-radius:2px;background:${bg}"></span>`;
      }).join('');
      const merkHtml = renderMerkBadgeHtml(it.sourceBrand || 'github', 20);
      const actieKnop =
        it.kind === 'wacht' && it.voorstelId
          ? `<button type="button" data-quick-approve="${escHtml(it.voorstelId)}" class="ut-hdr-pill" aria-label="${escHtml(
              `${nl ? 'Goedkeuren' : 'Схвалити'} ${it.version}`,
            )}">✓ ${escHtml(nl ? 'Goedkeuren' : 'Схвалити')}</button>`
          : it.resumable && it.voorstelId
            ? `<button type="button" data-quick-resume="${escHtml(it.voorstelId)}" class="ut-hdr-pill" aria-label="${escHtml(
                `${nl ? 'Hervatten' : 'Продовжити'} ${it.version}`,
              )}">↻ ${escHtml(nl ? 'Hervatten' : 'Продовжити')}</button>`
            : '';
      return `<div class="ut-p-row ${rowTone}" data-id="${escHtml(it.id)}" data-expanded="false">
        <div class="ut-p-row-head flex items-center gap-2 px-2.5 sm:px-3 py-2 min-w-0">
          <span class="inline-flex items-center gap-1.5 shrink-0">
            ${isLive ? '<span class="w-2 h-2 rounded-full bg-[#16a34a]" aria-hidden="true"></span>' : ''}
            <span class="inline-flex items-center justify-center px-1.5 py-[1px] rounded-md border border-[var(--border)] bg-[var(--background)] text-xs leading-[1.3] font-semibold tabular-nums text-[var(--muted-foreground)]">#${it.seq}</span>
            <span class="inline-flex items-center shrink-0" aria-hidden="true">${merkHtml}</span>
            <button type="button" data-action="copy-ver" data-id="${escHtml(it.id)}" data-ver="${escHtml(it.version)}" class="ut-ver-copy ut-p-mono tracking-tight rounded-md">${escHtml(it.version)}</button>
          </span>
          <button type="button" data-action="toggle" data-id="${escHtml(it.id)}" aria-expanded="false" class="ut-p-row-btn flex-1 min-w-0 flex flex-nowrap items-center gap-1.5 text-left rounded-lg py-1 px-1 cursor-pointer">
            <span class="${snelleBadgeKlas(it)} px-2 py-0.5 rounded-full text-xs font-semibold shrink-0">${escHtml(it.statusLabel)}</span>
            <span class="hidden md:inline-flex items-center gap-0.5 shrink-0" aria-hidden="true">${segs}</span>
            <span class="text-xs text-[var(--muted-foreground)] truncate flex-1 min-w-0">${escHtml(it.stageSub || it.summary)}</span>
            <span class="hidden sm:inline-flex items-center gap-1 text-xs text-[var(--muted-foreground)] shrink-0 ut-p-mono">${escHtml(it.when)}${it.duration ? ` · ${escHtml(it.duration)}` : ''}</span>
          </button>
          ${actieKnop}
          <button type="button" data-action="toggle" data-id="${escHtml(it.id)}" aria-label="${escHtml(
            `${nl ? 'Details en bespreking openen voor' : 'Відкрити деталі й обговорення випуску'} ${it.version}`,
          )}" class="ut-chev-btn shrink-0">▾</button>
        </div>
      </div>`;
    })
    .join('');
}

const WORKSPACE_SHELL_HTML = `
  <nav id="ut-ws-nav" class="ut-ws-nav flex-wrap gap-2 justify-between" aria-label="Розділи робочого простору">
    <div class="ut-ws-tabs" role="tablist">
      <button type="button" role="tab" class="ut-ws-tab" data-ws-tab="releases" data-active="true" aria-selected="true">
        <span>🚀 Розгортання і чати</span>
        <span id="ws-rel-count" class="ut-ws-badge">0</span>
      </button>
      <button type="button" role="tab" class="ut-ws-tab" data-ws-tab="explore" data-active="false" aria-selected="false">
        <span id="ws-tab-explore-label">🧭 Огляд · Напрацювання команди</span>
        <span id="ws-exp-count" class="ut-ws-badge">0</span>
      </button>
    </div>
    <div class="flex items-center gap-1.5 ml-auto">
      <button id="btn-site-notif-bell" type="button" class="ut-site-notif-btn" aria-haspopup="dialog" aria-expanded="false" aria-controls="ut-site-notif-pop" aria-label="Центр сповіщень сайту">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
        <span id="site-notif-btn-label">Центр сповіщень</span>
        <span id="site-notif-badge" class="ut-site-notif-badge">0</span>
      </button>
    </div>
  </nav>

  <section id="view-explore-panel" class="hidden space-y-3" aria-label="Огляд · Пошук та адаптація напрацювань колег"></section>

  <section id="view-releases-panel" class="bg-[var(--card)] border border-[var(--border)] rounded-2xl" aria-labelledby="ut-recent-heading">
    <header class="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 border-b border-[var(--border)] rounded-t-2xl">
      <div class="flex flex-wrap items-center gap-2 min-w-0">
        <h2 id="ut-recent-heading" class="text-[15px] font-semibold tracking-tight m-0">Останні розгортання</h2>
        <span id="visible-summary" class="ut-hdr-count ut-tip-target" data-tip-align="left" data-tip-tone="neutral"></span>
        <span id="active-counter-pill" class="ut-p-badge-blue px-2.5 py-0.5 rounded-full text-xs font-medium hidden"></span>
        <span id="queued-counter-pill" class="ut-p-badge-warn px-2.5 py-0.5 rounded-full text-xs font-medium hidden"></span>
      </div>
      <div class="flex flex-wrap items-center gap-1.5">
        <div id="queue-mode-group" class="ut-hdr-seg" role="group" aria-label="Режим черги встановлення">
          <button type="button" data-queue-mode="smart" data-tip-align="center" data-tip-tone="blue" data-tip-title="Розумна черга" data-tip-meta="Нова версія довантажує архів у фоні; важкі етапи йдуть по черзі" class="ut-hdr-seg-btn">
            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 10-12h-7z"/></svg>
            <span>Розумна</span>
          </button>
          <button type="button" data-queue-mode="strict" data-tip-align="center" data-tip-tone="neutral" data-tip-title="Послідовно по 1" data-tip-meta="Суворо по одному випуску від початку до кінця" class="ut-hdr-seg-btn">
            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/></svg>
            <span>По 1</span>
          </button>
          <button type="button" data-queue-mode="parallel" data-tip-align="center" data-tip-tone="warn" data-tip-title="Одночасно всі" data-tip-meta="Вибір адміністратора: виконувати всі випуски без очікування" class="ut-hdr-seg-btn">
            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h12"/><path d="m12 3 4 4-4 4"/><path d="M4 17h12"/><path d="m12 13 4 4-4 4"/></svg>
            <span>Разом</span>
          </button>
        </div>
        <button id="btn-group-fails" type="button" data-active="false" data-tip-align="center" data-tip-tone="neutral" data-tip-title="Групувати серії збоїв" data-tip-meta="Згортати 2+ сусідніх обірваних чи невдалих випуски в 1 рядок" class="ut-hdr-pill ut-tip-target">
          <svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 12 12 17 22 12"/><polyline points="2 17 12 22 22 17"/></svg>
          <span class="ut-hdr-lbl">Збої в групі</span>
        </button>
        <button id="btn-full-history" type="button" data-tip-align="right" data-tip-tone="blue" class="ut-hdr-pill ut-tip-target">
          <svg viewBox="0 0 24 24" width="12.5" height="12.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/></svg>
          <span class="ut-hdr-lbl">Уся історія</span>
        </button>
      </div>
    </header>

    <div id="rows-container" class="divide-y divide-[var(--border)]"></div>

    <footer id="block-footer" class="ut-footer-bar">
      <div id="rows-pagination-bar" class="flex flex-wrap items-center gap-1.5 min-w-0">
        <span id="rows-pagination-meter" class="ut-footer-meter ut-tip-target" data-tip-align="left" data-tip-tone="neutral">
          <span id="rows-pagination-info" class="font-semibold text-[var(--foreground)]"></span>
          <span class="ut-footer-meter-track" aria-hidden="true"><span id="rows-pagination-fill" class="ut-footer-meter-fill" style="width:30%"></span></span>
        </span>
        <div id="rows-page-nav" class="ut-page-nav">
          <button id="btn-page-first" type="button" class="ut-page-btn ut-tip-target" data-tip-align="center" data-tip-tone="neutral" data-tip-title="На першу сторінку" aria-label="Перша сторінка">⇤</button>
          <button id="btn-page-prev" type="button" class="ut-page-btn ut-tip-target" data-tip-align="center" data-tip-tone="neutral" data-tip-title="Попередня сторінка" aria-label="Попередня сторінка">‹</button>
          <label class="inline-flex items-center gap-1 px-0.5 text-xs text-[var(--muted-foreground)]">
            <span class="hidden sm:inline">Стор.</span>
            <input id="page-jump-input" type="number" min="1" step="1" value="1" class="ut-page-input ut-tip-target" data-tip-align="center" data-tip-tone="blue" data-tip-title="Перейти на будь-яку сторінку" data-tip-meta="Введіть номер сторінки (напр. останню) і натисніть Enter — покаже лише обрану порцію" aria-label="Номер сторінки" />
            <span id="page-total-label" class="font-semibold text-[var(--foreground)]">/ 1</span>
          </label>
          <button id="btn-page-next" type="button" class="ut-page-btn ut-tip-target" data-tip-align="center" data-tip-tone="neutral" data-tip-title="Наступна сторінка" aria-label="Наступна сторінка">›</button>
          <button id="btn-page-last" type="button" class="ut-page-btn ut-tip-target" data-tip-align="center" data-tip-tone="blue" data-tip-title="На останню сторінку" aria-label="Остання сторінка">⇥</button>
        </div>
        <button id="btn-rows-more" type="button" class="hidden ut-footer-pill" data-tip-align="center" data-tip-tone="blue" aria-label="Показувати більше рядків на сторінці"></button>
        <button id="btn-rows-all" type="button" class="hidden ut-footer-pill ut-footer-pill--muted" data-tip-align="center" data-tip-tone="blue" aria-label="Розгорнути всі випуски одразу"></button>
        <button id="btn-rows-collapse" type="button" class="hidden ut-footer-pill ut-footer-pill--muted" data-tip-align="center" data-tip-tone="neutral">▴ По 5</button>
      </div>
      <span id="footer-feedback" class="text-xs font-medium text-[var(--muted-foreground)] truncate max-w-full ml-auto"></span>
    </footer>

    <div id="clipboard-fallback" class="hidden px-4 py-3 border-t border-[#d97706]/35 bg-[#d97706]/10 rounded-b-2xl space-y-2 text-xs">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="font-semibold text-[var(--warn)]">Вікно попереднього перегляду блокує прямий запис у буфер — текст уже виділено (натисніть Ctrl+C):</span>
        <button id="btn-close-clip-fallback" type="button" class="px-2 py-0.5 rounded-md border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] hover:opacity-85 cursor-pointer">Закрити</button>
      </div>
      <textarea id="clipboard-fallback-text" readonly rows="5" class="w-full ut-p-mono text-xs rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] p-2 resize-y focus:outline-none focus:ring-2 focus:ring-[color:color-mix(in_srgb,var(--primary)_40%,transparent)]"></textarea>
    </div>
  </section>
`;

const PORTAL_OVERLAYS_HTML = `
  <div id="ut-float-tip" class="ut-float-tip" data-tone="neutral" data-open="false" role="tooltip" aria-hidden="true"></div>
  <div id="ut-hold-done-pop" class="ut-hold-done-pop" data-tone="ok" data-open="false" data-expanded="false" data-placement="top" role="status" aria-live="polite" aria-hidden="true"></div>
  <div id="ut-mention-pop" class="ut-mention-pop" data-open="false" role="listbox" aria-hidden="true"></div>
  <div id="ut-quote-sel-pop" class="ut-quote-sel-pop" data-open="false" role="toolbar" aria-label="Дії з виділеним текстом" aria-hidden="true"></div>
  <div id="ut-fmt-pop" class="ut-fmt-pop" data-open="false" role="dialog" aria-label="Редагування і стилі тексту" aria-hidden="true"></div>
  <div id="ut-emoji-pop" class="ut-emoji-pop" data-open="false" role="dialog" aria-label="Вибір реакції емодзі" aria-hidden="true"></div>
  <div id="ut-react-picker-pop" class="ut-react-picker-pop" data-open="false" role="dialog" aria-label="Швидкі реакції смайлом" aria-hidden="true"></div>
  <div id="ut-emoji-drag-ghost" class="ut-emoji-drag-ghost" aria-hidden="true"></div>
  <div id="ut-react-who-pop" class="ut-react-who-pop" data-open="false" role="dialog" aria-label="Хто і коли відреагував" aria-hidden="true"></div>
  <div id="ut-tone-quick-pop" class="ut-tone-quick-pop" data-open="false" role="dialog" aria-label="Швидкі реакції та тон повідомлення" aria-hidden="true"></div>
  <div id="ut-actor-switch-pop" class="ut-actor-switch-pop" data-open="false" role="dialog" aria-label="Вибір облікового запису для відповіді" aria-hidden="true"></div>
  <div id="ut-schedule-send-pop" class="ut-schedule-send-pop" data-open="false" role="dialog" aria-label="Відкласти надсилання коментаря" aria-hidden="true"></div>
  <div id="ut-link-attach-pop" class="ut-link-attach-pop" data-open="false" role="dialog" aria-label="Прив’язати посилання або файл" aria-hidden="true"></div>
  <div id="ut-attach-source-pop" class="ut-attach-source-pop" data-open="false" role="dialog" aria-label="Прикріпити або процитувати із джерела" aria-hidden="true"></div>
  <div id="ut-att-preview-backdrop" class="ut-att-preview-backdrop" data-open="false" aria-hidden="true">
    <div id="ut-att-preview-modal" class="ut-att-preview-modal" role="dialog" aria-modal="true" aria-labelledby="ut-att-preview-title"></div>
  </div>
  <div id="ut-thread-menu-pop" class="ut-tg-ctx-menu" data-open="false" role="menu" aria-label="Меню обговорення" aria-hidden="true"></div>
  <div id="ut-profile-info-backdrop" class="ut-att-preview-backdrop" data-open="false" aria-hidden="true">
    <div id="ut-profile-info-modal" class="ut-tg-prof-modal" role="dialog" aria-modal="true" aria-labelledby="ut-tg-prof-title"></div>
  </div>
  <div id="ut-tasklist-backdrop" class="ut-att-preview-backdrop" data-open="false" aria-hidden="true">
    <div id="ut-tasklist-modal" class="ut-tl-modal" role="dialog" aria-modal="true" aria-labelledby="ut-tl-modal-title"></div>
  </div>
  <div id="ut-adapt-backdrop" class="ut-att-preview-backdrop" data-open="false" aria-hidden="true">
    <div id="ut-adapt-modal" class="ut-adapt-modal" role="dialog" aria-modal="true" aria-labelledby="ut-adapt-modal-title"></div>
  </div>
  <div id="ut-msg-ctx-pop" class="ut-tg-ctx-menu" data-open="false" role="menu" aria-label="Меню повідомлення" aria-hidden="true"></div>
  <div id="ut-fmt-bar-subpop" class="ut-fmt-subpop" data-open="false" role="menu" aria-label="Підменю форматування" aria-hidden="true"></div>
  <div id="ut-ntbl-menu-pop" class="ut-ntbl-menu-pop" data-open="false" role="menu" aria-label="Параметри таблиці" aria-hidden="true"></div>
  <div id="ut-send-menu-pop" class="ut-send-menu-pop" data-open="false" role="dialog" aria-label="Варіанти надсилання коментаря" aria-hidden="true"></div>
  <div id="ut-formula-backdrop" class="ut-att-preview-backdrop" data-open="false" aria-hidden="true">
    <div id="ut-formula-modal" class="ut-formula-modal" role="dialog" aria-modal="true" aria-labelledby="ut-formula-title"></div>
  </div>
  <div id="ut-export-backdrop" class="ut-att-preview-backdrop" data-open="false" aria-hidden="true">
    <div id="ut-export-modal" class="ut-export-modal" role="dialog" aria-modal="true" aria-labelledby="ut-export-title"></div>
  </div>
  <div id="ut-export-live-dock" class="ut-exp-live-dock" data-open="false" role="status" aria-live="polite" aria-hidden="true"></div>
  <div id="ut-jump-return-pill" class="ut-jump-return-pill" data-open="false" aria-hidden="true"></div>
  <div id="ut-print-sheet" class="ut-print-sheet" aria-hidden="true"></div>
  <div id="ut-site-notif-pop" class="ut-site-notif-pop" data-open="false" role="dialog" aria-label="Центр сповіщень сайту" aria-hidden="true"></div>
  <div id="ut-site-toast-stack" class="ut-site-toast-stack" role="region" aria-label="Миттєві сповіщення сайту"></div>
  <div id="ut-shortcuts-help-pop" class="ut-shortcuts-help-pop" data-open="false" role="dialog" aria-label="Клавіатурні скорочення та довідка чату" aria-hidden="true"></div>
  <div id="ut-cmt-more-pop" class="ut-tg-ctx-menu" data-open="false" role="menu" aria-label="Додаткові дії з коментарем" aria-hidden="true"></div>
  <dialog id="ut-edit-history-dialog" class="ut-native-dialog" aria-labelledby="ut-edit-history-title"></dialog>
  <dialog id="ut-receipt-audit-dialog" class="ut-native-dialog" aria-labelledby="ut-receipt-audit-title"></dialog>
  <div id="ut-a11y-live" class="sr-only" aria-live="polite" aria-atomic="true"></div>
`;

function detecteerDonkereModus(): boolean {
  if (typeof document === 'undefined') return false;
  const root = document.documentElement;
  const chrome = document.querySelector('.canonical-chrome');
  return (
    root.classList.contains('theme-dark') ||
    root.classList.contains('dark') ||
    Boolean(chrome && chrome.classList.contains('theme-dark'))
  );
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type UitrolRecentV3BlokProps = {
  lang: Lang;
  context: Record<string, unknown>;
  data: Overzicht;
  recent: readonly Run[];
  pogingen: readonly PogingUit[];
  actieveRun: Run | null;
  syncTick?: number;
  onOpenHistorie: (openId?: string) => void;
  onOpenStroom?: (versie: string) => void;
  onOpenRollback?: (versie: string) => void;
  onChanged?: () => void;
  onResumePackage: (hervat: boolean, voorstelId?: string) => void;
  onApproveVoorstel: (voorstelId: string) => void;
  onStoppen: (v: { id: string; versie: string; run: string; reden: string }) => void;
  onAfwijzen: (v: Voorstel, reden: string) => void;
};

function leesDeepLinkParams(): { uitrol: string | null; opmerking: string | null } {
  if (typeof window === 'undefined') return { uitrol: null, opmerking: null };
  try {
    const sp = new URLSearchParams(window.location.search || '');
    const uitrol = sp.get('uitrol')?.trim() || null;
    const opmerking = sp.get('opmerking')?.trim() || null;
    return { uitrol, opmerking };
  } catch {
    return { uitrol: null, opmerking: null };
  }
}

export default function UitrolRecentV3Blok({
  lang,
  context,
  data,
  recent,
  pogingen,
  actieveRun,
  syncTick,
  onOpenHistorie,
  onOpenStroom,
  onOpenRollback,
  onChanged,
  onResumePackage,
  onApproveVoorstel,
  onStoppen,
  onAfwijzen,
}: UitrolRecentV3BlokProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<UitrolRecentV3Handle | null>(null);
  const loadedLogsRef = useRef<Set<string>>(new Set());
  const loadedCommentsRef = useRef<Set<string>>(new Set());
  const rowAbortControllersRef = useRef<Map<string, AbortController>>(new Map());
  const blobUrlsRef = useRef<Map<string, number>>(new Map());
  const partialDownloadsRef = useRef<
    Map<
      string,
      {
        downloadId: string;
        expiresAtMs: number;
        naam: string;
        sha256: string;
        totalBytes: number;
        loadedBytes: number;
        chunks: Uint8Array[];
        contentType: string;
      }
    >
  >(new Map());
  const pendingDeepLinkRef = useRef<{ uitrol: string | null; opmerking: string | null }>(leesDeepLinkParams());

  const latestRef = useRef({
    lang,
    context,
    data,
    recent,
    onOpenHistorie,
    onOpenStroom,
    onOpenRollback,
    onChanged,
    onResumePackage,
    onApproveVoorstel,
    onStoppen,
    onAfwijzen,
  });
  latestRef.current = {
    lang,
    context,
    data,
    recent,
    onOpenHistorie,
    onOpenStroom,
    onOpenRollback,
    onChanged,
    onResumePackage,
    onApproveVoorstel,
    onStoppen,
    onAfwijzen,
  };

  const reeleDeelnemers = useMemo(() => bouwReeleDeelnemers(data), [data]);

  const serverItems = useMemo(
    () => bouwServerReleaseItems({ lang, recent, pogingen, data, actieveRun }),
    [lang, recent, pogingen, data, actieveRun],
  );
  const serverItemsFingerprint = useMemo(
    () =>
      serverItems
        .map(
          (it) =>
            `${it.id}|${it.kind}|${it.pct}|${it.stageIndex}|${it.statusLabel}|${it.stageSub}|${it.duration}|${it.pakketBewaard ? '1' : '0'}|${it.logLines.length}`,
        )
        .join(';;'),
    [serverItems],
  );
  const lastAppliedFingerprintRef = useRef<string>('');
  const serverItemsRef = useRef<RuntimeReleaseItem[]>(serverItems);
  serverItemsRef.current = serverItems;
  const serverItemsFingerprintRef = useRef<string>(serverItemsFingerprint);
  serverItemsFingerprintRef.current = serverItemsFingerprint;

  const abortRowFetches = (itemId: string) => {
    const prev = rowAbortControllersRef.current.get(itemId);
    if (prev) {
      try {
        prev.abort();
      } catch {
        /* ignore */
      }
      rowAbortControllersRef.current.delete(itemId);
    }
  };

  const ensureRowAbortController = (itemId: string): AbortController => {
    const existing = rowAbortControllersRef.current.get(itemId);
    if (existing && !existing.signal.aborted) return existing;
    const ctrl = new AbortController();
    rowAbortControllersRef.current.set(itemId, ctrl);
    return ctrl;
  };

  const laadDetailsVoorItem = async (item: RuntimeReleaseItem, forceLogs = false) => {
    const cur = latestRef.current;
    const h = handleRef.current;
    if (!h) return;

    const ctrl = ensureRowAbortController(item.id);
    const signal = ctrl.signal;

    if (item.rawRunId && (forceLogs || !loadedLogsRef.current.has(item.id))) {
      loadedLogsRef.current.add(item.id);
      const runObj = cur.recent.find((r) => r.id === item.rawRunId);
      const profiel = berekenAdaptiefProfiel(leesToestelNetwerkSignalen());
      const totaalVerwacht = Math.max(
        item.logLines.length,
        Number(runObj?.logRegels || item.logRegelsTotaal || 0),
      );
      if (totaalVerwacht > 0) {
        h.setRunLogProgress?.(item.id, Math.min(item.logLines.length, totaalVerwacht), totaalVerwacht, undefined, true);
      }
      haalRunVolledigLogboek(cur.context, item.rawRunId, runObj?.geeindigd, cur.lang, {
        signal,
        chunkSize: profiel.logChunkSize,
        totaalVerwacht,
        onProgress: (geladen, totaal, partial) => {
          if (signal.aborted) return;
          handleRef.current?.setRunLogProgress?.(item.id, geladen, totaal, partial, true);
        },
      })
        .then((res) => {
          if (signal.aborted) return;
          handleRef.current?.setRunLogProgress?.(
            item.id,
            res.logLines.length,
            res.logLines.length,
            undefined,
            false,
          );
          if (res.logLines.length > 0) {
            handleRef.current?.setRunLogLines(item.id, res.logLines, res.stepTimes, res.stepDurs);
          }
        })
        .catch((err) => {
          loadedLogsRef.current.delete(item.id);
          handleRef.current?.setRunLogProgress?.(item.id, item.logLines.length, totaalVerwacht, undefined, false);
          if (isAfgebroken(err) || signal.aborted) return;
        });
    }

    if (item.uitrolSleutel && !loadedCommentsRef.current.has(item.id)) {
      loadedCommentsRef.current.add(item.id);
      uitrolOpmerkingenApi
        .lijst(cur.context, item.uitrolSleutel, { signal })
        .then((res) => {
          if (signal.aborted) return;
          handleRef.current?.mergeServerComments(item.id, res.opmerkingen, res.instellingen, res.concept);
        })
        .catch((err) => {
          loadedCommentsRef.current.delete(item.id);
          if (isAfgebroken(err) || signal.aborted) return;
        });
    }
  };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;

    let vernietigd = false;
    let portalHost: HTMLDivElement | null = null;
    let runtimeLaden: Promise<UitrolRecentV3Handle | null> | null = null;

    host.innerHTML = WORKSPACE_SHELL_HTML;
    tekenSnelleRijen(host, serverItemsRef.current, latestRef.current.lang, detecteerDonkereModus());

    const bridge: UitrolRecentV3Bridge = {
      getLang: () => latestRef.current.lang,
      isDarkMode: () => detecteerDonkereModus(),
      getCurrentUserId: () => latestRef.current.data.ik?.id || 'owner',
      isRealHubMode: true,
      renderMerkBadgeHtml: (key, sizePx) => renderMerkBadgeHtml(key, sizePx),
      renderMerkGliefjeHtml: (key, sizePx) => renderMerkGliefjeHtml(key, sizePx),
      renderMerkAvatarDataUri: (key, accentHex) => renderMerkAvatarDataUri(key, accentHex),
      onOpenHistorie: () => latestRef.current.onOpenHistorie(),
      onOpenStroom: (versie) => {
        if (latestRef.current.onOpenStroom) {
          latestRef.current.onOpenStroom(versie);
        } else {
          latestRef.current.onOpenHistorie();
        }
      },
      onRollbackRelease: (item) => {
        if (latestRef.current.onOpenRollback) {
          latestRef.current.onOpenRollback(item.version);
        } else {
          latestRef.current.onOpenHistorie(item.rawRunId || item.id);
        }
      },
      onDownloadRelease: async (item, opties) => {
        const cur = latestRef.current;
        if (!item.rawRunId) {
          if (item.githubReleaseUrl) {
            window.open(item.githubReleaseUrl, '_blank', 'noopener,noreferrer');
            return { ok: true, naam: `${item.version} (GitHub)` };
          }
          return {
            ok: false,
            fout: tr(
              cur.lang,
              'Архів цього випуску на сервері не збережено.',
              'Het archief van deze release is niet op de server bewaard.',
            ),
          };
        }
        if (!opties?.resume) {
          partialDownloadsRef.current.delete(item.id);
        }
        let partial = opties?.resume ? partialDownloadsRef.current.get(item.id) : undefined;
        let currentChunks: Uint8Array[] = partial ? [...partial.chunks] : [];
        let loadedBytes = partial ? partial.loadedBytes : 0;
        let totalBytes = partial ? partial.totalBytes : 0;
        let activeLink: { downloadId: string; naam: string; sha256: string; expiresAtMs: number } | null =
          partial && partial.downloadId && Date.now() < partial.expiresAtMs - 5_000
            ? {
                downloadId: partial.downloadId,
                naam: partial.naam,
                sha256: partial.sha256,
                expiresAtMs: partial.expiresAtMs,
              }
            : null;
        let contentType = partial?.contentType || 'application/gzip';

        try {
          if (!activeLink) {
            const linkData = (
              await api.post(`/api/owner/uitrol/pakket/${encodeURIComponent(item.rawRunId)}/link`, cur.context, {
                signal: opties?.signal,
              })
            ).data as { downloadId: string; naam: string; sha256: string; geldigSec?: number; grootte?: number };
            if (partial && partial.sha256 && linkData.sha256 && partial.sha256 !== linkData.sha256) {
              partial = undefined;
              currentChunks = [];
              loadedBytes = 0;
              totalBytes = 0;
            }
            if (!totalBytes && Number(linkData.grootte) > 0) {
              totalBytes = Number(linkData.grootte);
            }
            activeLink = {
              downloadId: linkData.downloadId,
              naam: linkData.naam,
              sha256: linkData.sha256,
              expiresAtMs: Date.now() + Math.max(30, Number(linkData.geldigSec || 300)) * 1000,
            };
          }

          const fetchHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
          if (loadedBytes > 0) {
            fetchHeaders.Range = `bytes=${loadedBytes}-`;
          }
          const res = await fetch(`/api/owner/uitrol/pakket/${encodeURIComponent(item.rawRunId)}`, {
            method: 'POST',
            credentials: 'same-origin',
            headers: fetchHeaders,
            body: JSON.stringify({ ...cur.context, downloadId: activeLink.downloadId, hervatbaar: true }),
            signal: opties?.signal,
          });
          if (!res.ok && res.status !== 206) throw new Error(String(res.status));

          contentType = res.headers.get('content-type') || contentType;
          const contentRange = String(res.headers.get('content-range') || '');
          const rangeTotalMatch = /\/(\d+)\s*$/.exec(contentRange);
          const contentLength = Math.max(0, Number(res.headers.get('content-length') || 0));
          if (res.status === 206) {
            if (rangeTotalMatch) {
              totalBytes = Number(rangeTotalMatch[1]);
            } else if (contentLength > 0) {
              totalBytes = loadedBytes + contentLength;
            }
          } else {
            // Сервер віддав повний файл із байта 0 — скидаємо попередній частковий буфер, щоб не подвоїти байти.
            currentChunks = [];
            loadedBytes = 0;
            totalBytes = contentLength || totalBytes;
          }

          let blob: Blob;
          if (res.body && typeof res.body.getReader === 'function' && opties?.onProgress) {
            const reader = res.body.getReader();
            const startedMs = performance.now();
            const startOffsetBytes = loadedBytes;
            let lastEmitMs = 0;
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (value && value.byteLength > 0) {
                const copy = new Uint8Array(value.byteLength);
                copy.set(value);
                currentChunks.push(copy);
                loadedBytes += copy.byteLength;
                const nowMs = performance.now();
                if (nowMs - lastEmitMs >= 90 || (totalBytes > 0 && loadedBytes >= totalBytes)) {
                  lastEmitMs = nowMs;
                  const elapsedSec = Math.max(0.05, (nowMs - startedMs) / 1000);
                  const sessionDeltaBytes = Math.max(0, loadedBytes - startOffsetBytes);
                  const speedMbps = sessionDeltaBytes / (1024 * 1024) / elapsedSec;
                  const pct = totalBytes > 0 ? Math.min(99, Math.max(0, Math.round((loadedBytes / totalBytes) * 100))) : 0;
                  const remMb = totalBytes > loadedBytes ? (totalBytes - loadedBytes) / (1024 * 1024) : 0;
                  const etaSec = speedMbps > 0.01 && remMb > 0 ? Math.max(1, Math.round(remMb / speedMbps)) : 0;
                  opties.onProgress({
                    pct,
                    loadedMb: loadedBytes / (1024 * 1024),
                    totalMb: totalBytes > 0 ? totalBytes / (1024 * 1024) : loadedBytes / (1024 * 1024),
                    speedMbps,
                    etaSec,
                  });
                }
              }
            }
            blob = new Blob(currentChunks as BlobPart[], { type: contentType });
          } else {
            const tailBuf = new Uint8Array(await res.arrayBuffer());
            if (tailBuf.byteLength > 0) {
              currentChunks.push(tailBuf);
              loadedBytes += tailBuf.byteLength;
            }
            blob = new Blob(currentChunks as BlobPart[], { type: contentType });
          }

          partialDownloadsRef.current.delete(item.id);
          const echt = await leesSha256(blob).catch(() => '');
          if (echt && activeLink.sha256 && echt !== activeLink.sha256) {
            return {
              ok: false,
              fout: tr(
                cur.lang,
                'Увага: SHA-256 завантаженого архіву не збігається зі збереженим на сервері.',
                'Let op: SHA-256 van het gedownloade archief komt niet overeen met de bewaarde waarde.',
              ),
            };
          }
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = activeLink.naam || `mijn-ruimte-${item.version}.tar.gz`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          const tid = window.setTimeout(() => {
            blobUrlsRef.current.delete(url);
            URL.revokeObjectURL(url);
          }, 10_000);
          blobUrlsRef.current.set(url, tid);
          return { ok: true, naam: activeLink.naam, grootteMb: blob.size / (1024 * 1024) };
        } catch (err) {
          if ((err as { name?: string })?.name === 'AbortError' || opties?.signal?.aborted) {
            if (activeLink && loadedBytes > 0) {
              partialDownloadsRef.current.set(item.id, {
                downloadId: activeLink.downloadId,
                expiresAtMs: activeLink.expiresAtMs,
                naam: activeLink.naam,
                sha256: activeLink.sha256,
                totalBytes,
                loadedBytes,
                chunks: currentChunks,
                contentType,
              });
            }
            return { ok: false, geannuleerd: true };
          }
          const code = (err as { message?: string })?.message || '';
          if ((code === 'ARCHIEF_NIET_BEWAARD' || code === '404') && item.githubReleaseUrl) {
            window.open(item.githubReleaseUrl, '_blank', 'noopener,noreferrer');
            return { ok: true, naam: `${item.version} (GitHub)` };
          }
          return {
            ok: false,
            fout:
              code === 'ARCHIEF_NIET_BEWAARD'
                ? tr(
                    cur.lang,
                    'Архів цього випуску на сервері не знайдено.',
                    'Het archief van deze release staat niet op de server.',
                  )
                : tr(
                    cur.lang,
                    'Не вдалося завантажити архів (потрібне підтвердження ключем доступу).',
                    'Downloaden van archief mislukt (bevestiging met passkey vereist).',
                  ),
          };
        }
      },
      onDeleteServerArchive: async (item) => {
        const cur = latestRef.current;
        if (!item.rawRunId) {
          return {
            ok: false,
            fout: tr(
              cur.lang,
              'На сервері немає локального архіву цього запуску.',
              'Er staat geen lokaal archief van deze run op de server.',
            ),
          };
        }
        try {
          const r = (
            await api.post(`/api/owner/uitrol/pakket/${encodeURIComponent(item.rawRunId)}/verwijderen`, cur.context)
          ).data as { ok?: boolean; code?: string; bytes?: number };
          if (!r?.ok) {
            const msg =
              r?.code === 'ACTIEVE_VERSIE_BESCHERMD'
                ? tr(
                    cur.lang,
                    'Активний випуск захищено від видалення архіву.',
                    'De actieve release is beschermd tegen verwijdering van het archief.',
                  )
                : tr(
                    cur.lang,
                    'Архів уже відсутній на сервері.',
                    'Het archief staat niet meer op de server.',
                  );
            return { ok: false, fout: msg };
          }
          cur.onChanged?.();
          return { ok: true, bytes: r.bytes || 0 };
        } catch {
          return {
            ok: false,
            fout: tr(
              cur.lang,
              'Не вдалося видалити архів (потрібне підтвердження ключем доступу).',
              'Verwijderen mislukt (bevestiging met passkey vereist).',
            ),
          };
        }
      },
      onPublishCanonicalNotice: (notif) => {
        const cur = latestRef.current;
        const isCritical = notif.kind === 'critical';
        const titelUk = String(notif.titleUk || 'Оновлення у випуску');
        const titelNl = String(notif.titleNl || 'Update in release');
        const berichtUk = String(notif.bodyUk || '');
        const berichtNl = String(notif.bodyNl || berichtUk);
        publiceerPaginaSignaal({
          id: String(notif.id || `uitrol-opm-${Date.now()}`),
          bron: 'uitrol-opmerkingen',
          ruimte: 'technisch',
          subdomein: 'admin',
          soort: isCritical ? 'uitrol-kritiek' : 'uitrol-vermelding',
          ernst: isCritical ? 'kritiek' : 'info',
          titelUk,
          titelNl,
          berichtUk,
          berichtNl,
        });
        if (typeof window !== 'undefined') {
          const detail: CanonicalNoticeInput = {
            text: cur.lang === 'nl' ? `${titelNl} — ${berichtNl}` : `${titelUk} — ${berichtUk}`,
            kind: isCritical ? 'warning' : 'info',
            source: 'admin-uitrol',
            subdomein: 'admin',
            topic: `admin|uitrol-opmerkingen|${String(notif.version || '')}`,
          };
          window.dispatchEvent(new CustomEvent(CANONICAL_NOTICE_EVENT, { detail }));
        }
      },
      onItemExpanded: (item) => {
        void laadDetailsVoorItem(item, false);
      },
      onItemCollapsed: (itemId) => {
        abortRowFetches(itemId);
      },
      onRefreshRunLogs: (item) => {
        abortRowFetches(item.id);
        loadedLogsRef.current.delete(item.id);
        void laadDetailsVoorItem(item, true);
      },
      onQueueModeChange: async (mode) => {
        try {
          const res = await wachtrijApi.instellen(latestRef.current.context, { modus: mode });
          handleRef.current?.setServerQueueStand?.(res);
          return res;
        } catch {
          return null;
        }
      },
      onQueueItemAction: async (item, payload) => {
        try {
          const res = await wachtrijApi.instellen(latestRef.current.context, {
            ...payload,
            itemSleutel: item.uitrolSleutel,
            voorstelId: item.voorstelId || undefined,
            versie: item.version,
          });
          handleRef.current?.setServerQueueStand?.(res);
          return res;
        } catch {
          return null;
        }
      },
      onRefreshQueueStand: async () => {
        try {
          const stand = await wachtrijApi.stand(latestRef.current.context);
          handleRef.current?.setServerQueueStand?.(stand);
        } catch {
          /* ignore */
        }
      },
      onExploreRefresh: async () => {
        try {
          const res = await uitrolOpmerkingenApi.verkennenLijst(latestRef.current.context);
          handleRef.current?.mergeServerExploreArtifacts(res?.artefacten || [], true);
        } catch {
          /* ignore */
        }
      },
      onExploreSave: async (payload) => {
        try {
          const res = await uitrolOpmerkingenApi.verkennenOpslaan(latestRef.current.context, payload);
          if (res?.artefact) {
            handleRef.current?.mergeServerExploreArtifacts([res.artefact], false);
            return res.artefact as UitrolVerkennenArtefact;
          }
          return null;
        } catch {
          return null;
        }
      },
      onExploreDelete: async (target) => {
        return uitrolOpmerkingenApi.verkennenVerwijderen(latestRef.current.context, target);
      },
      onResumePackage: (hervat, voorstelId) => {
        latestRef.current.onResumePackage(hervat, voorstelId || undefined);
      },
      onApproveVoorstel: (voorstelId) => {
        if (voorstelId) latestRef.current.onApproveVoorstel(voorstelId);
      },
      onStopOrReject: (item, holdKind) => {
        const cur = latestRef.current;
        if (holdKind === 'reject' && item.voorstelId) {
          const v = cur.data.voorstellen.find((x) => x.id === item.voorstelId);
          if (v) {
            cur.onAfwijzen(
              v,
              tr(
                cur.lang,
                'Відхилено адміністратором із панелі «Останні розгортання»',
                'Afgewezen door beheerder vanuit «Recente uitrollen»',
              ),
            );
            return;
          }
        }
        cur.onStoppen({
          id: item.voorstelId || item.rawRunId || '',
          versie: item.version,
          run: item.rawRunId || '',
          reden: tr(
            cur.lang,
            'Зупинено адміністратором із панелі «Останні розгортання»',
            'Gestopt door beheerder vanuit «Recente uitrollen»',
          ),
        });
      },
      onCommentPosted: (item, comment) => {
        const cur = latestRef.current;
        if (!item.uitrolSleutel) return;
        const rawAtts = Array.isArray(comment.attachments) ? comment.attachments : [];
        const bijlagen = rawAtts.map((att: Record<string, unknown>, idx: number) => ({
          id: String(att.id || `att-${Date.now()}-${idx}`),
          naam: String(att.name || att.title || 'bijlage'),
          soort:
            att.kind === 'secret'
              ? 'geheim'
              : att.kind === 'audio'
                ? 'audio'
                : att.kind === 'video'
                  ? 'video'
                  : att.kind === 'image'
                    ? 'afbeelding'
                    : att.kind === 'archive'
                      ? 'archief'
                      : 'log',
          mime: String(att.mime || 'application/octet-stream'),
          omvangTekst: String(att.size || ''),
          geheimSleutel: att.kind === 'secret' ? String(att.keyName || att.name || 'SECRET') : undefined,
          geheimMasker: att.kind === 'secret' ? String(att.masked || '••••••') : undefined,
        }));
        void uitrolOpmerkingenApi
          .plaatsen(cur.context, {
            uitrolSleutel: item.uitrolSleutel,
            versie: item.version,
            tekst: String(comment.text || ''),
            toon: ((comment.tone as string) || 'note') as UitrolToon,
            bijlagen,
            takenlijst: comment.taskList || undefined,
            geplandVoor: typeof comment.geplandVoor === 'string' ? comment.geplandVoor : null,
            rijkeStaat: {
              attachments: rawAtts,
              taskList: comment.taskList || null,
              replyTo: comment.replyTo || null,
              replyList: comment.replyList || null,
              editHistory: Array.isArray(comment.editHistory) ? comment.editHistory : [],
            },
          })
          .then((res) => {
            if (res?.opmerking?.id) {
              comment.serverUuid = res.opmerking.id;
            }
          })
          .catch(() => undefined);
      },
      onThreadModeration: (item, payload) => {
        if (!item?.uitrolSleutel) return;
        void uitrolOpmerkingenApi
          .moderatie(latestRef.current.context, {
            uitrolSleutel: item.uitrolSleutel,
            ...payload,
          })
          .catch(() => undefined);
      },
      onAiRewriteComment: async (tekst, taal) => {
        try {
          return await uitrolOpmerkingenApi.herschrijven(latestRef.current.context, { tekst, taal });
        } catch {
          return {
            ok: false,
            code: 'AI_VERZOEK_MISLUKT',
            bericht: {
              uk: 'Не вдалося звернутися до серверної служби ШІ. Чернетку залишено без змін.',
              nl: 'De AI-dienst op de server kon niet worden bereikt. Het concept blijft ongewijzigd.',
            },
          };
        }
      },
      onExportComments: (item, payload) => {
        void uitrolOpmerkingenApi
          .exporteren(latestRef.current.context, {
            uitrolSleutel: item?.uitrolSleutel || '',
            ...payload,
          })
          .catch(() => undefined);
      },
      onCommentEdited: (_item, comment) => {
        const srvId = String(comment.serverUuid || comment.id || '');
        if (!UUID_RE.test(srvId)) return;
        void uitrolOpmerkingenApi
          .bewerken(
            latestRef.current.context,
            srvId,
            String(comment.text || ''),
            ((comment.tone as string) || 'note') as UitrolToon,
          )
          .catch(() => undefined);
      },
      onCommentsDeleted: (_item, comments) => {
        const cur = latestRef.current;
        for (const c of comments) {
          const srvId = String(c.serverUuid || c.id || '');
          if (UUID_RE.test(srvId)) {
            void uitrolOpmerkingenApi.verwijderen(cur.context, srvId).catch(() => undefined);
          }
        }
      },
      onCommentPinned: (_item, comment, pinned) => {
        const srvId = String(comment.serverUuid || comment.id || '');
        if (!UUID_RE.test(srvId)) return;
        void uitrolOpmerkingenApi.vastzetten(latestRef.current.context, srvId, pinned).catch(() => undefined);
      },
      onReactionToggled: (_item, comment, emoji) => {
        const srvId = String(comment.serverUuid || comment.id || '');
        if (!UUID_RE.test(srvId)) return;
        void uitrolOpmerkingenApi.reactie(latestRef.current.context, srvId, emoji).catch(() => undefined);
      },
      onCommentsMarkedRead: (opmerkingIds) => {
        const validIds = Array.from(new Set(opmerkingIds.filter((id) => UUID_RE.test(String(id || '')))));
        if (!validIds.length) return;
        void uitrolOpmerkingenApi.gelezen(latestRef.current.context, validIds).catch(() => undefined);
      },
      onRevealSecret: async (opmerkingId, bijlageId) => {
        if (!UUID_RE.test(opmerkingId)) return null;
        try {
          return await uitrolOpmerkingenApi.geheimTonen(latestRef.current.context, opmerkingId, bijlageId);
        } catch {
          return null;
        }
      },
      onExploreAdapted: (entry, sourceArt, relObj) => {
        const cur = latestRef.current;
        const sleutel = String(sourceArt?.id || entry?.id || '');
        const uitrolSleutel = relObj?.uitrolSleutel || serverItemsRef.current[0]?.uitrolSleutel || 'algemeen';
        if (sleutel) {
          void uitrolOpmerkingenApi.verkennenAanpassen(cur.context, sleutel, uitrolSleutel).catch(() => undefined);
        }
        if (entry?.title && entry?.content) {
          const rawKind = String(entry.kind || 'config');
          const soort =
            rawKind === 'tasklist'
              ? 'checklist'
              : rawKind === 'prompt' || rawKind === 'log' || rawKind === 'diagram' || rawKind === 'archive'
                ? rawKind
                : 'config';
          void uitrolOpmerkingenApi
            .verkennenOpslaan(cur.context, {
              sleutel: String(entry.id || `adapt-${Date.now()}`),
              soort,
              titelUk: String(entry.title),
              titelNl: String(entry.title),
              samenvattingUk: String(entry.desc || ''),
              samenvattingNl: String(entry.desc || ''),
              inhoud: String(entry.content),
              doelVersie: relObj?.version || '',
              etiketten: Array.isArray(entry.tags) ? (entry.tags as string[]) : [],
            })
            .then((res) => {
              if (res?.artefact) {
                handleRef.current?.mergeServerExploreArtifacts([res.artefact], false);
              }
            })
            .catch(() => undefined);
        }
      },
    };

    const activeerVolledigeRuntime = (naLaden?: (h: UitrolRecentV3Handle) => void) => {
      if (handleRef.current) {
        naLaden?.(handleRef.current);
        return;
      }
      if (!runtimeLaden) {
        runtimeLaden = import('./uitrol-recent-v3-looptijd')
          .then((mod) => {
            if (vernietigd) return null;
            host.dataset.utRuntimeActive = 'true';
            host.innerHTML = WORKSPACE_SHELL_HTML;
            portalHost = document.createElement('div');
            portalHost.className = 'ut-recent-v3-portal';
            portalHost.innerHTML = PORTAL_OVERLAYS_HTML;
            document.body.appendChild(portalHost);

            const handle = mod.mountUitrolRecentV3Runtime(host, portalHost, bridge);
            handleRef.current = handle;
            handle.setRealAccounts(bouwReeleDeelnemers(latestRef.current.data));
            handle.setCurrentUser(latestRef.current.data.ik || null);
            handle.setLang(latestRef.current.lang);
            lastAppliedFingerprintRef.current = serverItemsFingerprintRef.current;
            handle.setServerReleases(serverItemsRef.current);

            for (const topItem of serverItemsRef.current.slice(0, 3)) {
              if (topItem.uitrolSleutel && !loadedCommentsRef.current.has(topItem.id)) {
                loadedCommentsRef.current.add(topItem.id);
                const ctrl = ensureRowAbortController(topItem.id);
                uitrolOpmerkingenApi
                  .lijst(latestRef.current.context, topItem.uitrolSleutel, { signal: ctrl.signal })
                  .then((res) => {
                    if (!ctrl.signal.aborted) {
                      handleRef.current?.mergeServerComments(topItem.id, res.opmerkingen, res.instellingen, res.concept);
                    }
                  })
                  .catch(() => {
                    loadedCommentsRef.current.delete(topItem.id);
                  });
              }
            }

            uitrolOpmerkingenApi
              .verkennenLijst(latestRef.current.context)
              .then((res) => {
                handleRef.current?.mergeServerExploreArtifacts(res?.artefacten || [], true);
              })
              .catch(() => {
                handleRef.current?.mergeServerExploreArtifacts([], true);
              });

            wachtrijApi
              .stand(latestRef.current.context)
              .then((stand) => {
                handleRef.current?.setServerQueueStand?.(stand);
              })
              .catch(() => undefined);

            const dl = pendingDeepLinkRef.current;
            if (dl.uitrol || dl.opmerking) {
              handle.focusDeepLink?.(dl.uitrol, dl.opmerking);
            }

            return handle;
          })
          .catch(() => {
            runtimeLaden = null;
            return null;
          });
      }
      void runtimeLaden.then((h) => {
        if (h && !vernietigd) naLaden?.(h);
      });
    };

    const opSnelleKlik = (e: Event) => {
      if (handleRef.current) return;
      const doel = (e.target as HTMLElement | null)?.closest<HTMLElement>(
        '[data-action="copy-ver"], [data-quick-approve], [data-quick-resume], #btn-full-history, [data-ws-tab="explore"], [data-action="toggle"], #btn-site-notif-bell, #queue-mode-group button, #btn-group-fails, #rows-page-nav button, #page-jump-input, #btn-rows-more, #btn-rows-all, #btn-rows-collapse',
      );
      if (!doel) return;
      if (doel.id === 'btn-full-history') {
        e.preventDefault();
        latestRef.current.onOpenHistorie();
        return;
      }
      if (doel.getAttribute('data-action') === 'copy-ver') {
        e.preventDefault();
        e.stopPropagation();
        const ver = doel.getAttribute('data-ver') || '';
        if (ver && navigator.clipboard?.writeText) {
          void navigator.clipboard.writeText(ver).then(() => {
            doel.textContent = `✓ ${ver}`;
            window.setTimeout(() => {
              if (!handleRef.current) doel.textContent = ver;
            }, 1400);
          }).catch(() => undefined);
        }
        return;
      }
      const approveId = doel.getAttribute('data-quick-approve');
      if (approveId) {
        e.preventDefault();
        e.stopPropagation();
        latestRef.current.onApproveVoorstel(approveId);
        return;
      }
      const resumeId = doel.getAttribute('data-quick-resume');
      if (resumeId) {
        e.preventDefault();
        e.stopPropagation();
        latestRef.current.onResumePackage(true, resumeId);
        return;
      }
      const isExplore = doel.getAttribute('data-ws-tab') === 'explore';
      const toggleId = doel.getAttribute('data-id') || doel.closest<HTMLElement>('.ut-p-row')?.getAttribute('data-id') || '';
      const queueModeAttr = doel.getAttribute('data-queue-mode') || '';
      const controlId = doel.id || '';
      const isJumpInput = controlId === 'page-jump-input';
      if (!isJumpInput) {
        e.preventDefault();
        e.stopPropagation();
      }
      activeerVolledigeRuntime((h) => {
        if (isExplore) h.openExplore?.();
        else if (toggleId) h.expandItem?.(toggleId);
        else if (queueModeAttr || controlId) {
          h.triggerControl?.({
            id: controlId || undefined,
            queueMode: queueModeAttr || undefined,
          });
        }
      });
    };
    host.addEventListener('click', opSnelleKlik);

    let stopMerken: (() => void) | null = null;
    let merkenIdleHandle = 0;
    let merkenGebruiktIdle = false;
    const startMerkenVoorlader = () => {
      if (vernietigd) return;
      stopMerken = voorlaadUitrolMerken(() => {
        if (handleRef.current) handleRef.current.syncTheme(true);
        else tekenSnelleRijen(host, serverItemsRef.current, latestRef.current.lang, detecteerDonkereModus());
      });
    };
    const wIdle = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof wIdle.requestIdleCallback === 'function') {
      merkenGebruiktIdle = true;
      merkenIdleHandle = wIdle.requestIdleCallback(startMerkenVoorlader, { timeout: 900 });
    } else {
      merkenIdleHandle = window.setTimeout(startMerkenVoorlader, 250);
    }

    const mo = new MutationObserver(() => {
      if (handleRef.current) handleRef.current.syncTheme(false);
      else tekenSnelleRijen(host, serverItemsRef.current, latestRef.current.lang, detecteerDonkereModus());
    });
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-theme'],
    });
    const chromeEl = document.querySelector('.canonical-chrome');
    if (chromeEl) {
      mo.observe(chromeEl, {
        attributes: true,
        attributeFilter: ['class', 'data-theme'],
      });
    }

    const pasDeepLinkToe = () => {
      const dl = leesDeepLinkParams();
      pendingDeepLinkRef.current = dl;
      if (!dl.uitrol && !dl.opmerking) return;
      if (handleRef.current) {
        handleRef.current.focusDeepLink?.(dl.uitrol, dl.opmerking);
      } else {
        activeerVolledigeRuntime((h) => {
          h.focusDeepLink?.(dl.uitrol, dl.opmerking);
        });
      }
    };
    if (pendingDeepLinkRef.current.uitrol || pendingDeepLinkRef.current.opmerking) {
      pasDeepLinkToe();
    }
    window.addEventListener('popstate', pasDeepLinkToe);
    window.addEventListener('hashchange', pasDeepLinkToe);

    return () => {
      vernietigd = true;
      window.removeEventListener('popstate', pasDeepLinkToe);
      window.removeEventListener('hashchange', pasDeepLinkToe);
      host.removeEventListener('click', opSnelleKlik);
      mo.disconnect();
      if (merkenIdleHandle) {
        if (merkenGebruiktIdle && typeof wIdle.cancelIdleCallback === 'function') {
          wIdle.cancelIdleCallback(merkenIdleHandle);
        } else {
          window.clearTimeout(merkenIdleHandle);
        }
      }
      stopMerken?.();
      for (const ctrl of rowAbortControllersRef.current.values()) {
        try {
          ctrl.abort();
        } catch {
          /* ignore */
        }
      }
      rowAbortControllersRef.current.clear();
      const actieveHandle = handleRef.current;
      handleRef.current = null;
      actieveHandle?.destroy();
      delete host.dataset.utRuntimeActive;
      for (const [blobUrl, tid] of blobUrlsRef.current.entries()) {
        window.clearTimeout(tid);
        URL.revokeObjectURL(blobUrl);
      }
      blobUrlsRef.current.clear();
      host.innerHTML = '';
      if (portalHost && portalHost.parentNode) portalHost.parentNode.removeChild(portalHost);
    };
  }, []);

  useEffect(() => {
    if (handleRef.current) handleRef.current.setLang(lang);
    else tekenSnelleRijen(hostRef.current, serverItemsRef.current, lang, detecteerDonkereModus());
  }, [lang]);

  useEffect(() => {
    handleRef.current?.setRealAccounts(reeleDeelnemers);
    handleRef.current?.setCurrentUser(data.ik || null);
  }, [reeleDeelnemers, data.ik]);

  useEffect(() => {
    const changedItems = lastAppliedFingerprintRef.current !== serverItemsFingerprint;
    if (changedItems) {
      lastAppliedFingerprintRef.current = serverItemsFingerprint;
      if (handleRef.current) {
        handleRef.current.setServerReleases(serverItems);
        const dl = leesDeepLinkParams();
        if (dl.uitrol || dl.opmerking) {
          handleRef.current.focusDeepLink?.(dl.uitrol, dl.opmerking);
        }
      } else {
        tekenSnelleRijen(hostRef.current, serverItems, lang, detecteerDonkereModus());
      }
    }
    if (handleRef.current && (changedItems || typeof syncTick === 'number')) {
      wachtrijApi
        .stand(context)
        .then((stand) => handleRef.current?.setServerQueueStand?.(stand))
        .catch(() => undefined);
    }
    if (handleRef.current) {
      for (const topItem of serverItems.slice(0, 2)) {
        if (topItem.uitrolSleutel && !loadedCommentsRef.current.has(topItem.id)) {
          loadedCommentsRef.current.add(topItem.id);
          const ctrl = ensureRowAbortController(topItem.id);
          uitrolOpmerkingenApi
            .lijst(context, topItem.uitrolSleutel, { signal: ctrl.signal })
            .then((res) => {
              if (!ctrl.signal.aborted) {
                handleRef.current?.mergeServerComments(topItem.id, res.opmerkingen, res.instellingen, res.concept);
              }
            })
            .catch(() => {
              loadedCommentsRef.current.delete(topItem.id);
            });
        }
      }
    }
  }, [serverItems, serverItemsFingerprint, syncTick, context, lang]);

  return (
    <div
      id='ut-app'
      ref={hostRef}
      className='ut-recent-v3-root ut-p-shell space-y-3 min-w-0'
      data-ut-recent-v3='true'
      data-real-hub='true'
    />
  );
}
