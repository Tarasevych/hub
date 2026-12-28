// Мультипровайдерний паспорт лімітів та планувальник маршруту групових розсилок (MAILGROEP-001).
// Multi-provider limietenregister en routeplanner voor groeps- en persoonlijke mailverzending (MAILGROEP-001).
//
// БЕЗПЕКОВІ ТА ПОВЕДІНКОВІ ІНВАРІАНТИ:
//  1. Кожен поштовий сервіс має власні реальні обмеження (на один лист, за хвилину, за добу, розмір вкладень).
//     Користувачеві не потрібно пам'ятати технічні цифри — система сама розкладає пачки й чергу.
//  2. «Захист від дурня»: відкрита спільна відповідь (To/Cc, де всі бачать адреси всіх) блокується понад 50 адрес.
//  3. НІКОЛИ не підміняє скриньку-відправника мовчки: якщо поточна скринька перевищує добову стелю, залишок планується
//     в чергу ТІЄЇ САМОЇ скриньки на наступне 24-год вікно (можлива лише явна ручна передача залишку іншому каналу).
//  4. Відключені / пошкоджені / заблоковані Сховищем ключів скриньки пропускаються явно з точним переліком адрес для перепідключення.

export type MailKanaalVervoer = 'google' | 'microsoft' | 'smtp';

export type MailAanbiederSoort =
  | 'gmail_gratis'
  | 'google_workspace'
  | 'microsoft_365'
  | 'outlook_persoonlijk'
  | 'icloud'
  | 'yahoo'
  | 'ukrnet'
  | 'iua'
  | 'fastmail'
  | 'eigen_domein';

export type MailKanaalStatus = 'verbonden' | 'herverbinden_nodig' | 'ontkoppeld' | 'kluis_gesloten';

export type MailVerzendingModus = 'verborgen_bcc' | 'persoonlijk_1op1' | 'open_cc';

export const OPEN_CC_VEILIGE_GRENS = 50;

export type MailAanbiederGrens = {
  soort: MailAanbiederSoort;
  naam: readonly [uk: string, nl: string];
  merk: string;
  vervoer: MailKanaalVervoer;
  maxOntvangersPerBericht: number;
  veiligeBccPakketGrootte: number;
  maxBerichtenPerMinuut: number;
  maxOntvangersPerDag: number;
  maxExterneOntvangersPerDag: number;
  maxBijlageBytes: number;
  toelichting: readonly [uk: string, nl: string];
};

const MB = 1024 * 1024;

