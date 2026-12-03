import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VerificationReviewDetail, VerificationReviewItem } from '@/lib/api/client';
import { navigation, router } from '@/test/navigation';
import { renderWithUser } from '@/test/render-with-user';
import { AccountNav } from '../../account-nav';
import { AdminOnly } from '../admin-only';
import { ReviewDetail } from './[id]/review-detail';
import { ReviewQueue } from './review-queue';

const item: VerificationReviewItem = {
  id: '0196a0f8-0000-7000-8000-0000000000a1',
  kind: 'IDENTITY',
  status: 'PENDING',
  agencyId: null,
  vehicleId: null,
  documentType: 'PASSPORT',
  documentExpiresOn: '2031-05-14',
  insuranceExpiresOn: null,
  inspectionExpiresOn: null,
  submittedAt: '2026-11-28T09:30:00.000Z',
  reviewedAt: null,
  rejectionReason: null,
  reviewerNote: null,
  documents: [],
  reviewedById: null,
  applicant: {
    id: '0196a0f8-0000-7000-8000-0000000000b1',
    firstName: 'Koffi',
    lastName: 'Zinsou',
    email: 'koffi@example.com',
    phone: null,
  },
  agency: null,
  vehicle: null,
};

const detail: VerificationReviewDetail = {
  ...item,
  documents: [
    {
      role: 'FRONT',
      fileId: '0196a0f8-0000-7000-8000-0000000000c1',
      contentType: 'image/jpeg',
      size: 2048,
      url: 'https://stockage.example/recto?signature=1',
      urlExpiresAt: '2026-11-28T10:05:00.000Z',
    },
    {
      role: 'SELFIE',
      fileId: '0196a0f8-0000-7000-8000-0000000000c2',
      contentType: 'image/jpeg',
      size: 2048,
      url: 'https://stockage.example/selfie?signature=1',
      urlExpiresAt: '2026-11-28T10:05:00.000Z',
    },
  ],
  ownerIdentityStatus: null,
};

const admin = { roles: ['ADMIN' as const] };
const detailPath = `/api/v1/admin/verifications/${item.id}`;

