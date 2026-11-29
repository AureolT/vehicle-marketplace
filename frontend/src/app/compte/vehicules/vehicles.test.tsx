import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { previewTotal, type Vehicle, type VehiclePhoto } from '@/lib/vehicles';
import { navigation, router } from '@/test/navigation';
import { NONE, renderWithUser } from '@/test/render-with-user';
import { AccountNav } from '../account-nav';
import { VehicleDetail } from './[id]/vehicle-detail';
import { NewVehicle } from './nouveau/new-vehicle';
import { VehiclesOverview } from './vehicles-overview';

const owner = { roles: ['RENTER' as const, 'OWNER' as const] };

const vehicle: Vehicle = {
  id: '0196a0f8-0000-7000-8000-0000000000a1',
  ownerUserId: '0196a0f8-5a3e-7c39-9d1e-2b4f6a8c0e12',
  agencyId: null,
  status: 'DRAFT',
  category: 'SUV',
  make: 'Toyota',
  model: 'RAV4',
  year: 2019,
  transmission: 'AUTOMATIC',
  fuel: 'PETROL',
  seats: 5,
  airConditioning: true,
  color: 'Gris',
  description: null,
  registrationNumber: 'AB 1234 RB',
  countryCode: 'BJ',
  cityId: '0196a0f8-0000-7000-8000-0000000c0001',
  city: { id: '0196a0f8-0000-7000-8000-0000000c0001', name: 'Cotonou', slug: 'cotonou' },
  district: 'Fidjrossè',
  currency: 'XOF',
  dailyPrice: 25000,
  weeklyDiscountPercent: 10,
  monthlyDiscountPercent: null,
  depositAmount: 150000,
  dailyMileageLimitKm: null,
  driverOption: 'WITHOUT_DRIVER',
  driverDailyPrice: null,
  minRentalDays: 1,
  maxRentalDays: 30,
  noticeDays: 1,
  photoCount: 0,
  publishedAt: null,
  suspendedAt: null,
  suspensionReason: null,
  createdAt: '2026-11-29T08:00:00.000Z',
  updatedAt: '2026-11-29T08:00:00.000Z',
};

const photo = (view: VehiclePhoto['view'], position: number): VehiclePhoto => ({
  id: `0196a0f8-0000-7000-8000-00000000010${position}`,
  view,
  position,
  contentType: 'image/jpeg',
  size: 1024,
  url: `https://stockage.example/${view}?signature=1`,
  thumbnailUrl: `https://stockage.example/${view}-miniature?signature=1`,
  createdAt: '2026-11-29T08:00:00.000Z',
});

const detailPath = `/api/v1/vehicles/${vehicle.id}`;

// La liste des villes se charge à part : on l'attend comme le ferait une personne avant de remplir.
const fillListing = async () => {
  await screen.findByRole('option', { name: 'Cotonou' });
  const set = (label: RegExp, value: string) =>
    fireEvent.change(screen.getByRole('textbox', { name: label }), { target: { value } });
  set(/^Marque/, 'Toyota');
  set(/^Modèle/, 'RAV4');
  set(/^Année/, '2019');
  set(/^Couleur/, 'Gris');
  set(/^Immatriculation/, 'ab 1234 rb');
  set(/^Quartier/, 'Fidjrossè');
  set(/^Prix par jour/, '25 000');
};

