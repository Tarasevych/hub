// Toestand van de twee ruimtes (vlag tech-ruimtes-v2). Eén bron voor wisselknop, startvenster en «Доступ і терміни».
// Versheid tussen subdomeinen: geen 60 s wachten maar elke 15 s zolang het tabblad zichtbaar is, plus meteen bij focus/zichtbaar
// worden en bij een bericht van een ander tabblad (BroadcastChannel, zelfde origin). Na elke wijziging ook de oude tech-status
// vernieuwen, zodat de band en html[data-tech] meteen (zonder herladen) meegaan.
import { useSyncExternalStore } from 'react';
import { CANONICAL_AUTH_CHANGE } from '../../canoniek-gebeurtenissen';
import { zetWeergaveRuimte } from '../../gedeelde-voorkeuren';
import { bewaarTabOverdracht } from '../../tab-context';
import { zijbalkRuimte } from '../../zijbalk-voorkeuren';
import { ruimtesApi, type Ruimte, type RuimtesStatus, type TermijnModus } from '../ruimtes-api';
import { techSynchroniseerRuimte, techVernieuwen } from '../tech-opslag';
import { gebruikerKoosPrive, huidigeRuimte, meldGebruikerWissel, meldRuimte, ruimteVanStatus, zetGebruikerPrive } from './ruimte-signaal';

export type RuimtesToestand = { geladen: boolean; status: RuimtesStatus | null; bezig: '' | 'wisselen' | 'starten' | 'beeindigen' | 'verlengen' | 'pauzeren'; fout: string; nu: number; uitleg: string };
let toestand: RuimtesToestand = { geladen: false, status: null, bezig: '', fout: '', nu: Date.now(), uitleg: '' };
const luisteraars = new Set<() => void>();
// Na elke wijziging: welke ruimte is actief? Bij een wissel maakt ruimte-signaal alle ruimte-afhankelijke toestand leeg.
// UPD-008: meldSignaal = false tijdens optimistische updates vóórdat de server de wissel bevestigt, zodat e-mail/cloud nooit in de oude ruimte herladen.
const zet = (x: Partial<RuimtesToestand>, meldSignaal = true) => { toestand = { ...toestand, ...x, nu: Date.now() }; luisteraars.forEach((f) => f()); if (meldSignaal && 'status' in x) meldRuimte(ruimteVanStatus(toestand.status)); };
export const ruimtesToestand = () => toestand;
export const useRuimtes = () => useSyncExternalStore((f) => { luisteraars.add(f); return () => { luisteraars.delete(f); }; }, () => toestand, () => toestand);

  // P2-5 (QA-004): een stil tabblad hoort geen 20 achtergrondverzoeken per minuut te sturen; BroadcastChannel, focus en mr-ruimte-antwoord vangen wissels meteen op.
  export const POLL_MS = 60_000;
let kanaal: BroadcastChannel | null = null;
let ruimtesVolgnummer = 0;
let ruimtesInVlucht: { volgnummer: number; taak: Promise<void> } | null = null;
let laatsteRuimtesSync = 0;
let laatsteRuimteBijSync: Ruimte = 'prive';
const meld = () => { try { kanaal?.postMessage({ t: 'ruimtes' }); } catch { /* geen kanaal: poll vangt het op */ } };
const code = (e: unknown) => String((e as Error)?.message || 'FOUT');
const synchroniseerSchil = (naar: Ruimte, sessie: RuimtesStatus['sessie'] | null = null, actieBron = false) => {
  const menuRuimte = naar === 'technisch' ? 'technisch' : 'gebruiker';
  zetWeergaveRuimte(menuRuimte);
  zijbalkRuimte(menuRuimte);
  techSynchroniseerRuimte(naar, sessie, { actie: actieBron });
};

