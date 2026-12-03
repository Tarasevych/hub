// KOPPELAARS-001 (03.12.2026): leest de vlag koppelaar-antigravity-v2 uit het 15-secondengeheugen van de vlaggentabel
// (backend/vlaggen-geheugen.ts). Bewust NIET via backend/vlaggen.ts: die module mag door geen autorisatiemodule worden
// geïmporteerd (tests/eenheid/vlaggen.test.ts). Hier telt alleen «voor iedereen aan»; elke fout of ontbrekende rij = UIT.
import { leesGecacheteVlagRij } from './vlaggen-geheugen';
import { VLAG_ANTIGRAVITY_V2, vlagRijVoorIedereen } from '../shared/connector-v2/nieuwe-koppelaars';

export async function antigravityTerugkeerAan(): Promise<boolean> {
  try { return vlagRijVoorIedereen(await leesGecacheteVlagRij(VLAG_ANTIGRAVITY_V2)); } catch { return false; }
}
