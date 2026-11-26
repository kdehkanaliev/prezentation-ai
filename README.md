# AI Academic Studio — backend

## Stack

- NestJS 12
- Prisma ORM 7.10.1 with the stable `prisma-client` generator and `@prisma/adapter-pg`
- PostgreSQL
- UUID primary keys, JSONB outline content, enums, and explicit indexes

## Models

`User`, `Session`, `Project`, `ResearchJob`, `Source`, `Evidence`, `Outline`, `Section`, `Citation`, `AiGeneration`, and `Document`.

## Relationships

- `User -> Project`: one-to-many.
- `Project -> ResearchJob`, `Source`, `Outline`, `Section`, `AiGeneration`, `Document`: one-to-many.
- `Source -> Evidence`: one-to-many.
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

Lex.uz, Stat.uz, LLM enrichment, evidence extraction, and document generation are not part of this MVP.

## Setup

```bash
cp .env.example .env
npm install
npm run prisma:generate
npm run prisma:migrate -- --name init
npm run build
```

Set `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` to different random values of at least 32 characters (for example, from `openssl rand -hex 32`). `BCRYPT_ROUNDS` must be between 10 and 15 outside tests; the default is 12.

For production:

```bash
npm run prisma:migrate:deploy
npm run build
npm run start
```

`DATABASE_URL` must point to a PostgreSQL database. The generated Prisma Client is written to `src/generated/prisma` and is intentionally gitignored; regenerate it after every schema change.

Run `npm test` for the auth, projects, and research unit/e2e suites. They mock Prisma with in-memory repositories and external research APIs with mocked HTTP responses, so they do not require PostgreSQL or live external APIs.
# prezentation-ai
