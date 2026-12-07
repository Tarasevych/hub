# Tijdelijke screencast-opnamen van de snelheids- en lagenaudit (RELEASE-001 · Voor / Na)

Deze artefact-tak (\rtefact/release-001-20261207\) bevat de ruwe Chrome CDP \Page.startScreencast\-beeldreeksen en de volledige live-telemetrie van de snelheids- en interface-lagenaudit voor release \RELEASE-001\.

De ruwe archieven staan op deze afzonderlijke tak zodat het installatiepakket \mijn-ruimte-<versie>.tar.gz\ ruim onder de GitHub-grens van 100 MiB blijft terwijl 100% van alle tijdelijke bestanden en bewijzen op GitHub bewaard blijven.

## Overzicht van de bestanden

| Bestand | Beschrijving | Grootte | SHA-256 |
| --- | --- | --- | --- |
| \screencasts-voor-afde75b8.tar.gz\ | Ruwe frames \clips-voor/\ (VOOR optimalisatie @ \fde75b8\, 16 scenario's) | 43.500.606 B | \e3fc66c315e58f4641b171946c80e805badad35b31a7826f0a28f6e5bc92c8f0\ |
| \screencasts-na-release001.tar.gz\ | Ruwe frames \clips/\ (NA 12-puntsoptimalisatie @ \RELEASE-001\, 17 scenario's) | 32.824.948 B | \716e149181cb79c1f524fab322a23533e567407dbf7a56fe7f4719d20afe7b76\ |
| \udit-data-voor.json\ | Volledige netwerk-, timing- en lagentelemetrie VOOR (6.020 HTTP-aanroepen, 47 OFREP, 38 fouten) | 251.630 B | zie \TIJDELIJKE-BESTANDEN-MANIFEST.json\ |
| \udit-data-na.json\ | Volledige telemetrie NA (3.175 HTTP-aanroepen \-47,3%\, 0 OFREP, 0 \POST /api/flags\, 0 fouten) | 261.202 B | zie \TIJDELIJKE-BESTANDEN-MANIFEST.json\ |
| \eslissingen-eigenaar.uk.md\ / \.json\ | Goedgekeurde eigenaarsbeslissingen op alle 12 auditpunten | 24 KB / 41 KB | — |

De volledige gids, schermafbeeldingen (\rames-voor/\ ↔ \rames-na/\), auditscripts (\harnas/\) en het \TRACE-001\-dossier staan op tak \eature/release-001-20261207-021000\ onder \docs/bewijs/release-001/OVERZICHT-RELEASE-001.nl.md\.