export async function ruimtesVernieuwen(): Promise<void> {
  if (ruimtesInVlucht && ruimtesInVlucht.volgnummer === ruimtesVolgnummer) return ruimtesInVlucht.taak;
  const v = ++ruimtesVolgnummer;
  let taak: Promise<void> | null = null;
  taak = (async () => {
    try {
      const s = await ruimtesApi.status();
      if (v !== ruimtesVolgnummer) return;
      if (s.aan) {
        zetGebruikerPrive(s.actief === 'prive');
        synchroniseerSchil(s.actief, s.sessie, false);
      }
      laatsteRuimtesSync = Date.now();
      laatsteRuimteBijSync = s.aan ? s.actief : 'prive';
      zet({ geladen: true, status: s, fout: '' });
    } catch (e) {
      if (v !== ruimtesVolgnummer) return;
      const st = Number((e as { status?: number })?.status || 0);
      zet({ geladen: true, ...(st === 401 || st === 403 || st === 404 ? { status: null } : {}), fout: st >= 500 || !st ? 'NETWERK' : String((e as { code?: string })?.code || (e as Error)?.message || `HTTP ${st}`) });
    } finally {
      if (ruimtesInVlucht?.taak === taak) ruimtesInVlucht = null;
    }
  })();
  ruimtesInVlucht = { volgnummer: v, taak };
  return taak;
}
async function actie(soort: RuimtesToestand['bezig'], f: () => Promise<RuimtesStatus>): Promise<RuimtesStatus> {
  ruimtesVolgnummer += 1;
  zet({ bezig: soort, fout: '', uitleg: '' }, false); laatsteActie = Date.now();
  try {
    const s = await f();
    ruimtesVolgnummer += 1;
    if (s.aan) synchroniseerSchil(s.actief, s.sessie, true);
    laatsteRuimtesSync = Date.now();
    laatsteRuimteBijSync = s.aan ? s.actief : 'prive';
    zet({ status: s, bezig: '' }, false);
    meld();
    await techVernieuwen();
    if (s.aan) synchroniseerSchil(s.actief, s.sessie, false);
    // UPD-008: сигнал зміни простору для пошти, хмари й лічильників іде ТІЛЬКИ після того, як сервер зафіксував новий простір і techVernieuwen() узгодив оболонку.
    meldRuimte(ruimteVanStatus(s));
    return s;
  }
  catch (e) { zet({ bezig: '', fout: code(e) }, false); throw e; }
  finally { laatsteActie = Date.now(); }
}
/** Wisselen zonder herladen: optimistisch tonen, server bevestigt (of zet terug). */
export async function wissel(naar: Ruimte): Promise<RuimtesStatus> {
  const oud = toestand.status;
  const wasPrive = gebruikerKoosPrive();
  bewaarTabOverdracht();
  // UPD-007: фіксуємо вибір користувача ще до techVernieuwen() усередині actie(), інакше TechPoort одразу поверне вкладку в технічний простір.
  zetGebruikerPrive(naar === 'prive');
  synchroniseerSchil(naar, oud?.sessie ?? null, true);
  // RUIMTE-WEERGAVE-001 + UPD-008: wisselen = alleen wat dit tabblad toont; optimistisch zonder meldRuimte zodat de post pas ná serverbevestiging herlaadt.
  if (oud) zet({ status: { ...oud, actief: naar, pauze: naar === 'technisch' ? false : oud.pauze } }, false);
  try {
    const s = await actie('wisselen', () => ruimtesApi.wisselen(naar));
    bewaarTabOverdracht();
    meldGebruikerWissel(naar);
    return s;
  } catch (e) {
    zetGebruikerPrive(wasPrive);
    if (oud) {
      synchroniseerSchil(oud.actief, oud.sessie, true);
      zet({ status: oud }, false);
    }
    throw e;
  }
}
/** «Пауза» / «Продовжити»: de hele technische sessie van deze aanmelding (alle tabbladen, AI volgens zijn regel «bij pauze»). */
export const pauzeer = (aan: boolean) => { if (!aan) zetGebruikerPrive(false); return actie('pauzeren', () => ruimtesApi.pauzeren(aan)); };
export const starten = (modus: TermijnModus, reden: string, minuten?: number) => { zetGebruikerPrive(false); return actie('starten', () => ruimtesApi.starten(modus, reden, minuten)); };
export const verlengen = (minuten: number, soort: 'bijtellen' | 'vervangen') => actie('verlengen', () => ruimtesApi.verlengen(minuten, soort));
export const termijnWijzigen = (modus: 'tot-technisch-einde' | 'tot-site-uitloggen', reden?: string) => actie('verlengen', () => ruimtesApi.termijn(modus, reden));
export const beeindigen = () => actie('beeindigen', () => ruimtesApi.beeindigen());

