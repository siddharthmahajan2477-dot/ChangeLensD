const centers = {
  us:['zoho.com','zoho.com'],
  eu:['zoho.eu','zoho.eu'],
  in:['zoho.in','zoho.in'],
  au:['zoho.com.au','zoho.com.au'],
  ca:['zohocloud.ca','zohocloud.ca'],
  jp:['zoho.jp','zoho.jp'],
  sa:['zoho.sa','zoho.sa']
};
const id=/^[1-9]\d{0,29}$/;
const oauth=/^[A-Za-z0-9._~-]{1,1024}$/;
const unavailable=reason=>({status:'unavailable',reason});

export async function inspectAppSail(config,get) {
  const center=config.zohoDataCenter?.toLowerCase();
  const stage={development:'Development',production:'Production'}[config.zohoEnvironment?.toLowerCase()];
  if (!Object.hasOwn(centers,center) || typeof stage!=='string' ||
      ![config.zohoOrg,config.zohoProject,config.zohoService].every(value=>typeof value==='string'&&id.test(value)) ||
      ![config.clientId,config.clientSecret,config.refreshToken].every(value=>typeof value==='string'&&oauth.test(value))) {
    return unavailable('Check the Zoho data center, environment, resource IDs and OAuth credentials.');
  }
  const [api,accounts]=centers[center];
  const grant=await get('https://accounts.'+accounts+'/oauth/v2/token',{
    method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({grant_type:'refresh_token',client_id:config.clientId,
      client_secret:config.clientSecret,refresh_token:config.refreshToken}).toString()
  });
  if (['invalid_client','invalid_client_secret','invalid_grant','invalid_token'].includes(grant?.error)) {
    return {...unavailable('Zoho rejected the OAuth credential. Check its data center and read scope.'),accessDenied:true};
  }
  if (typeof grant?.access_token!=='string' || !oauth.test(grant.access_token)) {
    return unavailable('Could not refresh Zoho authorization.');
  }
  const response=await get('https://api.catalyst.'+api+'/baas/v1/project/'+config.zohoProject+'/appsail',{
    method:'GET',headers:{Accept:'application/vnd.catalyst.v2+json',Authorization:'Bearer '+grant.access_token,
      'CATALYST-ORG':config.zohoOrg,'X-CATALYST-Environment':stage}
  });
  if (!Array.isArray(response?.data) || response.data.length>1000) return unavailable('Zoho did not return AppSail service records.');
  const matches=response.data.filter(row=>row?.id===config.zohoService && row.project_details?.id===config.zohoProject);
  if (matches.length!==1 || typeof matches[0].status!=='boolean') {
    return unavailable('Zoho did not confirm a unique service status for this project and environment.');
  }
  return {status:'observed',provider:'Zoho Catalyst AppSail',checkedAt:new Date().toISOString(),
    resourceId:config.zohoService,...(typeof matches[0].name==='string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(matches[0].name) ? {serviceName:matches[0].name} : {}),scope:stage+' · Zoho service status flag: '+String(matches[0].status),
    reason:'AppSail returned service state. Per-deployment results are available in the Catalyst console.'};
}
