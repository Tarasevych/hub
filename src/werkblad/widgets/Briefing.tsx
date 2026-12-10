// PROACTIEF-003 — widget «Ранковий брифінг» op het werkblad. Toont de BriefingKaart van de assistent; die verbergt zichzelf als de
// hoofdvlag of de briefingvlag uit staat, de wizard niet klaar is of de regel uit staat (dan zegt de tegel eerlijk waarom).
import BriefingKaart from '../../proactief/BriefingKaart';
import type { WidgetProps } from '../soorten';

export default function Briefing(p: WidgetProps) {
  return <BriefingKaart lang={p.lang} />;
}
