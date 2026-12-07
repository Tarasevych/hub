# Тимчасові покадрові записи екрана аудиту швидкодії (RELEASE-001 · До / Після)

Ця гілка-артефакт (\rtefact/release-001-20261207\) містить сирі покадрові записи Chrome CDP \Page.startScreencast\ та телеметрію живого аудиту продуктивності й накладання шарів інтерфейсу для випуску \RELEASE-001\.

Архіви винесено в окрему гілку-артефакт, щоб основний пакет встановлення \mijn-ruimte-<versie>.tar.gz\ залишався нижче порогу GitHub 100 МіБ, водночас зберігаючи 100% тимчасових файлів і доказів на GitHub.

## Що є що в цій гілці

| Файл | Опис | Розмір | SHA-256 |
| --- | --- | --- | --- |
| \screencasts-voor-afde75b8.tar.gz\ | Сирі кадри \clips-voor/\ (база ДО оптимізації @ \fde75b8\, 16 сценаріїв) | 43 500 606 Б | \e3fc66c315e58f4641b171946c80e805badad35b31a7826f0a28f6e5bc92c8f0\ |
| \screencasts-na-release001.tar.gz\ | Сирі кадри \clips/\ (ПІСЛЯ 12-пунктної оптимізації @ \RELEASE-001\, 17 сценаріїв) | 32 824 948 Б | \716e149181cb79c1f524fab322a23533e567407dbf7a56fe7f4719d20afe7b76\ |
| \udit-data-voor.json\ | Повна мережева, таймінгова й шарова телеметрія ДО (6 020 HTTP-запитів, 47 OFREP, 38 помилок) | 251 630 Б | див. \TIJDELIJKE-BESTANDEN-MANIFEST.json\ |
| \udit-data-na.json\ | Повна телеметрія ПІСЛЯ (3 175 HTTP-запитів \-47,3%\, 0 OFREP, 0 \POST /api/flags\, 0 помилок) | 261 202 Б | див. \TIJDELIJKE-BESTANDEN-MANIFEST.json\ |
| \eslissingen-eigenaar.uk.md\ / \.json\ | Затверджені рішення власника по всіх 12 пунктах карти аудиту | 24 КБ / 41 КБ | — |

## Як розпакувати й перевірити

\\\ash
sha256sum -c screencasts-voor-afde75b8.tar.gz.sha256 screencasts-na-release001.tar.gz.sha256
tar -xzf screencasts-voor-afde75b8.tar.gz
tar -xzf screencasts-na-release001.tar.gz
\\\

Повний путівник випуску «Що є що», ключові пари скриншотів (\rames-voor/\ ↔ \rames-na/\), скрипти аудиту (\harnas/\) та фінальне досьє \TRACE-001\ містяться в основній гілці \eature/release-001-20261207-021000\ у каталозі \docs/bewijs/release-001/\ (\OVERZICHT-RELEASE-001.uk.md\).