export const MAIL_AANBIEDER_GRENZEN: Readonly<Record<MailAanbiederSoort, MailAanbiederGrens>> = Object.freeze({
  gmail_gratis: {
    soort: 'gmail_gratis',
    naam: ['Gmail (особистий)', 'Gmail (persoonlijk)'],
    merk: 'gmail',
    vervoer: 'google',
    maxOntvangersPerBericht: 500,
    veiligeBccPakketGrootte: 450,
    maxBerichtenPerMinuut: 25,
    maxOntvangersPerDag: 500,
    maxExterneOntvangersPerDag: 500,
    maxBijlageBytes: 25 * MB,
    toelichting: [
      'Особистий Gmail дозволяє до 500 отримувачів на лист і до 500 отримувачів за 24 години.',
      'Persoonlijke Gmail staat tot 500 ontvangers per bericht en maximaal 500 ontvangers per 24 uur toe.',
    ],
  },
  google_workspace: {
    soort: 'google_workspace',
    naam: ['Google Workspace (домен)', 'Google Workspace (domein)'],
    merk: 'gmail',
    vervoer: 'google',
    maxOntvangersPerBericht: 500,
    veiligeBccPakketGrootte: 450,
    maxBerichtenPerMinuut: 30,
    maxOntvangersPerDag: 10_000,
    maxExterneOntvangersPerDag: 3_000,
    maxBijlageBytes: 25 * MB,
    toelichting: [
      'Корпоративний Google Workspace приймає до 500 зовнішніх адрес у пачці та до 10 000 отримувачів на добу (до 3 000 зовнішніх).',
      'Google Workspace verwerkt tot 500 externe adressen per pakket en tot 10.000 ontvangers per dag (3.000 extern).',
    ],
  },
  microsoft_365: {
    soort: 'microsoft_365',
    naam: ['Microsoft 365 / Exchange', 'Microsoft 365 / Exchange'],
    merk: 'microsoftoutlook',
    vervoer: 'microsoft',
    maxOntvangersPerBericht: 500,
    veiligeBccPakketGrootte: 450,
    maxBerichtenPerMinuut: 30,
    maxOntvangersPerDag: 10_000,
    maxExterneOntvangersPerDag: 10_000,
    maxBijlageBytes: 25 * MB,
    toelichting: [
      'Microsoft 365 дозволяє до 500 адрес у листі та 10 000 на добу, але суворо обмежує темп до 30 листів за хвилину.',
      'Microsoft 365 ondersteunt 500 adressen per bericht en 10.000 per dag, met een strikt tempo van 30 berichten per minuut.',
    ],
  },
  outlook_persoonlijk: {
    soort: 'outlook_persoonlijk',
    naam: ['Outlook.com (особистий)', 'Outlook.com (persoonlijk)'],
    merk: 'microsoftoutlook',
    vervoer: 'microsoft',
    maxOntvangersPerBericht: 500,
    veiligeBccPakketGrootte: 450,
    maxBerichtenPerMinuut: 25,
    maxOntvangersPerDag: 5_000,
    maxExterneOntvangersPerDag: 1_000,
    maxBijlageBytes: 20 * MB,
    toelichting: [
      'Особистий Outlook.com пропускає до 500 адрес у листі й до 1 000 нових контактів за добу з плавним темпом.',
      'Persoonlijke Outlook.com verwerkt tot 500 adressen per bericht en 1.000 nieuwe contacten per dag met gelijkmatig tempo.',
    ],
  },
  icloud: {
    soort: 'icloud',
    naam: ['Apple iCloud Mail', 'Apple iCloud Mail'],
    merk: 'icloud',
    vervoer: 'smtp',
    maxOntvangersPerBericht: 500,
    veiligeBccPakketGrootte: 400,
    maxBerichtenPerMinuut: 12,
    maxOntvangersPerDag: 1_000,
    maxExterneOntvangersPerDag: 1_000,
    maxBijlageBytes: 20 * MB,
    toelichting: [
      'iCloud Mail обмежує надсилання до 1 000 листів і 1 000 отримувачів на добу з обережним темпом ~12 листів/хв.',
      'iCloud Mail beperkt verzending tot 1.000 berichten en 1.000 ontvangers per dag met een rustig tempo van ~12 per minuut.',
    ],
  },
  yahoo: {
    soort: 'yahoo',
    naam: ['Yahoo! Mail', 'Yahoo! Mail'],
    merk: 'yahoo',
    vervoer: 'smtp',
    maxOntvangersPerBericht: 100,
    veiligeBccPakketGrootte: 90,
    maxBerichtenPerMinuut: 8,
    maxOntvangersPerDag: 500,
    maxExterneOntvangersPerDag: 500,
    maxBijlageBytes: 25 * MB,
    toelichting: [
      'Yahoo через SMTP обмежує один лист до 100 адрес і добову активність до ~500 отримувачів.',
      'Yahoo via SMTP beperkt één bericht tot 100 adressen en de dagelijkse ruimte tot ~500 ontvangers.',
    ],
  },
  ukrnet: {
    soort: 'ukrnet',
    naam: ['Ukr.net', 'Ukr.net'],
    merk: 'ukrnet',
    vervoer: 'smtp',
    maxOntvangersPerBericht: 90,
    veiligeBccPakketGrootte: 50,
    maxBerichtenPerMinuut: 5,
    maxOntvangersPerDag: 150,
    maxExterneOntvangersPerDag: 150,
    maxBijlageBytes: 20 * MB,
    toelichting: [
      'Ukr.net має суворий антиспам особистої скриньки: пачки до 50 адрес, до 150 отримувачів на добу повільним темпом.',
      'Ukr.net heeft strenge antispambescherming: pakketten tot 50 adressen en veilig tot 150 ontvangers per dag in laag tempo.',
    ],
  },
  iua: {
    soort: 'iua',
    naam: ['I.ua', 'I.ua'],
    merk: 'iua',
    vervoer: 'smtp',
    maxOntvangersPerBericht: 90,
    veiligeBccPakketGrootte: 50,
    maxBerichtenPerMinuut: 5,
    maxOntvangersPerDag: 150,
    maxExterneOntvangersPerDag: 150,
    maxBijlageBytes: 20 * MB,
    toelichting: [
      'I.ua приймає невеликі пачки до 50 адрес і до ~150 отримувачів на добу без ризику блокування.',
      'I.ua verwerkt kleine pakketten tot 50 adressen en veilig ~150 ontvangers per dag zonder blokkade.',
    ],
  },
  fastmail: {
    soort: 'fastmail',
    naam: ['Fastmail', 'Fastmail'],
    merk: 'fastmail',
    vervoer: 'smtp',
    maxOntvangersPerBericht: 500,
    veiligeBccPakketGrootte: 450,
    maxBerichtenPerMinuut: 20,
    maxOntvangersPerDag: 2_000,
    maxExterneOntvangersPerDag: 2_000,
    maxBijlageBytes: 25 * MB,
    toelichting: [
      'Fastmail підтримує пачки до 450 адрес і до 2 000 отримувачів на добу.',
      'Fastmail ondersteunt pakketten tot 450 adressen en tot 2.000 ontvangers per dag.',
    ],
  },
  eigen_domein: {
    soort: 'eigen_domein',
    naam: ['Власний поштовий домен (SMTP)', 'Eigen e-maildomein (SMTP)'],
    merk: 'icoon-mail',
    vervoer: 'smtp',
    maxOntvangersPerBericht: 200,
    veiligeBccPakketGrootte: 100,
    maxBerichtenPerMinuut: 15,
    maxOntvangersPerDag: 2_000,
    maxExterneOntvangersPerDag: 2_000,
    maxBijlageBytes: 25 * MB,
    toelichting: [
      'Власний домен SMTP: пачки по 100 адрес із темпом до 15 листів за хвилину.',
      'Eigen SMTP-domein: pakketten van 100 adressen tot 15 berichten per minuut.',
    ],
  },
});