describe('Vérifications (administration)', () => {
  beforeEach(() => {
    navigation.params = { id: item.id };
    navigation.pathname = '/compte/administration/verifications';
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('montre l’onglet Administration aux seuls administrateurs', async () => {
    await renderWithUser(<AccountNav />, { user: admin });
    expect(screen.getByRole('link', { name: 'Administration' })).toHaveAttribute(
      'href',
      '/compte/administration',
    );
  });

  it('cache l’onglet et la page à un compte sans rôle administrateur', async () => {
    await renderWithUser(
      <>
        <AccountNav />
        <AdminOnly>
          <p>contenu</p>
        </AdminOnly>
      </>,
    );
    expect(screen.queryByRole('link', { name: 'Administration' })).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('réservée aux administrateurs');
    expect(screen.queryByText('contenu')).not.toBeInTheDocument();
  });

  it('liste la file des dossiers et filtre par statut', async () => {
    const api = await renderWithUser(<ReviewQueue />, {
      user: admin,
      replies: {
        'GET /api/v1/admin/verifications': [
          { status: 200, body: { data: [item], nextCursor: null } },
          { status: 200, body: { data: [], nextCursor: null } },
        ],
      },
    });
    const link = await screen.findByRole('link', { name: /Koffi Zinsou/ });
    expect(link).toHaveAttribute('href', `/compte/administration/verifications/${item.id}`);
    expect(link).toHaveTextContent('Pièce d’identité (Passeport)');

    fireEvent.click(screen.getByRole('tab', { name: 'À examiner' }));
    expect(screen.getByRole('link', { name: /Koffi Zinsou/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Refusés' }));
    expect(await screen.findByText('Aucun dossier.')).toBeInTheDocument();
    expect(api.calls.filter((c) => c.path === '/api/v1/admin/verifications')).toHaveLength(2);
  });

  it('affiche les pièces et valide le dossier', async () => {
    const api = await renderWithUser(<ReviewDetail />, {
      user: admin,
      replies: {
        [`GET ${detailPath}`]: { status: 200, body: detail },
        [`POST ${detailPath}/approve`]: { status: 200, body: { ...item, status: 'APPROVED' } },
      },
    });
    expect(await screen.findByRole('img', { name: 'Recto' })).toHaveAttribute(
      'src',
      detail.documents[0]?.url,
    );
    expect(screen.getByRole('img', { name: 'Selfie' })).toBeInTheDocument();
    expect(
      screen.getByText('Le selfie montre la même personne que la photo de la pièce.'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Valider le dossier' }));
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith('/compte/administration/verifications'),
    );
    expect(api.calls.some((c) => c.method === 'POST' && c.path === `${detailPath}/approve`)).toBe(
      true,
    );
  });

  it('exige un motif, et une précision pour « autre », avant de refuser', async () => {
    const api = await renderWithUser(<ReviewDetail />, {
      user: admin,
      replies: {
        [`GET ${detailPath}`]: { status: 200, body: detail },
        [`POST ${detailPath}/reject`]: { status: 200, body: { ...item, status: 'REJECTED' } },
      },
    });
    const refuse = await screen.findByRole('button', { name: 'Refuser le dossier' });
    fireEvent.click(refuse);
    expect(await screen.findByText('Choisissez un motif de refus.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Motif du refus'), { target: { value: 'OTHER' } });
    fireEvent.click(refuse);
    expect(await screen.findByText('Précisez le motif du refus.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Message à la personne/), {
      target: { value: 'Merci de reprendre la photo du recto.' },
    });
    fireEvent.click(refuse);
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith('/compte/administration/verifications'),
    );
    expect(api.calls.find((c) => c.path === `${detailPath}/reject`)?.body).toEqual({
      reason: 'OTHER',
      note: 'Merci de reprendre la photo du recto.',
    });
  });

  it('bloque la validation d’une agence dont le titulaire n’est pas vérifié', async () => {
    await renderWithUser(<ReviewDetail />, {
      user: admin,
      replies: {
        [`GET ${detailPath}`]: {
          status: 200,
          body: {
            ...detail,
            kind: 'AGENCY',
            documentType: null,
            documentExpiresOn: null,
            agencyId: '0196a0f8-0000-7000-8000-0000000000d1',
            agency: {
              id: '0196a0f8-0000-7000-8000-0000000000d1',
              name: 'Bill car',
              city: 'Cotonou',
            },
            documents: [
              {
                role: 'RCCM',
                fileId: '0196a0f8-0000-7000-8000-0000000000c3',
                contentType: 'application/pdf',
                size: 1024,
                url: 'https://stockage.example/rccm?signature=1',
                urlExpiresAt: '2026-11-28T10:05:00.000Z',
              },
            ],
            ownerIdentityStatus: 'PENDING',
          },
        },
      },
    });
    expect(await screen.findByRole('link', { name: 'Ouvrir le PDF (RCCM)' })).toHaveAttribute(
      'href',
      'https://stockage.example/rccm?signature=1',
    );
    const card = screen.getByRole('region', { name: 'Demandeur' });
    expect(within(card).getByText('En cours de vérification')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Valider le dossier' })).toBeDisabled();
  });

  it('présente un dossier de véhicule avec son immatriculation et ses échéances', async () => {
    await renderWithUser(<ReviewDetail />, {
      user: admin,
      replies: {
        [`GET ${detailPath}`]: {
          status: 200,
          body: {
            ...detail,
            kind: 'VEHICLE',
            documentType: null,
            documentExpiresOn: null,
            vehicleId: '0196a0f8-0000-7000-8000-0000000000e9',
            insuranceExpiresOn: '2027-06-30',
            inspectionExpiresOn: '2027-03-31',
            vehicle: {
              id: '0196a0f8-0000-7000-8000-0000000000e9',
              make: 'Toyota',
              model: 'RAV4',
              year: 2019,
              registrationNumber: 'AB 1234 RB',
              ownerUserId: item.applicant.id,
              agencyId: null,
            },
            documents: [
              {
                role: 'REGISTRATION_CERTIFICATE',
                fileId: '0196a0f8-0000-7000-8000-0000000000c4',
                contentType: 'application/pdf',
                size: 1024,
                url: 'https://stockage.example/carte-grise?signature=1',
                urlExpiresAt: '2026-11-28T10:05:00.000Z',
              },
            ],
          },
        },
      },
    });
    expect(await screen.findByRole('heading', { name: 'Véhicule', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('AB 1234 RB')).toBeInTheDocument();
    expect(screen.getByText('Toyota RAV4 (2019)')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ouvrir le PDF (Carte grise)' })).toBeInTheDocument();
    expect(
      screen.getByText(/La carte grise correspond au véhicule et à l’immatriculation/),
    ).toBeInTheDocument();
  });

  it('montre la décision d’un dossier déjà traité, sans boutons', async () => {
    await renderWithUser(<ReviewDetail />, {
      user: admin,
      replies: {
        [`GET ${detailPath}`]: {
          status: 200,
          body: {
            ...detail,
            status: 'REJECTED',
            reviewedAt: '2026-11-28T11:00:00.000Z',
            rejectionReason: 'UNREADABLE',
            reviewerNote: 'Photo floue.',
          },
        },
      },
    });
    expect(await screen.findByText('« Photo floue. »')).toBeInTheDocument();
    expect(screen.getByText(/Pièce illisible/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Valider le dossier' })).not.toBeInTheDocument();
  });
});
