const fs = require('fs');
if (!process.env.CI) { fs.mkdirSync('.hooks', { recursive: true }); fs.writeFileSync('.hooks/pre-commit', 'npm test\n'); }
