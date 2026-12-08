// Paginabouwer — AI-patchschema, zuivere toepasser (pasAiVoorstelToe) en deterministische offline tweetalige synthesizer.
// Zuiver TypeScript zonder DOM-, React- of Node-afhankelijkheden.

import {
  kloonBladBoom,
  maakKnoopId,
  normaliseerBladBoom,
  normaliseerSiteThema,
  schoonTekst,
  standaardSiteThema,
  vindKnoop,
  type BladBoom,
  type BouwerKnoop,
  type BouwerStijl,
  type BouwerZweefStijl,
  type SiteThema,
} from './paginabouwer-model';
import { PAGINABOUWER_SECTIES, type BouwerTaal } from './paginabouwer-sjablonen';

export type AiOperatie =
  | { soort: 'voeg_sectie_toe'; sectieId?: string; knoop?: BouwerKnoop; positie?: number }
  | {
      soort: 'wijzig_knoop';
      knoopId: string;
      inhoud?: Partial<BouwerKnoop['inhoud']>;
      stijl?: Partial<BouwerStijl>;
      zweefStijl?: Partial<BouwerZweefStijl>;
    }
  | { soort: 'verwijder_knoop'; knoopId: string }
  | { soort: 'verplaats_knoop'; knoopId: string; naarIndex: number }
  | { soort: 'voeg_zandbak_toe'; titel: string; html: string; css: string; js: string; hoogte?: number }
  | { soort: 'wijzig_thema'; thema: Partial<SiteThema> };

export interface AiVoorstel {
  uitleg: string;
  operaties: AiOperatie[];
}

/** Valideert en normaliseert een ruw AI-voorstel (bijv. uit LLM-JSON). */
export function normaliseerAiVoorstel(raw: unknown): AiVoorstel | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (!Array.isArray(o.operaties)) return null;

  const operaties: AiOperatie[] = [];
  for (const item of o.operaties.slice(0, 24)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const op = item as Record<string, unknown>;
    if (op.soort === 'voeg_sectie_toe') {
      const sectieId = typeof op.sectieId === 'string' ? schoonTekst(op.sectieId, 64) : undefined;
      const knoop = op.knoop && typeof op.knoop === 'object' ? (op.knoop as BouwerKnoop) : undefined;
      const positie = typeof op.positie === 'number' && Number.isFinite(op.positie) ? Math.max(0, Math.round(op.positie)) : undefined;
      if (sectieId || knoop) operaties.push({ soort: 'voeg_sectie_toe', sectieId, knoop, positie });
    } else if (op.soort === 'wijzig_knoop' && typeof op.knoopId === 'string' && op.knoopId.trim()) {
      operaties.push({
        soort: 'wijzig_knoop',
        knoopId: schoonTekst(op.knoopId, 64),
        inhoud: op.inhoud && typeof op.inhoud === 'object' ? (op.inhoud as Partial<BouwerKnoop['inhoud']>) : undefined,
        stijl: op.stijl && typeof op.stijl === 'object' ? (op.stijl as Partial<BouwerStijl>) : undefined,
        zweefStijl:
          op.zweefStijl && typeof op.zweefStijl === 'object'
            ? (op.zweefStijl as Partial<BouwerZweefStijl>)
            : undefined,
      });
    } else if (op.soort === 'verwijder_knoop' && typeof op.knoopId === 'string' && op.knoopId.trim()) {
      operaties.push({ soort: 'verwijder_knoop', knoopId: schoonTekst(op.knoopId, 64) });
    } else if (
      op.soort === 'verplaats_knoop'
      && typeof op.knoopId === 'string'
      && op.knoopId.trim()
      && typeof op.naarIndex === 'number'
      && Number.isFinite(op.naarIndex)
    ) {
      operaties.push({
        soort: 'verplaats_knoop',
        knoopId: schoonTekst(op.knoopId, 64),
        naarIndex: Math.max(0, Math.round(op.naarIndex)),
      });
    } else if (op.soort === 'voeg_zandbak_toe') {
      operaties.push({
        soort: 'voeg_zandbak_toe',
        titel: schoonTekst(op.titel, 120) || 'Interactieve module',
        html: typeof op.html === 'string' ? op.html : '',
        css: typeof op.css === 'string' ? op.css : '',
        js: typeof op.js === 'string' ? op.js : '',
        hoogte: typeof op.hoogte === 'number' && Number.isFinite(op.hoogte) ? op.hoogte : 300,
      });
    } else if (op.soort === 'wijzig_thema' && op.thema && typeof op.thema === 'object') {
      operaties.push({ soort: 'wijzig_thema', thema: op.thema as Partial<SiteThema> });
    }
  }

  if (!operaties.length) return null;
  return {
    uitleg: schoonTekst(o.uitleg, 600) || 'AI-wijzigingen',
    operaties,
  };
}

