/** Paz Church: publisher + Cloudflare R2 photo storage. Upload routing fix 2027-01-01. Secrets: GITHUB_TOKEN, PUBLISH_PASSWORD. R2 binding: PAZ_PHOTOS. */
export default {async fetch(request,env){
 const url=new URL(request.url),origin=request.headers.get("Origin")||"",allowed=env.ALLOWED_ORIGIN||"https://pazchurch099-png.github.io";
 const cors={"Access-Control-Allow-Origin":allowed,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type","Vary":"Origin"};
 if(request.method==="GET"&&(url.pathname.startsWith("/photo/")||url.pathname.startsWith("/download/"))){
  if(!env.PAZ_PHOTOS)return json({error:"Armazenamento R2 ainda não vinculado."},503,{"Access-Control-Allow-Origin":"*"});
  const dl=url.pathname.startsWith("/download/"),key=decodeURIComponent(url.pathname.slice(dl?10:7));
  if(!key||key.includes(".."))return json({error:"Foto não encontrada."},404,{"Access-Control-Allow-Origin":"*"});
  const obj=await env.PAZ_PHOTOS.get(key);if(!obj)return json({error:"Foto não encontrada."},404,{"Access-Control-Allow-Origin":"*"});
  const headers=new Headers({"Content-Type":obj.httpMetadata?.contentType||"application/octet-stream","Cache-Control":"public, max-age=31536000, immutable","Access-Control-Allow-Origin":"*","Cross-Origin-Resource-Policy":"cross-origin","ETag":obj.httpEtag});
  headers.set("Content-Disposition",dl?'attachment; filename="paz-church-foto"':"inline");return new Response(obj.body,{headers});
 }
 if(request.method==="OPTIONS")return new Response(null,{headers:cors});
 if(origin!==allowed)return json({error:"Origem não autorizada."},403,cors);
 if(request.method!=="POST")return json({error:"Método não permitido."},405,cors);
 if(!env.PUBLISH_PASSWORD)return json({error:"Serviço ainda não configurado."},503,cors);
 let body;try{const raw=await request.text();if(raw.length>12000000)return json({error:"Arquivo muito grande. Tente uma foto menor."},413,cors);body=JSON.parse(raw)}catch{return json({error:"Dados inválidos."},400,cors)}
 if(!safeEqual(String(body.password||""),String(env.PUBLISH_PASSWORD)))return json({error:"Senha de publicação incorreta."},401,cors);
 if(url.pathname==="/upload"){
  if(!env.GITHUB_TOKEN)return json({error:"Token do GitHub não configurado."},503,cors);
  const match=/^data:(image\\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(String(body.dataUrl||""));
  if(!match)return json({error:"Formato de imagem inválido."},400,cors);
  const type=match[1];let binary;try{binary=atob(match[2])}catch{return json({error:"Imagem codificada inválida."},400,cors)}
  const bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
  if(bytes.byteLength>8500000)return json({error:"Esta foto ainda está muito grande. Tente uma foto menor."},413,cors);
  const ext=type.split("/")[1].replace("jpeg","jpg"),path="fotos/"+crypto.randomUUID()+"."+ext;
  let encoded="";for(let i=0;i<bytes.length;i+=0x8000)encoded+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
  const owner=env.GITHUB_OWNER||"pazchurch099-png",repo=env.GITHUB_REPO||"Fotos-do-cultoo",branch=env.GITHUB_BRANCH||"main";
  const api="https://api.github.com/repos/"+owner+"/"+repo+"/contents/"+path;
  const headers={"Authorization":"Bearer "+env.GITHUB_TOKEN,"Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","User-Agent":"PazChurch-Publisher","Content-Type":"application/json"};
  try{
   const saved=await fetch(api,{method:"PUT",headers,body:JSON.stringify({message:"Adicionar foto à galeria Paz Church",content:btoa(encoded),branch})});
   const result=await saved.json();if(!saved.ok)throw Error(result.message||"O GitHub recusou o envio da foto.");
   const photoUrl="https://raw.githubusercontent.com/"+owner+"/"+repo+"/"+branch+"/"+path;
   return json({success:true,key:path,url:photoUrl,downloadUrl:photoUrl},200,cors);
  }catch(e){return json({error:e.message||"Erro ao salvar foto no GitHub."},502,cors)}
 }
 if(url.pathname!=="/")return json({error:"Rota não encontrada."},404,cors);
 if(!env.GITHUB_TOKEN)return json({error:"Token do GitHub não configurado."},503,cors);
 const page=String(body.html||"");if(!page.startsWith("<!DOCTYPE html>")||!page.includes("Paz Church")||page.length>7500000)return json({error:"HTML inválido ou acima do limite permitido."},400,cors);
 const owner=env.GITHUB_OWNER||"pazchurch099-png",repo=env.GITHUB_REPO||"Fotos-do-cultoo",branch=env.GITHUB_BRANCH||"main",api=`https://api.github.com/repos/${owner}/${repo}/contents/index.html`;
 const headers={"Authorization":`Bearer ${env.GITHUB_TOKEN}`,"Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","User-Agent":"PazChurch-Publisher","Content-Type":"application/json"};
 try{const current=await fetch(`${api}?ref=${encodeURIComponent(branch)}`,{headers});if(!current.ok)throw Error("Não consegui consultar o arquivo atual no GitHub.");const file=await current.json(),bytes=new TextEncoder().encode(page);let binary="";for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));const update=await fetch(api,{method:"PUT",headers,body:JSON.stringify({message:"Publicação do site pelo editor Paz Church",content:btoa(binary),sha:file.sha,branch})});const result=await update.json();if(!update.ok)throw Error(result.message||"O GitHub recusou a atualização.");return json({success:true,commit:result.commit?.sha||null,message:"HTML enviado ao GitHub."},200,cors)}catch(e){return json({error:e.message||"Erro ao publicar."},502,cors)}
}};
function safeEqual(a,b){if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0}
function json(data,status,headers={}){return new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store",...headers}})}
