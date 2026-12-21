# PNCP Radar BR — reconstrução v20

Aplicação PWA de consulta à API pública do PNCP.

## Módulos
- Radar de contratações com recebimento de propostas aberto.
- Contratos com fim de vigência informado dentro da janela escolhida.
- Filtro por UF (RJ como padrão ou Brasil inteiro).
- Busca por palavras-chave nos resultados carregados.
- Agenda, favoritos e preferências locais da empresa.
- Tema preto com verde como padrão.

## Fonte e limites
A aplicação consulta `https://pncp.gov.br/api/consulta/v1`. Não usa registros fictícios.
A consulta de contratos combina publicação e atualização nos últimos 365 dias e filtra `dataVigenciaFim`. A API consultada não fornece nessa rota uma listagem universal de todos os contratos vigentes; portanto, contratos antigos sem atualização recente podem não aparecer. Confirmar sempre os dados e aditivos no PNCP.

## Publicação
Hospedado em GitHub Pages. Arquivos estáticos; não requer chave de API.