function vindEnWijzig(
  knopen: BouwerKnoop[],
  knoopId: string,
  op: Extract<AiOperatie, { soort: 'wijzig_knoop' }>,
): boolean {
  for (let i = 0; i < knopen.length; i += 1) {
    const k = knopen[i];
    if (k.id === knoopId) {
      knopen[i] = {
        ...k,
        ...(op.inhoud ? { inhoud: { ...k.inhoud, ...op.inhoud } } : {}),
        stijl: op.stijl ? { ...k.stijl, ...op.stijl } : k.stijl,
        ...(op.zweefStijl ? { zweefStijl: { ...(k.zweefStijl ?? {}), ...op.zweefStijl } } : {}),
      };
      return true;
    }
    if (k.kinderen?.length && vindEnWijzig(k.kinderen, knoopId, op)) return true;
  }
  return false;
}

function vindEnVerwijder(knopen: BouwerKnoop[], knoopId: string): boolean {
  for (let i = 0; i < knopen.length; i += 1) {
    if (knopen[i].id === knoopId) {
      knopen.splice(i, 1);
      return true;
    }
    const kinderen = knopen[i].kinderen;
    if (kinderen?.length && vindEnVerwijder(kinderen, knoopId)) return true;
  }
  return false;
}

function vindEnVerplaats(knopen: BouwerKnoop[], knoopId: string, naarIndex: number): boolean {
  const idx = knopen.findIndex((k) => k.id === knoopId);
  if (idx >= 0) {
    const [k] = knopen.splice(idx, 1);
    const doel = Math.min(Math.max(0, naarIndex), knopen.length);
    knopen.splice(doel, 0, k);
    return true;
  }
  for (const k of knopen) {
    if (k.kinderen?.length && vindEnVerplaats(k.kinderen, knoopId, naarIndex)) return true;
  }
  return false;
}

/**
 * Past een AiVoorstel zuiver en onveranderlijk toe op BladBoom en SiteThema,
 * waarbij het resultaat altijd door normaliseerBladBoom en normaliseerSiteThema gaat.
 */
