// Міст даних між живими маршрутами сервера Mijn Ruimte та блоком «Останні розгортання» v3 (UITROL-007).
// Перетворює справжні запуски (Run), обірвані спроби (PogingUit), пропозиції (Voorstel), журнали встановлення
// (/api/owner/uitrol/run/regels) та коментарі (/api/owner/uitrol/opmerkingen/*) у живу модель робочого простору.

import { api } from '../../platform/client';
import type {
  OndertekendLeesBewijs,
  UitrolDiscussieInstellingen,
  UitrolOpmerking,
  UitrolOpmerkingVersie,
  UitrolToon,
  UitrolVerkennenArtefact,
} from '../../../shared/uitrol-opmerkingen';
import { etappeTekst, pogingActie, pogingOorzaak, type PogingUit } from '../../../shared/uitrol-pogingen';
import {
  datum,
  duur,
  mb,
  methodeTekst,
  runDuur,
  subTijden,
  tijdKort,
  tr,
  type Lang,
  type Overzicht,
  type Regel,
  type Run,
  type Voorstel,
} from '../types';

export type RuntimeLogRegel = {
  nr: number;
  time: string;
  tag: string;
  lvl: 'info' | 'ok' | 'warn' | 'error';
  text: string;
};

export type RuntimeReleaseItem = {
  id: string;
  uitrolSleutel: string;
  rawRunId?: string;
  voorstelId?: string;
  isRealServerItem: boolean;
  seq: number;
  version: string;
  kind: 'klaar' | 'bezig' | 'wacht' | 'wachtrij' | 'pauze' | 'mislukt' | 'afgebroken' | 'ingehaald';
  statusLabel: string;
  stageIndex: number;
  stageSub: string;
  pct: number;
  source: string;
  sourceBrand: string;
  method: string;
  preparer: string;
  author: string;
  agent: string;
  agentLabel: string;
  approver: string;
  when: string;
  duration: string;
  size: string;
  commit: string;
  commitRemote: boolean;
  gitBranch: string;
  sha256: string;
  tests: string;
  risk: string;
  summary: string;
  stepTimes: string[];
  stepDurs: string[];
  failedAt: number;
  abortedAt: number;
  selectedStage: number;
  note: string;
  logLines: RuntimeLogRegel[];
  resumable: boolean;
  expanded: boolean;
  attemptNumber?: number;
};

function bepaalBronMerk(voorbereider: string, methode: string): { source: string; sourceBrand: string } {
  const v = `${voorbereider} ${methode}`.toLowerCase();
  if (v.includes('github') || methode === 'gitops') return { source: 'GitHub', sourceBrand: 'github' };
  if (v.includes('googledrive') || v.includes('google')) return { source: 'Google Drive', sourceBrand: 'google' };
  if (v.includes('dropbox')) return { source: 'Dropbox', sourceBrand: 'dropbox' };
  if (v.includes('onedrive')) return { source: 'OneDrive', sourceBrand: 'onedrive' };
  if (v.includes('icloud')) return { source: 'iCloud Drive', sourceBrand: 'icloud' };
  if (v.includes('iphone') || v.includes('android') || v.includes('telefoon') || v.includes('телефон')) {
    return { source: 'Телефон', sourceBrand: 'phone' };
  }
  if (methode === 'ssh' || methode === 'nazorg') return { source: 'Сервер', sourceBrand: 'server' };
  return { source: voorbereider ? 'ПК / Сайт' : 'GitHub', sourceBrand: voorbereider ? 'pc' : 'github' };
}

function bepaalAgentMerk(rawAgent: string): { agent: string; agentLabel: string } {
  const a = String(rawAgent || '').toLowerCase();
  if (a.includes('claude')) return { agent: 'claude', agentLabel: 'Claude' };
  if (a.includes('gemini')) return { agent: 'gemini', agentLabel: 'Gemini' };
  if (a.includes('codex')) return { agent: 'codex', agentLabel: 'Codex' };
  if (a.includes('gpt')) return { agent: 'gpt', agentLabel: 'OpenAI GPT' };
  if (a.includes('grok')) return { agent: 'grok', agentLabel: 'Grok' };
  if (a.includes('cursor')) return { agent: 'cursor', agentLabel: 'Cursor' };
  return { agent: 'antigravity', agentLabel: rawAgent || 'Antigravity' };
}

