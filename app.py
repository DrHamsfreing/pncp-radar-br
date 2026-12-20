
import streamlit as st
import pandas as pd
import requests, re, time, io, json
from datetime import date, datetime, timedelta
from dateutil.relativedelta import relativedelta
from urllib.parse import quote

st.set_page_config(page_title="PNCP Radar BR | Prospecção", page_icon="🎯", layout="wide")
API = "https://pncp.gov.br/api/consulta"
UA = {"accept":"application/json", "User-Agent":"PNCP-Radar-RJ/2.0 (consulta-publica)"}
TODAY = date.today()

st.title("🇧🇷 PNCP Radar BR")
st.caption("Inteligência comercial nacional para contratos públicos: vencimentos, oportunidades, órgãos compradores e fornecedores.")
with st.expander("Como esta ferramenta encontra oportunidades", expanded=False):
    st.markdown("""
    - Pesquisa contratos/empenhos publicados e atualizados no PNCP.
    - Cruza os registros com a UF do órgão/unidade para incluir **prefeituras, Estado e órgãos federais com unidade no RJ**.
    - Filtra vencimentos na janela selecionada e classifica oportunidades por proximidade, valor e palavras-chave.
    - Permite pesquisar segmentos, exportar Excel e abrir o registro no PNCP.

    **Limite importante:** o endpoint público principal lista contratos por publicação/atualização; a API não garante uma varredura histórica integral por vencimento. A cobertura depende do que os órgãos publicaram e dos limites de consulta. O relatório informa a janela examinada, falhas e registros obtidos. Não interprete ausência de resultado como prova de inexistência de contrato.
    """)

st.sidebar.header("Configurações da busca")
STATES = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"]
state_names = {"AC":"Acre","AL":"Alagoas","AP":"Amapá","AM":"Amazonas","BA":"Bahia","CE":"Ceará","DF":"Distrito Federal","ES":"Espírito Santo","GO":"Goiás","MA":"Maranhão","MT":"Mato Grosso","MS":"Mato Grosso do Sul","MG":"Minas Gerais","PA":"Pará","PB":"Paraíba","PR":"Paraná","PE":"Pernambuco","PI":"Piauí","RJ":"Rio de Janeiro","RN":"Rio Grande do Norte","RS":"Rio Grande do Sul","RO":"Rondônia","RR":"Roraima","SC":"Santa Catarina","SP":"São Paulo","SE":"Sergipe","TO":"Tocantins"}
selected_states = st.sidebar.multiselect("Estados para prospectar", STATES, default=["RJ"], format_func=lambda x:f"{x} — {state_names[x]}", help="O sistema consulta o PNCP nacionalmente e filtra aqui os estados que você quer analisar. Selecione todos para cobertura nacional.")
default_from = date(2021, 1, 1)
pub_from = st.sidebar.date_input("Publicações/atualizações desde", default_from,
                                 help="O padrão começa em 2021 para ampliar a cobertura histórica; a varredura pode demorar. Ajuste se precisar reduzir o tempo.")
pub_to = st.sidebar.date_input("Até", TODAY)
due_from = st.sidebar.date_input("Vencimentos a partir de", TODAY)
due_to = st.sidebar.date_input("Vencimentos até", TODAY + relativedelta(months=4))
scope = st.sidebar.multiselect("Abrangência institucional",
    ["Prefeituras e câmaras municipais", "Governo do Estado e órgãos estaduais",
     "Órgãos federais com unidade no RJ", "Outros órgãos/unidades identificados no RJ"],
    default=["Prefeituras e câmaras municipais", "Governo do Estado e órgãos estaduais",
             "Órgãos federais com unidade no RJ", "Outros órgãos/unidades identificados no RJ"])
terms = st.sidebar.text_area("Palavras-chave comerciais (opcional)",
    "limpeza, vigilância, manutenção, tecnologia, software, alimentação, engenharia, locação, transporte, serviços",
    help="Separar por vírgula. Use termos dos serviços/produtos que sua empresa oferece.")
