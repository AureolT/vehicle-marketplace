import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { compressImage } from '@/lib/image-compression';
import { navigation } from '@/test/navigation';
import { NONE, renderWithUser } from '@/test/render-with-user';
import { AccountOverview } from '../account-overview';
import { AgencyVerificationCard } from '../agences/[id]/agency-verification';
import { VerificationOverview } from './verification-overview';

const photo = (name: string) =>
  new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], name, { type: 'image/jpeg' });
const pdf = (name: string) => new File(['%PDF-1.7'], name, { type: 'application/pdf' });
const stored = (id: string) => ({
  status: 201,
  body: {
    id,
    purpose: 'IDENTITY_DOCUMENT',
    contentType: 'image/jpeg',
    size: 4,
    createdAt: '2026-11-29T08:00:00.000Z',
  },
});
const fileId = (n: number) => `0196a0f8-0000-7000-8000-00000000f0${n}0`;
const inYears = (years: number) => `${new Date().getUTCFullYear() + years}-05-14`;

const choose = (label: string, file: File, scope: HTMLElement = document.body) =>
  fireEvent.change(within(scope).getByLabelText(new RegExp(`^${label}`), { selector: 'input' }), {
    target: { files: [file] },
  });

const agency = {
  id: '0196a0f8-0000-7000-8000-000000000001',
  name: 'Bénin Auto Location',
  phone: '+2290121300000',
  email: null,
  city: 'Cotonou',
  countryCode: 'BJ',
  status: 'PENDING_VERIFICATION' as const,
  myRoles: ['OWNER', 'MANAGER'] as ('OWNER' | 'MANAGER')[],
  createdAt: '2026-11-26T08:00:00.000Z',
};
const agencyPath = `/api/v1/agencies/${agency.id}/verification`;

