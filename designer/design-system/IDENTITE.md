# Identité visuelle — Dohoun

## Nom et promesse

- **Nom** : Dohoun. Dans les textes : « Dohoun » ; dans le logotype : « dohoun » en minuscules.
- **Promesse** : louer un véhicule en toute confiance, au Bénin.
- **Ton** : direct, rassurant, en français simple. On ne tutoie jamais, on vouvoie toujours.
  Phrases courtes, verbes d'action (« Réserver », « Vérifier mon identité »), pas de jargon.

## Logo

| Élément    | Fichier / composant                          | Usage                                       |
|------------|----------------------------------------------|---------------------------------------------|
| Symbole    | [`../assets/dohoun-mark.svg`](../assets/dohoun-mark.svg) | Favicon, icône d'application, avatar réseaux |
| Logotype   | composant `Logo` (`frontend/src/components/brand/logo.tsx`) | En-tête du site                |

- Le symbole est un « d » blanc (anneau + hampe) sur carré vert arrondi, avec le point ocre.
- Le logotype est le mot « dohoun » en gras, vert, suivi du point ocre (le soleil).
- Ne pas déformer, recolorer, ni ajouter d'ombre. Marge de protection : la hauteur du point.
- Version SVG vectorisée du logotype : à exporter depuis Figma (texte converti en tracés).

## Couleurs

Couleurs d'usage (mode clair). Les valeurs vivent dans `frontend/src/app/globals.css` et dans
les variables Figma du même nom. Contraste minimum vérifié : 4,5:1 pour le texte (WCAG AA).

| Jeton (CSS / Figma)                    | Classe Tailwind      | Valeur    | Contraste                 |
|----------------------------------------|----------------------|-----------|---------------------------|
| `--color-bg-brand` / color/bg/brand    | `bg-brand`           | `#0F5D4A` | texte blanc 7,82:1        |
| `--color-bg-brand-hover`               | `hover:bg-brand-hover` | `#0B4738` | texte blanc 10,65:1     |
| `--color-bg-accent`                    | `bg-accent`          | `#E3A33B` | texte foncé 7,59:1        |
| `--color-bg-canvas`                    | `bg-canvas`          | `#FAF7F2` | texte 15,59:1             |
| `--color-bg-surface`                   | `bg-surface`         | `#FFFFFF` | texte 16,66:1             |
| `--color-text-primary`                 | `text-primary`       | `#1B1F1D` | 16,66:1 sur blanc         |
| `--color-text-secondary`               | `text-secondary`     | `#5A564F` | 7,29:1 sur blanc          |
| `--color-text-brand`                   | `text-brand`         | `#0F5D4A` | 7,82:1 sur blanc          |
| `--color-text-success`                 | `text-success`       | `#1A8046` | 4,98:1 sur blanc          |
| `--color-text-danger`                  | `text-danger`        | `#B42318` | 6,57:1 sur blanc          |
| `--color-text-info`                    | `text-info`          | `#1D4ED8` | 6,70:1 sur blanc          |
| `--color-border-strong`                | `border-strong`      | `#7A756C` | 4,58:1 (bordures de champs) |
| `--color-border-focus`                 | `outline-focus`      | `#A66A20` | 4,46:1 (anneau de focus)  |

Règles :
- **Vert** : actions principales, liens, éléments de confiance (badge « Vérifié »).
- **Ocre** : accents ponctuels (point du logo, mise en avant, focus clavier). Jamais de texte ocre sur blanc.
- La palette par défaut de Tailwind est désactivée : seules ces couleurs sont utilisables dans le code.
- Mode sombre : non conçu pour l'instant (une seule déclinaison possible dans la formule Figma actuelle).

## Typographie

Polices système (Roboto sur Android, San Francisco sur iPhone, Segoe UI sur Windows) :
aucun téléchargement, affichage immédiat même en 3G.

| Classe            | Taille / interligne | Graisse | Usage                         |
|-------------------|---------------------|---------|-------------------------------|
| `text-display`    | 32 / 40             | 700     | Titre d'accueil (grand écran) |
| `text-h1`         | 28 / 36             | 700     | Titre de page                 |
| `text-h2`         | 22 / 30             | 600     | Titre de section              |
| `text-h3`         | 18 / 26             | 600     | Titre de carte                |
| `text-body-lg`    | 18 / 28             | 400     | Chapeau, introduction         |
| `text-body`       | 16 / 24             | 400     | Texte courant (minimum mobile) |
| `text-small`      | 14 / 20             | 400     | Aides, métadonnées            |
| `text-caption`    | 12 / 16             | 500     | Badges, mentions              |

## Espacements et arrondis

- Espacements : échelle de 4 px de Tailwind (`p-4` = 16 px), identique aux variables Figma `spacing/*`.
- Arrondis : `rounded-sm` 6 px, `rounded-md` 10 px (boutons, champs), `rounded-lg` 16 px (cartes),
  `rounded-xl` 24 px, `rounded-full` (badges, avatars).
- Cibles tactiles : 48 px de haut minimum pour les boutons et champs principaux (40 px en taille `sm`).

## Composants de base

| Composant   | Fichier                                         | Variantes                                   |
|-------------|-------------------------------------------------|---------------------------------------------|
| `Button`    | `frontend/src/components/ui/button.tsx`         | primary, secondary, accent, ghost · md, sm · pleine largeur · désactivé · chargement |
| `TextField` | `frontend/src/components/ui/text-field.tsx`     | libellé, aide, erreur, obligatoire, désactivé |
| `Logo`      | `frontend/src/components/brand/logo.tsx`        | taille héritée du texte                      |

Aperçu interactif en développement : http://localhost:3000/design-system
