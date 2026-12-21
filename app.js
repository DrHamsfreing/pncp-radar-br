"use strict";
(()=>{
const $=s=>document.querySelector(s),$$=s=>Array.from(document.querySelectorAll(s));
const API="https://pncp.gov.br/api/consulta/v1",state={kind:"open",open:[],due:[],saved:new Set(read("pncp20_saved",[])),month:new Date(new Date().getFullYear(),new Date().getMonth(),1),selectedDay:null,loading:false};
function read(k,f){try{const v=localStorage.getItem(k);return v===null?f:JSON.parse(v)}catch{return f}}
function write(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch{}}
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function iso(v){if(!v)return null;let s=String(v).slice(0,10);if(/^\d{8}$/.test(s))s=s.slice(0,4)+"-"+s.slice(4,6)+"-"+s.slice(6,8);return /^\d{4}-\d{2}-\d{2}$/.test(s)?s:null}
function dateParam(d){return d.getFullYear()+String(d.getMonth()+1).padStart(2,"0")+String(d.getDate()).padStart(2,"0")}
function plus(d,n){const x=new Date(d);x.setDate(x.getDate()+n);return x}
function brDate(v){const s=iso(v);return s?new Date(s+"T12:00:00").toLocaleDateString("pt-BR"):"Não informado"}
function money(v){if(v===null||v===undefined||v==="")return "Valor não informado";const n=Number(v);return Number.isFinite(n)?n.toLocaleString("pt-BR",{style:"currency",currency:"BRL"}):String(v)}
function rowsOf(v,depth=0){if(Array.isArray(v))return v;if(!v||typeof v!=="object"||depth>5)return [];for(const k of ["data","items","content","resultado","registros","contratos","contratacoes","lista","itens"])if(v[k]!==undefined){const r=rowsOf(v[k],depth+1);if(r.length||Array.isArray(v[k]))return r}return []}
async function request(path,params){const u=new URL(API+path);for(const [k,v] of Object.entries(params))if(v!==undefined&&v!==null&&v!=="")u.searchParams.set(k,String(v));const key="lanceo_pncp_cache_"+u.toString();try{const cached=sessionStorage.getItem(key);if(cached){const item=JSON.parse(cached);if(item.savedAt>Date.now()-300000)return item.data}}catch{}const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),25000);try{const r=await fetch(u,{headers:{Accept:"application/json"},signal:ctl.signal,cache:"default"});if(r.status===204)return {data:[],totalPaginas:0};if(!r.ok)throw new Error("PNCP respondeu HTTP "+r.status);const data=await r.json();try{sessionStorage.setItem(key,JSON.stringify({savedAt:Date.now(),data}))}catch{}return data}finally{clearTimeout(timer)}}
async function getPages(path,base,maxPages=4,size=50){const first=await request(path,{...base,pagina:1,tamanhoPagina:size});const batches=[rowsOf(first)];const total=Number(first?.totalPaginas??first?.totalPages??first?.data?.totalPaginas??0);const count=Math.min(maxPages,total||((batches[0].length>=size)?maxPages:1));if(count>1){const rest=await Promise.all(Array.from({length:count-1},(_,i)=>request(path,{...base,pagina:i+2,tamanhoPagina:size})));for(const json of rest)batches.push(rowsOf(json))}return batches.flat()}
function deadlineOpen(x){return iso(x.dataEncerramentoProposta||x.dataFimRecebimentoPropostas||x.dataFinalProposta||x.dataHoraFimRecebimentoPropostas)}
function normalize(x,kind){const unit=x.unidadeOrgao||x.unidadeAdministrativa||x.unidadeExecutora||{};const org=x.orgaoEntidade?.razaoSocial||x.orgaoEntidade?.nome||x.nomeOrgao||"Órgão não informado";const uf=unit.ufSigla||unit.uf||x.ufSigla||x.uf||"";const city=unit.municipioNome||unit.nomeMunicipio||unit.localidade?.municipioNome||x.municipioNome||"";const date=kind==="open"?deadlineOpen(x):iso(x.dataVigenciaFim||x.dataFimVigencia);if(!date)return null;const ctrl=x.numeroControlePNCP||x.numeroControle||"";const id=(kind==="open"?"L-":"C-")+(ctrl||x.id||x.numeroContratoEmpenho||[org,date,x.objetoCompra||x.objetoContrato].join("-"));return {id,kind,title:x.objetoCompra||x.objetoContrato||x.objeto||"Objeto não informado",org,uf,city,date,value:money(x.valorTotalEstimado??x.valorGlobal??x.valorInicial??x.valorTotalHomologado),status:kind==="open"?"Recebendo propostas":"Fim de vigência informado",desc:x.informacaoComplementar||x.descricao||"",control:ctrl,url:kind==="open"?"https://pncp.gov.br/app/editais":"https://pncp.gov.br/app/contratos"}}
function inWindow(date){const s=iso(date);if(!s)return false;const today=new Date();today.setHours(0,0,0,0);const end=plus(today,Number($("#period").value));return s>=dateParam(today).replace(/(\d{4})(\d{2})(\d{2})/,"$1-$2-$3")&&s<=end.toISOString().slice(0,10)}
async function loadOpen(uf){const end=plus(new Date(),180),p={dataFinal:dateParam(end)};if(uf!=="TODOS")p.uf=uf;const data=await getPages("/contratacoes/proposta",p,6,50);return data.map(x=>normalize(x,"open")).filter(x=>x&&inWindow(x.date)&&(uf==="TODOS"||x.uf===uf))}
async function loadDue(uf){const now=new Date(),from=plus(now,-365),base={dataInicial:dateParam(from),dataFinal:dateParam(now)};const settled=await Promise.allSettled([getPages("/contratos",base,3,500),getPages("/contratos/atualizacao",base,3,500)]);let data=[];for(const r of settled)if(r.status==="fulfilled")data.push(...r.value);if(!data.length&&settled.every(r=>r.status==="rejected"))throw settled[0].reason;const unique=new Map();for(const x of data){const key=x.numeroControlePNCP||x.numeroContratoEmpenho||JSON.stringify([x.orgaoEntidade?.cnpj,x.objetoContrato,x.dataVigenciaFim]);unique.set(key,x)}return [...unique.values()].map(x=>normalize(x,"due")).filter(x=>x&&inWindow(x.date)&&(uf==="TODOS"||!x.uf||x.uf===uf))}
async function load(){if(state.loading)return;state.loading=true;$("#refreshBtn").disabled=true;$("#sourceStatus").textContent="Carregando licitações e contratos em paralelo…";$("#cards").innerHTML='<div class="empty">Buscando dados oficiais do PNCP…</div>';const uf=$("#uf").value,errors=[];let completed=0;const finish=(label)=>{completed++;$("#sourceStatus").textContent=completed<2?label+" carregados. Consultando a outra base…":(errors.length?"Consulta parcial — "+errors.join(" | "):"Consulta concluída em "+new Date().toLocaleTimeString("pt-BR")+".")+" Dados reais da API oficial PNCP.";render();if(completed===2){state.loading=false;$("#refreshBtn").disabled=false}};const jobs=[loadOpen(uf).then(data=>{state.open=data;finish("Licitações")}).catch(e=>{errors.push("Licitações: "+(e.message||"falha na consulta"));finish("Falha nas licitações")}),loadDue(uf).then(data=>{state.due=data;finish("Contratos")}).catch(e=>{errors.push("Contratos: "+(e.message||"falha na consulta"));finish("Falha nos contratos")})];await Promise.allSettled(jobs)}
function all(){return [...state.open,...state.due]}
function card(x){return '<article class="opp"><div class="opphead"><span class="status">'+esc(x.status)+'</span><span class="value">'+esc(x.value)+'</span></div><h3>'+esc(x.title)+'</h3><div class="meta"><b>'+esc(x.org)+'</b><br>'+esc(x.city)+(x.city&&x.uf?" · ":"")+esc(x.uf)+'<br>'+(x.kind==="open"?"Prazo de propostas":"Fim de vigência")+": "+brDate(x.date)+'</div><div class="oppfoot"><button class="textbtn" data-action="detail" data-id="'+esc(x.id)+'">Ver detalhes ↗</button><button class="textbtn" data-action="save" data-id="'+esc(x.id)+'">'+(state.saved.has(x.id)?"♥ Salvo":"♡ Favoritar")+'</button></div></article>'}
function render(){const data=(state.kind==="open"?state.open:state.due).filter(x=>inWindow(x.date));$("#cards").innerHTML=data.length?data.map(card).join(""):'<div class="empty">Nenhum registro encontrado para este estado e período. Tente ampliar os filtros.</div>';$("#openCount").textContent=state.open.filter(x=>inWindow(x.date)).length;$("#dueCount").textContent=state.due.filter(x=>inWindow(x.date)).length;$("#openTabCount").textContent=state.open.length;$("#dueTabCount").textContent=state.due.length;const terms=$("#searchTerm").value.toLocaleLowerCase("pt-BR").split(/[;,]+/).map(s=>s.trim()).filter(Boolean);const found=all().filter(x=>inWindow(x.date)&&terms.length&&terms.some(t=>(x.title+" "+x.org+" "+x.city+" "+x.uf+" "+x.desc).toLocaleLowerCase("pt-BR").includes(t)));$("#searchCount").textContent=terms.length?found.length+" resultado(s) para: "+terms.join(", "):"Digite uma palavra ou expressão para pesquisar.";$("#searchCards").innerHTML=found.length?found.map(card).join(""):(terms.length?'<div class="empty">Nenhum resultado. Experimente outros termos ou amplie o período.</div>':"");const favorites=all().filter(x=>state.saved.has(x.id));$("#savedCards").innerHTML=favorites.length?favorites.map(card).join(""):'<div class="empty">Seus favoritos aparecerão aqui.</div>';calendar()}
function switchTab(id){$$(".tab").forEach(b=>b.classList.toggle("active",b.dataset.tab===id));$$(".panel").forEach(p=>p.classList.toggle("active",p.id===id))}
function toggleSave(id){if(state.saved.has(id))state.saved.delete(id);else state.saved.add(id);write("pncp20_saved",[...state.saved]);render()}
function detail(id){const x=all().find(v=>v.id===id);if(!x)return;$("#detailBody").innerHTML='<span class="status">'+esc(x.status)+'</span><h2>'+esc(x.title)+'</h2><p class="value">'+esc(x.value)+'</p><p>'+esc(x.desc)+'</p><p class="meta"><b>Órgão:</b> '+esc(x.org)+'<br><b>Local:</b> '+esc(x.city)+' · '+esc(x.uf)+'<br><b>Data:</b> '+brDate(x.date)+'</p><p><a href="'+x.url+'" target="_blank" rel="noopener">Consultar no PNCP ↗</a></p><button class="primary" data-action="save" data-id="'+esc(x.id)+'">'+(state.saved.has(x.id)?"Remover dos favoritos":"Salvar nos favoritos")+'</button>';$("#detail").showModal()}
function calendar(){const y=state.month.getFullYear(),m=state.month.getMonth(),first=new Date(y,m,1),last=new Date(y,m+1,0);$("#monthLabel").textContent=first.toLocaleDateString("pt-BR",{month:"long",year:"numeric"});let h=["D","S","T","Q","Q","S","S"].map(v=>"<div>"+v+"</div>").join("");for(let i=0;i<first.getDay();i++)h+="<div></div>";for(let d=1;d<=last.getDate();d++){const key=y+"-"+String(m+1).padStart(2,"0")+"-"+String(d).padStart(2,"0"),has=all().some(x=>x.date===key);h+='<button type="button" class="'+(has?"has ":"")+(state.selectedDay===key?"selected":"")+'" data-day="'+key+'">'+d+"</button>"}$("#calendar").innerHTML=h}
function selectDay(day){state.selectedDay=day;calendar();const items=all().filter(x=>x.date===day);$("#dayItems").innerHTML="<b>"+brDate(day)+"</b>"+(items.length?items.map(x=>"<p>"+esc(x.title)+" · "+(x.kind==="open"?"Licitação":"Contrato")+"</p>").join(""):"<p>Nenhum registro para esta data.</p>")}
function applyTheme(t){document.documentElement.dataset.theme=t==="light"?"light":"black";try{localStorage.setItem("pncp20_theme",t)}catch{}$("#themeBtn").textContent=t==="light"?"◐":"☼"}
function init(){const theme=localStorage.getItem("pncp20_theme")||"black";applyTheme(theme);$("#themeBtn").addEventListener("click",()=>applyTheme(document.documentElement.dataset.theme==="light"?"black":"light"));$$(".themechoices [data-theme]").forEach(b=>b.addEventListener("click",()=>applyTheme(b.dataset.theme)));$$(".tab").forEach(b=>b.addEventListener("click",()=>switchTab(b.dataset.tab)));$$(".kind").forEach(b=>b.addEventListener("click",()=>{state.kind=b.dataset.kind;$$(".kind").forEach(x=>x.classList.toggle("active",x===b));render()}));$("#refreshBtn").addEventListener("click",load);$("#uf").addEventListener("change",load);$("#period").addEventListener("change",render);$("#searchBtn").addEventListener("click",()=>{if(!$("#searchTerm").value.trim()){$("#searchTerm").focus();return}$("#inlineSearchResults").hidden=false;render();$("#inlineSearchResults").scrollIntoView({behavior:"smooth",block:"start"})});$("#searchTerm").addEventListener("keydown",e=>{if(e.key==="Enter"){$("#searchBtn").click()}});$("#closeDetail").addEventListener("click",()=>$("#detail").close());$("#prevMonth").addEventListener("click",()=>{state.month.setMonth(state.month.getMonth()-1);calendar()});$("#nextMonth").addEventListener("click",()=>{state.month.setMonth(state.month.getMonth()+1);calendar()});$("#calendar").addEventListener("click",e=>{const b=e.target.closest("[data-day]");if(b)selectDay(b.dataset.day)});document.addEventListener("click",e=>{const b=e.target.closest("[data-action]");if(!b)return;const id=b.dataset.id;if(b.dataset.action==="save"){toggleSave(id);if($("#detail").open)detail(id)}if(b.dataset.action==="detail")detail(id)});$("#saveCompany").addEventListener("click",saveBusinessProfile);/* Company profile is populated from the authenticated Supabase workspace. */calendar();load()}

