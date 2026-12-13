// PQC-001 (10.12.2026): спільна чиста модель постквантового захисту Mijn Ruimte (без node:* імпортів — безпечна для клієнтського пакунка Vite).
// Gedeeld zuiver model voor postkwantum-beveiliging (zonder node:*-imports — veilig voor de browserbundel).

export const POSTKWANTUM_SCHILD_VLAG = 'postkwantum-schild-v1';

export type PostkwantumTaal = 'uk' | 'nl';
export type PostkwantumStand = 'ok' | 'let-op' | 'fout';
export type PostkwantumProfiel = 'waarneming' | 'hybride_aanbevolen' | 'streng_postkwantum';
export type PostkwantumAuditBereik = 'volledig' | 'subdomeinen' | 'knooppunten' | 'subdomein' | 'knooppunt' | 'account';

export interface PostkwantumSubdomeinDef {
  id: string;
  host: string;
  rol: readonly [string, string];
}

export const POSTKWANTUM_SUBDOMEINEN: readonly PostkwantumSubdomeinDef[] = Object.freeze([
  { id: 'apex', host: 'tarasevych.com', rol: ['Кореневий домен і точка входу', 'Hoofddomein en ingangspunt'] },
  { id: 'hub', host: 'hub.tarasevych.com', rol: ['Головний простір і дошка', 'Hoofdruimte en werkblad'] },
  { id: 'id', host: 'id.tarasevych.com', rol: ['Ідентичність, вхід, ключі доступу', 'Identiteit, aanmelden en passkeys'] },
  { id: 'mail', host: 'mail.tarasevych.com', rol: ['Поштовий клієнт і черги', 'E-mailclient en wachtrijen'] },
  { id: 'cloud', host: 'cloud.tarasevych.com', rol: ['Хмарне сховище файлів', 'Cloudopslag van bestanden'] },
  { id: 'ai', host: 'ai.tarasevych.com', rol: ['ШІ-простір і робочі потоки', 'AI-ruimte en werkstromen'] },
  { id: 'github', host: 'github.tarasevych.com', rol: ['Робочий простір GitHub', 'GitHub-werkruimte'] },
  { id: 'crm', host: 'crm.tarasevych.com', rol: ['Клієнти, угоди й рахунки', 'Klanten, overeenkomsten en facturen'] },
  { id: 'huis', host: 'huis.tarasevych.com', rol: ['Розумний дім та автоматизації', 'Slim wonen en automatisering'] },
  { id: 'api', host: 'api.tarasevych.com', rol: ['Платформа API і вебхуки', 'API-platform en webhooks'] },
  { id: 'admin', host: 'admin.tarasevych.com', rol: ['Адміністрування, діагностика, оновлення', 'Beheer, diagnostiek en updates'] },
  { id: 'mcp', host: 'mcp.tarasevych.com', rol: ['Шлюз ШІ-агентів (MCP і WSS)', 'Poort voor AI-agenten (MCP en WSS)'] },
  { id: 'dashboard', host: 'dashboard.tarasevych.com', rol: ['Панель розгортання та моніторингу', 'Uitrol- en bewakingspaneel'] },
]);

export interface PostkwantumKnooppuntDef {
  id: 'tls-rand' | 'cloudflare-tunnel' | 'ssh-en-ca' | 'vpn-netwerk' | 'handtekeningen-toegang' | 'gegevens-en-backups';
  naam: readonly [string, string];
  beschrijving: readonly [string, string];
}

