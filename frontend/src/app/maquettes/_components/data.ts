export interface MockVehicle {
  id: string;
  make: string;
  model: string;
  year: number;
  category: string;
  city: string;
  district: string;
  dailyPrice: number;
  seats: number;
  transmission: string;
  fuel: string;
  driver: 'Sans chauffeur' | 'Avec chauffeur' | 'Avec ou sans chauffeur';
  rating: number;
  reviews: number;
  owner: string;
  ownerKind: 'Particulier' | 'Agence';
}

export const vehicles: MockVehicle[] = [
  {
    id: 'corolla',
    make: 'Toyota',
    model: 'Corolla',
    year: 2018,
    category: 'Berline',
    city: 'Cotonou',
    district: 'Cadjèhoun',
    dailyPrice: 25_000,
    seats: 5,
    transmission: 'Automatique',
    fuel: 'Essence',
    driver: 'Avec ou sans chauffeur',
    rating: 4.8,
    reviews: 23,
    owner: 'Koffi A.',
    ownerKind: 'Particulier',
  },
  {
    id: 'rav4',
    make: 'Toyota',
    model: 'RAV4',
    year: 2020,
    category: 'SUV',
    city: 'Cotonou',
    district: 'Haie Vive',
    dailyPrice: 40_000,
    seats: 5,
    transmission: 'Automatique',
    fuel: 'Essence',
    driver: 'Avec ou sans chauffeur',
    rating: 4.9,
    reviews: 41,
    owner: 'Houénou Auto',
    ownerKind: 'Agence',
  },
  {
    id: 'accent',
    make: 'Hyundai',
    model: 'Accent',
    year: 2017,
    category: 'Citadine',
    city: 'Cotonou',
    district: 'Fidjrossè',
    dailyPrice: 18_000,
    seats: 5,
    transmission: 'Manuelle',
    fuel: 'Essence',
    driver: 'Sans chauffeur',
    rating: 4.6,
    reviews: 12,
    owner: 'Aristide K.',
    ownerKind: 'Particulier',
  },
  {
    id: 'prado',
    make: 'Toyota',
    model: 'Land Cruiser Prado',
    year: 2019,
    category: '4×4',
    city: 'Cotonou',
    district: 'Akpakpa',
    dailyPrice: 75_000,
    seats: 7,
    transmission: 'Automatique',
    fuel: 'Diesel',
    driver: 'Avec chauffeur',
    rating: 5,
    reviews: 9,
    owner: 'Houénou Auto',
    ownerKind: 'Agence',
  },
  {
    id: 'hiace',
    make: 'Toyota',
    model: 'Hiace',
    year: 2016,
    category: 'Minibus',
    city: 'Abomey-Calavi',
    district: 'Godomey',
    dailyPrice: 60_000,
    seats: 15,
    transmission: 'Manuelle',
    fuel: 'Diesel',
    driver: 'Avec chauffeur',
    rating: 4.7,
    reviews: 18,
    owner: 'Bénin Transport Services',
    ownerKind: 'Agence',
  },
  {
    id: 'picanto',
    make: 'Kia',
    model: 'Picanto',
    year: 2021,
    category: 'Citadine',
    city: 'Cotonou',
    district: 'Gbégamey',
    dailyPrice: 15_000,
    seats: 4,
    transmission: 'Automatique',
    fuel: 'Essence',
    driver: 'Sans chauffeur',
    rating: 4.5,
    reviews: 7,
    owner: 'Mireille D.',
    ownerKind: 'Particulier',
  },
];

export const featured = vehicles[0]!;

export const booking = {
  reference: 'DOH-24K7-Q9',
  vehicle: featured,
  start: 'sam. 12 déc. 2026, 9 h 00',
  end: 'sam. 19 déc. 2026, 9 h 00',
  days: 7,
  pickup: 'Cadjèhoun, Cotonou — devant la pharmacie Camp Guézo',
  renter: 'Rodrigue Agossou',
  owner: 'Koffi Adjovi',
  deposit: 100_000,
  weeklyDiscount: 10,
  commissionRate: 10,
};

export const inspectionPhotos = [
  'Avant',
  'Arrière',
  'Côté gauche',
  'Côté droit',
  'Intérieur avant',
  'Intérieur arrière',
  'Compteur',
  'Jauge de carburant',
];

export const bookingSteps = ['Demande', 'Accord', 'Paiement', 'Confirmée'];

export const bookingPrice = (() => {
  const base = booking.days * featured.dailyPrice;
  const discount = Math.round((base * booking.weeklyDiscount) / 100);
  const total = base - discount;
  const commission = Math.round((total * booking.commissionRate) / 100);
  return { base, discount, total, commission, net: total - commission };
})();

export const cities = ['Cotonou', 'Abomey-Calavi', 'Porto-Novo', 'Ouidah', 'Parakou', 'Bohicon'];

export const reviews = [
  {
    author: 'Aïcha B.',
    date: 'novembre 2026',
    rating: 5,
    text: 'Voiture propre et ponctuelle à Cadjèhoun. Koffi a pris le temps de faire l’état des lieux avec moi.',
  },
  {
    author: 'Serge T.',
    date: 'octobre 2026',
    rating: 5,
    text: 'Climatisation au top pour aller à Ouidah. Je relouerai sans hésiter.',
  },
  {
    author: 'Nadège H.',
    date: 'septembre 2026',
    rating: 4,
    text: 'Bon véhicule, remise un peu en retard (20 min) mais propriétaire prévenant.',
  },
];
