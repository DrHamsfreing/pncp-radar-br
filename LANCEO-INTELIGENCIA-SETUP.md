# LANCEO Inteligência — ativação

A interface do Leitor Inteligente e a Edge Function estão preparadas. A análise real só ficará ativa depois de configurar a chave da OpenAI e publicar a função no projeto Supabase.

## Segurança
- A chave da OpenAI deve existir somente como segredo `OPENAI_API_KEY` no Supabase.
- Nunca coloque a chave no `index.html`, `app.js`, repositório GitHub ou navegador.
- A função exige sessão autenticada e valida a associação do usuário a uma empresa antes de enviar o PDF à IA.
- O PDF é enviado para análise pela API Responses com `store: false`; não é salvo automaticamente na Central de Documentos.
- Limite inicial do arquivo: 12 MB.

## Ativação no Supabase
1. No painel Supabase do projeto LANCEO, abra **Edge Functions → Secrets**.
2. Adicione `OPENAI_API_KEY` com uma chave válida da plataforma OpenAI.
3. Publique a função `analyze-edital` a partir deste repositório usando Supabase CLI:
   `supabase functions deploy analyze-edital --project-ref sultbnsngfqaaodurqlu`
4. Se necessário, configure `OPENAI_MODEL` como segredo opcional. O padrão é `gpt-4.1-mini`.

A chave OpenAI gera custos conforme o uso e deve ter limites de gastos configurados na plataforma do provedor.

## Validação antes de liberar
- Testar com edital público em PDF com texto e tabelas.
- Testar PDF escaneado e confirmar a qualidade de leitura.
- Conferir páginas citadas contra o documento original.
- Testar usuário sem vínculo empresarial e sessão expirada.
- Medir custo por análise e estabelecer limites por empresa.
- Validar anexos, retificações e documentos extensos.

A IA é assistiva. O usuário deve conferir o edital original, suas retificações e os esclarecimentos oficiais.
