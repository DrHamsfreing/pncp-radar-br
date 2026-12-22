"use strict";
(()=>{
const $=s=>document.querySelector(s),$$=s=>Array.from(document.querySelectorAll(s));
const API="https://pncp.gov.br/api/consulta/v1",COMPRAS_API="https://dadosabertos.compras.gov.br",state={kind:"open",open:[],dispensa:[],due:[],compras:[],comprasLoaded:false,saved:new Set(read("pncp20_saved",[])),month:new Date(new Date().getFullYear(),new Date().getMonth(),1),selectedDay:null,loading:false,openLoaded:false,dispensaLoaded:false,dueLoaded:false,loadErrors:{},searchMode:false,page:1,pageSize:Number(read("lanceo_page_size",50))||50};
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
async function getPages(path,base,maxPages=20,size=50,onProgress){const first=await request(path,{...base,pagina:1,tamanhoPagina:size});const batches=[rowsOf(first)];if(onProgress)onProgress(batches.flat());const total=Number(first?.totalPaginas??first?.totalPages??first?.data?.totalPaginas??0);const count=Math.min(maxPages,total||((batches[0].length>=size)?maxPages:1));if(count>1){let next=2;const workers=Array.from({length:Math.min(4,count-1)},async()=>{while(next<=count){const page=next++;let attempt=0;while(true){try{const json=await request(path,{...base,pagina:page,tamanhoPagina:size});batches[page-1]=rowsOf(json);if(onProgress)onProgress(batches.flat());break}catch(error){if(attempt++>=2)throw error;await new Promise(resolve=>setTimeout(resolve,700*attempt))}}}});await Promise.all(workers)}return batches.flat()}
function deadlineOpen(x){return iso(x.dataEncerramentoPropostaPncp||x.dataEncerramentoProposta||x.dataFimRecebimentoPropostas||x.dataFinalProposta||x.dataHoraFimRecebimentoPropostas||x.dataHoraFimRecebimentoPropostasPncp)}
function pncpDirectUrl(x,kind){const org=x.orgaoEntidade||{};const unit=x.unidadeOrgao||x.unidadeAdministrativa||{};const control=x.numeroControlePNCP||x.numeroControle||"";let cnpj=org.cnpj||x.cnpjOrgao||x.cnpj||unit.cnpj;let year=kind==="open"?(x.anoCompra||x.anoContratacao):(x.anoContrato||x.anoCompra);let seq=kind==="open"?(x.sequencialCompra||x.sequencialContratacao):(x.sequencialContrato||x.sequencialCompra);if((!cnpj||!year||!seq)&&control){const m=control.match(/^(\d{14})-\d-(\d{4})-(\d+)$/);if(m){cnpj=cnpj||m[1];year=year||m[2];seq=seq||m[3]}}if(cnpj&&year&&seq){const section=kind==="open"?"editais":"contratos";return "https://pncp.gov.br/app/"+section+"/"+encodeURIComponent(String(cnpj))+"/"+encodeURIComponent(String(year))+"/"+encodeURIComponent(String(seq))}return kind==="open"?"https://pncp.gov.br/app/editais":"https://pncp.gov.br/app/contratos"}
function normalize(x,kind){const unit=x.unidadeOrgao||x.unidadeAdministrativa||x.unidadeExecutora||{};const org=x.orgaoEntidade?.razaoSocial||x.orgaoEntidade?.nome||x.nomeOrgao||"Órgão não informado";const uf=unit.ufSigla||unit.uf||x.ufSigla||x.uf||"";const city=unit.municipioNome||unit.nomeMunicipio||unit.localidade?.municipioNome||x.municipioNome||"";const date=kind!=="due"?deadlineOpen(x):iso(x.dataVigenciaFim||x.dataFimVigencia);if(!date)return null;const ctrl=x.numeroControlePNCP||x.numeroControle||"";const id=(kind==="open"?"L-":"C-")+(ctrl||x.id||x.numeroContratoEmpenho||[org,date,x.objetoCompra||x.objetoContrato].join("-"));return {id,kind,title:x.objetoCompra||x.objetoContrato||x.objeto||"Objeto não informado",org,uf,city,date,value:money(x.valorTotalEstimado??x.valorGlobal??x.valorInicial??x.valorTotalHomologado),status:kind==="due"?"Fim de vigência informado":kind==="dispensa"?"Dispensa eletrônica · Recebendo propostas":"Recebendo propostas",desc:x.informacaoComplementar||x.descricao||"",control:ctrl,uasg:unit.codigoUnidade||unit.codigoUnidadeAdministrativa||unit.codigo||x.unidadeOrgaoCodigoUnidade||x.codigoUnidadeAdministrativa||"",purchaseNumber:x.numeroCompra||x.numeroCompraPncp||"",purchaseYear:x.anoCompra||x.anoCompraPncp||"",agencyCode:x.codigoOrgao||x.codigoOrgaoEntidade||"",url:pncpDirectUrl(x,kind==="due"?"due":"open")}}
function inWindow(date){const s=iso(date);if(!s)return false;const today=new Date();today.setHours(0,0,0,0);const end=plus(today,Number($("#period").value));return s>=dateParam(today).replace(/(\d{4})(\d{2})(\d{2})/,"$1-$2-$3")&&s<=end.toISOString().slice(0,10)}
async function loadOpen(uf,onProgress){const end=plus(new Date(),180),p={dataFinal:dateParam(end)};if(uf!=="TODOS")p.uf=uf;const normalizeBatch=data=>data.filter(x=>Number(x.codigoModalidadeContratacao)!==8).map(x=>normalize(x,"open")).filter(x=>x&&inWindow(x.date)&&(uf==="TODOS"||x.uf===uf));const data=await getPages("/contratacoes/proposta",p,20,50,items=>onProgress?.(normalizeBatch(items)));return normalizeBatch(data)}
async function loadDispensa(uf,onProgress){const end=plus(new Date(),180),p={dataFinal:dateParam(end),codigoModalidadeContratacao:8};if(uf!=="TODOS")p.uf=uf;const normalizeBatch=data=>data.map(x=>normalize(x,"dispensa")).filter(x=>x&&inWindow(x.date)&&(uf==="TODOS"||x.uf===uf));const data=await getPages("/contratacoes/proposta",p,6,50,items=>onProgress?.(normalizeBatch(items)));return normalizeBatch(data)}
async function loadDue(uf){const now=new Date(),from=plus(now,-365),base={dataInicial:dateParam(from),dataFinal:dateParam(now)};const settled=await Promise.allSettled([getPages("/contratos",base,3,500),getPages("/contratos/atualizacao",base,3,500)]);let data=[];for(const r of settled)if(r.status==="fulfilled")data.push(...r.value);if(!data.length&&settled.every(r=>r.status==="rejected"))throw settled[0].reason;const unique=new Map();for(const x of data){const key=x.numeroControlePNCP||x.numeroContratoEmpenho||JSON.stringify([x.orgaoEntidade?.cnpj,x.objetoContrato,x.dataVigenciaFim]);unique.set(key,x)}return [...unique.values()].map(x=>normalize(x,"due")).filter(x=>x&&inWindow(x.date)&&(uf==="TODOS"||!x.uf||x.uf===uf))}
async function comprasRequest(params){const u=new URL(COMPRAS_API+"/modulo-contratacoes/1_consultarContratacoes_PNCP_14133");for(const [k,v] of Object.entries(params))if(v!==undefined&&v!==null&&v!=="")u.searchParams.set(k,String(v));const key="lanceo_compras_cache_"+u.toString();try{const cached=sessionStorage.getItem(key);if(cached){const item=JSON.parse(cached);if(item.savedAt>Date.now()-300000)return item.data}}catch{}const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),30000);try{const r=await fetch(u,{headers:{Accept:"application/json"},signal:ctl.signal,cache:"default"});if(!r.ok)throw new Error("Compras.gov.br respondeu HTTP "+r.status);const data=await r.json();try{sessionStorage.setItem(key,JSON.stringify({savedAt:Date.now(),data}))}catch{}return data}finally{clearTimeout(timer)}}
function normalizeCompras(x){const unit=x.unidadeOrgao||x.unidadeAdministrativa||{};const modalidade=Number(x.codigoModalidade??x.modalidadeCodigo??x.codigoModalidadeContratacao);const date=deadlineOpen(x);if(!date)return null;const org=x.orgaoEntidadeRazaoSocial||x.orgaoEntidade?.razaoSocial||x.nomeOrgao||x.nomeOrgaoEntidade||x.unidadeOrgaoNome||"Órgão não informado";const uf=x.unidadeOrgaoUfSigla||unit.ufSigla||x.ufSigla||x.uf||"";const city=x.unidadeOrgaoMunicipioNome||unit.municipioNome||x.municipioNome||"";const control=x.numeroControlePNCP||x.numeroControle||"";const uasg=x.unidadeOrgaoCodigoUnidade||x.unidadeSubrogadaCodigoUnidade||unit.codigoUnidade||"";const purchaseNumber=x.numeroCompra||"";const purchaseYear=x.anoCompraPncp||x.anoCompra||"";const id="G-"+(control||x.idCompra||x.id||[org,date,x.objetoCompra].join("-"));return {id,kind:modalidade===6?"dispensa":"open",title:x.objetoCompra||x.objeto||x.descricaoObjeto||"Objeto não informado",org,uf,city,date,value:money(x.valorTotalEstimado??x.valorTotalHomologado??x.valorEstimado),status:modalidade===6?"Dispensa eletrônica · Compras.gov.br":"Oportunidade · Compras.gov.br",desc:x.informacaoComplementar||x.descricao||"",control,uasg,purchaseNumber,purchaseYear,agencyCode:x.codigoOrgao||"",url:pncpDirectUrl(x,"open"),source:"Compras.gov.br"}}
async function loadCompras(uf){const today=new Date(),from=plus(today,-180),initial=from.toISOString().slice(0,10),final=today.toISOString().slice(0,10),modalidades=[3,5,6];const results=await Promise.all(modalidades.map(async codigoModalidade=>{const params={pagina:1,tamanhoPagina:50,dataPublicacaoPncpInicial:initial,dataPublicacaoPncpFinal:final,codigoModalidade};const first=await comprasRequest(params);let rows=rowsOf(first);const total=Number(first?.totalPaginas??first?.data?.totalPaginas??0);const pages=Math.min(total||1,6);for(let page=2;page<=pages;page++){const next=await comprasRequest({...params,pagina:page});rows.push(...rowsOf(next))}return rows}));const unique=new Map();for(const raw of results.flat()){const item=normalizeCompras(raw);if(!item||!inWindow(item.date)||(uf!=="TODOS"&&item.uf&&item.uf!==uf))continue;unique.set(item.id,item)}return [...unique.values()]}
async function load(){if(state.loading)return;state.loading=true;state.openLoaded=false;state.dispensaLoaded=false;state.dueLoaded=false;state.comprasLoaded=false;state.loadErrors={};$("#refreshBtn").disabled=true;$("#sourceStatus").textContent="Consultando PNCP e Compras.gov.br em paralelo…";$("#cards").innerHTML='<div class="empty">Buscando oportunidades nas fontes oficiais…</div>';render();const uf=$("#uf").value,errors=[];let completed=0;const finish=(label)=>{completed++;$("#sourceStatus").textContent=completed<4?label+" carregados. As demais consultas continuam em andamento…":(errors.length?"Consulta parcial — "+errors.join(" | "):"Todas as consultas concluídas em "+new Date().toLocaleTimeString("pt-BR")+".")+" Dados oficiais do PNCP e Compras.gov.br.";render();if(completed===4){state.loading=false;$("#refreshBtn").disabled=false}};const jobs=[loadOpen(uf,data=>{state.open=data;render()}).then(data=>{state.open=data;state.openLoaded=true;finish("Licitações")}).catch(e=>{state.openLoaded=true;state.loadErrors.open=e.message||"falha";errors.push("Licitações: "+(e.message||"falha na consulta"));finish("Falha nas licitações")}),loadDispensa(uf,data=>{state.dispensa=data;render()}).then(data=>{state.dispensa=data;state.dispensaLoaded=true;finish("Dispensas eletrônicas")}).catch(e=>{state.dispensaLoaded=true;state.loadErrors.dispensa=e.message||"falha";errors.push("Dispensas: "+(e.message||"falha na consulta"));finish("Falha nas dispensas")}),loadDue(uf).then(data=>{state.due=data;state.dueLoaded=true;finish("Contratos")}).catch(e=>{state.dueLoaded=true;state.loadErrors.due=e.message||"falha";errors.push("Contratos: "+(e.message||"falha na consulta"));finish("Falha nos contratos")}),loadCompras(uf).then(data=>{state.compras=data;state.comprasLoaded=true;finish("Compras.gov.br")}).catch(e=>{state.comprasLoaded=true;state.loadErrors.compras=e.message||"falha";errors.push("Compras.gov.br: "+(e.message||"falha na consulta"));finish("Falha no Compras.gov.br")})];await Promise.allSettled(jobs)}
function all(){return [...state.open,...state.dispensa,...state.due,...state.compras]}
function card(x){return '<article class="opp"><div class="opphead"><span class="status">'+esc(x.status)+'</span><span class="value">'+esc(x.value)+'</span></div><h3>'+esc(x.title)+'</h3><div class="meta"><b>'+esc(x.org)+'</b><br>'+esc(x.city)+(x.city&&x.uf?" · ":"")+esc(x.uf)+'<br>'+(x.uasg?"UASG: "+esc(x.uasg)+" · ":"")+(x.purchaseNumber?"Compra nº "+esc(x.purchaseNumber)+(x.purchaseYear?"/"+esc(x.purchaseYear):""):"Número da compra não informado")+'<br>'+(x.kind==="due"?"Fim de vigência":"Prazo de propostas")+": "+brDate(x.date)+'</div><div class="oppfoot"><a class="textbtn" href="'+esc(x.url)+'" target="_blank" rel="noopener">Abrir oportunidade ↗</a><button class="textbtn" data-action="detail" data-id="'+esc(x.id)+'">Ver detalhes</button><button class="textbtn" data-action="save" data-id="'+esc(x.id)+'">'+(state.saved.has(x.id)?"♥ Salvo":"♡ Favoritar")+'</button></div></article>'}
function renderPagination(total,pages,start,count,loaded){const el=$("#pagination");if(!el)return;if(!loaded||!total){el.innerHTML="";return}const first=start+1,last=start+count;el.innerHTML=`<div class="pagination-info">Exibindo <b>${first}–${last}</b> de <b>${total}</b> oportunidades</div><div class="pagination-controls"><label>Por página <select id="pageSize"><option value="50" ${state.pageSize===50?"selected":""}>50</option><option value="100" ${state.pageSize===100?"selected":""}>100</option><option value="150" ${state.pageSize===150?"selected":""}>150</option></select></label><div class="pagination-buttons"><button type="button" data-page="prev" ${state.page<=1?"disabled":""} aria-label="Página anterior">‹ Anterior</button><span>Página ${state.page} de ${pages}</span><button type="button" data-page="next" ${state.page>=pages?"disabled":""} aria-label="Próxima página">Próxima ›</button></div></div>`}
function render(){const data=(state.kind==="open"?state.open:state.kind==="dispensa"?state.dispensa:state.kind==="due"?state.due:state.compras).filter(x=>inWindow(x.date));const loaded=state.kind==="open"?state.openLoaded:state.kind==="dispensa"?state.dispensaLoaded:state.kind==="due"?state.dueLoaded:state.comprasLoaded;const pages=Math.max(1,Math.ceil(data.length/state.pageSize));state.page=Math.min(state.page,pages);const start=(state.page-1)*state.pageSize;const visible=data.slice(start,start+state.pageSize);$("#cards").innerHTML=visible.length?visible.map(card).join(""):(!loaded?'<div class="empty">Carregando oportunidades oficiais…</div>':'<div class="empty">Nenhum registro encontrado para este estado e período. Tente ampliar os filtros.</div>');renderPagination(data.length,pages,start,visible.length,loaded);$("#openCount").textContent=state.openLoaded?state.open.filter(x=>inWindow(x.date)).length:"…";$("#dueCount").textContent=state.dueLoaded?state.due.filter(x=>inWindow(x.date)).length:"…";$("#comprasCount").textContent=state.comprasLoaded?state.compras.filter(x=>inWindow(x.date)).length:"…";$("#comprasTabCount").textContent=state.comprasLoaded?state.compras.length:"…";$("#comprasLoadState").textContent="Compras.gov.br: "+(state.comprasLoaded?(state.loadErrors.compras?"falha na consulta":state.compras.length+" registros"):"consultando…");$("#dispensaCount").textContent=state.dispensaLoaded?state.dispensa.filter(x=>inWindow(x.date)).length:"…";$("#openTabCount").textContent=state.openLoaded?state.open.length:"…";$("#dueTabCount").textContent=state.dueLoaded?state.due.length:"…";$("#dispensaTabCount").textContent=state.dispensaLoaded?state.dispensa.length:"…";$("#openLoadState").textContent="Licitações: "+(state.openLoaded?(state.loadErrors.open?"falha na consulta":state.open.length+" registros"):"consultando…");$("#dispensaLoadState").textContent="Dispensas: "+(state.dispensaLoaded?(state.loadErrors.dispensa?"falha na consulta":state.dispensa.length+" registros"):"consultando…");$("#dueLoadState").textContent="Contratos: "+(state.dueLoaded?(state.loadErrors.due?"falha na consulta":state.due.length+" registros"):"consultando…");const terms=$("#searchTerm").value.toLocaleLowerCase("pt-BR").split(/[;,]+/).map(s=>s.trim()).filter(Boolean);const found=all().filter(x=>inWindow(x.date)&&terms.length&&terms.some(t=>(x.title+" "+x.org+" "+x.city+" "+x.uf+" "+x.desc).toLocaleLowerCase("pt-BR").includes(t)));$("#searchCount").textContent=terms.length?found.length+" resultado(s) para: "+terms.join(", "):"Digite uma palavra ou expressão para pesquisar.";$("#searchCards").innerHTML=found.length?found.map(card).join(""):(terms.length?'<div class="empty">Nenhum resultado. Experimente outros termos ou amplie o período.</div>':"");const favorites=all().filter(x=>state.saved.has(x.id));$("#savedCards").innerHTML=favorites.length?favorites.map(card).join(""):'<div class="empty">Seus favoritos aparecerão aqui.</div>';calendar()}
function newSearch(){state.searchMode=false;$("#searchTerm").value="";$("#inlineSearchResults").hidden=true;$("#radarDefaultContent").hidden=false;window.scrollTo({top:0,behavior:"smooth"});$("#searchTerm").focus({preventScroll:true})}
function switchTab(id){$$(".tab").forEach(b=>b.classList.toggle("active",b.dataset.tab===id));$$(".panel").forEach(p=>p.classList.toggle("active",p.id===id))}
function toggleSave(id){if(state.saved.has(id))state.saved.delete(id);else state.saved.add(id);write("pncp20_saved",[...state.saved]);render()}
function detail(id){const x=all().find(v=>v.id===id);if(!x)return;$("#detailBody").innerHTML='<span class="status">'+esc(x.status)+'</span><h2>'+esc(x.title)+'</h2><p class="value">'+esc(x.value)+'</p><p>'+esc(x.desc)+'</p><p class="meta"><b>Órgão:</b> '+esc(x.org)+'<br><b>Local:</b> '+esc(x.city)+' · '+esc(x.uf)+'<br><b>UASG:</b> '+(x.uasg?esc(x.uasg):"Não informado")+'<br><b>Número da compra:</b> '+(x.purchaseNumber?esc(x.purchaseNumber):"Não informado")+(x.purchaseYear?" / "+esc(x.purchaseYear):"")+'<br><b>Código do órgão:</b> '+(x.agencyCode?esc(x.agencyCode):"Não informado")+'<br><b>Data:</b> '+brDate(x.date)+'<br><b>Número de controle PNCP:</b> '+(x.control?'<code>'+esc(x.control)+'</code>':"Não informado")+'</p><p><a href="'+esc(x.url)+'" target="_blank" rel="noopener">Abrir registro no PNCP ↗</a></p><button class="primary" data-action="save" data-id="'+esc(x.id)+'">'+(state.saved.has(x.id)?"Remover dos favoritos":"Salvar nos favoritos")+'</button>';$("#detail").showModal()}
function calendar(){const y=state.month.getFullYear(),m=state.month.getMonth(),first=new Date(y,m,1),last=new Date(y,m+1,0);$("#monthLabel").textContent=first.toLocaleDateString("pt-BR",{month:"long",year:"numeric"});let h=["D","S","T","Q","Q","S","S"].map(v=>"<div>"+v+"</div>").join("");for(let i=0;i<first.getDay();i++)h+="<div></div>";for(let d=1;d<=last.getDate();d++){const key=y+"-"+String(m+1).padStart(2,"0")+"-"+String(d).padStart(2,"0"),has=all().some(x=>x.date===key);h+='<button type="button" class="'+(has?"has ":"")+(state.selectedDay===key?"selected":"")+'" data-day="'+key+'">'+d+"</button>"}$("#calendar").innerHTML=h}
function selectDay(day){state.selectedDay=day;calendar();const items=all().filter(x=>x.date===day);$("#dayItems").innerHTML="<b>"+brDate(day)+"</b>"+(items.length?items.map(x=>"<p>"+esc(x.title)+" · "+(x.kind==="open"?"Licitação":"Contrato")+"</p>").join(""):"<p>Nenhum registro para esta data.</p>")}
function applyTheme(t){document.documentElement.dataset.theme=t==="light"?"light":"black";try{localStorage.setItem("pncp20_theme",t)}catch{}$("#themeBtn").textContent=t==="light"?"◐":"☼"}
function init(){const theme=localStorage.getItem("pncp20_theme")||"black";applyTheme(theme);$("#themeBtn").addEventListener("click",()=>applyTheme(document.documentElement.dataset.theme==="light"?"black":"light"));$$(".themechoices [data-theme]").forEach(b=>b.addEventListener("click",()=>applyTheme(b.dataset.theme)));$$(".tab").forEach(b=>b.addEventListener("click",()=>{switchTab(b.dataset.tab);if(b.dataset.tab==="documents")loadDocuments();if(b.dataset.tab==="intelligence")$("#edictFile").focus()}));$$(".kind").forEach(b=>b.addEventListener("click",()=>{state.kind=b.dataset.kind;state.page=1;$$(".kind").forEach(x=>x.classList.toggle("active",x===b));render()}));$("#refreshBtn").addEventListener("click",load);$("#uf").addEventListener("change",load);$("#period").addEventListener("change",()=>{state.page=1;render()});$("#pagination").addEventListener("click",e=>{const b=e.target.closest("[data-page]");if(!b||b.disabled)return;state.page=Math.max(1,state.page+(b.dataset.page==="next"?1:-1));render();$("#cards").scrollIntoView({behavior:"smooth",block:"start"})});$("#pagination").addEventListener("change",e=>{if(e.target.id==="pageSize"){state.pageSize=Number(e.target.value);write("lanceo_page_size",state.pageSize);state.page=1;render()}});$("#searchBtn").addEventListener("click",()=>{if(!$("#searchTerm").value.trim()){$("#searchTerm").focus();return}state.searchMode=true;$("#radarDefaultContent").hidden=true;$("#inlineSearchResults").hidden=false;render();$("#inlineSearchResults").scrollIntoView({behavior:"smooth",block:"start"})});$("#searchTerm").addEventListener("keydown",e=>{if(e.key==="Enter"){$("#searchBtn").click()}});$("#newSearchBtn").addEventListener("click",newSearch);$("#closeDetail").addEventListener("click",()=>$("#detail").close());$("#prevMonth").addEventListener("click",()=>{state.month.setMonth(state.month.getMonth()-1);calendar()});$("#nextMonth").addEventListener("click",()=>{state.month.setMonth(state.month.getMonth()+1);calendar()});$("#calendar").addEventListener("click",e=>{const b=e.target.closest("[data-day]");if(b)selectDay(b.dataset.day)});document.addEventListener("click",e=>{const b=e.target.closest("[data-action]");if(!b)return;const id=b.dataset.id;if(b.dataset.action==="save"){toggleSave(id);if($("#detail").open)detail(id)}if(b.dataset.action==="detail")detail(id)});initEdictAnalysis();$("#saveCompany").addEventListener("click",saveBusinessProfile);$("#refreshDocuments").addEventListener("click",loadDocuments);$("#documentFilter").addEventListener("change",renderDocuments);$("#documentForm").addEventListener("submit",saveDocument);$("#documentsList").addEventListener("click",e=>{const b=e.target.closest("[data-doc-action]");if(b)documentAction(b.dataset.docAction,b.dataset.docId)});/* Company profile is populated from the authenticated Supabase workspace. */calendar();load()}


