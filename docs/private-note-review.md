# Private note security review handoff

New notes use AES-256-GCM in the browser with a fresh random key and 96-bit IV per note. Forge receives ciphertext, the IV and a SHA-256 key verifier. It never receives the decryption key from the current UI. The author shares the generated key and note code separately through trusted channels. Issue access, recipient identity, expiry and revocation are checked on the server. A conditional storage write allows only one successful retrieval attempt. A lost response can consume the note, so the author must create a new one if recovery is needed.

The Forge application delivers the JavaScript that handles plaintext in both browsers. Compromised clients, compromised app builds, and recipients copying text are outside this protection. Earlier notes retain their original encrypted-at-rest and repeat-read behavior until expiry. The app does not claim immediate erasure from backups.

Independent review remains pending. Review the installed Forge bundle and runtime with two users. Cover recipient issue access, wrong keys, parallel opens, revocation during an open, expiry, issue moves, cross-installation isolation, and whether plaintext or keys appear in logs, request traces or storage. Use synthetic notes until that review and live checks pass.

- [AES-GCM parameters](https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams)
- [Forge secret storage](https://developer.atlassian.com/platform/forge/storage-reference/kvs-api-secret/)
