// SITEBOUWER-001 — чисті операції ШІ-помічника (патчі дерева блоків / віджетів пісочниці) та детермінований синтез для живого прев’ю.
// Pure module (без node:* і DOM): один код перевіряє пропозицію як на сервері, так і в браузері перед застосуванням.
import {
  maakId,
  valideerPagina,
  wijzigElement,
  verwijderElement,
  type BouwerTaal,
  type ElementStijl,
  type SiteElement,
  type SitePagina,
  type SiteSectie,
  type SiteThemaTokens,
} from './sitebouwer-model';
import { maakNieuwElement, maakSectieVanSjabloon, themaVoor } from './sitebouwer-sjablonen';

export type SiteAiOperatie =
  | { actie: 'voeg_sectie_toe'; sjabloonId?: string; sectie?: SiteSectie; index?: number }
  | { actie: 'vervang_sectie'; sectieId: string; sectie: SiteSectie }
  | { actie: 'wijzig_element'; elementId: string; patch: Partial<Pick<SiteElement, 'tekst' | 'subtekst' | 'alt' | 'niveau'>> & { stijl?: Partial<ElementStijl> } }
  | { actie: 'verwijder_element'; elementId: string }
  | { actie: 'wijzig_thema'; themaPatch: Partial<SiteThemaTokens> }
  | { actie: 'zet_zandbak_widget'; sectieId?: string; titel: string; html: string; css: string; js: string; hoogtePx?: number }
  | { actie: 'verbeter_indeling'; sectieId: string; stijlVariant?: 'rustig' | 'compact' | 'kaart-raster' };

export interface SiteAiVoorstel {
  samenvatting: string;
  operaties: SiteAiOperatie[];
}

function kloon<T>(waarde: T): T {
  return JSON.parse(JSON.stringify(waarde)) as T;
}

/**
 * Застосовує ШІ-пропозицію до копії сторінки й теми без мутації вихідних об’єктів.
 * Повертає готовий кандидат для живого прев’ю («Застосувати / Відкотити») або список помилок валідації.
 */
export function pasAiVoorstelToe(
  pagina: SitePagina,
  thema: SiteThemaTokens,
  voorstel: SiteAiVoorstel,
  taal: BouwerTaal = 'uk',
): { ok: boolean; pagina: SitePagina; thema: SiteThemaTokens; fouten: string[] } {
  let volgendPagina = kloon(pagina);
  let volgendThema = kloon(thema);

  if (!voorstel || !Array.isArray(voorstel.operaties) || voorstel.operaties.length === 0) {
    return { ok: false, pagina: volgendPagina, thema: volgendThema, fouten: ['AI_VOORSTEL_LEEG'] };
  }

  for (const op of voorstel.operaties.slice(0, 12)) {
    switch (op.actie) {
      case 'voeg_sectie_toe': {
        const nieuw = op.sectie ? kloon(op.sectie) : maakSectieVanSjabloon(op.sjabloonId || 'voordelen-drie', taal, volgendThema);
        if (!nieuw.id) nieuw.id = maakId('sec');
        const idx = typeof op.index === 'number' && op.index >= 0 && op.index <= volgendPagina.secties.length
          ? op.index
          : Math.max(0, volgendPagina.secties.length - (volgendPagina.secties[volgendPagina.secties.length - 1]?.semantiek === 'footer' ? 1 : 0));
        volgendPagina.secties.splice(idx, 0, nieuw);
        break;
      }
      case 'vervang_sectie': {
        const idx = volgendPagina.secties.findIndex((s) => s.id === op.sectieId);
        if (idx >= 0 && op.sectie) {
          volgendPagina.secties[idx] = { ...kloon(op.sectie), id: op.sectieId };
        }
        break;
      }
      case 'wijzig_element': {
        volgendPagina.secties = wijzigElement(volgendPagina.secties, op.elementId, (el) => ({
          ...el,
          tekst: op.patch.tekst !== undefined ? op.patch.tekst : el.tekst,
          subtekst: op.patch.subtekst !== undefined ? op.patch.subtekst : el.subtekst,
          alt: op.patch.alt !== undefined ? op.patch.alt : el.alt,
          niveau: op.patch.niveau !== undefined ? op.patch.niveau : el.niveau,
          stijl: op.patch.stijl ? { ...el.stijl, ...op.patch.stijl } : el.stijl,
        }));
        break;
      }
      case 'verwijder_element': {
        volgendPagina.secties = verwijderElement(volgendPagina.secties, op.elementId);
        break;
      }
      case 'wijzig_thema': {
        volgendThema = { ...volgendThema, ...op.themaPatch };
        break;
      }
      case 'zet_zandbak_widget': {
        const widget = maakNieuwElement('widget-zandbak', taal, volgendThema);
        widget.naam = op.titel || widget.naam;
        widget.zandbak = {
          html: String(op.html || '').slice(0, 24_000),
          css: String(op.css || '').slice(0, 24_000),
          js: String(op.js || '').slice(0, 16_000),
          hoogtePx: Math.min(1200, Math.max(80, Number(op.hoogtePx || 220))),
        };
        if (op.sectieId && volgendPagina.secties.some((s) => s.id === op.sectieId)) {
          volgendPagina.secties = volgendPagina.secties.map((s) =>
            s.id === op.sectieId ? { ...s, kinderen: [...s.kinderen, widget] } : s);
        } else {
          const sec: SiteSectie = {
            id: maakId('sec'),
            naam: op.titel || (taal === 'uk' ? 'Інтерактивний віджет ШІ' : 'Interactieve AI-widget'),
            semantiek: 'section',
            indeling: 'kolom',
            maxBreedtePx: 980,
            minHoogtePx: 220,
            paddingY: 40,
            paddingX: 28,
            gapPx: 16,
            achtergrond: volgendThema.achtergrond,
            tekstKleur: volgendThema.tekst,
            kinderen: [widget],
          };
          const idx = Math.max(0, volgendPagina.secties.length - (volgendPagina.secties[volgendPagina.secties.length - 1]?.semantiek === 'footer' ? 1 : 0));
          volgendPagina.secties.splice(idx, 0, sec);
        }
        break;
      }
      case 'verbeter_indeling': {
        volgendPagina.secties = volgendPagina.secties.map((s) => {
          if (s.id !== op.sectieId) return s;
          if (op.stijlVariant === 'compact') {
            return { ...s, paddingY: 32, gapPx: 14, indeling: s.kinderen.length >= 2 ? 'raster' : 'kolom', kolommen: Math.min(3, Math.max(1, s.kinderen.length)) };
          }
          if (op.stijlVariant === 'kaart-raster') {
            return { ...s, paddingY: 56, gapPx: 22, indeling: 'raster', kolommen: Math.min(3, Math.max(2, s.kinderen.length)) };
          }
          return { ...s, paddingY: 64, paddingX: 32, gapPx: 24, maxBreedtePx: 1120 };
        });
        break;
      }
    }
  }

  const check = valideerPagina(volgendPagina);
  return { ok: check.ok, pagina: volgendPagina, thema: volgendThema, fouten: check.fouten };
}

