# PNCP Radar BR — Protótipo PWA

Este pacote é um protótipo navegável da nova interface do PNCP Radar BR.

## O que já funciona neste protótipo
- Interface responsiva para celular.
- Instalação como PWA em navegadores compatíveis (após hospedagem HTTPS).
- Modos Claro, Black e Automático, com preferência salva.
- Duas áreas equilibradas: Licitações abertas e Contratos a vencer.
- Agenda mensal com datas demonstrativas.
- Favoritos e preferências da empresa salvos localmente.
- Cache de arquivos para reabrir a interface offline depois do primeiro acesso.

## Limitação importante
Os registros são demonstrativos e fictícios. Esta entrega ainda NÃO consulta a API do PNCP, não envia alertas e não sincroniza entre dispositivos. O service worker armazena a interface, não garante atualização offline de dados oficiais.

## Publicação
Hospede o conteúdo desta pasta em um serviço HTTPS que sirva arquivos estáticos (por exemplo, GitHub Pages). Para instalação no Android, abra o endereço no Chrome e use “Instalar app” ou “Adicionar à tela inicial”.

## Próxima etapa de engenharia
Conectar um backend seguro à API pública do PNCP, validar as rotas oficiais de detalhe dos contratos e avisos, persistir pesquisas em banco de dados e adicionar sincronização/retomada de tarefas. Não inserir credenciais privadas no frontend.
