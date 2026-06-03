// Mini FHIR server using localStorage
// Tomorrow: swap this for HAPI server calls

export const BCR_REGISTRY_URL = 'http://localhost:4000';

// Storage keys per resource type
const STORAGE_KEYS = {
  Task: 'fhir-Task',
  QuestionnaireResponse: 'fhir-QuestionnaireResponse',
  OperationOutcome: 'fhir-OperationOutcome',
};

// ============================================
// Initial demo state (used by Reset)
// ============================================
const INITIAL_STATE = {
  Task: [
    {
      resourceType: 'Task',
      id: 'task-001',
      status: 'requested',
      intent: 'order',
      description: 'Tumor Staging Registry',
      code: {
        coding: [{ system: 'http://bcr.be/fhir/CodeSystem/task-code', code: 'fill-registry' }]
      },
      input: [{
        type: { coding: [{ code: 'questionnaire' }] },
        valueCanonical: `${BCR_REGISTRY_URL}/Questionnaire/tumor-staging`
      }],
      requester: { display: 'Belgian Cancer Registry' },
      meta: { lastUpdated: new Date().toISOString() }
    },
    {
      resourceType: 'Task',
      id: 'task-002',
      status: 'in-progress',
      intent: 'order',
      description: 'Simple Test Registry',
      businessStatus: {
        coding: [{ system: 'http://bcr.be/fhir/CodeSystem/registry-task-status', code: 'validation-failed' }]
      },
      code: {
        coding: [{ system: 'http://bcr.be/fhir/CodeSystem/task-code', code: 'fill-registry' }]
      },
      input: [{
        type: { coding: [{ code: 'questionnaire' }] },
        valueCanonical: `${BCR_REGISTRY_URL}/Questionnaire/simple-test`
      }],
      output: [
        {
          type: { coding: [{ code: 'questionnaire-response' }] },
          valueReference: { reference: 'QuestionnaireResponse/qr-002' }
        },
        {
          type: { coding: [{ code: 'operation-outcome' }] },
          valueReference: { reference: 'OperationOutcome/oo-002' }
        }
      ],
      requester: { display: 'Belgian Cancer Registry' },
      meta: { lastUpdated: new Date(Date.now() - 3600000).toISOString() }
    }
  ],
  QuestionnaireResponse: [
    {
      resourceType: 'QuestionnaireResponse',
      id: 'qr-002',
      questionnaire: `${BCR_REGISTRY_URL}/Questionnaire/simple-test`,
      status: 'in-progress',
      item: [
        { linkId: 'patient-name', answer: [{ valueString: 'Jan Janssen' }] },
        { linkId: 'birth-date', answer: [{ valueDate: '1965-03-15' }] }
      ],
      meta: { lastUpdated: new Date(Date.now() - 3600000).toISOString() }
    }
  ],
  OperationOutcome: [
    {
      resourceType: 'OperationOutcome',
      id: 'oo-002',
      issue: [
        {
          severity: 'error',
          code: 'required',
          details: { text: 'Diagnosis is required for cancer registry submission' },
          expression: ['QuestionnaireResponse.item.where(linkId=\'diagnosis\')']
        },
        {
          severity: 'warning',
          code: 'business-rule',
          details: { text: 'Patient age at diagnosis should be verified (appears to be 61 years)' },
          expression: ['QuestionnaireResponse.item.where(linkId=\'birth-date\')']
        }
      ],
      meta: { lastUpdated: new Date(Date.now() - 3600000).toISOString() }
    }
  ]
};

// ============================================
// Generic FHIR-like operations
// ============================================

function getStore(resourceType) {
  const key = STORAGE_KEYS[resourceType];
  if (!key) throw new Error(`Unknown resource type: ${resourceType}`);
  const data = localStorage.getItem(key);
  return data ? JSON.parse(data) : null;
}

function setStore(resourceType, resources) {
  const key = STORAGE_KEYS[resourceType];
  localStorage.setItem(key, JSON.stringify(resources));
}

function initStoreIfEmpty(resourceType) {
  if (getStore(resourceType) === null) {
    const initial = INITIAL_STATE[resourceType] || [];
    const map = {};
    initial.forEach(r => { map[r.id] = r; });
    setStore(resourceType, map);
  }
}

