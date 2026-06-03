// FHIR client for EPD-Tiro
// Uses local proxy server to handle OAuth with Amaron

// ============================================
// Configuration
// ============================================

export const BCR_REGISTRY_URL = 'http://localhost:4000';
export const FHIR_SERVER_URL = '/fhir'; // Local proxy handles OAuth

// BCR Task code for registration tasks
const BCR_TASK_CODE_SYSTEM = 'https://www.ehealth.fgov.be/standards/fhir/registries/bcr/CodeSystem/bcr-task-code';
const BCR_TASK_CODE = 'register-cancer-case';

// ============================================
// FHIR Server Operations
// ============================================

// Fetch tasks from FHIR server
export async function fetchTasksFromServer() {
  const url = `${FHIR_SERVER_URL}/Task?code=${encodeURIComponent(BCR_TASK_CODE_SYSTEM + '|' + BCR_TASK_CODE)}&_sort=-_lastUpdated`;

  const response = await fetch(url, {
    headers: { 'Accept': 'application/fhir+json' }
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`FHIR server returned ${response.status}: ${text}`);
  }

  const bundle = await response.json();
  return bundle.entry?.map(e => e.resource) || [];
}

// Fetch single resource from server
export async function fetchResource(resourceType, id) {
  const url = `${FHIR_SERVER_URL}/${resourceType}/${id}`;

  const response = await fetch(url, {
    headers: { 'Accept': 'application/fhir+json' }
  });

  if (!response.ok) {
    throw new Error(`FHIR server returned ${response.status}`);
  }

  return await response.json();
}

// Save resource to server
export async function saveToServer(resource) {
  const resourceType = resource.resourceType;
  const id = resource.id;

  const url = id
    ? `${FHIR_SERVER_URL}/${resourceType}/${id}`
    : `${FHIR_SERVER_URL}/${resourceType}`;

  const method = id ? 'PUT' : 'POST';

  const response = await fetch(url, {
    method,
    headers: {
      'Accept': 'application/fhir+json',
      'Content-Type': 'application/fhir+json'
    },
    body: JSON.stringify(resource)
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`FHIR server returned ${response.status}: ${text}`);
  }

  return await response.json();
}

// Search resources from server
export async function searchResources(resourceType, params = {}) {
  const searchParams = new URLSearchParams(params);
  const url = `${FHIR_SERVER_URL}/${resourceType}?${searchParams}`;

  const response = await fetch(url, {
    headers: { 'Accept': 'application/fhir+json' }
  });

  if (!response.ok) {
    throw new Error(`FHIR server returned ${response.status}`);
  }

  const bundle = await response.json();
  return bundle.entry?.map(e => e.resource) || [];
}

// ============================================
// Public API - Task helpers
// ============================================

export async function getTasks() {
  return await fetchTasksFromServer();
}

export async function getTask(id) {
  return await fetchResource('Task', id);
}

export async function updateTask(task) {
  return await saveToServer(task);
}

export function getBusinessStatus(task) {
  return task?.businessStatus?.coding?.[0]?.code || null;
}

export function setBusinessStatus(task, code) {
  task.businessStatus = {
    coding: [{
      system: 'http://bcr.be/fhir/CodeSystem/registry-task-status',
      code: code
    }]
  };
  return task;
}

// ============================================
// Public API - QuestionnaireResponse helpers
// ============================================

export async function getQuestionnaireResponse(task) {
  const qrOutput = task?.output?.find(o =>
    o.type?.coding?.some(c => c.code === 'questionnaire-response')
  );
  if (!qrOutput?.valueReference?.reference) return null;

  const ref = qrOutput.valueReference.reference;
  const id = ref.includes('/') ? ref.split('/')[1] : ref.replace('#', '');

  return await fetchResource('QuestionnaireResponse', id);
}

export async function saveQuestionnaireResponse(task, questionnaireResponse) {
  // Clean up SDK artifacts
  delete questionnaireResponse.contained;

  // Fix questionnaire reference if needed
  const qInput = task.input?.find(i => i.type?.coding?.some(c => c.code === 'questionnaire'));
  if (qInput?.valueCanonical && (!questionnaireResponse.questionnaire || questionnaireResponse.questionnaire === '#questionnaire')) {
    questionnaireResponse.questionnaire = qInput.valueCanonical;
  }

  // Save QR to server
  const savedQr = await saveToServer(questionnaireResponse);

  // Update task output reference
  if (!task.output) task.output = [];

  const existingOutput = task.output.find(o =>
    o.type?.coding?.some(c => c.code === 'questionnaire-response')
  );

  const ref = `QuestionnaireResponse/${savedQr.id}`;

  if (existingOutput) {
    existingOutput.valueReference = { reference: ref };
  } else {
    task.output.push({
      type: { coding: [{ code: 'questionnaire-response' }] },
      valueReference: { reference: ref }
    });
  }

  return savedQr;
}

// ============================================
// Public API - OperationOutcome helpers
// ============================================

export async function getOperationOutcome(task) {
  const ooOutputs = task?.output?.filter(o =>
    o.type?.coding?.some(c => c.code === 'operation-outcome')
  ) || [];

  if (ooOutputs.length === 0) return null;

  const lastOo = ooOutputs[ooOutputs.length - 1];
  const ref = lastOo.valueReference?.reference;
  if (!ref) return null;

  const id = ref.includes('/') ? ref.split('/')[1] : ref.replace('#', '');
  return await fetchResource('OperationOutcome', id);
}

// ============================================
// Submission - BCR Validation Task workflow
// ============================================