function bepaalConveyorIndexVanRun(r: Run): number {
  if (r.staat === 'klaar') return 7;
  const sub = String(r.sub || '').toLowerCase();
  const stap = String(r.stap || '').toLowerCase();
  if (sub === 'actief' || sub === 'klaar') return 7;
  if (sub === 'migraties' || sub === 'backup') return 6;
  if (sub === 'bouwen' || sub === 'bron' || stap === 'installeren') return 5;
  if (stap === 'inhoud' || stap === 'echtheid') return 3;
  if (stap === 'kopie') return 2;
  if (stap === 'ontvangen') return 1;
  if (r.pct >= 90) return 7;
  if (r.pct >= 72) return 6;
  if (r.pct >= 52) return 5;
  if (r.pct >= 35) return 3;
  if (r.pct >= 15) return 2;
  return 0;
}

function bepaalConveyorIndexVanPoging(etappe: string): number {
  const e = String(etappe || '').toLowerCase();
  if (e.includes('goedkeur')) return 4;
  if (e.includes('control') || e.includes('klaar')) return 3;
  if (e.includes('stuk') || e.includes('upload')) return 2;
  if (e.includes('begin')) return 1;
  return 0;
}

function tagUitLogTekst(tekst: string): string {
  const m = /^\[([a-z0-9_-]+)\]/i.exec(String(tekst || '').trim());
  return m ? m[1].toLowerCase() : 'installeer';
}

export function converteerServerRegels(regels: readonly Regel[], lang: Lang): RuntimeLogRegel[] {
  return regels.map((r) => ({
    nr: r.nr,
    time: r.tijd ? tijdKort(lang, r.tijd) : '--:--:--',
    tag: tagUitLogTekst(r.tekst),
    lvl: r.niveau === 'ok' ? 'ok' : r.niveau === 'warn' ? 'warn' : r.niveau === 'error' ? 'error' : 'info',
    text: r.tekst,
  }));
}