export const POSTKWANTUM_KNOOPPUNTEN: readonly PostkwantumKnooppuntDef[] = Object.freeze([
  {
    id: 'tls-rand',
    naam: ['Сайти, TLS 1.3 та проксі-контур', 'Sites, TLS 1.3 en proxycontour'],
    beschrijving: [
      'Гібридний обмін ключами X25519MLKEM768, заборона TLS 1.2 та HTTP-заголовки захисту (HSTS, CSP, CORP).',
      'Hybride sleuteluitwisseling X25519MLKEM768, blokkade van TLS 1.2 en HTTP-beveiligingskoppen (HSTS, CSP, CORP).',
    ],
  },
  {
    id: 'cloudflare-tunnel',
    naam: ['Тунель Cloudflare (origin ↔ edge)', 'Cloudflare-tunnel (origin ↔ edge)'],
    beschrijving: [
      'Примусовий прапорець --post-quantum / post-quantum: true для захисту тунелю від відкату до класичного обміну.',
      'Verplichte vlag --post-quantum / post-quantum: true om stille terugval naar klassieke uitwisseling te voorkomen.',
    ],
  },
  {
    id: 'ssh-en-ca',
    naam: ['SSH-сервер OpenSSH 10.2 та SSH-CA', 'SSH-server OpenSSH 10.2 en SSH-CA'],
    beschrijving: [
      'Перевірка KEXINIT (mlkem768x25519-sha256, sntrup761x25519-sha512), AEAD-шифрів і сертифікатів SSH-CA з passkey.',
      'Controle van KEXINIT (mlkem768x25519-sha256, sntrup761x25519-sha512), AEAD-versleuteling en SSH-CA met passkey.',
    ],
  },
  {
    id: 'vpn-netwerk',
    naam: ['VPN, приватна мережа ВМ та брандмауер', 'VPN, privé-VM-netwerk en firewall'],
    beschrijving: [
      'Прив’язка застосунку до 127.0.0.1, довіра до cf-connecting-ip, ізоляція приватних мереж і профіль WireGuard + Rosenpass.',
      'App-binding op 127.0.0.1, cf-connecting-ip-grens, privénetwerkisolatie en profiel voor WireGuard + Rosenpass.',
    ],
  },
  {
    id: 'handtekeningen-toegang',
    naam: ['Цифрові підписи, ключі доступу та OIDC', 'Digitale handtekeningen, passkeys en OIDC'],
    beschrijving: [
      'Гібридні підписи Ed25519 + ML-DSA-65 (FIPS 204), готовність WebAuthn COSE ML-DSA (-48/-49/-50) і чинні чинники входу.',
      'Hybride handtekeningen Ed25519 + ML-DSA-65 (FIPS 204), WebAuthn COSE ML-DSA (-48/-49/-50) en actieve aanmeldfactoren.',
    ],
  },
  {
    id: 'gegevens-en-backups',
    naam: ['Дані, Сховище ключів та бекапи age-pq', 'Gegevens, Sleutelkluis en age-pq-back-ups'],
    beschrijving: [
      'Симетричний захист AES-256-GCM (256 біт), інкапсуляція ML-KEM-768 (FIPS 203), scrypt N=65536 та підтримка age1pq1… у бекапах.',
      'Symmetrische beveiliging AES-256-GCM (256-bit), ML-KEM-768-inkapseling (FIPS 203), scrypt N=65536 en age1pq1… in back-ups.',
    ],
  },
]);

export interface PostkwantumBeleid {
  profiel: PostkwantumProfiel;
  hybrideHandtekeningVerplicht: boolean;
  vereisPqBackups: boolean;
  waarschuwKlassiekeSleutels: boolean;
  automatischeAudit: boolean;
  auditIntervalUren: 6 | 12 | 24;
  exportHybrideOndertekenen: boolean;
  reden: string;
  bijgewerktOp: string;
}

export const STANDAARD_POSTKWANTUM_BELEID: PostkwantumBeleid = Object.freeze({
  profiel: 'hybride_aanbevolen',
  hybrideHandtekeningVerplicht: true,
  vereisPqBackups: false,
  waarschuwKlassiekeSleutels: true,
  automatischeAudit: true,
  auditIntervalUren: 12,
  exportHybrideOndertekenen: true,
  reden: '',
  bijgewerktOp: '',
});

export function valideerPostkwantumBeleid(raw: unknown, huidig: PostkwantumBeleid = STANDAARD_POSTKWANTUM_BELEID): { ok: true; beleid: PostkwantumBeleid } | { ok: false; fout: string } {
  if (!raw || typeof raw !== 'object') return { ok: false, fout: 'POSTKWANTUM_BELEID_ONGELDIG' };
  const o = raw as Record<string, unknown>;
  const profiel = o.profiel === undefined ? huidig.profiel : o.profiel;
  if (profiel !== 'waarneming' && profiel !== 'hybride_aanbevolen' && profiel !== 'streng_postkwantum') {
    return { ok: false, fout: 'POSTKWANTUM_PROFIEL_ONGELDIG' };
  }
  const intervalRaw = o.auditIntervalUren === undefined ? huidig.auditIntervalUren : Number(o.auditIntervalUren);
  if (intervalRaw !== 6 && intervalRaw !== 12 && intervalRaw !== 24) {
    return { ok: false, fout: 'POSTKWANTUM_INTERVAL_ONGELDIG' };
  }
  const boolOf = (v: unknown, def: boolean) => (v === undefined ? def : typeof v === 'boolean' ? v : null);
  const hSig = boolOf(o.hybrideHandtekeningVerplicht, huidig.hybrideHandtekeningVerplicht);
  const pqBak = boolOf(o.vereisPqBackups, huidig.vereisPqBackups);
  const wKlassiek = boolOf(o.waarschuwKlassiekeSleutels, huidig.waarschuwKlassiekeSleutels);
  const autoAudit = boolOf(o.automatischeAudit, huidig.automatischeAudit);
  const expSig = boolOf(o.exportHybrideOndertekenen, huidig.exportHybrideOndertekenen);
  if (hSig === null || pqBak === null || wKlassiek === null || autoAudit === null || expSig === null) {
    return { ok: false, fout: 'POSTKWANTUM_OPTIE_ONGELDIG' };
  }
  const reden = String(o.reden ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 300);
  return {
    ok: true,
    beleid: {
      profiel,
      hybrideHandtekeningVerplicht: hSig,
      vereisPqBackups: pqBak,
      waarschuwKlassiekeSleutels: wKlassiek,
      automatischeAudit: autoAudit,
      auditIntervalUren: intervalRaw,
      exportHybrideOndertekenen: expSig,
      reden,
      bijgewerktOp: new Date().toISOString(),
    },
  };
}

