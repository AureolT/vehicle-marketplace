export abstract class SmsSender {
  abstract send(to: string, message: string): Promise<void>;
}

export function maskPhone(phone: string): string {
  return phone.length <= 6
    ? '***'
    : `${phone.slice(0, 4)}${'*'.repeat(phone.length - 6)}${phone.slice(-2)}`;
}
