// Рушій згортання (бандлінгу) згрупованих листів безпосередньо всередині списків тек Вхідні / Надіслані / Архів / Мітки тощо (MAILGROEP-002).
import {
  berekenGroepLidmaatschap,
  normaliseerOnderwerpKern,
  type MailBerichtVoorGroep,
  type MailOndubbeldBericht,
} from '../../shared/mail-groepering';
import type { MailAttachment } from '../MailBijlageVoorbeeld';
import type { MailGroepOverzichtRij } from './MailGroepenBoom';
import type { KanaalBadgeDoel } from './MailKanaalKenteken';

export type MapMessageLike = {
  id: string;
  threadId: string;
  from: string;
  to?: string;
  cc?: string;
  subject: string;
  snippet: string;
  receivedAt: number;
  unread: boolean;
  starred: boolean;
  labelIds: string[];
  attachmentTypes?: string[];
  sourceAccountId?: string;
  sourceAccountEmail?: string;
  hasAttachments?: boolean;
};

export type MailMapBundelSubgroep = {
  subgroep: MailGroepOverzichtRij;
  berichten: MailOndubbeldBericht[];
  onderwerpen: string[];
  ongelezenAantal: number;
};

export type MailMapBundelBijlage = {
  messageId: string;
  accountId: string;
  attachment: MailAttachment;
};

export type MailMapGroepBundel<M extends MapMessageLike> = {
  groep: MailGroepOverzichtRij;
  subgroepenInMap: MailMapBundelSubgroep[];
  zonderSubgroepBerichten: MailOndubbeldBericht[];
  mapBerichten: MailOndubbeldBericht[];
  alleGroepBerichten: MailOndubbeldBericht[];
  mapMessageRefs: M[];
  uniekeOnderwerpen: string[];
  deelnemers: string[];
  kanalen: KanaalBadgeDoel[];
  bijlagen: MailMapBundelBijlage[];
  bijlageBerichtenAantal: number;
  ongelezenAantal: number;
  sterAantal: number;
  nieuwsteOntvangenOp: number;
  oudsteOntvangenOp: number;
  ontkoppeld: boolean;
};

export type MailMapLijstItem<M extends MapMessageLike> =
  | { soort: 'bericht'; sleutel: string; message: M }
  | { soort: 'groep-bundel'; sleutel: string; bundel: MailMapGroepBundel<M> };

function korteNaam(raw: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.includes('<')) {
    const naam = s.slice(0, s.indexOf('<')).replace(/^"|"$/g, '').trim();
    if (naam) return naam;
  }
  return s.replace(/@.*/, '').trim() || s;
}

function verzamelAfstammelingen(
  rootId: string,
  perOuder: ReadonlyMap<string, readonly MailGroepOverzichtRij[]>,
): MailGroepOverzichtRij[] {
  const uit: MailGroepOverzichtRij[] = [];
  const gezien = new Set<string>([rootId]);
  const queue = [...(perOuder.get(rootId) || [])];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (gezien.has(cur.id)) continue;
    gezien.add(cur.id);
    uit.push(cur);
    const kind = perOuder.get(cur.id) || [];
    for (const k of kind) queue.push(k);
  }
  return uit;
}

export function attachmentMapSleutel(accountId: string, messageId: string): string {
  return `${accountId}:${messageId}`;
}

