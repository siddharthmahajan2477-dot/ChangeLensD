const field = (label,description)=>({label,fields:{server:description,token:label+' read token'},secrets:['token']});

export const nativeInstanceFields = {
  'native-akamai':field('Akamai Linode','Linode instance ID'),
  'native-hetzner':field('Hetzner Cloud','Server numeric ID'),
  'native-vultr':field('Vultr Cloud Compute','Instance UUID'),
  'native-upcloud':field('UpCloud','Server UUID'),
  'native-scaleway':{...field('Scaleway Instance','Instance UUID'),fields:{zone:'Instance zone',server:'Instance UUID',token:'Scaleway secret key'}},
  'native-ionos':{...field('IONOS Cloud','Server UUID'),fields:{datacenter:'Virtual data center UUID',server:'Server UUID',token:'IONOS API token'}},
  'native-ovh':{...field('OVHcloud Public Cloud (EU API)','Instance UUID'),fields:{project:'Public Cloud project ID',server:'Instance UUID',token:'OVHcloud OAuth access token'}},
  'native-stackit':{...field('STACKIT Compute','Server UUID'),fields:{project:'STACKIT project UUID',region:'STACKIT region',server:'Server UUID',token:'STACKIT bearer access token'}},
  'native-ibm':{label:'IBM Cloud VPC',fields:{region:'VPC region',server:'Virtual server instance ID',token:'IBM Cloud API key'},secrets:['token']},
  'native-oracle':{label:'Oracle Cloud Infrastructure Compute',fields:{region:'Commercial OCI region',server:'Instance OCID',tenant:'Tenancy OCID',user:'User OCID',fingerprint:'API key fingerprint',privateKey:'RSA signing private key (PEM)'},secrets:['privateKey']},
  'native-alibaba':{label:'Alibaba Cloud ECS',fields:{region:'ECS region',server:'ECS instance ID',accessKeyId:'AccessKey ID',secretAccessKey:'AccessKey secret',sessionToken:'STS token (optional)'},secrets:['accessKeyId','secretAccessKey','sessionToken']},
  'native-tencent':{label:'Tencent Cloud CVM',fields:{region:'CVM region',server:'CVM instance ID',accessKeyId:'Tencent SecretId',secretAccessKey:'Tencent SecretKey',sessionToken:'STS token (optional)'},secrets:['accessKeyId','secretAccessKey','sessionToken']},
  'native-exoscale':{label:'Exoscale Compute',fields:{zone:'Compute zone',server:'Instance UUID',accessKeyId:'Exoscale API key',secretAccessKey:'Exoscale API secret'},secrets:['accessKeyId','secretAccessKey']}
};
