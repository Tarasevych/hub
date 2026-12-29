import { detectMailSecurityContentType } from '../mail-beveiliging-inhoud';
import { detectMailThreatContentType } from '../mail-dreiging-inhoud';
import { detectMailNetworkContentType } from '../mail-netwerk-inhoud';
import { detectMailDevOpsContentType } from '../mail-devops-inhoud';
import { detectMailFinanceContentType } from '../mail-financien-inhoud';
import { detectMailLogisticsContentType } from '../mail-logistiek-inhoud';
import { detectMailGovernmentContentType } from '../mail-overheid-inhoud';
import { detectMailMessageContentType } from '../mail-bericht-inhoud';
import { detectMailPersonalDataContentType } from '../mail-persoonsgegevens-inhoud';
import { detectMailFontContentType } from '../mail-lettertype-inhoud';
import { detectMailArchiveContentType } from '../mail-archief-inhoud';
import { detectMailMusicContentType } from '../mail-muziek-inhoud';
import { detectMailScientificContentType } from '../mail-wetenschappelijk-inhoud';
import { detectMailLinguisticsContentType } from '../mail-taalkunde-inhoud';
import { detectMailVttRpgContentType } from '../mail-vtt-rpg-inhoud';
import { detectMailMlContentType } from '../mail-ml-inhoud';
import { detectMailGameDevContentType } from '../mail-spelontwikkeling-inhoud';
import { detectMailBioinformaticsContentType } from '../mail-bioinformatica-inhoud';
import { detectMailMedicalContentType } from '../mail-medisch-inhoud';
import { detectMailPrepressContentType } from '../mail-drukvoorbereiding-inhoud';
import { detectMailEngineeringContentType } from '../mail-techniek-inhoud';
import { detectMailDatabaseContentType } from '../mail-database-inhoud';

export async function detecteerMailBijlageInhoudType(previewBlob: Blob, filename: string): Promise<string> {
  const detectors: ReadonlyArray<(blob: Blob, name: string) => Promise<string>> = [
    detectMailSecurityContentType,
    detectMailThreatContentType,
    detectMailNetworkContentType,
    detectMailMessageContentType,
    detectMailBioinformaticsContentType,
    detectMailPersonalDataContentType,
    detectMailFontContentType,
    detectMailMedicalContentType,
    detectMailEngineeringContentType,
    detectMailFinanceContentType,
    detectMailLogisticsContentType,
    detectMailGovernmentContentType,
    detectMailScientificContentType,
    detectMailMusicContentType,
    detectMailLinguisticsContentType,
    detectMailVttRpgContentType,
    detectMailMlContentType,
    detectMailGameDevContentType,
    detectMailPrepressContentType,
    detectMailDevOpsContentType,
    detectMailDatabaseContentType,
    detectMailArchiveContentType,
  ];
  for (const detect of detectors) {
    const gevonden = await detect(previewBlob, filename);
    if (gevonden) return gevonden;
  }
  return '';
}
