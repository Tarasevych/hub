# Збирання випуску в GitHub Actions · Uitgave bouwen in GitHub Actions (B-032)

Гілка `bouw/<ID>-<час>` з файлом `bouw/UITGAVE-BOUW.json`:
`{"taak":"EXT096-001","auteur":"Tarasevych","platform":"Google Antigravity","tool":"Google Antigravity","manifest":"bouw/manifest.json","samenvattingUk":"…","samenvattingNl":"…","publiceer":true}`.
Потік `.github/workflows/uitgave-bouwen.yml` проганяє випробування, виконує `orch pakket` і `pakket-controleer`, публікує випуск (або лише артефакт, якщо `publiceer:false`). Нічого не встановлює.
