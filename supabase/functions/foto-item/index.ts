// Almoxarifado Gávea · fotos dos itens a partir da internet.
// Ações (POST JSON):
//   { acao: "buscar",   q: "descrição do item" }  -> { configurado, resultados:[{thumb,url,fonte,titulo}] }
//   { acao: "importar", url: "https://..." }       -> { id }  (arquivo gravado no bucket fotos-itens)
// Só administrador e conferente podem usar. A busca usa a Brave Search API
// (segredo BRAVE_API_KEY nas Edge Function Secrets do Supabase).
import { createClient } from "jsr:@supabase/supabase-js@2";

const BUCKET = "fotos-itens";
const MAX_BYTES = 5 * 1024 * 1024;
const TIPOS: Record<string, string> = { "image/jpeg": ".jpg", "image/jpg": ".jpg", "image/png": ".png", "image/webp": ".webp" };
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

function enderecoPermitido(raw: string): URL | null {
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const h = u.hostname.toLowerCase();
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || h.endsWith(".localhost")) return null;
  // bloqueia IPs internos escritos direto no endereço
  if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || h.includes(":") || h === "[::1]") return null;
  return u;
}

function driveId(u: URL): string {
  const h = u.hostname.toLowerCase();
  if (h !== "drive.google.com" && h !== "drive.usercontent.google.com" && h !== "docs.google.com") return "";
  const m = u.pathname.match(/\/file\/d\/([\w-]{20,})/);
  return m ? m[1] : (u.searchParams.get("id") || "");
}

const novoId = () => {
  const a = "abcdefghijklmnopqrstuvwxyz0123456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(20)), (x) => a[x % 36]).join("");
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "metodo" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const auth = req.headers.get("Authorization") || "";
  const comoUsuario = createClient(url, anon, { global: { headers: { Authorization: auth } } });
  const { data: perfil, error: ePerfil } = await comoUsuario.rpc("meu_perfil");
  if (ePerfil || !["admin", "conferente"].includes(String(perfil))) return json({ error: "sem_permissao" }, 403);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "corpo" }, 400); }

  if (body.acao === "buscar") {
    const chave = Deno.env.get("BRAVE_API_KEY");
    if (!chave) return json({ configurado: false, resultados: [] });
    const q = String(body.q || "").trim().slice(0, 200);
    if (!q) return json({ configurado: true, resultados: [] });
    const p = new URLSearchParams({ q, count: "12", safesearch: "strict", country: "BR", search_lang: "pt-br" });
    const r = await fetch("https://api.search.brave.com/res/v1/images/search?" + p, { headers: { "Accept": "application/json", "X-Subscription-Token": chave } });
    if (!r.ok) return json({ configurado: true, error: "busca_" + r.status, resultados: [] }, 502);
    const d = await r.json();
    const resultados = (d.results || []).map((x: any) => ({
      thumb: x.thumbnail?.src || "",
      url: x.properties?.url || x.thumbnail?.original || "",
      fonte: x.source || (x.url ? new URL(x.url).hostname : ""),
      pagina: x.url || "",
      titulo: x.title || "",
    })).filter((x: any) => x.thumb && x.url);
    return json({ configurado: true, resultados });
  }

  if (body.acao === "importar") {
    const alvo = enderecoPermitido(String(body.url || ""));
    if (!alvo) return json({ error: "endereco_invalido" }, 400);
    // link do Google Drive (ex.: fotos de respostas do Google Forms): usa a prévia reduzida do Drive
    const did = driveId(alvo);
    const tentativas = did
      ? [`https://drive.google.com/thumbnail?id=${did}&sz=w1400`, `https://drive.usercontent.google.com/download?id=${did}&export=download&confirm=t`]
      : [alvo.toString()];
    let r: Response | null = null, ultimo = "nao_baixou";
    for (const t of tentativas) {
      try {
        const x = await fetch(t, { redirect: "follow", signal: AbortSignal.timeout(15000), headers: { "User-Agent": "Mozilla/5.0 (AlmoxarifadoGavea)", "Accept": "image/*" } });
        const ct = (x.headers.get("content-type") || "").toLowerCase();
        if (x.ok && ct.startsWith("image/")) { r = x; break; }
        ultimo = x.ok ? (did && ct.includes("text/html") ? "sem_acesso" : "nao_e_imagem") : "nao_baixou_" + x.status;
      } catch { ultimo = "nao_baixou"; }
    }
    if (!r) return json({ error: ultimo }, ultimo === "sem_acesso" ? 403 : 502);
    const tipo = (r.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const ext = TIPOS[tipo];
    if (!ext) return json({ error: "nao_e_imagem" }, 415);
    const buf = new Uint8Array(await r.arrayBuffer());
    if (buf.byteLength > MAX_BYTES) return json({ error: "imagem_grande" }, 413);
    if (buf.byteLength < 2000) return json({ error: "imagem_pequena" }, 415);
    const id = novoId() + ext;
    const adm = createClient(url, service);
    const { error } = await adm.storage.from(BUCKET).upload(id, buf, { contentType: tipo === "image/jpg" ? "image/jpeg" : tipo, upsert: false });
    if (error) return json({ error: "gravar" }, 500);
    return json({ id });
  }

  return json({ error: "acao" }, 400);
});
