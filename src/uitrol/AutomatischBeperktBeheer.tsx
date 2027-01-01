// Пряме керування власником критичною політикою делегованого встановлення `automatisch_beperkt` (EENHEID-002).
// Використовує виключно штатний криптографічний ланцюжок `orch-regels`:
//   orchAutomatischBeperktVoorstel → besluitStarten('orch-regels') → besluitOndertekenen (WebAuthn Passkey власника)
//   → root перевіряє підпис і записує підтвердження → orchToepassen створює гілку regels/<versie>-<час> із підписаним regels.lock.json.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ExternalLink, Fingerprint, Loader2, ShieldCheck } from 'lucide-react';
import { ecosystemTabContext } from '../tab-context';
import { kanPasskey } from '../platform/webauthn';
import { besluitCodeTekst, type OrchRegelsInhoud } from '../../shared/eigenaar-besluit';
import { besluitFoutCode, besluitOndertekenen, besluitStarten, besluitVolgen } from '../besluit/besluit-client';
import { orchCodeTekst, type OrchAutomatischBeperktStand } from '../../shared/orch-model';
import {
  orchAutomatischBeperktStand,
  orchAutomatischBeperktVoorstel,
  orchFoutTekst,
  orchToepassen,
  type ToepassenUitkomst,
} from '../orch/orch-client';
import { tr, type Lang } from './typen';

const ORCH_BEHEER_URL = 'https://mcp.tarasevych.com/agenten#orch';

export type AutomatischBeperktBeheerProps = {
  lang: Lang;
  standInitieel?: OrchAutomatischBeperktStand | null;
  context?: Record<string, unknown>;
  onGewijzigd?: () => void;
};

export function samenvatAutomatischBeperktStand(
  lang: Lang,
  stand: OrchAutomatischBeperktStand | null | undefined,
): { actief: boolean; statusTekst: string; knopTekst: string; kanDirectOndertekenen: boolean; blokReden: string } {
  if (!stand) {
    return {
      actief: false,
      statusTekst: tr(
        lang,
        'Вимкнено — кожне встановлення вимагає вашого ручного ключа доступу',
        'Uitgeschakeld — elke installatie vereist uw handmatige passkey',
      ),
      knopTekst: tr(
        lang,
        'Дозволити делеговане встановлення (підписати ключем доступу)',
        'Gedelegeerd installeren toestaan (ondertekenen met passkey)',
      ),
      kanDirectOndertekenen: false,
      blokReden: '',
    };
  }
  const actief = stand.actiefEnOndertekend;
  const ondertekenaar =
    stand.eigenaarSoort === 'passkey'
      ? tr(lang, 'ключем доступу власника', 'met passkey van de eigenaar')
      : stand.eigenaarSoort === 'ssh'
        ? tr(lang, 'ключем SSH власника', 'met SSH-sleutel van de eigenaar')
        : '';
  const statusTekst = actief
    ? tr(
        lang,
        `Увімкнено підписом власника (${ondertekenaar || 'підтверджено'}${stand.regelsVersie ? ` · правила ${stand.regelsVersie}` : ''})`,
        `Ingeschakeld met handtekening van de eigenaar (${ondertekenaar || 'bevestigd'}${stand.regelsVersie ? ` · regels ${stand.regelsVersie}` : ''})`,
      )
    : stand.toegestaan && !stand.eigenaarOndertekend
      ? tr(
          lang,
          'Указано без підпису власника — не діє, доки ви не підтвердите ключем доступу',
          'Vermeld zonder handtekening van de eigenaar — geldt niet tot u met uw passkey bevestigt',
        )
      : tr(
          lang,
          'Вимкнено — кожне встановлення вимагає вашого ручного ключа доступу',
          'Uitgeschakeld — elke installatie vereist uw handmatige passkey',
        );
  const knopTekst = actief
    ? tr(
        lang,
        'Вимкнути делеговане встановлення',
        'Gedelegeerd installeren uitschakelen',
      )
    : tr(
        lang,
        'Дозволити делеговане встановлення (підписати ключем доступу)',
        'Gedelegeerd installeren toestaan (ondertekenen met passkey)',
      );
  const kanDirectOndertekenen = Boolean(stand.repoAanwezig && stand.repoSchoon && stand.orchRegelsPasskey);
  const blokReden = !stand.repoAanwezig
    ? orchCodeTekst(lang, stand.code || 'ORCH_GEEN_REPO')
    : !stand.repoSchoon
      ? orchCodeTekst(lang, 'ORCH_REPO_VUIL')
      : !stand.orchRegelsPasskey
        ? besluitCodeTekst(lang, 'BESLUIT_UIT')
        : '';
  return { actief, statusTekst, knopTekst, kanDirectOndertekenen, blokReden };
}

