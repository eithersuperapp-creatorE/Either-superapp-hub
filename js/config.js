/**
 * config.js — Satu-satunya berkas yang perlu Anda edit untuk menyambungkan frontend ke backend.
 * Isi GAS_URL dengan URL Web App Apps Script (berakhiran /exec).
 * Aman dipublikasikan: URL ini memang publik; semua akses tetap dicek di server.
 */
window.EITHER_CONFIG = {
  GAS_URL:
    "https://script.google.com/macros/s/AKfycbyRB_jcQXDtSw90TiA7GMbg7_F4W-2ZgnMgFQXcMI8ZhtMmB-dohHN2EsZL8fBi0587NA/exec",
  // Awalan kunci localStorage. Naikkan versinya bila bentuk data cache berubah (cache lama otomatis tak terpakai).
  LS_PREFIX: "either:v1:",
  // Pengaturan di bawah ini hanya untuk pengembangan lokal (diabaikan di domain lain).
  DEV_HOSTS: ["localhost", "127.0.0.1"],
};
(function () {
  var c = window.EITHER_CONFIG,
    h = location.hostname;
  if (c.DEV_HOSTS.indexOf(h) > -1) {
    var q = new URLSearchParams(location.search).get("gas");
    if (q) c.GAS_URL = q;
  }
})();
