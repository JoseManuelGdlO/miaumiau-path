'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('city_whatsapp_profiles', 'catalog_id', {
      type: Sequelize.STRING(64),
      allowNull: true
    });
    await queryInterface.addColumn('city_whatsapp_profiles', 'catalog_sync_error', {
      type: Sequelize.TEXT,
      allowNull: true
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('city_whatsapp_profiles', 'catalog_sync_error');
    await queryInterface.removeColumn('city_whatsapp_profiles', 'catalog_id');
  }
};
