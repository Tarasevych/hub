// Стан ключів шифрування сховища та зовнішніх інтеграцій (R1): тільки метадані, без жодних байтів ключів.
// Puur (geen node:* imports): gedeeld tussen backend/kluis-sleutel-status.ts en src/kluis/KluisSleutelStatus.tsx.

export type SleutelStatusMode = 'active' | 'fallback' | 'missing';
export type SleutelStatusAlgoritme = 'AES-256-GCM' | 'DEK-X25519' | 'ENV';

export type SleutelStatusItem = {
  envName: string;
  label: readonly [uk: string, nl: string];
  mode: SleutelStatusMode;
  fallbackTarget?: string;
  algorithm: SleutelStatusAlgoritme;
  affectsPurposes: string[];
  helpText: readonly [uk: string, nl: string];
};

export type SleutelStatusAntwoord = {
  ok: true;
  keys: SleutelStatusItem[];
  sleutelkluis: { staat: 'open' | 'dicht' | 'uit' };
};
