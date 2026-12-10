declare module '*/scripts/age-versleutel.mjs' {
  export function decodeRecipient(text: string): Buffer;
  export function encrypt(plaintext: Buffer, recipient: Buffer): Buffer;
}