const GRATIS_GOOGLE_DOMEINEN = new Set(['gmail.com', 'googlemail.com']);
const GRATIS_MICROSOFT_DOMEINEN = new Set(['outlook.com', 'hotmail.com', 'live.com', 'msn.com']);

/** Визначає точний паспорт провайдера за типом підключення й доменом адреси. */
export function bepaalAanbiederSoort(invoer: {
  soort: 'google' | 'microsoft' | 'imap';
  aanbieder?: string;
  email: string;
}): MailAanbiederSoort {
  const email = String(invoer.email || '').trim().toLowerCase();
  const domein = email.includes('@') ? email.split('@').pop() || '' : '';
  if (invoer.soort === 'google') {
    return !domein || GRATIS_GOOGLE_DOMEINEN.has(domein) ? 'gmail_gratis' : 'google_workspace';
  }
  if (invoer.soort === 'microsoft') {
    return !domein || GRATIS_MICROSOFT_DOMEINEN.has(domein) ? 'outlook_persoonlijk' : 'microsoft_365';
  }
  const aid = String(invoer.aanbieder || '').trim().toLowerCase();
  if (aid === 'icloud') return 'icloud';
  if (aid === 'yahoo') return 'yahoo';
  if (aid === 'ukrnet') return 'ukrnet';
  if (aid === 'iua') return 'iua';
  if (aid === 'fastmail') return 'fastmail';
  return 'eigen_domein';
}

