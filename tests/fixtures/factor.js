import { TOTP, Secret } from 'otpauth';

export function codeAt(seed, timestamp) {
  return new TOTP({ secret: Secret.fromBase32(seed), algorithm: 'SHA256' }).generate({ timestamp });
}

export async function enroll(api, current, now) {
  const setup = await api('factor', { action: 'setup', current });
  const { ticket, seed } = setup;
  const response = await api('factor', { action: 'enable', ticket, proof: codeAt(seed, now) });
  return { ...response, seed };
}
