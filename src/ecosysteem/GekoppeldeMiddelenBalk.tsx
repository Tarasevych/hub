import React, { useCallback, useEffect, useState } from 'react';
import { useVlag } from '../functievlag-lezen';
import { ecosystemTabContext } from '../tab-context';
import { DIENST_NAAM, dienstOf } from '../../shared/ruimte-scheiding';
import {
  ECOSYSTEEM_RELATIES,
  RELATIE_NAAM,
  type EcosysteemRelatie,
} from '../../shared/ecosysteem-uri';
import {
  lijstEcosysteemKoppelingenClient,
  veiligKoppelingDoelUrl,
  verwijderEcosysteemKoppelingClient,
  voegEcosysteemKoppelingToeClient,
  type EcosysteemKoppelingItemClient,
} from './ecosysteem-koppelingen-client';
import '../hub-functioneel-blokken.css';

export interface GekoppeldeMiddelenBalkProps {
  dienst: string;
  soort: string;
  id: string;
  lang: 'uk' | 'nl';
  tabContext?: string | null;
  kanBewerken?: boolean;
  compact?: boolean;
}

const DOEL_DIENSTEN = [
  'notities',
  'agenda',
  'mail',
  'cloud',
  'crm',
  'bord',
  'geheugen',
  'afstemming',
  'github',
  'huis',
] as const;

const STANDAARD_SOORT: Record<string, string> = {
  notities: 'notitie',
  agenda: 'afspraak',
  mail: 'bericht',
  cloud: 'bestand',
  crm: 'klant',
  bord: 'taak',
  geheugen: 'taak',
  afstemming: 'kaart',
  github: 'repo',
  huis: 'apparaat',
};

const T = {
  uk: {
    titel: 'Пов’язані ресурси',
    toevoegen: '+ Зв’язати',
    sluiten: 'Скасувати',
    opslaan: 'Зберегти зв’язок',
    leeg: 'Пов’язаних ресурсів поки немає.',
    dienst: 'Служба',
    soort: 'Вид',
    doelId: 'Ідентифікатор ресурсу',
    relatie: 'Зв’язок',
    omschrijving: 'Назва (необов’язково)',
    verwijderTitel: 'Прибрати зв’язок',
    foutLaden: 'Не вдалося завантажити зв’язки.',
    foutOpslaan: 'Перевірте дані та спробуйте ще раз.',
    laden: 'Завантаження…',
  },
  nl: {
    titel: 'Gekoppelde middelen',
    toevoegen: '+ Koppelen',
    sluiten: 'Annuleren',
    opslaan: 'Koppeling opslaan',
    leeg: 'Nog geen gekoppelde middelen.',
    dienst: 'Dienst',
    soort: 'Soort',
    doelId: 'Bron-ID',
    relatie: 'Relatie',
    omschrijving: 'Titel (optioneel)',
    verwijderTitel: 'Koppeling verwijderen',
    foutLaden: 'Koppelingen laden mislukt.',
    foutOpslaan: 'Controleer de invoer en probeer opnieuw.',
    laden: 'Laden…',
  },
} as const;

