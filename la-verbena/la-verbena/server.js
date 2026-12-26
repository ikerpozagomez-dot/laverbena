const http=require('http'),fs=require('fs'),os=require('os'),path=require('path'),zlib=require('zlib');
const PORT=process.env.PORT||3000,store={},clients=new Set();
const ips=Object.values(os.networkInterfaces()).flat().filter(i=>i.family==='IPv4'&&!i.internal).map(i=>i.address);
const ip=process.env.IP||ips.find(a=>a.startsWith('192.168.'))||ips[0]||'localhost';
const local=r=>['127.0.0.1','::1','::ffff:127.0.0.1'].includes(r.socket.remoteAddress);
const msg=()=>`data: ${JSON.stringify(store)}\n\n`;
// Cache en memoria; los modelos binarios no se vuelven a comprimir.
const cache={};
const gestureFiles=new Set([
  'acknowledging.fbx','angry gesture.fbx','annoyed head shake.fbx','being cocky.fbx',
  'dismissing gesture.fbx','happy hand gesture.fbx','hard head nod.fbx','head nod yes.fbx',
  'lengthy head nod.fbx','relieved sigh.fbx',
  'shaking head no.fbx','thoughtful head shake.fbx','weight shift.fbx'
]);
const cacheFile=f=>{
  const file=path.join(__dirname,f),stat=fs.statSync(file),cached=cache[f];
  if(cached&&cached.mtimeMs===stat.mtimeMs&&cached.size===stat.size)return cached;
  const buf=fs.readFileSync(file);
  const gz=/\.(?:glb|fbx)$/i.test(f)?null:zlib.gzipSync(buf,{level:9});
  return cache[f]={mtimeMs:stat.mtimeMs,size:stat.size,buf,gz};
};
http.createServer((req,res)=>{
  const url=req.url.split('?')[0];
  if(url==='/events'){res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache'});res.write(msg());clients.add(res);return res.on('close',()=>clients.delete(res));}
  if(url==='/info'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({url:`http://${ip}:${PORT}`,host:local(req)}));}
  // Un mando pide a la pantalla principal que reenvíe el estado de la partida
  if(url==='/ping'){for(const c of clients)c.write('data: ping\n\n');res.writeHead(200,{'Content-Type':'text/plain'});return res.end('ok');}
  if(url==='/set'&&req.method==='POST'){
    let body='';
    req.on('data',d=>{body+=d;if(body.length>5000)req.destroy();});
    return req.on('end',()=>{
      try{
        const {path:p,data}=JSON.parse(body);
        // Solo el ordenador puede cambiar el estado de la partida
        if(!(/^players\/\w+$/.test(p)||(p==='game/state'&&local(req))))throw 0;
        store[p]=data;clients.forEach(c=>c.write(msg()));res.end('ok');
      }catch{res.writeHead(400);res.end();}
    });
  }
  let decodedUrl;try{decodedUrl=decodeURIComponent(url);}catch{res.writeHead(404);return res.end();}
  const isScript=/^\/(?:qr|GLTFLoader|SkeletonUtils|BufferGeometryUtils)\.js$/.test(url);
  const assetPath=decodedUrl.slice('/modelos/'.length),gesturePrefix='Gestures Pack Basic/';
  const isAvatarAsset=/^\/modelos\/\w+\.glb$/.test(decodedUrl)||assetPath==='Walking.fbx'||
    (assetPath.startsWith(gesturePrefix)&&gestureFiles.has(assetPath.slice(gesturePrefix.length)));
  const file=isScript?url.slice(1):isAvatarAsset?decodedUrl.slice(1):url==='/'&&'index.html';
  if(!file){res.writeHead(404);return res.end();}
  let c;try{c=cacheFile(file);}catch{res.writeHead(404);return res.end();}
  const isGlb=file.endsWith('.glb'),isFBX=file.endsWith('.fbx'),isJs=file.endsWith('.js'),gz=!isGlb&&!isFBX&&(req.headers['accept-encoding']||'').includes('gzip');
  const hdrs={
    'Content-Type':isJs?'text/javascript; charset=utf-8':isGlb?'model/gltf-binary':isFBX?'application/octet-stream':'text/html; charset=utf-8',
    'Cache-Control':isGlb||isFBX?'public, max-age=86400':'no-cache',
    'X-Content-Type-Options':'nosniff'
  };
  if(gz)hdrs['Content-Encoding']='gzip';
  res.writeHead(200,hdrs);res.end(gz?c.gz:c.buf);
}).listen(PORT,()=>console.log(`Pantalla principal: http://localhost:${PORT}\nMóviles (misma wifi): http://${ip}:${PORT}`));
