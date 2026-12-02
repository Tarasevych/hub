/** Перевірений серверний контракт перехідника зовнішнього постачальника хмари. Сама наявність значка чи налаштування ніколи не означає готовності служби. */
import type { CloudAanbieder, CloudBestandRef, CloudMogelijkhedenAntwoord, CloudRuimte } from './cloud-integratie-contract';
export type CloudAanbiederContext = {ownerUserId:string; ruimte:CloudRuimte};
export type CloudProviderAdapter = {
  provider:CloudAanbieder;
  inspectFile(ctx:CloudAanbiederContext, ref:CloudBestandRef):Promise<CloudMogelijkhedenAntwoord>;
};
export class CloudAdapterNietBeschikbaar extends Error {
  readonly code:string;
  constructor(code:string){super(code);this.code=code;this.name='CloudAdapterNietBeschikbaar';}
}
/** Реєстр працює лише на сервері: клієнт не отримує маркерів доступу, внутрішніх адрес постачальника чи недовірених ознак можливостей. */
export class CloudProviderRegister {
  private readonly adapters=new Map<CloudAanbieder,CloudProviderAdapter>();
  register(adapter:CloudProviderAdapter) {
    if(this.adapters.has(adapter.provider))throw new CloudAdapterNietBeschikbaar('CLOUD_PROVIDER_DUPLICATE');
    this.adapters.set(adapter.provider,adapter);
    return this;
  }
  implemented(provider:CloudAanbieder){return this.adapters.has(provider);}
  async inspect(ctx:CloudAanbiederContext,ref:CloudBestandRef){
    if(ref.ruimte!==ctx.ruimte)throw new CloudAdapterNietBeschikbaar('CLOUD_SPACE_MISMATCH');
    const adapter=this.adapters.get(ref.aanbieder);
    if(!adapter)throw new CloudAdapterNietBeschikbaar('CLOUD_PROVIDER_NOT_IMPLEMENTED');
    // Перехідник самостійно перевіряє чинні дозволи облікового запису та права доступу до ресурсу під час кожного виклику.
    return adapter.inspectFile(ctx,ref);
  }
}
