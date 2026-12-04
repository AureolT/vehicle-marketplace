import Link from 'next/link';

export const LEGAL_LINKS = [
  { href: '/aide', label: 'Aide' },
  { href: '/conditions', label: 'Conditions d’utilisation' },
  { href: '/confidentialite', label: 'Confidentialité' },
  { href: '/mentions-legales', label: 'Mentions légales' },
] as const;

export function LegalLinks() {
  return (
    <ul className="flex flex-wrap gap-x-6 gap-y-2 text-small text-secondary">
      {LEGAL_LINKS.map(({ href, label }) => (
        <li key={href}>
          <Link href={href} className="hover:text-brand hover:underline">
            {label}
          </Link>
        </li>
      ))}
    </ul>
  );
}
