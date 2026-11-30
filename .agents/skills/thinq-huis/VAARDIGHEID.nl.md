# ThinQ voor huis.tarasevych.com

Lees eerst `SKILL.md` (Oekraïens, canoniek) en `docs/thinq/ПРОДОВЖЕННЯ.uk.md`.

Twee vlakken, allebei verplicht:

- Persoonlijke ThinQ API: PAT, land, client-id, `https://api-<regio>.lgthinq.com`. België → `eic`.
- ThinQ Business API: alleen met een partnergateway van LG. Leeg adres = uit, geen verzonnen HVAC.

Eerlijkheid van Huis vNext blijft gelden: geen toestand zonder meting, token nooit loggen, schrijven alleen na aparte toestemming, geen merge naar `voornaamst` zonder de eigenaar.

Volgende agent: kaarten uit `shared/thinq-model.ts` in `INTEGRATIE_CATALOGUS` plakken en `thinqOntdekken` aan de integratiewizard hangen, met dezelfde versleuteling als het Home Assistant-token.
