/** Каталог постачальників першої хвилі інтеграцій Хмари (M5 — наявність програмного інтерфейсу не означає живої готовності).
 * Можливості на рівні постачальника є лише верхньою межею: фактичні дії вимагають перевіреного дозволу облікового запису,
 * живих прав на конкретний файл, розгорнутого транспорту та дозволу простору користувача.
 * Ніколи не використовуйте цей опис сам собою для дозволу руйнівних операцій.
 */
export const FIRST_WAVE_PROVIDERS = [
 'google-drive','onedrive-personal','onedrive-business','sharepoint','dropbox','box',
 'nextcloud','s3','backblaze-b2','pcloud','github'
] as const;
export type WaveOneProvider = typeof FIRST_WAVE_PROVIDERS[number];
export type ProviderAuthType = 'canonical-google'|'oauth-pkce'|'oauth-code'|'github-app'|'nextcloud-login-flow'|'s3-iam'|'s3-b2-key';
export type FileOperation = 'list'|'read'|'upload'|'download'|'delete'|'move'|'share'|'versions'|'restore'|'search';
export type FeatureState = 'not-built'|'coded-unverified'|'staging-verified'|'live-verified';
export type ProviderBlueprint = Readonly<{
 id:WaveOneProvider; title:string; family:'drive'|'business'|'self-hosted'|'object'|'repository';
 authentication:ProviderAuthType; apiReference:string; constraints:readonly string[];
 nativeCapabilities:readonly FileOperation[];
 }>;