min_value = st.sidebar.number_input("Valor mínimo do contrato (R$)", min_value=0.0, value=0.0, step=1000.0)
max_pages = st.sidebar.number_input("Limite de páginas por período", min_value=1, max_value=100, value=20,
                                    help="Limite de segurança. Aumente para maior cobertura; isso aumenta o tempo.")
page_size = st.sidebar.selectbox("Registros por página", [20, 50, 100], index=2)
include_expired = st.sidebar.checkbox("Incluir contratos já vencidos na janela?", value=False)

def extract_list(payload):
    if isinstance(payload, list): return payload
    if isinstance(payload, dict):
        for k in ("data","content","resultado","items","contratos"):
            if isinstance(payload.get(k), list): return payload[k]
    return []

def val(d, *keys):
    if not isinstance(d, dict): return None
    for k in keys:
        x = d.get(k)
        if x not in (None, ""): return x
    return None

def dateval(x):
    if not x: return None
    try:
        return pd.to_datetime(x, errors="coerce").date()
    except Exception: return None

def ranges(a,b,days=7):
    cur=a
    while cur<=b:
        end=min(cur+timedelta(days=days-1),b)
        yield cur,end
        cur=end+timedelta(days=1)

def fetch(endpoint, params, session):
    r=session.get(f"{API}{endpoint}", params=params, headers=UA, timeout=45)
    r.raise_for_status()
    return r.json()

def query_endpoint(endpoint, date_param_start, date_param_end, a, b, size, maxp, errors, progress_label):
    session=requests.Session()
    records=[]
    page=1
    while page<=maxp:
        p={date_param_start:a.strftime("%Y%m%d"), date_param_end:b.strftime("%Y%m%d"),
           "pagina":page, "tamanhoPagina":size}
        try:
            data=fetch(endpoint,p,session)
            batch=extract_list(data)
            if not batch: break
            records.extend(batch)
            total=val(data,"totalPaginas","totalPages","total_pages")
            if total is not None and page>=int(total): break
            if len(batch)<size and total is None: break
            page+=1
            time.sleep(0.06)
        except Exception as e:
            errors.append(f"{endpoint} | {a}–{b} | página {page}: {str(e)[:250]}")
            break
    return records

def collect(pub_start,pub_end,size,maxp,progress):
    errors=[]
    found=[]
    windows=list(ranges(pub_start,pub_end,7))
    # Publication query is authoritative documented endpoint.
    for i,(a,b) in enumerate(windows,1):
        found += query_endpoint("/v1/contratos","dataInicial","dataFinal",a,b,size,maxp,errors,"publicação")
        progress.progress((i/(len(windows)*2)),text=f"Publicação: janela {i}/{len(windows)}")
    # Also search global updates: contracts can be corrected/amended after initial publication.
    for i,(a,b) in enumerate(windows,1):
        found += query_endpoint("/v1/contratos/atualizacao","dataInicial","dataFinal",a,b,size,maxp,errors,"atualização")
        progress.progress(0.5+(i/(len(windows)*2)),text=f"Atualizações: janela {i}/{len(windows)}")
    # Deduplicate by PNCP control number, preserve latest non-empty data.
    byid={}
    for x in found:
        key=val(x,"numeroControlePNCP","numeroControle","id")
        if not key:
            key=json.dumps(x,sort_keys=True,ensure_ascii=False)[:500]
        if key not in byid: byid[key]=x
        else: byid[key].update({k:v for k,v in x.items() if v not in (None,"")})
    return list(byid.values()),errors

def org_type(org_name, unit_name, cnpj):
    s=f"{org_name or ''} {unit_name or ''}".lower()
    if any(k in s for k in ["prefeitura","câmara municipal","camara municipal","município","municipio"]):
        return "Prefeitura/câmara"
    if any(k in s for k in ["ministério","ministerio","universidade federal","instituto federal","tribunal regional","justiça federal","justica federal","polícia federal","policia federal","marinha","exército","exercito","aeronáutica","aeronautica","agência nacional","agencia nacional","fundação nacional","fundacao nacional","ibge","inss","ufrj","uff","unis"]):
        return "Federal"
    if any(k in s for k in ["estado do rio de janeiro","governo do estado","secretaria de estado","fundação estadual","fundacao estadual","autarquia estadual","universidade do estado","uerj","detran-rj","rj"]):
        return "Estadual"
    return "Outro RJ"