export function GekoppeldeMiddelenBalk({
  dienst,
  soort,
  id,
  lang,
  tabContext,
  kanBewerken = true,
  compact = false,
}: GekoppeldeMiddelenBalkProps) {
  const actief = useVlag('ecosysteem-koppelingen-v1', false);
  const [items, setItems] = useState<EcosysteemKoppelingItemClient[]>([]);
  const [bronUri, setBronUri] = useState<string>('');
  const [laden, setLaden] = useState(false);
  const [fout, setFout] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [doelDienst, setDoelDienst] = useState<string>('notities');
  const [doelSoort, setDoelSoort] = useState<string>('notitie');
  const [doelId, setDoelId] = useState<string>('');
  const [relatie, setRelatie] = useState<EcosysteemRelatie>('gekoppeld_met');
  const [titel, setTitel] = useState<string>('');
  const [bezig, setBezig] = useState(false);

  const l = T[lang === 'nl' ? 'nl' : 'uk'];
  const schoonId = String(id || '').trim();
  const effectieveTabContext = typeof tabContext === 'string' && tabContext.trim() ? tabContext : ecosystemTabContext();

  const herlaad = useCallback(async (signal?: AbortSignal) => {
    if (!actief || !schoonId) {
      setItems([]);
      return;
    }
    setLaden(true);
    setFout('');
    try {
      const res = await lijstEcosysteemKoppelingenClient({
        dienst,
        soort,
        id: schoonId,
        tabContext: effectieveTabContext,
        signal,
      });
      if (signal?.aborted) return;
      setItems(res.items);
      if (res.uri) setBronUri(res.uri);
    } catch {
      if (!signal?.aborted) setFout(l.foutLaden);
    } finally {
      if (!signal?.aborted) setLaden(false);
    }
  }, [actief, dienst, soort, schoonId, effectieveTabContext, l.foutLaden]);

  useEffect(() => {
    if (!actief || !schoonId) return;
    const ctrl = new AbortController();
    void herlaad(ctrl.signal);
    return () => ctrl.abort();
  }, [actief, schoonId, herlaad]);

  if (!actief || !schoonId) return null;

  const dienstLabel = (d: string) => {
    const k = dienstOf(d);
    if (k && DIENST_NAAM[k]) return DIENST_NAAM[k][lang];
    return d;
  };

  const relatieLabel = (r: EcosysteemRelatie) => RELATIE_NAAM[r]?.[lang] ?? r;

  const opslaan = async (e: React.FormEvent) => {
    e.preventDefault();
    const ident = doelId.trim();
    if (!ident || bezig) return;
    setBezig(true);
    setFout('');
    try {
      await voegEcosysteemKoppelingToeClient({
        bron: { dienst, soort, id: schoonId },
        doel: { dienst: doelDienst, soort: doelSoort.trim() || 'item', id: ident },
        relatie,
        titel: titel.trim() || undefined,
        tabContext: effectieveTabContext,
      });
      setDoelId('');
      setTitel('');
      setFormOpen(false);
      await herlaad();
    } catch {
      setFout(l.foutOpslaan);
    } finally {
      setBezig(false);
    }
  };

  const verwijder = async (koppelingId: string) => {
    if (bezig) return;
    setBezig(true);
    setFout('');
    try {
      await verwijderEcosysteemKoppelingClient({
        id: koppelingId,
        bronUri: bronUri || undefined,
        tabContext: effectieveTabContext,
      });
      await herlaad();
    } catch {
      setFout(l.foutOpslaan);
    } finally {
      setBezig(false);
    }
  };

  return (
    <section
      className={`ec-balk${compact ? ' ec-balk--compact' : ''}`}
      aria-label={l.titel}
      data-ecosysteem-dienst={dienst}
      data-ecosysteem-id={schoonId}
    >
      <div className="ec-balk-kop">
        <span className="ec-balk-titel">
          {l.titel}
          <span className="ec-balk-aantal">({items.length})</span>
        </span>
        {kanBewerken && (
          <button
            type="button"
            className="ec-balk-knop"
            onClick={() => setFormOpen((v) => !v)}
          >
            {formOpen ? l.sluiten : l.toevoegen}
          </button>
        )}
      </div>

      {laden && items.length === 0 && <div className="ec-balk-leeg">{l.laden}</div>}

      {!laden && items.length === 0 && !formOpen && (
        <div className="ec-balk-leeg">{l.leeg}</div>
      )}

      {items.length > 0 && (
        <div className="ec-balk-lijst">
          {items.map((it) => {
            const doelHref = veiligKoppelingDoelUrl(it.tegenpartijUri, lang);
            const tekst = it.titel || `${it.tegenpartijSoort}: ${it.tegenpartijId}`;
            return (
              <span key={it.id} className="ec-balk-chip" title={it.tegenpartijUri}>
                {doelHref ? (
                  <a className="ec-balk-chip-link" href={doelHref}>
                    <span className="ec-balk-chip-dienst">{dienstLabel(it.tegenpartijDienst)}</span>
                    <span className="ec-balk-chip-rel">· {relatieLabel(it.relatie)} ·</span>
                    <span className="ec-balk-chip-doel">{tekst}</span>
                  </a>
                ) : (
                  <span className="ec-balk-chip-link">
                    <span className="ec-balk-chip-dienst">{dienstLabel(it.tegenpartijDienst)}</span>
                    <span className="ec-balk-chip-rel">· {relatieLabel(it.relatie)} ·</span>
                    <span className="ec-balk-chip-doel">{tekst}</span>
                  </span>
                )}
                {kanBewerken && (
                  <button
                    type="button"
                    className="ec-balk-verwijder"
                    aria-label={l.verwijderTitel}
                    title={l.verwijderTitel}
                    onClick={() => void verwijder(it.id)}
                    disabled={bezig}
                  >
                    ×
                  </button>
                )}
              </span>
            );
          })}
        </div>
      )}

      {formOpen && kanBewerken && (
        <form className="ec-balk-form" onSubmit={(e) => void opslaan(e)}>
          <select
            className="ec-balk-veld"
            aria-label={l.dienst}
            value={doelDienst}
            onChange={(e) => {
              const next = e.target.value;
              setDoelDienst(next);
              setDoelSoort(STANDAARD_SOORT[next] || 'item');
            }}
          >
            {DOEL_DIENSTEN.map((d) => (
              <option key={d} value={d}>
                {dienstLabel(d)}
              </option>
            ))}
          </select>
          <select
            className="ec-balk-veld"
            aria-label={l.relatie}
            value={relatie}
            onChange={(e) => setRelatie(e.target.value as EcosysteemRelatie)}
          >
            {ECOSYSTEEM_RELATIES.map((r) => (
              <option key={r} value={r}>
                {relatieLabel(r)}
              </option>
            ))}
          </select>
          <input
            type="text"
            className="ec-balk-veld"
            aria-label={l.doelId}
            placeholder={l.doelId}
            value={doelId}
            onChange={(e) => setDoelId(e.target.value)}
            required
          />
          <input
            type="text"
            className="ec-balk-veld"
            aria-label={l.omschrijving}
            placeholder={l.omschrijving}
            value={titel}
            onChange={(e) => setTitel(e.target.value)}
          />
          <button type="submit" className="ec-balk-knop" disabled={bezig || !doelId.trim()}>
            {l.opslaan}
          </button>
        </form>
      )}

      {fout && <div className="ec-balk-fout">{fout}</div>}
    </section>
  );
}

export default GekoppeldeMiddelenBalk;
