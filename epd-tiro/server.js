import express from 'express';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Load config from .env
const envPath = join(__dirname, '..', '.env');
const env = {};
readFileSync(envPath, 'utf-8').split('\n').forEach(line => {
  const match = line.match(/^([^=]+)="([^"]*)"$/);
  if (match) env[match[1]] = match[2];
});

const FHIR_BASE = env.BASE_FHIR_URL;
const TOKEN_URL = env.AMARON_TOKEN_URL;
const CLIENT_ID = env.AMARON_CLIENT_ID;
const CLIENT_SECRET = env.AMARON_CLIENT_SECRET;

// Token cache
let accessToken = null;
let tokenExpiry = null;

async function getAccessToken() {
  if (accessToken && tokenExpiry && Date.now() < tokenExpiry - 30000) {
    return accessToken;
  }

  const params = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: CLIENT_ID,
    client_secret: CLIENT_SECRET,
    scope: 'fhir-station-application'
  });

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params
  });

  if (!res.ok) {
    throw new Error(`Token request failed: ${res.status}`);
  }

  const data = await res.json();
  accessToken = data.access_token;
  tokenExpiry = Date.now() + (data.expires_in * 1000);
  console.log('OAuth token obtained, expires in', data.expires_in, 's');
  return accessToken;
}

const app = express();
app.use(express.json({ type: ['application/json', 'application/fhir+json'] }));

// Proxy FHIR requests to Amaron
app.all('/fhir', handleFhirProxy);  // Root for transactions
app.all('/fhir/*', handleFhirProxy);

async function handleFhirProxy(req, res) {
  try {
    const token = await getAccessToken();
    const path = req.params[0] || '';  // Empty for root
    const url = `${FHIR_BASE}${path}${req._parsedUrl.search || ''}`;

    console.log(`${req.method} ${url}`);

    const headers = {
      'Authorization': `Bearer ${token}`,
      'Accept': 'application/fhir+json'
    };

    const options = { method: req.method, headers };

    if (['POST', 'PUT', 'PATCH'].includes(req.method)) {
      headers['Content-Type'] = 'application/fhir+json';
      options.body = JSON.stringify(req.body);
      console.log('Request body:', JSON.stringify(req.body, null, 2).slice(0, 500));
    }

    const fhirRes = await fetch(url, options);
    const contentType = fhirRes.headers.get('content-type');

    res.status(fhirRes.status);
    if (contentType) res.set('Content-Type', contentType);

    if (contentType?.includes('json')) {
      res.json(await fhirRes.json());
    } else {
      res.send(await fhirRes.text());
    }
  } catch (err) {
    console.error('Proxy error:', err.message);
    res.status(500).json({ error: err.message });
  }
}

// Serve static files
app.use(express.static(__dirname));

const PORT = 3001;
app.listen(PORT, () => {
  console.log(`EPD-Tiro server running at http://localhost:${PORT}`);
  console.log(`Proxying FHIR requests to ${FHIR_BASE}`);
});
