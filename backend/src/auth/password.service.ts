import { Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';

@Injectable()
export class PasswordService {
  private dummyHash?: Promise<string>;

  hash(password: string): Promise<string> {
    return hash(password);
  }

  verify(passwordHash: string, password: string): Promise<boolean> {
    return verify(passwordHash, password);
  }

  // Coût identique quand le compte n'existe pas : le temps de réponse ne révèle pas les numéros inscrits.
  async verifyAgainstDummy(password: string): Promise<false> {
    this.dummyHash ??= this.hash('dohoun-timing-equalizer');
    await verify(await this.dummyHash, password);
    return false;
  }
}
