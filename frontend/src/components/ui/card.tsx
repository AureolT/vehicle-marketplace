import { type ReactNode, useId } from 'react';

export function Card({
  id,
  title,
  description,
  children,
}: {
  id?: string;
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <section
      id={id}
      aria-labelledby={titleId}
      className="flex flex-col gap-4 rounded-lg border border-default bg-surface p-5"
    >
      <div className="flex flex-col gap-1">
        <h2 id={titleId} className="text-h3">
          {title}
        </h2>
        {description && <p className="text-small text-secondary">{description}</p>}
      </div>
      {children}
    </section>
  );
}