const BCR_TASK_IO_SYSTEM = 'https://www.ehealth.fgov.be/standards/fhir/registries/bcr/CodeSystem/bcr-task-io';
const BCR_SUBMISSION_INTENT_SYSTEM = 'https://www.ehealth.fgov.be/standards/fhir/registries/bcr/CodeSystem/bcr-submission-intent';

/**
 * Submit a QuestionnaireResponse for validation.
 * Creates a transaction bundle with:
 * - QuestionnaireResponse (POST)
 * - BCRValidationTask (POST) with partOf → registration task
 *
 * @param {Object} registrationTask - The BCRRegistrationTask
 * @param {Object} questionnaireResponse - The completed form
 * @param {string} intent - 'partial' or 'final'
 * @returns {Object} The transaction response bundle
 */
export async function submitForValidation(registrationTask, questionnaireResponse, intent = 'final') {
  // Clean up SDK artifacts
  delete questionnaireResponse.contained;

  // Fix questionnaire reference if needed
  const qInput = registrationTask.input?.find(i => i.type?.coding?.some(c => c.code === 'questionnaire'));
  if (qInput?.valueCanonical && (!questionnaireResponse.questionnaire || questionnaireResponse.questionnaire === '#questionnaire')) {
    questionnaireResponse.questionnaire = qInput.valueCanonical;
  }

  // Ensure QR status is completed
  questionnaireResponse.status = 'completed';

  // Generate UUIDs for bundle references
  const qrUuid = `urn:uuid:qr-${Date.now()}`;
  const taskUuid = `urn:uuid:validation-task-${Date.now()}`;

  // Build the validation task - copy required refs from registration task
  const validationTask = {
    resourceType: 'Task',
    meta: {
      profile: ['https://www.ehealth.fgov.be/standards/fhir/registries/bcr/StructureDefinition/bcr-validation-task']
    },
    status: 'requested',
    intent: 'order',
    code: {
      coding: [{
        system: BCR_TASK_CODE_SYSTEM,
        code: 'validate-submission'
      }]
    },
    partOf: [{
      reference: `Task/${registrationTask.id}`
    }],
    focus: {
      reference: qrUuid
    },
    // Required fields from registration task
    for: registrationTask.for,
    requester: registrationTask.requester,
    owner: registrationTask.owner,
    input: [
      {
        type: {
          coding: [{
            system: BCR_TASK_IO_SYSTEM,
            code: 'questionnaire-response'
          }]
        },
        valueReference: {
          reference: qrUuid
        }
      },
      {
        type: {
          coding: [{
            system: BCR_TASK_IO_SYSTEM,
            code: 'submission-intent'
          }]
        },
        valueCodeableConcept: {
          coding: [{
            system: BCR_SUBMISSION_INTENT_SYSTEM,
            code: intent
          }]
        }
      }
    ]
  };

  // Build the transaction bundle
  const bundle = {
    resourceType: 'Bundle',
    type: 'transaction',
    entry: [
      {
        fullUrl: qrUuid,
        resource: questionnaireResponse,
        request: {
          method: 'POST',
          url: 'QuestionnaireResponse'
        }
      },
      {
        fullUrl: taskUuid,
        resource: validationTask,
        request: {
          method: 'POST',
          url: 'Task'
        }
      }
    ]
  };

  // POST the transaction bundle
  const response = await fetch(FHIR_SERVER_URL, {
    method: 'POST',
    headers: {
      'Accept': 'application/fhir+json',
      'Content-Type': 'application/fhir+json'
    },
    body: JSON.stringify(bundle)
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Transaction failed: ${response.status}: ${text}`);
  }

  return await response.json();
}

/**
 * Get validation tasks for a registration task
 */
export async function getValidationTasks(registrationTaskId) {
  const url = `${FHIR_SERVER_URL}/Task?part-of=Task/${registrationTaskId}&_sort=-_lastUpdated`;

  try {
    const response = await fetch(url, {
      headers: { 'Accept': 'application/fhir+json' }
    });

    if (!response.ok) {
      console.warn(`getValidationTasks failed: ${response.status} - part-of search may not be supported`);
      return [];
    }

    const bundle = await response.json();
    return bundle.entry?.map(e => e.resource) || [];
  } catch (err) {
    console.warn('getValidationTasks error:', err.message);
    return [];
  }
}

/**
 * Get the latest validation result (OperationOutcome) for a registration task
 */
export async function getLatestValidationResult(registrationTaskId) {
  const validationTasks = await getValidationTasks(registrationTaskId);
  if (validationTasks.length === 0) return null;

  // Get the most recent validation task
  const latestTask = validationTasks[0];

  // Find OperationOutcome in output (BCR uses 'validation-outcome' code)
  const ooOutput = latestTask.output?.find(o =>
    o.type?.coding?.some(c => c.code === 'validation-outcome')
  );

  if (!ooOutput?.valueReference?.reference) {
    return { task: latestTask, outcome: null };
  }

  const ref = ooOutput.valueReference.reference;
  const id = ref.includes('/') ? ref.split('/')[1] : ref.replace('#', '');

  try {
    const outcome = await fetchResource('OperationOutcome', id);
    return { task: latestTask, outcome };
  } catch (err) {
    console.warn('Failed to fetch OperationOutcome:', err.message);
    return { task: latestTask, outcome: null };
  }
}

// ============================================
// General helpers
// ============================================

export async function save(resource) {
  return await saveToServer(resource);
}

export function resetAll() {
  console.log('Reset - refresh to fetch from server');
}

export const clearTasks = resetAll;
