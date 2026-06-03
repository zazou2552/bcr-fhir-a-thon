# BCR FHIR-a-thon Demo

Demo application showing the BCR (Belgian Cancer Registry) async validation workflow using FHIR R4 and the Tiro SDK for questionnaire rendering.

## Architecture

```
Browser (localhost:3001)
    ↓
Demo EPD with Tiro SDK (Express proxy)
    ↓ OAuth2 client credentials
Amaron FHIR Station (training)
```

## Components

| Component | Port | Description |
|-----------|------|-------------|
| `epd-tiro` | 3001 | Demo EPD with Tiro SDK integration |
| `bcr-questionnaire-registry` | 4000 | Mock questionnaire registry |

## Prerequisites

- Node.js 18+
- Amaron credentials (contact your administrator)

## Setup

### 1. Clone and install dependencies

```bash
git clone https://github.com/your-org/bcr-fhir-a-thon.git
cd bcr-fhir-a-thon

# Install EPD-Tiro dependencies
cd epd-tiro && npm install && cd ..

# Install questionnaire registry dependencies
cd bcr-questionnaire-registry && npm install && cd ..
```

### 2. Configure Amaron credentials

```bash
cp .env.example .env
# Edit .env with your Amaron credentials
```

### 3. Start the application

```bash
# Terminal 1: Questionnaire registry
cd bcr-questionnaire-registry && npm start

# Terminal 2: EPD-Tiro
cd epd-tiro && npm start
```

### 4. Open the app

Navigate to http://localhost:3001

## BCR Workflow (per BCR IG)

### Hospital Side (this app)
1. Doctor sees **BCRRegistrationTask** in inbox (status: `ready`)
2. Opens task and fills the questionnaire using Tiro SDK
3. On submit, a transaction bundle is POSTed containing:
   - `QuestionnaireResponse` (the filled form)
   - `BCRValidationTask` (partOf → registration task)

### BCR Side (see `bcr-async-validation-flow.http`)
4. BCR validates asynchronously → updates validation task status
5. If validation fails: ValidationTask status → `failed` with OperationOutcome
6. If validation passes: ValidationTask status → `completed`
7. BCR closes RegistrationTask when all validations complete

The `bcr-async-validation-flow.http` file contains the HTTP requests that simulate BCR's role in the workflow - useful for testing without the actual BCR backend.

## Project Structure

```
bcr-fhir-a-thon/
├── epd-tiro/                       # Demo EPD with Tiro SDK integration
│   ├── server.js                   # Express proxy (OAuth2 → Amaron)
│   ├── store.js                    # FHIR client library
│   ├── index.html                  # Task inbox UI
│   └── task.html                   # Form filler with Tiro SDK
├── bcr-questionnaire-registry/     # Mock questionnaire server
│   ├── server.js
│   └── questionnaires/             # FHIR Questionnaire JSON files
├── bcr-async-validation-flow.http  # BCR-side workflow simulation
└── .env.example                    # Environment template
```

## Key Features

- **OAuth2 Proxy**: Handles Amaron authentication transparently
- **Tiro SDK Integration**: Renders FHIR Questionnaires as forms
- **Local QR Persistence**: Form state saved in localStorage per task
- **Debug Panel**: Inspect raw FHIR resources

## Resources

- [BCR Implementation Guide](https://axelv.github.io/bcr/)
- [Tiro Web SDK](https://cdn.tiro.health/sdk/latest/)
- [Amaron FHIR Station](https://www.amaronhealthcare.com/)
