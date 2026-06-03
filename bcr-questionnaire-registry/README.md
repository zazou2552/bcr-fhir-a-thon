# BCR Questionnaire Registry

Mock registry for hosting FHIR Questionnaires with canonical URLs.

**In production:** This would be hosted at `https://questionnaires.bcr.be/` (or similar BCR domain).

## Usage

```bash
npm install
npm run dev
```

Server runs at http://localhost:4000

## Endpoints

| URL | Description |
|-----|-------------|
| `GET /` | List all questionnaires |
| `GET /Questionnaire/{id}` | Get questionnaire (content negotiation) |
| `GET /Questionnaire/{id}?_format=json` | Force JSON response |

## Content Negotiation

- `Accept: text/html` (browser) → Renders form with Tiro Web SDK
- `Accept: application/json` → Returns raw Questionnaire JSON

## Adding Questionnaires

Drop a `.json` file in the `questionnaires/` folder. The server auto-reloads in dev mode.

Required fields:
- `resourceType`: "Questionnaire"
- `id`: Used in URL path
- `url`: Canonical URL (set to `http://localhost:4000/Questionnaire/{id}` for local dev)

## Production Notes

When BCR hosts this in production:
1. Change `BASE_URL` env var to the production domain
2. Update `url` in each questionnaire to match
3. Canonical URLs like `https://questionnaires.bcr.be/Questionnaire/cancer-registration`
