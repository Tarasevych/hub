/**
 * FACTUUR-001: Прозорий інтерактивний бейдж обробки листа ШІ («Оброблено ШІ / Verwerkt door AI»).
 * Показується в AiVertalingBalk і ContextPaneel для перекладу, резюме, сортування чи чернетки.
 * Дозволяє в 1 клік відкрити деталі, виправити результат (без втрати оригіналу)
 * або скасувати обробку ШІ.
 */
import { useEffect, useState } from 'react';
import { Pencil, RotateCcw, ShieldCheck } from 'lucide-react';
import type { AiVerwerkingSoort, MailAiVerwerkingRecord } from '../../shared/eenvoudige-factuur-model';
import { api } from '../platform/client';

export type LiveAiVerwerking = {
  id?: string;
  soort: AiVerwerkingSoort;
  actorNaam: string;
  motorId?: string;
  doelTaal?: string;
  watGewijzigd: string;
  origineelTekst?: string;
  resultaatTekst?: string;
};

export type AiVerwerkingBadgeProps = {
  lang: 'uk' | 'nl';
  accountId: string;
  berichtId: string;
  verwerkContext?: Record<string, unknown>;
  liveVerwerking?: LiveAiVerwerking | null;
  verwijzingTestId?: string;
  onCorrigeren?: (record: MailAiVerwerkingRecord) => void;
  onTerugdraaien?: (record: MailAiVerwerkingRecord) => void;
};

const SOORT_LABEL: Record<AiVerwerkingSoort, { uk: string; nl: string }> = {
  vertaling: { uk: 'Переклад', nl: 'Vertaling' },
  samenvatting: { uk: 'Резюме / аналіз', nl: 'Samenvatting / analyse' },
  sortering: { uk: 'Сортування', nl: 'Sortering' },
  concept: { uk: 'Чернетка відповіді', nl: 'Antwoordconcept' },
};

