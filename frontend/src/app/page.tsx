const engagements = [
  {
    title: 'Identités vérifiées',
    text: 'Chaque propriétaire et chaque locataire fait vérifier sa pièce d’identité.',
  },
  {
    title: 'Véhicules contrôlés',
    text: 'Carte grise, assurance et visite technique sont vérifiées avant publication.',
  },
  {
    title: 'Paiement sécurisé',
    text: 'Mobile Money ou carte : les fonds sont bloqués, puis reversés au propriétaire après la location.',
  },
];

export default function HomePage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-10 px-5 py-12 sm:px-8 sm:py-20">
      <section className="flex flex-col gap-4">
        <p className="w-fit rounded-full border border-current/15 px-3 py-1 text-sm opacity-80">
          Bientôt disponible
        </p>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">
          Louez un véhicule en toute confiance au Bénin
        </h1>
        <p className="text-lg opacity-80">
          Avec ou sans chauffeur, auprès de particuliers et d’agences vérifiés.
        </p>
      </section>

      <section aria-labelledby="engagements" className="flex flex-col gap-4">
        <h2 id="engagements" className="text-xl font-semibold">
          Nos engagements
        </h2>
        <ul className="grid gap-4 sm:grid-cols-3">
          {engagements.map(({ title, text }) => (
            <li key={title} className="rounded-2xl border border-current/10 p-5">
              <h3 className="font-medium">{title}</h3>
              <p className="mt-2 text-sm opacity-80">{text}</p>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