def normalize(r):
    org=val(r,"orgaoEntidade","orgao","entidade") or {}
    unit=val(r,"unidadeOrgao","unidadeAdministrativa") or {}
    uf=val(unit,"ufSigla","uf") or val(org,"ufSigla","uf") or val(r,"uf")
    orgname=val(org,"razaoSocial","nome","nomeOrgao") or val(r,"nomeOrgao","orgaoNome")
    unitname=val(unit,"nomeUnidade","nome","unidadeAdministrativa")
    municipio=val(local,"nomeMunicipio","municipioNome") or val(unit,"municipioNome")
    finish=dateval(val(r,"dataVigenciaFim","dataFimVigencia","vigenciaFim","dataFim"))
    start=dateval(val(r,"dataVigenciaInicio","dataInicioVigencia","vigenciaInicio","dataInicio"))
    ctrl=val(r,"numeroControlePNCP","numeroControle")
    cnpjorg=val(org,"cnpj","ni") or val(r,"cnpjOrgao")
    ano=val(r,"anoContrato","ano")
    seq=val(r,"sequencialContrato","sequencial")
    link=val(r,"linkSistemaOrigem","urlSistemaOrigem")
    if not link and ctrl: link=f"https://pncp.gov.br/app/contratos/{ctrl}"
    obj=val(r,"objetoContrato","objeto","descricaoObjeto")
    tipo=org_type(orgname,unitname,cnpjorg)
    return {
      "Órgão contratante":orgname,"Tipo de órgão":tipo,"UF":uf,"Município da unidade":municipio,"Unidade":unitname,
      "CNPJ órgão":cnpjorg,"Contrato/empenho":val(r,"numeroContratoEmpenho","numeroContrato","numero"),
      "Ano":ano,"Fornecedor":val(r,"nomeRazaoSocialFornecedor","razaoSocialFornecedor","nomeFornecedor"),
      "CNPJ/CPF fornecedor":val(r,"niFornecedor","cnpjFornecedor","cpfCnpjFornecedor"),
      "Objeto":obj,"Valor global (R$)":val(r,"valorGlobal","valorTotal","valorInicial"),
      "Início vigência":start,"Fim vigência":finish,
      "Situação":val(r,"situacaoContrato","situacao","status"),
      "Número controle PNCP":ctrl,"Link PNCP":link,
      "Código unidade":val(unit,"codigoUnidade","codigoUnidadeAdministrativa")
    }

def score(row, keywords):
    days=(row["Fim vigência"]-TODAY).days if row["Fim vigência"] else 9999
    obj=str(row.get("Objeto") or "").lower()
    matches=[k for k in keywords if k and k in obj]
    score=0
    if 0<=days<=30: score+=45
    elif 31<=days<=60: score+=35
    elif 61<=days<=120: score+=25
    elif days<0: score+=5
    if matches: score+=min(30,10+5*len(matches))
    try:
        v=float(row.get("Valor global (R$)") or 0)
        if v>=1_000_000: score+=20
        elif v>=100_000: score+=12
        elif v>=10_000: score+=5
    except: pass
    return score, ", ".join(matches), days

def money(x):
    try: return f"R$ {float(x):,.2f}".replace(",", "X").replace(".", ",").replace("X",".")
    except: return x

st.markdown("### Central de prospecção")
k1,k2,k3,k4=st.columns(4)
k1.metric("Janela de vencimento", f"{(due_to-due_from).days+1} dias")
k2.metric("Histórico consultado", f"{(pub_to-pub_from).days+1} dias")
k3.metric("Abrangência", f"{len(selected_states)} UF(s)")
k4.metric("Exportação", "Excel")