export function bouwServerReleaseItems(opts: {
  lang: Lang;
  recent: readonly Run[];
  pogingen: readonly PogingUit[];
  data: Overzicht;
  actieveRun: Run | null;
}): RuntimeReleaseItem[] {
  const { lang, recent, pogingen, data, actieveRun } = opts;
  const actieveVersie = String(data.actieveVersie || '').trim();
  const voorstellen = data.voorstellen || [];

  type RuwEntry =
    | { soort: 'voorstel'; tijd: number; voorstel: Voorstel }
    | { soort: 'run'; tijd: number; run: Run }
    | { soort: 'poging'; tijd: number; poging: PogingUit };

  const entries: RuwEntry[] = [];

  // Очікуючі або щойно схвалені пропозиції, які ще не мають запуску в recent
  for (const v of voorstellen) {
    if (v.status !== 'wacht-op-goedkeuring' && v.status !== 'goedgekeurd') continue;
    const heeftRun = recent.some((r) => r.voorstelId === v.id || (v.versie && r.versie === v.versie && r.staat === 'bezig'));
    if (!heeftRun) {
      entries.push({
        soort: 'voorstel',
        tijd: Date.parse(v.bijgewerktOp || v.aangemaaktOp) || Date.now(),
        voorstel: v,
      });
    }
  }

  const runMap = new Map<string, Run>();
  for (const r of recent) runMap.set(r.id, r);
  if (actieveRun && !runMap.has(actieveRun.id)) {
    runMap.set(actieveRun.id, actieveRun);
  }
  for (const r of runMap.values()) {
    entries.push({
      soort: 'run',
      tijd: Date.parse(r.gestart) || 0,
      run: r,
    });
  }

  for (const p of pogingen) {
    const dubbel = [...runMap.values()].some(
      (r) => r.voorstelId && r.voorstelId === p.voorstelId && Math.abs((Date.parse(r.gestart) || 0) - (Date.parse(p.tijd) || 0)) < 15 * 60_000,
    );
    if (!dubbel) {
      entries.push({
        soort: 'poging',
        tijd: Date.parse(p.tijd) || 0,
        poging: p,
      });
    }
  }

  entries.sort((a, b) => b.tijd - a.tijd);
  const totaal = entries.length;
  let klaarGezien = false;

  return entries.map((entry, idx) => {
    const seq = Math.max(1, totaal - idx);

    if (entry.soort === 'voorstel') {
      const v = entry.voorstel;
      const meta = v.pakketMeta;
      const bron = bepaalBronMerk(v.voorbereider || '', 'passkey');
      const ag = bepaalAgentMerk(meta?.agent || 'antigravity');
      const isGoedgekeurd = v.status === 'goedgekeurd';
      const stIdx = isGoedgekeurd ? 5 : 4;
      const testsTxt =
        meta && typeof v.tests?.geslaagd === 'number'
          ? `${v.tests.geslaagd}/${(v.tests.geslaagd || 0) + (v.tests.mislukt || 0)} пройдено`
          : v.tests?.samenvatting || 'Перевірено передконтролем';
      const riskTxt = v.voorcontrole
        ? v.voorcontrole.fouten > 0
          ? `Критичний · помилок: ${v.voorcontrole.fouten}`
          : v.voorcontrole.waarschuwingen > 0
            ? `Помірний · попереджень: ${v.voorcontrole.waarschuwingen}`
            : 'Низький · 0 зауважень'
        : 'Низький';
      return {
        id: `voorstel-${v.id}`,
        uitrolSleutel: `voorstel:${v.id}`,
        voorstelId: v.id,
        isRealServerItem: true,
        seq,
        version: v.versie || '—',
        kind: isGoedgekeurd ? 'bezig' : 'wacht',
        statusLabel: isGoedgekeurd ? 'Готується · 54%' : 'Чекає Passkey',
        stageIndex: stIdx,
        stageSub: isGoedgekeurd
          ? tr(lang, 'Схвалено, очікує запуску служби встановлення', 'Goedgekeurd, wacht op installatieservice')
          : tr(lang, 'Очікує схвалення ключем доступу власника', 'Wacht op goedkeuring met passkey'),
        pct: isGoedgekeurd ? 54 : 50,
        source: bron.source,
        sourceBrand: bron.sourceBrand,
        method: 'Passkey',
        preparer: v.voorbereider || meta?.auteur || 'Власник',
        author: meta?.auteur || v.voorbereider || 'Павло Тарасевич',
        agent: ag.agent,
        agentLabel: ag.agentLabel,
        approver: v.beslistDoor || '—',
        when: datum(lang, v.bijgewerktOp || v.aangemaaktOp),
        duration: tr(lang, 'чекає…', 'wacht…'),
        size: v.bytes > 0 ? mb(v.bytes) : '—',
        commit: (v.commit || meta?.commit || '').slice(0, 12) || '—',
        commitRemote: true,
        gitBranch: 'integratie',
        sha256: v.sha256 || '',
        tests: testsTxt,
        risk: riskTxt,
        summary: meta?.manifest?.beschrijving?.[lang]?.samenvatting || meta?.samenvatting || v.wijzigingen || '',
        stepTimes: [tijdKort(lang, v.aangemaaktOp), '', '', '', '', '', '', ''],
        stepDurs: ['✓', '✓', '✓', v.voorcontrole?.ok !== false ? '✓' : '!', '', '', '', ''],
        failedAt: -1,
        abortedAt: -1,
        selectedStage: stIdx,
        note: v.wijzigingen || '',
        logLines: [
          {
            nr: 1,
            time: tijdKort(lang, v.aangemaaktOp),
            tag: 'voorcontrole',
            lvl: v.voorcontrole?.ok === false ? 'error' : 'ok',
            text: `[voorcontrole] Пакет ${v.versie} (${v.bytes > 0 ? mb(v.bytes) : 'архів'}) підготовлено: ${v.voorbereider || 'GitHub'}`,
          },
        ],
        resumable: Boolean(v.pakketAanwezig),
        expanded: false,
      };
    }

    if (entry.soort === 'poging') {
      const p = entry.poging;
      const oorzaak = pogingOorzaak(lang, p.code, p.redenBekend);
      const bewaardV = voorstellen.find((v) => (v.id === p.voorstelId || (p.versie && v.versie === p.versie)) && v.pakketAanwezig === true);
      const hervat = pogingActie(p) === 'hervatten' || Boolean(bewaardV);
      const stIdx = bepaalConveyorIndexVanPoging(p.etappe);
      const bron = bepaalBronMerk(p.voorbereider || '', 'passkey');
      const ag = bepaalAgentMerk(bewaardV?.pakketMeta?.agent || 'antigravity');
      const pct = Math.max(5, Math.min(95, Number(p.procent || 0) || (stIdx + 1) * 12));
      const stepTimes = ['', '', '', '', '', '', '', ''];
      const stepDurs = ['', '', '', '', '', '', '', ''];
      stepTimes[stIdx] = tijdKort(lang, p.tijd);
      stepDurs[stIdx] = tr(lang, 'обрив', 'afgebroken');
      return {
        id: `poging-${p.id}`,
        uitrolSleutel: `poging:${p.id}`,
        voorstelId: bewaardV?.id || p.voorstelId || '',
        isRealServerItem: true,
        seq,
        version: p.versie || tr(lang, 'версія невідома', 'versie onbekend'),
        kind: 'afgebroken',
        statusLabel: `${tr(lang, 'Обрив', 'Afgebroken')} · ${pct}%`,
        stageIndex: stIdx,
        stageSub: oorzaak.waarom,
        pct,
        source: bron.source,
        sourceBrand: bron.sourceBrand,
        method: etappeTekst(lang, p.etappe),
        preparer: p.voorbereider || 'Власник',
        author: bewaardV?.pakketMeta?.auteur || p.voorbereider || 'Павло Тарасевич',
        agent: ag.agent,
        agentLabel: ag.agentLabel,
        approver: '—',
        when: datum(lang, p.tijd),
        duration: '—',
        size: p.bytes > 0 ? mb(p.bytes) : '—',
        commit: (bewaardV?.commit || '').slice(0, 12) || '—',
        commitRemote: Boolean(bewaardV?.commit),
        gitBranch: 'integratie',
        sha256: bewaardV?.sha256 || '',
        tests: tr(lang, 'перевірку зупинено', 'controle gestopt'),
        risk: p.code || 'AFGEBROKEN',
        summary: oorzaak.waarom,
        stepTimes,
        stepDurs,
        failedAt: -1,
        abortedAt: stIdx,
        selectedStage: stIdx,
        note: oorzaak.waarom,
        logLines: [
          {
            nr: 1,
            time: tijdKort(lang, p.tijd),
            tag: 'stop',
            lvl: 'warn',
            text: `[${p.etappe || 'poging'}] ${oorzaak.waarom}`,
          },
        ],
        resumable: hervat,
        expanded: false,
      };
    }

    // soort === 'run'
    const r = entry.run;
    const v = voorstellen.find((x) => (r.voorstelId && x.id === r.voorstelId) || (r.versie && x.versie === r.versie));
    const meta = v?.pakketMeta;
    const bron = bepaalBronMerk(r.voorbereider || v?.voorbereider || '', r.methode);
    const ag = bepaalAgentMerk(meta?.agent || 'antigravity');
    const stIdx = bepaalConveyorIndexVanRun(r);
    const isActieveVersie = r.staat === 'klaar' && (!klaarGezien && (!actieveVersie || r.versie === actieveVersie));
    if (r.staat === 'klaar') klaarGezien = true;

    let kind: RuntimeReleaseItem['kind'] = 'klaar';
    let statusLabel = 'На сайті зараз';
    if (r.staat === 'bezig') {
      kind = 'bezig';
      statusLabel = `${tr(lang, 'Триває', 'Bezig')} · ${Math.round(r.pct || 0)}%`;
    } else if (r.staat === 'klaar') {
      kind = 'klaar';
      statusLabel = isActieveVersie ? 'На сайті зараз' : 'Замінено новішим';
    } else if (r.staat === 'afgebroken') {
      kind = 'afgebroken';
      statusLabel = `${tr(lang, 'Перервано', 'Afgebroken')} · ${Math.round(r.pct || 0)}%`;
    } else {
      kind = 'mislukt';
      statusLabel = tr(lang, 'Помилка під час встановлення', 'Fout tijdens installatie');
    }

    const stepTimes = ['', '', '', '', '', '', '', ''];
    const stepDurs = ['', '', '', '', '', '', '', ''];
    for (const s of r.stappen || []) {
      const idxMap =
        s.stap === 'ontvangen'
          ? 0
          : s.stap === 'kopie'
            ? 2
            : s.stap === 'echtheid' || s.stap === 'inhoud'
              ? 3
              : s.stap === 'installeren'
                ? 5
                : -1;
      if (idxMap >= 0 && s.tijd) {
        stepTimes[idxMap] = tijdKort(lang, s.tijd);
        stepDurs[idxMap] = s.staat === 'ok' ? '✓' : s.staat === 'fout' ? '!' : '…';
      }
    }
    if (r.staat === 'klaar') {
      for (let i = 0; i < 8; i++) if (!stepDurs[i]) stepDurs[i] = '✓';
      if (r.geeindigd) stepTimes[7] = tijdKort(lang, r.geeindigd);
    }

    const basisLogs: RuntimeLogRegel[] = [];
    if (r.reden) {
      basisLogs.push({
        nr: 1,
        time: tijdKort(lang, r.geeindigd || r.bijgewerkt || r.gestart),
        tag: 'installeer',
        lvl: r.staat === 'klaar' ? 'ok' : 'error',
        text: r.reden,
      });
    }
    if (Array.isArray(r.context)) {
      r.context.forEach((regelTekst, cIdx) => {
        basisLogs.push({
          nr: cIdx + 2,
          time: tijdKort(lang, r.bijgewerkt || r.gestart),
          tag: tagUitLogTekst(regelTekst),
          lvl: /FOUT|ERROR/i.test(regelTekst) ? 'error' : 'info',
          text: regelTekst,
        });
      });
    }
    if (basisLogs.length === 0) {
      basisLogs.push({
        nr: 1,
        time: tijdKort(lang, r.gestart),
        tag: 'installeer',
        lvl: r.staat === 'klaar' ? 'ok' : r.staat === 'mislukt' ? 'error' : 'info',
        text: (lang === 'uk' ? r.uk : r.nl) || `Випуск ${r.versie || r.id}`,
      });
    }

    const bewaardVoorstel = voorstellen.find(
      (x) => ((r.voorstelId && x.id === r.voorstelId) || (r.versie && x.versie === r.versie)) && x.pakketAanwezig === true,
    );

    const testsTxt =
      v && typeof v.tests?.geslaagd === 'number'
        ? `${v.tests.geslaagd}/${(v.tests.geslaagd || 0) + (v.tests.mislukt || 0)} пройдено`
        : v?.tests?.samenvatting || (r.staat === 'klaar' ? 'Перевірено' : '—');
    const riskTxt = v?.voorcontrole
      ? v.voorcontrole.fouten > 0
        ? `Критичний · помилок: ${v.voorcontrole.fouten}`
        : v.voorcontrole.waarschuwingen > 0
          ? `Помірний · попереджень: ${v.voorcontrole.waarschuwingen}`
          : 'Низький · 0 зауважень'
      : 'Низький';

    return {
      id: `run-${r.id}`,
      uitrolSleutel: `run:${r.id}`,
      rawRunId: r.id,
      voorstelId: bewaardVoorstel?.id || r.voorstelId || v?.id || '',
      isRealServerItem: true,
      seq,
      version: r.versie || r.release || '—',
      kind,
      statusLabel,
      stageIndex: stIdx,
      stageSub: isActieveVersie
        ? 'Активна версія на сервері'
        : (lang === 'uk' ? r.uk : r.nl) || (r.reden ?? ''),
      pct: r.staat === 'klaar' ? 100 : Math.max(0, Math.min(100, Math.round(r.pct || 0))),
      source: bron.source,
      sourceBrand: bron.sourceBrand,
      method: methodeTekst(lang, r.methode),
      preparer: r.voorbereider || v?.voorbereider || 'GitHub',
      author: meta?.auteur || r.voorbereider || 'Павло Тарасевич',
      agent: ag.agent,
      agentLabel: ag.agentLabel,
      approver: r.goedgekeurdDoor || v?.beslistDoor || r.wie || 'Павло Тарасевич',
      when: datum(lang, r.gestart),
      duration: runDuur(r, lang),
      size: (r.bytes || r.pakket?.grootte || v?.bytes || 0) > 0 ? mb(r.bytes || r.pakket?.grootte || v?.bytes || 0) : '—',
      commit: (r.commit || v?.commit || meta?.commit || '').slice(0, 12) || '—',
      commitRemote: Boolean(r.github?.url || r.commit),
      gitBranch: 'integratie',
      sha256: r.sha256 || r.pakket?.sha256 || v?.sha256 || '',
      tests: testsTxt,
      risk: riskTxt,
      summary:
        meta?.manifest?.beschrijving?.[lang]?.samenvatting ||
        meta?.samenvatting ||
        r.wijzigingen ||
        (lang === 'uk' ? r.uk : r.nl) ||
        '',
      stepTimes,
      stepDurs,
      failedAt: kind === 'mislukt' ? stIdx : -1,
      abortedAt: kind === 'afgebroken' ? stIdx : -1,
      selectedStage: stIdx,
      note: (lang === 'uk' ? r.uk : r.nl) || '',
      logLines: basisLogs,
      resumable: (r.staat === 'mislukt' || r.staat === 'afgebroken' || r.staat === 'geweigerd') && Boolean(bewaardVoorstel),
      expanded: false,
    };
  });
}

