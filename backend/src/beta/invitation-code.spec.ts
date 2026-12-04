import { describe, expect, it } from 'vitest';
import {
  formatInvitationCode,
  generateInvitationCode,
  hashInvitationCode,
  normalizeInvitationCode,
} from './invitation-code.js';

describe('codes d’invitation', () => {
  it('tire des codes de 8 caractères lisibles, tous différents', () => {
    const codes = new Set<string>();
    for (let index = 0; index < 200; index++) {
      const { code, normalized } = generateInvitationCode();
      expect(code).toMatch(/^DHN-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
      expect(normalizeInvitationCode(code)).toBe(normalized);
      codes.add(normalized);
    }
    expect(codes.size).toBe(200);
  });

  it('accepte une saisie approximative du même code', () => {
    const normalized = '7K4Q2MXA';
    expect(formatInvitationCode(normalized)).toBe('DHN-7K4Q-2MXA');
    for (const typed of ['DHN-7K4Q-2MXA', 'dhn 7k4q 2mxa', '7k4q-2mxa', ' 7K4Q2MXA ']) {
      expect(normalizeInvitationCode(typed)).toBe(normalized);
    }
    expect(normalizeInvitationCode('DHN-0OIL-1234')).toBe('00111234');
  });

  it('refuse ce qui ne peut pas être un code', () => {
    for (const typed of ['', 'DHN', 'DHN-7K4Q-2MX', 'DHN-7K4Q-2MXAB', 'DHN-7K4Q-2MXU']) {
      expect(normalizeInvitationCode(typed)).toBeNull();
    }
  });

  it('ne garde qu’une empreinte qui dépend du secret du serveur', () => {
    const first = hashInvitationCode('secret-a', '7K4Q2MXA');
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(hashInvitationCode('secret-a', '7K4Q2MXA')).toBe(first);
    expect(hashInvitationCode('secret-b', '7K4Q2MXA')).not.toBe(first);
  });
});