let lanceoDocuments=[];
function documentStatusLabel(status){return ({em_dia:"Em dia",proximo_vencimento:"Próximo do vencimento",vence_hoje:"Vence hoje",vencido:"Vencido",sem_vencimento:"Sem vencimento"})[status]||"Não classificado"}
function documentDate(value){return value?new Date(value+"T12:00:00").toLocaleDateString("pt-BR"):"Não informada"}
function documentCanManage(){return ["owner","admin"].includes(lanceoCompanyRole)}
function setDocumentStatus(message,isError=false){const el=$("#documentFormStatus");if(el){el.textContent=message;el.classList.toggle("error",isError)}}
function renderDocuments(){
 const filter=$("#documentFilter")?.value||"todos";
 const counts={em_dia:0,proximo_vencimento:0,vence_hoje:0,vencido:0,sem_vencimento:0};
 for(const d of lanceoDocuments)counts[d.document_status]=(counts[d.document_status]||0)+1;
 $("#docsOk").textContent=counts.em_dia+counts.sem_vencimento;
 $("#docsSoon").textContent=counts.proximo_vencimento+counts.vence_hoje;
 $("#docsExpired").textContent=counts.vencido;
 const rows=lanceoDocuments.filter(d=>filter==="todos"||d.document_status===filter);
 $("#documentsList").innerHTML=rows.length?rows.map(d=>'<article class="document-item"><div class="document-item-main"><span class="document-badge '+esc(d.document_status||"")+'">'+esc(documentStatusLabel(d.document_status))+'</span><h3>'+esc(d.document_name)+'</h3><p>'+esc(d.document_type)+(d.issuing_authority?" · "+esc(d.issuing_authority):"")+'</p><small>Emissão: '+documentDate(d.issue_date)+' · Vencimento: '+documentDate(d.expiry_date)+'</small>'+(d.document_number?'<small>Identificação: '+esc(d.document_number)+'</small>':"")+(d.notes?'<p class="document-notes">'+esc(d.notes)+'</p>':"")+'</div><div class="document-actions">'+(d.storage_path?'<button type="button" class="textbtn" data-doc-action="download" data-doc-id="'+esc(d.id)+'">Abrir arquivo</button>':'<span class="muted">Sem arquivo</span>')+(documentCanManage()?'<button type="button" class="textbtn danger-text" data-doc-action="delete" data-doc-id="'+esc(d.id)+'">Excluir</button>':"")+'</div></article>').join(""):'<div class="empty">'+(lanceoDocuments.length?"Nenhum documento nesta situação.":"Nenhum documento cadastrado ainda.")+'</div>';
}
async function loadDocuments(){
 if(!lanceoSupabase||!lanceoCompanyId)return;
 $("#documentsList").innerHTML='<div class="empty">Carregando documentos da empresa…</div>';
 const {data,error}=await lanceoSupabase.from("company_documents_status").select("id,company_id,document_name,document_type,issuing_authority,document_number,issue_date,expiry_date,storage_path,notes,document_status,days_until_expiry,created_at").eq("company_id",lanceoCompanyId).order("expiry_date",{ascending:true,nullsFirst:false}).limit(500);
 if(error){$("#documentsList").innerHTML='<div class="empty">Não foi possível carregar os documentos: '+esc(error.message)+'</div>';return}
 lanceoDocuments=data||[];renderDocuments();
}
async function saveDocument(event){
 event.preventDefault();
 if(!documentCanManage()){setDocumentStatus("Seu perfil tem permissão apenas para consultar documentos.",true);return}
 const file=$("#documentFile").files[0]||null;
 const allowed=["application/pdf","image/jpeg","image/png","application/msword","application/vnd.openxmlformats-officedocument.wordprocessingml.document","application/vnd.ms-excel","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"];
 const ext=file?.name.split(".").pop().toLowerCase();
 if(file&&(!["pdf","jpg","jpeg","png","doc","docx","xls","xlsx"].includes(ext)||file.size>20971520)){setDocumentStatus("Arquivo não permitido ou maior que 20 MB.",true);return}
 const button=$("#saveDocument");button.disabled=true;setDocumentStatus("Salvando documento…");
 const id=crypto.randomUUID(),safeName=file?file.name.normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-zA-Z0-9._-]/g,"_").slice(-120):null;
 const storagePath=file?lanceoCompanyId+"/"+id+"/"+safeName:null;
 const payload={id,company_id:lanceoCompanyId,document_name:$("#documentName").value.trim(),document_type:$("#documentType").value,issuing_authority:$("#documentAuthority").value.trim()||null,document_number:$("#documentNumber").value.trim()||null,issue_date:$("#documentIssueDate").value||null,expiry_date:$("#documentExpiryDate").value||null,storage_path:storagePath,notes:$("#documentNotes").value.trim()||null};
 if(payload.issue_date&&payload.expiry_date&&payload.expiry_date<payload.issue_date){button.disabled=false;setDocumentStatus("A data de vencimento não pode ser anterior à emissão.",true);return}
 const {error:insertError}=await lanceoSupabase.from("company_documents").insert(payload);
 if(insertError){button.disabled=false;setDocumentStatus("Não foi possível cadastrar: "+insertError.message,true);return}
 if(file){
  const {error:uploadError}=await lanceoSupabase.storage.from("lanceo-documents").upload(storagePath,file,{cacheControl:"3600",upsert:false,contentType:file.type||undefined});
  if(uploadError){await lanceoSupabase.from("company_documents").delete().eq("id",id).eq("company_id",lanceoCompanyId);button.disabled=false;setDocumentStatus("O cadastro foi cancelado porque o arquivo não pôde ser enviado: "+uploadError.message,true);return}
 }
 $("#documentForm").reset();button.disabled=false;setDocumentStatus("Documento cadastrado com sucesso.");await loadDocuments();
}
async function documentAction(action,id){
 const doc=lanceoDocuments.find(d=>d.id===id);if(!doc)return;
 if(action==="download"){
  if(!doc.storage_path){setDocumentStatus("Este registro não possui arquivo anexado.",true);return}
  setDocumentStatus("Preparando acesso seguro ao arquivo…");
  const {data,error}=await lanceoSupabase.storage.from("lanceo-documents").createSignedUrl(doc.storage_path,60);
  if(error){setDocumentStatus("Não foi possível abrir o arquivo: "+error.message,true);return}
  window.open(data.signedUrl,"_blank","noopener");setDocumentStatus("Link seguro gerado; ele expira em 60 segundos.");return;
 }
 if(action==="delete"){
  if(!documentCanManage())return;
  if(!window.confirm("Excluir o documento “"+doc.document_name+"”? Esta ação não pode ser desfeita."))return;
  if(doc.storage_path){const {error}=await lanceoSupabase.storage.from("lanceo-documents").remove([doc.storage_path]);if(error){setDocumentStatus("Não foi possível remover o arquivo: "+error.message,true);return}}
  const {error}=await lanceoSupabase.from("company_documents").delete().eq("id",id).eq("company_id",lanceoCompanyId);
  if(error){setDocumentStatus("Arquivo removido, mas o cadastro não pôde ser excluído: "+error.message,true);return}
  setDocumentStatus("Documento excluído.");await loadDocuments();
 }
}


