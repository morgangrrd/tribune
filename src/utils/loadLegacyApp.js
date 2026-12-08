export async function loadLegacyApp() {
  await import('../data/sports.js');
  await import('../legacy/app.js');
}