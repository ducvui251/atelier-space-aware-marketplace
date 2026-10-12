import { execFileSync } from 'node:child_process';
const [project]=process.argv.slice(2);
if(!project)throw new Error('Compose project required');
const ids=execFileSync('docker',['ps','-q','--filter',`label=com.docker.compose.project=${project}`],{encoding:'utf8'}).trim().split('\n').filter(Boolean);
if(!ids.length)throw new Error('No running production project');
let gateway=false;
for(const container of JSON.parse(execFileSync('docker',['inspect',...ids],{encoding:'utf8'}))){
  const service=container.Config.Labels['com.docker.compose.service'];
  for(const [port,bindings]of Object.entries(container.NetworkSettings.Ports))for(const binding of bindings??[]){
    const allowed=(service==='web-gateway' && port==='3000/tcp' && binding.HostPort==='3000') || (service==='grafana' && port==='3000/tcp' && binding.HostPort==='13300');
    if(!allowed || binding.HostIp!=='127.0.0.1')throw new Error(`Unexpected published port: ${service} ${port} ${binding.HostIp}:${binding.HostPort}`);
    if(service==='web-gateway')gateway=true;
  }
}
if(!gateway)throw new Error('Gateway loopback binding missing');
console.log('Production ports passed: Gateway loopback only; database/broker/services internal. Azure NSG requires separate cloud verification.');
