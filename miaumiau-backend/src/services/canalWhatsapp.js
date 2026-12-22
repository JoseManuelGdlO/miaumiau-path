const { CityWhatsappProfile } = require('../models');

async function resolveCanalByPhoneNumberId(phoneNumberId, deps = {}) {
  const id = String(phoneNumberId || '').trim();
  if (!id) return null;

  const findProfile = deps.findProfile || ((lineId) => CityWhatsappProfile.findOne({
    where: { phone_number_id: lineId },
    include: [{ association: 'ciudad', attributes: ['id', 'nombre'], required: false }],
  }));

  const profile = await findProfile(id);
  if (!profile?.phone_number_id || !profile.city_id) return null;

  return {
    phone_number_id: String(profile.phone_number_id),
    city_id: Number(profile.city_id),
    city_name: profile.ciudad?.nombre || null,
    display_phone: profile.display_phone || null,
  };
}

module.exports = { resolveCanalByPhoneNumberId };
