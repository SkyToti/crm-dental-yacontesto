/**
 * El código de la app del celular (TOTP, RFC 6238): HMAC-SHA1 sobre los pasos de 30 s desde 1970, 6 dígitos. Lo
 * escriben la prueba de punta a punta (lo que una persona leería en su Google Authenticator) y, desde 1.5, la función
 * de Vercel que entra como la recepcionista de WhatsApp. Solo en el servidor y en las pruebas: usa node:crypto, la app
 * no lo importa. Lo comprueban los vectores del RFC (totp.test.ts).
 */
import { createHmac } from "node:crypto";

const ALFABETO = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** La clave en base32 (RFC 4648), como la da Supabase Auth al inscribir el factor */
export function base32(texto: string): Buffer {
  let bits = 0;
  let valor = 0;
  const bytes: number[] = [];
  for (const c of texto.replace(/[\s=]/g, "").toUpperCase()) {
    const i = ALFABETO.indexOf(c);
    if (i < 0) throw new Error(`base32: «${c}» no es un carácter válido`);
    valor = (valor << 5) | i;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((valor >>> bits) & 0xff);
      valor &= (1 << bits) - 1;
    }
  }
  return Buffer.from(bytes);
}

/** El código para ese instante (ms desde 1970) */
export function totp(clave: string, instante = Date.now(), digitos = 6, paso = 30): string {
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(Math.floor(instante / 1000 / paso)));
  const h = createHmac("sha1", base32(clave)).update(contador).digest();
  const o = h[h.length - 1]! & 0x0f;
  const n = ((h[o]! & 0x7f) << 24) | (h[o + 1]! << 16) | (h[o + 2]! << 8) | h[o + 3]!;
  return String(n % 10 ** digitos).padStart(digitos, "0");
}

/** El paso de 30 s de un instante: dos códigos del mismo paso son el mismo código */
export const pasoDe = (instante = Date.now(), paso = 30) => Math.floor(instante / 1000 / paso);
