# Acceptance and team checklist

All items below describe the intended complete product. An unchecked item is not implemented or verified merely because it appears in this plan.

## Data integrity gate

- [ ] No user-facing operational status, metric, evidence, notification, issue or integration outcome is hardcoded or invented; unavailable sources show an explicit unknown or error.
- [ ] Use an isolated test site and separate demo service/consumer with clearly identified test entities. Perform genuine test actions and record their actual outcomes; never present test data as customer production results.
- [ ] Keep isolated unit-test fixtures and test doubles confined to testing; do not seed them into production views or claim they establish live integration.
- [ ] Verify evidence provenance and current revision, and show user-submitted evidence as team-reported unless independently verified via a real authorized source.
- [ ] Inspect every selected capability against the feature/status inventory in `verification-status.md` and update it only after reproducible evidence exists.

## A. Configuration and access

- [ ] A Jira administrator installs the app on an authorized test site and configures a test project.
- [ ] Configure an actual Jira/JSM email intake channel; document sender permissions, expected attachments and mailbox setup.
- [ ] Configure services, owner roles, change types, task templates, check/evidence policies, notification rules and approvals.
- [ ] Confirm users can only read and change data they are authorized to access.

## B. Honest end-to-end test

- [ ] Set up a small demo payment API and consumer, with a real test suite and explicitly fictional provider/company data.
- [ ] Send an actual email containing a change report and permitted attachment. Confirm Jira creates one issue and the app uses that same issue.
- [ ] Submit a separate planned change through the app form. Confirm one corresponding Jira issue.
- [ ] Inspect assigned owners, linked Jira tasks, evidence, deadlines and notifications. Acknowledge tasks and record timestamps.
- [ ] Make an actual demo code change. Run a real failing test, record the result and proof as team-reported; fix it and record the actual passing rerun.
- [ ] Change a recorded decision and confirm explicitly linked evidence and owner reviews are flagged for review.
- [ ] Submit an actual non-secret environment comparison. Record an actual demo rollback test and link its result.
- [ ] Confirm failed/pending/unknown required checks never produce ready. Record authorized human approval and release decision separately.
- [ ] Confirm ongoing summary, timeline, before/after report and real acknowledgement/action timings reflect recorded events only.
- [ ] Connect an authorized Bitbucket test workspace, discover declared package or component relationships, show exact source and mark unknown or inferred relationships. Verify unsupported and inaccessible repositories are reported, not silently omitted or treated as unaffected.
- [ ] Link a real test PR, surface its actual review state, and verify permissions. Do not claim a PR review or code edit occurred without the corresponding Bitbucket action.
- [ ] Link a test Confluence page, propose a relevant documentation diff, obtain any configured approval, publish the authorized change, and verify the resulting version and notifications. Test concurrent edit/version conflict and preserve existing content.
- [ ] Record a workaround, responsible owner and review date; verify reminder and follow-up. Verify missing and known-expiring evidence handling.
- [ ] Exercise the separate secure-note creation, authorized recipient access and issue linkage with synthetic secrets. Confirm the normal email intake does not claim to encrypt or retroactively secure submitted secrets.
- [ ] Review and test the note security design, key distribution, tenant and issue permissions, expiry on every read, one-time-read concurrency, retry/recovery and audit metadata access. Do not claim end-to-end encryption or guaranteed deletion without implementation and independent review.
- [ ] Validate privacy-aware usage analytics against recorded events and permission-filtered views; show missing data and exclude plaintext notes, keys and secret-bearing metadata.
- [ ] Verify test evidence against current code/decision revision, and mark absent revisions unknown and outdated evidence stale; do not silently accept a previous passing run.
- [ ] Exercise known consumers across pass, fail, pending and unknown; verify that inaccessible dependencies are not treated as unaffected.
- [ ] Record, review and resolve quarantined tests, temporary exceptions and evidence-backed vulnerability status decisions using permitted test data.
- [ ] Verify both activity-map modes using real recorded event dates, separate legends, configured timezone, authorized project filtering, date drilldown and explicit unknown coverage. Verify that viewing an empty day is not misrepresented when a source is unavailable.
- [ ] Demonstrate meaningful Rovo, Teamwork Graph and rovo:mcp capabilities and verify their permissions and configuration; record Marketplace listing eligibility and review evidence.

