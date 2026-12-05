/* Sincronizacao definitiva com Google Apps Script */
(function(){
  function normDate(val) {
    if (!val) return "";
    let s = String(val).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) {
      const [dd, mm, yy] = s.split("/");
      return `${yy}-${mm}-${dd}`;
    }
    const d = new Date(s);
    if (!isNaN(d.getTime())) {
      const yy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      const dd = String(d.getDate()).padStart(2, "0");
      return `${yy}-${mm}-${dd}`;
    }
    return s;
  }

  const _origFetch = window.fetch;
  window.fetch = async function(url, opts) {
    if (typeof url === "string" && url.includes("script.google")) {
      if (opts && opts.method === "POST" && opts.body) {
        try {
          const parsed = JSON.parse(opts.body);
          const raw = parsed.payload || parsed.item || parsed.record || parsed.booking || parsed.data || parsed;
          const obj = (raw && typeof raw === "object") ? raw : { id: String(raw || "") };
          const act = parsed.action || "create";
          const finalAction = (act === "save") ? "create" : (act === "delete" ? "delete" : act);
          const cleanBody = {
            action: finalAction,
            id: String(obj.id || parsed.id || ""),
            data: {
              id: String(obj.id || parsed.id || ""),
              data: normDate(obj.data),
              nome: String(obj.nome || ""),
              celular: String(obj.celular || ""),
              email: String(obj.email || ""),
              valorTotal: Number(obj.valorTotal || 0),
              valorInicial: Number(obj.valorInicial || 0),
              valorRestante: Number(obj.valorRestante ?? Math.max(0, Number(obj.valorTotal || 0) - Number(obj.valorInicial || 0))),
              status: (Number(obj.valorRestante ?? Math.max(0, Number(obj.valorTotal || 0) - Number(obj.valorInicial || 0))) <= 0 ? "Quitado" : "Sinal pago")
            }
          };
          if (act === "save") {
            const tryUpdate = await _origFetch(url, { ...opts, body: JSON.stringify({ ...cleanBody, action: "update" }) });
            const cloneRes = await tryUpdate.clone().json().catch(() => ({}));
            if (cloneRes && cloneRes.success) return tryUpdate;
          }
          opts = { ...opts, body: JSON.stringify(cleanBody) };
        } catch(e) {}
        return _origFetch.call(this, url, opts);
      }

      const res = await _origFetch.call(this, url, opts);
      try {
        const json = await res.clone().json();
        const list = Array.isArray(json.data) ? json.data : (Array.isArray(json.rows) ? json.rows : []);
        const normalized = list.map(b => ({
          ...b,
          id: String(b.id || b.ID || ""),
          data: normDate(b.data || b.Data),
          nome: String(b.nome || b.Nome || ""),
          celular: String(b.celular || b.Celular || ""),
          email: String(b.email || b.Email || ""),
          valorTotal: Number(b.valorTotal ?? b.ValorTotal ?? 0),
          valorInicial: Number(b.valorInicial ?? b.ValorInicial ?? 0),
          valorRestante: Number(b.valorRestante ?? b.ValorRestante ?? 0),
          status: (Number(b.valorRestante ?? b.ValorRestante ?? 0) <= 0 ? "Quitado" : "Sinal pago"),
          deleted: false,
          canceled: false
        }));
        return new Response(JSON.stringify({ ok: true, success: true, data: normalized, rows: normalized }), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      } catch(e) {
        return res;
      }
    }
    return _origFetch.call(this, url, opts);
  };
})();

