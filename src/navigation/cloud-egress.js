export async function approveCloudOrigin(origin) {
  const {permissions}=await import('@forge/bridge');
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(origin));
  const key='cloud-'+Array.from(new Uint8Array(bytes).slice(0,12),byte=>byte.toString(16).padStart(2,'0')).join('');
  const {results}=await permissions.egress.get({keys:[key]});
  if(results.some(group=>group.configured.some(row=>row.domain===origin && row.type.includes('FETCH_BACKEND_SIDE')))) return;
  await permissions.egress.set({egresses:[{key,description:'Read cloud workload evidence in ChangeLens',
    configured:[{domain:origin,type:['FETCH_BACKEND_SIDE']}]}]});
}
