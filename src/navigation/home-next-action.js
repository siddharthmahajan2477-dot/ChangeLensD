export function cloudReviewAction(data) {
  if (!data?.environments?.length) return {kind:'connect',label:'Connect Cloud',detail:'Set up a cloud connection to check this workload.'};
  if (!data.environment) return {kind:'choose',label:'Choose environment',detail:'Select an environment to check its deployed workload.'};
  if (data.live?.accessDenied) return {kind:'credentials',label:'Update credentials',detail:'The provider denied access to this environment.'};
  return {kind:'verify',label:'Verify deployment',detail:'Check the live workload for '+data.environment+'.'};
}

export function cloudFailureAction(payload,reason) {
  if (reason==='invalid-endpoint') return 'Edit API endpoint';
  if (reason==='hosting-approval') return 'Request domain approval';
  if (payload?.action==='disconnect') return 'Reload saved connections';
  if (['access-denied','authentication-required'].includes(reason)) return 'Update credentials';
  if (reason==='resource-not-found') return 'Check workload details';
  if (reason==='rate-limited') return 'Retest connection';
  return payload?.config ? 'Edit workload details' : 'Retest connection';
}
