import io
import json
import time
from datetime import date, datetime, timedelta

import pandas as pd
import requests
import streamlit as st
from dateutil.relativedelta import relativedelta

st.set_page_config(page_title="PNCP Radar BR", page_icon="🇧🇷", layout="wide")
API = "https://pncp.gov.br/api/consulta"
UA = {"accept": "application/json", "User-Agent": "PNCP-Radar-BR/3.0 (consulta-publica)"}
TODAY = date.today()

st.title("🇧🇷 PNCP Radar BR")
st.caption("Inteligência comercial nacional para contratos públicos: vencimentos, oportunidades, órgãos compradores e fornecedores.")

with st.expander("Como esta ferramenta encontra oportunidades", expanded=False):
    st.markdown("""
    - Consulta contratos publicados no PNCP e, opcionalmente, registros atualizados.
    - Filtra por UF, vigência, tipo de órgão, valor e palavras-chave.
    - Prioriza contratos próximos do vencimento para apoiar a prospecção.
    - A consulta rápida começa pelos últimos 90 dias; amplie o período quando necessário.

    **Limites:** o PNCP não oferece um filtro universal direto por data de fim de vigência. A ferramenta pesquisa por publicação/atualização e filtra a vigência dos registros retornados. A cobertura depende dos dados publicados, paginação e disponibilidade da API. Contrato vencendo não significa necessariamente nova licitação.
    """)

st.sidebar.header("Configurações da busca")
STATES = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"]
STATE_NAMES = {"AC":"Acre","AL":"Alagoas","AP":"Amapá","AM":"Amazonas","BA":"Bahia","CE":"Ceará","DF":"Distrito Federal","ES":"Espírito Santo","GO":"Goiás","MA":"Maranhão","MT":"Mato Grosso","MS":"Mato Grosso do Sul","MG":"Minas Gerais","PA":"Pará","PB":"Paraíba","PR":"Paraná","PE":"Pernambuco","PI":"Piauí","RJ":"Rio de Janeiro","RN":"Rio Grande do Norte","RS":"Rio Grande do Sul","RO":"Rondônia","RR":"Roraima","SC":"Santa Catarina","SP":"São Paulo","SE":"Sergipe","TO":"Tocantins"}
selected_states = st.sidebar.multiselect("Estados para prospectar", STATES, default=["RJ"], format_func=lambda x: f"{x} — {STATE_NAMES[x]}")
pub_to = st.sidebar.date_input("Publicações até", TODAY)
pub_from = st.sidebar.date_input("Publicações desde", TODAY - timedelta(days=90), help="Padrão de 90 dias para uma primeira consulta rápida. Amplie depois para pesquisar períodos anteriores.")
due_from = st.sidebar.date_input("Vencimentos a partir de", TODAY)
due_to = st.sidebar.date_input("Vencimentos até", TODAY + relativedelta(months=4))
scope_options = ["Prefeituras e câmaras municipais", "Governo estadual", "Órgãos federais", "Outros órgãos"]
scope = st.sidebar.multiselect("Abrangência institucional", scope_options, default=scope_options)
terms = st.sidebar.text_area("Palavras-chave comerciais (opcional)", "limpeza, vigilância, manutenção, tecnologia, software, alimentação, engenharia, locação, transporte, serviços")
min_value = st.sidebar.number_input("Valor mínimo do contrato (R$)", min_value=0.0, value=0.0, step=1000.0)
page_size = st.sidebar.selectbox("Registros por página", [20, 50, 100], index=2)
max_pages = st.sidebar.number_input("Máximo de páginas por período", min_value=1, max_value=30, value=5, help="Aumentar amplia a cobertura, mas também aumenta o tempo.")
include_updates = st.sidebar.checkbox("Consultar também registros atualizados (mais demorado)", value=False)
include_expired = st.sidebar.checkbox("Incluir contratos já vencidos", value=False)

