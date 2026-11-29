# Design — Dohoun

| Ressource | Lien |
|---|---|
| Identité visuelle et design system | [`design-system/IDENTITE.md`](design-system/IDENTITE.md) |
| Personas | [`personas/PERSONAS.md`](personas/PERSONAS.md) |
| Parcours principaux | [`personas/PARCOURS.md`](personas/PARCOURS.md) |
| Symbole (SVG) | [`assets/dohoun-mark.svg`](assets/dohoun-mark.svg) |
| Figma — Design System | https://www.figma.com/design/7vmkTyzpH3eiUnhssFhqu1 |
| FigJam — Personas & parcours | https://www.figma.com/board/9SZdYGzHCjPcDVQMBAO9aB |
| Aperçu des composants (développement) | http://localhost:3000/design-system |

## Source de vérité

- **Jetons** (couleurs, espacements, arrondis, typographie) : `frontend/src/app/globals.css`,
  avec les mêmes noms que les variables Figma (`color/bg/brand` ↔ `--color-bg-brand` ↔ `bg-brand`).
- **Composants** : `frontend/src/components/`. Toute évolution est reportée dans Figma.

## Figma

Fichier « Dohoun — Design System » : variables (45 primitives, 25 couleurs d'usage, 11 espacements,
5 arrondis), 11 styles de texte, planche d'identité. Pages : Identité & fondations, Composants, Écrans.

Limites de la formule Figma Starter : 3 pages par fichier, une seule déclinaison par collection de
variables (pas de mode sombre), nombre d'appels d'automatisation limité.

Le fichier est figé en l'état : les nouveaux composants et écrans sont conçus directement dans le code,
à partir des jetons et des composants existants. Reportés : composants Button / TextField dans Figma,
finition du FigJam, export vectoriel du logotype.

## Dossiers

- `assets/` : logos et icônes exportés
- `design-system/` : identité et règles du design system
- `personas/` : personas et parcours
- `wireframes/`, `mockups/` : maquettes des écrans (à partir de la phase 1)
