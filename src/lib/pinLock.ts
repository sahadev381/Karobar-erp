const PIN_SALT = 'ledgersheet_pin_v1_salt';

export async function hashRolePin(pin: string): Promise<string> {
  const clean = pin.replace(/\D/g, '').slice(0, 4);
  if (clean.length !== 4) return '';
  const input = `${PIN_SALT}:${clean}`;
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const buf = new TextEncoder().encode(input);
      const digest = await crypto.subtle.digest('SHA-256', buf);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback hash for non-secure contexts
  }
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv_${(h >>> 0).toString(16).padStart(8, '0')}`;
}

export async function verifyRolePin(pin: string, expectedHash?: string): Promise<boolean> {
  if (!expectedHash) return true;
  const computed = await hashRolePin(pin);
  return computed === expectedHash;
}