/**
 * Ruimtes-scheiding: mag de technische ruimte nu nog? Vraagt de controle-route (200 | 401 | 403 {error, uitleg:{uk,nl}}). Bij een
 * weigering: de Oekraïense (of Nederlandse) uitleg tonen en de status vernieuwen (de wissel valt dan terug naar de gewone ruimte).
 */
let controleBezig = false;
let laatsteActie = 0;
const RUIMTE_CODES = /^(SITE_SESSIE_WEG|ACCOUNT_NIET_ACTIEF|GEEN_TECH_SESSIE|VERLOPEN|GRENS_VOORBIJ|PAUZE|NIET_GEBONDEN|TECH_PROFILE_OFF|TECH_[A-Z_]+)$/;
export async function ruimteControle(taal: 'uk' | 'nl' = 'uk'): Promise<void> {
  if (controleBezig || !toestand.status?.aan || toestand.bezig || huidigeRuimte() !== 'technisch') return;
  controleBezig = true;
  try { await ruimtesApi.controle(); if (toestand.uitleg) zet({ uitleg: '' }); }
  catch (e) {
    const st = Number((e as { status?: number })?.status || 0);
    const d = (e as { data?: { uitleg?: { uk?: string; nl?: string } } })?.data;
    if (st === 401 || st === 403) { zet({ uitleg: String(d?.uitleg?.[taal] || d?.uitleg?.uk || (taal === 'uk' ? 'Технічний простір зараз недоступний.' : 'De technische ruimte is nu niet beschikbaar.')) }); await ruimtesVernieuwen(); }
  } finally { controleBezig = false; }
}
export const uitlegWeg = () => zet({ uitleg: '' });

let gestart = false;
export function startRuimtes(): void {
  if (gestart || typeof window === 'undefined') return;
  gestart = true;
  try { kanaal = typeof BroadcastChannel === 'function' ? new BroadcastChannel('mr-ruimtes') : null; if (kanaal) kanaal.onmessage = () => { void ruimtesVernieuwen(); void techVernieuwen(); }; } catch { kanaal = null; }
  void ruimtesVernieuwen();
  const zichtbaar = () => {
    if (document.hidden) return;
    const ruimteNu = huidigeRuimte();
    if (!toestand.geladen || toestand.fout || ruimteNu !== laatsteRuimteBijSync || Date.now() - laatsteRuimtesSync >= 60_000) {
      void ruimtesVernieuwen();
      void ruimteControle();
    }
  };
  // Een 401/403 van een ruimte-API of een kop X-Ruimte die niet past bij wat de pagina denkt: meteen controleren.
  window.addEventListener('mr-ruimte-antwoord', (ev) => {
    const d = (ev as CustomEvent<{ status: number; ruimte: string | null; pad: string; code?: string }>).detail;
    // Niet tijdens een eigen actie (wisselen/starten: de status is dan even optimistisch) en niet kort daarna.
    if (!d || d.pad.includes('/ruimtes/') || toestand.bezig || Date.now() - laatsteActie < 4000) return;
    if (huidigeRuimte() === 'prive') {
      if (d.ruimte === 'technisch') void ruimtesVernieuwen();
      return;
    }
    const mis = d.ruimte === 'prive';
    const weigering = d.status === 401 || (d.status === 403 && RUIMTE_CODES.test(String(d.code || '')));
    if (mis || weigering) void ruimteControle();
  });
  document.addEventListener('visibilitychange', zichtbaar);
  window.addEventListener('focus', zichtbaar);
  window.addEventListener(CANONICAL_AUTH_CHANGE, () => { void ruimtesVernieuwen(); });
  // Alleen pollen waar het nodig is: een technische ruimte die loopt, of de pagina staat er nu in. Anders dekken de
  // zichtbaarheids-, focus- en kanaalmeldingen hierboven het af; op de telefoon scheelt dat elke 15 s een verzoek en een herrender.
  window.setInterval(() => { if (!document.hidden && (toestand.status?.aan || huidigeRuimte() === 'technisch')) void ruimtesVernieuwen(); }, POLL_MS);
  window.setInterval(() => { if (toestand.status?.aan) zet({}); }, 15_000); // resterende tijd bijwerken (alleen tijdens een actieve ruimte)
}
