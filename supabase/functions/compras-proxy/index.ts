import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "https://drhamsfreing.github.io",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Método não permitido." }, 405);

  try {
    const body = await request.json();
    const allowed = ["pagina", "tamanhoPagina", "dataPublicacaoPncpInicial", "dataPublicacaoPncpFinal", "codigoModalidade"];
    const params = new URLSearchParams();
    for (const key of allowed) {
      const value = body?.[key];
      if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
    }
    const page = Number(params.get("pagina") || 1);
    const size = Number(params.get("tamanhoPagina") || 50);
    const modality = Number(params.get("codigoModalidade"));
    if (!Number.isInteger(page) || page < 1 || page > 6) return json({ error: "Página inválida." }, 400);
    if (!Number.isInteger(size) || size < 1 || size > 50) return json({ error: "Tamanho de página inválido." }, 400);
    if (![3, 5, 6].includes(modality)) return json({ error: "Modalidade não permitida." }, 400);

    const upstream = new URL("https://dadosabertos.compras.gov.br/modulo-contratacoes/1_consultarContratacoes_PNCP_14133");
    upstream.search = params.toString();
    const response = await fetch(upstream, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(25000) });
    const raw = await response.text();
    if (!response.ok) return json({ error: "API oficial do Compras.gov.br respondeu HTTP " + response.status, upstreamStatus: response.status }, 502);
    let data;
    try { data = JSON.parse(raw); } catch { return json({ error: "A API oficial retornou uma resposta que não é JSON válido." }, 502); }
    return json({ data });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Falha ao consultar a API oficial." }, 502);
  }
});