if st.button("🚀 Executar varredura PNCP", type="primary", use_container_width=True):
    if pub_from>pub_to or due_from>due_to:
        st.error("Revise os intervalos de datas.")
        st.stop()
    p=st.progress(0,text="Iniciando consulta…")
    raw,errs=collect(pub_from,pub_to,int(page_size),int(max_pages),p)
    rows=[normalize(x) for x in raw]
    df=pd.DataFrame(rows)
    if not df.empty:
        df=df[df["UF"].fillna("").astype(str).str.upper().str.strip().isin(selected_states)]
        df=df[df["Fim vigência"].notna()]
        df=df[(df["Fim vigência"]>=due_from)&(df["Fim vigência"]<=due_to)]
        if not include_expired: df=df[df["Fim vigência"]>=TODAY]
        if scope:
            mapping={"Prefeituras e câmaras municipais":"Prefeitura/câmara",
                     "Governo do Estado e órgãos estaduais":"Estadual",
                     "Órgãos federais com unidade no RJ":"Federal",
                     "Outros órgãos/unidades identificados no RJ":"Outro RJ"}
            wanted=[mapping[x] for x in scope]
            df=df[df["Tipo de órgão"].isin(wanted)]
        if min_value>0:
            df=df[pd.to_numeric(df["Valor global (R$)"],errors="coerce").fillna(0)>=min_value]
        keywords=[x.strip().lower() for x in terms.split(",") if x.strip()]
        vals=df.apply(lambda r: score(r,keywords),axis=1) if not df.empty else []
        if len(df):
            df["Pontuação oportunidade"]= [x[0] for x in vals]
            df["Palavras-chave encontradas"]=[x[1] for x in vals]
            df["Dias até vencimento"]=[x[2] for x in vals]
            df["Prioridade"]=df["Dias até vencimento"].apply(lambda d:"URGENTE" if 0<=d<=30 else ("ALTA" if 31<=d<=60 else ("MÉDIA" if 61<=d<=120 else "BAIXA")))
            df=df.sort_values(["Pontuação oportunidade","Fim vigência"],ascending=[False,True])
        st.session_state["df"]=df
        st.session_state["errors"]=errs
        st.session_state["raw_count"]=len(raw)
        st.session_state["query_range"]=(pub_from,pub_to,due_from,due_to)
        st.session_state["finished_at"]=datetime.now().strftime("%d/%m/%Y %H:%M")