def get_list(payload):
    if isinstance(payload, list):
        return payload
    if isinstance(payload, dict):
        for key in ("data", "content", "resultado", "items", "contratos"):
            if isinstance(payload.get(key), list):
                return payload[key]
    return []

def val(obj, *keys):
    if not isinstance(obj, dict):
        return None
    for key in keys:
        value = obj.get(key)
        if value not in (None, ""):
            return value
    return None

def as_date(value):
    if not value:
        return None
    try:
        parsed = pd.to_datetime(value, errors="coerce")
        return None if pd.isna(parsed) else parsed.date()
    except Exception:
        return None

def date_windows(start, end, days=7):
    current = start
    while current <= end:
        last = min(current + timedelta(days=days - 1), end)
        yield current, last
        current = last + timedelta(days=1)

@st.cache_data(ttl=3600, show_spinner=False)
def fetch_window(endpoint, start_text, end_text, page_size, max_pages):
    session = requests.Session()
    results, errors = [], []
    for page in range(1, max_pages + 1):
        params = {"dataInicial": start_text, "dataFinal": end_text, "pagina": page, "tamanhoPagina": page_size}
        try:
            response = session.get(f"{API}{endpoint}", params=params, headers=UA, timeout=(8, 25))
            response.raise_for_status()
            payload = response.json()
            batch = get_list(payload)
            if not batch:
                break
            results.extend(batch)
            total_pages = val(payload, "totalPaginas", "totalPages", "total_pages")
            if total_pages is not None and page >= int(total_pages):
                break
            if len(batch) < page_size and total_pages is None:
                break
        except Exception as exc:
            errors.append(f"{endpoint} | {start_text}–{end_text} | página {page}: {str(exc)[:180]}")
            break
    return results, errors

def collect(start, end, page_size, max_pages, with_updates, progress):
    windows = list(date_windows(start, end, 7))
    endpoints = ["/v1/contratos"] + (["/v1/contratos/atualizacao"] if with_updates else [])
    all_records, all_errors = [], []
    total_steps = max(1, len(windows) * len(endpoints))
    step = 0
    for endpoint in endpoints:
        for a, b in windows:
            records, errors = fetch_window(endpoint, a.strftime("%Y%m%d"), b.strftime("%Y%m%d"), page_size, max_pages)
            all_records.extend(records)
            all_errors.extend(errors)
            step += 1
            progress.progress(step / total_steps, text=f"Consultando {endpoint.split('/')[-1]}: {step}/{total_steps} períodos")
    unique = {}
    for record in all_records:
        key = val(record, "numeroControlePNCP", "numeroControle", "id")
        if not key:
            key = json.dumps(record, sort_keys=True, ensure_ascii=False)[:500]
        if key not in unique:
            unique[key] = record.copy()
        else:
            unique[key].update({k: v for k, v in record.items() if v not in (None, "")})
    return list(unique.values()), all_errors

def classify_org(name, unit):
    text = f"{name or ''} {unit or ''}".lower()
    if any(x in text for x in ("prefeitura", "câmara municipal", "camara municipal", "município", "municipio")):
        return "Prefeitura/câmara"
    if any(x in text for x in ("ministério", "ministerio", "universidade federal", "instituto federal", "tribunal regional", "justiça federal", "justica federal", "polícia federal", "policia federal", "marinha", "exército", "exercito", "aeronáutica", "aeronautica", "agência nacional", "agencia nacional", "inss", "ufrj", "uff")):
        return "Federal"
    if any(x in text for x in ("governo do estado", "secretaria de estado", "fundação estadual", "fundacao estadual", "autarquia estadual", "universidade do estado", "uerj", "detran-rj")):
        return "Estadual"
    return "Outro"

