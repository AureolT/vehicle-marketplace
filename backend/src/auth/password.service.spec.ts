import { PasswordService } from './password.service.js';

describe('PasswordService', () => {
  const passwords = new PasswordService();

  it('hache avec argon2id et des paramètres au moins égaux aux recommandations OWASP', async () => {
    const passwordHash = await passwords.hash('MonVoyage2026!');
    expect(passwordHash).toMatch(/^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=\d+\$/);
    const [, memory, iterations] = passwordHash.match(/m=(\d+),t=(\d+)/) ?? [];
    expect(Number(memory)).toBeGreaterThanOrEqual(19456);
    expect(Number(iterations)).toBeGreaterThanOrEqual(2);
  });

  it('vérifie le bon mot de passe et refuse un mauvais', async () => {
    const passwordHash = await passwords.hash('MonVoyage2026!');
    await expect(passwords.verify(passwordHash, 'MonVoyage2026!')).resolves.toBe(true);
    await expect(passwords.verify(passwordHash, 'monvoyage2026!')).resolves.toBe(false);
  });

  it('renvoie toujours faux pour un compte inexistant', async () => {
    await expect(passwords.verifyAgainstDummy('dohoun-timing-equalizer')).resolves.toBe(false);
  });
});
