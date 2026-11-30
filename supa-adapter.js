/* Almoxarifado Gávea · ponte entre o programa e o Supabase.
   O programa foi feito para o Claude (window.claude.use("db"), "user", "assets"...).
   Este arquivo oferece as mesmas funções, só que gravando no Supabase,
   para o programa rodar igual num site próprio (Netlify) e no app do Windows. */
(function () {
  "use strict";
  const CFG = window.APP_CONFIG || {};
  const configurado = CFG.SUPABASE_URL && !/COLE_AQUI/.test(CFG.SUPABASE_URL) && CFG.SUPABASE_ANON_KEY && !/COLE_AQUI/.test(CFG.SUPABASE_ANON_KEY);
  if (!configurado) {
    document.addEventListener("DOMContentLoaded", () => telaAviso("Falta configurar o site", "Abra o arquivo <b>config.js</b> e cole a Project URL e a chave pública do Supabase. Veja o guia de instalação."));
    return;
  }
  const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
  window.__sb = sb;
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const errOf = (e) => { const x = new Error((e && e.message) || "erro"); x.code = (e && (e.code || e.message)) || "erro"; return x; };

  /* ------------------------------------------------------------ login */
  let session = null;
  const pronto = new Promise((resolve) => {
    sb.auth.getSession().then(({ data }) => {
      if (data.session) { session = data.session; resolve(session); }
      else telaLogin((s) => { session = s; resolve(s); });
    });
  });
  sb.auth.onAuthStateChange((ev, s) => {
    if (ev === "SIGNED_OUT") location.reload();
    if (s) session = s;
    if (ev === "PASSWORD_RECOVERY") telaNovaSenha();
  });

  function css() {
    if (document.getElementById("loginCss")) return;
    const st = document.createElement("style"); st.id = "loginCss";
    st.textContent = `.lg{position:fixed;inset:0;z-index:50;background:var(--bg,#f3f5f4);display:flex;align-items:center;justify-content:center;padding:16px;overflow:auto}
.lg .card{background:var(--surface,#fff);border:1px solid var(--line,#d3dbd8);border-radius:10px;max-width:400px;width:100%;padding:22px;display:grid;gap:12px}
.lg .hd{background:var(--navy,#1d3a5a);color:var(--navy-fg,#fff);margin:-22px -22px 4px;padding:16px 22px;border-radius:10px 10px 0 0;font-family:var(--display,sans-serif);font-size:22px;letter-spacing:.08em;text-transform:uppercase}
.lg .hd small{display:block;font-family:var(--body,sans-serif);font-size:11px;letter-spacing:.12em;opacity:.7;text-transform:uppercase}
.lg label{display:grid;gap:4px;font-size:12px;color:var(--muted,#5b6a72);text-transform:uppercase;letter-spacing:.06em}
.lg input{font:inherit;font-size:15px;padding:9px 10px;border:1px solid var(--line,#d3dbd8);border-radius:6px;background:var(--surface,#fff);color:var(--fg,#16232e)}
.lg .msg{font-size:14px;min-height:1em}.lg .msg.err{color:var(--crit,#b3261e)}.lg .msg.ok{color:var(--ok,#2f6b34)}
.lg .cred{font-size:12px;color:var(--muted,#5b6a72);text-align:center;border-top:1px solid var(--line,#d3dbd8);padding-top:10px;margin-top:4px}
.lg .lnk{background:none;border:0;color:var(--muted,#5b6a72);text-decoration:underline;cursor:pointer;padding:0;font:inherit;font-size:13px;justify-self:start}
.sairBtn{background:transparent;border:1px solid rgba(255,255,255,.3);color:inherit;border-radius:6px;padding:5px 10px;font:inherit;font-size:12px;cursor:pointer}`;
    document.head.append(st);
  }
  function telaAviso(t, html) { css(); const d = document.createElement("div"); d.className = "lg"; d.innerHTML = `<div class="card"><div class="hd">Almoxarifado Gávea<small>${t}</small></div><p style="margin:0">${html}</p></div>`; document.body.append(d); }

  function telaLogin(ok) {
    css();
    const d = document.createElement("div"); d.className = "lg"; d.id = "lgBox";
    let modo = "entrar";
    const draw = () => {
      d.innerHTML = `<form class="card" id="lgForm" autocomplete="on">
        <div class="hd">Almoxarifado Gávea<small>${modo === "entrar" ? "Entrar" : modo === "criar" ? "Criar conta" : "Recuperar senha"}</small></div>
        ${modo === "criar" ? '<label>Nome completo<input id="lgNome" required autocomplete="name"></label>' : ""}
        <label>E-mail<input id="lgEmail" type="email" required autocomplete="username"></label>
        ${modo !== "esqueci" ? `<label>Senha<input id="lgSenha" type="password" required minlength="6" autocomplete="${modo === "criar" ? "new-password" : "current-password"}"></label>` : ""}
        <div class="msg" id="lgMsg"></div>
        <button class="primary big" type="submit">${modo === "entrar" ? "Entrar" : modo === "criar" ? "Criar minha conta" : "Enviar link por e-mail"}</button>
        ${modo === "entrar" ? '<button type="button" class="lnk" data-m="criar">Primeiro acesso? Criar conta</button><button type="button" class="lnk" data-m="esqueci">Esqueci a senha</button>' : '<button type="button" class="lnk" data-m="entrar">Voltar para entrar</button>'}
      <div class="cred">Desenvolvido por Arthur Lopes</div>
      </form>`;
      d.querySelector("input").focus();
    };
    d.addEventListener("click", (e) => { const m = e.target.dataset && e.target.dataset.m; if (m) { modo = m; draw(); } });
    d.addEventListener("submit", async (e) => {
      e.preventDefault();
      const msg = d.querySelector("#lgMsg"), btn = d.querySelector("button[type=submit]");
      const email = d.querySelector("#lgEmail").value.trim(), senha = (d.querySelector("#lgSenha") || {}).value;
      msg.className = "msg"; msg.textContent = "Aguarde…"; btn.disabled = true;
      try {
        if (modo === "entrar") {
          const { data, error } = await sb.auth.signInWithPassword({ email, password: senha });
          if (error) throw error; d.remove(); ok(data.session);
        } else if (modo === "criar") {
          const nome = d.querySelector("#lgNome").value.trim();
          const { data, error } = await sb.auth.signUp({ email, password: senha, options: { data: { name: nome } } });
          if (error) throw error;
          if (data.session) { d.remove(); ok(data.session); }
          else { msg.className = "msg ok"; msg.textContent = "Conta criada. Confirme pelo link enviado ao seu e-mail e depois entre."; modo = "entrar"; setTimeout(draw, 3500); }
        } else {
          const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
          if (error) throw error; msg.className = "msg ok"; msg.textContent = "Se o e-mail estiver cadastrado, chega um link para criar nova senha.";
        }
      } catch (er) {
        msg.className = "msg err";
        const m = String(er.message || er);
        msg.textContent = /Invalid login/i.test(m) ? "E-mail ou senha incorretos." : /already registered/i.test(m) ? "Este e-mail já tem conta. Use Entrar." : /rate limit/i.test(m) ? "Muitas tentativas. Espere alguns minutos." : /Email not confirmed/i.test(m) ? "Confirme seu e-mail pelo link recebido antes de entrar." : "Não foi possível: " + m;
      } finally { btn.disabled = false; }
    });
    draw(); document.body.append(d);
  }
  function telaNovaSenha() {
    css(); const d = document.createElement("div"); d.className = "lg";
    d.innerHTML = `<form class="card"><div class="hd">Almoxarifado Gávea<small>Nova senha</small></div><label>Nova senha<input id="nsSenha" type="password" minlength="6" required autocomplete="new-password"></label><div class="msg" id="nsMsg"></div><button class="primary big">Salvar senha</button></form>`;
    d.addEventListener("submit", async (e) => { e.preventDefault(); const { error } = await sb.auth.updateUser({ password: d.querySelector("#nsSenha").value }); const m = d.querySelector("#nsMsg"); if (error) { m.className = "msg err"; m.textContent = error.message; } else { d.remove(); } });
    document.body.append(d);
  }

  /* ------------------------------------------------------------ banco (estilo Firestore) */
  const cache = new Map();      // col -> Map(id -> data)
  const loaded = new Map();     // col -> Promise
  const colSubs = new Map();    // col -> Set({cb, err})
  const docSubs = new Map();    // "col|id" -> Set({cb, err})
  const split = (path) => { const p = String(path).split("/"); return { col: p.slice(0, -1).join("/"), id: p[p.length - 1] }; };
  const newId = () => { const a = "abcdefghijklmnopqrstuvwxyz0123456789"; const r = crypto.getRandomValues(new Uint8Array(20)); return Array.from(r, (x) => a[x % 36]).join(""); };
  const colSnap = (col) => ({ docs: [...(cache.get(col) || new Map()).entries()].map(([id, d]) => ({ id, data: () => JSON.parse(JSON.stringify(d)) })) });
  const docSnap = (col, id) => { const d = (cache.get(col) || new Map()).get(id); return { id, exists: d !== undefined, data: () => (d === undefined ? undefined : JSON.parse(JSON.stringify(d))) }; };

  function emit(col, id) {
    (colSubs.get(col) || []).forEach((s) => { try { s.cb(colSnap(col)); } catch (e) { console.warn(e); } });
    for (const [k, set] of docSubs) { const [c, i] = k.split("|"); if (c === col && (!id || i === id)) set.forEach((s) => { try { s.cb(docSnap(c, i)); } catch (e) { console.warn(e); } }); }
  }
  let ultimoPerfil;
  function aplicar(col, id, data) {
    // quando o MEU perfil muda (acesso liberado, trocado ou removido), as outras listas
    // foram lidas com a permissão antiga: recarrega tudo com a permissão nova.
    if (col === "perfis" && session && session.user && id === session.user.id) {
      const novo = data ? data.perfil : null;
      if (novo !== ultimoPerfil) { ultimoPerfil = novo; setTimeout(() => { for (const c of [...loaded.keys()]) if (c !== "perfis") carregar(c, true).catch(() => {}); }, 300); }
    }
    if (!cache.has(col)) return; if (data === null) cache.get(col).delete(id); else cache.get(col).set(id, data); emit(col, id);
  }

  async function carregar(col, force) {
    if (loaded.has(col) && !force) return loaded.get(col);
    const p = (async () => {
      const m = new Map(); let from = 0; const step = 1000;
      for (;;) {
        const { data, error } = await sb.from("docs").select("id,data").eq("col", col).range(from, from + step - 1);
        if (error) throw errOf(error);
        data.forEach((r) => m.set(r.id, r.data));
        if (data.length < step) break; from += step;
      }
      cache.set(col, m); emit(col);
    })();
    loaded.set(col, p);
    p.catch(() => loaded.delete(col));
    return p;
  }

  let canal = null, primeiraVez = true;
  function tempoReal() {
    if (canal) return;
    canal = sb.channel("docs-ao-vivo")
      .on("postgres_changes", { event: "*", schema: "public", table: "docs" }, (pl) => {
        if (pl.eventType === "DELETE") { const o = pl.old || {}; if (o.col) aplicar(o.col, o.id, null); }
        else { const n = pl.new || {}; if (n.col) aplicar(n.col, n.id, n.data); }
      })
      .subscribe((st) => {
        if (st === "SUBSCRIBED") { if (!primeiraVez) for (const c of [...loaded.keys()]) carregar(c, true).catch(() => {}); primeiraVez = false; }
      });
    // ao voltar para a janela depois de muito tempo, recarrega (garante que nada se perdeu)
    let oculto = 0;
    document.addEventListener("visibilitychange", () => { if (document.hidden) oculto = Date.now(); else if (oculto && Date.now() - oculto > 120000) for (const c of [...loaded.keys()]) carregar(c, true).catch(() => {}); });
  }

  const db = {
    collection(col) {
      return {
        doc() { return { id: newId() }; },
        onSnapshot(cb, err) {
          const s = { cb, err }; if (!colSubs.has(col)) colSubs.set(col, new Set()); colSubs.get(col).add(s);
          tempoReal();
          if (cache.has(col)) cb(colSnap(col)); carregar(col).catch((e) => err && err(e));
          return () => colSubs.get(col).delete(s);
        },
      };
    },
    doc(path) {
      const { col, id } = split(path);
      return {
        id,
        async set(data) {
          const { data: r, error } = await sb.from("docs").upsert({ col, id, data }, { onConflict: "col,id" }).select("data").maybeSingle();
          if (error) throw errOf(error); aplicar(col, id, r ? r.data : data);
        },
        async update(data) {
          const { data: r, error } = await sb.rpc("doc_update", { p_col: col, p_id: id, p_data: data });
          if (error) throw errOf(error); aplicar(col, id, r && r.data);
        },
        async delete() {
          const { error } = await sb.from("docs").delete().eq("col", col).eq("id", id);
          if (error) throw errOf(error); aplicar(col, id, null);
        },
        async get() {
          const { data, error } = await sb.from("docs").select("data").eq("col", col).eq("id", id).maybeSingle();
          if (error) throw errOf(error); return { id, exists: !!data, data: () => (data ? data.data : undefined) };
        },
        onSnapshot(cb, err) {
          const k = col + "|" + id, s = { cb, err }; if (!docSubs.has(k)) docSubs.set(k, new Set()); docSubs.get(k).add(s);
          tempoReal();
          if (cache.has(col)) cb(docSnap(col, id)); carregar(col).catch((e) => err && err(e));
          return () => docSubs.get(k).delete(s);
        },
      };
    },
  };

  /* ------------------------------------------------------------ usuário */
  let meCache = null;
  const user = {
    async me() {
      if (meCache) return meCache;
      const u = session.user;
      const [{ data: nm }, { data: dono }] = await Promise.all([sb.from("usuarios").select("nome").eq("id", u.id).maybeSingle(), sb.rpc("sou_dono")]);
      meCache = { id: u.id, name: (nm && nm.nome) || (u.user_metadata && u.user_metadata.name) || u.email, email: u.email, isOwner: !!dono };
      return meCache;
    },
    async profiles(ids) {
      const ok = (ids || []).filter((x) => UUID.test(x)); const out = {};
      if (ok.length) { const { data } = await sb.rpc("nomes", { p_ids: ok }); (data || []).forEach((r) => { out[r.id] = { name: r.nome }; }); }
      return out;
    },
    async search(q) {
      const { data, error } = await sb.rpc("buscar_usuarios", { p_q: q || "" });
      if (error) throw errOf(error);
      return (data || []).map((r) => ({ id: r.id, name: r.nome + (r.email ? " · " + r.email : "") }));
    },
    async can() { return true; },
  };

  /* ------------------------------------------------------------ arquivos (foto/assinatura de pessoas) */
  const urls = new Map(), pedindo = new Set();
  let tRefresh = null;
  function pedirUrls(ids) {
    const falta = ids.filter((i) => i && !urls.has(i) && !pedindo.has(i)); if (!falta.length) return;
    falta.forEach((i) => pedindo.add(i));
    sb.storage.from("arquivos").createSignedUrls(falta, 60 * 60 * 12).then(({ data }) => {
      (data || []).forEach((r) => { if (r.signedUrl) urls.set(r.path, r.signedUrl); });
      falta.forEach((i) => pedindo.delete(i));
      clearTimeout(tRefresh); tRefresh = setTimeout(() => { if (typeof window.refresh === "function") window.refresh(); }, 30);
    }).catch(() => falta.forEach((i) => pedindo.delete(i)));
  }
  window.__assetUrl = (id) => { if (!id) return ""; if (urls.has(id)) return urls.get(id); pedirUrls([id]); return ""; };
  // pré-carrega as fotos quando o cadastro de pessoas chega
  const preCarregar = () => { const m = cache.get("pessoasDados"); if (m) pedirUrls([...m.values()].flatMap((d) => [d.fotoId, d.assinaturaId]).filter(Boolean)); };
  if (!colSubs.has("pessoasDados")) colSubs.set("pessoasDados", new Set());
  colSubs.get("pessoasDados").add({ cb: preCarregar });

  const assets = {
    async upload(blob, opt) {
      const nome = (opt && opt.filename) || "arquivo"; const ext = (nome.match(/\.[a-z0-9]+$/i) || [""])[0];
      const id = newId() + ext;
      const { error } = await sb.storage.from("arquivos").upload(id, blob, { contentType: blob.type || undefined, upsert: false });
      if (error) throw errOf(error);
      const { data } = await sb.storage.from("arquivos").createSignedUrl(id, 60 * 60 * 12); if (data) urls.set(id, data.signedUrl);
      return { id };
    },
    async delete(id) { const { error } = await sb.storage.from("arquivos").remove([id]); if (error) throw errOf(error); urls.delete(id); },
    // fotos dos itens do estoque: bucket próprio, visível para todo o time
    async uploadItemFoto(blob) {
      const id = newId() + ".jpg";
      const { error } = await sb.storage.from(BK_ITENS).upload(id, blob, { contentType: blob.type || "image/jpeg", upsert: false });
      if (error) throw errOf(error);
      const { data } = await sb.storage.from(BK_ITENS).createSignedUrl(id, 60 * 60 * 12); if (data) urlsItens.set(id, data.signedUrl);
      return { id };
    },
    async deleteItemFoto(id) { const { error } = await sb.storage.from(BK_ITENS).remove([id]); if (error) throw errOf(error); urlsItens.delete(id); },
  };

  /* ------------------------------------------------------------ fotos dos itens */
  const BK_ITENS = "fotos-itens";
  const urlsItens = new Map(), pedindoItens = new Set();
  let tRefreshItens = null;
  function pedirUrlsItens(ids) {
    const falta = ids.filter((i) => i && !urlsItens.has(i) && !pedindoItens.has(i)); if (!falta.length) return;
    falta.forEach((i) => pedindoItens.add(i));
    sb.storage.from(BK_ITENS).createSignedUrls(falta, 60 * 60 * 12).then(({ data }) => {
      (data || []).forEach((r) => { if (r.signedUrl) urlsItens.set(r.path, r.signedUrl); });
      falta.forEach((i) => pedindoItens.delete(i));
      clearTimeout(tRefreshItens); tRefreshItens = setTimeout(() => { if (typeof window.refresh === "function") window.refresh(); }, 30);
    }).catch(() => falta.forEach((i) => pedindoItens.delete(i)));
  }
  window.__itemFotoUrl = (id) => { if (!id) return ""; if (urlsItens.has(id)) return urlsItens.get(id); pedirUrlsItens([id]); return ""; };
  const preCarregarItens = () => { const m = cache.get("itens"); if (m) pedirUrlsItens([...m.values()].map((d) => d && d.fotoId).filter(Boolean)); };
  if (!colSubs.has("itens")) colSubs.set("itens", new Set());
  colSubs.get("itens").add({ cb: preCarregarItens });

  /* ------------------------------------------------------------ downloads */
  const downloads = {
    async save({ filename, data }) {
      const b = data instanceof Blob ? data : new Blob([data]);
      const u = URL.createObjectURL(b); const a = document.createElement("a"); a.href = u; a.download = filename || "arquivo";
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
    },
  };

  /* ------------------------------------------------------------ leitura com Claude (opcional) */
  const b64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(blob); });
  async function claudeLigado() {
    try { const { data, error } = await sb.functions.invoke("claude", { body: { ping: true } }); return !error && data && data.enabled; } catch (e) { return false; }
  }
  const sample = {
    async limits() { return { images: true }; },
    async json(prompt, opt) {
      opt = opt || {};
      const images = []; for (const b of opt.images || []) images.push({ type: b.type || "image/jpeg", data: await b64(b) });
      const { data, error } = await sb.functions.invoke("claude", { body: { prompt, images, tier: opt.modelTier || "default" } });
      if (error) { const x = new Error("api"); x.code = "api_error"; throw x; }
      if (data && data.error) { const x = new Error(data.error); x.code = data.error; throw x; }
      return data.json;
    },
  };

  /* ------------------------------------------------------------ botão Sair */
  function botaoSair() {
    css();
    const w = document.querySelector("header.top .wrap"); if (!w || document.getElementById("sairBtn")) return;
    const b = document.createElement("button"); b.id = "sairBtn"; b.className = "sairBtn"; b.type = "button"; b.textContent = "Sair";
    b.title = session && session.user ? session.user.email : "";
    b.addEventListener("click", () => sb.auth.signOut());
    const who = document.getElementById("who"); who ? who.after(b) : w.append(b);
  }

  /* ------------------------------------------------------------ window.claude.use(...) */
  window.claude = {
    async use(nome) {
      await pronto;
      if (nome === "db") { botaoSair(); return db; }
      if (nome === "user") return user;
      if (nome === "assets") return assets;
      if (nome === "downloads") return downloads;
      if (nome === "sample") return (await claudeLigado()) ? sample : null;
      throw Object.assign(new Error("indisponível"), { code: "not_available" });
    },
  };
})();