def normalize(record):
    org = val(record, "orgaoEntidade", "orgao", "entidade") or {}
    unit = val(record, "unidadeOrgao", "unidadeAdministrativa") or {}
    uf = val(unit, "ufSigla", "uf") or val(org, "ufSigla", "uf") or val(record, "uf")
    org_name = val(org, "razaoSocial", "nome", "nomeOrgao") or val(record, "nomeOrgao", "orgaoNome")
    unit_name = val(unit, "nomeUnidade", "nome", "unidadeAdministrativa")
    municipality = val(unit, "nomeMunicipio", "municipioNome") or val(record, "nomeMunicipio", "municipioNome")
    finish = as_date(val(record, "dataVigenciaFim", "dataFimVigencia", "vigenciaFim", "dataFim"))
    start = as_date(val(record, "dataVigenciaInicio", "dataInicioVigencia", "vigenciaInicio", "dataInicio"))
    control = val(record, "numeroControlePNCP", "numeroControle")
    link = val(record, "linkSistemaOrigem", "urlSistemaOrigem")
    if not link and control:
        link = f"https://pncp.gov.br/app/contratos/{control}"
    return {
        "Órgão contratante": org_name, "Tipo de órgão": classify_org(org_name, unit_name),
        "UF": uf, "Município da unidade": municipality, "Unidade": unit_name,
        "CNPJ órgão": val(org, "cnpj", "ni") or val(record, "cnpjOrgao"),
        "Contrato/empenho": val(record, "numeroContratoEmpenho", "numeroContrato", "numero"),
        "Ano": val(record, "anoContrato", "ano"),
        "Fornecedor": val(record, "nomeRazaoSocialFornecedor", "razaoSocialFornecedor", "nomeFornecedor"),
        "CNPJ/CPF fornecedor": val(record, "niFornecedor", "cnpjFornecedor", "cpfCnpjFornecedor"),
        "Objeto": val(record, "objetoContrato", "objeto", "descricaoObjeto"),
        "Valor global (R$)": val(record, "valorGlobal", "valorTotal", "valorInicial"),
        "Início vigência": start, "Fim vigência": finish,
        "Situação": val(record, "situacaoContrato", "situacao", "status"),
        "Número controle PNCP": control, "Link PNCP": link,
    }

def rank_opportunity(row, keywords):
    days = (row["Fim vigência"] - TODAY).days if row["Fim vigência"] else 9999
    obj = str(row.get("Objeto") or "").lower()
    matches = [word for word in keywords if word in obj]
    points = 45 if 0 <= days <= 30 else 35 if 31 <= days <= 60 else 25 if 61 <= days <= 120 else 5 if days < 0 else 0
    points += min(30, 10 + 5 * len(matches)) if matches else 0
    try:
        amount = float(row.get("Valor global (R$)") or 0)
        points += 20 if amount >= 1_000_000 else 12 if amount >= 100_000 else 5 if amount >= 10_000 else 0
    except (TypeError, ValueError):
        pass
    return points, ", ".join(matches), days

def make_excel(df, errors, metadata):
    output = io.BytesIO()
    with pd.ExcelWriter(output, engine="openpyxl") as writer:
        df.to_excel(writer, sheet_name="Oportunidades", index=False)
        if not df.empty:
            orgs = df.groupby(["Órgão contratante", "Tipo de órgão", "CNPJ órgão"], dropna=False).agg(
                Contratos=("Contrato/empenho", "count"),
                Valor_total=("Valor global (R$)", lambda s: pd.to_numeric(s, errors="coerce").sum()),
                Próximo_vencimento=("Fim vigência", "min")).reset_index()
            orgs.to_excel(writer, sheet_name="Órgãos", index=False)
            suppliers = df.groupby(["Fornecedor", "CNPJ/CPF fornecedor"], dropna=False).agg(
                Contratos=("Contrato/empenho", "count"), Órgãos=("Órgão contratante", "nunique"),
                Valor_total=("Valor global (R$)", lambda s: pd.to_numeric(s, errors="coerce").sum())).reset_index()
            suppliers.to_excel(writer, sheet_name="Fornecedores", index=False)
        pd.DataFrame({"Ocorrências": errors or ["Nenhum erro registrado"]}).to_excel(writer, sheet_name="Qualidade da busca", index=False)
        pd.DataFrame({"Parâmetro": list(metadata.keys()), "Valor": list(metadata.values())}).to_excel(writer, sheet_name="Parâmetros", index=False)
        for sheet in writer.book.worksheets:
            sheet.freeze_panes = "A2"
            sheet.auto_filter.ref = sheet.dimensions
            for col in sheet.columns:
                width = min(max(len(str(cell.value or "")) for cell in col) + 2, 55)
                sheet.column_dimensions[col[0].column_letter].width = max(12, width)
    return output.getvalue()