export function pasAiVoorstelToe(
  boom: BladBoom,
  voorstel: AiVoorstel,
  huidigThema?: SiteThema,
  taal: BouwerTaal = 'nl',
): { boom: BladBoom; thema: SiteThema; toegepast: number } {
  const kopie = kloonBladBoom(normaliseerBladBoom(boom));
  let thema = normaliseerSiteThema(huidigThema ?? standaardSiteThema());
  let toegepast = 0;

  for (const op of voorstel.operaties) {
    if (op.soort === 'wijzig_thema') {
      thema = normaliseerSiteThema({ ...thema, ...op.thema });
      toegepast += 1;
      continue;
    }
    if (op.soort === 'voeg_sectie_toe') {
      let nieuw: BouwerKnoop | undefined;
      if (op.sectieId) {
        const def = PAGINABOUWER_SECTIES.find((s) => s.id === op.sectieId);
        if (def) nieuw = def.bouw(taal, thema);
      }
      if (!nieuw && op.knoop) nieuw = op.knoop;
      if (!nieuw) continue;
      const pos =
        typeof op.positie === 'number' && Number.isFinite(op.positie)
          ? Math.min(Math.max(0, Math.round(op.positie)), kopie.wortels.length)
          : kopie.wortels.length;
      kopie.wortels.splice(pos, 0, nieuw);
      toegepast += 1;
      continue;
    }
    if (op.soort === 'voeg_zandbak_toe') {
      const knoop: BouwerKnoop = {
        id: maakKnoopId('znd'),
        soort: 'zandbak',
        naam: schoonTekst(op.titel, 80) || 'Zandbakmodule',
        stijl: { minHoogte: op.hoogte ?? 300, straal: thema.basisStraal },
        inhoud: {
          zandbak: {
            titel: schoonTekst(op.titel, 120) || 'Zandbakmodule',
            html: op.html,
            css: op.css,
            js: op.js,
            hoogte: op.hoogte ?? 300,
          },
        },
      };
      kopie.wortels.push(knoop);
      toegepast += 1;
      continue;
    }
    if (op.soort === 'wijzig_knoop') {
      if (vindEnWijzig(kopie.wortels, op.knoopId, op)) toegepast += 1;
      continue;
    }
    if (op.soort === 'verwijder_knoop') {
      if (vindEnVerwijder(kopie.wortels, op.knoopId)) toegepast += 1;
      continue;
    }
    if (op.soort === 'verplaats_knoop') {
      if (vindEnVerplaats(kopie.wortels, op.knoopId, op.naarIndex)) toegepast += 1;
    }
  }

  return {
    boom: normaliseerBladBoom(kopie),
    thema,
    toegepast,
  };
}

// ---------- Deterministische offline tweetalige synthesizer ----------

const kies = (taal: BouwerTaal, uk: string, nl: string): string => (taal === 'uk' ? uk : nl);

function bouwCalculatorZandbak(taal: BouwerTaal): Extract<AiOperatie, { soort: 'voeg_zandbak_toe' }> {
  const titel = kies(taal, 'Калькулятор вартості', 'Kostencalculator');
  return {
    soort: 'voeg_zandbak_toe',
    titel,
    hoogte: 310,
    html: `<div class="calc">
  <h3>${titel}</h3>
  <label>${kies(taal, 'Кількість годин / міс', 'Aantal uren / mnd')}: <strong id="uVal">20</strong>
    <input id="uren" type="range" min="5" max="120" value="20" />
  </label>
  <label>${kies(taal, 'Тариф (€ / год)', 'Tarief (€ / uur)')}: <strong id="tVal">65</strong>
    <input id="tarief" type="range" min="25" max="200" step="5" value="65" />
  </label>
  <div class="res"><span>${kies(taal, 'Орієнтовний підсумок', 'Geschat totaal')}:</span> <strong id="totaal">€ 1.300</strong></div>
</div>`,
    css: `body{margin:0;font-family:system-ui,sans-serif;background:#f8fafc;color:#0f172a;padding:16px}
.calc{background:#fff;border:1px solid #cbd5e1;border-radius:14px;padding:18px;max-width:460px;margin:0 auto}
h3{margin:0 0 12px;font-size:18px}label{display:block;font-size:14px;margin-bottom:12px}
input[type=range]{width:100%;margin-top:6px;accent-color:#2563eb}
.res{display:flex;justify-content:space-between;align-items:center;padding-top:12px;border-top:1px solid #e2e8f0;font-size:16px}
.res strong{font-size:22px;color:#2563eb}`,
    js: `const u=document.getElementById('uren'),t=document.getElementById('tarief'),uV=document.getElementById('uVal'),tV=document.getElementById('tVal'),tot=document.getElementById('totaal');
function calc(){const a=+u.value,b=+t.value;uV.textContent=a;tV.textContent=b;tot.textContent='€ '+(a*b).toLocaleString();}
u.addEventListener('input',calc);t.addEventListener('input',calc);calc();`,
  };
}

