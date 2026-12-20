# PNCP Radar BR — Inteligência nacional e prospecção de negócios

Aplicativo Streamlit que consulta dados públicos do Portal Nacional de Contratações Públicas (PNCP), identifica contratos/empenhos com vigência final na janela selecionada, classifica oportunidades e exporta relatórios Excel.

## Cobertura geográfica
A consulta é nacional: 26 estados e Distrito Federal. O aplicativo inicia com **RJ selecionado como território prioritário**, mas permite escolher qualquer combinação de UFs ou todas as 27 unidades federativas. Inclui registros de prefeituras, câmaras, governos estaduais, órgãos federais, autarquias, fundações, universidades, hospitais e demais entidades publicadoras no PNCP, desde que o registro contenha UF compatível.

## Recursos
- Consulta dos contratos por data de publicação e por data de atualização global;
- Varredura em janelas de sete dias;
- Deduplicação por número de controle PNCP;
- Filtro de vigência em janela configurável (padrão: próximos quatro meses);
- Filtro por UF (padrão: RJ; seleção múltipla; opção de todos os estados);
- Filtro de tipo de órgão e valor mínimo;
- Palavras-chave comerciais;
- Pontuação e prioridade por proximidade do vencimento, valor e aderência textual;
- Visões de oportunidades, órgãos compradores e fornecedores atuais;
- Excel com abas Oportunidades, Órgãos, Fornecedores, Qualidade da busca e Parâmetros.

## Instalação
Python 3.10+:
```bash
python -m venv .venv
# Windows: .venv\\Scripts\\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
streamlit run app.py
```

## Limites e qualidade dos dados
A aplicação usa os endpoints públicos `/v1/contratos` e `/v1/contratos/atualizacao`. A documentação oficial descreve a consulta de contratos por publicação e a consulta por data de atualização global. O aplicativo filtra localmente a data final de vigência e a UF.

A cobertura depende do período histórico escolhido, dos limites de paginação, da disponibilidade da API e da qualidade dos dados publicados pelos órgãos. A janela inicial está configurada desde 2021, o que pode produzir uma consulta longa. Se o limite de páginas for atingido, a aba Qualidade da busca registra a limitação. Para ampliar a cobertura, aumente o limite ou execute intervalos menores. Ausência de resultado não prova inexistência de contrato.

A UF usada é a informada na unidade/órgão do registro. Registros sem UF ou com cadastro territorial incorreto podem ficar fora do filtro. A classificação do tipo de órgão é heurística, baseada no nome e deve ser conferida. Vencimento não significa automaticamente nova licitação: pode haver prorrogação, aditivo ou encerramento do serviço.

## Fontes oficiais
- API de Consulta / Swagger: https://pncp.gov.br/api/consulta/swagger-ui/index.html
- Dados abertos do PNCP: https://www.gov.br/pncp/pt-br/acesso-a-informacao/copy_of_dados-abertos
- Manual de Integração: https://pncp.gov.br/manual/pt-br/latest/singlehtml/index.html

## Evolução recomendada
Hospedagem em nuvem, banco PostgreSQL, atualização diária incremental, alertas por e-mail/WhatsApp, cadastro dos segmentos da empresa, funil comercial e monitoramento de editais, atas e planos de contratação anual.
