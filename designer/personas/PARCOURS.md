# Parcours principaux

Les schémas s'affichent directement sur GitHub. Ils servent de référence aux phases 1 à 9.

## 1. Louer un véhicule (Rodrigue, Aïcha)

```mermaid
flowchart TD
    A[Recherche : ville, dates, avec ou sans chauffeur] --> B[Résultats filtrés : prix, catégorie, avis]
    B --> C[Fiche véhicule : photos, documents vérifiés, propriétaire noté]
    C --> D{Compte vérifié ?}
    D -- Non --> E[Vérification d'identité : pièce, selfie, permis]
    E --> F
    D -- Oui --> F[Demande de réservation]
    F --> G{Propriétaire accepte ?}
    G -- Non ou expiration --> B
    G -- Oui --> H[Paiement Mobile Money ou carte + caution : fonds bloqués]
    H --> I[Contrat numérique signé]
    I --> J[Remise : état des lieux photo horodaté]
    J --> K[Location en cours]
    K --> L[Retour : état des lieux photo]
    L --> M{Dégâts constatés ?}
    M -- Non --> N[Caution libérée, propriétaire payé]
    M -- Oui --> O[Litige : voir parcours 4]
    N --> P[Avis croisés locataire / propriétaire]
```

## 2. Mettre son véhicule en location (Koffi, Mme Houénou)

```mermaid
flowchart TD
    A[Inscription propriétaire ou agence] --> B[Vérification d'identité]
    B --> C[Ajout du véhicule : photos, caractéristiques, prix, option chauffeur]
    C --> D[Documents : carte grise, assurance, visite technique]
    D --> E{Contrôle par l'équipe Dohoun}
    E -- Refusé --> C
    E -- Validé --> F[Annonce publiée + calendrier de disponibilités]
    F --> G[Demande de réservation reçue]
    G --> H{Accepter ?}
    H -- Non --> F
    H -- Oui --> I[Remise du véhicule + état des lieux]
    I --> J[Retour + état des lieux]
    J --> K[Versement après la location, commission déduite]
```

## 3. Vérification d'identité (KYC)

```mermaid
flowchart LR
    A[Pièce d'identité] --> B[Selfie]
    B --> C[Permis de conduire si conducteur]
    C --> D[File de vérification de l'opératrice]
    D --> E{Conforme ?}
    E -- Oui --> F[Badge « Vérifié » sur le profil]
    E -- Non --> G[Motif du refus + nouvelle tentative]
    G --> A
```

## 4. Litige après une location

```mermaid
flowchart TD
    A[Signalement par le locataire ou le propriétaire] --> B[Pièces : états des lieux, photos, messages]
    B --> C[Analyse par l'opératrice avec le journal d'audit]
    C --> D{Décision}
    D --> E[Caution retenue en tout ou partie]
    D --> F[Caution libérée]
    D --> G[Remboursement partiel du locataire]
    E --> H[Notification aux deux parties]
    F --> H
    G --> H
```
