# DEV-HIRE Entity Relationship Diagram

This diagram describes logical relationships. The MERN implementation uses MongoDB collections and ObjectId references, with indexes created by `npm --prefix server run db:setup`.

## Mermaid ER diagram

```mermaid
erDiagram
    USERS ||--o| PROFILES : has
    USERS ||--o{ JOBS : posts
    USERS ||--o{ APPLICATIONS : submits
    USERS ||--o{ REPORTS : creates
    USERS ||--o{ AUDIT_LOGS : performs
    USERS ||--o{ NOTIFICATIONS : receives
    JOBS ||--o{ APPLICATIONS : receives
    JOBS ||--o{ REPORTS : is_reported
    APPLICATIONS ||--o{ APPLICATION_STATUS_HISTORY : changes
    APPLICATIONS ||--o{ NOTIFICATIONS : concerns
    USERS ||--o{ APPLICATION_STATUS_HISTORY : changes

    USERS {
      uuid id PK
      string google_subject UK
      string email UK
      string display_name
      string avatar_url
      enum account_role "USER|ADMIN"
      boolean is_hirer
      enum account_status "ACTIVE|SUSPENDED|DELETED"
      datetime created_at
      datetime updated_at
    }

    PROFILES {
      uuid user_id PK,FK
      string bio
      string location
      string[] skills
      string resume_url
      string portfolio_url
      enum theme "SYSTEM|LIGHT|DARK"
      datetime updated_at
    }

    JOBS {
      uuid id PK
      uuid hirer_id FK
      string title
      text description
      string location
      enum workplace "REMOTE|HYBRID|ONSITE"
      enum employment_type "FULL_TIME|PART_TIME|CONTRACT|INTERNSHIP"
      string duplicate_key "server-generated normalized core job identity; absent after close/removal"
      int salary_min
      int salary_max
      string currency
      int experience_years
      string[] skills
      date application_deadline
      enum status "DRAFT|PUBLISHED|PAUSED|CLOSED|REMOVED"
      boolean flagged
      datetime published_at
      datetime created_at
      datetime updated_at
    }

    APPLICATIONS {
      uuid id PK
      uuid job_id FK
      uuid applicant_id FK
      string resume_url
      text cover_note
      enum status "SUBMITTED|REVIEWING|SHORTLISTED|REJECTED|HIRED|WITHDRAWN"
      datetime applied_at
      datetime updated_at
    }

    APPLICATION_STATUS_HISTORY {
      uuid id PK
      uuid application_id FK
      uuid changed_by FK
      enum from_status
      enum to_status
      string note
      datetime created_at
    }

    REPORTS {
      uuid id PK
      uuid reporter_id FK
      uuid job_id FK
      string reason
      text details
      enum status "OPEN|REVIEWING|RESOLVED|DISMISSED"
      uuid resolved_by FK
      datetime created_at
      datetime resolved_at
    }

    AUDIT_LOGS {
      uuid id PK
      uuid actor_id FK
      string action
      string entity_type
      uuid entity_id
      json metadata
      datetime created_at
    }

    NOTIFICATIONS {
      uuid id PK
      uuid recipient_id FK
      uuid application_id FK
      enum type "APPLICATION_SUBMITTED|APPLICATION_STATUS_CHANGED"
      string title
      string message
      datetime read_at
      datetime created_at
    }
```

## Important constraints

`JOBS` has a partial unique index on `(hirer_id, duplicate_key)` when `duplicate_key` is a string. The key is derived from normalized title, description, location, workplace, and employment type. Active drafts, published posts, and paused posts reserve the key. Closed and removed posts clear it so the hirer can repost later. The API also checks older records that have no key yet.

- `USERS.account_role` is limited to `USER` and `ADMIN`; HIRER is a capability derived from job-posting behavior and represented by `is_hirer`.
- `JOBS.hirer_id` references a user who has `is_hirer = true` after creation succeeds. The transaction that creates the first job should set this flag.
- Add a unique constraint on `(job_id, applicant_id)` so a candidate cannot submit duplicate active applications.
- An application can be updated only by its applicant, the owner of its job, or an ADMIN, with server-side authorization.
- Do not hard-delete jobs with applications; use `CLOSED` or `REMOVED` to retain history and auditability.
- Store Google’s stable subject identifier, not only the email address, for OAuth account identity.