describe('Annonces de véhicules', () => {
  beforeEach(() => {
    navigation.params = { id: vehicle.id };
    navigation.pathname = '/compte/vehicules';
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:apercu'), revokeObjectURL: vi.fn() });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('calcule l’aperçu du prix comme l’API : réduction de la semaine, chauffeur sans réduction', () => {
    const prices = { dailyPrice: 25000, weeklyDiscountPercent: 10, driverDailyPrice: 10000 };
    expect(previewTotal(prices, 3, false)).toBe(75000);
    expect(previewTotal(prices, 7, true)).toBe(227500);
    expect(previewTotal({ dailyPrice: 12345, weeklyDiscountPercent: 15 }, 7, false)).toBe(73453);
  });

  it('montre l’onglet « Mes véhicules » aux seuls propriétaires', async () => {
    await renderWithUser(<AccountNav />, { user: owner });
    expect(screen.getByRole('link', { name: 'Mes véhicules' })).toHaveAttribute(
      'href',
      '/compte/vehicules',
    );
  });

  it('liste mes véhicules avec leur statut et leur prix', async () => {
    await renderWithUser(<VehiclesOverview />, {
      user: owner,
      replies: { 'GET /api/v1/vehicles/mine': { status: 200, body: [vehicle] } },
    });
    const link = await screen.findByRole('link', { name: /Toyota RAV4 \(2019\)/ });
    expect(link).toHaveAttribute('href', `/compte/vehicules/${vehicle.id}`);
    expect(link).toHaveTextContent('Brouillon');
    expect(link).toHaveTextContent('25 000 FCFA par jour');
  });

  it('crée un brouillon en envoyant des montants entiers, puis ouvre l’annonce', async () => {
    const api = await renderWithUser(<NewVehicle />, {
      user: owner,
      replies: { 'POST /api/v1/vehicles': { status: 201, body: vehicle } },
    });
    await fillListing();
    fireEvent.change(screen.getByRole('textbox', { name: /^Réduction à la semaine/ }), {
      target: { value: '10' },
    });
    expect(
      screen.getByRole('group', { name: 'Aperçu du prix pour le locataire' }),
    ).toHaveTextContent('157 500 FCFA');
    fireEvent.click(screen.getByRole('button', { name: 'Créer le brouillon' }));
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith(`/compte/vehicules/${vehicle.id}#photos`),
    );
    expect(api.calls.find((c) => c.path === '/api/v1/vehicles')?.body).toMatchObject({
      make: 'Toyota',
      year: 2019,
      cityId: '0196a0f8-0000-7000-8000-0000000c0001',
      dailyPrice: 25000,
      depositAmount: 0,
      weeklyDiscountPercent: 10,
      driverOption: 'WITHOUT_DRIVER',
      driverDailyPrice: null,
    });
  });

  it('signale les champs manquants et les lettres dans un montant, sans rien envoyer', async () => {
    const api = await renderWithUser(<NewVehicle />, { user: owner });
    fireEvent.change(screen.getByRole('textbox', { name: /^Prix par jour/ }), {
      target: { value: '25k' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Créer le brouillon' }));
    expect(await screen.findByText('Saisissez uniquement des chiffres.')).toBeInTheDocument();
    expect(screen.getByText('Indiquez la marque.')).toBeInTheDocument();
    expect(api.calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('demande le supplément chauffeur dès que le chauffeur est proposé', async () => {
    await renderWithUser(<NewVehicle />, { user: owner });
    await fillListing();
    fireEvent.change(screen.getByLabelText('Chauffeur'), { target: { value: 'BOTH' } });
    fireEvent.click(screen.getByRole('button', { name: 'Créer le brouillon' }));
    expect(
      await screen.findByText('Indiquez le supplément chauffeur par jour.'),
    ).toBeInTheDocument();
  });

  it('affiche l’erreur d’une plaque déjà proposée sous le champ', async () => {
    await renderWithUser(<NewVehicle />, {
      user: owner,
      replies: {
        'POST /api/v1/vehicles': {
          status: 409,
          body: {
            statusCode: 409,
            error: 'Conflict',
            message:
              'registrationNumber: cette immatriculation est déjà proposée dans une autre annonce',
          },
        },
      },
    });
    await fillListing();
    fireEvent.click(screen.getByRole('button', { name: 'Créer le brouillon' }));
    expect(
      await screen.findByText('Cette immatriculation est déjà proposée dans une autre annonce'),
    ).toBeInTheDocument();
  });

  it('guide le brouillon : vues manquantes et identité à faire vérifier', async () => {
    await renderWithUser(<VehicleDetail />, {
      user: owner,
      replies: {
        [`GET ${detailPath}`]: { status: 200, body: vehicle },
        [`GET ${detailPath}/photos`]: { status: 200, body: [photo('FRONT', 0)] },
      },
    });
    const submit = await screen.findByRole('region', { name: 'Envoyer pour vérification' });
    expect(within(submit).getByRole('link', { name: 'la faire vérifier' })).toHaveAttribute(
      'href',
      '/compte/verification#identite',
    );
    await waitFor(() =>
      expect(
        within(submit).getByText(/Photos à ajouter : Arrière, Côté, Intérieur/),
      ).toBeInTheDocument(),
    );
    expect(
      within(submit).getByRole('button', { name: 'Envoyer pour vérification' }),
    ).toBeDisabled();
    expect(screen.getByRole('img', { name: 'Avant (photo principale)' })).toBeInTheDocument();
  });

  it('envoie les documents et passe l’annonce en vérification', async () => {
    const photos = (['FRONT', 'BACK', 'SIDE', 'INTERIOR'] as const).map((view, i) =>
      photo(view, i),
    );
    const stored = (n: number) => ({
      status: 201,
      body: {
        id: `0196a0f8-0000-7000-8000-00000000020${n}`,
        purpose: 'VEHICLE_DOCUMENT',
        contentType: 'application/pdf',
        size: 8,
        createdAt: '2026-11-29T08:00:00.000Z',
      },
    });
    const year = new Date().getUTCFullYear() + 1;
    const api = await renderWithUser(<VehicleDetail />, {
      user: owner,
      replies: {
        [`GET ${detailPath}`]: { status: 200, body: vehicle },
        [`GET ${detailPath}/photos`]: { status: 200, body: photos },
        'GET /api/v1/verification/me': {
          status: 200,
          body: { identity: { ...NONE, status: 'VERIFIED' }, driverLicense: NONE },
        },
        'POST /api/v1/files': [stored(1), stored(2), stored(3)],
        [`POST ${detailPath}/submit`]: { status: 200, body: { ...vehicle, status: 'IN_REVIEW' } },
      },
    });
    const submit = await screen.findByRole('region', { name: 'Envoyer pour vérification' });
    await within(submit).findByText('✓ Pièce d’identité vérifiée');
    const pdf = (name: string) => new File(['%PDF-1.7'], name, { type: 'application/pdf' });
    for (const label of ['Carte grise', 'Attestation d’assurance', 'Visite technique']) {
      fireEvent.change(
        within(submit).getByLabelText(new RegExp(`^${label}( \\*)?$`), { selector: 'input' }),
        {
          target: { files: [pdf(`${label}.pdf`)] },
        },
      );
      await within(submit).findByText(`${label}.pdf`);
    }
    await waitFor(() => expect(within(submit).getAllByText('Fichier envoyé')).toHaveLength(3));
    fireEvent.change(within(submit).getByLabelText(/Assurance valable jusqu’au/), {
      target: { value: `${year}-06-30` },
    });
    fireEvent.change(within(submit).getByLabelText(/Visite technique valable jusqu’au/), {
      target: { value: `${year}-03-31` },
    });
    fireEvent.click(within(submit).getByRole('button', { name: 'Envoyer pour vérification' }));

    expect(await screen.findByText(/En vérification : notre équipe examine/)).toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Envoyer pour vérification' }),
    ).not.toBeInTheDocument();
    expect(api.calls.find((c) => c.path === `${detailPath}/submit`)?.body).toEqual({
      insuranceExpiresOn: `${year}-06-30`,
      inspectionExpiresOn: `${year}-03-31`,
      documents: [
        { role: 'REGISTRATION_CERTIFICATE', fileId: '0196a0f8-0000-7000-8000-000000000201' },
        { role: 'INSURANCE', fileId: '0196a0f8-0000-7000-8000-000000000202' },
        { role: 'TECHNICAL_INSPECTION', fileId: '0196a0f8-0000-7000-8000-000000000203' },
      ],
    });
  });

  it('prévient qu’une nouvelle immatriculation renvoie l’annonce publiée en brouillon', async () => {
    const published = { ...vehicle, status: 'PUBLISHED' as const, publishedAt: vehicle.createdAt };
    await renderWithUser(<VehicleDetail />, {
      user: owner,
      replies: {
        [`GET ${detailPath}`]: { status: 200, body: published },
        [`GET ${detailPath}/photos`]: { status: 200, body: [] },
        [`PATCH ${detailPath}`]: {
          status: 200,
          body: {
            ...published,
            status: 'DRAFT',
            registrationNumber: 'AB 9999 RB',
            updatedAt: '2026-11-29T09:00:00.000Z',
          },
        },
      },
    });
    expect(await screen.findByText(/Publiée : l’annonce est visible/)).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: /^Immatriculation/ }), {
      target: { value: 'AB 9999 RB' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));
    expect(await screen.findByText(/Brouillon : ajoutez les photos/)).toBeInTheDocument();
    expect(
      screen.getByText(/Immatriculation modifiée : l’annonce est revenue en brouillon./),
    ).toBeInTheDocument();
  });

  it('archive une annonce après confirmation', async () => {
    Object.defineProperty(window, 'confirm', { value: vi.fn(() => true), configurable: true });
    await renderWithUser(<VehicleDetail />, {
      user: owner,
      replies: {
        [`GET ${detailPath}`]: { status: 200, body: vehicle },
        [`GET ${detailPath}/photos`]: { status: 200, body: [] },
        [`POST ${detailPath}/archive`]: { status: 200, body: { ...vehicle, status: 'ARCHIVED' } },
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Archiver' }));
    expect(await screen.findByText(/Archivée : l’annonce n’est plus proposée/)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Enregistrer les modifications' }),
    ).not.toBeInTheDocument();
  });

  describe('documents d’une annonce publiée', () => {
    const published = { ...vehicle, status: 'PUBLISHED' as const, publishedAt: vehicle.createdAt };
    const inDays = (days: number) => {
      const date = new Date();
      date.setUTCDate(date.getUTCDate() + days);
      return date.toISOString().slice(0, 10);
    };

    it('signale un document à renouveler et envoie les documents à jour', async () => {
      const stored = (n: number) => ({
        status: 201,
        body: {
          id: `0196a0f8-0000-7000-8000-00000000030${n}`,
          purpose: 'VEHICLE_DOCUMENT',
          contentType: 'application/pdf',
          size: 8,
          createdAt: '2026-11-29T08:00:00.000Z',
        },
      });
      const api = await renderWithUser(<VehicleDetail />, {
        user: owner,
        replies: {
          [`GET ${detailPath}`]: { status: 200, body: published },
          [`GET ${detailPath}/photos`]: { status: 200, body: [] },
          [`GET ${detailPath}/documents`]: {
            status: 200,
            body: {
              insuranceExpiresOn: inDays(10),
              inspectionExpiresOn: inDays(200),
              approvedAt: '2026-11-01T08:00:00.000Z',
              pendingRequest: null,
            },
          },
          'POST /api/v1/files': [stored(1), stored(2), stored(3)],
          [`POST ${detailPath}/documents`]: {
            status: 200,
            body: {
              insuranceExpiresOn: inDays(10),
              inspectionExpiresOn: inDays(200),
              approvedAt: '2026-11-01T08:00:00.000Z',
              pendingRequest: {
                id: '0196a0f8-0000-7000-8000-0000000003f1',
                submittedAt: '2026-11-30T09:00:00.000Z',
              },
            },
          },
        },
      });
      const card = await screen.findByRole('region', { name: 'Documents du véhicule' });
      expect(within(card).getByText(/à renouveler/)).toBeInTheDocument();

      const pdf = (name: string) => new File(['%PDF-1.7'], name, { type: 'application/pdf' });
      for (const label of ['Carte grise', 'Attestation d’assurance', 'Visite technique']) {
        fireEvent.change(
          within(card).getByLabelText(new RegExp(`^${label}( \\*)?$`), { selector: 'input' }),
          { target: { files: [pdf(`${label}.pdf`)] } },
        );
        await within(card).findByText(`${label}.pdf`);
      }
      await waitFor(() => expect(within(card).getAllByText('Fichier envoyé')).toHaveLength(3));
      fireEvent.change(within(card).getByLabelText(/Assurance valable jusqu’au/), {
        target: { value: inDays(365) },
      });
      fireEvent.change(within(card).getByLabelText(/Visite technique valable jusqu’au/), {
        target: { value: inDays(300) },
      });
      fireEvent.click(within(card).getByRole('button', { name: 'Envoyer les documents à jour' }));

      expect(
        await within(card).findByText(/L’annonce reste en ligne pendant l’examen\./),
      ).toBeInTheDocument();
      expect(
        api.calls.find((c) => c.method === 'POST' && c.path === `${detailPath}/documents`)?.body,
      ).toMatchObject({
        insuranceExpiresOn: inDays(365),
        inspectionExpiresOn: inDays(300),
      });
    });

    it('explique la suspension et propose les documents à jour', async () => {
      await renderWithUser(<VehicleDetail />, {
        user: owner,
        replies: {
          [`GET ${detailPath}`]: {
            status: 200,
            body: {
              ...published,
              status: 'SUSPENDED',
              suspendedAt: '2026-11-30T05:00:00.000Z',
              suspensionReason: 'L’assurance a expiré le 29 novembre 2026',
            },
          },
          [`GET ${detailPath}/photos`]: { status: 200, body: [] },
          [`GET ${detailPath}/documents`]: {
            status: 200,
            body: {
              insuranceExpiresOn: inDays(-1),
              inspectionExpiresOn: inDays(200),
              approvedAt: '2026-11-01T08:00:00.000Z',
              pendingRequest: null,
            },
          },
        },
      });
      expect(await screen.findByText(/Suspendue : l’annonce n’est plus visible/)).toHaveTextContent(
        '(L’assurance a expiré le 29 novembre 2026)',
      );
      const card = await screen.findByRole('region', { name: 'Documents du véhicule' });
      expect(within(card).getByText(/— expiré/)).toBeInTheDocument();
      expect(
        within(card).getByRole('button', { name: 'Envoyer les documents à jour' }),
      ).toBeInTheDocument();
    });
  });
});
