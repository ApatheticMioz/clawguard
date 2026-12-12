'use strict';

// Generates the site data (docs/data/*.json) from canonical sources.
// Run: npm run gen

const fs = require('fs');
const path = require('path');
const { RULES } = require('../src/rules');

const root = path.join(__dirname, '..');
const outDir = path.join(root, 'docs', 'data');
fs.mkdirSync(outDir, { recursive: true });

const rules = Object.entries(RULES)
  .map(([id, r]) => ({ id, severity: r.severity, title: r.title, why: r.why, fix: r.fix }))
  .sort((a, b) => a.id.localeCompare(b.id));

fs.writeFileSync(path.join(outDir, 'rules.json'), JSON.stringify(rules, null, 2) + '\n');

const incidentsPath = path.join(root, 'data', 'incidents.json');
if (fs.existsSync(incidentsPath)) {
  const incidents = JSON.parse(fs.readFileSync(incidentsPath, 'utf8'));
  fs.writeFileSync(path.join(outDir, 'incidents.json'), JSON.stringify(incidents, null, 2) + '\n');
  console.log(`generated docs/data/rules.json (${rules.length} rules) + incidents.json (${incidents.length} incidents)`);
} else {
  console.log(`generated docs/data/rules.json (${rules.length} rules); no data/incidents.json found`);
}