/**
 * Детермінований офлайн-синтезатор ШІ-правок (працює без зовнішніх ключів і як надійний fallback).
 */
export function synthetiseerOfflineAiVoorstel(invoer: {
  opdracht: string;
  pagina: SitePagina;
  thema: SiteThemaTokens;
  geselecteerdSectieId?: string | null;
  geselecteerdElementId?: string | null;
  modus?: 'blokken' | 'zandbak';
  taal?: BouwerTaal;
}): SiteAiVoorstel {
  const taal = invoer.taal ?? 'uk';
  const tekst = invoer.opdracht.toLowerCase();

  // Режим пісочниці: створюємо інтерактивний HTML/CSS/JS віджет
  if (invoer.modus === 'zandbak' || /калькулятор|віджет|widget|calculator|таймер|timer|конвертер/.test(tekst)) {
    const isTimer = /таймер|відлік|timer|countdown/.test(tekst);
    if (isTimer) {
      return {
        samenvatting: taal === 'uk'
          ? 'Створено інтерактивний віджет зворотного відліку в ізольованій пісочниці.'
          : 'Interactieve aftelwidget gemaakt in geïsoleerde zandbak.',
        operaties: [{
          actie: 'zet_zandbak_widget',
          sectieId: invoer.geselecteerdSectieId || undefined,
          titel: taal === 'uk' ? 'Таймер запуску' : 'Lanceringstimer',
          html: `<div class="tm"><strong>${taal === 'uk' ? 'До старту пропозиції' : 'Tot aan de start'}</strong><div id="klok" class="klok">02:45:00</div><button id="pause" type="button">${taal === 'uk' ? 'Пауза / Старт' : 'Pauze / Start'}</button></div>`,
          css: `.tm{font-family:system-ui,sans-serif;padding:22px;border-radius:16px;background:${invoer.thema.oppervlak};color:${invoer.thema.tekst};border:1px solid ${invoer.thema.rand};display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:14px}.klok{font-size:28px;font-weight:800;font-variant-numeric:tabular-nums;color:${invoer.thema.primair}}button{padding:10px 16px;border-radius:10px;border:0;background:${invoer.thema.primair};color:#fff;font-weight:600;cursor:pointer}`,
          js: `let sec=9900,aan=true;const el=document.getElementById('klok');setInterval(()=>{if(!aan)return;sec=Math.max(0,sec-1);const h=String(Math.floor(sec/3600)).padStart(2,'0'),m=String(Math.floor((sec%3600)/60)).padStart(2,'0'),s=String(sec%60).padStart(2,'0');el.textContent=h+':'+m+':'+s;},1000);document.getElementById('pause').addEventListener('click',()=>{aan=!aan;});`,
          hoogtePx: 120,
        }],
      };
    }
    const w = maakNieuwElement('widget-zandbak', taal, invoer.thema);
    return {
      samenvatting: taal === 'uk'
        ? 'Додано інтерактивний калькулятор у безпечній пісочниці без доступу до основної сторінки.'
        : 'Interactieve calculator toegevoegd in veilige zandbak.',
      operaties: [{
        actie: 'zet_zandbak_widget',
        sectieId: invoer.geselecteerdSectieId || undefined,
        titel: w.naam || 'Calculator',
        html: w.zandbak!.html,
        css: w.zandbak!.css,
        js: w.zandbak!.js,
        hoogtePx: w.zandbak!.hoogtePx,
      }],
    };
  }

  // Зміна теми / палітри
  if (/темн|dark|ноч|ніч|donker|неон|neon/.test(tekst)) {
    const t = themaVoor(/неон|neon/.test(tekst) ? 'nacht-neon' : 'grafiet-studio');
    return {
      samenvatting: taal === 'uk' ? `Перемкнено оформлення на темну тему «${t.naam}».` : `Ontwerp omgezet naar donker thema «${t.naam}».`,
      operaties: [{ actie: 'wijzig_thema', themaPatch: t }],
    };
  }
  if (/світл|біл|licht|мінімал|minimaal|зелен|смарагд|nat/.test(tekst)) {
    const t = themaVoor(/зелен|смарагд|nat/.test(tekst) ? 'smaragd-natuur' : 'harmony-warm');
    return {
      samenvatting: taal === 'uk' ? `Оновлено палітру сайту на «${t.naam}».` : `Kleurenpalet bijgewerkt naar «${t.naam}».`,
      operaties: [{ actie: 'wijzig_thema', themaPatch: t }],
    };
  }

  // Покращення макета вибраного розділу
  if (invoer.geselecteerdSectieId && /макет|покращ|вирівн|layout|verbeter|сітк|raster|компакт/.test(tekst)) {
    const varVariant = /компакт|compact/.test(tekst) ? 'compact' : /сітк|карт|raster|kaart/.test(tekst) ? 'kaart-raster' : 'rustig';
    return {
      samenvatting: taal === 'uk' ? 'Покращено відступи, вирівнювання та сітку вибраного розділу.' : 'Witruimte en indeling van de gekozen sectie verbeterd.',
      operaties: [{ actie: 'verbeter_indeling', sectieId: invoer.geselecteerdSectieId, stijlVariant: varVariant }],
    };
  }

  // Правка тексту вибраного елемента
  if (invoer.geselecteerdElementId && /текст|заголов|кнопк|перепис|коротш|текст|tekst|knop|titel/.test(tekst)) {
    return {
      samenvatting: taal === 'uk' ? 'Оновлено формулювання вибраного елемента у виразному стилі.' : 'Tekst van het gekozen element aangescherpt.',
      operaties: [{
        actie: 'wijzig_element',
        elementId: invoer.geselecteerdElementId,
        patch: {
          tekst: taal === 'uk' ? 'Чіткий результат за лічені хвилини' : 'Direct resultaat zonder omwegen',
        },
      }],
    };
  }

  // Визначення типу нової секції за ключовими словами
  let sjabloonId = 'voordelen-drie';
  if (/тариф|цін|прайс|tarief|prijs|pakket/.test(tekst)) sjabloonId = 'tarieven-drie';
  else if (/faq|питан|vraag|vragen/.test(tekst)) sjabloonId = 'veelgestelde-vragen';
  else if (/контакт|форм|заявк|contact|formulier/.test(tekst)) sjabloonId = 'contact-formulier';
  else if (/відгук|клієнт|ervaring|review/.test(tekst)) sjabloonId = 'ervaringen';
  else if (/галере|фото|робіт|galerij|project/.test(tekst)) sjabloonId = 'galerij-raster';
  else if (/про нас|компан|over ons/.test(tekst)) sjabloonId = 'over-ons';
  else if (/герой|банер|головн|hero|banner/.test(tekst)) sjabloonId = 'held-modern';

  return {
    samenvatting: taal === 'uk'
      ? `Додано готовий структурований розділ (${sjabloonId}) у стилі вашого бренду.`
      : `Gestructureerde sectie (${sjabloonId}) in uw merkstijl toegevoegd.`,
    operaties: [{ actie: 'voeg_sectie_toe', sjabloonId }],
  };
}