export interface SubdomeinAuditUitslag {
  id: string;
  host: string;
  rol: readonly [string, string];
  stand: PostkwantumStand;
  ms: number;
  dnsOk: boolean;
  tlsVersie: string;
  tls12Geweigerd: boolean;
  cipher: string;
  kemGroep: string;
  isPostkwantumKem: boolean;
  certDagen: number;
  certAlgoritme: string;
  httpStatus: number;
  koppenScore: number;
  koppenTotaal: number;
  ontbrekendeKoppen: string[];
  opmerkingenUk: string[];
  opmerkingenNl: string[];
}

export interface KnooppuntControlePunt {
  id: string;
  ok: boolean;
  uk: string;
  nl: string;
  detail?: string;
}

export interface KnooppuntAuditUitslag {
  id: PostkwantumKnooppuntDef['id'];
  naam: readonly [string, string];
  stand: PostkwantumStand;
  ms: number;
  algoritmeHuidig: string;
  algoritmeDoel: string;
  kwantumVeilig: boolean;
  controles: KnooppuntControlePunt[];
  aanbevelingUk: string;
  aanbevelingNl: string;
}

export interface PostkwantumSleutelPubliek {
  id: string;
  doel: 'knooppunt_attest' | 'account_capsule';
  label: string;
  algoritmeKem: string;
  algoritmeDsa: string;
  vingerafdrukSha256: string;
  x25519PubliekSpki: string;
  mlkem768PubliekSpki: string;
  ed25519PubliekSpki: string;
  mldsa65PubliekSpki: string;
  aangemaaktOp: string;
}

export interface PostkwantumCapsule {
  versie: 'pqc1';
  algoritme: 'x25519+ml-kem-768-hkdf-sha384+aes-256-gcm';
  sleutelId: string;
  vingerafdrukSha256: string;
  efemeerX25519PubSpki: string;
  mlkem768Cijfertekst: string;
  iv: string;
  cijfertekst: string;
  tag: string;
  aangemaaktOp: string;
}

export interface PostkwantumAttest {
  versie: 'pqa1';
  algoritme: 'ed25519+ml-dsa-65';
  sleutelVingerafdruk: string;
  ed25519PubliekSpki: string;
  mldsa65PubliekSpki: string;
  ed25519Handtekening: string;
  mldsa65Handtekening: string;
  ondertekendOp: string;
  lading: Record<string, unknown>;
}

export interface PostkwantumScoreSamenvatting {
  score: number;
  subdomeinenPqTls: number;
  subdomeinenTotaal: number;
  knooppuntenOk: number;
  knooppuntenTotaal: number;
  samenvattingUk: string;
  samenvattingNl: string;
}

/**
 * Чесний розрахунок готовності (KLIMOP-001 §43 п. 1: ніколи не називаємо систему «абсолютно невразливою»).
 */