export default function AutomatischBeperktBeheer({
  lang,
  standInitieel,
  context,
  onGewijzigd,
}: AutomatischBeperktBeheerProps) {
  const ctx = useMemo(
    () =>
      context ?? {
        service: 'admin',
        tabContext: ecosystemTabContext(),
        sourceOrigin: typeof location !== 'undefined' ? location.origin : 'https://admin.tarasevych.com',
      },
    [context],
  );
  const [stand, setStand] = useState<OrchAutomatischBeperktStand | null>(standInitieel ?? null);
  const [laden, setLaden] = useState(!standInitieel);
  const [bezig, setBezig] = useState<'' | 'voorstel' | 'passkey' | 'volgen' | 'toepassen'>('');
  const [fout, setFout] = useState('');
  const [uitkomst, setUitkomst] = useState<ToepassenUitkomst | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (standInitieel) setStand(standInitieel);
  }, [standInitieel]);

  const verversStand = useCallback(async () => {
    setLaden(true);
    try {
      const s = await orchAutomatischBeperktStand(ctx);
      setStand(s);
    } catch (e) {
      setFout(orchFoutTekst(e, lang));
    } finally {
      setLaden(false);
    }
  }, [ctx, lang]);

  useEffect(() => {
    if (!standInitieel) void verversStand();
    return () => abortRef.current?.abort();
  }, [standInitieel, verversStand]);

  const info = samenvatAutomatischBeperktStand(lang, stand);
  const passkeyBeschikbaar = kanPasskey();

  const wisselBeleid = async () => {
    const doelAan = !info.actief;
    setFout('');
    setUitkomst(null);
    setBezig('voorstel');
    try {
      const gemaakt = await orchAutomatischBeperktVoorstel(ctx, doelAan);
      const v = gemaakt.voorstel;
      const inhoud: OrchRegelsInhoud = {
        regelsVersie: v.regelsVersie,
        hash: v.hash,
        kritiekHash: v.kritiekHash,
        voorstel: v.id,
      };
      setBezig('passkey');
      const gestart = await besluitStarten(ctx, 'orch-regels', inhoud);
      const ondertekend = await besluitOndertekenen(ctx, gestart);
      let finaalBesluitId = ondertekend.id;
      let finaalStaat = ondertekend.staat;
      if (ondertekend.staat === 'ondertekend') {
        setBezig('volgen');
        const ac = new AbortController();
        abortRef.current = ac;
        const eind = await besluitVolgen(ctx, ondertekend.id, () => undefined, {
          signal: ac.signal,
          maxMs: 5 * 60_000,
        });
        finaalStaat = eind?.besluit.staat ?? 'verlopen';
        finaalBesluitId = eind?.besluit.id ?? ondertekend.id;
      }
      if (finaalStaat !== 'klaar') {
        setFout(
          tr(
            lang,
            'Служба root не підтвердила підпис правил. Перевірте стан у розділі «Координація → Правила координації».',
            'De root-dienst heeft de ondertekening van de regels niet bevestigd. Controleer de staat onder «Coördinatie → Coördinatieregels».',
          ),
        );
        return;
      }
      setBezig('toepassen');
      const toegepast = await orchToepassen(ctx, v.id, finaalBesluitId);
      setUitkomst(toegepast);
      await verversStand();
      onGewijzigd?.();
    } catch (e) {
      const bCode = besluitFoutCode(e);
      if (bCode === 'PASSKEY_GEANNULEERD') {
        setFout(
          tr(
            lang,
            'Підтвердження ключем доступу скасовано — політику не змінено.',
            'Passkey-bevestiging geannuleerd — het beleid is niet gewijzigd.',
          ),
        );
      } else {
        setFout(orchFoutTekst(e, lang) || besluitCodeTekst(lang, bCode));
      }
    } finally {
      setBezig('');
    }
  };

  return (
    <div
      className='ut-voorb-waarschuwing'
      data-toon={info.actief ? 'ok' : 'warn'}
      data-automatisch-beperkt={info.actief ? 'aan' : 'uit'}
      role='region'
      aria-label={tr(lang, 'Політика делегованого встановлення automatisch_beperkt', 'Beleid voor gedelegeerd installeren automatisch_beperkt')}
    >
      <div style={{ display: 'grid', gap: '6px', width: '100%' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' }}>
          {info.actief ? <ShieldCheck aria-hidden='true' /> : <AlertTriangle aria-hidden='true' />}
          <b>{tr(lang, 'Політика делегованого встановлення (automatisch_beperkt):', 'Beleid gedelegeerd installeren (automatisch_beperkt):')}</b>
          <span data-automatisch-beperkt-status>{laden ? tr(lang, 'Перевірка стану…', 'Stand controleren…') : info.statusTekst}</span>
        </div>
        <small>
          {tr(
            lang,
            'На рівні root автоматичне встановлення без ручного підтвердження щоразу діє лише тоді, коли власник своїм ключем доступу підписав дозвіл automatisch_beperkt у правилах координації.',
            'Op root-niveau werkt automatisch installeren zonder handmatige bevestiging per keer alleen wanneer de eigenaar automatisch_beperkt met zijn passkey in de coördinatieregels heeft ondertekend.',
          )}
        </small>
        {stand && !info.kanDirectOndertekenen && info.blokReden ? (
          <small data-automatisch-beperkt-blok={stand.code || 'blok'}>
            {info.blokReden}{' '}
            <a href={ORCH_BEHEER_URL} target='_blank' rel='noreferrer'>
              {tr(lang, 'Координація → Правила координації', 'Coördinatie → Coördinatieregels')}
              <ExternalLink aria-hidden='true' />
            </a>
          </small>
        ) : null}
        {stand && info.kanDirectOndertekenen ? (
          <div className='ut-acties' style={{ marginTop: '2px' }}>
            <button
              type='button'
              className='ut-knop ut-knop-zacht'
              disabled={!!bezig || !passkeyBeschikbaar}
              data-automatisch-beperkt-knop={info.actief ? 'uitzetten' : 'aanzetten'}
              onClick={() => void wisselBeleid()}
            >
              {bezig ? <Loader2 aria-hidden='true' /> : <Fingerprint aria-hidden='true' />}
              {bezig === 'voorstel'
                ? tr(lang, 'Підготовка зміни правил…', 'Regelwijziging voorbereiden…')
                : bezig === 'passkey'
                  ? tr(lang, 'Підтвердьте ключем доступу…', 'Bevestig met uw passkey…')
                  : bezig === 'volgen'
                    ? tr(lang, 'Перевірка підпису службою root…', 'Controle van handtekening door root…')
                    : bezig === 'toepassen'
                      ? tr(lang, 'Створення підписаної гілки правил…', 'Ondertekende regeltak aanmaken…')
                      : info.knopTekst}
            </button>
            <a className='ut-link' href={ORCH_BEHEER_URL} target='_blank' rel='noreferrer'>
              {tr(lang, 'Координація → Правила координації', 'Coördinatie → Coördinatieregels')}
              <ExternalLink aria-hidden='true' />
            </a>
          </div>
        ) : null}
        {uitkomst ? (
          <small data-automatisch-beperkt-toegepast={uitkomst.tak}>
            <CheckCircle2 aria-hidden='true' />{' '}
            {tr(
              lang,
              `Підписано й зафіксовано в гілці правил ${uitkomst.tak} (версія ${uitkomst.voorstel.regelsVersie}). Після злиття цієї гілки в основну гілку політика діє для нових випусків.`,
              `Ondertekend en vastgelegd in regeltak ${uitkomst.tak} (versie ${uitkomst.voorstel.regelsVersie}). Na samenvoegen van deze tak geldt het beleid voor nieuwe uitgaven.`,
            )}
            {uitkomst.prUrl ? (
              <>
                {' '}
                <a href={uitkomst.prUrl} target='_blank' rel='noreferrer'>
                  {tr(lang, 'Відкрити порівняння гілки', 'Takvergelijking openen')}
                  <ExternalLink aria-hidden='true' />
                </a>
              </>
            ) : null}
          </small>
        ) : null}
        {fout ? (
          <small role='alert' data-automatisch-beperkt-fout>
            {fout}
          </small>
        ) : null}
      </div>
    </div>
  );
}
