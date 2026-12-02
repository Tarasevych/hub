import { CloudProviderRegister } from '../shared/cloud-aanbieder-register';
import { googleDriveLiveMogelijkheden } from './cloud-integratie-google';
/** Alleen-lezen metadatakoppeling in fase 1. Geen schijnadapters voor niet-ondersteunde diensten. */
export const cloudIntegratieRegister=new CloudProviderRegister().register({
  provider:'google-drive',
  inspectFile:(ctx,ref)=>googleDriveLiveMogelijkheden(ctx.ownerUserId,ctx.ruimte,ref.accountId,ref.bestandId)
});
