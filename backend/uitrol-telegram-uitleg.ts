// Пояснення до випуску для повідомлень у Telegram: двомовний текст із UITROL-MANIFEST.json,
// обов'язкові графи «Де результат», гілка та запит на злиття, посилання на GitHub Releases,
// архів установлення (.tar.gz), контрольна сума (SHA-256), пакет передачі (-overdracht.zip)
// та знімки порівняння «До і Після».
// Uitgave-uitleg voor berichten in Telegram: tweetalige tekst uit UITROL-MANIFEST.json,
// verplichte resultaatblokken, tak en samenvoegingsverzoek, GitHub Releases-koppelingen,
// installatiearchief (.tar.gz), controlesom (SHA-256), overdrachtspakket (-overdracht.zip)
// en schermafdrukken «Vóór en Na».
import type { ReleaseInfo } from './uitgave-info';

export const UITROL_TELEGRAM_KOPPELING_VLAG = 'uitrol-telegram-koppeling-v1' as const;

const MAX_TEKST = 3900; // Telegram: 4096 символів на повідомлення; лишаємо запас
const MAX_PUNTEN = 6;
const MAX_PUNT_LENGTE = 280;

const schoon = (v: unknown, max = MAX_PUNT_LENGTE): string =>
  String(v ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

const lijst = (waarden: unknown, max = MAX_PUNTEN): string[] =>
  (Array.isArray(waarden) ? waarden : [])
    .map((w) => schoon(w))
    .filter(Boolean)
    .slice(0, max);

const sectie = (kop: string, punten: string[]): string[] =>
  punten.length ? ['', kop, ...punten.map((p) => `• ${p}`)] : [];

export type TelegramUitgaveExtraContext = {
  repo?: string;
  tak?: string;
  pr?: number | null;
  pakketSha256?: string;
  pakketBytes?: number;
  agent?: string;
  tussenUitgaven?: Array<{ versie: string; titelUk?: string; titelNl?: string }>;
  schermafdrukken?: Array<{ voorNaam: string; naNaam: string; label?: string }>;
};

/** Витягує назву сховища, гілку, номер запиту на злиття та виконавця з маніфесту випуску. */
export function extraheerHerkomstUitManifest(
  info: ReleaseInfo,
  extra?: TelegramUitgaveExtraContext,
): {
  repo: string;
  tak: string;
  pr: number | null;
  agent: string;
  versie: string;
  commitKort: string;
  releaseUrl: string;
  pakketNaam: string;
  pakketUrl: string;
  overdrachtNaam: string;
  overdrachtUrl: string;
  prUrl: string;
} {
  const m = info.manifest;
  const versie = schoon(m?.versie || info.versie || '', 40);
  const repoRaw = schoon(extra?.repo || '', 120);
  const herkomst = schoon(m?.herkomst || '', 300);
  const mRepo = /^([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)/.exec(herkomst);
  const repo = repoRaw || mRepo?.[1] || 'Tarasevych/hub';

  const takVanVerw = m?.verwijzingen?.find((v) => v.soort === 'tak')?.id;
  const takVanBijdr = m?.bijdragen?.find((b) => b.tak)?.tak;
  const mTakHerkomst = /@([A-Za-z0-9._/-]+)/.exec(herkomst);
  const tak = schoon(
    extra?.tak || (typeof takVanVerw === 'string' ? takVanVerw : '') || takVanBijdr || mTakHerkomst?.[1] || 'integratie',
    140,
  );

  const prVanVerw = m?.verwijzingen?.find((v) => v.soort === 'pr')?.id;
  const prVanBijdr = m?.bijdragen?.find((b) => b.pr)?.pr;
  const pr =
    extra?.pr && Number.isInteger(extra.pr) && extra.pr > 0
      ? extra.pr
      : typeof prVanVerw === 'number' && prVanVerw > 0
        ? prVanVerw
        : typeof prVanBijdr === 'number' && prVanBijdr > 0
          ? prVanBijdr
          : null;

  const aiDeelnemer = m?.deelnemers?.find((d) => d.soort === 'ai')?.naam;
  const agent = schoon(extra?.agent || info.agent || aiDeelnemer || 'gemini', 40).toLowerCase() || 'gemini';
  const commitKort = schoon(info.releaseCommit || info.commit || '', 12);

  const encVersie = encodeURIComponent(versie || 'latest');
  const releaseUrl = versie
    ? `https://github.com/${repo}/releases/tag/${encVersie}`
    : `https://github.com/${repo}/releases`;
  const pakketNaam = versie ? `mijn-ruimte-${versie}.tar.gz` : 'mijn-ruimte.tar.gz';
  const pakketUrl = versie
    ? `https://github.com/${repo}/releases/download/${encVersie}/${pakketNaam}`
    : releaseUrl;
  const overdrachtNaam = versie
    ? `mijn-ruimte-${versie}-${agent}-overdracht.zip`
    : `mijn-ruimte-${agent}-overdracht.zip`;
  const overdrachtUrl = versie
    ? `https://github.com/${repo}/releases/download/${encVersie}/${overdrachtNaam}`
    : releaseUrl;
  const prUrl = pr ? `https://github.com/${repo}/pull/${pr}` : '';

  return {
    repo,
    tak,
    pr,
    agent,
    versie,
    commitKort,
    releaseUrl,
    pakketNaam,
    pakketUrl,
    overdrachtNaam,
    overdrachtUrl,
    prUrl,
  };
}

/**
 * Складає багату картку випуску двома мовами (UK + NL) з описом останнього випуску,
 * переліком проміжних випусків, повним блоком «Де результат» (Гілка та запит на злиття,
 * Випуск на GitHub Releases, Архів установлення, Контрольна сума, Пакет передачі)
 * та інформацією про фотографії «До і Після».
 */
export function bouwRijkeTelegramUitgaveKaart(
  info: ReleaseInfo,
  extra?: TelegramUitgaveExtraContext,
): string {
  const m = info.manifest;
  const uk = m?.beschrijving?.uk;
  const nl = m?.beschrijving?.nl;
  if (!m || !uk?.samenvatting || !nl?.samenvatting) return '';

  const h = extraheerHerkomstUitManifest(info, extra);
  const sha = schoon(extra?.pakketSha256 || '', 64);
  const grootteMb =
    extra?.pakketBytes && extra.pakketBytes > 0
      ? ` (${(extra.pakketBytes / (1024 * 1024)).toFixed(1)} МБ / MB)`
      : '';

  const aiDeelnemer = m.deelnemers?.find((d) => d.soort === 'ai');
  const modelId = schoon(aiDeelnemer?.model?.id || '', 80);

  const regels: string[] = [
    `📦 Mijn Ruimte · випуск ${h.versie || '—'}`,
    `📦 Mijn Ruimte · uitgave ${h.versie || '—'}`,
    '',
    '🆕 Що включено безпосередньо в цей останній випуск / Wat direct in deze laatste uitgave zit:',
    `🇺🇦 ${schoon(uk.titel, 140)}`,
    schoon(uk.samenvatting, 650),
    '',
    `🇳🇱 ${schoon(nl.titel, 140)}`,
    schoon(nl.samenvatting, 650),
  ];

  regels.push(...sectie('📝 Зміни цього випуску / Wijzigingen van deze uitgave', lijst(uk.wijzigingen)));
  regels.push(...sectie('🔧 Виправлення / Herstelpunten', lijst(uk.fixes)));
  regels.push(...sectie('⚠️ Обмеження / Beperkingen', lijst(uk.beperkingen)));

  if (extra?.tussenUitgaven && extra.tussenUitgaven.length > 0) {
    regels.push(
      '',
      `📚 Також охоплює попередні проміжні випуски (${extra.tussenUitgaven.length}) / Omvat ook eerdere tussenuitgaven (${extra.tussenUitgaven.length}):`,
    );
    for (const t of extra.tussenUitgaven.slice(0, 6)) {
      const tUk = schoon(t.titelUk || '', 120);
      regels.push(`• ${schoon(t.versie, 32)}${tUk ? ` — ${tUk}` : ''}`);
    }
  }

  const instructiesUk = schoon(uk.instructies, 420);
  const instructiesNl = schoon(nl.instructies, 420);
  if (instructiesUk || instructiesNl) {
    regels.push('', '▶️ Настанови після встановлення / Instructies na installatie:');
    if (instructiesUk) regels.push(`🇺🇦 ${instructiesUk}`);
    if (instructiesNl) regels.push(`🇳🇱 ${instructiesNl}`);
  }

  regels.push(
    '',
    '📍 Де результат / Waar is het resultaat:',
    `• Гілка та запит на злиття / Tak en samenvoegingsverzoek: ${h.tak}${h.pr ? ` · запит на злиття № ${h.pr} (${h.prUrl})` : ''}`,
    `• Випуск на GitHub Releases / Uitgave op GitHub Releases: ${h.releaseUrl}`,
    `• Архів установлення / Installatiearchief: ${h.pakketNaam}${grootteMb} — ${h.pakketUrl}`,
    `• Контрольна сума / Controlesom (SHA-256): ${sha || 'перевіряється під час отримання / wordt bij ontvangst geverifieerd'}`,
    `• Пакет передачі / Overdrachtspakket: ${h.overdrachtNaam} — ${h.overdrachtUrl}`,
  );

  if (extra?.schermafdrukken && extra.schermafdrukken.length > 0) {
    regels.push('', '🖼 Фотографії «До і Після» / Schermafdrukken «Vóór en Na»:');
    for (const s of extra.schermafdrukken.slice(0, 4)) {
      regels.push(`• До / Vóór: ${schoon(s.voorNaam, 90)} → Після / Na: ${schoon(s.naNaam, 90)}`);
    }
  }

  regels.push('', `🔗 Сторінка керування оновленнями / Beheerpagina updates: https://${process.env.ADMIN_HOST || 'admin.tarasevych.com'}/updates`);
  if (h.commitKort) regels.push(`• Фіксація змін / Vastlegging: ${h.commitKort}`);
  const auteur = schoon(info.auteur || m.auteur || '', 80);
  if (auteur) regels.push(`• Автор / Auteur: ${auteur}`);
  if (aiDeelnemer) {
    regels.push(`• Виконавець ШІ / AI-uitvoerder: ${schoon(aiDeelnemer.naam, 40)}${modelId ? ` (${modelId})` : ''}`);
  }

  return regels.join('\n').slice(0, MAX_TEKST);
}

/**
 * Складає пояснення до випуску двома мовами (UK + NL) з опису маніфесту та блоку «Де результат».
 * Повертає порожній рядок, якщо маніфест не містить опису — тоді публікувати нічого.
 */
export function bouwUitgaveUitleg(info: ReleaseInfo, extra?: TelegramUitgaveExtraContext): string {
  return bouwRijkeTelegramUitgaveKaart(info, extra);
}

