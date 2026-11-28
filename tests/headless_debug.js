// Test headless de la page de debug avec jsdom
const { JSDOM } = require('jsdom');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'debug.html'), 'utf8');

const dom = new JSDOM(html, {
  url: 'http://localhost:8080/',
  runScripts: 'dangerously',
  resources: 'usable',
  pretendToBeVisual: true,
});

// Attendre que les scripts se chargent
dom.window.addEventListener('load', () => {
  setTimeout(() => {
    const log = dom.window.document.getElementById('log').textContent;
    console.log(log);
    process.exit(0);
  }, 2000);
});

setTimeout(() => {
  const log = dom.window.document.getElementById('log')?.textContent || 'TIMEOUT';
  console.log(log);
  process.exit(0);
}, 5000);