// Read a resource by ID
export function read(resourceType, id) {
  initStoreIfEmpty(resourceType);
  const store = getStore(resourceType);
  const resource = store[id];
  return resource ? JSON.parse(JSON.stringify(resource)) : null;
}

// Search all resources of a type
export function search(resourceType) {
  initStoreIfEmpty(resourceType);
  const store = getStore(resourceType);
  return Object.values(store).map(r => JSON.parse(JSON.stringify(r)));
}

// Create or update a resource
export function save(resource) {
  const resourceType = resource.resourceType;
  if (!resourceType) throw new Error('Resource must have resourceType');

  initStoreIfEmpty(resourceType);
  const store = getStore(resourceType);

  // Generate ID if not present (like a FHIR server would)
  if (!resource.id) {
    resource.id = `${resourceType.toLowerCase()}-${Date.now()}`;
  }

  // Update meta.lastUpdated and versionId
  resource.meta = {
    ...resource.meta,
    lastUpdated: new Date().toISOString(),
    versionId: String((parseInt(resource.meta?.versionId || '0') + 1))
  };

  // Store a copy to avoid reference issues
  store[resource.id] = JSON.parse(JSON.stringify(resource));
  setStore(resourceType, store);

  return resource;
}

// Delete a resource
export function remove(resourceType, id) {
  initStoreIfEmpty(resourceType);
  const store = getStore(resourceType);
  delete store[id];
  setStore(resourceType, store);
}

// Reset all stores to initial state
export function resetAll() {
  // Clear all stores
  Object.keys(STORAGE_KEYS).forEach(resourceType => {
    localStorage.removeItem(STORAGE_KEYS[resourceType]);
  });

  // Reinitialize with initial state
  Object.keys(INITIAL_STATE).forEach(resourceType => {
    const initial = INITIAL_STATE[resourceType] || [];
    const map = {};
    initial.forEach(r => {
      // Clone and update timestamps
      const clone = JSON.parse(JSON.stringify(r));
      clone.meta = { ...clone.meta, lastUpdated: new Date().toISOString() };
      map[clone.id] = clone;
    });
    setStore(resourceType, map);
  });
}

// ============================================
// Task-specific helpers
// ============================================

export function getTasks() {
  return search('Task');
}

export function getTask(id) {
  return read('Task', id);
}

export function updateTask(task) {
  return save(task);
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
// QuestionnaireResponse helpers
// ============================================

// Get QR from task output reference
export function getQuestionnaireResponse(task) {
  const qrOutput = task?.output?.find(o =>
    o.type?.coding?.some(c => c.code === 'questionnaire-response')
  );
  if (!qrOutput?.valueReference?.reference) return null;

  // Parse reference: "QuestionnaireResponse/qr-001" → "qr-001"
  const ref = qrOutput.valueReference.reference;
  const id = ref.includes('/') ? ref.split('/')[1] : ref.replace('#', '');

  return read('QuestionnaireResponse', id);
}

// Save QR and link to task
export function saveQuestionnaireResponse(task, questionnaireResponse) {
  // Clean up SDK artifacts
  delete questionnaireResponse.contained;

  // Fix questionnaire reference if needed
  const qInput = task.input?.find(i => i.type?.coding?.some(c => c.code === 'questionnaire'));
  if (qInput?.valueCanonical && (!questionnaireResponse.questionnaire || questionnaireResponse.questionnaire === '#questionnaire')) {
    questionnaireResponse.questionnaire = qInput.valueCanonical;
  }

  // Save QR
  const savedQr = save(questionnaireResponse);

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
// OperationOutcome helpers
// ============================================

export function getOperationOutcome(task) {
  // Find all OO outputs, return the last one (most recent)
  const ooOutputs = task?.output?.filter(o =>
    o.type?.coding?.some(c => c.code === 'operation-outcome')
  ) || [];

  if (ooOutputs.length === 0) return null;

  const lastOo = ooOutputs[ooOutputs.length - 1];
  const ref = lastOo.valueReference?.reference;
  if (!ref) return null;

  const id = ref.includes('/') ? ref.split('/')[1] : ref.replace('#', '');
  return read('OperationOutcome', id);
}

// ============================================
// Legacy alias for clearTasks
// ============================================
export function clearTasks() {
  resetAll();
}
