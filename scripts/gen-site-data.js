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

  // RSS 2.0 feed for the threat feed (syndication, no account needed)
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const site = 'https://apatheticmioz.github.io/clawguard/';
  const items = incidents.map((i) => {
    const src = i.sources && i.sources[0] ? i.sources[0].url : site + '#feed';
    const pub = new Date(i.date.replace(/^(\d{4})(-\d{2})?$/, '$1$2-01') + 'T09:00:00Z');
    return [
      '    <item>',
      `      <title>${esc(i.title)}</title>`,
      `      <link>${esc(src)}</link>`,
      `      <guid isPermaLink="false">clawguard-${esc(i.id)}</guid>`,
      `      <pubDate>${pub.toUTCString()}</pubDate>`,
      `      <description>${esc(i.summary)}</description>`,
      '    </item>',
    ].join('\n');
  }).join('\n');
  const feed = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0">',
    '  <channel>',
    '    <title>ClawGuard agent threat feed</title>',
    `    <link>${site}</link>`,
    '    <description>Incidents, CVEs and research that bite AI agent configs, skills and MCP servers. Curated, primary-sourced.</description>',
    '    <language>en</language>',
    `    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>`,
    items,
    '  </channel>',
    '</rss>',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(root, 'docs', 'feed.xml'), feed);
  console.log(`generated docs/feed.xml (${incidents.length} items)`);
} else {
  console.log(`generated docs/data/rules.json (${rules.length} rules); no data/incidents.json found`);
}