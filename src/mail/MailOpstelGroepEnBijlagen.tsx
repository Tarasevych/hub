// Гнучке групування, вибір скриньки, автопідказки, зони перетягування та єдине меню вкладень для «Новий лист» (MAILGROEP-002).
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  FileText,
  FolderPlus,
  ImagePlus,
  Link2,
  LoaderCircle,
  Mail,
  Paperclip,
  Plus,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import Merk from '../merk/Merk';
import KeuzeMenu from '../ontwerp/KeuzeMenu';
import AfzenderFoto from '../afzenders/AfzenderFoto';
import { splitsAfzender } from '../mail-afzender-weergave';
import { api } from '../platform/client';
import { laagBoven, menuPlaats } from '../mail-opstel-menu-plaats';
import { weergaveAccountNu } from '../gedeelde-voorkeuren';
import type { CloudBestand } from '../../shared/cloud-vnext-model';
import type { IntegratiesUit } from '../cloud-vnext/cloud-client';
import {
  MAIL_AANBIEDER_GRENZEN,
  OPEN_CC_VEILIGE_GRENS,
  type GroepOntvangerDoel,
  type MailKanaalPaspoort,
} from '../../shared/mail-aanbieder-grenzen';
import {
  berekenGroepLidmaatschap,
  mailAdressenUitTekst,
  type MailBerichtVoorGroep,
  type MailGroepDefinitie,
  type MailLijstEenheid,
  type MailOndubbeldBericht,
  type MailVerzendAlias,
} from '../../shared/mail-groepering';
import type { MailGroepOverzichtRij } from './MailGroepenBoom';
import { GroepIcoonWeergave } from './mail-groep-icoon-catalogus';
import {
  bouwGroepOntvangerKandidaten,
  mailGroepenWerkruimteBeheer,
  trekAdresEnNaam,
  useMailGroepenWerkruimte,
  verzamelClientPlusIndexBerichten,
  type MailSleepPayload,
} from './mail-groepen-werkruimte-staat';

import {
  schrijfOntvangerSleepGegevens,
  zetActieveOntvangerSleep,
} from './MailOntvangerChipsVeld';

export type OpstelTaal = 'uk' | 'nl';
export type OpstelGroepBezorgModus = 'verborgen_bcc' | 'persoonlijk_1op1' | 'aan' | 'cc';
export type OpstelGekoppeldeGroep = {
  groepId: string;
  modus: OpstelGroepBezorgModus;
  uitgeslotenEmails: string[];
  aangepasteEmails?: Record<string, string>;
};
export type OpstelGroepInhoudSjabloon = 'overzicht' | 'volledig' | 'deelnemers';
export type OpstelBijlageBronTab = 'apparaat' | 'intern' | 'drive' | 'groepen' | 'extern';
export type OpstelBijlageUploadItem = {
  blob: Blob;
  filename: string;
  contentType?: string;
};

type ApiContext = { service: string; tabContext: string; sourceOrigin: string };

export type OpstelContactSuggestie = {
  email: string;
  naam: string;
  groepNamen: string[];
};

export type OpstelOnderwerpSuggestie = {
  onderwerp: string;
  groepId?: string;
  groepNaam?: string;
  afzender?: string;
};

const escHtml = (v: string): string =>
  String(v || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const base64NaarBlob = (b64: string, mime: string): Blob => {
  const schoon = String(b64 || '').replace(/-/g, '+').replace(/_/g, '/');
  const padded = schoon.padEnd(Math.ceil(schoon.length / 4) * 4, '=');
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime || 'application/octet-stream' });
};

const formaatBytes = (bytes: number, nl: boolean): string => {
  if (!bytes || bytes < 1024) return `${Math.max(1, bytes || 0)} ${nl ? 'B' : 'Б'}`;
  if (bytes < 1048576) return `${Math.max(1, Math.round(bytes / 1024))} ${nl ? 'KB' : 'КБ'}`;
  const mb = (bytes / 1048576).toFixed(1);
  return `${nl ? mb : mb.replace('.', ',')} ${nl ? 'MB' : 'МБ'}`;
};

function useZwevendPlek(
  open: boolean,
  ankerRef: RefObject<HTMLElement | null>,
  paneelRef: RefObject<HTMLElement | null>,
  uitlijning: 'links' | 'rechts',
  minBreedte: number,
  maxBreedte: number,
  gewensteHoogte = 360,
): CSSProperties {
  const [stijl, setStijl] = useState<CSSProperties>({
    position: 'fixed',
    left: 12,
    top: 12,
    visibility: 'hidden',
  });

  useLayoutEffect(() => {
    if (!open) {
      setStijl({ position: 'fixed', left: 12, top: 12, visibility: 'hidden' });
      return;
    }
    const zet = () => {
      const a = ankerRef.current;
      const p = paneelRef.current;
      if (!a || !p) return;
      const meetAnker = a.tagName === 'INPUT' ? (a.closest<HTMLElement>('.mail-ontvanger-rij, .mail-new-message-field') || a) : a;
      const ar = meetAnker.getBoundingClientRect();
      const vv = window.visualViewport;
      const vp = {
        x: vv?.offsetLeft ?? 0,
        y: vv?.offsetTop ?? 0,
        w: vv?.width ?? window.innerWidth,
        h: vv?.height ?? window.innerHeight,
      };
      const w = Math.min(maxBreedte, Math.max(minBreedte, Math.round(ar.width)), Math.max(240, vp.w - 16));
      const h = Math.min(gewensteHoogte, Math.max(180, p.scrollHeight || gewensteHoogte));
      const res = menuPlaats(ar, { w, h }, vp, uitlijning);
      setStijl({
        position: 'fixed',
        left: res.left,
        top: res.top,
        width: w,
        maxHeight: res.maxHoogte,
        zIndex: Math.max(100_200, laagBoven(a) + 10),
      });
    };
    zet();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(zet) : null;
    if (paneelRef.current) ro?.observe(paneelRef.current);
    const vv = window.visualViewport;
    window.addEventListener('resize', zet);
    document.addEventListener('scroll', zet, true);
    vv?.addEventListener('resize', zet);
    vv?.addEventListener('scroll', zet);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', zet);
      document.removeEventListener('scroll', zet, true);
      vv?.removeEventListener('resize', zet);
      vv?.removeEventListener('scroll', zet);
    };
  }, [open, uitlijning, minBreedte, maxBreedte, gewensteHoogte]);

  return stijl;
}

function useSluitBuitenPortaal(
  open: boolean,
  opSluit: () => void,
  refs: Array<RefObject<HTMLElement | null>>,
): void {
  useEffect(() => {
    if (!open) return;
    const opPointer = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (refs.some((r) => r.current?.contains(target))) return;
      opSluit();
    };
    const opKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        opSluit();
      }
    };
    document.addEventListener('pointerdown', opPointer, true);
    document.addEventListener('keydown', opKey, true);
    return () => {
      document.removeEventListener('pointerdown', opPointer, true);
      document.removeEventListener('keydown', opKey, true);
    };
  }, [open, opSluit]);
}

export function useOpstelGroepContext(open: boolean, context: ApiContext, accountId: string) {
  const werkruimteStaat = useMailGroepenWerkruimte();
  const snap = werkruimteStaat.overzichtSnapshot;
  const laadBezigRef = useRef(false);

  useEffect(() => {
    if (!open || snap || laadBezigRef.current) return;
    const acc = weergaveAccountNu();
    if (!acc || acc === 'anon' || acc.startsWith('anon:')) return;
    laadBezigRef.current = true;
    void api
      .post('/api/owner/mail/postvak/overzicht', {
        ...context,
        kanaalSleutel: 'all',
        groepId: '',
      })
      .then((resp) => {
        const d = (resp.data || {}) as {
          ok?: boolean;
          kanalen?: MailKanaalPaspoort[];
          groepen?: MailGroepOverzichtRij[];
          eenheden?: MailLijstEenheid[];
          zonderGroepAantal?: number;
          oudeRegelsVoorbeeld?: boolean;
        };
        if (!d.ok) return;
        const kanalen = Array.isArray(d.kanalen) ? d.kanalen : [];
        const groepen = Array.isArray(d.groepen) ? d.groepen : [];
        const eenheden = Array.isArray(d.eenheden) ? d.eenheden : [];
        const bronBerichten = eenheden
          .filter((e): e is Extract<MailLijstEenheid, { soort: 'bericht' }> => e.soort === 'bericht')
          .map((e) => e.bericht);
        const clientBerichten: MailBerichtVoorGroep[] = bronBerichten.map((b) => ({
          id: b.id,
          draadId: b.draadId,
          accountSleutel: b.accountSleutel,
          accountAdres: b.accountAdres,
          aanbieder: b.aanbieder,
          merk: b.merk,
          kanaalStatus: b.kanaalStatus,
          van: b.van,
          aan: b.aan,
          cc: b.cc,
          onderwerp: b.onderwerp,
          uittreksel: b.uittreksel,
          ontvangenOp: b.ontvangenOp,
          ongelezen: b.ongelezen,
          ster: b.ster,
          heeftBijlage: Boolean(b.heeftBijlage),
          uitgaand: b.uitgaand,
        }));
        mailGroepenWerkruimteBeheer.zetOverzichtSnapshot({
          kanalen,
          groepen,
          eenheden,
          zonderGroepAantal: Number(d.zonderGroepAantal || 0),
          oudeRegelsVoorbeeld: Boolean(d.oudeRegelsVoorbeeld),
          bronBerichten,
          clientBerichten,
        });
      })
      .catch(() => undefined)
      .finally(() => {
        laadBezigRef.current = false;
      });
  }, [open, snap, context.service, context.tabContext, context.sourceOrigin, accountId]);

  return useMemo(() => {
    const groepen = (snap?.groepen || []).filter((g) => g.actief !== false);
    const kanalen = snap?.kanalen || [];
    const alleBerichten: MailOndubbeldBericht[] = snap
      ? verzamelClientPlusIndexBerichten(snap)
      : [];
    const lidmaatschap = berekenGroepLidmaatschap(
      alleBerichten,
      groepen as MailGroepDefinitie[],
    );
    const eigenAdressen = new Set<string>(
      kanalen.map((k) => k.email.trim().toLowerCase()).filter(Boolean),
    );
    const berichtPerId = new Map<string, MailOndubbeldBericht>();
    for (const b of alleBerichten) berichtPerId.set(b.id, b);

    const kandidatenPerGroep = new Map<string, GroepOntvangerDoel[]>();
    const onderwerpenPerGroep = new Map<string, string[]>();
    const berichtenPerGroep = new Map<string, MailOndubbeldBericht[]>();
    const contactKaart = new Map<string, OpstelContactSuggestie>();
    const onderwerpSet = new Set<string>();
    const onderwerpSuggesties: OpstelOnderwerpSuggestie[] = [];

    for (const g of groepen) {
      const ids = lidmaatschap.perGroep.get(g.id) || [];
      const bLijst = ids
        .map((id) => berichtPerId.get(id))
        .filter((x): x is MailOndubbeldBericht => Boolean(x));
      berichtenPerGroep.set(g.id, bLijst);
      const kandidaten = bouwGroepOntvangerKandidaten(bLijst, eigenAdressen);
      kandidatenPerGroep.set(g.id, kandidaten);
      for (const k of kandidaten) {
        const cur = contactKaart.get(k.email);
        if (cur) {
          if (!cur.groepNamen.includes(g.naam)) cur.groepNamen.push(g.naam);
          if (!cur.naam && k.naam) cur.naam = k.naam;
        } else {
          contactKaart.set(k.email, {
            email: k.email,
            naam: k.naam || '',
            groepNamen: [g.naam],
          });
        }
      }
      const onds: string[] = [];
      const gezienOnd = new Set<string>();
      for (const b of bLijst) {
        const s = String(b.onderwerp || '').trim();
        if (!s || gezienOnd.has(s.toLowerCase())) continue;
        gezienOnd.add(s.toLowerCase());
        onds.push(s);
        if (!onderwerpSet.has(s.toLowerCase())) {
          onderwerpSet.add(s.toLowerCase());
          onderwerpSuggesties.push({
            onderwerp: s,
            groepId: g.id,
            groepNaam: g.naam,
            afzender: b.van,
          });
        }
      }
      onderwerpenPerGroep.set(g.id, onds);
    }

    for (const b of alleBerichten) {
      for (const bron of [b.van, b.aan, b.cc || '']) {
        for (const deel of String(bron || '').split(/[,;]/)) {
          const parsed = trekAdresEnNaam(deel);
          if (!parsed.email || eigenAdressen.has(parsed.email)) continue;
          if (!contactKaart.has(parsed.email)) {
            contactKaart.set(parsed.email, {
              email: parsed.email,
              naam: parsed.naam || '',
              groepNamen: [],
            });
          }
        }
      }
      const s = String(b.onderwerp || '').trim();
      if (s && !onderwerpSet.has(s.toLowerCase())) {
        onderwerpSet.add(s.toLowerCase());
        onderwerpSuggesties.push({ onderwerp: s, afzender: b.van });
      }
    }

    return {
      groepen,
      kanalen,
      aliassen: werkruimteStaat.verzendAliassen,
      eigenLogos: werkruimteStaat.eigenLogos,
      alleBerichten,
      berichtPerId,
      lidmaatschapPerGroep: lidmaatschap.perGroep,
      berichtenPerGroep,
      kandidatenPerGroep,
      onderwerpenPerGroep,
      contactSuggesties: [...contactKaart.values()],
      onderwerpSuggesties,
    };
  }, [snap, werkruimteStaat.eigenLogos, werkruimteStaat.verzendAliassen]);
}