export function berekenPostkwantumScore(
  subdomeinen: readonly SubdomeinAuditUitslag[],
  knooppunten: readonly KnooppuntAuditUitslag[],
): PostkwantumScoreSamenvatting {
  const subTotaal = subdomeinen.length;
  const knpTotaal = knooppunten.length;
  const subPq = subdomeinen.filter((s) => s.isPostkwantumKem && s.tls12Geweigerd).length;
  const subOk = subdomeinen.filter((s) => s.stand === 'ok').length;
  const subLetOp = subdomeinen.filter((s) => s.stand === 'let-op').length;
  const knpOk = knooppunten.filter((k) => k.stand === 'ok').length;
  const knpLetOp = knooppunten.filter((k) => k.stand === 'let-op').length;

  const subPunten = subTotaal > 0 ? (subOk + subLetOp * 0.55) / subTotaal : 0;
  const knpPunten = knpTotaal > 0 ? (knpOk + knpLetOp * 0.55) / knpTotaal : 0;
  const gewichtSub = subTotaal > 0 && knpTotaal > 0 ? 0.5 : subTotaal > 0 ? 1 : 0;
  const gewichtKnp = subTotaal > 0 && knpTotaal > 0 ? 0.5 : knpTotaal > 0 ? 1 : 0;
  const score = Math.max(0, Math.min(100, Math.round((subPunten * gewichtSub + knpPunten * gewichtKnp) * 100)));

  return {
    score,
    subdomeinenPqTls: subPq,
    subdomeinenTotaal: subTotaal,
    knooppuntenOk: knpOk,
    knooppuntenTotaal: knpTotaal,
    samenvattingUk: `Піддоменів із PQ-TLS: ${subPq}/${subTotaal}; захищених вузлів: ${knpOk}/${knpTotaal}. Поточна оцінка готовності: ${score}/100 (гібридний захист зменшує ризик «збережи зараз — розшифруй пізніше», але потребує оновлення класичних підписів).`,
    samenvattingNl: `Subdomeinen met PQ-TLS: ${subPq}/${subTotaal}; veilige knooppunten: ${knpOk}/${knpTotaal}. Huidige gereedheidsscore: ${score}/100 (hybride bescherming beperkt «nu bewaren, later ontsleutelen», maar klassieke handtekeningen vergen migratie).`,
  };
}

export interface VerhardingsProfiel {
  id: 'openssh-pqc' | 'cloudflared-pqc' | 'caddy-tls13-pqc' | 'wireguard-psk-rosenpass' | 'age-pq-backup';
  titel: readonly [string, string];
  bestandsnaam: string;
  doelPad: string;
  uitleg: readonly [string, string];
  inhoud: string;
}

