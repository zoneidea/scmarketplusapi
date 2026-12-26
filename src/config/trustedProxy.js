const {isIP}=require('node:net');
function trustedProxies(value) {
  if (!value?.trim()) return false;
  const entries=value.split(',').map(item=>item.trim());
  for (const entry of entries) {
    const [ip,prefix,...rest]=entry.split('/');
    const version=isIP(ip);
    if (!version || rest.length || (prefix!==undefined && (!/^\d+$/.test(prefix) || Number(prefix)<1 || Number(prefix)>(version===4?32:128))))
      throw new Error('TRUSTED_PROXY_CIDRS must contain explicit proxy IPs or CIDRs');
  }
  return entries;
}
module.exports={trustedProxies};
