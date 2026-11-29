import { BadRequestException, Injectable } from '@nestjs/common';
import type { City } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const toCityDto = ({ id, name, slug }: Pick<City, 'id' | 'name' | 'slug'>) => ({
  id,
  name,
  slug,
});

@Injectable()
export class CitiesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(countryCode: string) {
    const cities = await this.prisma.city.findMany({
      where: { countryCode, active: true },
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
    });
    return cities.map(toCityDto);
  }

  // Une annonce ne peut être rattachée qu'à une ville proposée, dans le pays de l'annonce.
  async requireActive(cityId: string, countryCode: string): Promise<City> {
    const city = await this.prisma.city.findFirst({
      where: { id: cityId, countryCode, active: true },
    });
    if (!city) throw new BadRequestException('cityId: choisissez une ville de la liste');
    return city;
  }
}