export function mailAanbiederGrensVoor(invoer: {
  soort: 'google' | 'microsoft' | 'imap';
  aanbieder?: string;
  email: string;
}): MailAanbiederGrens {
  return MAIL_AANBIEDER_GRENZEN[bepaalAanbiederSoort(invoer)];
}

export type MailKanaalPaspoort = {
  sleutel: string;
  accountId: string;
  soort: 'google' | 'microsoft' | 'imap';
  aanbieder?: string;
  aanbiederSoort: MailAanbiederSoort;
  merk: string;
  dienstNaam: string;
  email: string;
  naam?: string;
  foto?: string;
  status: MailKanaalStatus;
  verzondenVandaagOntvangers: number;
  verzondenVandaagBerichten: number;
  foutCode?: string;
};

export type GroepOntvangerDoel = {
  email: string;
  naam?: string;
  bedrijf?: string;
  bronKanaalSleutel: string;
  bronBerichtId?: string;
  laatsteBerichtCitaat?: string;
  categorie?: string;
};

export type KanaalPakketPlan = {
  volgordeNr: number;
  kanaalSleutel: string;
  kanaalEmail: string;
  merk: string;
  ontvangers: GroepOntvangerDoel[];
  inWachtrijVolgendeDag: boolean;
  geplandOpMs: number;
  modus: 'bcc_pakket' | 'persoonlijk_1op1' | 'open_cc';
};

export type KanaalRouteSamenvatting = {
  kanaalSleutel: string;
  email: string;
  merk: string;
  dienstNaam: string;
  grens: MailAanbiederGrens;
  totaalOntvangers: number;
  directOntvangers: number;
  wachtrijVolgendeDagOntvangers: number;
  pakkettenAantal: number;
  geschatteDuurSec: number;
  geschatteKlaarOpMs: number;
  uitleg: readonly [uk: string, nl: string];
};

export type OntkoppeldeOntvangerGroep = {
  kanaalSleutel: string;
  email: string;
  merk: string;
  dienstNaam: string;
  status: Exclude<MailKanaalStatus, 'verbonden'>;
  aantalOntvangers: number;
  adressenVoorbeeld: string[];
  uitleg: readonly [uk: string, nl: string];
};

export type HandmatigeOverloopOptie = {
  naarKanaalSleutel: string;
  email: string;
  merk: string;
  vrijeCapaciteitVandaag: number;
  uitleg: readonly [uk: string, nl: string];
};

export type GroepsverzendingVluchtplan =
  | {
      ok: false;
      foutCode: 'GEEN_ONTVANGERS' | 'OPEN_CC_BOVEN_VEILIGE_GRENS' | 'GEEN_ACTIEVE_KANALEN';
      uitleg: readonly [uk: string, nl: string];
      overgeslagenOntkoppeld: OntkoppeldeOntvangerGroep[];
    }
  | {
      ok: true;
      modus: MailVerzendingModus;
      totaalGekozen: number;
      totaalTeVerzenden: number;
      totaalDirectVandaag: number;
      totaalWachtrijVolgendeDag: number;
      totaalOvergeslagenOntkoppeld: number;
      kanalRoutes: KanaalRouteSamenvatting[];
      pakketten: KanaalPakketPlan[];
      overgeslagenOntkoppeld: OntkoppeldeOntvangerGroep[];
      handmatigeOverloopOpties: HandmatigeOverloopOptie[];
      waarschuwingen: Array<readonly [uk: string, nl: string]>;
      samenvatting: readonly [uk: string, nl: string];
    };

