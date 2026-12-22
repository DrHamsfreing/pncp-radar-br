import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://drhamsfreing.github.io",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function getPublishableKey(request: Request) {
  const direct = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (direct) return direct;
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}");
    return keys.default || Object.values(keys)[0] || request.headers.get("apikey");
  } catch {
    return request.headers.get("apikey");
  }
}

serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Método não permitido." }, 405);

  try {
    const authHeader = request.headers.get("Authorization") || "";
    if (!authHeader.startsWith("Bearer ")) return json({ error: "Entre na LANCEO para usar a análise." }, 401);
    const token = authHeader.slice(7);
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const publishableKey = getPublishableKey(request);
    const openAiKey = Deno.env.get("OPENAI_API_KEY");
    if (!supabaseUrl || !publishableKey) return json({ error: "Configuração de autenticação do Supabase incompleta." }, 500);
    if (!openAiKey) return json({ error: "O serviço de IA ainda não foi ativado. Falta configurar a chave de IA nos segredos do Supabase." }, 503);

    const userResponse = await fetch(supabaseUrl + "/auth/v1/user", {
      headers: { apikey: publishableKey, Authorization: "Bearer " + token },
    });
    if (!userResponse.ok) return json({ error: "Sessão inválida ou expirada. Entre novamente." }, 401);
    const user = await userResponse.json();

    const membershipResponse = await fetch(
      supabaseUrl + "/rest/v1/company_members?select=company_id&user_id=eq." + encodeURIComponent(user.id) + "&limit=1",
      { headers: { apikey: publishableKey, Authorization: "Bearer " + token } },
    );
    if (!membershipResponse.ok) return json({ error: "Não foi possível validar o acesso à empresa." }, 403);
    const memberships = await membershipResponse.json();
    if (!Array.isArray(memberships) || memberships.length === 0) return json({ error: "Seu usuário não possui empresa autorizada." }, 403);

    const body = await request.json();
    const filename = String(body.filename || "edital.pdf").slice(0, 180);
    const fileUrl = String(body.fileUrl || "");
    const companyId = String(body.companyId || "");
    const question = String(body.question || "").slice(0, 1200);
    const membershipsResponse = await fetch(
      supabaseUrl + "/rest/v1/company_members?select=company_id,role&user_id=eq." + encodeURIComponent(user.id) + "&company_id=eq." + encodeURIComponent(companyId) + "&limit=1",
      { headers: { apikey: publishableKey, Authorization: "Bearer " + token } },
    );
    if (!membershipsResponse.ok) return json({ error: "Não foi possível validar o vínculo com a empresa." }, 403);
    const companyMemberships = await membershipsResponse.json();
    if (!Array.isArray(companyMemberships) || !companyMemberships.some((m: any) => ["owner", "admin"].includes(m.role))) {
      return json({ error: "Somente proprietários e administradores podem analisar editais nesta versão." }, 403);
    }
    let parsedFileUrl: URL;
    try { parsedFileUrl = new URL(fileUrl); } catch { return json({ error: "Arquivo temporário inválido." }, 400); }
    const expectedPrefix = "/storage/v1/object/sign/lanceo-documents/" + companyId + "/ai-analysis/";
    if (parsedFileUrl.origin !== new URL(supabaseUrl).origin || !parsedFileUrl.pathname.startsWith(expectedPrefix) || !filename.toLowerCase().endsWith(".pdf")) {
      return json({ error: "O arquivo não pertence à área privada desta empresa ou não é um PDF." }, 400);
    }

    const prompt = `Você é o LANCEO INTELIGÊNCIA, assistente especializado em explicar editais de licitações públicas brasileiras para empresários, inclusive iniciantes. Leia o edital e seus anexos com atenção e escreva em português brasileiro claro, sem juridiquês desnecessário.

Organize a resposta nestas seções:
1. RESUMO EM LINGUAGEM SIMPLES — o que o órgão quer contratar e como será a disputa.
2. O QUE SERÁ FORNECIDO — itens, lotes, quantidades, locais e valores, se constarem.
3. QUEM PODE PARTICIPAR — condições, restrições, tratamento ME/EPP e qualificações.
4. DOCUMENTOS EXIGIDOS — habilitação jurídica, fiscal, trabalhista, econômico-financeira e técnica.
5. PRAZOS E DATAS — sessão, envio de proposta, esclarecimentos, impugnação e execução.
6. COMO PARTICIPAR — sequência prática de preparação.
7. PONTOS DE ATENÇÃO E RISCOS — multas, garantias, amostras, visitas, obrigações, critérios de julgamento e causas de desclassificação.
8. CHECKLIST — lista objetiva do que a empresa precisa conferir.

REGRAS OBRIGATÓRIAS:
- Não invente informações nem complete lacunas com suposições.
- Para cada exigência, prazo ou risco importante, indique a página do PDF como [p. X]. Se não conseguir localizar a página, escreva "página não identificada".
- Diferencie claramente o que está expresso no edital, o que é interpretação e o que precisa ser confirmado.
- Se houver divergência entre edital e anexo, destaque a divergência.
- Não afirme que a empresa está habilitada sem conhecer e conferir todos os documentos e condições.
- Se o arquivo estiver ilegível, incompleto ou sem anexos citados, informe isso logo no início.
- Termine com um aviso para conferir a versão vigente, retificações e esclarecimentos no portal oficial.

Pergunta adicional do usuário: ${question || "Nenhuma. Faça a análise completa."}`;

    const aiResponse = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: "Bearer " + openAiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: Deno.env.get("OPENAI_MODEL") || "gpt-4.1-mini",
        store: false,
        input: [{
          role: "user",
          content: [
            { type: "input_file", filename, file_url: fileUrl, detail: "high" },
            { type: "input_text", text: prompt },
          ],
        }],
      }),
    });
    const aiData = await aiResponse.json();
    if (!aiResponse.ok) {
      const message = aiData?.error?.message || "A análise não pôde ser concluída pelo serviço de IA.";
      return json({ error: message.slice(0, 500) }, 502);
    }
    const analysis = aiData.output_text || (aiData.output || [])
      .flatMap((item: any) => item.content || [])
      .filter((item: any) => item.type === "output_text")
      .map((item: any) => item.text)
      .join("\n");
    if (!analysis) return json({ error: "A IA não retornou uma análise legível. Tente novamente." }, 502);
    return json({ analysis, model: Deno.env.get("OPENAI_MODEL") || "gpt-4.1-mini" });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Erro inesperado ao analisar o edital." }, 500);
  }
});
