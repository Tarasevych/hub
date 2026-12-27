/* SEC-002 (aanv-ronde1-02): адреса — з ОСТАННІХ кутових дужок наприкінці (як у shared/mail-afzenders adresVan). Раніше перемагали перші «<…>»
   з відображуваного імені нападника («"Baas <baas@x>" <aanvaller@y>»): лист отримував фото, колір, контекст і дозвіл на зображення справжнього контакту. */
const ADRES = /^[^\s@<>"(),;:]{1,64}@[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,62}[\p{L}\p{N}])?(?:\.[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,62}[\p{L}\p{N}])?)+$/u;
export const normalizeMailAddress = (value: string): string => {
  const ruw = String(value || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 1500);
  const m = /^(.*?)\s*<([^<>]+)>\s*$/.exec(ruw);
  const adres = String(m ? m[2] : (/^\S+@\S+$/.test(ruw) ? ruw : '')).trim().replace(/^<|>$/g, '').toLowerCase();
  return adres.length <= 254 && ADRES.test(adres) ? adres : '';
};
