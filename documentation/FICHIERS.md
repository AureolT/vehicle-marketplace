# Fichiers privés (pièces justificatives)

Les pièces de vérification (phase 2) sont stockées dans un espace **privé**, compatible S3 : RustFS en
local (service `rustfs` du docker-compose), un fournisseur S3 en production. Rien n'est jamais public.

## Envoi : `POST /api/v1/files`

Le fichier transite par l'API, qui le contrôle **avant** de le stocker :

| Contrôle | Règle |
|---|---|
| Taille | 8 Mo maximum (413 au-delà) |
| Type | Déduit des **premiers octets** du fichier, jamais de son nom ni du type annoncé : JPEG, PNG, WebP ou PDF |
| Usage | `IDENTITY_DOCUMENT`, `SELFIE`, `DRIVER_LICENSE`, `AGENCY_DOCUMENT` ; un selfie est forcément une photo |
| Fréquence | 30 envois par heure et par compte (429) |

Le fichier est enregistré sous une clé `private/<compte>/<identifiant aléatoire>` : le nom d'origine
(souvent personnel, comme « Carte identité Aïcha.jpg ») n'est conservé nulle part. La base garde le
propriétaire, l'usage, le type réel, la taille et l'empreinte SHA-256 (table `stored_files`). Chaque envoi
est inscrit au journal d'audit (`file.uploaded`).

Avant l'envoi, le site réduit les photos à 2000 pixels de côté (JPEG) : une photo de téléphone de
plusieurs Mo n'en pèse plus que quelques centaines de Ko, ce qui économise les données mobiles. Les photos
d'annonce, vues surtout sur téléphone, sont réduites à 960 pixels (60 à 100 Ko, voir
[`PERFORMANCES.md`](PERFORMANCES.md#site-sur-mobile)). Les PDF sont
envoyés tels quels.

Pourquoi passer par l'API plutôt qu'envoyer directement au stockage : le contenu est vérifié avant
d'être accepté, et le stockage n'a pas à être exposé au navigateur. L'envoi direct par lien signé reste
possible plus tard si le volume l'exige.

## Lecture : `GET /api/v1/files/{id}`

Réservée au propriétaire du fichier (404 pour toute autre personne). La réponse contient un **lien de
lecture signé, valable 5 minutes**. Les administrateurs chargés des vérifications y accèdent aussi, depuis le dossier qu’ils examinent (chaque consultation est tracée).

## Photos des annonces

Les photos de véhicules utilisent le même stockage, sous la clé `vehicles/<véhicule>/<identifiant aléatoire>`.
Elles ne deviennent publiques qu'une fois l'annonce publiée, et toujours à travers l'API : voir
[`VEHICULES.md`](VEHICULES.md).

## Configuration

| Variable | Rôle |
|---|---|
| `STORAGE_PROVIDER` | `s3` (par défaut) ; `memory` réservé aux tests (`NODE_ENV=test`) |
| `S3_ENDPOINT` | Adresse du service (RustFS local : `http://127.0.0.1:9000`) ; vide pour AWS |
| `S3_REGION` | Région (`us-east-1` par défaut) |
| `S3_BUCKET` | Bucket privé (local : `vehicle-marketplace-local`, créé par `rustfs-init`) |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Accès, identiques à `RUSTFS_ACCESS_KEY` / `RUSTFS_SECRET_KEY` en local |
| `S3_FORCE_PATH_STYLE` | `true` pour RustFS et la plupart des services compatibles S3 |

## Conservation

Décision de la phase 2 : les pièces sont conservées tant que le compte existe, puis supprimées un an
après sa fermeture, ou plus tôt à la demande de la personne. À faire valider par un juriste (au Bénin, les
données personnelles relèvent de l'APDP). La suppression automatique sera ajoutée avec la fermeture de
compte ; la suppression d'un compte efface déjà ses lignes `stored_files`.
