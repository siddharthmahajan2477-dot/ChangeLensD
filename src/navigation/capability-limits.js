export const capabilityLimits = Object.freeze([
  'Cloud credentials used by ChangeLens are read-only.',
  'Rollback capability is held by a separate, explicitly configured protected CI workflow. ChangeLens records receipts; it does not deploy.',
  'AI cannot approve releases or post comments on its own. A permitted user can review and explicitly post a draft in Jira.',
  'A deployment ID or commit is not proof of a digest match.',
  'An HTTP 200 means the endpoint responded at the time of the check.',
  'A dispatched rollback is not a successful rollback.',
  'Team-reported evidence is attributed, not verified.'
]);