describe('Vérification des pièces', () => {
  beforeEach(() => {
    navigation.pathname = '/compte/verification';
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:apercu'), revokeObjectURL: vi.fn() });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('laisse un document qui n’est pas une photo tel quel avant l’envoi', async () => {
    const file = pdf('rccm.pdf');
    expect(await compressImage(file)).toBe(file);
  });

  it('montre l’état des pièces dans « Mon compte »', async () => {
    await renderWithUser(<AccountOverview />, {
      replies: {
        'GET /api/v1/verification/me': {
          status: 200,
          body: { identity: { ...NONE, status: 'PENDING' }, driverLicense: NONE },
        },
      },
    });
    expect(await screen.findByText('En cours de vérification')).toBeInTheDocument();
    expect(screen.getByText('Aucune pièce envoyée')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Faire vérifier mes pièces' })).toHaveAttribute(
      'href',
      '/compte/verification',
    );
  });

  it('adapte les photos demandées au type de pièce', async () => {
    await renderWithUser(<VerificationOverview />);
    const identity = await screen.findByRole('region', { name: 'Pièce d’identité' });
    expect(within(identity).getByText('Recto')).toBeInTheDocument();
    expect(within(identity).getByText('Verso')).toBeInTheDocument();

    fireEvent.change(within(identity).getByLabelText('Type de pièce'), {
      target: { value: 'PASSPORT' },
    });
    expect(within(identity).getByText('Page photo')).toBeInTheDocument();
    expect(within(identity).queryByText('Verso')).not.toBeInTheDocument();
    expect(within(identity).getByText('Prendre un selfie')).toBeInTheDocument();
  });

  it('signale les photos et la date manquantes sans rien envoyer', async () => {
    const api = await renderWithUser(<VerificationOverview />);
    const identity = await screen.findByRole('region', { name: 'Pièce d’identité' });
    fireEvent.click(within(identity).getByRole('button', { name: 'Envoyer pour vérification' }));
    expect(await within(identity).findAllByText('Ajoutez cette photo.')).toHaveLength(3);
    expect(
      within(identity).getByText('Saisissez la date d’expiration inscrite sur la pièce.'),
    ).toBeInTheDocument();
    expect(api.calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('envoie chaque photo puis le dossier, et affiche « en cours de vérification »', async () => {
    const api = await renderWithUser(<VerificationOverview />, {
      replies: {
        'POST /api/v1/files': [stored(fileId(1)), stored(fileId(2))],
        'POST /api/v1/verification/identity': { status: 201, body: {} },
        'GET /api/v1/verification/me': [
          { status: 200, body: { identity: NONE, driverLicense: NONE } },
          { status: 200, body: { identity: { ...NONE, status: 'PENDING' }, driverLicense: NONE } },
        ],
      },
    });
    const identity = await screen.findByRole('region', { name: 'Pièce d’identité' });
    fireEvent.change(within(identity).getByLabelText('Type de pièce'), {
      target: { value: 'PASSPORT' },
    });
    choose('Page photo', photo('passeport.jpg'));
    await within(identity).findByAltText('Aperçu : Page photo');
    await waitFor(() => expect(within(identity).getAllByText('Fichier envoyé')).toHaveLength(1));
    choose('Selfie', photo('selfie.jpg'));
    await waitFor(() => expect(within(identity).getAllByText('Fichier envoyé')).toHaveLength(2));

    fireEvent.change(within(identity).getByLabelText(/Date d’expiration/), {
      target: { value: inYears(5) },
    });
    fireEvent.click(within(identity).getByRole('button', { name: 'Envoyer pour vérification' }));

    expect(
      await screen.findByText(/en cours de vérification par notre équipe/),
    ).toBeInTheDocument();
    expect(api.calls.find((c) => c.path === '/api/v1/verification/identity')?.body).toEqual({
      documentType: 'PASSPORT',
      documentExpiresOn: inYears(5),
      documents: [
        { role: 'FRONT', fileId: fileId(1) },
        { role: 'SELFIE', fileId: fileId(2) },
      ],
    });
  });

  it('explique un refus et propose d’envoyer une nouvelle pièce', async () => {
    await renderWithUser(<VerificationOverview />, {
      replies: {
        'GET /api/v1/verification/me': {
          status: 200,
          body: {
            identity: NONE,
            driverLicense: {
              ...NONE,
              status: 'REJECTED',
              rejectionReason: 'UNREADABLE',
              reviewerNote: 'Photo floue.',
            },
          },
        },
      },
    });
    const license = await screen.findByRole('region', { name: 'Permis de conduire' });
    expect(within(license).getByRole('alert')).toHaveTextContent(
      'Refusée : Pièce illisible. « Photo floue. »',
    );
    expect(
      within(license).getByRole('button', { name: 'Envoyer pour vérification' }),
    ).toBeInTheDocument();
  });

  it('montre l’erreur d’envoi d’un fichier refusé par le serveur', async () => {
    await renderWithUser(<VerificationOverview />, {
      replies: {
        'POST /api/v1/files': {
          status: 400,
          body: {
            statusCode: 400,
            error: 'Bad Request',
            message: 'file: formats acceptés : JPEG, PNG, WebP ou PDF',
          },
        },
      },
    });
    const identity = await screen.findByRole('region', { name: 'Pièce d’identité' });
    choose('Recto', photo('recto.jpg'), identity);
    expect(
      await screen.findByText('Formats acceptés : JPEG, PNG, WebP ou PDF'),
    ).toBeInTheDocument();
  });

  describe('agence', () => {
    it('demande d’abord la pièce d’identité du titulaire', async () => {
      await renderWithUser(<AgencyVerificationCard agency={agency} onVerified={vi.fn()} />);
      expect(
        await screen.findByRole('link', { name: 'faire vérifier votre pièce d’identité' }),
      ).toHaveAttribute('href', '/compte/verification#identite');
    });

    it('réserve l’envoi du dossier au titulaire', async () => {
      await renderWithUser(
        <AgencyVerificationCard
          agency={{ ...agency, myRoles: ['MANAGER'] }}
          onVerified={vi.fn()}
        />,
      );
      expect(
        await screen.findByText(
          'Seul le titulaire de l’agence peut envoyer le dossier de vérification.',
        ),
      ).toBeInTheDocument();
    });

    it('envoie le RCCM et l’IFU, en photo ou en PDF', async () => {
      const api = await renderWithUser(
        <AgencyVerificationCard agency={agency} onVerified={vi.fn()} />,
        {
          replies: {
            [`GET ${agencyPath}`]: [
              {
                status: 200,
                body: {
                  agencyStatus: 'PENDING_VERIFICATION',
                  ownerIdentityStatus: 'PENDING',
                  latestRequest: null,
                },
              },
              {
                status: 200,
                body: {
                  agencyStatus: 'PENDING_VERIFICATION',
                  ownerIdentityStatus: 'PENDING',
                  latestRequest: {
                    id: '0196a0f8-0000-7000-8000-0000000000e1',
                    kind: 'AGENCY',
                    status: 'PENDING',
                    agencyId: agency.id,
                    documentType: null,
                    documentExpiresOn: null,
                    submittedAt: '2026-11-29T09:00:00.000Z',
                    reviewedAt: null,
                    rejectionReason: null,
                    reviewerNote: null,
                    documents: [],
                  },
                },
              },
            ],
            'POST /api/v1/files': [stored(fileId(3)), stored(fileId(4))],
            [`POST ${agencyPath}`]: { status: 201, body: {} },
          },
        },
      );
      await screen.findByRole('button', { name: 'Envoyer le dossier' });
      expect(screen.getByLabelText(/^RCCM/, { selector: 'input' })).toHaveAttribute(
        'accept',
        'image/jpeg,image/png,image/webp,application/pdf',
      );
      choose('RCCM', pdf('rccm.pdf'));
      await screen.findByText('rccm.pdf');
      choose('IFU', photo('ifu.jpg'));
      await waitFor(() => expect(screen.getAllByText('Fichier envoyé')).toHaveLength(2));
      fireEvent.click(screen.getByRole('button', { name: 'Envoyer le dossier' }));

      expect(await screen.findByText(/en cours de vérification/)).toBeInTheDocument();
      expect(api.calls.find((c) => c.method === 'POST' && c.path === agencyPath)?.body).toEqual({
        documents: [
          { role: 'RCCM', fileId: fileId(3) },
          { role: 'IFU', fileId: fileId(4) },
        ],
      });
    });
  });
});