export function genereerVerhardingsProfielen(domein = 'tarasevych.com'): readonly VerhardingsProfiel[] {
  const schoonDomein = /^[a-z0-9.-]{3,80}$/i.test(domein) ? domein : 'tarasevych.com';
  return Object.freeze([
    {
      id: 'openssh-pqc',
      titel: ['OpenSSH 10.2 · Гібридний KEX ML-KEM-768', 'OpenSSH 10.2 · Hybride KEX ML-KEM-768'],
      bestandsnaam: '20-mijn-ruimte-postkwantum.conf',
      doelPad: '/etc/ssh/sshd_config.d/20-mijn-ruimte-postkwantum.conf',
      uitleg: [
        'Вмикає пріоритет mlkem768x25519-sha256 і sntrup761x25519-sha512, лишає curve25519-sha256 для Windows OpenSSH 9.5 і прибирає слабкі криві NIST, aes-ctr та SHA-1.',
        'Geeft voorrang aan mlkem768x25519-sha256 en sntrup761x25519-sha512, behoudt curve25519-sha256 voor Windows OpenSSH 9.5 en verwijdert NIST-curves, aes-ctr en SHA-1.',
      ],
      inhoud: [
        '# /etc/ssh/sshd_config.d/20-mijn-ruimte-postkwantum.conf',
        'KexAlgorithms mlkem768x25519-sha256,sntrup761x25519-sha512,sntrup761x25519-sha512@openssh.com,curve25519-sha256,curve25519-sha256@libssh.org',
        'Ciphers chacha20-poly1305@openssh.com,aes256-gcm@openssh.com,aes128-gcm@openssh.com',
        'MACs hmac-sha2-512-etm@openssh.com,hmac-sha2-256-etm@openssh.com,umac-128-etm@openssh.com',
        'HostKeyAlgorithms ssh-ed25519-cert-v01@openssh.com,ssh-ed25519,rsa-sha2-512,rsa-sha2-256',
        'PubkeyAcceptedAlgorithms ssh-ed25519-cert-v01@openssh.com,ssh-ed25519,sk-ssh-ed25519@openssh.com,ecdsa-sha2-nistp256,sk-ecdsa-sha2-nistp256@openssh.com,rsa-sha2-512,rsa-sha2-256',
      ].join('\n'),
    },
    {
      id: 'cloudflared-pqc',
      titel: ['Cloudflare Tunnel · Примусовий PQC', 'Cloudflare Tunnel · Verplichte PQC'],
      bestandsnaam: 'cloudflared-postkwantum.yml',
      doelPad: '/etc/cloudflared/config.yml',
      uitleg: [
        'Параметр post-quantum: true та прапорець --post-quantum забороняють тихий відкат тунелю до класичного обміну ключами.',
        'post-quantum: true en --post-quantum voorkomen stille terugval van de tunnel naar klassieke sleuteluitwisseling.',
      ],
      inhoud: [
        `# Тунель Cloudflare для *.${schoonDomein} із примусовим постквантовим режимом`,
        'post-quantum: true',
        'protocol: quic',
        'no-autoupdate: true',
        'originRequest:',
        '  connectTimeout: 10s',
        '  keepAliveTimeout: 90s',
        '  noHappyEyeballs: true',
      ].join('\n'),
    },
    {
      id: 'caddy-tls13-pqc',
      titel: ['Caddy · Суворий TLS 1.3 для проксі', 'Caddy · Strikt TLS 1.3 voor de proxy'],
      bestandsnaam: 'caddy-tls13-pqc.caddyfile',
      doelPad: '/etc/caddy/Caddyfile',
      uitleg: [
        'Прибирає TLS 1.2 у публічному режимі Caddy та залишає лише TLS 1.3 з AEAD-шифрами й заголовками безпеки.',
        'Schakelt TLS 1.2 uit in publieke Caddy-modus en behoudt alleen TLS 1.3 met AEAD en beveiligingskoppen.',
      ],
      inhoud: [
        `https://*.${schoonDomein}, https://${schoonDomein} {`,
        '  tls {',
        '    protocols tls1.3 tls1.3',
        '    curves x25519 secp384r1',
        '  }',
        '  header {',
        '    Strict-Transport-Security "max-age=31536000; includeSubDomains"',
        '    X-Content-Type-Options "nosniff"',
        '    X-Frame-Options "DENY"',
        '  }',
        '  reverse_proxy 127.0.0.1:8080',
        '}',
      ].join('\n'),
    },
    {
      id: 'wireguard-psk-rosenpass',
      titel: ['VPN · WireGuard + Rosenpass (ML-KEM)', 'VPN · WireGuard + Rosenpass (ML-KEM)'],
      bestandsnaam: 'wireguard-rosenpass.conf',
      doelPad: '/etc/wireguard/wg-mijn-ruimte.conf',
      uitleg: [
        'Захист VPN від квантового запису: WireGuard з обов’язковим 256-бітним PresharedKey, що оновлюється демоном Rosenpass (Classic McEliece + Kyber/ML-KEM).',
        'VPN-bescherming tegen kwantumafluisteren: WireGuard met een verplichte 256-bits PresharedKey die continu door Rosenpass wordt ververst.',
      ],
      inhoud: [
        '# Постквантовий VPN-контур WireGuard + Rosenpass',
        '[Interface]',
        'Address = 10.78.0.1/24',
        'ListenPort = 51820',
        'PrivateKey = <WG_PRIVATE_KEY>',
        '',
        '[Peer]',
        'PublicKey = <PEER_PUBLIC_KEY>',
        '# PresharedKey періодично ротує служба rosenpass (кожні ~2 хв)',
        'PresharedKey = <ROSENPASS_256BIT_PSK>',
        'AllowedIPs = 10.78.0.2/32',
        'PersistentKeepalive = 25',
      ].join('\n'),
    },
    {
      id: 'age-pq-backup',
      titel: ['Резервні копії · age 1.3+ гібридний ключ', 'Back-ups · age 1.3+ hybride sleutel'],
      bestandsnaam: 'backup-ontvanger-pq.txt',
      doelPad: '/etc/mijn-ruimte/backup-ontvanger.age.pub',
      uitleg: [
        'Генерує гібридний постквантовий ключ X25519 + ML-KEM-768 (age1pq1…) для нічного шифрування БД та файлів через backup-maken.sh.',
        'Genereert een hybride postkwantumsleutel X25519 + ML-KEM-768 (age1pq1…) voor de nachtelijke versleuteling van database en bestanden.',
      ],
      inhoud: [
        '# На офлайн-ПК власника (age >= 1.3.0):',
        'age-keygen -pq -o herstelsleutel-pq-age.txt',
        '# Скопіюйте ТІЛЬКИ рядок "# public key: age1pq1..." у /etc/mijn-ruimte/backup-ontvanger.age.pub',
        '# Приватний ключ AGE-SECRET-KEY-PQ-... зберігається лише офлайн поза сервером!',
      ].join('\n'),
    },
  ]);
}