export function bouwGroepInhoudHtml(opts: {
  taal: OpstelTaal;
  titel: string;
  berichten: readonly MailOndubbeldBericht[];
  kandidaten: readonly GroepOntvangerDoel[];
  sjabloon: OpstelGroepInhoudSjabloon;
}): string {
  const nl = opts.taal === 'nl';
  const kop = escHtml(opts.titel || (nl ? 'Mailgroep' : 'Група листів'));
  if (opts.sjabloon === 'deelnemers') {
    const rijen = opts.kandidaten
      .slice(0, 40)
      .map((k) => {
        const naam = k.naam ? `${escHtml(k.naam)} &lt;${escHtml(k.email)}&gt;` : escHtml(k.email);
        return `<li>${naam}</li>`;
      })
      .join('');
    return `<div><p><strong>${nl ? 'Deelnemers' : 'Учасники'} — ${kop} (${opts.kandidaten.length})</strong></p><ul>${rijen || `<li>${nl ? 'Geen adressen' : 'Немає адрес'}</li>`}</ul></div>`;
  }
  const items = opts.berichten.slice(0, opts.sjabloon === 'volledig' ? 20 : 12);
  const regels = items
    .map((b) => {
      const datum = b.ontvangenOp
        ? new Date(b.ontvangenOp).toLocaleDateString(nl ? 'nl-BE' : 'uk-UA', {
            day: '2-digit',
            month: 'short',
          })
        : '';
      const ond = escHtml(b.onderwerp || (nl ? '(geen onderwerp)' : '(без теми)'));
      const van = escHtml(b.van || b.accountAdres || '');
      if (opts.sjabloon === 'volledig') {
        const uittrek = escHtml((b.uittreksel || '').slice(0, 220));
        return `<li><strong>${ond}</strong> — ${van}${datum ? ` (${escHtml(datum)})` : ''}${uittrek ? `<br><span>${uittrek}</span>` : ''}</li>`;
      }
      return `<li><strong>${ond}</strong> · ${van}${datum ? ` · ${escHtml(datum)}` : ''}</li>`;
    })
    .join('');
  return `<div><p><strong>${kop} (${opts.berichten.length})</strong></p><ul>${regels}</ul></div>`;
}

