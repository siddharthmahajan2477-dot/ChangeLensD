export function needsToken(name,data){
 if(name==='manageCloudConnection')return true;
 if(name==='jiraCrm')return !['overview','account'].includes(data?.action);
 if(name==='rehearsal')return data?.action!=='read';
 if(name==='getProjectReport')return data?.saveBaseline===true;
 if(name==='exceptionSettings')return typeof data?.enabled==='boolean';
 if(name==='acknowledgeOwnership'||name==='cancelCloudRollback'||name==='requestCloudRollback')return true;
 return /^(save|set|approve|publish|create|openPrivate|revoke|retry|escalate|notify|record|submit|add|requestReview|issueRelease)/.test(name);
}
