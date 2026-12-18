# Postmark email intake

ChangeLens can create one Jira issue from an inbound Postmark delivery. Use a dedicated inbound message stream and a limited Jira test project. Jira needs to accept issue creation by the Forge app with the configured issue type, including the Summary, Description and Labels fields. Any additional required fields must have Jira defaults.

## Inbound setup from the Jira project page

1. Open **ChangeLens → Connections → Postmark email → Open setup** as a Jira project administrator.
2. In **Sender**, enter the allowed addresses or use your signed-in Atlassian email when Jira makes it available. In **Receiver**, enter the Postmark inbound email address and select the Jira issue type. Save the form. Copy the generated credential-bearing webhook URL into your Postmark inbound stream. Keep the URL private.
3. Send a new message from an allowed address to the Postmark inbound address. Open **Email Intake Recovery** and verify that the receipt links to the issue created in the selected project.

This browser-managed route handles inbound issue creation. The existing deployment-managed route supports the mailbox gateway, acknowledgement and reply configuration below.

## Import a selected message from Gmail

The Gmail connector uses Forge external authentication. Register a Google OAuth web client, enable the Gmail API, add the test mailbox to the consent screen, and use `https://id.atlassian.com/outboundAuth/finish` as the redirect URI. Set the manifest variable `CHANGE_LENS_GMAIL_CLIENT_ID` to the registered client ID when deploying. Configure the client secret for the `changelens-gmail` Forge provider through the Forge CLI prompt. Keep the secret out of the repository.

In the ChangeLens Jira project, open **Connections → Connect an existing inbox → Open Gmail setup**. Authorize a test mailbox, load its recent inbox messages, select a message with a plain-text body and choose the Jira issue type. Jira creates the issue with the signed-in Jira user's permissions. Only the selected message is imported, and attachments are skipped.

To verify, send a new text email to the test mailbox and import it twice in the same Jira project. The first import should return the issue key. The second should return that same key as an existing import. Search the Jira project for the unique subject to confirm that exactly one issue exists. An unconfirmed create is reconciled against Jira before reporting a duplicate.

## Deployment-managed intake and correspondence

Set these Forge variables in the target environment before deploying.

| Variable | Value |
| --- | --- |
| `CL_EMAIL_INSTALLATION_ID` | UUID of the intended Forge Jira installation. |
| `CL_EMAIL_PROJECT_ID` | Numeric Jira project ID. |
| `CL_EMAIL_ISSUE_TYPE_ID` | Numeric Jira issue type ID. |
| `CL_EMAIL_ALLOWED_SENDERS` | Comma-separated sender addresses. Use a test address first. |
| `CL_POSTMARK_WEBHOOK_SECRET` | Encrypted Forge variable containing a random secret of 32â€“128 URL-safe characters. |
| `CL_EMAIL_SENDER_CODE_HASHES` | Optional encrypted variable containing a JSON object mapping each allowed lowercase address to a lowercase SHA-256 hex digest of a random 32â€“128 character URL-safe code. |
| `CL_EMAIL_MAILBOX_GATEWAY_SECRET` | Encrypted variable enabling required authenticated-mailbox proof from a trusted mail gateway. Use a random secret of at least 32 characters. |

After deployment and installation upgrade, create the URL with `forge.cmd webtrigger create --functionKey cl-postmark-inbound` and select the target Jira installation. Configure the Postmark inbound webhook with HTTPS Basic authentication, username `changelens`, and the same secret. Keep the credential-bearing URL private.

Use a new test email with a subject and a plain-text body. Verify Jira receives one issue with the subject, body and email intake note. Replay the same Postmark delivery and verify it still maps to one issue. The webhook authenticates the configured Postmark delivery. The sender allowlist checks the address reported by Postmark, which by itself cannot establish sender identity.

When sender codes are configured, an email must start with `ChangeLens-Code: <code>` on its own line. ChangeLens checks the code and removes that line before writing the Jira description. Issue a separate code per sender. Possession of the code authorizes intake and is distinct from SMTP sender identity. Keep the code private and rotate it if forwarded or exposed.

To require mailbox verification, put a trusted gateway in front of the webhook. It must verify the exact mailbox identity, such as through an authenticated submission gateway enforcing ownership of the envelope sender. Domain alignment alone cannot confirm an individual mailbox. Import `createMailboxHeaders` from `scripts/mailbox-gateway-proof.mjs` on the gateway and pass its verified mailbox identity, the exact Postmark-shaped body, and the shared secret. Forward the returned headers and the same body over HTTPS with the existing Basic credentials. Produce a new proof on retries. ChangeLens accepts a five-minute clock window. A plain Postmark webhook cannot supply this proof and will be rejected when the variable is set. Do not generate proofs from headers supplied by the original email.

Use `ChangeLens-Change-ID: checkout-api-v2` as the first line after any sender code to match across channels. Deliveries with an existing change ID in the project are held in the email recovery panel. The original message stays with the provider for administrator review. ChangeLens leaves open whether simultaneous submissions from other channels are duplicates and does not merge issues.

Requests are limited to 512 KiB including encoded attachments. ChangeLens attempts to upload up to five supported text, image, or PDF files with a combined size of 256 KiB. Unsupported files stay in the original email. Check **Email intake recovery** on the project page for incomplete uploads and uncertain issue creation. Jira description text is limited to 16,000 characters and 500 lines. Restrict project access to people allowed to read messages routed to Jira.

If delivery fails after Jira creation might have started, look for the correlation label from the Forge log in the configured project. A replay can reconcile an existing issue once Jira indexes it. If Jira definitively rejected creation, fix the Jira configuration and submit a new email only after confirming no issue was created. Keep the correlation label on the original issue for reconciliation. Receipts remain in Forge storage for duplicate protection.

- [Postmark inbound webhook](https://postmarkapp.com/developer/webhooks/inbound-webhook)
- [Postmark webhook authentication](https://postmarkapp.com/developer/webhooks/webhooks-overview)
- [Forge webtrigger command](https://developer.atlassian.com/platform/forge/cli-reference/webtrigger/)

## Reporter correspondence

Configure the Forge environment variables `CL_POSTMARK_SERVER_TOKEN` (encrypted), `CL_MAIL_FROM` (verified Postmark sender), and `CL_MAIL_REPLY_ADDRESS` (inbound mailbox supporting plus addressing). The installation and project must match the intake configuration. A gateway-attested or code-verified sender receives a creation acknowledgement. The issue editor can explicitly publish a customer-visible message. A reply to the tagged address is routed to the original issue after sender and project checks. An uncertain provider response requires checking delivery activity before retrying.

Verify with one real mailbox, one duplicate delivery and one unauthorized sender. Postmark documents the [send endpoint](https://postmarkapp.com/developer/api/email-api) and [inbound webhook payload](https://postmarkapp.com/developer/webhooks/inbound-webhook).


## Choose what the reporter receives

Open **Jira-to-reporter email** on an issue with a verified email thread. Current status and recent status, priority, and resolution changes are selected by default. Choose whether to include the change report or acceptance-criterion verdicts, enter an optional note, and choose a PDF if needed. Preview the body and the selected PDF content before sending. If the included Jira data changes, generate a new preview. Incoming messages and attachments still enter through the configured intake route.
