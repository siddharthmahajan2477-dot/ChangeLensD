import { cloudProviders } from '../release/cloud-connection.js';

export function matchingCloudProviders(query, category = '') {
  const words=String(query).trim().toLowerCase().split(/\s+/).filter(Boolean);
  return Object.entries(cloudProviders)
    .filter(([id,{label,fields}])=>{
      const group = fields.namespace ? 'cluster' : id.startsWith('native-') || id === 'openstack' ? 'compute' : 'application';
      return (!category || category === group) && words.every(word=>(id+' '+label).toLowerCase().includes(word));
    })
    .sort(([,left],[,right])=>left.label.localeCompare(right.label));
}

export function cloudFieldHelp(key,label,secret) {
  if (secret) {
    if (key==='privateKey') return 'Use the PEM private key for the dedicated read credential. Paste the complete block, including the BEGIN and END lines.';
    if (key==='sessionToken') return 'Temporary credentials include a session token alongside the access key and secret. Leave this empty for permanent credentials.';
    return 'Open the provider’s API access or credentials settings and copy the '+label+'. Use read-only access for the selected workload.';
  }
  if (key==='zohoDataCenter') return 'Use the data-center region in your Catalyst account.';
  if (key==='zohoEnvironment') return 'Copy the environment from the Catalyst console. Enter Development or Production.';
  if (key==='zohoService') return 'Copy the AppSail ID from the service Overview tab in the Catalyst console.';
  if (key==='endpoint') return 'Copy the API server or Nova Compute endpoint from the provider.';
  if (key==='region'||key==='zone') return 'Open the workload overview and copy the exact region or zone code.';
  if (key==='namespace') return 'Open the deployment details in the cluster console and copy its namespace.';
  if (key==='container') return 'Copy the container name from the workload configuration.';
  if (key==='hostname') return 'Open Domains settings and copy the project domain.';
  if (key==='clientEmail') return 'Copy the dedicated service account email from Google Cloud IAM.';
  if (/\bUUID\b/i.test(label)) return 'Copy the UUID from the resource details.';
  if (/\bnumeric ID\b/i.test(label)) return 'Copy the numeric ID from the resource details.';
  if (/\bOCID\b/i.test(label)) return 'Use Copy OCID in the OCI resource details. An OCID starts with ocid1.';
  return /\bID\b/i.test(label)
    ? 'Copy the exact '+label+' from the provider’s resource details or settings.'
    : 'Open the workload details in the provider console and copy the exact '+label+'.';
}
