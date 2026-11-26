export function VerifiedBadge({ verified }: { verified: boolean }) {
  return verified ? (
    <span className="rounded-sm bg-success-subtle px-2 py-0.5 text-caption text-success">
      Vérifié
    </span>
  ) : (
    <span className="rounded-sm bg-subtle px-2 py-0.5 text-caption text-secondary">
      Non vérifié
    </span>
  );
}
