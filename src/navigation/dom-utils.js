export function publicUrl(value){
 if(typeof value!=='string'||/[\s\\\x00-\x1f]/u.test(value))return null;
 try{
   const u=new URL(value),host=u.hostname.toLowerCase().replace(/\.$/,'');
   if(u.protocol!=='https:'||u.username||u.password||!host.includes('.')||host.endsWith('.localhost')||host.endsWith('.local')||host.includes(':'))return null;
   const [a,b]=host.split('.').map(Number);
   if(/^\d+\.\d+\.\d+\.\d+$/.test(host)&&(a===0||a===10||a===127||a>=224||a===172&&b>=16&&b<=31||a===192&&b===168||a===169&&b===254||a===100&&b>=64&&b<=127||a===198&&(b===18||b===19)))return null;
   return u.href;
 }catch{return null;}
}
export async function openPublicUrl(router,value){
 const url=publicUrl(value);
 if(!url)throw Error('Link unavailable.');
 return router.open(url);
}