export function maakEmlVanBericht(b: MailOndubbeldBericht): OpstelBijlageUploadItem {
  const safeName = (b.onderwerp || b.id || 'message')
    .replace(/[\\/:*?"<>|\r\n]+/g, ' ')
    .trim()
    .slice(0, 80) || 'message';
  const eml = [
    `From: ${b.van || b.accountAdres || 'unknown@example.com'}`,
    `To: ${b.aan || ''}`,
    `Subject: ${b.onderwerp || '(no subject)'}`,
    `Date: ${new Date(b.ontvangenOp || Date.now()).toUTCString()}`,
    'Content-Type: text/plain; charset=utf-8',
    '',
    b.uittreksel || b.onderwerp || '',
  ].join('\r\n');
  return {
    blob: new Blob([eml], { type: 'message/rfc822' }),
    filename: `${safeName}.eml`,
    contentType: 'message/rfc822',
  };
}

export function maakGroepDigestTxt(opts: {
  taal: OpstelTaal;
  titel: string;
  berichten: readonly MailOndubbeldBericht[];
  kandidaten: readonly GroepOntvangerDoel[];
}): OpstelBijlageUploadItem {
  const nl = opts.taal === 'nl';
  const lines: string[] = [
    `${opts.titel} (${opts.berichten.length})`,
    `${nl ? 'Deelnemers' : 'Отримувачі'}: ${opts.kandidaten.map((k) => (k.naam ? `${k.naam} <${k.email}>` : k.email)).join(', ')}`,
    '---',
    ...opts.berichten.map((b, i) => {
      const datum = b.ontvangenOp
        ? new Date(b.ontvangenOp).toLocaleString(nl ? 'nl-BE' : 'uk-UA')
        : '';
      return `${i + 1}. ${b.onderwerp || (nl ? '(geen onderwerp)' : '(без теми)')}\n   ${b.van} · ${datum}\n   ${b.uittreksel || ''}`;
    }),
  ];
  const safe = (opts.titel || 'groep').replace(/[\\/:*?"<>|\r\n]+/g, ' ').trim().slice(0, 80) || 'groep';
  return {
    blob: new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }),
    filename: `${safe}-digest.txt`,
    contentType: 'text/plain;charset=utf-8',
  };
}

export type OntcijferdeAfzenderKeuze = {
  soort: 'auto' | 'kanaal' | 'alias';
  kanaal: MailKanaalPaspoort | null;
  alias: MailVerzendAlias | null;
  accountId: string;
  kanaalSleutel: string;
  fromAliasEmail: string;
  fromDisplayName: string;
};

export function ontcijferAfzenderKeuze(
  waarde: string,
  kanalen: readonly MailKanaalPaspoort[],
  aliassen: readonly MailVerzendAlias[] = [],
): OntcijferdeAfzenderKeuze {
  const schoon = String(waarde || '').trim();
  if (!schoon) {
    return {
      soort: 'auto',
      kanaal: null,
      alias: null,
      accountId: '',
      kanaalSleutel: '',
      fromAliasEmail: '',
      fromDisplayName: '',
    };
  }
  if (schoon.startsWith('alias:')) {
    const aliasId = schoon.slice(6);
    const alias = aliassen.find((a) => a.id === aliasId) || null;
    if (alias) {
      const via =
        kanalen.find((k) => k.sleutel === alias.viaKanaalSleutel)
        || kanalen.find((k) => k.status === 'verbonden')
        || kanalen[0]
        || null;
      return {
        soort: 'alias',
        kanaal: via,
        alias,
        accountId: via?.accountId || '',
        kanaalSleutel: via?.sleutel || alias.viaKanaalSleutel,
        fromAliasEmail: alias.email,
        fromDisplayName: alias.weergaveNaam,
      };
    }
  }
  const aliasMatch = aliassen.find((a) => a.id === schoon || a.email.toLowerCase() === schoon.toLowerCase());
  if (aliasMatch) {
    const via =
      kanalen.find((k) => k.sleutel === aliasMatch.viaKanaalSleutel)
      || kanalen.find((k) => k.status === 'verbonden')
      || kanalen[0]
      || null;
    return {
      soort: 'alias',
      kanaal: via,
      alias: aliasMatch,
      accountId: via?.accountId || '',
      kanaalSleutel: via?.sleutel || aliasMatch.viaKanaalSleutel,
      fromAliasEmail: aliasMatch.email,
      fromDisplayName: aliasMatch.weergaveNaam,
    };
  }
  const kanaal =
    kanalen.find((k) => k.sleutel === schoon || k.accountId === schoon)
    || null;
  return {
    soort: 'kanaal',
    kanaal,
    alias: null,
    accountId: kanaal?.accountId || '',
    kanaalSleutel: kanaal?.sleutel || schoon,
    fromAliasEmail: '',
    fromDisplayName: '',
  };
}

export function bepaalStandaardAfzenderVoorBericht({
  bericht,
  groepId = '',
  kanalen,
  aliassen = [],
  fallbackKanaalSleutel = '',
}: {
  bericht?: Partial<Pick<MailOndubbeldBericht, 'accountSleutel' | 'accountAdres' | 'aan' | 'cc' | 'ontvangenOpKanalen'>> | null;
  groepId?: string;
  kanalen: readonly MailKanaalPaspoort[];
  aliassen?: readonly MailVerzendAlias[];
  fallbackKanaalSleutel?: string;
}): string {
  const ontvangstAdressen = new Set<string>();
  if (bericht) {
    for (const raw of [bericht.aan, bericht.cc]) {
      for (const a of mailAdressenUitTekst(String(raw || ''))) {
        if (a) ontvangstAdressen.add(a.toLowerCase());
      }
    }
    if (bericht.accountAdres) ontvangstAdressen.add(bericht.accountAdres.toLowerCase());
  }
  const isVerbonden = (sleutel: string) => {
    const k = kanalen.find((x) => x.sleutel === sleutel);
    return Boolean(k && k.status === 'verbonden');
  };
  if (ontvangstAdressen.size && aliassen.length) {
    const aliasHit =
      aliassen.find((a) => ontvangstAdressen.has(a.email.toLowerCase()) && (!groepId || a.groepIds?.includes(groepId)) && isVerbonden(a.viaKanaalSleutel))
      || aliassen.find((a) => ontvangstAdressen.has(a.email.toLowerCase()) && isVerbonden(a.viaKanaalSleutel))
      || aliassen.find((a) => ontvangstAdressen.has(a.email.toLowerCase()));
    if (aliasHit) return `alias:${aliasHit.id}`;
  }
  if (groepId && aliassen.length) {
    const grpAlias =
      aliassen.find((a) => a.groepIds?.includes(groepId) && isVerbonden(a.viaKanaalSleutel))
      || aliassen.find((a) => a.groepIds?.includes(groepId));
    if (grpAlias) return `alias:${grpAlias.id}`;
  }
  if (bericht) {
    if (bericht.accountSleutel) {
      const k = kanalen.find((x) => x.sleutel === bericht.accountSleutel);
      if (k && k.status === 'verbonden') return k.sleutel;
    }
    for (const kv of bericht.ontvangenOpKanalen || []) {
      const k = kanalen.find((x) => x.sleutel === kv.kanaalSleutel);
      if (k && k.status === 'verbonden') return k.sleutel;
    }
    for (const k of kanalen) {
      if (k.status === 'verbonden' && ontvangstAdressen.has(k.email.toLowerCase())) return k.sleutel;
    }
    if (bericht.accountSleutel) {
      const k = kanalen.find((x) => x.sleutel === bericht.accountSleutel);
      if (k) return k.sleutel;
    }
  }
  if (fallbackKanaalSleutel) {
    if (kanalen.some((x) => x.sleutel === fallbackKanaalSleutel)) return fallbackKanaalSleutel;
    if (fallbackKanaalSleutel.startsWith('alias:') && aliassen.some((a) => `alias:${a.id}` === fallbackKanaalSleutel)) {
      return fallbackKanaalSleutel;
    }
  }
  const def = kanalen.find((k) => k.status === 'verbonden') || kanalen[0];
  return def?.sleutel || '';
}

function fallbackKanaalNaam(k: MailKanaalPaspoort, naamPerSleutel: ReadonlyMap<string, string>): string {
  const gevonden = naamPerSleutel.get(k.sleutel);
  if (gevonden) return gevonden;
  const local = String(k.email || '').split('@')[0] || '';
  const schoon = local
    .replace(/[._-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
  return schoon || k.dienstNaam || k.email;
}

export function OpstelAfzenderRij({
  taal,
  kanalen,
  gekozenKanaalSleutel,
  opKiesKanaal,
  aliassen,
  groepen,
  compact = false,
  verbergLabel = false,
  toonAutoModus = false,
  autoModusLabel,
  groepContextId = '',
}: {
  taal: OpstelTaal;
  kanalen: readonly MailKanaalPaspoort[];
  gekozenKanaalSleutel: string;
  opKiesKanaal: (sleutel: string) => void;
  aliassen?: readonly MailVerzendAlias[];
  groepen?: readonly MailGroepOverzichtRij[];
  compact?: boolean;
  verbergLabel?: boolean;
  toonAutoModus?: boolean;
  autoModusLabel?: string;
  groepContextId?: string;
}) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);
  const werkruimteStaat = useMailGroepenWerkruimte();
  const effectieveAliassen = aliassen ?? werkruimteStaat.verzendAliassen;
  const effectieveGroepen = groepen ?? werkruimteStaat.overzichtSnapshot?.groepen ?? [];
  const naamPerKanaal = useMemo(() => {
    const m = new Map<string, string>();
    for (const b of werkruimteStaat.overzichtSnapshot?.bronBerichten || []) {
      if (!b.uitgaand || !b.accountSleutel || m.has(b.accountSleutel)) continue;
      const parsed = splitsAfzender(b.van || '');
      if (parsed.naam) m.set(b.accountSleutel, parsed.naam);
    }
    return m;
  }, [werkruimteStaat.overzichtSnapshot]);
  const groepNaamPerId = useMemo(
    () => new Map(effectieveGroepen.map((g) => [g.id, g.naam])),
    [effectieveGroepen],
  );

  const [open, setOpen] = useState(false);
  const [aliasVormOpen, setAliasVormOpen] = useState(false);
  const [aliasEmail, setAliasEmail] = useState('');
  const [aliasNaam, setAliasNaam] = useState('');
  const [aliasViaKanaal, setAliasViaKanaal] = useState('');
  const [koppelMetGroep, setKoppelMetGroep] = useState(Boolean(groepContextId));
  const knopRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const ontcijferd = useMemo(() => {
    if (toonAutoModus && !gekozenKanaalSleutel) {
      return ontcijferAfzenderKeuze('', kanalen, effectieveAliassen);
    }
    const direct = ontcijferAfzenderKeuze(gekozenKanaalSleutel, kanalen, effectieveAliassen);
    if (direct.kanaal || direct.alias) return direct;
    const def = kanalen.find((k) => k.status === 'verbonden') || kanalen[0];
    return ontcijferAfzenderKeuze(def?.sleutel || '', kanalen, effectieveAliassen);
  }, [toonAutoModus, gekozenKanaalSleutel, kanalen, effectieveAliassen]);

  useEffect(() => {
    if (aliasViaKanaal && kanalen.some((k) => k.sleutel === aliasViaKanaal)) return;
    const def = ontcijferd.kanaal || kanalen.find((k) => k.status === 'verbonden') || kanalen[0];
    if (def) setAliasViaKanaal(def.sleutel);
  }, [aliasViaKanaal, kanalen, ontcijferd.kanaal]);

  useEffect(() => {
    setKoppelMetGroep(Boolean(groepContextId));
  }, [groepContextId]);

  useSluitBuitenPortaal(open, () => {
    setOpen(false);
    setAliasVormOpen(false);
  }, [knopRef, menuRef]);
  const stijl = useZwevendPlek(open, knopRef, menuRef, 'links', 310, 440, 320);

  if (!kanalen.length && !ontcijferd.kanaal && !ontcijferd.alias) return null;
  const actiefKanaal = ontcijferd.kanaal;
  const actiefAlias = ontcijferd.alias;
  const grens = actiefKanaal ? MAIL_AANBIEDER_GRENZEN[actiefKanaal.aanbiederSoort] : null;
  const overLimiet = actiefKanaal && grens ? Math.max(0, grens.maxOntvangersPerDag - actiefKanaal.verzondenVandaagOntvangers) : 0;
  const profielMaat = compact ? 22 : 26;
  const merkMaat = compact ? 10 : 12;
  const actiefNaam = actiefAlias
    ? actiefAlias.weergaveNaam
    : actiefKanaal
      ? fallbackKanaalNaam(actiefKanaal, naamPerKanaal)
      : t('Скринька за замовчуванням', 'Standaard postbus');
  const actiefEmail = actiefAlias ? actiefAlias.email : actiefKanaal?.email || '';
  const verbondenKanalen = kanalen.filter((k) => k.status === 'verbonden');

  const slaNieuwAliasOp = () => {
    const email = aliasEmail.trim().toLowerCase();
    if (!email.includes('@') || !email.includes('.')) return;
    const via = aliasViaKanaal || verbondenKanalen[0]?.sleutel || kanalen[0]?.sleutel || '';
    if (!via) return;
    const id = `alias-${Date.now().toString(36)}`;
    mailGroepenWerkruimteBeheer.voegVerzendAliasToe({
      id,
      email,
      weergaveNaam: aliasNaam.trim() || email,
      viaKanaalSleutel: via,
      ...(koppelMetGroep && groepContextId ? { groepIds: [groepContextId] } : {}),
    });
    opKiesKanaal(`alias:${id}`);
    setAliasEmail('');
    setAliasNaam('');
    setAliasVormOpen(false);
    setOpen(false);
  };

  return (
    <div
      className={`mail-opstel-afzender-rij${compact ? ' is-compact' : ''}`}
      data-opstel-afzender-rij="1"
    >
      {!verbergLabel && <span className="mail-opstel-afzender-label">{t('Від', 'Van')}</span>}
      <button
        ref={knopRef}
        type="button"
        className="mail-opstel-afzender-kiezer"
        aria-haspopup="listbox"
        aria-expanded={open}
        data-opstel-afzender-knop="1"
        onClick={() => setOpen((v) => !v)}
      >
        {ontcijferd.soort === 'auto' ? (
          <>
            <Mail size={14} aria-hidden="true" />
            <span className="mail-opstel-afzender-adres">
              {autoModusLabel || t('Оригінальні канали листів', 'Oorspronkelijke kanalen')}
            </span>
          </>
        ) : (
          <>
            <span className="mail-opstel-afzender-profiel">
              <AfzenderFoto adres={actiefEmail} naam={actiefNaam} maat={profielMaat} />
              {actiefKanaal && (
                <span className="mail-rij-avatar-merk">
                  <Merk merk={actiefKanaal.merk} naam={actiefKanaal.dienstNaam} maat={merkMaat} vorm="rond" />
                </span>
              )}
            </span>
            <span className="mail-opstel-afzender-persoon">
              <strong>{actiefNaam}</strong>
              <small>{actiefEmail}</small>
            </span>
            {actiefAlias && (
              <span className="mail-opstel-afzender-groep-pil">
                {(actiefAlias.groepIds || []).map((gid) => groepNaamPerId.get(gid)).filter(Boolean)[0]
                  || t('Прив’язана адреса', 'Gekoppeld adres')}
              </span>
            )}
          </>
        )}
        {actiefKanaal && actiefKanaal.status !== 'verbonden' && (
          <span className="mail-opstel-waarschuwing-badge">
            {t('Відключено', 'Losgekoppeld')}
          </span>
        )}
        {!compact && grens && ontcijferd.soort !== 'auto' && (
          <span className="mail-opstel-afzender-limiet">
            {t(`до ${grens.maxOntvangersPerBericht}/лист · лишилось ${overLimiet}`, `max ${grens.maxOntvangersPerBericht}/mail · over ${overLimiet}`)}
          </span>
        )}
        <ChevronDown size={14} aria-hidden="true" />
      </button>

      {open && typeof document !== 'undefined' && createPortal(
        <div
          ref={menuRef}
          className="mail-opstel-portaal"
          role="listbox"
          aria-label={t('Вибрати адресу й скриньку надсилання', 'Verzender en postbus kiezen')}
          data-opstel-portaal="afzender-kiezer"
          style={stijl}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          {toonAutoModus && (
            <button
              type="button"
              role="option"
              aria-selected={ontcijferd.soort === 'auto'}
              className="mail-opstel-suggestie-optie"
              onClick={() => {
                opKiesKanaal('');
                setOpen(false);
              }}
            >
              <span className="mail-opstel-item-meta">
                <Mail size={16} aria-hidden="true" />
                <span className="mail-opstel-afzender-persoon">
                  <strong>{autoModusLabel || t('Оригінальні канали листів', 'Oorspronkelijke kanalen')}</strong>
                  <small>{t('Відповідати з тієї скриньки, куди прийшов кожен лист', 'Antwoorden vanuit de oorspronkelijke postbus')}</small>
                </span>
              </span>
              {ontcijferd.soort === 'auto' && <Check size={14} aria-hidden="true" />}
            </button>
          )}

          {kanalen.map((k) => {
            const g = MAIL_AANBIEDER_GRENZEN[k.aanbiederSoort];
            const gekozen = ontcijferd.soort === 'kanaal' && actiefKanaal?.sleutel === k.sleutel;
            const naam = fallbackKanaalNaam(k, naamPerKanaal);
            return (
              <button
                key={k.sleutel}
                type="button"
                role="option"
                aria-selected={gekozen}
                className="mail-opstel-suggestie-optie"
                onClick={() => {
                  opKiesKanaal(k.sleutel);
                  setOpen(false);
                }}
              >
                <span className="mail-opstel-item-meta">
                  <span className="mail-opstel-afzender-profiel">
                    <AfzenderFoto adres={k.email} naam={naam} maat={26} />
                    <span className="mail-rij-avatar-merk">
                      <Merk merk={k.merk} naam={k.dienstNaam} maat={11} vorm="rond" />
                    </span>
                  </span>
                  <span className="mail-opstel-afzender-persoon">
                    <strong>{naam}</strong>
                    <small>{k.email}</small>
                  </span>
                </span>
                <span className="mail-opstel-suggestie-soort">
                  {k.status !== 'verbonden'
                    ? t('Потрібен перевхід', 'Opnieuw koppelen')
                    : t(`${g.maxOntvangersPerBericht}/лист`, `${g.maxOntvangersPerBericht}/mail`)}
                </span>
              </button>
            );
          })}

          {effectieveAliassen.map((a) => {
            const via = kanalen.find((k) => k.sleutel === a.viaKanaalSleutel);
            const gekozen = ontcijferd.soort === 'alias' && actiefAlias?.id === a.id;
            const groepNamen = (a.groepIds || []).map((gid) => groepNaamPerId.get(gid)).filter(Boolean);
            return (
              <div key={a.id} className="mail-opstel-alias-rij">
                <button
                  type="button"
                  role="option"
                  aria-selected={gekozen}
                  data-opstel-alias-optie={a.id}
                  className="mail-opstel-suggestie-optie"
                  onClick={() => {
                    opKiesKanaal(`alias:${a.id}`);
                    setOpen(false);
                  }}
                >
                  <span className="mail-opstel-item-meta">
                    <span className="mail-opstel-afzender-profiel">
                      <AfzenderFoto adres={a.email} naam={a.weergaveNaam} maat={26} />
                      {via && (
                        <span className="mail-rij-avatar-merk">
                          <Merk merk={via.merk} naam={via.dienstNaam} maat={11} vorm="rond" />
                        </span>
                      )}
                    </span>
                    <span className="mail-opstel-afzender-persoon">
                      <strong>{a.weergaveNaam}</strong>
                      <small>{a.email}</small>
                    </span>
                  </span>
                  <span className="mail-opstel-afzender-groep-pil">
                    {groepNamen[0] || t('Адреса відповіді', 'Alias')}
                  </span>
                </button>
                <button
                  type="button"
                  className="mail-opstel-alias-wis"
                  title={t('Видалити прив’язану адресу', 'Gekoppeld adres verwijderen')}
                  aria-label={`${t('Видалити', 'Verwijderen')}: ${a.email}`}
                  onClick={() => {
                    mailGroepenWerkruimteBeheer.verwijderVerzendAlias(a.id);
                    if (gekozen) {
                      opKiesKanaal(via?.sleutel || verbondenKanalen[0]?.sleutel || '');
                    }
                  }}
                >
                  <Trash2 size={12} aria-hidden="true" />
                </button>
              </div>
            );
          })}

          {!aliasVormOpen ? (
            <button
              type="button"
              className="mail-opstel-suggestie-optie"
              data-opstel-voeg-alias-knop="1"
              onClick={() => setAliasVormOpen(true)}
            >
              <span className="mail-opstel-item-meta">
                <Plus size={14} aria-hidden="true" />
                <span>{t('Прив’язати адресу для відповідей…', 'Antwoordadres koppelen…')}</span>
              </span>
            </button>
          ) : (
            <div className="mail-opstel-alias-vorm" data-opstel-alias-vorm="1">
              <input
                type="email"
                value={aliasEmail}
                placeholder={t('Адреса надсилання (напр. auto@tarasevych.com)', 'E-mailadres (bv. auto@domein.be)')}
                aria-label={t('Адреса надсилання', 'Afzenderadres')}
                onChange={(e) => setAliasEmail(e.target.value)}
              />
              <input
                type="text"
                value={aliasNaam}
                placeholder={t('Відображуване ім’я (необов’язково)', 'Weergavenaam (optioneel)')}
                aria-label={t('Відображуване ім’я', 'Weergavenaam')}
                onChange={(e) => setAliasNaam(e.target.value)}
              />
              <KeuzeMenu
                breed
                compact
                value={aliasViaKanaal}
                ariaLabel={t('Надсилати через скриньку', 'Verzenden via postbus')}
                onChange={(val) => setAliasViaKanaal(val)}
                options={(verbondenKanalen.length ? verbondenKanalen : kanalen).map((k) => ({
                  value: k.sleutel,
                  label: k.email,
                }))}
              />
              {groepContextId && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={koppelMetGroep}
                  className="mail-opstel-suggestie-optie"
                  onClick={() => setKoppelMetGroep((v) => !v)}
                >
                  <span>
                    {t('Типово для цієї групи', 'Standaard voor deze groep')}
                    {groepNaamPerId.get(groepContextId) ? ` («${groepNaamPerId.get(groepContextId)}»)` : ''}
                  </span>
                  {koppelMetGroep && <Check size={14} aria-hidden="true" />}
                </button>
              )}
              <div className="mail-opstel-alias-vorm-knoppen">
                <button
                  type="button"
                  className="mail-groep-actie is-compact"
                  onClick={() => setAliasVormOpen(false)}
                >
                  {t('Скасувати', 'Annuleren')}
                </button>
                <button
                  type="button"
                  className="mail-groep-actie-primair is-compact"
                  disabled={!aliasEmail.includes('@')}
                  onClick={slaNieuwAliasOp}
                >
                  {t('Додати', 'Toevoegen')}
                </button>
              </div>
            </div>
          )}
        </div>,
        document.body,
      )}
    </div>
  );
}

export function OpstelGroepKiezerKnop({
  taal,
  groepen,
  kandidatenPerGroep,
  gekoppeldeIds,
  eigenLogos,
  opWisselGroep,
}: {
  taal: OpstelTaal;
  groepen: readonly MailGroepOverzichtRij[];
  kandidatenPerGroep: ReadonlyMap<string, readonly GroepOntvangerDoel[]>;
  gekoppeldeIds: ReadonlySet<string>;
  eigenLogos: ReturnType<typeof useMailGroepenWerkruimte>['eigenLogos'];
  opWisselGroep: (groepId: string) => void;
}) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);
  const [open, setOpen] = useState(false);
  const [zoek, setZoek] = useState('');
  const knopRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useSluitBuitenPortaal(open, () => setOpen(false), [knopRef, menuRef]);
  const stijl = useZwevendPlek(open, knopRef, menuRef, 'rechts', 290, 380, 320);

  const gefilterd = useMemo(() => {
    const q = zoek.trim().toLowerCase();
    if (!q) return groepen;
    return groepen.filter((g) => g.naam.toLowerCase().includes(q));
  }, [groepen, zoek]);

  return (
    <>
      <button
        ref={knopRef}
        type="button"
        className="mail-opstel-groep-kiezer-pil"
        data-opstel-groep-kiezer-knop="1"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((v) => !v)}
      >
        <Users size={13} aria-hidden="true" />
        <span>{t('+ Група', '+ Groep')}</span>
      </button>

      {open && typeof document !== 'undefined' && createPortal(
        <div
          ref={menuRef}
          className="mail-opstel-portaal"
          role="dialog"
          aria-label={t('Вибрати групи отримувачів', 'Ontvangergroepen kiezen')}
          data-opstel-portaal="groep-kiezer"
          style={stijl}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="mail-opstel-portaal-kop">
            <strong>{t('Обрати групи та підгрупи', 'Groepen en subgroepen kiezen')}</strong>
            <button
              type="button"
              className="mail-opstel-chip-verwijder"
              aria-label={t('Закрити', 'Sluiten')}
              onClick={() => setOpen(false)}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
          <input
            type="search"
            className="mail-opstel-portaal-zoek"
            value={zoek}
            placeholder={t('Пошук групи…', 'Groep zoeken…')}
            onChange={(e) => setZoek(e.target.value)}
          />
          <div className="mail-opstel-item-lijst">
            {gefilterd.length === 0 ? (
              <span style={{ color: 'var(--muted)' }}>{t('Груп не знайдено', 'Geen groepen gevonden')}</span>
            ) : gefilterd.map((g) => {
              const aan = gekoppeldeIds.has(g.id);
              const aantal = (kandidatenPerGroep.get(g.id) || []).length;
              return (
                <button
                  key={g.id}
                  type="button"
                  role="checkbox"
                  aria-checked={aan}
                  className="mail-opstel-lid-rij"
                  onClick={() => opWisselGroep(g.id)}
                >
                  <span className="mail-opstel-vink" data-aan={aan ? '1' : '0'} aria-hidden="true">
                    {aan ? <Check size={11} /> : null}
                  </span>
                  <GroepIcoonWeergave
                    icoon={g.icoon}
                    kleur={g.kleur}
                    eigenLogos={eigenLogos}
                    maat={14}
                    taal={taal}
                  />
                  <span style={{ flex: '1 1 auto', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {g.naam}
                  </span>
                  <span className="mail-opstel-suggestie-soort">{aantal}</span>
                </button>
              );
            })}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

export function OpstelGekoppeldeGroepenBalk({
  taal,
  gekoppeldeGroepen,
  groepen,
  kandidatenPerGroep,
  eigenLogos,
  opWijzigModus,
  opWisselUitsluiting,
  opWijzigLidEmail,
  opVerwijderGroep,
}: {
  taal: OpstelTaal;
  gekoppeldeGroepen: readonly OpstelGekoppeldeGroep[];
  groepen: readonly MailGroepOverzichtRij[];
  kandidatenPerGroep: ReadonlyMap<string, readonly GroepOntvangerDoel[]>;
  eigenLogos: ReturnType<typeof useMailGroepenWerkruimte>['eigenLogos'];
  opWijzigModus: (groepId: string, modus: OpstelGroepBezorgModus) => void;
  opWisselUitsluiting: (groepId: string, email: string) => void;
  opWijzigLidEmail?: (groepId: string, oudEmail: string, nieuwEmail: string) => void;
  opVerwijderGroep: (groepId: string) => void;
}) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);
  const [openLedenGroepId, setOpenLedenGroepId] = useState('');
  const [bewerkLidKey, setBewerkLidKey] = useState('');
  const [bewerkLidTekst, setBewerkLidTekst] = useState('');

  if (!gekoppeldeGroepen.length) return null;

  const uniekeActieve = new Set<string>();
  for (const item of gekoppeldeGroepen) {
    const kands = kandidatenPerGroep.get(item.groepId) || [];
    const excl = new Set(item.uitgeslotenEmails);
    for (const k of kands) {
      if (excl.has(k.email)) continue;
      const eff = item.aangepasteEmails?.[k.email] || k.email;
      uniekeActieve.add(eff);
    }
  }

  return (
    <div className="mail-opstel-groepen-balk" data-opstel-gekoppelde-groepen="1">
      <div className="mail-opstel-groepen-lijst">
        {gekoppeldeGroepen.map((item) => {
          const g = groepen.find((x) => x.id === item.groepId);
          if (!g) return null;
          const kands = kandidatenPerGroep.get(item.groepId) || [];
          const excl = new Set(item.uitgeslotenEmails);
          const actief = kands.filter((k) => !excl.has(k.email)).length;
          const ledenOpen = openLedenGroepId === g.id;
          const overOpenGrens = (item.modus === 'aan' || item.modus === 'cc') && actief > OPEN_CC_VEILIGE_GRENS;
          return (
            <div key={g.id} className="mail-opstel-groep-chip" data-opstel-groep-chip={g.id}>
              <span className="mail-opstel-groep-chip-naam">
                <GroepIcoonWeergave icoon={g.icoon} kleur={g.kleur} eigenLogos={eigenLogos} maat={14} taal={taal} />
                <span>{g.naam}</span>
              </span>
              <KeuzeMenu
                compact
                ariaLabel={t(`Режим доставки для «${g.naam}»`, `Verzendmodus voor ‘${g.naam}’`)}
                className="mail-opstel-groep-modus"
                value={item.modus}
                onChange={(val) => opWijzigModus(g.id, val as OpstelGroepBezorgModus)}
                options={[
                  { value: 'verborgen_bcc', label: t('Приховано (BCC)', 'Verborgen (BCC)') },
                  { value: 'persoonlijk_1op1', label: t('Персонально 1-на-1', 'Persoonlijk 1-op-1') },
                  { value: 'aan', label: t('У «Кому»', 'In «Aan»') },
                  { value: 'cc', label: t('У «Копію»', 'In «Cc»') },
                ]}
              />
              <button
                type="button"
                className="mail-opstel-chip-pil"
                aria-expanded={ledenOpen}
                onClick={() => setOpenLedenGroepId((cur) => (cur === g.id ? '' : g.id))}
              >
                <span>{actief}/{kands.length}</span>
              </button>
              {overOpenGrens && (
                <span className="mail-opstel-waarschuwing-badge">
                  {t(`> ${OPEN_CC_VEILIGE_GRENS}: оберіть BCC або 1-на-1`, `> ${OPEN_CC_VEILIGE_GRENS}: kies BCC of 1-op-1`)}
                </span>
              )}
              <button
                type="button"
                className="mail-opstel-chip-verwijder"
                aria-label={t(`Прибрати групу «${g.naam}»`, `Groep ‘${g.naam}’ verwijderen`)}
                onClick={() => opVerwijderGroep(g.id)}
              >
                <X size={13} aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>

      {openLedenGroepId && (() => {
        const item = gekoppeldeGroepen.find((x) => x.groepId === openLedenGroepId);
        const kands = item ? kandidatenPerGroep.get(item.groepId) || [] : [];
        if (!item || !kands.length) return null;
        const excl = new Set(item.uitgeslotenEmails);
        return (
          <div className="mail-opstel-chip-leden" data-opstel-groep-leden={item.groepId}>
            {kands.map((k) => {
              const aan = !excl.has(k.email);
              const effEmail = item.aangepasteEmails?.[k.email] || k.email;
              const lidKey = `${item.groepId}:${k.email}`;
              const isBewerk = bewerkLidKey === lidKey;
              return (
                <div
                  key={k.email}
                  className="mail-opstel-lid-rij"
                  style={{ gap: 6, cursor: aan ? 'grab' : 'default' }}
                  draggable={aan && !isBewerk}
                  onDragStart={(e) => {
                    if (!aan) return;
                    schrijfOntvangerSleepGegevens(e.dataTransfer, {
                      bronId: `grp:${item.groepId}`,
                      rol: item.modus === 'cc' ? 'cc' : item.modus === 'aan' ? 'to' : 'bcc',
                      naam: k.naam || '',
                      email: effEmail,
                      groepId: item.groepId,
                    });
                  }}
                  onDragEnd={() => zetActieveOntvangerSleep(null)}
                >
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={aan}
                    aria-label={k.naam ? `${k.naam} <${effEmail}>` : effEmail}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      border: 0,
                      background: 'transparent',
                      padding: 0,
                      color: 'inherit',
                      font: 'inherit',
                      cursor: 'pointer',
                      flex: '0 0 auto',
                    }}
                    onClick={() => opWisselUitsluiting(item.groepId, k.email)}
                  >
                    <span className="mail-opstel-vink" data-aan={aan ? '1' : '0'} aria-hidden="true">
                      {aan ? <Check size={11} /> : null}
                    </span>
                    <AfzenderFoto adres={effEmail} naam={k.naam || effEmail} maat={20} />
                  </button>
                  {isBewerk ? (
                    <input
                      type="email"
                      className="mail-antwoord-bewerk-email-invoer"
                      data-opstel-lid-invoer={k.email}
                      value={bewerkLidTekst}
                      autoFocus
                      aria-label={t('Змінити адресу учасника', 'E-mailadres van lid wijzigen')}
                      onChange={(e) => setBewerkLidTekst(e.target.value)}
                      onBlur={() => {
                        const clean = bewerkLidTekst.trim().toLowerCase();
                        setBewerkLidKey('');
                        if (clean && opWijzigLidEmail) opWijzigLidEmail(item.groepId, k.email, clean);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === 'Tab') {
                          e.preventDefault();
                          const clean = bewerkLidTekst.trim().toLowerCase();
                          setBewerkLidKey('');
                          if (clean && opWijzigLidEmail) opWijzigLidEmail(item.groepId, k.email, clean);
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          setBewerkLidKey('');
                        }
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      className="mail-antwoord-bewerk-email-veld"
                      data-opstel-lid-bewerk={k.email}
                      style={{ flex: '1 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setBewerkLidKey(lidKey);
                        setBewerkLidTekst(effEmail);
                      }}
                    >
                      {k.naam ? `${k.naam} <${effEmail}>` : effEmail}
                    </button>
                  )}
                  {aan && (
                    <button
                      type="button"
                      className="mail-opstel-lid-wis"
                      data-opstel-lid-verwijder={k.email}
                      aria-label={t(`Видалити ${effEmail} зі списку`, `${effEmail} uit de lijst verwijderen`)}
                      title={t('Прибрати зі списку', 'Uit lijst verwijderen')}
                      onClick={(e) => {
                        e.stopPropagation();
                        opWisselUitsluiting(item.groepId, k.email);
                      }}
                    >
                      <X size={11} aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        );
      })()}

      <div className="mail-opstel-groepen-samenvatting">
        <span>
          {t(
            `Усього унікальних адрес із груп: ${uniekeActieve.size}`,
            `Unieke adressen uit groepen: ${uniekeActieve.size}`,
          )}
        </span>
      </div>
    </div>
  );
}

export function OpstelVeldSuggesties({
  taal,
  open,
  veld,
  zoektekst,
  ankerRef,
  groepen,
  kandidatenPerGroep,
  eigenLogos,
  contactSuggesties,
  onderwerpSuggesties,
  opKiesGroep,
  opKiesContact,
  opKiesOnderwerp,
  opSluit,
}: {
  taal: OpstelTaal;
  open: boolean;
  veld: 'to' | 'cc' | 'bcc' | 'subject';
  zoektekst: string;
  ankerRef: RefObject<HTMLElement | null>;
  groepen: readonly MailGroepOverzichtRij[];
  kandidatenPerGroep: ReadonlyMap<string, readonly GroepOntvangerDoel[]>;
  eigenLogos: ReturnType<typeof useMailGroepenWerkruimte>['eigenLogos'];
  contactSuggesties: readonly OpstelContactSuggestie[];
  onderwerpSuggesties: readonly OpstelOnderwerpSuggestie[];
  opKiesGroep: (groepId: string, veld: 'to' | 'cc' | 'bcc') => void;
  opKiesContact: (contact: OpstelContactSuggestie, veld: 'to' | 'cc' | 'bcc') => void;
  opKiesOnderwerp: (onderwerp: string) => void;
  opSluit: () => void;
}) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);
  const paneelRef = useRef<HTMLDivElement | null>(null);
  const stijl = useZwevendPlek(open, ankerRef, paneelRef, 'links', 280, 460, 250);

  const token = useMemo(() => {
    if (veld === 'subject') return zoektekst.trim().toLowerCase();
    const parts = String(zoektekst || '').split(/[,;]/);
    return (parts[parts.length - 1] || '').trim().toLowerCase();
  }, [veld, zoektekst]);

  const gMatches = useMemo(() => {
    if (veld === 'subject') return [];
    if (!token) return groepen.slice(0, 4);
    return groepen.filter((g) => g.naam.toLowerCase().includes(token)).slice(0, 5);
  }, [veld, token, groepen]);

  const cMatches = useMemo(() => {
    if (veld === 'subject') return [];
    if (!token) return contactSuggesties.slice(0, 5);
    return contactSuggesties
      .filter((c) => c.email.toLowerCase().includes(token) || c.naam.toLowerCase().includes(token))
      .slice(0, 6);
  }, [veld, token, contactSuggesties]);

  const sMatches = useMemo(() => {
    if (veld !== 'subject') return [];
    if (!token) return onderwerpSuggesties.slice(0, 7);
    return onderwerpSuggesties
      .filter((s) => s.onderwerp.toLowerCase().includes(token) || (s.groepNaam || '').toLowerCase().includes(token))
      .slice(0, 7);
  }, [veld, token, onderwerpSuggesties]);

  useSluitBuitenPortaal(open, opSluit, [ankerRef, paneelRef]);

  if (!open || typeof document === 'undefined') return null;
  if (veld !== 'subject' && !gMatches.length && !cMatches.length) return null;
  if (veld === 'subject' && !sMatches.length) return null;

  return createPortal(
    <div
      ref={paneelRef}
      className="mail-opstel-portaal"
      role="listbox"
      aria-label={t('Автопідказки', 'Suggesties')}
      data-opstel-portaal="suggesties"
      style={stijl}
      onMouseDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {gMatches.map((g) => (
        <button
          key={`sg:${g.id}`}
          type="button"
          role="option"
          className="mail-opstel-suggestie-optie"
          onClick={() => opKiesGroep(g.id, veld === 'subject' ? 'to' : veld)}
        >
          <span className="mail-opstel-item-meta">
            <GroepIcoonWeergave icoon={g.icoon} kleur={g.kleur} eigenLogos={eigenLogos} maat={14} taal={taal} />
            <span>{g.naam}</span>
          </span>
          <span className="mail-opstel-suggestie-soort">
            {t(`Група · ${(kandidatenPerGroep.get(g.id) || []).length}`, `Groep · ${(kandidatenPerGroep.get(g.id) || []).length}`)}
          </span>
        </button>
      ))}
      {cMatches.map((c) => (
        <button
          key={`sc:${c.email}`}
          type="button"
          role="option"
          className="mail-opstel-suggestie-optie"
          onClick={() => opKiesContact(c, veld === 'subject' ? 'to' : veld)}
        >
          <span className="mail-opstel-item-meta">
            <Mail size={13} aria-hidden="true" />
            <span>{c.naam ? `${c.naam} <${c.email}>` : c.email}</span>
          </span>
          {c.groepNamen[0] && <span className="mail-opstel-suggestie-soort">{c.groepNamen[0]}</span>}
        </button>
      ))}
      {sMatches.map((s) => (
        <button
          key={`ss:${s.onderwerp}`}
          type="button"
          role="option"
          className="mail-opstel-suggestie-optie"
          onClick={() => opKiesOnderwerp(s.onderwerp)}
        >
          <span className="mail-opstel-item-meta">
            <FileText size={13} aria-hidden="true" />
            <span>{s.onderwerp}</span>
          </span>
          {s.groepNaam && <span className="mail-opstel-suggestie-soort">{s.groepNaam}</span>}
        </button>
      ))}
    </div>,
    document.body,
  );
}

export function OpstelGroepInhoudBalk({
  taal,
  titel,
  sjabloon,
  opWisselSjabloon,
  opSluit,
}: {
  taal: OpstelTaal;
  titel: string;
  sjabloon: OpstelGroepInhoudSjabloon;
  opWisselSjabloon: (s: OpstelGroepInhoudSjabloon) => void;
  opSluit: () => void;
}) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);
  const opties: Array<{ id: OpstelGroepInhoudSjabloon; label: string }> = [
    { id: 'overzicht', label: t('Короткий огляд', 'Kort overzicht') },
    { id: 'volledig', label: t('Повна підбірка', 'Volledig overzicht') },
    { id: 'deelnemers', label: t('Список учасників', 'Deelnemerslijst') },
  ];
  return (
    <div className="mail-opstel-inhoud-balk" data-opstel-inhoud-sjabloon={sjabloon}>
      <strong>{t('Вставлено з', 'Ingevoegd uit')}: {titel}</strong>
      {opties.map((o) => (
        <button
          key={o.id}
          type="button"
          className="mail-opstel-onderwerp-pil"
          aria-pressed={sjabloon === o.id}
          onClick={() => opWisselSjabloon(o.id)}
        >
          {o.label}
        </button>
      ))}
      <button
        type="button"
        className="mail-opstel-chip-verwijder"
        aria-label={t('Приховати панель шаблону', 'Sjabloonbalk sluiten')}
        onClick={opSluit}
      >
        <X size={13} aria-hidden="true" />
      </button>
    </div>
  );
}

export function OpstelGroepBijlageKeuze({
  taal,
  titel,
  berichten,
  kandidaten,
  context,
  accountId,
  opVoegBijlagenToe,
  opSluit,
}: {
  taal: OpstelTaal;
  titel: string;
  berichten: readonly MailOndubbeldBericht[];
  kandidaten: readonly GroepOntvangerDoel[];
  context: ApiContext;
  accountId: string;
  opVoegBijlagenToe: (items: OpstelBijlageUploadItem[]) => Promise<void>;
  opSluit: () => void;
}) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);
  const [handmatigOpen, setHandmatigOpen] = useState(false);
  const [gekozenIds, setGekozenIds] = useState<string[]>(() => berichten.map((b) => b.id));
  const [bezig, setBezig] = useState(false);

  const wisselId = (id: string) =>
    setGekozenIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const haalGroepBestandenOp = async (bronLijst: readonly MailOndubbeldBericht[]) => {
    setBezig(true);
    try {
      const acc = accountId || bronLijst[0]?.accountSleutel.replace(/^google:/, '') || 'g-main';
      const gevonden: OpstelBijlageUploadItem[] = [];
      for (const b of bronLijst.filter((x) => x.heeftBijlage).slice(0, 6)) {
        try {
          const resp = await api.post('/api/owner/mail/google-suite/attachment', {
            ...context,
            accountId: b.accountSleutel.startsWith('google:') ? b.accountSleutel.slice(7) : acc,
            messageId: b.id,
          });
          const d = (resp.data || {}) as { data?: string; filename?: string; contentType?: string };
          if (d.data) {
            const mime = d.contentType || 'application/pdf';
            gevonden.push({
              blob: base64NaarBlob(d.data, mime),
              filename: d.filename || `${b.id}.pdf`,
              contentType: mime,
            });
          }
        } catch {
          // продовжуємо решту
        }
      }
      if (gevonden.length) {
        await opVoegBijlagenToe(gevonden);
      } else {
        await opVoegBijlagenToe([maakGroepDigestTxt({ taal, titel, berichten: bronLijst, kandidaten })]);
      }
      opSluit();
    } finally {
      setBezig(false);
    }
  };

  return (
    <div className="mail-opstel-bijlage-keuze" data-opstel-bijlage-keuze="1">
      <div className="mail-opstel-bijlage-keuze-kop">
        <strong>
          <Paperclip size={14} aria-hidden="true" />{' '}
          {t(`Як вкласти «${titel}»?`, `Hoe ‘${titel}’ bijvoegen?`)}
        </strong>
        <button
          type="button"
          className="mail-opstel-chip-verwijder"
          aria-label={t('Скасувати', 'Annuleren')}
          onClick={opSluit}
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      <div className="mail-opstel-bijlage-keuze-knoppen">
        <button
          type="button"
          className="mail-opstel-keuze-pil"
          disabled={bezig}
          onClick={() => void haalGroepBestandenOp(berichten)}
        >
          <Paperclip size={13} aria-hidden="true" />
          <span>{t('Файли з листів групи', 'Bestanden uit groepsberichten')}</span>
        </button>
        <button
          type="button"
          className="mail-opstel-keuze-pil"
          disabled={bezig || !berichten.length}
          onClick={() => {
            void opVoegBijlagenToe(berichten.slice(0, 10).map(maakEmlVanBericht)).then(opSluit);
          }}
        >
          <Mail size={13} aria-hidden="true" />
          <span>{t('Копія листів (.eml)', 'Berichten als .eml')}</span>
        </button>
        <button
          type="button"
          className="mail-opstel-keuze-pil"
          disabled={bezig || !berichten.length}
          onClick={() => {
            void opVoegBijlagenToe([maakGroepDigestTxt({ taal, titel, berichten, kandidaten })]).then(opSluit);
          }}
        >
          <FileText size={13} aria-hidden="true" />
          <span>{t('Зведення групи (.txt)', 'Groepsoverzicht (.txt)')}</span>
        </button>
        <button
          type="button"
          className="mail-opstel-keuze-pil"
          onClick={() => setHandmatigOpen((v) => !v)}
        >
          <span>{t('Обрати вручну', 'Handmatig kiezen')}</span>
        </button>
      </div>

      {handmatigOpen && (
        <div className="mail-opstel-chip-leden">
          {berichten.map((b) => {
            const aan = gekozenIds.includes(b.id);
            return (
              <button
                key={b.id}
                type="button"
                role="checkbox"
                aria-checked={aan}
                className="mail-opstel-lid-rij"
                onClick={() => wisselId(b.id)}
              >
                <span className="mail-opstel-vink" data-aan={aan ? '1' : '0'} aria-hidden="true">
                  {aan ? <Check size={11} /> : null}
                </span>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {b.onderwerp || b.id} · {b.van}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            className="mail-opstel-keuze-pil"
            disabled={!gekozenIds.length}
            onClick={() => {
              const sel = berichten.filter((b) => gekozenIds.includes(b.id));
              void opVoegBijlagenToe(sel.slice(0, 10).map(maakEmlVanBericht)).then(opSluit);
            }}
          >
            <span>{t(`Додати вибрані (${gekozenIds.length})`, `Geselecteerde toevoegen (${gekozenIds.length})`)}</span>
          </button>
        </div>
      )}
    </div>
  );
}

type DriveBestand = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  folder: boolean;
  webViewLink?: string;
};

export function MailOpstelBijlageBronMenu({
  taal,
  open,
  ankerRef,
  context,
  accountId,
  groepen,
  berichtenPerGroep,
  kandidatenPerGroep,
  alleBerichten,
  opVoegBijlagenToe,
  opInsertHtml,
  opKiesLokaalBestand,
  opKiesInlineAfbeelding,
  opFout,
  opSluit,
}: {
  taal: OpstelTaal;
  open: boolean;
  ankerRef: RefObject<HTMLElement | null>;
  context: ApiContext;
  accountId: string;
  groepen: readonly MailGroepOverzichtRij[];
  berichtenPerGroep: ReadonlyMap<string, readonly MailOndubbeldBericht[]>;
  kandidatenPerGroep: ReadonlyMap<string, readonly GroepOntvangerDoel[]>;
  alleBerichten: readonly MailOndubbeldBericht[];
  opVoegBijlagenToe: (items: OpstelBijlageUploadItem[]) => Promise<void>;
  opInsertHtml: (html: string) => void;
  opKiesLokaalBestand: () => void;
  opKiesInlineAfbeelding: () => void;
  opFout: (tekst: string) => void;
  opSluit: () => void;
}) {
  const nl = taal === 'nl';
  const t = (uk: string, n: string) => (nl ? n : uk);
  const [tab, setTab] = useState<OpstelBijlageBronTab>('apparaat');
  const menuRef = useRef<HTMLDivElement | null>(null);

  const [internBestanden, setInternBestanden] = useState<CloudBestand[]>([]);
  const [internLaden, setInternLaden] = useState(false);
  const [internGeladen, setInternGeladen] = useState(false);
  const [internZoek, setInternZoek] = useState('');

  const [driveBestanden, setDriveBestanden] = useState<DriveBestand[]>([]);
  const [driveLaden, setDriveLaden] = useState(false);
  const [driveGeladen, setDriveGeladen] = useState(false);
  const [driveZoek, setDriveZoek] = useState('');

  const [integraties, setIntegraties] = useState<IntegratiesUit | null>(null);
  const [extLaden, setExtLaden] = useState(false);
  const [linkTitel, setLinkTitel] = useState('');
  const [linkUrl, setLinkUrl] = useState('');

  useSluitBuitenPortaal(open, opSluit, [ankerRef, menuRef]);
  const stijl = useZwevendPlek(open, ankerRef, menuRef, 'links', 320, 480, 400);

  // Важливо: завантажуємо дані кожного сервісу ВИКЛЮЧНО коли відкрито сам таб цього меню
  useEffect(() => {
    if (!open || tab !== 'intern' || internGeladen || internLaden) return;
    setInternLaden(true);
    void api
      .post('/api/owner/cloud/vnext/bestanden', { ...context, zoek: internZoek.trim() || undefined })
      .then((r) => {
        const d = (r.data || {}) as { bestanden?: CloudBestand[] };
        setInternBestanden(Array.isArray(d.bestanden) ? d.bestanden : []);
        setInternGeladen(true);
      })
      .catch(() => {
        setInternBestanden([]);
      })
      .finally(() => setInternLaden(false));
  }, [open, tab, internGeladen, internLaden]);

  useEffect(() => {
    if (!open || tab !== 'drive' || driveGeladen || driveLaden) return;
    setDriveLaden(true);
    void api
      .post('/api/owner/cloud/google-suite/drive/browse', {
        ...context,
        accountId: accountId || '',
        folderId: 'root',
        query: driveZoek.trim(),
      })
      .then((r) => {
        const d = (r.data || {}) as { files?: DriveBestand[] };
        setDriveBestanden(Array.isArray(d.files) ? d.files : []);
        setDriveGeladen(true);
      })
      .catch(() => {
        setDriveBestanden([]);
      })
      .finally(() => setDriveLaden(false));
  }, [open, tab, driveGeladen, driveLaden]);

  useEffect(() => {
    if (!open || tab !== 'extern' || integraties || extLaden) return;
    setExtLaden(true);
    void api
      .post('/api/owner/cloud/vnext/integraties', context)
      .then((r) => {
        setIntegraties((r.data || null) as IntegratiesUit | null);
      })
      .catch(() => undefined)
      .finally(() => setExtLaden(false));
  }, [open, tab, integraties, extLaden]);

  if (!open || typeof document === 'undefined') return null;

  const tabs: Array<{ id: OpstelBijlageBronTab; label: string }> = [
    { id: 'apparaat', label: t('З пристрою', 'Van apparaat') },
    { id: 'intern', label: t('Внутрішнє сховище', 'Eigen opslag') },
    { id: 'drive', label: t('Google Диск', 'Google Drive') },
    { id: 'groepen', label: t('Із листів / груп', 'Uit berichten / groepen') },
    { id: 'extern', label: t('Інші сервіси й посилання', 'Overige & links') },
  ];

  const laadInternBestand = async (b: CloudBestand, alsLink: boolean) => {
    if (alsLink) {
      const href = b.url || `https://cloud.tarasevych.com/bestand/${encodeURIComponent(b.id)}`;
      opInsertHtml(`<p><a href="${escHtml(href)}">${escHtml(b.naam)}</a></p>`);
      opSluit();
      return;
    }
    try {
      const r = await api.post('/api/owner/cloud/vnext/download', { ...context, id: b.id });
      const d = (r.data || {}) as { data?: string; naam?: string; mime?: string };
      if (!d.data) throw new Error('NO_DATA');
      const mime = d.mime || b.mime || 'application/octet-stream';
      await opVoegBijlagenToe([
        {
          blob: base64NaarBlob(d.data, mime),
          filename: d.naam || b.naam,
          contentType: mime,
        },
      ]);
      opSluit();
    } catch {
      opFout(t(`Не вдалося завантажити «${b.naam}» зі сховища.`, `Kon ‘${b.naam}’ niet laden uit eigen opslag.`));
    }
  };

  const laadDriveBestand = async (f: DriveBestand, alsLink: boolean) => {
    if (alsLink) {
      const href = f.webViewLink || `https://drive.google.com/file/d/${encodeURIComponent(f.id)}/view`;
      opInsertHtml(`<p><a href="${escHtml(href)}">${escHtml(f.name)}</a></p>`);
      opSluit();
      return;
    }
    try {
      const r = await api.post('/api/owner/cloud/google-suite/drive/file', {
        ...context,
        accountId: accountId || '',
        fileId: f.id,
      });
      const d = (r.data || {}) as { name?: string; mimeType?: string; sizeBytes?: number; data?: string };
      if (!d.data) throw new Error('NO_DATA');
      if (Number(d.sizeBytes || 0) > 5 * 1024 * 1024) {
        opFout(t('Файл завеликий (>5 МБ) для вкладення — вставте посилання.', 'Bestand groter dan 5 MB — voeg een link in.'));
        return;
      }
      const mime = d.mimeType || f.mimeType || 'application/octet-stream';
      await opVoegBijlagenToe([
        {
          blob: base64NaarBlob(d.data, mime),
          filename: d.name || f.name,
          contentType: mime,
        },
      ]);
      opSluit();
    } catch {
      opFout(t(`Не вдалося отримати «${f.name}» з Google Диска.`, `Kon ‘${f.name}’ niet ophalen uit Google Drive.`));
    }
  };

  const gefilterdIntern = internBestanden.filter((b) =>
    !internZoek.trim() || b.naam.toLowerCase().includes(internZoek.trim().toLowerCase()),
  );
  const gefilterdDrive = driveBestanden.filter((f) =>
    !f.folder && (!driveZoek.trim() || f.name.toLowerCase().includes(driveZoek.trim().toLowerCase())),
  );

  return createPortal(
    <div
      ref={menuRef}
      className="mail-opstel-portaal"
      role="dialog"
      aria-label={t('Додати вкладення або посилання', 'Bijlage of link toevoegen')}
      data-opstel-portaal="bijlagen-menu"
      style={stijl}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="mail-opstel-portaal-kop">
        <strong>{t('Вкладення і джерела', 'Bijlagen & bronnen')}</strong>
        <button
          type="button"
          className="mail-opstel-chip-verwijder"
          aria-label={t('Закрити', 'Sluiten')}
          onClick={opSluit}
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>

      <div className="mail-opstel-tabs" role="tablist">
        {tabs.map((tb) => (
          <button
            key={tb.id}
            type="button"
            role="tab"
            aria-selected={tab === tb.id}
            data-opstel-bijlage-tab={tb.id}
            className="mail-opstel-tab"
            onClick={() => setTab(tb.id)}
          >
            <span>{tb.label}</span>
          </button>
        ))}
      </div>

      {tab === 'apparaat' && (
        <div className="mail-opstel-item-lijst">
          <button
            type="button"
            className="mail-opstel-keuze-pil"
            onClick={() => {
              opSluit();
              opKiesLokaalBestand();
            }}
          >
            <Upload size={14} aria-hidden="true" />
            <span>{t('Обрати файли з комп’ютера / телефона', 'Bestanden van apparaat kiezen')}</span>
          </button>
          <button
            type="button"
            className="mail-opstel-keuze-pil"
            onClick={() => {
              opSluit();
              opKiesInlineAfbeelding();
            }}
          >
            <ImagePlus size={14} aria-hidden="true" />
            <span>{t('Вставити зображення в текст листа', 'Afbeelding in tekst invoegen')}</span>
          </button>
        </div>
      )}

      {tab === 'intern' && (
        <div className="mail-opstel-item-lijst">
          <input
            type="search"
            className="mail-opstel-portaal-zoek"
            value={internZoek}
            placeholder={t('Пошук у внутрішній хмарі…', 'Zoeken in eigen opslag…')}
            onChange={(e) => setInternZoek(e.target.value)}
          />
          {internLaden ? (
            <span className="mail-opstel-item-meta">
              <LoaderCircle size={14} className="spin" />
              <span>{t('Завантаження файлів…', 'Bestanden laden…')}</span>
            </span>
          ) : gefilterdIntern.length === 0 ? (
            <span style={{ color: 'var(--muted)' }}>{t('Файлів поки немає', 'Nog geen bestanden')}</span>
          ) : gefilterdIntern.slice(0, 20).map((b) => (
            <div key={b.id} className="mail-opstel-item-rij">
              <span className="mail-opstel-item-meta">
                <Merk merk="internal" naam="Мій простір" maat={15} vorm="rond" />
                <span>{b.naam} · {formaatBytes(b.bytes, nl)}</span>
              </span>
              <span className="mail-opstel-item-acties">
                <button type="button" className="mail-opstel-chip-pil" onClick={() => void laadInternBestand(b, false)}>
                  {t('Прикріпити', 'Bijvoegen')}
                </button>
                <button type="button" className="mail-opstel-chip-pil" onClick={() => void laadInternBestand(b, true)}>
                  {t('Посилання', 'Link')}
                </button>
              </span>
            </div>
          ))}
        </div>
      )}

      {tab === 'drive' && (
        <div className="mail-opstel-item-lijst">
          <input
            type="search"
            className="mail-opstel-portaal-zoek"
            value={driveZoek}
            placeholder={t('Пошук на Google Диску…', 'Zoeken in Google Drive…')}
            onChange={(e) => {
              setDriveZoek(e.target.value);
              setDriveGeladen(false);
            }}
          />
          {driveLaden ? (
            <span className="mail-opstel-item-meta">
              <LoaderCircle size={14} className="spin" />
              <span>{t('Підключення до Google Диска…', 'Verbinden met Google Drive…')}</span>
            </span>
          ) : gefilterdDrive.length === 0 ? (
            <span style={{ color: 'var(--muted)' }}>{t('Файлів на Google Диску не знайдено', 'Geen bestanden gevonden op Google Drive')}</span>
          ) : gefilterdDrive.slice(0, 20).map((f) => (
            <div key={f.id} className="mail-opstel-item-rij">
              <span className="mail-opstel-item-meta">
                <Merk merk="googledrive" naam="Google Drive" maat={15} vorm="rond" />
                <span>{f.name} · {formaatBytes(Number(f.size || 0), nl)}</span>
              </span>
              <span className="mail-opstel-item-acties">
                <button type="button" className="mail-opstel-chip-pil" onClick={() => void laadDriveBestand(f, false)}>
                  {t('Прикріпити', 'Bijvoegen')}
                </button>
                <button type="button" className="mail-opstel-chip-pil" onClick={() => void laadDriveBestand(f, true)}>
                  {t('Посилання', 'Link')}
                </button>
              </span>
            </div>
          ))}
        </div>
      )}

      {tab === 'groepen' && (
        <div className="mail-opstel-item-lijst">
          {groepen.map((g) => {
            const bl = berichtenPerGroep.get(g.id) || [];
            const kands = kandidatenPerGroep.get(g.id) || [];
            return (
              <div key={g.id} className="mail-opstel-item-rij">
                <span className="mail-opstel-item-meta">
                  <FolderPlus size={14} aria-hidden="true" />
                  <span>{g.naam} ({bl.length})</span>
                </span>
                <span className="mail-opstel-item-acties">
                  <button
                    type="button"
                    className="mail-opstel-chip-pil"
                    onClick={() => {
                      void opVoegBijlagenToe([
                        maakGroepDigestTxt({ taal, titel: g.naam, berichten: bl, kandidaten: kands }),
                      ]).then(opSluit);
                    }}
                  >
                    {t('.txt підбірка', '.txt overzicht')}
                  </button>
                  <button
                    type="button"
                    className="mail-opstel-chip-pil"
                    onClick={() => {
                      void opVoegBijlagenToe(bl.slice(0, 6).map(maakEmlVanBericht)).then(opSluit);
                    }}
                  >
                    {t('.eml', '.eml')}
                  </button>
                </span>
              </div>
            );
          })}
          {alleBerichten.filter((b) => b.heeftBijlage).slice(0, 6).map((b) => (
            <div key={b.id} className="mail-opstel-item-rij">
              <span className="mail-opstel-item-meta">
                <Paperclip size={13} aria-hidden="true" />
                <span>{b.onderwerp || b.id}</span>
              </span>
              <span className="mail-opstel-item-acties">
                <button
                  type="button"
                  className="mail-opstel-chip-pil"
                  onClick={() => {
                    void api
                      .post('/api/owner/mail/google-suite/attachment', {
                        ...context,
                        accountId: b.accountSleutel.startsWith('google:') ? b.accountSleutel.slice(7) : (accountId || 'g-main'),
                        messageId: b.id,
                      })
                      .then((r) => {
                        const d = (r.data || {}) as { data?: string; filename?: string; contentType?: string };
                        if (!d.data) return;
                        const mime = d.contentType || 'application/pdf';
                        return opVoegBijlagenToe([{ blob: base64NaarBlob(d.data, mime), filename: d.filename || `${b.id}.pdf`, contentType: mime }]).then(opSluit);
                      })
                      .catch(() => opFout(t('Не вдалося отримати вкладення з листа.', 'Bijlage uit bericht ophalen mislukt.')));
                  }}
                >
                  {t('Вкласти файл', 'Bestand bijvoegen')}
                </button>
              </span>
            </div>
          ))}
        </div>
      )}

      {tab === 'extern' && (
        <div className="mail-opstel-item-lijst">
          {([
            { id: 'onedrive', merk: 'microsoftonedrive', naam: 'Microsoft OneDrive' },
            { id: 'dropbox', merk: 'dropbox', naam: 'Dropbox' },
            { id: 'pcloud', merk: 'pcloud', naam: 'pCloud' },
            { id: 'nextcloud', merk: 'cloudflare', naam: 'Nextcloud / WebDAV' },
          ] as const).map((srv) => {
            const m4Match = integraties?.m4?.aanbieders?.find((a) => a.id.toLowerCase().includes(srv.id));
            const webdavCount = srv.id === 'nextcloud' ? (integraties?.webdav?.koppelingen?.length || 0) : 0;
            const gekoppeld = Boolean((m4Match && m4Match.accounts.length > 0) || webdavCount > 0);
            return (
              <div key={srv.id} className="mail-opstel-item-rij">
                <span className="mail-opstel-item-meta">
                  <Merk merk={srv.merk} naam={srv.naam} maat={15} vorm="rond" />
                  <span>{srv.naam}</span>
                </span>
                <span className="mail-opstel-suggestie-soort">
                  {extLaden
                    ? t('Перевірка…', 'Controleren…')
                    : gekoppeld
                      ? t('Підключено', 'Gekoppeld')
                      : t('Не підключено', 'Niet gekoppeld')}
                </span>
              </div>
            );
          })}
          <div className="mail-opstel-item-rij" style={{ display: 'grid', gap: 6 }}>
            <strong style={{ fontSize: 12 }}>
              <Link2 size={13} aria-hidden="true" />{' '}
              {t('Вставити пряме посилання у лист', 'Directe link invoegen in bericht')}
            </strong>
            <input
              type="text"
              className="mail-opstel-portaal-zoek"
              value={linkTitel}
              placeholder={t('Назва (необов’язково)', 'Titel (optioneel)')}
              onChange={(e) => setLinkTitel(e.target.value)}
            />
            <input
              type="url"
              className="mail-opstel-portaal-zoek"
              value={linkUrl}
              placeholder="https://..."
              onChange={(e) => setLinkUrl(e.target.value)}
            />
            <button
              type="button"
              className="mail-opstel-keuze-pil"
              disabled={!linkUrl.trim().startsWith('http')}
              onClick={() => {
                const href = linkUrl.trim();
                const label = linkTitel.trim() || href;
                opInsertHtml(`<p><a href="${escHtml(href)}">${escHtml(label)}</a></p>`);
                setLinkTitel('');
                setLinkUrl('');
                opSluit();
              }}
            >
              <span>{t('Вставити посилання', 'Link invoegen')}</span>
            </button>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}

export function bouwPayloadVoorMailSleep(opts: {
  payload: MailSleepPayload;
  berichtPerId: ReadonlyMap<string, MailOndubbeldBericht>;
  berichtenPerGroep: ReadonlyMap<string, readonly MailOndubbeldBericht[]>;
  kandidatenPerGroep: ReadonlyMap<string, readonly GroepOntvangerDoel[]>;
  groepen: readonly MailGroepOverzichtRij[];
  taal: OpstelTaal;
}): {
  titel: string;
  berichten: MailOndubbeldBericht[];
  kandidaten: GroepOntvangerDoel[];
  onderwerpen: string[];
  groepId: string;
} {
  const { payload, berichtPerId, berichtenPerGroep, kandidatenPerGroep, groepen } = opts;
  const gid = payload.bronGroepId || '';
  const groepObj = gid ? groepen.find((g) => g.id === gid) : undefined;
  let berichten = payload.berichtIds
    .map((id) => berichtPerId.get(id))
    .filter((x): x is MailOndubbeldBericht => Boolean(x));
  if (!berichten.length && gid) {
    berichten = [...(berichtenPerGroep.get(gid) || [])];
  }
  const eigen = new Set<string>();
  const kandidaten =
    payload.soort === 'hele-groep' && gid && kandidatenPerGroep.get(gid)?.length
      ? [...(kandidatenPerGroep.get(gid) || [])]
      : bouwGroepOntvangerKandidaten(berichten, eigen);
  const onderwerpen = [
    ...new Set([
      ...(payload.onderwerpen || []),
      ...berichten.map((b) => String(b.onderwerp || '').trim()),
    ].filter(Boolean)),
  ];
  const titel =
    groepObj?.naam
    || payload.bronGroepNaam
    || onderwerpen[0]
    || (opts.taal === 'nl' ? 'Selectie' : 'Вибірка');
  return { titel, berichten, kandidaten, onderwerpen, groepId: gid };
}