let lanceoSupabase=null,lanceoCompanyId=null,lanceoCompanyRole=null,lanceoAppInitialized=false;
function authMessage(message,isError=false){const el=$("#authStatus");if(el){el.textContent=message;el.classList.toggle("error",isError)}}
async function loadLanceoWorkspace(user){
  authMessage("Verificando acesso à empresa…");
  const {data:members,error:memberError}=await lanceoSupabase.from("company_members").select("company_id,role").eq("user_id",user.id).limit(2);
  if(memberError)throw new Error("Não foi possível verificar sua empresa: "+memberError.message);
  if(!members||members.length===0)throw new Error("Seu usuário ainda não está associado a uma empresa. Peça ao administrador para liberar o acesso.");
  if(members.length>1)throw new Error("Este acesso possui mais de uma empresa vinculada. A seleção de empresa será habilitada na próxima etapa.");
  lanceoCompanyId=members[0].company_id;lanceoCompanyRole=members[0].role;
  const [companyResult,profileResult]=await Promise.all([
    lanceoSupabase.from("companies").select("id,name").eq("id",lanceoCompanyId).single(),
    lanceoSupabase.from("business_profiles").select("company_description,products_services,activity_areas").eq("company_id",lanceoCompanyId).maybeSingle()
  ]);
  const {data:company,error:companyError}=companyResult;
  if(companyError)throw new Error("Não foi possível carregar os dados da empresa: "+companyError.message);
  const {data:profile,error:profileError}=profileResult;
  if(profileError)throw new Error("Não foi possível carregar o perfil empresarial: "+profileError.message);
  $("#workspaceIdentity").textContent=company.name+" · "+lanceoCompanyRole;
  $("#companyName").value=company.name||"";
  $("#companyName").readOnly=true;
  $("#companyTerms").value=profile?.products_services||"";
  $("#companyTerms").dataset.companyDescription=profile?.company_description||"";
  $("#companyTerms").dataset.activityAreas=profile?.activity_areas||"";
  $("#authGate").classList.add("hidden");
  if(!lanceoAppInitialized){lanceoAppInitialized=true;init()}
}
async function saveBusinessProfile(){
  if(!lanceoSupabase||!lanceoCompanyId){$("#sourceStatus").textContent="Entre novamente para salvar o perfil empresarial.";return}
  const button=$("#saveCompany");button.disabled=true;
  const {error}=await lanceoSupabase.from("business_profiles").update({products_services:$("#companyTerms").value,updated_at:new Date().toISOString()}).eq("company_id",lanceoCompanyId);
  button.disabled=false;
  $("#sourceStatus").textContent=error?"Não foi possível salvar no banco: "+error.message:"Perfil empresarial salvo no Supabase.";
}
async function initAuth(){
  if(!window.supabase||!window.LANCEO_SUPABASE_URL||!window.LANCEO_SUPABASE_PUBLISHABLE_KEY){authMessage("Não foi possível carregar o cliente Supabase. Atualize a página.",true);return}
  lanceoSupabase=window.supabase.createClient(window.LANCEO_SUPABASE_URL,window.LANCEO_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  $("#authForm").addEventListener("submit",async e=>{
    e.preventDefault();const submit=$("#authSubmit");submit.disabled=true;authMessage("Autenticando…");
    const {data,error}=await lanceoSupabase.auth.signInWithPassword({email:$("#authEmail").value.trim(),password:$("#authPassword").value});
    submit.disabled=false;
    if(error){authMessage("Falha no login: "+error.message,true);return}
    try{await loadLanceoWorkspace(data.user)}catch(err){authMessage(err.message,true);await lanceoSupabase.auth.signOut()}
  });
  $("#signOutBtn").addEventListener("click",async()=>{await lanceoSupabase.auth.signOut();$("#authGate").classList.remove("hidden");$("#workspaceIdentity").textContent="";location.reload()});
  const {data,error}=await lanceoSupabase.auth.getSession();
  if(error){authMessage("Erro ao recuperar sessão: "+error.message,true);return}
  if(data.session){try{await loadLanceoWorkspace(data.session.user)}catch(err){authMessage(err.message,true);await lanceoSupabase.auth.signOut()}}
}
document.addEventListener("DOMContentLoaded",initAuth);
window.addEventListener("error",e=>{const s=$("#sourceStatus");if(s)s.textContent="Erro ao executar a interface: "+e.message});
})();