export function kanaalStatusTekst(
  status: MailKanaalStatus,
  email: string,
  dienstNaam: string,
): readonly [uk: string, nl: string] {
  if (status === 'verbonden') {
    return [`${dienstNaam} (${email}) — підключено й готово`, `${dienstNaam} (${email}) — verbonden en gereed`];
  }
  if (status === 'kluis_gesloten') {
    return [
      `Сховище ключів зачинене — розблокуйте доступ, щоб відповідати зі скриньки ${email}`,
      `Sleutelkluis gesloten — ontgrendel de toegang om vanaf ${email} te antwoorden`,
    ];
  }
  if (status === 'herverbinden_nodig') {
    return [
      `Потребує повторного входу: перепідключіть ${email} (${dienstNaam}), щоб відповідати на цей лист`,
      `Opnieuw aanmelden nodig: verbind ${email} (${dienstNaam}) opnieuw om op dit bericht te antwoorden`,
    ];
  }
  return [
    `Обліковий запис відключено: перепідключіть ${email} (${dienstNaam}), щоб взаємодіяти чи відповісти з цієї скриньки`,
    `Account losgekoppeld: verbind ${email} (${dienstNaam}) opnieuw om met dit bericht te werken of te antwoorden`,
  ];
}

/**
 * Будує точний план групової або персоналізованої розсилки з урахуванням лімітів кожного провайдера.
 * Ніколи мовчки не підміняє скриньку: кожен отримувач закріплений за своєю скринькою листування (або явно обраною),
 * а перевищення денної стелі ставиться в чергу тієї самої скриньки на наступне вікно.
 */
