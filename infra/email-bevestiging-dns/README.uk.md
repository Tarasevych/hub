# Поштовий піддомен `bevestiging.id.tarasevych.com` (ADR-001 §3.2)

Цей каталог містить декларативну специфікацію записів DNS та чеклист реєстрації `AMP4EMAIL`-відправника для системних листів безпеки «Мій простір».
**Зміни на живому DNS виконуються виключно після підтвердження власника.**

## Обов'язкові параметри
- **Адреса відправника (`From` / `Return-Path`):** `geen-antwoord@bevestiging.id.tarasevych.com`
- **Відображуване ім'я (`EMAIL_AFZENDER_NAAM`):** «Мій простір» (`uk`) / `Mijn Ruimte` (`nl`), до 64 символів, кодування `RFC 2047`.
- **Канонічний хост сторінок підтвердження:** `https://id.tarasevych.com`
- **Політика `DMARC`:** `v=DMARC1; p=reject; adkim=s; aspf=s; pct=100; rua=mailto:dmarc@tarasevych.com`

## Реєстрація `AMP4EMAIL`-відправника в Google
1. Переконатися, що `SPF`, `DKIM` (`mr202612._domainkey.bevestiging.id.tarasevych.com`) і `DMARC p=reject` проходять перевірку.
2. Перевірити, що кореневий домен `https://tarasevych.com` доступний публічно.
3. Надіслати виробничий тричастинний лист (`text/plain` → `text/x-amp-html` → `text/html`) з адреси `geen-antwoord@bevestiging.id.tarasevych.com` для перевірки Google AMP for Email.
4. Поки схвалення Google очікується, усі поштові клієнти автоматично показують основний `text/html` шар із безпечним `GET /email-actie` + `POST /api/email-actie/verbruik`.
