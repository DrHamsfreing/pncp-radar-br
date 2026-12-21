const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const API="https://pncp.gov.br/api/consulta/v1";
let kind="open",month=new Date(new Date().getFullYear(),new Date().getMonth(),1),selectedDay=null,loading=false;
const cache={open:[],due:[]};
function storageGet(k,fallback=""){try{return localStorage.getItem(k)??fallback}catch{return fallback}}
function storageSet(k,v){try{localStorage.setItem(k,v)}catch{}}
let saved;try{saved=new Set(JSON.parse(storageGet("pncp_saved","[]")))}catch{saved=new Set()}
const UF_NAMES={AC:"Acre",AL:"Alagoas",AP:"Amapá",AM:"Amazonas",BA:"Bahia",CE:"Ceará",DF:"Distrito Federal",ES:"Espírito Santo",GO:"Goiás",MA:"Maranhão",MT:"Mato Grosso",MS:"Mato Grosso do Sul",MG:"Minas Gerais",PA:"Pará",PB:"Paraíba",PR:"Paraná",PE:"Pernambuco",PI:"Piauí",RJ:"Rio de Janeiro",RN:"Rio Grande do Norte",RS:"Rio Grande do Sul",RO:"Rondônia",RR:"Roraima",SC:"Santa Catarina",SP:"São Paulo",SE:"Sergipe",TO:"Tocantins"};
function theme(t){
 const dark=t==="dark"||t==="black";
 document.documentElement.dataset.theme=dark?"dark":"light";
 document.documentElement.style.colorScheme=dark?"dark":"light";
 document.body.classList.toggle("theme-dark",dark);
 document.querySelectorAll(".themechoices [data-theme]").forEach(b=>{
  b.setAttribute("aria-pressed",String(b.dataset.theme===t));
 });
 storageSet("pncp_theme",t);
}
function iso(v){if(!v)return null;const s=String(v).slice(0,10);if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;if(/^\d{8}$/.test(s))return s.slice(0,4)+"-"+s.slice(4,6)+"-"+s.slice(6,8);return null}
function brDate(v){const d=iso(v);return d?new Date(d+"T12:00:00").toLocaleDateString("pt-BR"):"Não informado"}
function dateParam(d){return d.toISOString().slice(0,10).replaceAll("-","")}
function addDays(d,n){const x=new Date(d);x.setDate(x.getDate()+n);return x}
function money(v){if(v===null||v===undefined||v==="")return "Valor não informado";const n=Number(v);return Number.isFinite(n)?n.toLocaleString("pt-BR",{style:"currency",currency:"BRL"}):String(v)}
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function listOf(j,depth=0){
 if(Array.isArray(j))return j;
 if(!j||typeof j!=="object"||depth>4)return [];
 const keys=["data","content","resultado","items","registros","contratos","contratacoes","lista","itens"];
 for(const key of keys){
  const v=j[key];
  if(Array.isArray(v))return v;
  if(v&&typeof v==="object"){const found=listOf(v,depth+1);if(found.length)return found;}
 }
 return [];
}
const API_REQUEST_GAP=4100;
let apiRequestQueue=Promise.resolve(),lastApiRequestAt=0;
function request(path,params){
 const task=apiRequestQueue.catch(()=>{}).then(async()=>{
  const u=new URL(API+path);
  Object.entries(params).forEach(([k,v])=>{if(v!==undefined&&v!==null&&v!=="")u.searchParams.set(k,String(v))});
  const wait=Math.max(0,API_REQUEST_GAP-(Date.now()-lastApiRequestAt));
  if(wait)await new Promise(resolve=>setTimeout(resolve,wait));
  lastApiRequestAt=Date.now();
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),70000);
  let r;
  try{r=await fetch(u,{headers:{Accept:"application/json"},signal:controller.signal})}
  catch(e){
   if(e.name==="AbortError")throw new Error("O PNCP demorou mais de 70 segundos para responder. Tente atualizar novamente.");
   throw new Error("Falha de conexão com o PNCP: "+(e.message||"verifique a conexão"));
  }finally{clearTimeout(timer)}
  if(r.status===204)return {data:[],totalPaginas:0};
  if(r.status===429)throw new Error("O PNCP limitou temporariamente as consultas (HTTP 429). Aguarde cerca de 1 minuto e atualize.");
  if(!r.ok){
   const body=await r.text().catch(()=>"");
   throw new Error("PNCP HTTP "+r.status+" ("+path+")"+(body?" — "+body.slice(0,140):""));
  }
  const body=await r.text();
  if(!body.trim())return {data:[],totalPaginas:0};
  try{return JSON.parse(body)}catch{throw new Error("O PNCP respondeu em formato inesperado ("+path+").")}
 });
 apiRequestQueue=task.catch(()=>{});
 return task;
}
async function pages(path,base,max=20,pageSize=50){
 let out=[];
 for(let p=1;p<=max;p++){
  const j=await request(path,{...base,pagina:p,tamanhoPagina:pageSize});
  const rows=listOf(j);out.push(...rows);
  const total=Number(j?.totalPaginas??j?.totalPages??j?.data?.totalPaginas??j?.data?.totalPages??1);
  if(!rows.length||p>=total)break;
 }
 return out;
}
function dateRange(){const now=new Date();now.setHours(0,0,0,0);return {now,end:addDays(now,Number($("#period").value||120))}}
function within(d){if(!d)return false;const {now,end}=dateRange(),v=new Date(d+"T12:00:00");return v>=now&&v<=end}
function normalizeOpen(x){
 const ctrl=x.numeroControlePNCP||x.numeroControle||"";
 const unit=x.unidadeOrgao||x.unidadeAdministrativa||{};
 const org=x.orgaoEntidade?.razaoSocial||x.orgaoEntidade?.nome||x.nomeOrgao||"Órgão não informado";
 const uf=unit.ufSigla||unit.uf||x.ufSigla||x.uf||"",city=unit.municipioNome||unit.nomeMunicipio||x.municipioNome||"";
 const deadline=iso(x.dataEncerramentoProposta||x.dataFimRecebimentoPropostas||x.dataFinalProposta||x.dataHoraFimRecebimentoPropostas);
 return {id:"L-"+(ctrl||x.id||crypto.randomUUID()),kind:"open",title:x.objetoCompra||x.objeto||"Objeto não informado",org,city,uf,value:money(x.valorTotalEstimado||x.valorEstimadoTotal||x.valorTotalHomologado),date:deadline,status:"Recebendo propostas",desc:x.informacaoComplementar||"",url:"https://pncp.gov.br/app/editais"};
}
function normalizeDue(x){
 const unit=x.unidadeExecutora||x.unidadeOrgao||{};
 const org=x.orgaoEntidade?.razaoSocial||x.orgaoEntidade?.nome||x.nomeOrgao||"Órgão não informado";
 const uf=unit.ufSigla||unit.uf||unit.localidade?.ufSigla||unit.localidade?.uf||x.ufSigla||x.uf||"",city=unit.municipioNome||unit.nomeMunicipio||unit.localidade?.municipioNome||unit.localidade?.nomeMunicipio||x.municipioNome||"";
 const end=iso(x.dataVigenciaFim||x.dataFimVigencia);
 if(!end)return null;
 return {id:"C-"+(x.numeroControlePNCP||x.numeroContratoEmpenho||x.sequencialContrato||crypto.randomUUID()),kind:"due",title:x.objetoContrato||x.objeto||"Objeto do contrato não informado",org,city,uf,value:money(x.valorGlobal||x.valorInicial),date:end,status:"Fim de vigência informado",desc:"Contrato registrado no PNCP. Confira o instrumento original, os aditivos e a situação atual antes de tomar decisões comerciais.",url:"https://pncp.gov.br/app/contratos"};
}
async function loadOpen(uf){
 const today=new Date(),end=addDays(today,180);
 const p={dataFinal:dateParam(end)};
 if(uf!=="TODOS")p.uf=uf;
 const rows=await pages("/contratacoes/proposta",p,3);
 return rows.map(normalizeOpen).filter(x=>x.date&&within(x.date)&&(!uf||uf==="TODOS"||x.uf===uf));
}
async function loadDue(uf){
 // Combina publicação e atualização global: assim alcança contratos antigos que receberam aditivos/retificações recentes.
 const today=new Date(),from=addDays(today,-365),base={dataInicial:dateParam(from),dataFinal:dateParam(today)};
 const batches=await Promise.allSettled([
  pages("/contratos",base,4,500),
  pages("/contratos/atualizacao",base,4,500)
 ]);
 const rows=[];
 for(const b of batches)if(b.status==="fulfilled")rows.push(...b.value);
 if(!rows.length){
  const failed=batches.find(b=>b.status==="rejected");
  if(failed)throw failed.reason;
 }
 const unique=new Map();
 for(const x of rows){
  const key=x.numeroControlePNCP||[x.numeroContratoEmpenho,x.anoContrato,x.orgaoEntidade?.cnpj].join("-");
  unique.set(key,x);
 }
 return [...unique.values()].map(normalizeDue).filter(x=>x&&within(x.date)&&(!uf||uf==="TODOS"||x.uf===uf));
}
async 
function saveDataCache(){
 try{storageSet("pncp_data_cache",JSON.stringify({updatedAt:new Date().toISOString(),open:cache.open,due:cache.due}))}catch{}
}
function restoreDataCache(){
 try{
  const savedData=JSON.parse(storageGet("pncp_data_cache","null"));
  if(!savedData||!Array.isArray(savedData.open)||!Array.isArray(savedData.due))return;
  cache.open=savedData.open;cache.due=savedData.due;
  const when=savedData.updatedAt?new Date(savedData.updatedAt).toLocaleString("pt-BR"):"data anterior";
  $("#sourceStatus").textContent="Exibindo consulta salva em "+when+". Atualizando a base oficial…";
 }catch{}
}
async function load(){
 if(loading)return;loading=true;
 $("#sourceStatus").textContent=cache.open.length||cache.due.length
  ?"Atualizando dados do PNCP. Exibindo o último resultado salvo enquanto isso…"
  :"Consultando a base oficial do PNCP…";
 if(!cache.open.length&&!cache.due.length)$("#cards").innerHTML='<div class="empty">Carregando registros oficiais…</div>';
 const uf=$("#uf").value;
 const results=await Promise.allSettled([loadOpen(uf),loadDue(uf)]);
 const errors=[];
 if(results[0].status==="fulfilled")cache.open=results[0].value;else errors.push("Licitações: "+results[0].reason.message);
 if(results[1].status==="fulfilled")cache.due=results[1].value;else errors.push("Contratos: "+results[1].reason.message);
 if(errors.length){$("#sourceStatus").textContent="Consulta parcial. "+errors.join(" · ")+". Registros carregados: "+cache.open.length+" licitações e "+cache.due.length+" contratos."}
 else $("#sourceStatus").textContent="Consulta concluída em "+new Date().toLocaleString("pt-BR")+". Encontrados: "+cache.open.length+" licitações abertas e "+cache.due.length+" contratos a vencer.";
 saveDataCache();
 loading=false;render();
}
function card(x){return `<article class="opp"><div class="opphead"><span class="status">${esc(x.status)}</span><span class="value">${esc(x.value)}</span></div><h3>${esc(x.title)}</h3><div class="meta"><b>${esc(x.org)}</b><br>${esc(x.city)}${x.city&&x.uf?" · ":""}${esc(x.uf)}<br>${x.kind==="open"?"Prazo final de propostas":"Fim de vigência"}: ${brDate(x.date)}</div><div class="oppfoot"><button onclick="detail('${encodeURIComponent(x.id)}')">Ver oportunidade →</button><button onclick="toggleSave('${encodeURIComponent(x.id)}')">${saved.has(x.id)?"♥ Salvo":"♡ Favoritar"}</button></div></article>`}
function searchItems(){
 const terms=$("#searchTerm").value.trim().toLocaleLowerCase("pt-BR").split(/[;,]+/).map(x=>x.trim()).filter(Boolean);
 return [...cache.open,...cache.due].filter(x=>{
  const hay=(x.title+" "+x.org+" "+x.desc+" "+x.city+" "+x.uf).toLocaleLowerCase("pt-BR");
  return (!terms.length||terms.some(term=>hay.includes(term)))&&within(x.date);
 });
}
function currentItems(){return (cache[kind]||[]).filter(x=>within(x.date))}
function render(){
 const data=currentItems();
 $("#cards").innerHTML=data.length?data.map(card).join(""):'<div class="empty">Nenhum registro oficial corresponde aos filtros selecionados.</div>';
 const found=searchItems();
 $("#searchCount").textContent=found.length+" oportunidade(s) encontradas";
 $("#searchCards").innerHTML=found.length?found.map(card).join(""):'<div class="empty">Nenhum resultado para essas palavras-chave. Tente outro termo ou amplie o período/estado.</div>';
 $("#openCount").textContent=cache.open.filter(x=>within(x.date)).length;$("#dueCount").textContent=cache.due.filter(x=>within(x.date)).length;
 const all=[...cache.open,...cache.due];$("#savedCards").innerHTML=all.filter(x=>saved.has(x.id)).map(card).join("")||'<div class="empty">Você ainda não salvou oportunidades.</div>';renderCalendar();
}
function detail(encoded){
 const id=decodeURIComponent(encoded),x=[...cache.open,...cache.due].find(y=>y.id===id);if(!x)return;
 $("#detailBody").innerHTML=`<span class="status">${esc(x.status)}</span><h2>${esc(x.title)}</h2><p class="value">${esc(x.value)}</p><p>${esc(x.desc)}</p><p class="meta"><b>Órgão:</b> ${esc(x.org)}<br><b>Local:</b> ${esc(x.city)} · ${esc(x.uf)}<br><b>${x.kind==="open"?"Prazo de propostas":"Fim de vigência"}:</b> ${brDate(x.date)}</p><p><a href="${x.url}" target="_blank" rel="noopener">Consultar no PNCP ↗</a></p><button onclick="toggleSave('${encodeURIComponent(x.id)}');detail('${encodeURIComponent(x.id)}')">${saved.has(x.id)?"Remover dos favoritos":"Salvar nos favoritos"}</button>`;
 $("#detail").showModal();
}
function toggleSave(encoded){const id=decodeURIComponent(encoded);saved.has(id)?saved.delete(id):saved.add(id);storageSet("pncp_saved",JSON.stringify([...saved]));render()}
function renderCalendar(){
 const y=month.getFullYear(),m=month.getMonth(),first=new Date(y,m,1),last=new Date(y,m+1,0);
 $("#monthLabel").textContent=first.toLocaleDateString("pt-BR",{month:"long",year:"numeric"});
 let html=["D","S","T","Q","Q","S","S"].map(d=>`<div>${d}</div>`).join("");
 for(let i=0;i<first.getDay();i++)html+="<div></div>";
 for(let d=1;d<=last.getDate();d++){const isoDay=`${y}-${String(m+1).padStart(2,"0")}-${String(d).padStart(2,"0")}`,has=[...cache.open,...cache.due].some(x=>x.date===isoDay);html+=`<button class="${has?"has":""} ${selectedDay===isoDay?"selected":""}" onclick="pickDay('${isoDay}')">${d}</button>`}
 $("#calendar").innerHTML=html;
}
function pickDay(day){selectedDay=day;renderCalendar();const items=[...cache.open,...cache.due].filter(x=>x.date===day);$("#dayItems").innerHTML=`<b>${brDate(day)}</b>`+(items.length?items.map(x=>`<p>${esc(x.title)} · ${x.kind==="open"?"Licitação":"Contrato a vencer"}</p>`).join(""):"<p>Nenhuma oportunidade registrada nesta data.</p>")}
$$(".tab").forEach(b=>b.onclick=()=>{$$(".tab,.panel").forEach(x=>x.classList.remove("active"));b.classList.add("active");$("#"+b.dataset.tab).classList.add("active")});
$$(".kind").forEach(b=>b.onclick=()=>{$$(".kind").forEach(x=>x.classList.remove("active"));b.classList.add("active");kind=b.dataset.kind;render()});
function openKeywordSearch(){
 $$(".tab,.panel").forEach(x=>x.classList.remove("active"));
 const tab=$('.tab[data-tab="busca"]'),panel=$("#busca");
 if(tab)tab.classList.add("active");if(panel)panel.classList.add("active");
 render();
 if(!cache.open.length&&!cache.due.length)load();
}
$("#searchBtn").onclick=openKeywordSearch;
$("#searchTerm").addEventListener("keydown",e=>{if(e.key==="Enter")openKeywordSearch()});
$("#uf").onchange=load;$("#period").onchange=render;$("#closeDetail").onclick=()=>$("#detail").close();
$("#prevMonth").onclick=()=>{month.setMonth(month.getMonth()-1);renderCalendar()};$("#nextMonth").onclick=()=>{month.setMonth(month.getMonth()+1);renderCalendar()};
$("#saveCompany").onclick=()=>{storageSet("pncp_company",$("#companyName").value);storageSet("pncp_terms",$("#companyTerms").value);alert("Preferências salvas neste aparelho.")};
const co=storageGet("pncp_company"),terms=storageGet("pncp_terms");if(co)$("#companyName").value=co;if(terms)$("#companyTerms").value=terms;
document.querySelectorAll(".themechoices [data-theme]").forEach(b=>b.onclick=()=>theme(b.dataset.theme==="dark"?"black":b.dataset.theme));$("#themeBtn").onclick=()=>theme(document.body.classList.contains("theme-dark")?"light":"dark");theme(storageGet("pncp_theme","light")==="black"||storageGet("pncp_theme","light")==="dark"?"black":"light");
restoreDataCache();render();load();setInterval(load,30*60*1000);
if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));

window.addEventListener("error",e=>{const el=document.querySelector("#sourceStatus");if(el)el.textContent="Falha ao executar o aplicativo: "+(e.message||"erro JavaScript")+". Recarregue a página."});
window.addEventListener("unhandledrejection",e=>{const el=document.querySelector("#sourceStatus");if(el)el.textContent="Falha na consulta: "+(e.reason?.message||"erro inesperado")});
