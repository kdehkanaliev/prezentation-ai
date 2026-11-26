process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  'postgresql://test:test@localhost:5432/ai_academic_studio_test?schema=public';
process.env.JWT_ACCESS_SECRET =
  'test-access-secret-that-is-long-enough-for-validation';
process.env.JWT_REFRESH_SECRET =
  'test-refresh-secret-that-is-long-enough-for-validation';
process.env.JWT_ACCESS_EXPIRATION = '900';
process.env.JWT_REFRESH_EXPIRATION = '604800';
process.env.BCRYPT_ROUNDS = '4';
process.env.THROTTLE_TTL = '60000';
process.env.THROTTLE_LIMIT = '1000';
process.env.OPENALEX_API_URL = 'https://api.openalex.org';
process.env.CROSSREF_API_URL = 'https://api.crossref.org';
process.env.RESEARCH_TIMEOUT_MS = '5000';
process.env.RESEARCH_DEFAULT_LIMIT = '20';
process.env.RESEARCH_MAX_LIMIT = '100';
process.env.OPENAI_API_KEY = 'test-openai-key';
process.env.OPENAI_MODEL = 'test-model';
process.env.CONTENT_TIMEOUT_MS = '5000';
