import PDFDocument from 'pdfkit';
import { formatFcfa } from '../bookings/booking-messages.js';
import type { ContractView } from './contracts.schemas.js';

// Les polices standard du PDF (WinAnsi) n'ont pas l'espace fine insécable des nombres en français.
const pdfText = (text: string) => text.replace(/[  ]/g, ' ');

const dateFormat = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const dateTimeFormat = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Africa/Porto-Novo',
});

const day = (iso: string) => dateFormat.format(new Date(`${iso}T00:00:00.000Z`));
const at = (iso: string | null) => (iso ? dateTimeFormat.format(new Date(iso)) : '—');

export function ownerLabel(contract: ContractView): string {
  const { owner } = contract;
  return owner.kind === 'AGENCY'
    ? `${owner.name} (${owner.city})${owner.verified ? ', agence vérifiée' : ''}${owner.representedBy ? `, représentée par ${owner.representedBy}` : ''}`
    : `${owner.firstName} ${owner.lastName}${owner.identityVerified ? ', identité vérifiée' : ''}`;
}

export function renterLabel(contract: ContractView): string {
  const { renter } = contract;
  const checks = [
    renter.identityVerified && 'identité',
    renter.driverLicenseVerified && !contract.period.withDriver && 'permis',
  ].filter(Boolean);
  return `${renter.firstName} ${renter.lastName}${checks.length > 0 ? `, ${checks.join(' et ')} vérifiés par Dohoun` : ''}`;
}

export function renderContractPdf(contract: ContractView): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margin: 56,
    info: {
      Title: `Contrat de location ${contract.reference}`,
      Author: 'Dohoun',
      Subject: `${contract.vehicle.make} ${contract.vehicle.model}`,
    },
  });
  const chunks: Buffer[] = [];
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const heading = (text: string) =>
    doc.moveDown(0.8).font('Helvetica-Bold').fontSize(12).text(pdfText(text)).moveDown(0.3);
  const line = (label: string, value: string) =>
    doc
      .font('Helvetica-Bold')
      .fontSize(10)
      .text(`${pdfText(label)} : `, { continued: true })
      .font('Helvetica')
      .text(pdfText(value));

  doc.font('Helvetica-Bold').fontSize(18).text('Contrat de location de véhicule');
  doc
    .font('Helvetica')
    .fontSize(10)
    .fillColor('#555555')
    .text(
      pdfText(
        `Réservation ${contract.reference} · modèle n° ${contract.templateVersion}${contract.frozenAt ? ` · figé le ${at(contract.frozenAt)}` : ' · projet'}`,
      ),
    )
    .fillColor('#000000');

  heading('Parties');
  line(
    contract.owner.kind === 'AGENCY' ? 'Loueur (agence)' : 'Loueur (propriétaire)',
    ownerLabel(contract),
  );
  line('Locataire', renterLabel(contract));

  heading('Véhicule et période');
  const { vehicle, period } = contract;
  line('Véhicule', `${vehicle.make} ${vehicle.model} ${vehicle.year}, ${vehicle.color}`);
  line('Immatriculation', vehicle.registrationNumber);
  line('Remise', `${vehicle.district}, ${vehicle.city}`);
  line(
    'Période',
    `du ${day(period.startsOn)} au ${day(period.endsOn)} (${period.days} jour${period.days > 1 ? 's' : ''}), ${period.withDriver ? 'avec chauffeur' : 'sans chauffeur'}`,
  );

  if (contract.price) {
    heading('Prix');
    const { price } = contract;
    line(
      'Location',
      `${period.days} × ${formatFcfa(price.dailyPrice)} = ${formatFcfa(price.baseAmount)}`,
    );
    if (price.discountAmount > 0) {
      line(`Réduction (${price.discountPercent} %)`, `− ${formatFcfa(price.discountAmount)}`);
    }
    if (price.driverAmount > 0) line('Chauffeur', formatFcfa(price.driverAmount));
    line('Prix de la location', formatFcfa(price.totalAmount));
    line('Caution', formatFcfa(price.depositAmount));
  }

  heading('Conditions');
  contract.clauses.forEach((clause, index) => {
    doc
      .font('Helvetica-Bold')
      .fontSize(10)
      .text(pdfText(`${index + 1}. ${clause.title}`))
      .font('Helvetica')
      .text(pdfText(clause.text), { align: 'justify' })
      .moveDown(0.4);
  });

  heading('Acceptations');
  const { acceptances } = contract;
  line(
    'Loueur',
    acceptances.owner.at
      ? `a accepté la demande le ${at(acceptances.owner.at)}${acceptances.owner.by ? ` (${acceptances.owner.by})` : ''}`
      : 'en attente',
  );
  line(
    'Locataire',
    acceptances.renter.at ? `a payé le ${at(acceptances.renter.at)}` : 'en attente',
  );
  if (contract.cancelledAt)
    line('Annulation', `réservation annulée le ${at(contract.cancelledAt)}`);

  if (contract.sha256) {
    doc
      .moveDown(1)
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#555555')
      .text(`Empreinte SHA-256 du contrat : ${contract.sha256}`);
  }
  doc.end();
  return done;
}
