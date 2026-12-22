# DEV-HIRE job posting edge-case audit

## Duplicate rule

One hirer may have only one active job with the same normalized title, description, location, workplace, and employment type. Normalization uses Unicode NFKC, lowercase text, trimmed ends, and collapsed whitespace. Salary, currency, experience, and skills are editable metadata and do not turn an otherwise identical post into a new job.

Draft, published, and paused jobs reserve their duplicate identity. Closing a job, admin removal, or deleting a draft releases it. A closed job can be reposted; reopening it is blocked while a matching active repost exists. The server creates the key, checks older jobs that do not have one yet, and relies on a unique MongoDB index to settle concurrent writes safely. Duplicate attempts return HTTP 409 with `DUPLICATE_JOB`.

## Checked cases

All 50 cases below passed in the isolated MongoDB journey test (`npm --prefix server test`). Most route cases are exercised by the end-to-end assertions in `server/test/journeys.test.js`.

### Duplicate identity and owner scope

- [x] **1.** Same hirer submits an identical post twice — second request returns 409.
- [x] **2.** Title capitalization changes — still detected as a duplicate.
- [x] **3.** Extra title whitespace — still detected as a duplicate.
- [x] **4.** Unicode compatibility characters in the title — NFKC normalization detects the duplicate.
- [x] **5.** Description line breaks, tabs, and repeated spaces — still detected as a duplicate.
- [x] **6.** Location capitalization and surrounding spaces — still detected as a duplicate.
- [x] **7.** Lowercase workplace value — accepted and detected as a duplicate.
- [x] **8.** Lowercase employment type — accepted and detected as a duplicate.
- [x] **9.** Salary or currency changes — do not bypass duplicate detection.
- [x] **10.** Experience or skills changes — do not bypass duplicate detection.
- [x] **11.** Client supplies a fake `duplicateKey` — server ignores it and rejects the duplicate.
- [x] **12.** Existing draft followed by a published copy — duplicate is rejected across statuses.
- [x] **13.** A different hirer posts the same details — accepted because uniqueness is owner scoped.
- [x] **14.** Same hirer changes the title — accepted as a distinct post.
- [x] **15.** Same hirer changes the location — accepted as a distinct post.
- [x] **16.** Same hirer changes the workplace — accepted as a distinct post.
- [x] **17.** Same hirer changes the employment type — accepted as a distinct post.
- [x] **18.** Same hirer materially changes the description — accepted as a distinct post.
- [x] **19.** Legacy jobs still block duplicates; repeat demo seeding updates one keyed post and that seed blocks matching API creates.
- [x] **20.** Two simultaneous identical create requests — exactly one succeeds; the other returns 409.

### Editing and job lifecycle

- [x] **21.** Edit a different job into an existing active duplicate — update is rejected.
- [x] **22.** Edit salary metadata on a job — allowed without changing its duplicate identity.
- [x] **23.** Edit the title to a distinct value — allowed and the stored identity is refreshed.
- [x] **24.** Create a matching job while the existing job is paused — rejected.
- [x] **25.** Create a matching draft while the existing job is published — rejected.
- [x] **26.** Close an active job and create its matching replacement — replacement is accepted.
- [x] **27.** Reopen a closed job while a matching replacement is active — rejected.
- [x] **28.** Close the replacement and repost again — accepted.
- [x] **29.** Delete a draft and recreate its details — accepted.
- [x] **30.** Another user tries to edit or delete the hirer’s job — both requests return 404.
- [x] **31.** Anonymous user tries to create a job — request returns 401.
- [x] **32.** Creating a job marks the account as a hirer while retaining its USER account role.
- [x] **33.** Create with an unsupported initial status — request returns 400.
- [x] **34.** Owner tries to set an unsupported job status — request returns 400.
- [x] **35.** Owner tries to delete a published job — request returns 409.
- [x] **36.** Malformed job IDs on owner update and delete — both return 404, not 500.
- [x] **37.** New job response — internal duplicate key is not returned to the client.
- [x] **38.** Admin can flag a legacy post; publishing another duplicate legacy post is rejected with 409.
- [x] **39.** Admin removes an active post — hirer can create that post again.
- [x] **40.** Non-admin calls the admin overview route — request returns 403.

### Input validation and malformed requests

- [x] **41.** Missing required fields — request returns 400.
- [x] **42.** JSON `null` body — rejected with 400.
- [x] **43.** Array body instead of a job object — rejected with 400.
- [x] **44.** Empty title — rejected with 400.
- [x] **45.** Non-string title — rejected with 400.
- [x] **46.** Blank description or location — rejected with 400.
- [x] **47.** Title exceeds 120 characters — rejected with 400.
- [x] **48.** Skills are not a list or contain more than 30 entries — rejected with 400.
- [x] **49.** Negative salary or minimum salary above maximum — rejected with 400.
- [x] **50.** Invalid workplace, employment type, deadline, empty update, malformed admin body, and malformed job IDs — rejected with 400/404 as appropriate.

## Implementation

- `server/src/job-duplicates.js` normalizes job identity, checks legacy records, and maps unique index conflicts to the duplicate response.
- `server/src/models.js` stores a hidden duplicate key and declares the unique per-hirer partial index.
- `server/src/server.js` enforces the rule for hirer create/update operations and ensures the index exists after database connection.
- `server/src/admin-router.js` applies the same rule to admin status changes.
- `server/src/seed-jobs.js` keeps demo seeding idempotent and applies the same key.

## Limits

This rule catches exact normalized content duplicates. It does not use fuzzy language matching, so a person could evade the rule by substantially rewriting the description. That avoids blocking legitimate repeated openings with the same title and location. If DEV-HIRE needs stronger semantic matching, it should add a reviewed similarity threshold and a way to distinguish multiple openings.

The latest production API check found three already-published exact DevOps duplicates under one hirer. The guard blocks further matching creates, but it does not automatically close historical rows. Their application counts were not available through the current access, so no live job was changed. Review and close the duplicate records after choosing which one to retain.