// Cole aqui a URL do Web App do Google Apps Script. Vazia = armazenamento local de teste.
const GOOGLE_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbwxyh_9COGm_UysVJkYNBOrLgIV76K0VwNtvHrCUXo4QyhU15-ibb14lzQy8ctZjpo/exec";
const STORAGE_KEY = "chacara-agendamentos-v1";
const $ = (selector, root = document) => root.querySelector(selector);
const calendarEl = $("#calendar"), modalRoot = $("#modalRoot"), noticeEl = $("#notice");
let bookings = [], viewDate = new Date(), selectedDate = "", activeId = "", reportPeriod = "mes", reportValue = dateKey(new Date()).slice(0, 7);
const isCancelled = b => b.status === "Cancelado";
const isActive = b => !isCancelled(b);
const todayKey = () => dateKey(new Date());
function dateKey(d){return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`}
function fromKey(s){const [y,m,d]=s.split("-").map(Number);return new Date(y,m-1,d)}
function displayDate(s){return new Intl.DateTimeFormat("pt-BR",{day:"2-digit",month:"2-digit",year:"numeric",weekday:"long"}).format(fromKey(s)).replace(",", " -")}
function brl(n){return Number(n||0).toLocaleString("pt-BR",{style:"currency",currency:"BRL"})}
function escapeHtml(value=""){return String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function setNotice(text=""){noticeEl.textContent=text;setTimeout(()=>{if(noticeEl.textContent===text)noticeEl.textContent=""},4500)}
async function request(action,payload={}){
	if(!GOOGLE_SCRIPT_URL){
		let rows=JSON.parse(localStorage.getItem(STORAGE_KEY)||"[]");
		if(action==="list")return rows;
		if(action==="save"){const i=rows.findIndex(x=>x.id===payload.id);if(i<0)rows.push(payload);else rows[i]=payload}
		if(action==="delete")rows=rows.filter(x=>x.id!==payload.id);
		localStorage.setItem(STORAGE_KEY,JSON.stringify(rows));return {ok:true};
	}
	const response=action==="list"
		? await fetch(`${GOOGLE_SCRIPT_URL}?action=list`,{method:"GET",redirect:"follow"})
		: await fetch(GOOGLE_SCRIPT_URL,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body: JSON.stringify({ action, payload }),redirect:"follow"});
	if(!response.ok)throw new Error(`Falha na conexão (${response.status}).`);
	const result=await response.json();if(result.ok===false||result.success===false)throw new Error(result.error||"Erro ao salvar.");return action==="list"?(result.data||[]):result;
}
async function loadBookings(){try{bookings=(await request("list")).map(b => {
  let d = String(b.data || b.Data || "").trim();
  if (d.includes("T")) d = d.split("T")[0];
  else if (/^\d{2}\/\d{2}\/\d{4}$/.test(d)) { const [dd, mm, yy] = d.split("/"); d = `${yy}-${mm}-${dd}`; }
  return {
    ...b,
    id: String(b.id || b.ID || ""),
    data: d,
    nome: String(b.nome || b.Nome || ""),
    celular: String(b.celular || b.Celular || ""),
    email: String(b.email || b.Email || ""),
    valorTotal: Number(b.valorTotal ?? b.ValorTotal ?? 0),
    valorInicial: Number(b.valorInicial ?? b.ValorInicial ?? 0),
    valorRestante: Number(b.valorRestante ?? b.ValorRestante ?? 0),
    status: String(b.status || b.Status || "Sinal pago")
  };
});renderCalendar()}catch(e){setNotice(`Não foi possível carregar os dados: ${e.message}`)}}
function renderCalendar(){
	const year=viewDate.getFullYear(),month=viewDate.getMonth();
	$("#monthLabel").textContent=new Intl.DateTimeFormat("pt-BR",{month:"long",year:"numeric"}).format(viewDate);
	calendarEl.replaceChildren();
	for(let i=0;i<new Date(year,month,1).getDay();i++){const blank=document.createElement("div");blank.className="day empty";calendarEl.append(blank)}
	for(let n=1;n<=new Date(year,month+1,0).getDate();n++){
		const key=dateKey(new Date(year,month,n)),booking=bookings.find(x=>x.data===key&&isActive(x)),button=document.createElement("button");
		button.type="button";button.className="day";button.setAttribute("aria-label",`${n} ${booking?`agendado para ${booking.nome}, ${booking.status}`:"disponível"}`);
		const past=key<todayKey();if(past)button.classList.add("past");if(key===todayKey())button.classList.add("today");
		const dotClass=booking?(booking.status==="Quitado"?"paid":"booked"):(past?"":"free");
		const dot=dotClass?`<i class="day-dot ${dotClass}" aria-hidden="true"></i>`:"";
		if(booking){button.classList.add("booking");if(booking.status==="Quitado")button.classList.add("paid");button.innerHTML=`${dot}<span class="day-number">${n}</span><span class="booking-name">${escapeHtml(booking.nome)}</span><span class="booking-status">${escapeHtml(booking.status)}</span>`}
		else button.innerHTML=`${dot}<span class="day-number">${n}</span>`;
		button.disabled=past;button.addEventListener("click",()=>booking?openMovement(booking.id):openClient(key));calendarEl.append(button);
	}
}
$("#prevMonth").addEventListener("click",()=>{viewDate=new Date(viewDate.getFullYear(),viewDate.getMonth()-1,1);renderCalendar()});
$("#nextMonth").addEventListener("click",()=>{viewDate=new Date(viewDate.getFullYear(),viewDate.getMonth()+1,1);renderCalendar()});
function showModal(title,subtitle,body,extraClass=""){modalRoot.innerHTML=`<div class="overlay"><section class="modal ${extraClass}" role="dialog" aria-modal="true" aria-labelledby="modalTitle"><div class="modal-head"><h2 id="modalTitle">${title}</h2><button type="button" class="modal-close" data-action="close" aria-label="Fechar">&times;</button></div>${subtitle?`<p class="sub">${subtitle}</p>`:""}${body}</section></div>`}
function closeModal(){modalRoot.replaceChildren()}
function field(label,id,value="",type="text",attrs=""){return `<div class="field"><label for="${id}">${label}</label><input id="${id}" name="${id}" type="${type}" value="${escapeHtml(value)}" ${attrs}></div>`}
function openClient(key){
	selectedDate=key;showModal("Dados do Cliente",displayDate(key),`<form id="clientForm">${field("Nome e sobrenome *","name","","text",'autocomplete="name" required')}${field("Contato / Celular *","phone","","tel",'autocomplete="tel" inputmode="tel" required')}${field("E-mail","email","","email",'autocomplete="email"')}${field("Data do agendamento","date",displayDate(key),"text","readonly")}<p id="error" class="form-error" role="alert"></p><div class="actions"><button type="button" class="button" data-action="close">Cancelar</button><button class="button primary">Salvar</button></div></form>`);
	$("#phone",modalRoot).addEventListener("input",e=>{let d=e.target.value.replace(/\D/g,"").slice(0,11);if(d.length>10)e.target.value=d.replace(/(\d{2})(\d{5})(\d{4})/,"($1) $2-$3");else if(d.length>6)e.target.value=d.replace(/(\d{2})(\d{4})(\d{0,4})/,"($1) $2-$3");else if(d.length>2)e.target.value=d.replace(/(\d{2})(\d{0,5})/,"($1) $2");else e.target.value=d?`(${d}`:""});
	$("#clientForm",modalRoot).addEventListener("submit",e=>{e.preventDefault();const name=$("#name",modalRoot).value.trim(),phone=$("#phone",modalRoot).value.trim();if(!name||phone.replace(/\D/g,"").length<10){$("#error",modalRoot).textContent="Informe o nome e um celular válido (DDD + número).";return}openValues({nome:name,celular:phone,email:$("#email",modalRoot).value.trim()})});
}
function openValues(client){
	const person=client;showModal("Valores do Aluguel","Informe o total e o valor recebido como sinal.",`<form id="valuesForm">${field("Valor Total do Aluguel (R$)","total","","number",'min="0.01" step="0.01" inputmode="decimal" required')}<div id="dependent"></div><p id="error" class="form-error" role="alert"></p><div class="actions"><button type="button" class="button" id="back">Voltar</button><button class="button primary">Concluir Agendamento</button></div></form>`);
	const total=$("#total",modalRoot),dependent=$("#dependent",modalRoot);
	function update(){const t=Number(total.value);if(t>0){if(!$("#initial",modalRoot)){dependent.innerHTML=field("Valor Inicial / Sinal (R$)","initial","","number",'min="0" step="0.01" inputmode="decimal" required');$("#initial",modalRoot).addEventListener("input",updateRest)}updateRest()}else dependent.innerHTML=""}
	function updateRest(){const initial=$("#initial",modalRoot);if(!initial)return;let rest=$("#remaining",modalRoot);if(!rest){dependent.insertAdjacentHTML("beforeend",field("Valor Restante (R$)","remaining","","text","readonly"));rest=$("#remaining",modalRoot)}rest.value=brl(Math.max(0,Number(total.value)-Number(initial.value||0)))}
	total.addEventListener("input",update);$("#back",modalRoot).addEventListener("click",()=>openClient(selectedDate));
	$("#valuesForm",modalRoot).addEventListener("submit",e=>{e.preventDefault();const t=Number(total.value),initial=Number($("#initial",modalRoot)?.value);if(!(t>0)||!Number.isFinite(initial)||initial<0||initial>t){$("#error",modalRoot).textContent="Confira os valores: o sinal deve estar entre zero e o total.";return}persist("save",{id:crypto.randomUUID?crypto.randomUUID():String(Date.now()),data:selectedDate,...person,valorTotal:t,valorInicial:initial,valorRestante:t-initial,status:t-initial<=0?"Quitado":"Sinal pago"})});
}
async function persist(action,payload){const buttons=modalRoot.querySelectorAll("button");buttons.forEach(b=>b.disabled=true);try{await request(action,payload);closeModal();await loadBookings();setNotice(action==="delete"||payload.status==="Cancelado"?"Agendamento cancelado.":"Agendamento salvo com sucesso.")}catch(e){buttons.forEach(b=>b.disabled=false);const error=$("#error",modalRoot);if(error)error.textContent=`Não foi possível salvar: ${e.message}`;else setNotice(e.message)}}
function cancelBooking(id){const b=bookings.find(x=>x.id===id);if(!b)return;persist("save",{...b,status:"Cancelado"})}
function openMovement(id){activeId=id;const b=bookings.find(x=>x.id===id);if(!b)return;const isQuitado=Number(b.valorTotal)>0&&Number(b.valorRestante)<=0;const dis=isQuitado?"disabled style=\"opacity:0.35;pointer-events:none;cursor:not-allowed\"":"";showModal(isQuitado?"Detalhes do Agendamento (Quitado)":"Movimentação","",`<div class="summary"><strong>${escapeHtml(b.nome)}</strong><p>${escapeHtml(displayDate(b.data))}</p><p>Total: <b>${brl(b.valorTotal)}</b></p><p>Pago: <b>${brl(b.valorInicial)}</b></p><p>Restante: <b>${brl(b.valorRestante)}</b></p></div><div class="actions"><button class="button primary" data-action="payment" ${dis}>Lançar Valor Restante</button><button class="button" data-action="edit" ${dis}>Editar Agendamento</button><button class="button danger" data-action="cancel" ${dis}>Cancelar Agendamento</button><button class="button" data-action="close">Fechar</button></div>`)}


(function initCustomPeriodPicker() {
  const MONTHS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  const FULL_MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

  function setup() {
    const input = document.querySelector("#reportsModal input[type=month], .modal input[type=month], input[type=month]");
    if (!input || input.dataset.customized) return;
    input.dataset.customized = "1";

    const wrap = document.createElement("div");
    wrap.className = "custom-period-wrap";
    input.parentNode.insertBefore(wrap, input);
    input.style.display = "none";
    wrap.appendChild(input);

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "custom-period-trigger";

    const menu = document.createElement("div");
    menu.className = "custom-period-menu";

    wrap.appendChild(trigger);
    wrap.appendChild(menu);

    let selYear = 2026;
    let selMonth = 11;

    function syncFromInput() {
      if (input.value && input.value.includes("-")) {
        const parts = input.value.split("-");
        selYear = parseInt(parts[0], 10);
        selMonth = parseInt(parts[1], 10) - 1;
      }
      trigger.innerHTML = `<span>${FULL_MONTHS[selMonth]}/${selYear}</span><span style="color:#f8fafc;font-size:1.1rem">📅</span>`;
    }

    function renderMenu() {
      menu.innerHTML = "";
      const yearRow = document.createElement("div");
      yearRow.className = "custom-period-year-row";
      yearRow.innerHTML = `<button type="button" id="cpPrevYear">&lt;</button><span>${selYear}</span><button type="button" id="cpNextYear">&gt;</button>`;
      menu.appendChild(yearRow);

      yearRow.querySelector("#cpPrevYear").onclick = (e) => { e.stopPropagation(); selYear--; renderMenu(); };
      yearRow.querySelector("#cpNextYear").onclick = (e) => { e.stopPropagation(); selYear++; renderMenu(); };

      const grid = document.createElement("div");
      grid.className = "custom-period-grid";
      MONTHS.forEach((m, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "custom-period-item" + (idx === selMonth ? " active" : "");
        btn.textContent = m;
        btn.onclick = (e) => {
          e.stopPropagation();
          selMonth = idx;
          const val = `${selYear}-${String(idx + 1).padStart(2, "0")}`;
          input.value = val;
          input.dispatchEvent(new Event("input", { bubbles: true }));
          input.dispatchEvent(new Event("change", { bubbles: true }));
          syncFromInput();
          menu.classList.remove("open");
        };
        grid.appendChild(btn);
      });
      menu.appendChild(grid);
    }

    trigger.onclick = (e) => {
      e.stopPropagation();
      syncFromInput();
      renderMenu();
      menu.classList.toggle("open");
    };

    document.addEventListener("click", () => menu.classList.remove("open"));
    syncFromInput();
  }

  setup();
  setInterval(setup, 400);
})();


(function moveLegendToHeader() {
  const topbar = document.querySelector(".topbar");
  const legend = document.querySelector(".legend");
  const actions = document.querySelector(".topbar-actions");
  if (topbar && legend && actions && legend.parentElement !== topbar) {
    topbar.insertBefore(legend, actions);
  }
})();


/* PWA: Registro do Service Worker e convite automatico de instalacao no celular */
(function initPwaInstall() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  let deferredPrompt = null;
  const isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  if (isStandalone) return;

  const banner = document.createElement("div");
  banner.id = "pwaInstallBanner";
  banner.style.cssText = "position:fixed;bottom:14px;left:12px;right:12px;background:#1e293b;border:1px solid #38bdf8;color:#f8fafc;padding:12px 14px;border-radius:14px;box-shadow:0 12px 30px rgba(0,0,0,0.65);z-index:99999;display:none;align-items:center;justify-content:space-between;gap:10px;font-family:inherit;";
  banner.innerHTML = `
    <div style="display:flex;align-items:center;gap:10px;min-width:0;">
      <img src="icon-192.png" alt="Ícone" style="width:38px;height:38px;border-radius:9px;flex-shrink:0;">
      <div style="font-size:0.82rem;line-height:1.25;">
        <strong style="display:block;color:#38bdf8;">Instalar Aplicativo</strong>
        <span id="pwaInstallText" style="color:#cbd5e1;">Adicione um ícone na tela inicial do celular</span>
      </div>
    </div>
    <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
      <button id="pwaInstallBtn" type="button" style="background:#0284c7;color:#fff;border:none;border-radius:8px;padding:8px 12px;font-weight:700;font-size:0.8rem;cursor:pointer;">Instalar</button>
      <button id="pwaCloseBtn" type="button" style="background:transparent;color:#94a3b8;border:none;font-size:1.1rem;padding:4px 6px;cursor:pointer;">✕</button>
    </div>
  `;
  document.body.appendChild(banner);

  const installBtn = document.getElementById("pwaInstallBtn");
  const closeBtn = document.getElementById("pwaCloseBtn");
  const installText = document.getElementById("pwaInstallText");

  closeBtn.onclick = () => { banner.style.display = "none"; };

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;
    banner.style.display = "flex";
  });

  installBtn.onclick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === "accepted") banner.style.display = "none";
      deferredPrompt = null;
    } else {
      installText.innerHTML = "Toque no menu <strong>⋮</strong> do navegador e escolha <strong>Adicionar à tela inicial</strong>";
      installBtn.style.display = "none";
    }
  };

  // No celular, se o navegador nao disparar o evento automatico em 2s, mostra a dica direta
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  if (isMobile) {
    setTimeout(() => {
      if (!isStandalone && banner.style.display === "none") {
        banner.style.display = "flex";
      }
    }, 2000);
  }
})();


/* Formatar cabecalho de mes como Mes/Ano */
(function(){
  function aplicarBarraMes() {
    document.querySelectorAll(".topbar *").forEach(el => {
      if (el.children.length === 0 && /\s+[Dd]e\s+20\d{2}/.test(el.textContent)) {
        el.textContent = el.textContent.replace(/\s+[Dd]e\s+(20\d{2})/, "/$1");
      }
    });
  }
  aplicarBarraMes();
  setInterval(aplicarBarraMes, 200);
})();