export async function haalRunVolledigLogboek(
  context: Record<string, unknown>,
  runId: string,
  eindTijd: string | undefined,
  lang: Lang,
): Promise<{ logLines: RuntimeLogRegel[]; stepTimes?: Record<string, string>; stepDurs?: Record<string, string> }> {
  const alle: Regel[] = [];
  let cursor = -1;
  for (let i = 0; i < 8; i++) {
    const r = (await api.post('/api/owner/uitrol/run/regels', { ...context, id: runId, na: cursor })).data as {
      regels?: Regel[];
    };
    const chunk = r?.regels ?? [];
    if (!chunk.length) break;
    cursor = chunk[chunk.length - 1].nr;
    alle.push(...chunk);
    if (chunk.length < 2000) break;
  }
  const subT = subTijden(alle, eindTijd);
  const stepDurs: Record<string, string> = {};
  const stepTimes: Record<string, string> = {};
  for (const [k, info] of Object.entries(subT)) {
    if (info.tijd) stepTimes[k] = tijdKort(lang, info.tijd);
    if (info.duurMs !== null) stepDurs[k] = duur(info.duurMs, lang);
  }
  return {
    logLines: converteerServerRegels(alle, lang),
    stepTimes,
    stepDurs,
  };
}

export const uitrolOpmerkingenApi = {
  async lijst(context: Record<string, unknown>, uitrolSleutel: string) {
    return (
      await api.post('/api/owner/uitrol/opmerkingen/lijst', {
        ...context,
        uitrolSleutel,
      })
    ).data as {
      uitrolSleutel: string;
      opmerkingen: UitrolOpmerking[];
      instellingen: UitrolDiscussieInstellingen;
      concept: string;
    };
  },

  async plaatsen(
    context: Record<string, unknown>,
    payload: {
      uitrolSleutel: string;
      versie: string;
      tekst: string;
      toon: UitrolToon;
      antwoordOpId?: string | null;
      citaatTekst?: string;
      bijlagen?: unknown[];
      takenlijst?: unknown;
      rijkeStaat?: Record<string, unknown>;
      geplandVoor?: string | null;
    },
  ) {
    return (await api.post('/api/owner/uitrol/opmerkingen/plaatsen', { ...context, ...payload })).data as {
      opmerking: UitrolOpmerking | null;
      frequentieWaarschuwing: boolean;
    };
  },

  async bewerken(context: Record<string, unknown>, opmerkingId: string, tekst: string, toon?: UitrolToon) {
    return (
      await api.post('/api/owner/uitrol/opmerkingen/bewerken', {
        ...context,
        opmerkingId,
        tekst,
        toon,
      })
    ).data as { opmerking: UitrolOpmerking | null };
  },

  async versies(context: Record<string, unknown>, opmerkingId: string) {
    return (await api.post('/api/owner/uitrol/opmerkingen/versies', { ...context, opmerkingId })).data as {
      opmerkingId: string;
      vorigeVersies: UitrolOpmerkingVersie[];
    };
  },

  async verwijderen(context: Record<string, unknown>, opmerkingId: string) {
    return (await api.post('/api/owner/uitrol/opmerkingen/verwijderen', { ...context, opmerkingId })).data as {
      verwijderd: boolean;
    };
  },

  async vastzetten(context: Record<string, unknown>, opmerkingId: string, vastgezet: boolean) {
    return (await api.post('/api/owner/uitrol/opmerkingen/vastzetten', { ...context, opmerkingId, vastgezet })).data;
  },

  async reactie(context: Record<string, unknown>, opmerkingId: string, emoji: string) {
    return (await api.post('/api/owner/uitrol/opmerkingen/reactie', { ...context, opmerkingId, emoji })).data;
  },

  async gelezen(context: Record<string, unknown>, opmerkingIds: string[]) {
    if (!opmerkingIds.length) return { gemarkeerd: 0 };
    return (await api.post('/api/owner/uitrol/opmerkingen/gelezen', { ...context, opmerkingIds })).data;
  },

  async gelezenExport(context: Record<string, unknown>, opmerkingId: string) {
    return (
      await api.post('/api/owner/uitrol/opmerkingen/gelezen-export', {
        ...context,
        opmerkingId,
      })
    ).data as OndertekendLeesBewijs;
  },

  async aanwezigheid(context: Record<string, unknown>, uitrolSleutel: string, aanHetTypen: boolean) {
    return (
      await api.post('/api/owner/uitrol/opmerkingen/aanwezigheid', {
        ...context,
        uitrolSleutel,
        aanHetTypen,
      })
    ).data;
  },

  async concept(context: Record<string, unknown>, uitrolSleutel: string, tekst: string) {
    return (
      await api.post('/api/owner/uitrol/opmerkingen/concept', {
        ...context,
        uitrolSleutel,
        tekst,
      })
    ).data;
  },

  async moderatie(context: Record<string, unknown>, payload: Record<string, unknown>) {
    return (await api.post('/api/owner/uitrol/opmerkingen/moderatie', { ...context, ...payload })).data;
  },

  async geheimTonen(context: Record<string, unknown>, opmerkingId: string, bijlageId: string) {
    return (
      await api.post('/api/owner/uitrol/opmerkingen/geheim-tonen', {
        ...context,
        opmerkingId,
        bijlageId,
      })
    ).data as { waarde: string; ttlSeconden: number };
  },

  async verkennenLijst(context: Record<string, unknown>) {
    return (await api.post('/api/owner/uitrol/opmerkingen/verkennen', { ...context })).data as {
      artefacten: UitrolVerkennenArtefact[];
    };
  },

  async verkennenAanpassen(context: Record<string, unknown>, sleutel: string, uitrolSleutel: string) {
    return (
      await api.post('/api/owner/uitrol/opmerkingen/verkennen-aanpassen', {
        ...context,
        sleutel,
        uitrolSleutel,
      })
    ).data as { ok: boolean; aanpassingenTeller: number };
  },
};
