import express from 'express';
import { readFileSync, readdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 4000;

const QUESTIONNAIRES_DIR = join(__dirname, 'questionnaires');

// Base URL for canonical references (change in production)
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;

// Load all questionnaires from the questionnaires folder
function loadQuestionnaires() {
  const questionnaires = new Map();

  if (!existsSync(QUESTIONNAIRES_DIR)) {
    console.warn('No questionnaires directory found');
    return questionnaires;
  }

  const files = readdirSync(QUESTIONNAIRES_DIR).filter(f => f.endsWith('.json'));

  for (const file of files) {
    try {
      const content = readFileSync(join(QUESTIONNAIRES_DIR, file), 'utf-8');
      const questionnaire = JSON.parse(content);

      // Use the id from the questionnaire, or derive from filename
      const id = questionnaire.id || file.replace('.json', '');
      questionnaires.set(id, questionnaire);

      console.log(`Loaded questionnaire: ${id}`);
    } catch (err) {
      console.error(`Failed to load ${file}:`, err.message);
    }
  }

  return questionnaires;
}

let questionnaires = loadQuestionnaires();

// Reload questionnaires on each request in dev mode
function getQuestionnaire(id) {
  if (process.env.NODE_ENV !== 'production') {
    questionnaires = loadQuestionnaires();
  }
  return questionnaires.get(id);
}

// HTML template for rendering questionnaire with Tiro SDK
function renderHTML(questionnaire) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${questionnaire.title || questionnaire.id} - BCR Questionnaire Registry</title>
  <link rel="stylesheet" href="https://cdn.tiro.health/sdk/latest/tiro-web-sdk.css">
  <script src="https://cdn.tiro.health/sdk/latest/tiro-web-sdk.iife.js"></script>
  <style>
    body {
      font-family: system-ui, -apple-system, sans-serif;
      margin: 0;
      padding: 2rem;
      background: #f8f9fa;
    }
    header {
      max-width: 900px;
      margin: 0 auto 1rem;
    }
    header h1 {
      margin: 0 0 0.5rem;
      font-size: 1.5rem;
    }
    header p {
      margin: 0;
      color: #666;
      font-size: 0.9rem;
    }
    header code {
      background: #e9ecef;
      padding: 0.2em 0.4em;
      border-radius: 4px;
      font-size: 0.85em;
    }
    .form-container {
      max-width: 900px;
      margin: 0 auto;
      background: white;
      border-radius: 8px;
      box-shadow: 0 1px 3px rgba(0,0,0,0.1);
      padding: 1.5rem;
    }
    .json-link {
      display: inline-block;
      margin-top: 1rem;
      color: #0066cc;
      text-decoration: none;
    }
    .json-link:hover { text-decoration: underline; }
  </style>
</head>
<body>
  <header>
    <h1>${questionnaire.title || questionnaire.id}</h1>
    <p>Canonical: <code>${questionnaire.url || `${BASE_URL}/Questionnaire/${questionnaire.id}`}</code></p>
    <a class="json-link" href="?_format=json">View as JSON</a>
  </header>

  <div class="form-container">
    <tiro-form-filler>
      <script type="application/fhir+json" slot="questionnaire">
${JSON.stringify(questionnaire, null, 2)}
      </script>
    </tiro-form-filler>
  </div>

  <script>
    document.addEventListener('DOMContentLoaded', () => {
      const formFiller = document.querySelector('tiro-form-filler');

      formFiller.addEventListener('tiro-ready', () => {
        console.log('Questionnaire loaded');
      });

      formFiller.addEventListener('tiro-submit', (e) => {
        console.log('QuestionnaireResponse:', e.detail.response);
      });

      formFiller.addEventListener('tiro-error', (e) => {
        console.error('Error:', e.detail);
      });
    });
  </script>
</body>
</html>`;
}

// CORS headers for cross-origin fetching
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Accept, Content-Type');
  next();
});

// List all questionnaires
app.get('/', (req, res) => {
  questionnaires = loadQuestionnaires();
  const list = Array.from(questionnaires.values()).map(q => ({
    id: q.id,
    title: q.title,
    url: q.url || `${BASE_URL}/Questionnaire/${q.id}`,
    status: q.status
  }));

  res.send(`<!DOCTYPE html>
<html>
<head>
  <title>BCR Questionnaire Registry</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 2rem; }
    h1 { margin-bottom: 1rem; }
    ul { list-style: none; padding: 0; }
    li { margin: 0.5rem 0; padding: 1rem; background: #f5f5f5; border-radius: 4px; }
    a { color: #0066cc; text-decoration: none; }
    a:hover { text-decoration: underline; }
    code { background: #e9ecef; padding: 0.2em 0.4em; border-radius: 4px; font-size: 0.85em; }
  </style>
</head>
<body>
  <h1>BCR Questionnaire Registry</h1>
  <p>${list.length} questionnaire(s) available</p>
  <ul>
    ${list.map(q => `
      <li>
        <strong><a href="/Questionnaire/${q.id}">${q.title || q.id}</a></strong><br>
        <code>${q.url}</code>
      </li>
    `).join('')}
  </ul>
</body>
</html>`);
});

// Get questionnaire by ID with content negotiation
app.get('/Questionnaire/:id', (req, res) => {
  const questionnaire = getQuestionnaire(req.params.id);

  if (!questionnaire) {
    return res.status(404).json({
      resourceType: 'OperationOutcome',
      issue: [{
        severity: 'error',
        code: 'not-found',
        details: { text: `Questionnaire ${req.params.id} not found` }
      }]
    });
  }

  // Check for explicit format parameter
  if (req.query._format === 'json') {
    res.type('application/fhir+json').json(questionnaire);
    return;
  }

  // Content negotiation - default to JSON, HTML only if explicitly requested
  const accept = req.get('Accept') || '';

  // Browsers typically send "text/html" first in Accept header
  if (accept.includes('text/html') && !accept.includes('application/json')) {
    res.type('text/html').send(renderHTML(questionnaire));
  } else {
    // Default to JSON for programmatic access (fetch, curl, etc.)
    res.type('application/fhir+json').json(questionnaire);
  }
});

app.listen(PORT, () => {
  console.log(`BCR Questionnaire Registry running at ${BASE_URL}`);
  console.log(`Serving ${questionnaires.size} questionnaire(s)`);
});
