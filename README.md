# AI Academic Studio — backend

## Stack

- NestJS 12
- Prisma ORM 7.10.1 with the stable `prisma-client` generator and `@prisma/adapter-pg`
- PostgreSQL
- UUID primary keys, JSONB outline content, enums, and explicit indexes

## Models

`User`, `Session`, `Project`, `ResearchJob`, `Source`, `SourceContent`, `ExtractionJob`, `Evidence`, `Outline`, `Section`, `Citation`, `AiGeneration`, and `Document`.

## Relationships

- `User -> Project`: one-to-many.
- `Project -> ResearchJob`, `Source`, `ExtractionJob`, `Outline`, `Section`, `AiGeneration`, `Document`: one-to-many.
- `Source -> Evidence`: one-to-many.
- `Source -> SourceContent`: one-to-one content cache.
- `Source -> ExtractionJob` and `ExtractionJob -> Evidence`: one-to-many.
- `Section -> Section`: self-relation through nullable `parentId` for nested sections.
- `Citation` belongs to a `Section` and a `Source`; it optionally points to `Evidence`.

## Deletion policy.

Academic content is protected from accidental deletion:

- `User -> Project`, `Project -> Source`, and `Citation -> Source` use `Restrict`. A user, project, or source that still participates in these relations cannot be removed until the dependent academic records are handled explicitly.
- `Source -> Evidence` uses `Cascade`, but it only triggers when a source is deleted explicitly. A project deletion cannot reach it because `Project -> Source` is `Restrict`.
- `Evidence -> Citation` uses `SetNull` because `evidenceId` is nullable. Deleting evidence unlinks it from a citation without deleting the citation itself.
- `Section -> Section` uses `SetNull`, so deleting a parent section promotes its children to top-level sections instead of deleting the subtree.
- Operational or derived records (`ResearchJob`, `Outline`, `Section`, `Citation`, `AiGeneration`, `Document`) cascade with their project or owning section. `Document.fileKey` stores only a reference; deleting database rows does not delete files in object storage.

This keeps sources and evidence from being removed as a side effect of user/project updates or deletions, while still allowing explicit cleanup of derived data.

`User -> Session` uses `Cascade`: deleting a user removes all refresh sessions.

## Authentication

| Method | Endpoint | Authentication | Description |
| --- | --- | --- | --- |
| `POST` | `/auth/register` | None | Registers a user and returns the safe user plus a short-lived access token. |
| `POST` | `/auth/login` | None | Verifies credentials and returns the safe user, access token, and refresh token. |
| `POST` | `/auth/refresh` | Refresh token in body | Rotates the refresh token and issues a new access token. |
| `POST` | `/auth/logout` | `Authorization: Bearer <accessToken>` | Revokes the current refresh session. |
| `POST` | `/auth/logout-all` | `Authorization: Bearer <accessToken>` | Revokes every active refresh session for the user. |
| `GET` | `/users/me` | `Authorization: Bearer <accessToken>` | Returns the authenticated user without the password hash. |

Request bodies:

- `register`: `{ "fullName": string, "email": string, "password": string }`
- `login`: `{ "email": string, "password": string }`
- `refresh`: `{ "refreshToken": string }`

Passwords are hashed with bcrypt. Refresh tokens are SHA-256 hashed before storage, rotated on every refresh, and replay of a revoked token revokes all sessions for that user. Access tokens expire after `JWT_ACCESS_EXPIRATION` seconds; refresh tokens expire after `JWT_REFRESH_EXPIRATION` seconds.

All auth routes are additionally rate-limited. `THROTTLE_TTL` and `THROTTLE_LIMIT` configure the global limit; auth routes use a stricter 10 requests per 60 seconds limit.

## Projects

All project routes require `Authorization: Bearer <accessToken>`. Ownership is always taken from the authenticated JWT and applied to every database query; client-supplied `userId` values are rejected.

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/projects` | Creates a project and returns `{ project }`. |
| `GET` | `/projects` | Lists owned projects with pagination and filters. |
| `GET` | `/projects/:id` | Returns one owned project. |
| `PATCH` | `/projects/:id` | Updates one owned project. |
| `DELETE` | `/projects/:id` | Deletes one owned project if it has no academic records. |

Create body: `{ "title": string, "topic": string, "subject": string, "language": string, "projectType": ProjectType, "status"?: ProjectStatus }`.

List query parameters: `page` (default `1`), `limit` (default `20`, max `100`), `status`, and `projectType`. List responses contain `{ projects, pagination }`, with `pagination` holding `page`, `limit`, `total`, and `totalPages`.

## Research

All research routes require `Authorization: Bearer <accessToken>` and verify that the authenticated user owns the project before any research data is read or written.

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/projects/:projectId/research` | Starts research and returns `{ job, summary }`. |
| `GET` | `/projects/:projectId/research` | Lists research jobs with pagination. |
| `GET` | `/projects/:projectId/sources` | Lists saved sources with pagination and filters. |
| `GET` | `/projects/:projectId/sources/:sourceId` | Returns one source with raw provider metadata. |

Start body: `{ "query": string, "limit"?: number }`. Source filters: `page`, `limit`, `status`, `sourceType`, and `provider`.

The MVP queries the official OpenAlex and Crossref APIs. Results are normalized, deduplicated by DOI first and then normalized URL, and saved with `verificationStatus = UNVERIFIED`. A URL existing is never treated as content verification. Provider failures are recorded on the job as generic messages; partial results from a successful provider are preserved.

Environment variables: `OPENALEX_API_URL`, `OPENALEX_API_KEY`, `OPENALEX_MAILTO`, `CROSSREF_API_URL`, `CROSSREF_MAILTO`, `RESEARCH_TIMEOUT_MS`, `RESEARCH_DEFAULT_LIMIT`, and `RESEARCH_MAX_LIMIT`.

