const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const catalogPaths = [
  path.join(root, 'public/data/parfums_source.json'),
  path.join(root, 'public/data/parfums.json'),
];

// Prix boutique de référence des 25 nouveautés de décembre 2026.
// Les testeurs reprennent le prix public du flacon standard équivalent.
const pricesByName = new Map([
  ['Bvlgari Man Glacial Essence 100ml Eau De Parfum + Miniature 15ml', 141],
  ['Bvlgari Man In Black 100ml Eau De Parfum + Miniature 15ml', 179],
  ['Bvlgari Man Rain Essence 100ml Eau De Parfum + Miniature 15ml', 179],
  ['Bvlgari Rose Goldea Blossom Delight 75ml Eau De Parfum + Miniature 15ml', 147],
  ['Cartier Eau De Cartier 30ml Eau De Toilette (Format Testeur)', 54],
  ['Cartier So Pretty 30ml Eau De Parfum (Format Testeur)', 45.12],
  ['Chloé Love Story 75ml Eau De Parfum', 129],
  ['Chopard Tobacco Malaki 80ml Eau De Parfum', 119],
  ['Dior Privé Sakura 125ml Eau De Parfum (Format Testeur)', 349.9],
  ['Elie Saab Le Parfum 90ml Eau De Parfum (Format Testeur)', 132],
  ['Francesco Smalto Full Choke 50ml Eau De Toilette (Format Testeur)', 26.9],
  ['Hermes Collection Hermessence Épices Marines 100ml Eau De Toilette (Format Testeur /Sans Bouchon)', 310],
  ['Hugo Boss The Scent 100ml Eau De Toilette + Déodorant 75ml', 100],
  ['Lancome La Vie Est Belle Vanille Nude 100ml Eau De Parfum (Format Testeur)', 150],
  ['Maison Francis Kurkdjian Baccarat Rouge 200ml Eau De Parfum', 525],
  ['Maison Francis Kurkdjian Oud 70ml Eau De Parfum (Format Testeur) (Sans Bouchon)', 255],
  ['Nina Ricci Nina Rouge Crush 80ml Eau De Parfum', 132],
  ['Parfums De Marly Castley 125ml Eau De Parfum (Format Testeur)', 285],
  ['Reminiscence Lady Rem 100ml Eau De Parfum', 102],
  ['Reminiscence Lady Rem 60ml Eau De Parfum', 82],
  ['Rosendo Mateu N°7 100ml Eau De Parfum', 190],
  ['Rosendo Mateu N°9 100ml Eau De Parfum', 190],
  ['Yves Saint Laurent Blouse Impertinent Rose 125ml Eau De Parfum', 320],
  ['Yves Saint Laurent Capeline 125ml Eau De Parfum (Format Testeur)', 320],
  ['Yves Saint Laurent Lavallière 125ml Eau De Parfum', 320],
]);

for (const catalogPath of catalogPaths) {
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  const names = new Set(catalog.map((item) => item.nom));
  const missingNames = [...pricesByName.keys()].filter((name) => !names.has(name));

  if (missingNames.length > 0) {
    throw new Error(
      `${path.relative(root, catalogPath)}: références introuvables: ${missingNames.join(', ')}`,
    );
  }

  let updated = 0;

  for (const item of catalog) {
    const price = pricesByName.get(item.nom);
    if (price === undefined) continue;
    if (!(price > Number(item.prix))) {
      throw new Error(`${item.nom}: prix boutique ${price} invalide pour un prix de vente de ${item.prix}`);
    }

    item.prix_boutique = price;
    updated++;
  }

  fs.writeFileSync(catalogPath, `${JSON.stringify(catalog, null, 2)}\n`);
  console.log(`${path.relative(root, catalogPath)}: ${updated} prix boutique mis à jour`);
}
