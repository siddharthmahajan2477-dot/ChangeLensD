# Report AppSail Development deployment runs in Jira

ChangeLens accepts signed results from the Catalyst CLI deployment step for a saved AppSail Development service. Jira shows the latest matching result for the issue and release environment, with the CI run ID, commit, exit code and timestamp. This records what the deployment command returned. Production promotions and console-only AppSail deployments remain visible in Catalyst.

## Set up the reporter

1. In Jira, open ChangeLens, then Deployment & Recovery (Cloud) and Connect Cloud. Save a Zoho Catalyst AppSail connection for the Development service.
2. Generate a dedicated Ed25519 keypair in your CI administration environment. Use DER SPKI base64url for the public key and DER PKCS#8 base64url for the private key. Keep the private key in the CI secret store as `CL_APPSAIL_PRIVATE_KEY`.
3. Expand **AppSail deployment results** on the saved connection. Paste the public key and click **Set up signed AppSail results**. Copy the displayed variables to the trusted deployment job.
4. Set `CATALYST_TOKEN` as a CI secret. Populate `CL_ISSUE_KEY`, `CL_CI_RUN_ID`, and `CL_COMMIT` from the pipeline. Use a CI run ID that is unique per deployment attempt, including retries, and the full lowercase Git commit SHA.
5. On the Linux CI runner install `zcatalyst-cli@1.30.0` and run the deployment with the wrapper below. Use the same build options you already supply to Catalyst. The wrapper invokes the signed deployment step, delivers the result to Jira, and preserves a failed deployment exit code.

   ```sh
   node scripts/deploy-appsail.mjs ./dist node20 nodejs "node server.js"
   ```

6. Open the Jira issue and choose the mapped environment. Click **Refresh deployment evidence**. The latest accepted result appears under **AppSail Development · signed CI result** and in the Cloud report snapshot.

Reconnect or replace the saved service credentials, then set up result signing again to bind the signer to the new saved connection. An interrupted runner that returns no terminal CLI exit code produces no result. A failure to deliver a result fails the reporting step rather than showing a fabricated Jira result.

[Zoho AppSail CI deployment](https://docs.catalyst.zoho.com/en/pipelines/help/deployments/deploy-to-appsail/) · [Zoho Development and Production deployment support](https://docs.catalyst.zoho.com/en/faq/general/deploy-to-production-from-cli-or-ci/)
