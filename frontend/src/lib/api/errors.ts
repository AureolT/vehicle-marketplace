export interface FormErrors {
  form?: string;
  fields: Record<string, string>;
}

const NETWORK_ERROR = 'Connexion impossible. Vérifiez votre réseau et réessayez.';

// L'API renvoie les erreurs de validation sous la forme « champ: message ».
export function toFormErrors(error: unknown, knownFields: readonly string[] = []): FormErrors {
  const message =
    error && typeof error === 'object' && 'message' in error
      ? (error as { message: unknown }).message
      : undefined;
  const messages = Array.isArray(message) ? message : typeof message === 'string' ? [message] : [];
  if (messages.length === 0) return { form: NETWORK_ERROR, fields: {} };

  const fields: Record<string, string> = {};
  const general: string[] = [];
  for (const entry of messages.map(String)) {
    const match = /^(\w+): (.+)$/.exec(entry);
    if (match && knownFields.includes(match[1] as string) && !fields[match[1] as string]) {
      fields[match[1] as string] = capitalize(match[2] as string);
    } else {
      general.push(entry);
    }
  }
  return { form: general.length ? general.map(capitalize).join(' ') : undefined, fields };
}

// Message d'une erreur de l'API à afficher tel quel (409, 403…), ou celui d'une coupure réseau.
export function apiMessage(error: unknown): string {
  return toFormErrors(error).form ?? NETWORK_ERROR;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function safeRedirect(target: string | null, fallback = '/compte'): string {
  return target && target.startsWith('/') && !target.startsWith('//') ? target : fallback;
}