if "df" in st.session_state:
    df=st.session_state["df"]; errs=st.session_state["errors"]
    urgent=int((df["Dias até vencimento"]<=30).sum()) if len(df) else 0
    high=int(((df["Dias até vencimento"]>30)&(df["Dias até vencimento"]<=60)).sum()) if len(df) else 0
    m1,m2,m3,m4=st.columns(4)
    m1.metric("Oportunidades encontradas",len(df))
    m2.metric("Vencem em até 30 dias",urgent)
    m3.metric("Vencem em 31–60 dias",high)
    m4.metric("Falhas de consulta",len(errs))
    st.caption(f"Última execução: {st.session_state['finished_at']} · Registros únicos recebidos: {st.session_state['raw_count']}")
    tabs=st.tabs(["Oportunidades","Órgãos compradores","Fornecedores atuais","Qualidade da busca"])
    with tabs[0]:
        st.dataframe(df, use_container_width=True, hide_index=True,
                     column_config={"Link PNCP":st.column_config.LinkColumn("Abrir no PNCP"),
                                    "Valor global (R$)":st.column_config.NumberColumn(format="R$ %.2f")})
    with tabs[1]:
        if len(df):
            byorg=df.groupby(["Órgão contratante","Tipo de órgão","CNPJ órgão"],dropna=False).agg(
                Contratos=("Contrato/empenho","count"),
                Valor_total=("Valor global (R$)",lambda s:pd.to_numeric(s,errors="coerce").sum()),
                Próximo_vencimento=("Fim vigência","min")).reset_index().sort_values("Contratos",ascending=False)
            st.dataframe(byorg,use_container_width=True,hide_index=True)
        else: st.info("Sem órgãos no resultado.")
    with tabs[2]:
        if len(df):
            bysup=df.groupby(["Fornecedor","CNPJ/CPF fornecedor"],dropna=False).agg(
                Contratos=("Contrato/empenho","count"),
                Órgãos=("Órgão contratante","nunique"),
                Valor_total=("Valor global (R$)",lambda s:pd.to_numeric(s,errors="coerce").sum()),
                Próximo_vencimento=("Fim vigência","min")).reset_index().sort_values("Contratos",ascending=False)
            st.dataframe(bysup,use_container_width=True,hide_index=True)
        else: st.info("Sem fornecedores no resultado.")
    with tabs[3]:
        st.write("A consulta combina os endpoints de contratos por publicação e por atualização global. A API pública pode impor limites de paginação e retornar campos incompletos.")
        st.write(f"Período consultado: {pub_from} a {pub_to}.")
        if errs: st.dataframe(pd.DataFrame({"Erro":errs}),use_container_width=True,hide_index=True)
        else: st.success("Nenhum erro de requisição registrado.")
    output=io.BytesIO()
    with pd.ExcelWriter(output,engine="openpyxl") as w:
        df.to_excel(w,sheet_name="Oportunidades",index=False)
        if len(df):
            df.groupby(["Órgão contratante","Tipo de órgão","CNPJ órgão"],dropna=False).agg(
                Contratos=("Contrato/empenho","count"),
                Valor_total=("Valor global (R$)",lambda s:pd.to_numeric(s,errors="coerce").sum()),
                Próximo_vencimento=("Fim vigência","min")).reset_index().to_excel(w,sheet_name="Órgãos",index=False)
            df.groupby(["Fornecedor","CNPJ/CPF fornecedor"],dropna=False).agg(
                Contratos=("Contrato/empenho","count"),
                Órgãos=("Órgão contratante","nunique"),
                Valor_total=("Valor global (R$)",lambda s:pd.to_numeric(s,errors="coerce").sum())).reset_index().to_excel(w,sheet_name="Fornecedores",index=False)
        pd.DataFrame({"Ocorrências":errs or ["Nenhum erro registrado"]}).to_excel(w,sheet_name="Qualidade da busca",index=False)
        meta=pd.DataFrame({"Parâmetro":["Publicações/atualizações desde","Até","Vencimentos desde","Vencimentos até","Gerado em"],
                           "Valor":[str(pub_from),str(pub_to),str(due_from),str(due_to),st.session_state["finished_at"]]})
        meta.to_excel(w,sheet_name="Parâmetros",index=False)
        for ws in w.book.worksheets:
            ws.freeze_panes="A2"; ws.auto_filter.ref=ws.dimensions
            for col in ws.columns:
                width=min(max(len(str(c.value or "")) for c in col)+2,55)
                ws.column_dimensions[col[0].column_letter].width=max(12,width)
    st.download_button("📥 Baixar relatório completo em Excel",output.getvalue(),
        file_name=f"Radar_PNCP_RJ_{due_from:%Y%m%d}_{due_to:%Y%m%d}.xlsx",
        mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        use_container_width=True)

st.divider()
st.markdown("#### Como usar para vender para o setor público em todo o Brasil")
st.markdown("""
1. Configure as palavras-chave com os produtos e serviços que sua empresa fornece.
2. Execute a varredura e priorize contratos que vencem em até 30 ou 60 dias.
3. Abra o registro no PNCP para conferir edital, objeto, aditivos e situação atual.
4. Use a aba **Órgãos compradores** para organizar a prospecção e a aba **Fornecedores atuais** para mapear empresas incumbentes.
5. Antes de abordar um órgão, confirme o planejamento de contratação, a existência de edital e os canais oficiais de contato.
""")
st.caption("Fonte: API pública do PNCP. A consulta é nacional; a seleção inicial é RJ, mas você pode escolher qualquer combinação de UFs ou todas. Dados publicados pelos órgãos contratantes; confirme sempre no portal oficial. Esta ferramenta não garante completude nem substitui a conferência documental.")
