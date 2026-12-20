# PNCP Radar BR — versão 2

Aplicativo Streamlit para pesquisar contratos públicos no PNCP e organizar oportunidades por UF, vigência, órgão, fornecedor, valor e palavras-chave.

## Melhorias desta versão
- Corrige a referência indefinida à variável `local` na normalização dos contratos.
- Reduz o padrão inicial do histórico para 90 dias, em vez de iniciar em 2021.
- Consulta atualizações somente quando o usuário ativa essa opção.
- Mantém paginação configurável e cache de cada período por uma hora.
- Mostra progresso e erros de consulta.
- Gera Excel com oportunidades, órgãos, fornecedores, qualidade e parâmetros.

## Publicação
No GitHub, substitua o arquivo `app.py` e `requirements.txt` pelos desta versão. O Streamlit Community Cloud detectará o commit e reconstruirá o aplicativo.

## Limitações
A API pública do PNCP é consultada por data de publicação/atualização; a vigência é filtrada localmente. A cobertura depende dos dados, limites de paginação e disponibilidade da API. O cache e os resultados em sessão não equivalem a banco de dados permanente. Não feche a página durante uma primeira consulta. Baixe o Excel ao terminar para guardar o relatório.
