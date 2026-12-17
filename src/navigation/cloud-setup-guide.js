import { cloudProviders } from '../release/cloud-connection.js';

export function matchingCloudProviders(query) {
  const words=String(query).trim().toLowerCase().split(/\s+/).filter(Boolean);
  return Object.entries(cloudProviders)
    .filter(([id,{label}])=>words.every(word=>(id+' '+label).toLowerCase().includes(word)))
    .sort(([,left],[,right])=>left.label.localeCompare(right.label));
}

export function cloudFieldHelp(key,label,secret) {
  if (secret) {
    if (key==='privateKey') return 'Use the PEM private key for the dedicated read credential. Paste the complete block, including the BEGIN and END lines.';
    if (key==='sessionToken') return 'Temporary credentials include a session token alongside the access key and secret. Leave this empty for permanent credentials.';
    return 'Open the provider’s API access or credentials settings and copy the '+label+'. Use read-only access for the selected workload.';
  }
  if (key==='zohoDataCenter') return 'Use the region of your Catalyst account, for example IN for api.catalyst.zoho.in.';
  if (key==='zohoEnvironment') return 'Copy the environment from the Catalyst console. Enter Development or Production.';
  if (key==='zohoService') return 'Copy the AppSail ID from the service Overview tab in the Catalyst console.';
  if (key==='endpoint') return 'Copy the API server or Nova Compute endpoint from the provider. Example Kubernetes origin is https://cluster.example.com.';
  if (key==='region'||key==='zone') return 'Open the workload overview and copy the exact region or zone code. Examples include us-east-1 and fr-par-1.';
  if (key==='namespace') return 'Open the deployment’s details in the cluster console. Copy its namespace, for example staging.';
  if (key==='container') return 'Copy the container name from the workload configuration, for example web.';
  if (key==='hostname') return 'Copy the production domain shown in the project’s Domains settings, for example app.example.com.';
  if (key==='clientEmail') return 'Copy the dedicated service account email from Google Cloud IAM.';
  if (/\bUUID\b/i.test(label)) return 'Copy this identifier from the resource details. A UUID looks like 123e4567-e89b-12d3-a456-426614174000.';
  if (/\bnumeric ID\b/i.test(label)) return 'Copy the number shown in the resource details, for example 123456.';
  if (/\bOCID\b/i.test(label)) return 'Use Copy OCID in the OCI resource details. An OCID starts with ocid1.';
  return /\bID\b/i.test(label)
    ? 'Copy the exact '+label+' from the provider’s resource details or settings.'
    : 'Open the workload details in the provider console and copy the exact '+label+'.';
}
