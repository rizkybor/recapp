const { withEntitlementsPlist } = require('expo/config-plugins');

/**
 * Recapp hanya memakai notifikasi lokal. Izin push yang ditambahkan expo-notifications dibuang,
 * karena akun Apple gratis tidak bisa menandatangani aplikasi yang memilikinya.
 */
module.exports = (config) =>
  withEntitlementsPlist(config, (c) => {
    delete c.modResults['aps-environment'];
    return c;
  });
