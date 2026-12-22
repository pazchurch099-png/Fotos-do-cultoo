/**
 * Paz Church - serviço seguro de publicação
 * Cloudflare Worker. Configure secrets GITHUB_TOKEN e PUBLISH_PASSWORD.
 * Vars opcionais: GITHUB_OWNER, GITHUB_REPO, GITHUB_BRANCH, ALLOWED_ORIGIN.
 */
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = env.ALLOWED_ORIGIN || "https://pazchurch099-png.github.io";
    const cors = {"Access-Control-Allow-Origin":allowed,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type","Vary":"Origin"};
    if (request.method === "OPTIONS") return new Response(null,{headers:cors});
    if (origin !== allowed) return json({error:"Origem não autorizada."},403,cors);
    if (request.method !== "POST") return json({error:"Método não permitido."},405,cors);
    if (!env.GITHUB_TOKEN || !env.PUBLISH_PASSWORD) return json({error:"Serviço ainda não configurado."},503,cors);
    let body;
    try { const raw=await request.text(); if(raw.length>8_000_000)return json({error:"Arquivo muito grande. Reduza o tamanho das fotos."},413,cors); body=JSON.parse(raw); }
    catch { return json({error:"Dados inválidos."},400,cors); }
    if(!safeEqual(String(body.password||""),String(env.PUBLISH_PASSWORD)))return json({error:"Senha de publicação incorreta."},401,cors);
    const page=String(body.html||"");
    if(!page.startsWith("<!DOCTYPE html>")||!page.includes("Paz Church")||page.length>7_500_000)return json({error:"HTML inválido ou acima do limite permitido."},400,cors);
    const owner=env.GITHUB_OWNER||"pazchurch099-png",repo=env.GITHUB_REPO||"Fotos-do-cultoo",branch=env.GITHUB_BRANCH||"main";
    const api=`https://api.github.com/repos/${owner}/${repo}/contents/index.html`;
    const headers={"Authorization":`Bearer ${env.GITHUB_TOKEN}`,"Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","User-Agent":"PazChurch-Publisher","Content-Type":"application/json"};
    try {
      const current=await fetch(`${api}?ref=${encodeURIComponent(branch)}`,{headers});
      if(!current.ok)throw new Error("Não consegui consultar o arquivo atual no GitHub.");
      const file=await current.json(),bytes=new TextEncoder().encode(page); let binary="";
      for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
      const update=await fetch(api,{method:"PUT",headers,body:JSON.stringify({message:"Publicação do site pelo editor Paz Church",content:btoa(binary),sha:file.sha,branch})});
      const result=await update.json(); if(!update.ok)throw new Error(result.message||"O GitHub recusou a atualização.");
      return json({success:true,commit:result.commit?.sha||null,message:"HTML enviado ao GitHub."},200,cors);
    } catch(error) { return json({error:error.message||"Erro ao publicar."},502,cors); }
  }
};
function safeEqual(a,b){if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0}
function json(data,status,headers={}){return new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store",...headers}})}
