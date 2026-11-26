const nullableString = { type: ['string', 'null'] } as const;
const nullableInteger = { type: ['integer', 'null'] } as const;

export const EVIDENCE_EXTRACTION_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['evidence'],
  properties: {
    evidence: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'claim',
          'extractedText',
          'pageNumber',
          'sectionTitle',
          'evidenceType',
          'confidence',
          'language',
        ],
        properties: {
          claim: { type: 'string', minLength: 1 },
          extractedText: { type: 'string', minLength: 1 },
          pageNumber: nullableInteger,
          sectionTitle: nullableString,
          evidenceType: {
            type: 'string',
            enum: [
              'CLAIM',
              'FACT',
              'STATISTIC',
              'FINDING',
              'DEFINITION',
              'ARGUMENT',
              'QUOTATION',
            ],
          },
          confidence: { type: 'number', minimum: 0, maximum: 1 },
          language: nullableString,
        },
      },
    },
  },
} as const;

export const EVIDENCE_VALIDATION_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['assessment', 'explanation', 'confidence'],
  properties: {
    assessment: {
      type: 'string',
      enum: [
        'SUPPORTED',
        'PARTIALLY_SUPPORTED',
        'UNSUPPORTED',
        'NEEDS_REVIEW',
      ],
    },
    explanation: { type: 'string', minLength: 1 },
    confidence: { type: 'number', minimum: 0, maximum: 1 },
  },
} as const;

export const OUTLINE_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['sections', 'insufficientEvidence', 'note'],
  properties: {
    sections: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'level', 'position', 'summary'],
        properties: {
          title: { type: 'string', minLength: 1 },
          level: { type: 'integer', minimum: 1, maximum: 3 },
          position: { type: 'integer', minimum: 0 },
          summary: { type: 'string', minLength: 1 },
        },
      },
    },
    insufficientEvidence: { type: 'boolean' },
    note: nullableString,
  },
} as const;

export const SECTION_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['content', 'citations', 'warnings'],
  properties: {
    content: { type: 'string', minLength: 1 },
    citations: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['evidenceId', 'sourceId', 'quotedText', 'claim'],
        properties: {
          evidenceId: { type: ['string', 'null'], format: 'uuid' },
          sourceId: { type: ['string', 'null'], format: 'uuid' },
          quotedText: nullableString,
          claim: nullableString,
        },
      },
    },
    warnings: { type: 'array', items: { type: 'string', minLength: 1 } },
  },
} as const;
