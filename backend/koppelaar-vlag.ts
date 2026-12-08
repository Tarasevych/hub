// KOPPELAARS-001 (03.12.2026): leest de vlag koppelaar-antigravity-v2 uit het 15-secondengeheugen van de vlaggentabel
// (backend/vlaggen-geheugen.ts). Bewust NIET via backend/vlaggen.ts: die module mag door geen autorisatiemodule worden
// geïmporteerd (tests/eenheid/vlaggen.test.ts). Hier telt alleen «voor iedereen aan»; elke fout of ontbrekende rij = UIT.
import { leesGecacheteVlagRij } from './vlaggen-geheugen';
import { VLAG_ANTIGRAVITY_V2, VLAG_ZCODE, vlagRijVoorIedereen } from '../shared/connector-v2/nieuwe-koppelaars';
import { VLAG_CURSOR } from '../shared/connector-v2/koppelaar-cursor';

export async function antigravityTerugkeerAan(): Promise<boolean> {
  try { return vlagRijVoorIedereen(await leesGecacheteVlagRij(VLAG_ANTIGRAVITY_V2)); } catch { return false; }
}

/**
 * Vlag koppelaar-zcode-v1: is het adres /zcode open? Hier telt de hoofdschakelaar («aan»), zoals bij de andere routevlaggen
 * (telegram-aanmelden, apparaat-bevestiging). Welke gebruiker het in de lijsten ziet, beslist de pagina zelf met dezelfde vlag
 * (src/functievlag-lezen.ts). Elke fout of ontbrekende rij = UIT, en dan antwoordt /zcode met 404 en uitleg.
 */
export async function zcodeKoppelaarAan(): Promise<boolean> {
  try { return (await leesGecacheteVlagRij(VLAG_ZCODE))?.aan === true; } catch { return false; }
}

/**
 * KOPPELAAR-CURSOR-001 (03.12.2026): vlag koppelaar-cursor-v1 (hoofdschakelaar «aan», zoals koppelaar-zcode-v1). Aan = voor de agent
 * cursor alleen de twee gedocumenteerde terugkeeradressen (exact) én een aan cursor gebonden tvh_-sleutel op /cursor. Elke fout of
 * ontbrekende rij = UIT, en dan blijft /cursor precies zoals in de vorige uitgave (OAuth zoals voorheen, geen gebonden sleutel).
 */
export async function cursorKoppelaarAan(): Promise<boolean> {
  try { return (await leesGecacheteVlagRij(VLAG_CURSOR))?.aan === true; } catch { return false; }
}