async function analyzeEdict(event){
 event.preventDefault();
 const file=$("#edictFile").files[0];
 const status=$("#edictAnalysisStatus"),button=$("#analyzeEdictBtn"),result=$("#edictAnalysisResult"),output=$("#edictAnalysisText");
 if(!file){status.textContent="Selecione um arquivo PDF.";return}
 if(file.type!=="application/pdf"&&!file.name.toLowerCase().endsWith(".pdf")){status.textContent="Envie um arquivo PDF.";return}
 if(file.size>20*1024*1024){status.textContent="O PDF deve ter no máximo 20 MB.";return}
 if(!lanceoSupabase||!lanceoCompanyId){status.textContent="Sua sessão não está pronta. Entre novamente.";return}
 if(!documentCanManage()){status.textContent="Seu perfil precisa ser proprietário ou administrador para enviar um edital para análise.";return}
 button.disabled=true;status.classList.remove("error");status.textContent="Enviando o PDF para a área privada da empresa…";result.hidden=true;output.textContent="";
 const fileId=crypto.randomUUID(),safeName=file.name.normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-zA-Z0-9._-]/g,"_").slice(-120);
 const storagePath=lanceoCompanyId+"/ai-analysis/"+fileId+"/"+safeName;
 let uploaded=false;
 try{
  const {error:uploadError}=await lanceoSupabase.storage.from("lanceo-documents").upload(storagePath,file,{cacheControl:"60",upsert:false,contentType:"application/pdf"});
  if(uploadError)throw new Error("Não foi possível enviar o PDF para a área privada: "+uploadError.message);
  uploaded=true;
  const {data:signed,error:signedError}=await lanceoSupabase.storage.from("lanceo-documents").createSignedUrl(storagePath,300);
  if(signedError||!signed?.signedUrl)throw new Error("Não foi possível preparar o acesso temporário ao PDF.");
  status.textContent="A IA está analisando o edital. Documentos extensos podem levar alguns minutos…";
  const {data,error}=await lanceoSupabase.functions.invoke("analyze-edital",{body:{filename:file.name,fileUrl:signed.signedUrl,companyId:lanceoCompanyId,question:$("#edictQuestion").value.trim()}});
  if(error)throw new Error(error.message||"Não foi possível concluir a análise.");
  if(!data?.analysis)throw new Error(data?.error||"A análise não retornou conteúdo.");
  output.textContent=data.analysis;result.hidden=false;status.textContent="Análise concluída. O PDF temporário será removido. Confira as páginas citadas no documento original.";
 }catch(error){status.textContent="Não foi possível analisar o edital: "+(error.message||"erro inesperado");status.classList.add("error")}
 finally{
  if(uploaded){const {error:removeError}=await lanceoSupabase.storage.from("lanceo-documents").remove([storagePath]);if(removeError)status.textContent+=" Atenção: não foi possível remover o PDF temporário automaticamente."}
  button.disabled=false;
 }
}
function initEdictAnalysis(){
 $("#edictAnalysisForm").addEventListener("submit",analyzeEdict);
 $("#edictFile").addEventListener("change",()=>{const f=$("#edictFile").files[0];$("#edictAnalysisStatus").classList.remove("error");$("#edictAnalysisStatus").textContent=f?f.name+" · "+(f.size/1024/1024).toFixed(1)+" MB":" "});
 $("#copyEdictAnalysis").addEventListener("click",async()=>{try{await navigator.clipboard.writeText($("#edictAnalysisText").textContent);$("#copyEdictAnalysis").textContent="Copiado!"}catch{$("#copyEdictAnalysis").textContent="Não foi possível copiar"}});
}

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
  const canManageDocs=documentCanManage();$("#documentForm").querySelectorAll("input,select,textarea,button").forEach(el=>el.disabled=!canManageDocs);$("#documentPermission").textContent=canManageDocs?"Cadastre certidões, licenças e outros documentos. Arquivos são armazenados em área privada da empresa.":"Seu perfil pode consultar documentos; somente proprietários e administradores podem cadastrar ou excluir.";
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
  authMessage("Inicializando autenticação…");
  if(!window.supabase||!window.LANCEO_SUPABASE_URL||!window.LANCEO_SUPABASE_PUBLISHABLE_KEY){authMessage("Não foi possível carregar o cliente Supabase. Atualize a página.",true);return}
  lanceoSupabase=window.supabase.createClient(window.LANCEO_SUPABASE_URL,window.LANCEO_SUPABASE_PUBLISHABLE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  authMessage("Cliente Supabase inicializado. Aguardando autenticação.");
  $("#authForm").addEventListener("submit",async e=>{
    e.preventDefault();const submit=$("#authSubmit");submit.disabled=true;authMessage("Autenticando…");
    const {data,error}=await lanceoSupabase.auth.signInWithPassword({email:$("#authEmail").value.trim(),password:$("#authPassword").value});
    submit.disabled=false;
    if(error){authMessage("Falha no login: "+error.message,true);return}
    try{await loadLanceoWorkspace(data.user)}catch(err){authMessage("Login realizado, mas houve um problema ao abrir sua empresa: "+err.message,true)}
  });
  $("#signOutBtn").addEventListener("click",async()=>{await lanceoSupabase.auth.signOut();$("#authGate").classList.remove("hidden");$("#workspaceIdentity").textContent="";location.reload()});
  const {data,error}=await lanceoSupabase.auth.getSession();
  if(error){$("#authGate").classList.remove("auth-checking");authMessage("Erro ao recuperar sessão: "+error.message,true);return}
  if(data.session){try{await loadLanceoWorkspace(data.session.user)}catch(err){$("#authGate").classList.remove("auth-checking");authMessage("Sessão recuperada, mas houve um problema ao abrir sua empresa: "+err.message,true)}}else{$("#authGate").classList.remove("auth-checking")}
}
document.addEventListener("DOMContentLoaded",()=>{initAuth().catch(error=>authMessage("Falha ao inicializar o login: "+(error?.message||"erro inesperado"),true))});
window.addEventListener("error",e=>{const s=$("#sourceStatus");if(s)s.textContent="Erro ao executar a interface: "+e.message});
})();