export default function AiVerwerkingBadge({
  lang,
  accountId,
  berichtId,
  verwerkContext,
  liveVerwerking,
  verwijzingTestId = 'ai-vb-verwerkt',
  onCorrigeren,
  onTerugdraaien,
}: AiVerwerkingBadgeProps) {
  const nl = lang === 'nl';
  const t = (uk: string, nlTekst: string) => (nl ? nlTekst : uk);

  const [records, setRecords] = useState<MailAiVerwerkingRecord[]>([]);
  const [open, setOpen] = useState(false);
  const [bewerkOpen, setBewerkOpen] = useState(false);
  const [bewerkTekst, setBewerkTekst] = useState('');
  const [bezig, setBezig] = useState(false);
  const [statusMelding, setStatusMelding] = useState('');

  useEffect(() => {
    setOpen(false);
    setBewerkOpen(false);
    setStatusMelding('');
    if (!berichtId) {
      setRecords([]);
      return;
    }
    let actief = true;
    void api
      .post('/api/owner/mail/ai-verwerking/lijst', { ...(verwerkContext || {}), accountId, berichtId })
      .then((res) => {
        if (!actief) return;
        const lijst = Array.isArray(res.data?.verwerkingen)
          ? (res.data.verwerkingen as MailAiVerwerkingRecord[])
          : [];
        setRecords(lijst);
      })
      .catch(() => {
        if (actief) setRecords([]);
      });
    return () => {
      actief = false;
    };
  }, [accountId, berichtId]);

  const actiefServer = records.find((r) => r.status !== 'teruggedraaid') || null;
  const actiefRecord: MailAiVerwerkingRecord | null =
    actiefServer ||
    (liveVerwerking
      ? {
          id: liveVerwerking.id || `lokaal:${berichtId || 'huidig'}`,
          userId: '',
          ruimte: 'prive',
          accountId: accountId || 'standaard',
          berichtId,
          soort: liveVerwerking.soort,
          actorNaam: liveVerwerking.actorNaam,
          motorId: liveVerwerking.motorId || 'standaard',
          doelTaal: liveVerwerking.doelTaal || '',
          watGewijzigd: liveVerwerking.watGewijzigd,
          origineelTekst: liveVerwerking.origineelTekst || '',
          resultaatTekst: liveVerwerking.resultaatTekst || '',
          gecorrigeerdTekst: '',
          status: 'actief',
          aangemaaktOp: new Date().toISOString(),
          bijgewerktOp: new Date().toISOString(),
        }
      : null);

  if (!actiefRecord) return null;

  const soortLabel = SOORT_LABEL[actiefRecord.soort] || SOORT_LABEL.vertaling;
  const huidigResultaat = actiefRecord.gecorrigeerdTekst || actiefRecord.resultaatTekst;

  async function slaCorrectieOp() {
    if (!actiefRecord) return;
    const tekst = bewerkTekst.trim();
    if (!tekst) return;
    setBezig(true);
    setStatusMelding('');
    try {
      let bijgewerkt: MailAiVerwerkingRecord = {
        ...actiefRecord,
        gecorrigeerdTekst: tekst,
        status: 'gecorrigeerd',
        bijgewerktOp: new Date().toISOString(),
      };
      if (actiefRecord.id.startsWith('lokaal:')) {
        const reg = await api.post('/api/owner/mail/ai-verwerking/registreren', {
          ...(verwerkContext || {}),
          accountId,
          berichtId,
          soort: actiefRecord.soort,
          actorNaam: actiefRecord.actorNaam,
          motorId: actiefRecord.motorId,
          doelTaal: actiefRecord.doelTaal,
          watGewijzigd: actiefRecord.watGewijzigd,
          origineelTekst: actiefRecord.origineelTekst,
          resultaatTekst: actiefRecord.resultaatTekst,
        });
        const regId = String(reg.data?.verwerking?.id || '');
        if (regId) {
          const cor = await api.post('/api/owner/mail/ai-verwerking/corrigeren', {
            ...(verwerkContext || {}),
            verwerkingId: regId,
            gecorrigeerdTekst: tekst,
          });
          if (cor.data?.verwerking) bijgewerkt = cor.data.verwerking as MailAiVerwerkingRecord;
        }
      } else {
        const cor = await api.post('/api/owner/mail/ai-verwerking/corrigeren', {
          ...(verwerkContext || {}),
          verwerkingId: actiefRecord.id,
          gecorrigeerdTekst: tekst,
        });
        if (cor.data?.verwerking) bijgewerkt = cor.data.verwerking as MailAiVerwerkingRecord;
      }
      setRecords((oud) => [bijgewerkt, ...oud.filter((r) => r.id !== bijgewerkt.id && r.id !== actiefRecord.id)]);
      setBewerkOpen(false);
      setStatusMelding(t('Виправлення збережено, оригінал не втрачено.', 'Correctie opgeslagen, origineel behouden.'));
      onCorrigeren?.(bijgewerkt);
    } catch {
      setStatusMelding(t('Не вдалося зберегти виправлення.', 'Correctie opslaan mislukt.'));
    } finally {
      setBezig(false);
    }
  }

  async function draaiTerug() {
    if (!actiefRecord) return;
    setBezig(true);
    setStatusMelding('');
    try {
      let teruggedraaid: MailAiVerwerkingRecord = {
        ...actiefRecord,
        status: 'teruggedraaid',
        bijgewerktOp: new Date().toISOString(),
      };
      if (!actiefRecord.id.startsWith('lokaal:')) {
        const res = await api.post('/api/owner/mail/ai-verwerking/terugdraaien', {
          ...(verwerkContext || {}),
          verwerkingId: actiefRecord.id,
        });
        if (res.data?.verwerking) teruggedraaid = res.data.verwerking as MailAiVerwerkingRecord;
      }
      setRecords((oud) => oud.map((r) => (r.id === actiefRecord.id ? teruggedraaid : r)));
      setBewerkOpen(false);
      setOpen(false);
      onTerugdraaien?.(teruggedraaid);
    } catch {
      setStatusMelding(t('Не вдалося скасувати обробку ШІ.', 'AI-bewerking terugdraaien mislukt.'));
    } finally {
      setBezig(false);
    }
  }

  return (
    <div className="ai-vb-verwerkt-doos">
      <button
        type="button"
        className="ai-vb-verwerkt ai-vb-verwerkt-knop"
        data-testid={verwijzingTestId}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <ShieldCheck size={13} aria-hidden="true" />
        <span>
          {t('Оброблено ШІ', 'Verwerkt door AI')} · {actiefRecord.actorNaam} ({t(soortLabel.uk, soortLabel.nl)})
          {actiefRecord.status === 'gecorrigeerd' ? ` · ${t('виправлено', 'gecorrigeerd')}` : ''}
        </span>
      </button>

      {open && (
        <div className="ai-vb-verwerkt-details" data-testid={`${verwijzingTestId}-details`}>
          <p className="ai-vb-verwerkt-regel">
            <strong>{t('Хто обробив:', 'Verwerkt door:')}</strong> {actiefRecord.actorNaam} ({t(soortLabel.uk, soortLabel.nl)})
          </p>
          <p className="ai-vb-verwerkt-regel">
            <strong>{t('Що змінено:', 'Wat is gewijzigd:')}</strong>{' '}
            {actiefRecord.watGewijzigd || t('Текст оброблено помічником.', 'Tekst verwerkt door assistent.')}
          </p>
          {actiefRecord.origineelTekst && (
            <p className="ai-vb-verwerkt-origineel" data-testid={`${verwijzingTestId}-origineel`}>
              <strong>{t('Оригінал збережено:', 'Origineel behouden:')}</strong>{' '}
              <span>{actiefRecord.origineelTekst.slice(0, 240)}</span>
            </p>
          )}
          {huidigResultaat && !bewerkOpen && (
            <p className="ai-vb-verwerkt-resultaat">
              <strong>{t('Результат:', 'Resultaat:')}</strong> <span>{huidigResultaat.slice(0, 240)}</span>
            </p>
          )}

          <div className="ai-vb-verwerkt-acties">
            <button
              type="button"
              className="mk-knop"
              disabled={bezig}
              data-testid={`${verwijzingTestId}-btn-corrigeren`}
              onClick={() => {
                setBewerkTekst(huidigResultaat);
                setBewerkOpen((v) => !v);
              }}
            >
              <Pencil size={12} aria-hidden="true" /> {t('Виправити', 'Corrigeren')}
            </button>
            <button
              type="button"
              className="mk-knop"
              disabled={bezig}
              data-testid={`${verwijzingTestId}-btn-terugdraaien`}
              onClick={() => void draaiTerug()}
            >
              <RotateCcw size={12} aria-hidden="true" /> {t('Скасувати обробку ШІ', 'AI-bewerking terugdraaien')}
            </button>
          </div>

          {bewerkOpen && (
            <div className="ai-vb-verwerkt-bewerk">
              <textarea
                rows={3}
                value={bewerkTekst}
                onChange={(e) => setBewerkTekst(e.target.value)}
                data-testid={`${verwijzingTestId}-corrigere-tekst`}
                aria-label={t('Виправлений текст ШІ', 'Gecorrigeerde AI-tekst')}
              />
              <button
                type="button"
                className="mk-knop mk-knop-primair"
                disabled={bezig || !bewerkTekst.trim()}
                data-testid={`${verwijzingTestId}-btn-opslaan`}
                onClick={() => void slaCorrectieOp()}
              >
                {t('Зберегти виправлення', 'Correctie opslaan')}
              </button>
            </div>
          )}

          {statusMelding && (
            <p role="status" className="ai-vb-verwerkt-status">
              {statusMelding}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