export function bundelMapBerichtenMetGroepen<M extends MapMessageLike>(opts: {
  mapMessages: readonly M[];
  groepen: readonly MailGroepOverzichtRij[];
  alleBekendeBerichten: readonly MailOndubbeldBericht[];
  attachmentsByMessage: Readonly<Record<string, MailAttachment[]>>;
  tab: string;
  actieveGroepId: string;
  defaultAccountId: string;
  defaultAccountEmail?: string;
  groeperenInLijst?: boolean;
}): MailMapLijstItem<M>[] {
  const {
    mapMessages,
    groepen,
    alleBekendeBerichten,
    attachmentsByMessage,
    tab,
    actieveGroepId,
    defaultAccountId,
    defaultAccountEmail = '',
    groeperenInLijst = true,
  } = opts;

  const magBundelenInTab =
    groeperenInLijst &&
    tab !== 'spam' &&
    tab !== 'trash' &&
    tab !== 'settings' &&
    tab !== 'subscriptions' &&
    tab !== 'accounts' &&
    tab !== 'local' &&
    actieveGroepId !== 'zonder_groep';

  const actieveGroepen = groepen.filter((g) => g.actief !== false);
  if (!magBundelenInTab || !actieveGroepen.length || !mapMessages.length) {
    return mapMessages.map((message) => ({
      soort: 'bericht',
      sleutel: `msg:${message.sourceAccountId || defaultAccountId}:${message.id}`,
      message,
    }));
  }

  const bekendePerId = new Map<string, MailOndubbeldBericht>();
  for (const b of alleBekendeBerichten) bekendePerId.set(b.id, b);

  const berichtVoorMapId = new Map<string, MailOndubbeldBericht>();
  const gecombineerdeBerichten: MailBerichtVoorGroep[] = [...alleBekendeBerichten];
  const gezienInGecombineerd = new Set(alleBekendeBerichten.map((b) => b.id));

  const mapMsgNaarOndubbeld = (m: M): MailOndubbeldBericht => {
    const gevonden = bekendePerId.get(m.id);
    const aid = m.sourceAccountId || defaultAccountId;
    const sleutel = aid.includes(':') ? aid : `google:${aid}`;
    const adres = m.sourceAccountEmail || gevonden?.accountAdres || defaultAccountEmail;
    const heeftBij =
      Boolean((attachmentsByMessage[attachmentMapSleutel(aid, m.id)] || []).length) ||
      Boolean(m.hasAttachments || m.attachmentTypes?.length || gevonden?.heeftBijlage);
    if (gevonden) {
      return {
        ...gevonden,
        ongelezen: m.unread,
        ster: m.starred,
        heeftBijlage: heeftBij,
        labelIds: m.labelIds,
        ontvangenOp: m.receivedAt || gevonden.ontvangenOp,
        onderwerp: m.subject || gevonden.onderwerp,
        van: m.from || gevonden.van,
        aan: m.to || gevonden.aan,
        cc: m.cc || gevonden.cc,
      };
    }
    return {
      id: m.id,
      draadId: m.threadId || m.id,
      accountSleutel: sleutel,
      accountAdres: adres,
      aanbieder: 'Gmail',
      merk: 'gmail',
      kanaalStatus: 'verbonden',
      van: m.from,
      aan: m.to || adres,
      cc: m.cc || '',
      onderwerp: m.subject || '',
      uittreksel: m.snippet || '',
      ontvangenOp: m.receivedAt || 0,
      ongelezen: m.unread,
      ster: m.starred,
      heeftBijlage: heeftBij,
      labelIds: m.labelIds,
      uitgaand: m.labelIds.includes('SENT'),
      ontvangenOpKanalen: [
        {
          kanaalSleutel: sleutel,
          accountId: aid,
          berichtId: m.id,
          email: adres,
          merk: 'gmail',
          aanbieder: 'Gmail',
          status: 'verbonden',
        },
      ],
      dubbelAantal: 1,
    };
  };

  for (const m of mapMessages) {
    const ob = mapMsgNaarOndubbeld(m);
    berichtVoorMapId.set(m.id, ob);
    if (!gezienInGecombineerd.has(ob.id)) {
      gezienInGecombineerd.add(ob.id);
      gecombineerdeBerichten.push(ob);
    }
  }

  const groepPerId = new Map(actieveGroepen.map((g) => [g.id, g]));
  const perOuder = new Map<string, MailGroepOverzichtRij[]>();
  for (const g of actieveGroepen) {
    const oid = g.ouderGroepId && groepPerId.has(g.ouderGroepId) ? g.ouderGroepId : '';
    const arr = perOuder.get(oid) || [];
    arr.push(g);
    perOuder.set(oid, arr);
  }

  let doelGroepen: MailGroepOverzichtRij[] = [];
  if (actieveGroepId) {
    const directeSubs = perOuder.get(actieveGroepId) || [];
    if (!directeSubs.length) {
      return mapMessages.map((message) => ({
        soort: 'bericht',
        sleutel: `msg:${message.sourceAccountId || defaultAccountId}:${message.id}`,
        message,
      }));
    }
    doelGroepen = directeSubs;
  } else {
    doelGroepen = perOuder.get('') || [];
  }

  if (!doelGroepen.length) {
    return mapMessages.map((message) => ({
      soort: 'bericht',
      sleutel: `msg:${message.sourceAccountId || defaultAccountId}:${message.id}`,
      message,
    }));
  }

  const lidmaatschap = berekenGroepLidmaatschap(gecombineerdeBerichten, actieveGroepen);
  const berichtIndexInMap = new Map<string, number>();
  mapMessages.forEach((m, i) => {
    if (!berichtIndexInMap.has(m.id)) berichtIndexInMap.set(m.id, i);
  });

  const gebundeldeMessageIds = new Set<string>();
  const bundelPerAnkerIdx = new Map<number, MailMapGroepBundel<M>[]>();

  for (const topGroep of doelGroepen) {
    const afstammelingen = verzamelAfstammelingen(topGroep.id, perOuder);
    const familieIds = new Set<string>([topGroep.id, ...afstammelingen.map((s) => s.id)]);

    const alleGroepIdSet = new Set<string>();
    for (const fid of familieIds) {
      for (const bid of lidmaatschap.perGroep.get(fid) || []) {
        alleGroepIdSet.add(bid);
      }
    }

    const matchingMapMessages: M[] = [];
    let ankerIdx = Number.MAX_SAFE_INTEGER;
    for (let i = 0; i < mapMessages.length; i += 1) {
      const m = mapMessages[i];
      if (alleGroepIdSet.has(m.id)) {
        matchingMapMessages.push(m);
        if (i < ankerIdx) ankerIdx = i;
      }
    }
    if (!matchingMapMessages.length || ankerIdx === Number.MAX_SAFE_INTEGER) continue;

    for (const m of matchingMapMessages) gebundeldeMessageIds.add(m.id);

    const mapBerichten: MailOndubbeldBericht[] = matchingMapMessages.map((m) => berichtVoorMapId.get(m.id)!);
    const alleGroepBerichten: MailOndubbeldBericht[] = [...alleGroepIdSet]
      .map((id) => berichtVoorMapId.get(id) || bekendePerId.get(id))
      .filter((b): b is MailOndubbeldBericht => Boolean(b))
      .sort((a, b) => Number(b.ontvangenOp || 0) - Number(a.ontvangenOp || 0));

    const directeSubs = (perOuder.get(topGroep.id) || [])
      .slice()
      .sort((a, b) => a.volgorde - b.volgorde);
    const inSubIdSet = new Set<string>();
    const subgroepenInMap: MailMapBundelSubgroep[] = [];

    for (const sg of directeSubs) {
      const sgAfst = verzamelAfstammelingen(sg.id, perOuder);
      const sgFamilie = [sg.id, ...sgAfst.map((x) => x.id)];
      const sgMemberIds = new Set<string>();
      for (const sid of sgFamilie) {
        for (const bid of lidmaatschap.perGroep.get(sid) || []) sgMemberIds.add(bid);
      }
      const sgBerichten = mapBerichten.filter((b) => sgMemberIds.has(b.id));
      if (!sgBerichten.length) continue;
      for (const b of sgBerichten) inSubIdSet.add(b.id);
      const ondMap = new Map<string, string>();
      for (const b of sgBerichten) {
        const ruw = (b.onderwerp || '').trim();
        const kernL = normaliseerOnderwerpKern(ruw).toLocaleLowerCase();
        if (ruw && !ondMap.has(kernL)) ondMap.set(kernL, ruw);
      }
      subgroepenInMap.push({
        subgroep: sg,
        berichten: sgBerichten,
        onderwerpen: [...ondMap.values()],
        ongelezenAantal: sgBerichten.filter((b) => b.ongelezen).length,
      });
    }

    const zonderSubgroepBerichten = mapBerichten.filter((b) => !inSubIdSet.has(b.id));

    const ondSeen = new Map<string, string>();
    const deelnemerSet = new Set<string>();
    const kanaalMap = new Map<string, KanaalBadgeDoel>();
    const bijlagen: MailMapBundelBijlage[] = [];
    const bijlageSleutelsGezien = new Set<string>();
    let bijlageBerichtenAantal = 0;
    let ongelezenAantal = 0;
    let sterAantal = 0;
    let nieuwsteOntvangenOp = 0;
    let oudsteOntvangenOp = 0;
    let ontkoppeld = false;

    for (let i = 0; i < mapBerichten.length; i += 1) {
      const ob = mapBerichten[i];
      const rawM = matchingMapMessages[i];
      const aid = rawM.sourceAccountId || defaultAccountId;
      const subj = (ob.onderwerp || '').trim();
      const kern = normaliseerOnderwerpKern(subj).toLocaleLowerCase() || subj.toLocaleLowerCase();
      if (subj && !ondSeen.has(kern)) ondSeen.set(kern, subj);
      const dn = korteNaam(ob.van || ob.accountAdres);
      if (dn) deelnemerSet.add(dn);
      if (ob.ongelezen) ongelezenAantal += 1;
      if (ob.ster) sterAantal += 1;
      const ts = Number(ob.ontvangenOp || 0);
      if (ts > 0) {
        if (!nieuwsteOntvangenOp || ts > nieuwsteOntvangenOp) nieuwsteOntvangenOp = ts;
        if (!oudsteOntvangenOp || ts < oudsteOntvangenOp) oudsteOntvangenOp = ts;
      }
      if (ob.kanaalStatus !== 'verbonden') ontkoppeld = true;
      for (const k of ob.ontvangenOpKanalen || []) {
        const kk = `${k.kanaalSleutel}:${k.email}`;
        if (!kanaalMap.has(kk)) kanaalMap.set(kk, k);
      }
      const atts = attachmentsByMessage[attachmentMapSleutel(aid, rawM.id)] || [];
      if (atts.length > 0 || ob.heeftBijlage) bijlageBerichtenAantal += 1;
      for (const a of atts) {
        const normNaam = (a.filename || '').trim().toLowerCase();
        const normGrootte = Number(a.sizeBytes || 0);
        const normType = (a.contentType || '').trim().toLowerCase();
        const dedupSleutel =
          normNaam || normGrootte > 0
            ? `${normNaam}|${normGrootte}|${normType}`
            : `${aid}:${rawM.id}:${a.providerAttachmentId}`;
        if (bijlageSleutelsGezien.has(dedupSleutel)) continue;
        bijlageSleutelsGezien.add(dedupSleutel);
        bijlagen.push({ messageId: rawM.id, accountId: aid, attachment: a });
      }
    }

    const bundel: MailMapGroepBundel<M> = {
      groep: topGroep,
      subgroepenInMap,
      zonderSubgroepBerichten,
      mapBerichten,
      alleGroepBerichten,
      mapMessageRefs: matchingMapMessages,
      uniekeOnderwerpen: [...ondSeen.values()],
      deelnemers: [...deelnemerSet],
      kanalen: [...kanaalMap.values()],
      bijlagen,
      bijlageBerichtenAantal,
      ongelezenAantal,
      sterAantal,
      nieuwsteOntvangenOp,
      oudsteOntvangenOp,
      ontkoppeld,
    };

    const lijstOpAnker = bundelPerAnkerIdx.get(ankerIdx) || [];
    lijstOpAnker.push(bundel);
    bundelPerAnkerIdx.set(ankerIdx, lijstOpAnker);
  }

  const resultaat: MailMapLijstItem<M>[] = [];
  for (let i = 0; i < mapMessages.length; i += 1) {
    const bundelsHere = bundelPerAnkerIdx.get(i);
    if (bundelsHere) {
      for (const bundel of bundelsHere) {
        resultaat.push({
          soort: 'groep-bundel',
          sleutel: `grp:${actieveGroepId || 'root'}:${bundel.groep.id}`,
          bundel,
        });
      }
    }
    const m = mapMessages[i];
    if (!gebundeldeMessageIds.has(m.id)) {
      resultaat.push({
        soort: 'bericht',
        sleutel: `msg:${m.sourceAccountId || defaultAccountId}:${m.id}`,
        message: m,
      });
    }
  }

  return resultaat;
}
