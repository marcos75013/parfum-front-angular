const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');

const projectRoot = path.join(__dirname, '..');
const dataDir = path.join(projectRoot, 'public/data');
const placeholder = '/images/parfums/placeholder-parfum.png';

function parseArgs(argv) {
  const args = {};

  for (let index = 0; index < argv.length; index += 2) {
    const key = argv[index];
    const value = argv[index + 1];

    if (!key?.startsWith('--') || !value) {
      throw new Error('Arguments attendus : --input <fichier.xlsx> --month <Mois Année>');
    }

    args[key.slice(2)] = value;
  }

  if (!args.input || !args.month) {
    throw new Error('Arguments requis : --input <fichier.xlsx> --month <Mois Année>');
  }

  return args;
}

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘´`]/g, "'")
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function expandConcentrations(value) {
  return String(value || '')
    .replace(/\bEdp\b/gi, 'Eau De Parfum')
    .replace(/\bEdt\b/gi, 'Eau De Toilette')
    .replace(/\bEdc\b/gi, 'Eau De Cologne');
}

function cleanProductName(value) {
  return expandConcentrations(value)
    .replace(/\u00a0/g, ' ')
    .replace(/\bTesteur\s*\(\s*Format Testeur\s*\)/gi, '(Format Testeur)')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\s+/g, ' ')
    .trim();
}

function identityName(value) {
  return normalizeText(expandConcentrations(value))
    .replace(/\s*\+\s*/g, ' + ')
    .replace(/\bforma testeur\b/g, 'format testeur')
    .replace(/\btesteur\s*\(format testeur\)/g, 'format testeur')
    .replace(/\((avec bouchon|sans bouchon)\)/g, ' ')
    .replace(/\bcolletion\b/g, 'collection')
    .replace(/\bgentlemen society\b/g, 'gentleman society')
    .replace(/\bkenzo by flower\b/g, 'kenzo flower')
    .replace(/\bchopard collection miel d'arabie\b/g, "chopard miel d'arabie")
    .replace(/\blancome lancome\b/g, 'lancome')
    .replace(/\bpaco rabanne paco rabanne rabanne\b/g, 'paco rabanne')
    .replace(/\bpaco rabanne paco olympea\b/g, 'paco rabanne olympea')
    .replace(/\bpaco rabanne million gold 100ml eau de parfum intense\b/g, 'paco rabanne million gold 100ml eau de parfum')
    .replace(/\bmini\b/g, 'miniature')
    .replace(/\bminiature (\d+(?:[,.]\d+)?)ml eau de (parfum|toilette)\b/g, 'miniature $1ml')
    .replace(/\+ (\d+(?:[,.]\d+)?)ml eau de (parfum|toilette)\b/g, '+ $1ml')
    .replace(/\b(\d+)x\s+(\d+)ml\b/g, '$1x$2ml')
    .replace(/\(=\s*\d+ml\)/g, ' ')
    .replace(/\bavenue(\d+)ml\b/g, 'avenue $1ml')
    .replace(/\b125ml est\b/g, '125ml eau de toilette')
    .replace(/\btiziana terenzi kirke 100ml eau de parfum\b/g, 'tiziana terenzi kirke 100ml extrait de parfum')
    .replace(/\s+/g, ' ')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .trim();
}

function exactKey(product) {
  return `${identityName(product.nom)}|${normalizeText(product.genre)}`;
}

function validPrice(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(String(value).replace(',', '.'));
  return Number.isFinite(number) && number > 0 ? number : null;
}

function inferType(name) {
  const normalized = normalizeText(name);

  if (normalized.includes('testeur') || normalized.includes('tester')) {
    return 'testeur';
  }

  const coffretKeywords = [
    'coffret',
    'decouverte',
    'discovery',
    'travel',
    'trousse',
    'miniature',
    'gel douche',
    'lait',
    'deodorant',
    'creme',
    'mascara',
    'huile',
    'savon',
    'pochette',
    'sac bandouliere',
    'recharge',
    '3x',
    '4x',
    '5x',
    '8x',
    '10x',
    '+',
  ];

  return coffretKeywords.some((keyword) => normalized.includes(keyword))
    ? 'coffret'
    : 'standard';
}

function readJsonIfPresent(filePath) {
  if (!fs.existsSync(filePath)) return [];

  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return Array.isArray(parsed) ? parsed : [];
}

function addToIndexes(product, indexes) {
  if (!product?.nom) return;

  const key = exactKey(product);
  const nameKey = identityName(product.nom);

  if (!indexes.exact.has(key)) indexes.exact.set(key, product);
  if (!indexes.byName.has(nameKey)) indexes.byName.set(nameKey, []);
  indexes.byName.get(nameKey).push(product);
}

function findMatch(product, indexes) {
  const exact = indexes.exact.get(exactKey(product));
  if (exact) return exact;

  const sameName = indexes.byName.get(identityName(product.nom)) || [];

  if (sameName.length === 1) return sameName[0];

  if (sameName.length > 1) {
    return sameName.find((candidate) => validPrice(candidate.prix) === product.prix)
      || sameName[0];
  }

  return null;
}

function deduplicateProducts(products) {
  const result = [];
  const seen = new Set();
  const duplicates = [];

  for (const product of products) {
    const key = exactKey(product);

    if (seen.has(key)) {
      duplicates.push(product);
      continue;
    }

    seen.add(key);
    result.push(product);
  }

  return { products: result, duplicates };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const inputPath = path.resolve(args.input);
  const sourcePath = path.join(dataDir, 'parfums_source.json');
  const finalPath = path.join(dataDir, 'parfums.json');

  if (!fs.existsSync(inputPath)) {
    throw new Error(`Fichier Excel introuvable : ${inputPath}`);
  }

  const workbook = XLSX.readFile(inputPath, { cellStyles: false });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(firstSheet, {
    header: 1,
    defval: null,
    raw: true,
    blankrows: false,
  });

  const invalidRows = [];
  const imported = [];
  let currentBrand = '';

  for (let index = 0; index < rows.length; index += 1) {
    const [rawName, rawGender, rawPrice] = rows[index];
    const name = cleanProductName(rawName);
    const gender = String(rawGender || '').trim();
    const price = validPrice(rawPrice);

    if (!name) continue;
    if (!rawGender && rawPrice === null) {
      currentBrand = name;
      continue;
    }

    if (!currentBrand || !['Homme', 'Femme', 'Mixte'].includes(gender) || price === null) {
      invalidRows.push({ row: index + 1, values: rows[index] });
      continue;
    }

    imported.push({ nom: name, marque: currentBrand, genre: gender, prix: price });
  }

  if (invalidRows.length > 0) {
    throw new Error(`Le fichier contient ${invalidRows.length} ligne(s) produit invalide(s).`);
  }

  const deduplicated = deduplicateProducts(imported);
  const currentSource = readJsonIfPresent(sourcePath);
  const currentFinal = readJsonIfPresent(finalPath);
  const currentIndexes = { exact: new Map(), byName: new Map() };
  const historyIndexes = { exact: new Map(), byName: new Map() };

  // Le catalogue final passe avant la source car il contient les images validées.
  for (const product of currentFinal) addToIndexes(product, currentIndexes);
  for (const product of currentSource) addToIndexes(product, currentIndexes);

  const historyFiles = [
    'public/data/parfums_backup_ok.json',
    'public/data/parfums_with_type_septembre_2026.json',
    'public/data/parfums_with_type_juillet_2026_with_images.json',
    'public/data/parfums_with_type_juin_2026_with_images.json',
    'backups/novembre-2026/parfums.json',
    'backups/novembre-2026/parfums_source.json',
  ];

  for (const relativePath of historyFiles) {
    for (const product of readJsonIfPresent(path.join(projectRoot, relativePath))) {
      addToIndexes(product, historyIndexes);
    }
  }

  const report = {
    month: args.month,
    input: path.basename(inputPath),
    importedRows: imported.length,
    duplicateRowsRemoved: deduplicated.duplicates.map((item) => item.nom),
    products: 0,
    retained: [],
    newProducts: [],
    removedProducts: [],
    priceChanges: [],
    missingShopPrices: [],
    placeholders: [],
  };

  const nextCatalog = deduplicated.products.map((incoming) => {
    const currentMatch = findMatch(incoming, currentIndexes);
    const historicalMatch = currentMatch ? null : findMatch(incoming, historyIndexes);
    const metadataMatch = currentMatch || historicalMatch;
    const isNew = !currentMatch;
    const shopPriceCandidate = validPrice(metadataMatch?.prix_boutique);
    const shopPrice = shopPriceCandidate !== null && shopPriceCandidate > incoming.prix
      ? shopPriceCandidate
      : null;
    const image = metadataMatch?.image && !String(metadataMatch.image).includes('placeholder-parfum')
      ? metadataMatch.image
      : placeholder;

    const product = {
      nom: incoming.nom,
      marque: incoming.marque,
      genre: incoming.genre,
      prix: incoming.prix,
      prix_boutique: shopPrice,
      type: inferType(incoming.nom),
      image,
      nouveaute: isNew,
      moisNouveaute: isNew ? args.month : null,
    };

    if (isNew) report.newProducts.push(product.nom);
    else report.retained.push(product.nom);

    if (currentMatch && validPrice(currentMatch.prix) !== incoming.prix) {
      report.priceChanges.push({
        nom: product.nom,
        ancienPrix: validPrice(currentMatch.prix),
        nouveauPrix: incoming.prix,
      });
    }

    if (shopPrice === null) report.missingShopPrices.push(product.nom);
    if (image === placeholder) report.placeholders.push(product.nom);

    return product;
  });

  const nextKeys = new Set(nextCatalog.map(exactKey));
  report.removedProducts = currentSource
    .filter((product) => !nextKeys.has(exactKey(product)))
    .map((product) => product.nom);
  report.products = nextCatalog.length;

  const reportSlug = normalizeText(args.month).replace(/[^a-z0-9]+/g, '-');
  const reportPath = path.join(projectRoot, `catalogue-${reportSlug}-rapport.json`);
  const tmpPath = `${sourcePath}.tmp`;

  fs.writeFileSync(tmpPath, JSON.stringify(nextCatalog, null, 2), 'utf8');
  fs.renameSync(tmpPath, sourcePath);
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf8');

  console.log('Catalogue source importé');
  console.log(`Produits                  : ${report.products}`);
  console.log(`Doublons retirés          : ${report.duplicateRowsRemoved.length}`);
  console.log(`Références conservées     : ${report.retained.length}`);
  console.log(`Nouveautés                : ${report.newProducts.length}`);
  console.log(`Références retirées       : ${report.removedProducts.length}`);
  console.log(`Changements de prix       : ${report.priceChanges.length}`);
  console.log(`Prix boutique manquants   : ${report.missingShopPrices.length}`);
  console.log(`Images placeholder        : ${report.placeholders.length}`);
  console.log(`Rapport                    : ${reportPath}`);
}

try {
  main();
} catch (error) {
  console.error(`Erreur d'import : ${error.message}`);
  process.exit(1);
}