function bouwTimerZandbak(taal: BouwerTaal): Extract<AiOperatie, { soort: 'voeg_zandbak_toe' }> {
  const titel = kies(taal, 'Таймер зворотного відліку', 'Afteltimer');
  return {
    soort: 'voeg_zandbak_toe',
    titel,
    hoogte: 230,
    html: `<div class="box"><div class="lbl">${titel}</div><div class="t" id="t">25:00</div><div class="act"><button id="s">${kies(taal, 'Старт / Пауза', 'Start / Pauze')}</button><button id="r">${kies(taal, 'Скинути', 'Herstel')}</button></div></div>`,
    css: `body{margin:0;font-family:system-ui,sans-serif;background:#0f172a;color:#f8fafc;display:flex;align-items:center;justify-content:center;min-height:210px}
.box{text-align:center}.lbl{font-size:13px;opacity:.75;margin-bottom:6px}.t{font-size:42px;font-weight:800;letter-spacing:2px;margin-bottom:12px}
.act{display:flex;gap:10px;justify-content:center}button{background:#2563eb;color:#fff;border:0;border-radius:10px;padding:9px 16px;font-weight:600;cursor:pointer}
button#r{background:#334155}`,
    js: `let rest=1500,loopt=false;const el=document.getElementById('t');
function toon(){const m=String(Math.floor(rest/60)).padStart(2,'0'),s=String(rest%60).padStart(2,'0');el.textContent=m+':'+s;}
setInterval(()=>{if(loopt&&rest>0){rest--;toon();}},1000);
document.getElementById('s').onclick=()=>{loopt=!loopt;};
document.getElementById('r').onclick=()=>{loopt=false;rest=1500;toon();};toon();`,
  };
}

function bouwPeilingZandbak(taal: BouwerTaal): Extract<AiOperatie, { soort: 'voeg_zandbak_toe' }> {
  const titel = kies(taal, 'Швидке опитування', 'Snelle peiling');
  return {
    soort: 'voeg_zandbak_toe',
    titel,
    hoogte: 260,
    html: `<div class="poll"><h3>${kies(taal, 'Що для вас найважливіше на сайті?', 'Wat vindt u het belangrijkst op de site?')}</h3>
<button data-i="0">${kies(taal, 'Швидкість і простота', 'Snelheid en eenvoud')}</button>
<button data-i="1">${kies(taal, 'Повний контроль даних (BYOS)', 'Volledig gegevenseigendom (BYOS)')}</button>
<button data-i="2">${kies(taal, 'ШІ-інструменти та віджети', 'AI-hulpmiddelen en modules')}</button>
<div class="stat" id="stat"></div></div>`,
    css: `body{margin:0;font-family:system-ui,sans-serif;background:#fff;color:#0f172a;padding:16px}
.poll{border:1px solid #cbd5e1;border-radius:12px;padding:16px;max-width:480px;margin:0 auto}
h3{margin:0 0 10px;font-size:16px}button{display:block;width:100%;text-align:left;margin:6px 0;padding:10px 12px;border-radius:8px;border:1px solid #cbd5e1;background:#f8fafc;cursor:pointer;font-weight:600}
button:hover{border-color:#2563eb;background:#eff6ff}.stat{margin-top:10px;font-size:13px;color:#475569}`,
    js: `const stem=[4,7,5];function toon(){const tot=stem.reduce((a,b)=>a+b,0);document.getElementById('stat').textContent=stem.map((n,i)=>'#'+(i+1)+': '+Math.round(n*100/tot)+'%').join(' · ');}
document.querySelectorAll('button[data-i]').forEach(b=>b.onclick=()=>{stem[+b.dataset.i]++;toon();});toon();`,
  };
}

