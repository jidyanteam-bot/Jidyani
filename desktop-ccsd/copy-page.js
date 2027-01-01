// Copies the built page (../ccsd-app/dist) into the Windows app.
const fs = require('fs'), path = require('path');
const from = path.join(__dirname, '..', 'ccsd-app', 'dist'), to = path.join(__dirname, 'app');
fs.rmSync(to, { recursive: true, force: true });
fs.cpSync(from, to, { recursive: true });
