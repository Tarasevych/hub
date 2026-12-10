// Блокові коментарі-нотатки у форматі чату для записів сховища, підключень і майстра (R4).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, MessageSquare, Pencil, Send, Trash2, X } from 'lucide-react';
import { api } from '../platform/client';
import { emitCanonicalNotice } from '../canoniek-meldingen';
import HulpVraag from '../hulp/HulpVraag';
import {
  KLUIS_NOTITIE_MAX_TEKST,
  normaliseerRecordKey,
  valideerNotitieInvoer,
  type KluisNotitie,
  type KluisNotitieScope,
} from '../../shared/kluis-notities';
import {
  apiFoutCode,
  datumTijdTekst,
  geledenTekst,
  initialen,
  kies,
  kluisFoutTekst,
  tr,
  type KluisContext,
  type Lang,
} from './kluis-taal';

export default function KluisNotities({
  lang,
  context,
  recordScope,
  recordKey,
  titelUk = 'Нотатки та обговорення',
  titelNl = 'Notities en opmerkingen',
}: {
  lang: Lang;
  context: KluisContext;
  recordScope: KluisNotitieScope;
  recordKey: string;
  titelUk?: string;
  titelNl?: string;
}) {
  const veiligeKey = normaliseerRecordKey(recordKey);
  const [items, setItems] = useState<KluisNotitie[]>([]);
  const [laden, setLaden] = useState(true);
  const [bezig, setBezig] = useState(false);
  const [fout, setFout] = useState('');
  const [toegangGeweigerd, setToegangGeweigerd] = useState(false);
  const [nieuwTekst, setNieuwTekst] = useState('');
  const [bewerkId, setBewerkId] = useState<string | null>(null);
  const [bewerkTekst, setBewerkTekst] = useState('');
  const [bevestigVerwijderId, setBevestigVerwijderId] = useState<string | null>(null);

  const ctxService = context.service;
  const ctxTabContext = context.tabContext;
  const ctxSourceOrigin = context.sourceOrigin;
  const stabieleContext = useMemo<KluisContext>(
    () => ({
      service: ctxService,
      tabContext: ctxTabContext,
      ...(ctxSourceOrigin ? { sourceOrigin: ctxSourceOrigin } : {}),
    }),
    [ctxService, ctxTabContext, ctxSourceOrigin],
  );

  const laadt = useCallback(async () => {
    if (!veiligeKey) {
      setItems([]);
      setLaden(false);
      return;
    }
    setLaden(true);
    setFout('');
    setToegangGeweigerd(false);
    try {
      const res = await api.post('/api/owner/kluis/notities/lijst', {
        ...stabieleContext,
        recordScope,
        recordKey: veiligeKey,
      });
      setItems(Array.isArray(res?.data?.items) ? res.data.items : []);
    } catch (e) {
      const code = apiFoutCode(e);
      if (code === 'NOTITIE_TOEGANG_GEWEIGERD' || code === 'OWNER_REQUIRED') {
        setToegangGeweigerd(true);
      } else {
        setFout(kluisFoutTekst(code, lang));
      }
      setItems([]);
    } finally {
      setLaden(false);
    }
  }, [lang, recordScope, stabieleContext, veiligeKey]);

  useEffect(() => {
    void laadt();
  }, [laadt]);

  const voegToe = async () => {
    if (bezig || !veiligeKey) return;
    const valid = valideerNotitieInvoer(nieuwTekst);
    if (!valid.ok) {
      setFout(kies(lang, valid.fout));
      return;
    }
    setBezig(true);
    setFout('');
    try {
      const res = await api.post('/api/owner/kluis/notities/toevoegen', {
        ...stabieleContext,
        recordScope,
        recordKey: veiligeKey,
        tekst: valid.tekst,
      });
      const nieuw = res?.data?.item as KluisNotitie | undefined;
      if (nieuw) setItems((prev) => [...prev, nieuw]);
      else await laadt();
      setNieuwTekst('');
      emitCanonicalNotice({
        kind: 'success',
        source: 'kluis.notitie',
        text: tr(lang, 'Нотатку додано до блоку.', 'Notitie toegevoegd aan het blok.'),
        dedupeSeconds: 3,
      });
    } catch (e) {
      const msg = kluisFoutTekst(apiFoutCode(e), lang);
      setFout(msg);
      emitCanonicalNotice({
        kind: 'error',
        source: 'kluis.notitie',
        text: msg,
        dedupeSeconds: 3,
      });
    } finally {
      setBezig(false);
    }
  };

  const bewerkOpslaan = async (id: string) => {
    if (bezig) return;
    const valid = valideerNotitieInvoer(bewerkTekst);
    if (!valid.ok) {
      setFout(kies(lang, valid.fout));
      return;
    }
    setBezig(true);
    setFout('');
    try {
      const res = await api.post('/api/owner/kluis/notities/bewerken', {
        ...stabieleContext,
        id,
        tekst: valid.tekst,
      });
      const bijgewerkt = res?.data?.item as KluisNotitie | undefined;
      if (bijgewerkt) {
        setItems((prev) => prev.map((it) => (it.id === id ? bijgewerkt : it)));
      } else {
        await laadt();
      }
      setBewerkId(null);
      setBewerkTekst('');
      emitCanonicalNotice({
        kind: 'success',
        source: 'kluis.notitie',
        text: tr(lang, 'Нотатку оновлено.', 'Notitie bijgewerkt.'),
        dedupeSeconds: 3,
      });
    } catch (e) {
      const msg = kluisFoutTekst(apiFoutCode(e), lang);
      setFout(msg);
      emitCanonicalNotice({ kind: 'error', source: 'kluis.notitie', text: msg, dedupeSeconds: 3 });
    } finally {
      setBezig(false);
    }
  };

  const verwijder = async (id: string) => {
    if (bezig) return;
    setBezig(true);
    setFout('');
    try {
      await api.post('/api/owner/kluis/notities/verwijderen', { ...stabieleContext, id });
      setItems((prev) => prev.filter((it) => it.id !== id));
      setBevestigVerwijderId(null);
      emitCanonicalNotice({
        kind: 'info',
        source: 'kluis.notitie',
        text: tr(lang, 'Нотатку видалено.', 'Notitie verwijderd.'),
        dedupeSeconds: 3,
      });
    } catch (e) {
      const msg = kluisFoutTekst(apiFoutCode(e), lang);
      setFout(msg);
      emitCanonicalNotice({ kind: 'error', source: 'kluis.notitie', text: msg, dedupeSeconds: 3 });
    } finally {
      setBezig(false);
    }
  };

  if (!veiligeKey) return null;

  return (
    <section
      className='kl-notities'
      data-kluis-notities={`${recordScope}:${veiligeKey}`}
      aria-label={tr(lang, titelUk, titelNl)}
    >
      <div className='kl-kop-balk'>
        <div className='kl-kop-titel'>
          <MessageSquare aria-hidden='true' size={16} />
          <h4>{tr(lang, titelUk, titelNl)}</h4>
          <HulpVraag k='kluis.notities' lang={lang} />
          <span className='kl-badge is-muted'>{items.length}</span>
        </div>
      </div>

      {toegangGeweigerd ? (
        <p className='kl-melding is-warn' role='status'>
          {tr(
            lang,
            'Доступ до нотаток цього сховища обмежено власником.',
            'Toegang tot notities van deze kluis is voorbehouden aan de eigenaar.',
          )}
        </p>
      ) : null}

      {fout ? (
        <p className='kl-melding is-fout' role='alert'>
          {fout}
        </p>
      ) : null}

      {laden ? (
        <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.84rem' }}>
          {tr(lang, 'Завантаження нотаток…', 'Notities laden…')}
        </p>
      ) : items.length === 0 && !toegangGeweigerd ? (
        <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.84rem' }}>
          {tr(
            lang,
            'Поки що нотаток немає. Додайте робочий коментар нижче (без секретних значень).',
            'Nog geen notities. Voeg hieronder een werknotitie toe (zonder geheime waarden).',
          )}
        </p>
      ) : null}

      {items.length > 0 ? (
        <ol className='kl-notities-lijst'>
          {items.map((n) => {
            const auteurNaam = n.auteur.naam || n.auteur.email || tr(lang, 'Користувач', 'Gebruiker');
            const isBewerken = bewerkId === n.id;
            const isVerwijder = bevestigVerwijderId === n.id;
            return (
              <li key={n.id} className='kl-notitie-bubbel' data-kluis-notitie-id={n.id}>
                <span className='kl-avatar' title={n.auteur.email || auteurNaam}>
                  {n.auteur.foto ? (
                    <img
                      src={n.auteur.foto}
                      alt=''
                      referrerPolicy='no-referrer'
                      loading='lazy'
                      width={34}
                      height={34}
                    />
                  ) : (
                    <b aria-hidden='true'>{initialen(n.auteur.naam, n.auteur.email)}</b>
                  )}
                </span>
                <div className='kl-notitie-inhoud'>
                  <div className='kl-notitie-kop'>
                    <strong>{auteurNaam}</strong>
                    <time
                      dateTime={new Date(n.createdAt).toISOString()}
                      title={datumTijdTekst(n.createdAt, lang)}
                      style={{ color: 'var(--muted)' }}
                    >
                      {geledenTekst(n.createdAt, lang)} · {datumTijdTekst(n.createdAt, lang)}
                    </time>
                    {n.editedAt ? (
                      <span className='kl-badge is-muted'>
                        {tr(lang, '(редаговано)', '(bewerkt)')}
                      </span>
                    ) : null}
                  </div>

                  {isBewerken ? (
                    <div className='kl-notitie-invoer'>
                      <textarea
                        aria-label={tr(lang, 'Редагувати текст нотатки', 'Notitietekst bewerken')}
                        value={bewerkTekst}
                        maxLength={KLUIS_NOTITIE_MAX_TEKST}
                        onChange={(e) => setBewerkTekst(e.target.value)}
                      />
                      <button
                        type='button'
                        className='kl-knop is-primair'
                        disabled={bezig}
                        onClick={() => void bewerkOpslaan(n.id)}
                      >
                        <Check aria-hidden='true' size={16} />
                        {tr(lang, 'Зберегти', 'Opslaan')}
                      </button>
                      <button
                        type='button'
                        className='kl-knop'
                        disabled={bezig}
                        onClick={() => {
                          setBewerkId(null);
                          setBewerkTekst('');
                        }}
                      >
                        <X aria-hidden='true' size={16} />
                        {tr(lang, 'Скасувати', 'Annuleren')}
                      </button>
                    </div>
                  ) : (
                    <p className='kl-notitie-tekst'>{n.tekst}</p>
                  )}

                  {!isBewerken && (n.canEdit || n.canDelete) ? (
                    <div className='kl-kaart-acties'>
                      {n.canEdit ? (
                        <button
                          type='button'
                          className='kl-knop'
                          disabled={bezig}
                          onClick={() => {
                            setBewerkId(n.id);
                            setBewerkTekst(n.tekst);
                            setBevestigVerwijderId(null);
                          }}
                          data-kluis-notitie-bewerk={n.id}
                        >
                          <Pencil aria-hidden='true' size={14} />
                          {tr(lang, 'Змінити', 'Bewerken')}
                        </button>
                      ) : null}
                      {n.canDelete && !isVerwijder ? (
                        <button
                          type='button'
                          className='kl-knop is-gevaar'
                          disabled={bezig}
                          onClick={() => setBevestigVerwijderId(n.id)}
                          data-kluis-notitie-verwijder={n.id}
                        >
                          <Trash2 aria-hidden='true' size={14} />
                          {tr(lang, 'Видалити', 'Verwijderen')}
                        </button>
                      ) : null}
                      {isVerwijder ? (
                        <>
                          <button
                            type='button'
                            className='kl-knop is-gevaar'
                            disabled={bezig}
                            onClick={() => void verwijder(n.id)}
                            data-kluis-notitie-bevestig-verwijder={n.id}
                          >
                            {tr(lang, 'Підтвердити видалення', 'Verwijderen bevestigen')}
                          </button>
                          <button
                            type='button'
                            className='kl-knop'
                            disabled={bezig}
                            onClick={() => setBevestigVerwijderId(null)}
                          >
                            {tr(lang, 'Скасувати', 'Annuleren')}
                          </button>
                        </>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      ) : null}

      {!toegangGeweigerd ? (
        <form
          className='kl-notitie-invoer'
          onSubmit={(e) => {
            e.preventDefault();
            void voegToe();
          }}
        >
          <textarea
            aria-label={tr(lang, 'Нова нотатка до блоку', 'Nieuwe notitie bij dit blok')}
            placeholder={tr(
              lang,
              'Додати нотатку (контекст, навіщо ключ, коли оновити — без самого секрету)…',
              'Notitie toevoegen (context, doel, vernieuwdatum — zonder het echte geheim)…',
            )}
            value={nieuwTekst}
            maxLength={KLUIS_NOTITIE_MAX_TEKST}
            onChange={(e) => setNieuwTekst(e.target.value)}
            disabled={bezig}
            data-kluis-notitie-invoer={`${recordScope}:${veiligeKey}`}
          />
          <button
            type='submit'
            className='kl-knop is-primair'
            disabled={bezig || !nieuwTekst.trim()}
            data-kluis-notitie-verzend={`${recordScope}:${veiligeKey}`}
          >
            <Send aria-hidden='true' size={15} />
            {tr(lang, 'Надіслати', 'Plaatsen')}
          </button>
        </form>
      ) : null}
    </section>
  );
}
