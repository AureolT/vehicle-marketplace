import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { ListingSummary } from '@/lib/api/server';
import { ListingCard } from './listing-card';

const listing: ListingSummary = {
  id: '0196a0f8-0000-7000-8000-0000000000a1',
  make: 'Toyota',
  model: 'RAV4',
  year: 2019,
  category: 'SUV',
  transmission: 'AUTOMATIC',
  fuel: 'PETROL',
  seats: 5,
  airConditioning: true,
  city: { id: '0196a0f8-0000-7000-8000-0000000c0001', name: 'Cotonou', slug: 'cotonou' },
  district: 'Fidjrossè',
  currency: 'XOF',
  dailyPrice: 25000,
  driverOption: 'BOTH',
  driverDailyPrice: 10000,
  coverPhoto: {
    url: '/api/v1/vehicle-photos/p1',
    thumbnailUrl: '/api/v1/vehicle-photos/p1?taille=miniature',
    view: 'FRONT',
  },
  publisher: {
    kind: 'OWNER',
    displayName: 'Koffi Z.',
    badge: 'Identité vérifiée',
    profileId: '0193a000-0000-7000-8000-000000000002',
  },
  rating: {
    count: 0,
    average: null,
    vehicleAverage: null,
    punctualityAverage: null,
    communicationAverage: null,
  },
  quote: null,
  publishedAt: '2026-11-29T08:00:00.000Z',
};

describe('carte d’un résultat', () => {
  it('montre la miniature, le lieu, le prix par jour et le propriétaire vérifié', () => {
    render(
      <ul>
        <ListingCard listing={listing} />
      </ul>,
    );
    const link = screen.getByRole('link', { name: /Toyota RAV4/ });
    expect(link).toHaveAttribute('href', `/vehicules/${listing.id}`);
    expect(screen.getByRole('img', { name: 'Toyota RAV4' })).toHaveAttribute(
      'src',
      '/api/v1/vehicle-photos/p1?taille=miniature',
    );
    expect(link).toHaveTextContent('Fidjrossè, Cotonou');
    expect(link).toHaveTextContent('Chauffeur possible');
    expect(link).toHaveTextContent(/25\s000 FCFA \/ jour/);
    expect(link).toHaveTextContent('Identité vérifiée · Koffi Z.');
  });

  it('ajoute le prix total et garde les dates dans le lien vers la fiche', () => {
    render(
      <ul>
        <ListingCard
          listing={{
            ...listing,
            quote: {
              days: 7,
              rentalAmount: 175000,
              discountPercent: 10,
              discountAmount: 17500,
              driverAmount: 0,
              totalAmount: 157500,
              depositAmount: 100000,
              withDriver: false,
            },
          }}
          dates={{ startsOn: '2026-12-12', endsOn: '2026-12-18' }}
        />
      </ul>,
    );
    const link = screen.getByRole('link', { name: /Toyota RAV4/ });
    expect(link).toHaveAttribute(
      'href',
      `/vehicules/${listing.id}?debut=2026-12-12&fin=2026-12-18`,
    );
    expect(link).toHaveTextContent(/157\s500 FCFA pour 7 jours/);
  });
});