st.subheader("Central de prospecção")
c1, c2, c3 = st.columns(3)
c1.metric("Período de publicação", f"{(pub_to - pub_from).days + 1} dias")
c2.metric("Janela de vencimento", f"{(due_to - due_from).days + 1} dias")
c3.metric("UFs selecionadas", len(selected_states))
st.info("Dica: comece com 90 dias de publicações, RJ e 5 páginas por período. Depois amplie o histórico se precisar.")

if st.button("🚀 Executar pesquisa rápida", type="primary", use_container_width=True):
    if not selected_states:
        st.error("Selecione pelo menos uma UF.")
    elif pub_from > pub_to or due_from > due_to:
        st.error("Revise os intervalos de datas.")
    else:
        progress = st.progress(0, text="Iniciando consulta ao PNCP…")
        with st.spinner("Consultando os dados públicos do PNCP. Não feche esta página durante a primeira execução."):
            raw, errors = collect(pub_from, pub_to, int(page_size), int(max_pages), include_updates, progress)
        progress.progress(1.0, text="Organizando os resultados…")
        df = pd.DataFrame([normalize(item) for item in raw])
        if not df.empty:
            df["UF"] = df["UF"].fillna("").astype(str).str.upper().str.strip()
            df = df[df["UF"].isin(selected_states)]
            df = df[df["Fim vigência"].notna()]
            df = df[df["Fim vigência"].between(due_from, due_to)]
            if not include_expired:
                df = df[df["Fim vigência"] >= TODAY]
            mapping = {
                "Prefeituras e câmaras municipais": "Prefeitura/câmara",
                "Governo estadual": "Estadual", "Órgãos federais": "Federal", "Outros órgãos": "Outro"
            }
            if scope:
                df = df[df["Tipo de órgão"].isin([mapping[x] for x in scope])]
            if min_value:
                df = df[pd.to_numeric(df["Valor global (R$)"], errors="coerce").fillna(0) >= min_value]
            keywords = [term.strip().lower() for term in terms.split(",") if term.strip()]
            ranked = df.apply(lambda row: rank_opportunity(row, keywords), axis=1) if not df.empty else []
            if len(df):
                df["Pontuação oportunidade"] = [x[0] for x in ranked]
                df["Palavras-chave encontradas"] = [x[1] for x in ranked]
                df["Dias até vencimento"] = [x[2] for x in ranked]
                df["Prioridade"] = df["Dias até vencimento"].apply(
                    lambda d: "URGENTE" if 0 <= d <= 30 else "ALTA" if 31 <= d <= 60 else "MÉDIA" if 61 <= d <= 120 else "BAIXA")
                df = df.sort_values(["Pontuação oportunidade", "Fim vigência"], ascending=[False, True])
        st.session_state["radar_df"] = df
        st.session_state["radar_errors"] = errors
        st.session_state["radar_raw_count"] = len(raw)
        st.session_state["radar_finished"] = datetime.now().strftime("%d/%m/%Y %H:%M:%S")
        st.session_state["radar_params"] = {
            "Publicações desde": str(pub_from), "Publicações até": str(pub_to),
            "Vencimentos desde": str(due_from), "Vencimentos até": str(due_to),
            "UFs": ", ".join(selected_states), "Consulta de atualizações": str(include_updates),
            "Gerado em": st.session_state["radar_finished"]
        }