Lex.uz and Stat.uz are not queried. The backend does not bypass paywalls or authentication and does not generate downloadable documents.

## Content retrieval

Content retrieval is project-scoped and cached in `SourceContent`. It prefers OpenAlex OA locations, then Crossref links/abstracts, optional Unpaywall (when `UNPAYWALL_EMAIL` is set), and finally the DOI URL. PDFs are parsed with `pdf-parse`; HTML and text are converted to readable text with `cheerio`. Robots directives are honored with a conservative parser, unsupported or inaccessible sources are not fetched, and the retrieval status is persisted as `FULL_TEXT`, `ABSTRACT_ONLY`, `METADATA_ONLY`, or `UNAVAILABLE`.

Environment variables: `UNPAYWALL_API_URL`, `UNPAYWALL_EMAIL`, `CONTENT_TIMEOUT_MS`, `CONTENT_MAX_BYTES`, `CONTENT_MIN_CHARS`, and `CONTENT_USER_AGENT`.

## Evidence extraction and validation

All evidence routes require `Authorization: Bearer <accessToken>`, verify project and source ownership, and return `404` for cross-user identifiers.

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/projects/:projectId/sources/:sourceId/evidence/extract` | Retrieves content, chunks it, extracts evidence with the AI provider, validates every excerpt against the source text, and saves only traceable evidence. |
| `GET` | `/projects/:projectId/sources/:sourceId/evidence` | Lists evidence for a source with pagination, verification/validation status, evidence type, and confidence filters. |
| `GET` | `/projects/:projectId/evidence/:evidenceId` | Returns one owned evidence record. |
| `POST` | `/projects/:projectId/evidence/:evidenceId/validate` | Deterministically checks exact/normalized traceability and page/section references, then asks the AI provider for support assessment before assigning a validation status. |
| `POST` | `/projects/:projectId/evidence/validate-all` | Validates pending or revalidation-requested evidence for a project. |

Extraction options: `maxChunks` (1-50), `minConfidence` (0-1), `includeAbstracts`, `reextract`, and `language`. Every AI response is validated against a strict JSON schema and zod schema; malformed responses are never persisted. Quotes, statistics, page numbers, and section titles that cannot be traced to retrieved content are rejected or nulled. `AiGeneration` records provider, model, token usage, estimated cost, status, task type, and prompt version. Internal prompts, API keys, and raw provider errors are never returned to clients.

Validation statuses are `PENDING`, `SUPPORTED`, `PARTIALLY_SUPPORTED`, `UNSUPPORTED`, and `NEEDS_REVIEW`. An LLM claim alone never marks evidence as supported, and extracting evidence never marks the source as verified. Source metadata verification remains a separate workflow.

## Academic content generation

| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/projects/:projectId/generate` | Generates a versioned outline, sections, and source-linked citations from validated project evidence. |

Body: `topic`, `subject`, `language`, `projectType`, `desiredLength` (500-10000), `academicLevel`, optional `instructions`, `citationStyle`, and `maxSections` (3-12). Unsupported evidence is excluded; partially supported and review-needed evidence is included only as a warning. When no usable evidence exists, the response explicitly reports `insufficientEvidence` and does not present the output as completed research. Citations are accepted only when they link to real evidence and sources in the same project.

Generation uses separate versioned prompts for outline and section content. Sections support nested `parentId` relationships. If the AI provider is unavailable, section generation falls back to a safe outline-derived placeholder, while outline failure returns a generic `503`.

## AI provider

The provider abstraction lives behind the `AI_PROVIDER` token; only the official Google Gemini provider is implemented through the `@google/genai` SDK. Configure `AI_PROVIDER=gemini`, `GEMINI_API_KEY`, and `GEMINI_MODEL` (default `gemini-3.5-flash-lite`). Optional `GEMINI_MODEL_EXTRACTION`, `GEMINI_MODEL_VALIDATION`, `GEMINI_MODEL_OUTLINE`, and `GEMINI_MODEL_SECTION` values override the model per task. `AI_TIMEOUT_MS` and `AI_MAX_RETRIES` control request timeouts and transient retries. Set `AI_INPUT_COST_PER_1K_TOKENS` and `AI_OUTPUT_COST_PER_1K_TOKENS` to the current pricing of the selected model; they default to `0` so no cost is invented. Structured outputs use Gemini's JSON-schema response format, and every AI response is still validated with the existing strict zod schemas. Prompt versions are tracked on evidence, jobs, and AI generations. API keys and raw provider errors are never returned to clients.

## Setup

```bash
cp .env.example .env
npm install
npm run prisma:generate
npm run prisma:migrate -- --name init
npm run build
```

Set `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` to different random values of at least 32 characters (for example, from `openssl rand -hex 32`). `BCRYPT_ROUNDS` must be between 10 and 15 outside tests; the default is 12.

For production, Railway builds with `npm run build`, runs `npm run prisma:migrate:deploy` as the pre-deploy command, and then starts the app with `npm run start`. The equivalent manual sequence is:

```bash
npm run build
npm run prisma:migrate:deploy
npm run start
```

`DATABASE_URL` must point to a PostgreSQL database. The generated Prisma Client is written to `src/generated/prisma` and is intentionally gitignored; regenerate it after every schema change.

Run `npm test` for the auth, projects, research, content retrieval, evidence validation, extraction, Gemini provider, generation, and e2e suites. They mock Prisma with in-memory repositories and the Gemini SDK, so they do not require PostgreSQL, a Gemini API key, or live external APIs.
