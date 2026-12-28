const { resolveCanalByPhoneNumberId } = require('./canalWhatsapp');

describe('resolveCanalByPhoneNumberId', () => {
  test('devuelve la ciudad vinculada al phone_number_id', async () => {
    const canal = await resolveCanalByPhoneNumberId(' 1548756301654684 ', {
      findProfile: async (id) => {
        expect(id).toBe('1548756301654684');
        return {
          phone_number_id: '1548756301654684',
          city_id: 7,
          display_phone: '+52 1 618 397 3612',
          ciudad: { id: 7, nombre: 'Durango' },
        };
      },
    });

    expect(canal).toEqual({
      phone_number_id: '1548756301654684',
      city_id: 7,
      city_name: 'Durango',
      display_phone: '+52 1 618 397 3612',
    });
  });

  test('devuelve null si el número no está vinculado', async () => {
    const canal = await resolveCanalByPhoneNumberId('000', {
      findProfile: async () => null,
    });
    expect(canal).toBeNull();
  });
});