if "radar_df" in st.session_state:
    df = st.session_state["radar_df"]
    errors = st.session_state["radar_errors"]
    urgent = int((df["Dias até vencimento"] <= 30).sum()) if len(df) else 0
    high = int(((df["Dias até vencimento"] > 30) & (df["Dias até vencimento"] <= 60)).sum()) if len(df) else 0
    m1, m2, m3, m4 = st.columns(4)
    m1.metric("Oportunidades", len(df))
    m2.metric("Vencem em até 30 dias", urgent)
    m3.metric("Vencem em 31–60 dias", high)
    m4.metric("Falhas de consulta", len(errors))
    st.caption(f"Última execução: {st.session_state['radar_finished']} · Registros recebidos antes dos filtros: {st.session_state['radar_raw_count']}")
    tabs = st.tabs(["Oportunidades", "Órgãos compradores", "Fornecedores atuais", "Qualidade da busca"])
    with tabs[0]:
        st.dataframe(df, use_container_width=True, hide_index=True,
                     column_config={"Link PNCP": st.column_config.LinkColumn("Abrir no PNCP")})
    with tabs[1]:
        if len(df):
            by_org = df.groupby(["Órgão contratante", "Tipo de órgão", "CNPJ órgão"], dropna=False).agg(
                Contratos=("Contrato/empenho", "count"),
                Valor_total=("Valor global (R$)", lambda s: pd.to_numeric(s, errors="coerce").sum()),
                Próximo_vencimento=("Fim vigência", "min")).reset_index().sort_values("Contratos", ascending=False)
            st.dataframe(by_org, use_container_width=True, hide_index=True)
        else:
            st.info("Nenhum órgão encontrado com os filtros atuais.")
    with tabs[2]:
        if len(df):
            suppliers = df.groupby(["Fornecedor", "CNPJ/CPF fornecedor"], dropna=False).agg(
                Contratos=("Contrato/empenho", "count"), Órgãos=("Órgão contratante", "nunique"),
                Valor_total=("Valor global (R$)", lambda s: pd.to_numeric(s, errors="coerce").sum()),
                Próximo_vencimento=("Fim vigência", "min")).reset_index().sort_values("Contratos", ascending=False)
            st.dataframe(suppliers, use_container_width=True, hide_index=True)
        else:
            st.info("Nenhum fornecedor encontrado com os filtros atuais.")
    with tabs[3]:
        st.write(f"Período pesquisado: {pub_from} a {pub_to}.")
        st.write("A busca rápida consulta publicações. A consulta de atualizações é opcional porque aumenta o tempo.")
        if errors:
            st.dataframe(pd.DataFrame({"Erro": errors}), use_container_width=True, hide_index=True)
        else:
            st.success("Nenhuma falha de requisição foi registrada.")
    metadata = st.session_state.get("radar_params", {})
    xlsx = make_excel(df, errors, metadata)
    st.download_button("📥 Baixar relatório completo em Excel", xlsx,
                       file_name=f"PNCP_Radar_BR_{TODAY:%Y%m%d}.xlsx",
                       mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                       use_container_width=True)

st.divider()
st.markdown("#### Como usar")
st.markdown("""
1. Comece com 90 dias de publicações e o estado desejado.
2. Confira as oportunidades e abra os registros no PNCP para validar objeto, vigência, aditivos e situação.
3. Baixe o Excel para guardar e compartilhar o levantamento.
4. Se precisar ampliar a cobertura, aumente o período e o limite de páginas em uma nova pesquisa.
""")
st.caption("Fonte: API pública do PNCP. Os resultados dependem da disponibilidade, paginação e qualidade dos registros publicados. A pesquisa rápida não representa uma varredura histórica integral.")
