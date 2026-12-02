// Almoxarifado Gávea · entrada de material por link do Google Sheets ou do Google Drive.
// POST { url } -> { nome, tipo: "csv"|"xlsx"|"xls"|"xml"|"html", texto? , b64? }
// A planilha/arquivo precisa estar compartilhado como "Qualquer pessoa com o link (leitor)".
// Só administrador e conferente podem usar.
import { createClient } from "jsr:@supabase/supabase-js@2";

const MAX_BYTES = 10 * 1024 * 1024;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

function lerLink(raw: string) {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  const h = u.hostname.toLowerCase();
  const rk = u.searchParams.get("resourcekey") || "";
  if (h === "docs.google.com") {
    const m = u.pathname.match(/\/spreadsheets\/d\/([\w-]{20,})/);
    if (!m) return { erro: "link_nao_suportado" };
    const gid = (u.hash.match(/gid=(\d+)/) || [])[1] || u.searchParams.get("gid") || "0";
    return { tipo: "sheet", id: m[1], gid, rk };
  }
  if (h === "drive.google.com" || h === "drive.usercontent.google.com") {
    if (/\/folders\//.test(u.pathname)) return { erro: "pasta" };
    const m = u.pathname.match(/\/file\/d\/([\w-]{20,})/);
    const id = m ? m[1] : u.searchParams.get("id");
    if (!id) return { erro: "link_nao_suportado" };
    return { tipo: "drive", id, rk };
  }
  return { erro: "link_nao_suportado" };
}

function nomeDoCabecalho(cd: string | null): string {
  if (!cd) return "";
  const m = cd.match(/filename\*=UTF-8''([^;]+)/i);
  if (m) { try { return decodeURIComponent(m[1]); } catch { return m[1]; } }
  const n = cd.match(/filename="?([^";]+)"?/i);
  return n ? n[1] : "";
}

function b64(buf: Uint8Array) {
  let s = "";
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "metodo" }, 405);

  const comoUsuario = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") || "" } } });
  const { data: perfil, error: ePerfil } = await comoUsuario.rpc("meu_perfil");
  if (ePerfil || !["admin", "conferente"].includes(String(perfil))) return json({ error: "sem_permissao" }, 403);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "corpo" }, 400); }
  const link = lerLink(String(body.url || ""));
  if (!link) return json({ error: "link_invalido" }, 400);
  if ("erro" in link) return json({ error: link.erro }, 400);

  const destino = link.tipo === "sheet"
    ? `https://docs.google.com/spreadsheets/d/${link.id}/export?format=csv&gid=${link.gid}` + (link.rk ? `&resourcekey=${encodeURIComponent(link.rk)}` : "")
    : `https://drive.usercontent.google.com/download?id=${link.id}&export=download&confirm=t` + (link.rk ? `&resourcekey=${encodeURIComponent(link.rk)}` : "");

  let r: Response;
  try { r = await fetch(destino, { redirect: "follow", signal: AbortSignal.timeout(20000), headers: { "User-Agent": "Mozilla/5.0 (AlmoxarifadoGavea)" } }); }
  catch { return json({ error: "nao_baixou" }, 502); }
  const tipoHttp = (r.headers.get("content-type") || "").toLowerCase();
  // página de login / aviso do Google = arquivo não compartilhado
  if (r.status === 401 || r.status === 403 || r.status === 404 || (tipoHttp.includes("text/html") && link.tipo === "sheet")) return json({ error: "sem_acesso" }, 403);
  if (!r.ok) return json({ error: "nao_baixou_" + r.status }, 502);
  const buf = new Uint8Array(await r.arrayBuffer());
  if (buf.byteLength > MAX_BYTES) return json({ error: "arquivo_grande" }, 413);

  if (link.tipo === "sheet") {
    return json({ nome: "Google Sheets.csv", tipo: "csv", texto: new TextDecoder().decode(buf) });
  }
  let nome = nomeDoCabecalho(r.headers.get("content-disposition")) || "arquivo";
  const ext = (nome.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || "";
  const texto = tipoHttp.includes("text/html") ? new TextDecoder().decode(buf.subarray(0, 4000)) : "";
  if (texto && /accounts\.google\.com|ServiceLogin|Sign in|Fazer login/i.test(texto)) return json({ error: "sem_acesso" }, 403);
  const tipo = ["csv", "xlsx", "xls", "xml", "html", "htm"].includes(ext) ? (ext === "htm" ? "html" : ext)
    : tipoHttp.includes("spreadsheetml") ? "xlsx" : tipoHttp.includes("csv") ? "csv" : tipoHttp.includes("xml") ? "xml" : "";
  if (!tipo) return json({ error: "tipo_nao_suportado", nome }, 415);
  if (!/\.[a-z0-9]+$/i.test(nome)) nome += "." + tipo;
  if (tipo === "csv" || tipo === "xml" || tipo === "html") return json({ nome, tipo, texto: new TextDecoder().decode(buf) });
  return json({ nome, tipo, b64: b64(buf) });
});