const D:readonly FileOperation[]=['list','read','upload','download','delete','move','share','versions','restore','search'];
const O:readonly FileOperation[]=['list','read','upload','download','delete','versions','restore','search'];
export const CLOUD_M5_BLUEPRINTS:readonly ProviderBlueprint[] = [
 {id:'google-drive',title:'Google Drive',family:'drive',authentication:'canonical-google',apiReference:'https://developers.google.com/workspace/drive/api/reference/rest/v3',nativeCapabilities:D,constraints:['Документи Google потребують експорту, а не прямого двійкового завантаження','Дозвіл Google для окремих файлів обмежує перелік видимих об’єктів']},
 {id:'onedrive-personal',title:'OneDrive Personal',family:'drive',authentication:'oauth-pkce',apiReference:'https://learn.microsoft.com/en-us/graph/api/resources/driveitem',nativeCapabilities:D,constraints:['Деякі операції запрошення недоступні для кореневих тек']},
 {id:'onedrive-business',title:'OneDrive for Business',family:'business',authentication:'oauth-pkce',apiReference:'https://learn.microsoft.com/en-us/graph/api/resources/driveitem',nativeCapabilities:D,constraints:['Правила організації та політика спільного доступу можуть відхилити дію']},
 {id:'sharepoint',title:'SharePoint',family:'business',authentication:'oauth-pkce',apiReference:'https://learn.microsoft.com/en-us/graph/api/resources/driveitem',nativeCapabilities:D,constraints:['Ідентифікатори диска та сайту визначаються виключно в межах підтвердженої організації']},
 {id:'dropbox',title:'Dropbox',family:'drive',authentication:'oauth-pkce',apiReference:'https://www.dropbox.com/developers/documentation/http/documentation',nativeCapabilities:D,constraints:['Права теки застосунку та повного доступу до Dropbox відрізняються','Командні ресурси потребують прив’язки до робочого простору команди']},
 {id:'box',title:'Box',family:'business',authentication:'oauth-code',apiReference:'https://developer.box.com/reference/',nativeCapabilities:D,constraints:['Діють корпоративні правила безпеки та обмеження доступу застосунків','Можливості спільних посилань і співпраці залежать від тарифного плану']},
 {id:'nextcloud',title:'Nextcloud',family:'self-hosted',authentication:'nextcloud-login-flow',apiReference:'https://docs.nextcloud.com/server/stable/developer_manual/client_apis/',nativeCapabilities:D,constraints:['Версія сервера та встановлені модулі визначають можливості WebDAV і спільного доступу','Обов’язкова перевірка мережевого вузла та захищеного з’єднання']},
 {id:'s3',title:'Amazon S3',family:'object',authentication:'s3-iam',apiReference:'https://docs.aws.amazon.com/AmazonS3/latest/API/Welcome.html',nativeCapabilities:O,constraints:['Об’єктне сховище не має справжніх тек і персональних запрошень користувачів','Версіонування об’єктів потребує увімкнення в налаштуваннях сховища']},
 {id:'backblaze-b2',title:'Backblaze B2',family:'object',authentication:'s3-b2-key',apiReference:'https://www.backblaze.com/apidocs/introduction-to-the-s3-compatible-api',nativeCapabilities:O,constraints:['Використовується ключ застосунку Backblaze, а не головний ключ облікового запису','Немає окремих списків доступу на об’єкт або ролей сторонньої хмари','Сумісна підмножина інтерфейсу B2 відрізняється від повного набору S3']},
 {id:'pcloud',title:'pCloud',family:'drive',authentication:'oauth-code',apiReference:'https://docs.pcloud.com/',nativeCapabilities:D,constraints:['Регіон облікового запису (ЄС або США) визначає кінцеву адресу служби','Спосіб підтвердження доступу відрізняється від оновлення маркерів Microsoft і Dropbox']},
 {id:'github',title:'GitHub repositories',family:'repository',authentication:'github-app',apiReference:'https://docs.github.com/en/rest/repos/contents',nativeCapabilities:['list','read','upload','download','delete','versions','search'],constraints:['Вміст сховища — це версіоновані вихідні файли, а не загальне файлове сховище','Створення фіксації змін відрізняється від прямого завантаження файла','Обов’язкова перевірка прав встановленого застосунку для приватних сховищ']}
] as const;
export type ProviderReadiness={provider:WaveOneProvider;driver:FeatureState;onboarding:FeatureState;permissions:FeatureState;transfer:FeatureState;sharing:FeatureState;recovery:FeatureState;passedContractTests:boolean;liveEvidence?:string};
export const NOT_READY:Omit<ProviderReadiness,'provider'>={driver:'not-built',onboarding:'not-built',permissions:'not-built',transfer:'not-built',sharing:'not-built',recovery:'not-built',passedContractTests:false};
const needed:readonly (keyof ProviderReadiness)[]=['driver','onboarding','permissions','transfer','recovery'];
export function resolveProviderReadiness(provider:WaveOneProvider, proofs:readonly ProviderReadiness[]){
 const info=CLOUD_M5_BLUEPRINTS.find(x=>x.id===provider);if(!info)throw Error('CLOUD_M5_UNKNOWN_PROVIDER');
 const rec=proofs.find(x=>x.provider===provider);
 const complete=!!rec&&rec.passedContractTests&&needed.every(k=>rec[k]==='live-verified')&&
  (info.nativeCapabilities.includes('share')?rec.sharing==='live-verified':true)&&!!rec.liveEvidence?.startsWith('ci://');
 return {id:provider,title:info.title,authentication:info.authentication,ready:complete,
  status:complete?'verified-live':'not-ready',missing:complete?[]:!rec?['NO_EVIDENCE']:['NOT_ALL_LIVE_GATES_PASSED'],
  supportedByProvider:[...info.nativeCapabilities],constraints:[...info.constraints]};
}
export function providerOperationDecision(provider:WaveOneProvider,operation:FileOperation,readiness:readonly ProviderReadiness[],grant:boolean,fileAcl:boolean){
 const providerInfo=CLOUD_M5_BLUEPRINTS.find(x=>x.id===provider);
 if(!providerInfo||!providerInfo.nativeCapabilities.includes(operation))return {allowed:false,reason:'PROVIDER_DOES_NOT_SUPPORT'};
 if(!resolveProviderReadiness(provider,readiness).ready)return {allowed:false,reason:'DRIVER_NOT_LIVE_VERIFIED'};
 if(!grant)return {allowed:false,reason:'ACCOUNT_GRANT_MISSING'};
 if(!fileAcl)return {allowed:false,reason:'FILE_PERMISSION_MISSING'};
 return {allowed:true,reason:'OK'};
}