/**
 * Deterministische offline tweetalige AI-synthesizer (uk + nl).
 * Werkt altijd zonder externe API-sleutels.
 */
export function synthetiseerAiVoorstel(invoer: {
  opdracht: string;
  boom: BladBoom;
  geselecteerdId?: string | null;
  taal: BouwerTaal;
}): AiVoorstel {
  const taal = invoer.taal;
  const tekst = schoonTekst(invoer.opdracht, 1500);
  const laag = tekst.toLowerCase();

  // 1. Interactieve zandbak-widgets
  if (/(калькулятор|розрахунок|calculator|rekenmachine|kosten|prijsberekening)/i.test(laag)) {
    return {
      uitleg: kies(
        taal,
        'Додано інтерактивний калькулятор вартості в ізольованій пісочниці.',
        'Interactieve kostencalculator toegevoegd in geïsoleerde zandbak.',
      ),
      operaties: [bouwCalculatorZandbak(taal)],
    };
  }
  if (/(таймер|годинник|timer|klok|aftel|pomodoro)/i.test(laag)) {
    return {
      uitleg: kies(
        taal,
        'Додано інтерактивний таймер у пісочниці.',
        'Interactieve afteltimer toegevoegd in zandbak.',
      ),
      operaties: [bouwTimerZandbak(taal)],
    };
  }
  if (/(опитування|графік|діаграма|peiling|poll|grafiek|widget|віджет|інтерактив|interactie|zandbak|пісочниц)/i.test(laag)) {
    return {
      uitleg: kies(
        taal,
        'Додано інтерактивний віджет опитування в пісочниці.',
        'Interactieve peilingmodule toegevoegd in zandbak.',
      ),
      operaties: [bouwPeilingZandbak(taal)],
    };
  }

  // 2. Thema / kleuren / donkere modus
  if (/(темн|нічн|donker|dark)/i.test(laag)) {
    return {
      uitleg: kies(
        taal,
        'Увімкнено контрастну темну палітру теми.',
        'Contrastrijk donker kleurenpalet ingesteld.',
      ),
      operaties: [
        {
          soort: 'wijzig_thema',
          thema: {
            modus: 'donker',
            achtergrond: '#0f172a',
            oppervlak: '#1e293b',
            tekst: '#f8fafc',
            gedempt: '#cbd5e1',
            primair: '#38bdf8',
          },
        },
      ],
    };
  }
  if (/(світл|licht|light|палітр|тема|thema|колір|kleur)/i.test(laag)) {
    const groen = /(зелен|groen|smaragd)/i.test(laag);
    return {
      uitleg: kies(
        taal,
        'Оновлено кольорову палітру та тему сайту.',
        'Kleurpalet en thema van de site bijgewerkt.',
      ),
      operaties: [
        {
          soort: 'wijzig_thema',
          thema: {
            modus: 'licht',
            achtergrond: '#ffffff',
            oppervlak: '#f8fafc',
            tekst: '#0f172a',
            gedempt: '#475569',
            primair: groen ? '#0f766e' : '#2563eb',
            secundair: groen ? '#16a34a' : '#0ea5e9',
          },
        },
      ],
    };
  }

  // 3. Geselecteerde knoop herschrijven / inkorten
  if (invoer.geselecteerdId) {
    const knoop = vindKnoop(invoer.boom, invoer.geselecteerdId);
    if (knoop && /(скорот|перепиш|покращ|замін|herschrijf|korter|verbeter|tekst)/i.test(laag)) {
      const huidige = knoop.inhoud.tekst || knoop.inhoud.label || '';
      const nieuwTekst = /(скорот|korter)/i.test(laag) && huidige.length > 48
        ? `${huidige.slice(0, 48).trim()}…`
        : kies(
            taal,
            'Чітке рішення під вашим повним контролем — швидко, прозоро й без зайвого.',
            'Heldere oplossing volledig in eigen beheer — snel, transparant en zonder omhaal.',
          );
      return {
        uitleg: kies(
          taal,
          'Оновлено текст вибраного елемента.',
          'Tekst van het geselecteerde element bijgewerkt.',
        ),
        operaties: [
          {
            soort: 'wijzig_knoop',
            knoopId: knoop.id,
            inhoud: knoop.soort === 'knop' ? { label: nieuwTekst.slice(0, 40) } : { tekst: nieuwTekst },
          },
        ],
      };
    }
  }

  // 4. Gestructureerde secties herkennen
  if (/(тариф|цін|пакет|prijs|prijzen|pakket|abonnement)/i.test(laag)) {
    return {
      uitleg: kies(taal, 'Додано секцію тарифних планів.', 'Prijzentabel toegevoegd.'),
      operaties: [{ soort: 'voeg_sectie_toe', sectieId: 'prijzen_tabel' }],
    };
  }
  if (/(faq|питан|запитан|відповід|vragen|veelgestelde)/i.test(laag)) {
    return {
      uitleg: kies(taal, 'Додано блок частих запитань (FAQ).', 'Veelgestelde vragen (FAQ) toegevoegd.'),
      operaties: [{ soort: 'voeg_sectie_toe', sectieId: 'faq_accordeon' }],
    };
  }
  if (/(контакт|форм|заявк|зворотн|contact|formulier|aanvraag)/i.test(laag)) {
    return {
      uitleg: kies(taal, 'Додано контактну форму.', 'Contactformulier toegevoegd.'),
      operaties: [{ soort: 'voeg_sectie_toe', sectieId: 'contact_formulier' }],
    };
  }
  if (/(герой|перший екран|шапк|головн|held|hero|banner|intro)/i.test(laag)) {
    return {
      uitleg: kies(taal, 'Додано перший екран (Hero) на початок сторінки.', 'Held-sectie bovenaan de pagina toegevoegd.'),
      operaties: [{ soort: 'voeg_sectie_toe', sectieId: 'held_klassiek', positie: 0 }],
    };
  }
  if (/(галере|портфоліо|робот|galerij|portfolio|project)/i.test(laag)) {
    return {
      uitleg: kies(taal, 'Додано галерею проєктів.', 'Projectengalerij toegevoegd.'),
      operaties: [{ soort: 'voeg_sectie_toe', sectieId: 'galerij_raster' }],
    };
  }
  if (/(cms|колекц|повторювач|каталог|collectie|herhaler|catalogus)/i.test(laag)) {
    return {
      uitleg: kies(taal, 'Додано динамічний список CMS.', 'Dynamische CMS-herhaler toegevoegd.'),
      operaties: [{ soort: 'voeg_sectie_toe', sectieId: 'cms_herhaler_kaarten' }],
    };
  }
  if (/(портал|служб|швидк|portaal|diensten|snelkoppeling)/i.test(laag)) {
    return {
      uitleg: kies(taal, 'Додано блок швидкого доступу до служб.', 'Portaal-snelkoppelingen toegevoegd.'),
      operaties: [{ soort: 'voeg_sectie_toe', sectieId: 'portaal_snelblok' }],
    };
  }
  if (/(заклик|кнопк|cta|oproep)/i.test(laag)) {
    return {
      uitleg: kies(taal, 'Додано банер заклику до дії.', 'Oproepstrook (CTA) toegevoegd.'),
      operaties: [{ soort: 'voeg_sectie_toe', sectieId: 'cta_strook' }],
    };
  }

  // Fallback: altijd een bruikbare sectie op basis van de prompt
  return {
    uitleg: kies(
      taal,
      'Додано триколонкову секцію переваг відповідно до вашого запиту.',
      'Sectie met drie dienstenkaarten toegevoegd op basis van uw opdracht.',
    ),
    operaties: [{ soort: 'voeg_sectie_toe', sectieId: 'diensten_3kol' }],
  };
}
