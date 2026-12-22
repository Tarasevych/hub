// mdb-reader met de Node-shim ervoor (zie src/platform/node-tussenlaag.ts): de import-volgorde is de uitvoervolgorde — eerst de shim, dan de bibliotheek.
import './platform/node-tussenlaag';
export { default } from 'mdb-reader';