## C. Failure and integrity tests

- [ ] Repeated delivery of the same email/Jira event does not duplicate the parent or generated tasks.
- [ ] Ambiguous email/form duplicates are sent to review; they are not silently merged.
- [ ] Unmapped service, unknown owner, missing evidence, failed attachment, unauthorized sender and inaccessible links do not silently pass.
- [ ] Failed Jira writes, disconnected email channel and failed notifications are visible with a practical retry/review path.
- [ ] A changed decision can invalidate linked evidence until reviewed. Failed/pending/unknown/not-applicable cases use explicit policy and authorization.
- [ ] Concurrent edits, replayed events and app-generated Jira updates do not create infinite loops or overwrite later decisions.
- [ ] Secure note tests cover wrong/unauthorized recipient, expired note, lost key, revoked access, simultaneous reads, replayed request, notification content and audit/log/AI leakage. Do not claim screenshot prevention or instant erasure from backups.
- [ ] Screenshots and human-reported results are not labelled machine-verified. Do not claim real cloud, repository, datastore, log or CI connectivity unless implemented and tested; report disabled or inaccessible Bitbucket/Confluence connections explicitly.

## D. Business and competition proof

- [ ] Compare the same scenario against configured native Jira/JSM and at least one relevant existing option. Document overlaps honestly.
- [ ] Capture active coordination person-minutes separately from elapsed time; include setup, missed links and notification noise. A demo is not a customer ROI study.
- [ ] Test judge installation on a separate site and write complete configuration instructions.
- [ ] Resolve ordinary distribution vs Marketplace submission constraint with current Atlassian docs and, if necessary, organizer guidance.
- [ ] Prepare a public YouTube video under five minutes; demonstrate the full flow within the first three minutes.
- [ ] Verify category and qualifying bonus evidence, original work and English submission requirements before submitting.

## Work areas for the team

These are parallel responsibilities for one product, not separate product versions. One person can hold more than one role.

1. Product/research: validate the workflow with software teams; compare existing tools; maintain acceptance criteria.
2. Forge/Jira: app installation, permissions, issue intake, idempotent linked tasks and authorized notifications.
3. Product interface: configuration, forms, change workspace, readiness, summaries and accessible status/error handling.
4. Workflow/data: policy, evidence provenance, decision changes, readiness, timelines, reports, retention and recovery.
5. Integration/submission: Confluence, Rovo, Teamwork Graph, MCP, judge setup and marketplace/installation conflict.
6. QA/demo: actual demo service and tests, adversarial cases, timing study and honest video.

Use an authorized test site and a designated test mailbox for end-to-end verification. Keep production data and credentials out of demo fixtures.

## Optional CRM live acceptance

- [ ] Confirm CRM starts off. Enable it with a project administrator and check both Jira entry points.
- [ ] Create a synthetic account with a Jira owner, contact, note, and follow-up. Link it to a same-project issue and verify the impact view and project link from that issue.
- [ ] Confirm a viewer can read permitted records and receives no write controls. Use an issue the viewer cannot browse and verify its details are omitted.
- [ ] Edit from two authorized sessions. Verify the stale save asks for a refresh and preserves the winning change.
- [ ] Disable and re-enable CRM. Confirm records are hidden while off and restored after re-enabling. Check keyboard use and layout in Jira light and dark modes.

## Operational review live acceptance

- [ ] Post a grouped evidence request and verify one Jira comment with the requested checks and a working source link.
- [ ] Record a non-secret rollback plan, a temporary exception with a review date, and a team-reported vulnerability decision. Verify comment attribution and approver enforcement for review outcomes.
- [ ] Print the current release review from a Jira issue and confirm the printout includes the release review only.