export function berekenGroepsverzendingVluchtplan(invoer: {
  modus: MailVerzendingModus;
  ontvangers: readonly GroepOntvangerDoel[];
  kanalen: readonly MailKanaalPaspoort[];
  vasteAfzenderKanaalSleutel?: string;
  nuMs?: number;
}): GroepsverzendingVluchtplan {
  const nuMs = Number.isFinite(invoer.nuMs) ? Number(invoer.nuMs) : Date.now();
  const uniek = new Map<string, GroepOntvangerDoel>();
  for (const o of invoer.ontvangers) {
    const mail = String(o.email || '').trim().toLowerCase();
    if (!mail || !mail.includes('@')) continue;
    if (!uniek.has(mail)) {
      uniek.set(mail, { ...o, email: mail });
    }
  }
  const lijst = [...uniek.values()];
  if (lijst.length === 0) {
    return {
      ok: false,
      foutCode: 'GEEN_ONTVANGERS',
      uitleg: [
        'Оберіть принаймні одного отримувача для відповіді.',
        'Kies minstens één ontvanger voor het antwoord.',
      ],
      overgeslagenOntkoppeld: [],
    };
  }
  if (invoer.modus === 'open_cc' && lijst.length > OPEN_CC_VEILIGE_GRENS) {
    return {
      ok: false,
      foutCode: 'OPEN_CC_BOVEN_VEILIGE_GRENS',
      uitleg: [
        `Захист від випадкового розкриття адрес: відкриту відповідь «Кому/Копія» дозволено лише до ${OPEN_CC_VEILIGE_GRENS} людей (обрано ${lijst.length}). Оберіть «Приховано (Bcc)» або «Особисто кожному».`,
        `Beveiliging tegen per ongeluk delen van adressen: open «Aan/Cc» is begrensd op ${OPEN_CC_VEILIGE_GRENS} ontvangers (${lijst.length} gekozen). Kies «Verborgen (Bcc)» of «Persoonlijk aan ieder».`,
      ],
      overgeslagenOntkoppeld: [],
    };
  }

  const kanaalMap = new Map<string, MailKanaalPaspoort>();
  for (const k of invoer.kanalen) kanaalMap.set(k.sleutel, k);
  const vastKanaal = invoer.vasteAfzenderKanaalSleutel
    ? kanaalMap.get(invoer.vasteAfzenderKanaalSleutel)
    : undefined;

  const perActiefKanaal = new Map<string, { kanaal: MailKanaalPaspoort; ontvangers: GroepOntvangerDoel[] }>();
  const perOntkoppeldKanaal = new Map<string, { kanaal: MailKanaalPaspoort | null; sleutel: string; adressen: string[] }>();

  for (const ontvanger of lijst) {
    const doelSleutel = vastKanaal ? vastKanaal.sleutel : ontvanger.bronKanaalSleutel;
    const kanaal = kanaalMap.get(doelSleutel) || null;
    if (!kanaal || kanaal.status !== 'verbonden') {
      const bestaand = perOntkoppeldKanaal.get(doelSleutel) || { kanaal, sleutel: doelSleutel, adressen: [] };
      bestaand.adressen.push(ontvanger.email);
      perOntkoppeldKanaal.set(doelSleutel, bestaand);
      continue;
    }
    const emmer = perActiefKanaal.get(kanaal.sleutel) || { kanaal, ontvangers: [] };
    emmer.ontvangers.push(ontvanger);
    perActiefKanaal.set(kanaal.sleutel, emmer);
  }

  const overgeslagenOntkoppeld: OntkoppeldeOntvangerGroep[] = [];
  let totaalOvergeslagenOntkoppeld = 0;
  for (const item of perOntkoppeldKanaal.values()) {
    totaalOvergeslagenOntkoppeld += item.adressen.length;
    const k = item.kanaal;
    const status: Exclude<MailKanaalStatus, 'verbonden'> = k && k.status !== 'verbonden' ? k.status : 'ontkoppeld';
    const email = k?.email || item.sleutel || '—';
    const merk = k?.merk || 'icoon-mail';
    const dienstNaam = k?.dienstNaam || 'E-mail';
    overgeslagenOntkoppeld.push({
      kanaalSleutel: item.sleutel,
      email,
      merk,
      dienstNaam,
      status,
      aantalOntvangers: item.adressen.length,
      adressenVoorbeeld: item.adressen.slice(0, 5),
      uitleg: kanaalStatusTekst(status, email, dienstNaam),
    });
  }

  if (perActiefKanaal.size === 0) {
    return {
      ok: false,
      foutCode: 'GEEN_ACTIEVE_KANALEN',
      uitleg: [
        'Усі обрані отримувачі належать до відключених або зачинених скриньок. Перепідключіть потрібну скриньку або явно оберіть іншу активну скриньку.',
        'Alle gekozen ontvangers horen bij losgekoppelde of vergrendelde postbussen. Verbind de vereiste postbus opnieuw of kies zelf een andere actieve postbus.',
      ],
      overgeslagenOntkoppeld,
    };
  }

  const pakketten: KanaalPakketPlan[] = [];
  const kanalRoutes: KanaalRouteSamenvatting[] = [];
  const waarschuwingen: Array<readonly [uk: string, nl: string]> = [];
  let totaalDirectVandaag = 0;
  let totaalWachtrijVolgendeDag = 0;
  let pakketNr = 0;

  for (const { kanaal, ontvangers } of perActiefKanaal.values()) {
    const grens = mailAanbiederGrensVoor({ soort: kanaal.soort, aanbieder: kanaal.aanbieder, email: kanaal.email });
    const isPersoonlijk = invoer.modus === 'persoonlijk_1op1';
    const isOpen = invoer.modus === 'open_cc';
    const pakketGrootte = isPersoonlijk ? 1 : isOpen ? OPEN_CC_VEILIGE_GRENS : grens.veiligeBccPakketGrootte;

    const restOntvangersVandaag = Math.max(0, grens.maxOntvangersPerDag - Math.max(0, kanaal.verzondenVandaagOntvangers));
    const maxPerVensterStuk = Math.max(1, grens.maxOntvangersPerDag);
    const intervalMs = Math.max(2000, Math.ceil(60_000 / Math.max(1, grens.maxBerichtenPerMinuut)));

    const directDeel = ontvangers.slice(0, restOntvangersVandaag);
    const wachtrijDeel = ontvangers.slice(restOntvangersVandaag);
    totaalDirectVandaag += directDeel.length;
    totaalWachtrijVolgendeDag += wachtrijDeel.length;

    let pakkettenVoorKanaal = 0;
    let kanaalLaatsteMs = nuMs;

    const planSchijf = (schijf: GroepOntvangerDoel[], startMs: number, volgendeDag: boolean) => {
      let lokaalIdx = 0;
      for (let i = 0; i < schijf.length; i += pakketGrootte) {
        const stuk = schijf.slice(i, i + pakketGrootte);
        const geplandOpMs = startMs + lokaalIdx * intervalMs;
        lokaalIdx += 1;
        pakketNr += 1;
        pakkettenVoorKanaal += 1;
        kanaalLaatsteMs = Math.max(kanaalLaatsteMs, geplandOpMs);
        pakketten.push({
          volgordeNr: pakketNr,
          kanaalSleutel: kanaal.sleutel,
          kanaalEmail: kanaal.email,
          merk: grens.merk,
          ontvangers: stuk,
          inWachtrijVolgendeDag: volgendeDag,
          geplandOpMs,
          modus: isPersoonlijk ? 'persoonlijk_1op1' : isOpen ? 'open_cc' : 'bcc_pakket',
        });
      }
    };

    if (directDeel.length > 0) {
      planSchijf(directDeel, nuMs, false);
    }
    if (wachtrijDeel.length > 0) {
      // Якщо залишок теж перевищує добову квоту, ділимо по наступних 24-год вікнах тієї самої скриньки.
      for (let offset = 0, dag = 1; offset < wachtrijDeel.length; offset += maxPerVensterStuk, dag += 1) {
        const dagSchijf = wachtrijDeel.slice(offset, offset + maxPerVensterStuk);
        planSchijf(dagSchijf, nuMs + dag * 24 * 3600_000, true);
      }
      waarschuwingen.push([
        `${kanaal.email} (${grens.naam[0]}): ${directDeel.length} адрес підуть зараз, а ${wachtrijDeel.length} стануть у чергу цієї самої скриньки на наступне добове вікно (ліміт сервісу: ${grens.maxOntvangersPerDag}/доба). Скриньку відправника не підмінено.`,
        `${kanaal.email} (${grens.naam[1]}): ${directDeel.length} adressen vertrekken direct en ${wachtrijDeel.length} wachten in de rij van dezelfde postbus voor het volgende dagvenster (limiet: ${grens.maxOntvangersPerDag}/dag). Afzenderpostbus wordt nooit stil gewisseld.`,
      ]);
    }

    const geschatteDuurSec = Math.max(0, Math.round((kanaalLaatsteMs - nuMs) / 1000));
    const min = Math.ceil(geschatteDuurSec / 60);
    const uitlegUk = isPersoonlijk
      ? `Через ${kanaal.email}: ${ontvangers.length} особистих листів (темп ${grens.maxBerichtenPerMinuut}/хв${wachtrijDeel.length ? `, із них ${wachtrijDeel.length} у добовій черзі` : min > 0 ? `, ~${min} хв` : ''}).`
      : `Через ${kanaal.email}: ${pakkettenVoorKanaal} пач. прихованої копії до ${pakketGrootte} адрес (${directDeel.length} зараз${wachtrijDeel.length ? `, ${wachtrijDeel.length} у черзі` : ''}).`;
    const uitlegNl = isPersoonlijk
      ? `Via ${kanaal.email}: ${ontvangers.length} persoonlijke berichten (${grens.maxBerichtenPerMinuut}/min${wachtrijDeel.length ? `, waarvan ${wachtrijDeel.length} in dagwachtrij` : min > 0 ? `, ~${min} min` : ''}).`
      : `Via ${kanaal.email}: ${pakkettenVoorKanaal} Bcc-pakket(ten) tot ${pakketGrootte} adressen (${directDeel.length} direct${wachtrijDeel.length ? `, ${wachtrijDeel.length} in wachtrij` : ''}).`;

    kanalRoutes.push({
      kanaalSleutel: kanaal.sleutel,
      email: kanaal.email,
      merk: grens.merk,
      dienstNaam: grens.naam[0],
      grens,
      totaalOntvangers: ontvangers.length,
      directOntvangers: directDeel.length,
      wachtrijVolgendeDagOntvangers: wachtrijDeel.length,
      pakkettenAantal: pakkettenVoorKanaal,
      geschatteDuurSec,
      geschatteKlaarOpMs: kanaalLaatsteMs,
      uitleg: [uitlegUk, uitlegNl],
    });
  }

  if (overgeslagenOntkoppeld.length > 0) {
    const omschrijvingUk = overgeslagenOntkoppeld.map((o) => `${o.email} (${o.aantalOntvangers})`).join(', ');
    const omschrijvingNl = overgeslagenOntkoppeld.map((o) => `${o.email} (${o.aantalOntvangers})`).join(', ');
    waarschuwingen.push([
      `Пропущено ${totaalOvergeslagenOntkoppeld} отримувачів із непідключених скриньок: ${omschrijvingUk}. Перепідключіть їх або вручну перемкніть відправника.`,
      `${totaalOvergeslagenOntkoppeld} ontvangers overgeslagen via niet-actieve postbussen: ${omschrijvingNl}. Verbind ze opnieuw of kies zelf een andere afzender.`,
    ]);
  }

  // Лише інформаційна підказка для ручної дії користувача, якщо у нього є інша вільна скринька (ніколи не вмикається сама).
  const handmatigeOverloopOpties: HandmatigeOverloopOptie[] = [];
  if (totaalWachtrijVolgendeDag > 0) {
    for (const k of invoer.kanalen) {
      if (k.status !== 'verbonden') continue;
      if (vastKanaal && k.sleutel === vastKanaal.sleutel) continue;
      const g = mailAanbiederGrensVoor({ soort: k.soort, aanbieder: k.aanbieder, email: k.email });
      const vrij = Math.max(0, g.maxOntvangersPerDag - Math.max(0, k.verzondenVandaagOntvangers));
      if (vrij <= 0) continue;
      if (perActiefKanaal.has(k.sleutel) && (kanalRoutes.find((r) => r.kanaalSleutel === k.sleutel)?.wachtrijVolgendeDagOntvangers ?? 0) > 0) continue;
      handmatigeOverloopOpties.push({
        naarKanaalSleutel: k.sleutel,
        email: k.email,
        merk: g.merk,
        vrijeCapaciteitVandaag: vrij,
        uitleg: [
          `За вашим явним вибором скринька ${k.email} ще має ${vrij} вільних місць на сьогодні.`,
          `Alleen op uw eigen keuze heeft ${k.email} vandaag nog ruimte voor ${vrij} ontvangers.`,
        ],
      });
    }
  }

  const totaalTeVerzenden = totaalDirectVandaag + totaalWachtrijVolgendeDag;
  const samenvatting: readonly [string, string] = [
    `Готово до відправлення: ${totaalDirectVandaag} зараз${totaalWachtrijVolgendeDag ? `, ${totaalWachtrijVolgendeDag} у добову чергу` : ''}${totaalOvergeslagenOntkoppeld ? `, ${totaalOvergeslagenOntkoppeld} очікують перепідключення скриньки` : ''}.`,
    `Klaar voor verzending: ${totaalDirectVandaag} direct${totaalWachtrijVolgendeDag ? `, ${totaalWachtrijVolgendeDag} in dagwachtrij` : ''}${totaalOvergeslagenOntkoppeld ? `, ${totaalOvergeslagenOntkoppeld} wachten op herverbinden van de postbus` : ''}.`,
  ];

  return {
    ok: true,
    modus: invoer.modus,
    totaalGekozen: lijst.length,
    totaalTeVerzenden,
    totaalDirectVandaag,
    totaalWachtrijVolgendeDag,
    totaalOvergeslagenOntkoppeld,
    kanalRoutes,
    pakketten,
    overgeslagenOntkoppeld,
    handmatigeOverloopOpties,
    waarschuwingen,
    samenvatting,
  };
}
