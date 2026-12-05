"use strict";
const $ = id => document.getElementById(id);
const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt = (n, digits=0) => Number(n).toLocaleString("fr-FR",{maximumFractionDigits:digits});
const pct = n => fmt(n*100,2)+" %";
const types = ["TRANSFER","CASH_OUT","PAYMENT","DEBIT","CASH_IN"];
const typeName = t => ({TRANSFER:"Transfert",CASH_OUT:"Retrait",PAYMENT:"Paiement",DEBIT:"Débit",CASH_IN:"Dépôt"})[t] || t;
const paths={shield:"M12 2 21 6v6c0 5-5 8-9 10-4-2-9-5-9-10V6z M8 12l3 3 5-6",home:"M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",alert:"M12 3 2 21h20z M12 9v5 M12 17v.5",flow:"M3 7h17l-4-4 M21 17H4l4 4",model:"M5 18V9 M12 18V5 M19 18v-7",data:"M3 6c0-5 18-5 18 0s-18 5-18 0z M3 6v12c0 5 18 5 18 0V6 M3 12c0 5 18 5 18 0",rate:"M3 16l6-6 4 3 8-9 M16 4h5v5",coin:"M3 6h18v12H3z M12 9a3 3 0 1 0 .01 0",export:"M12 3v12 M8 11l4 4 4-4 M4 16v5h16v-5"};
const icon=k=>'<svg aria-hidden="true" class="ico" viewBox="0 0 24 24"><path d="'+paths[k]+'"/></svg>';
const pages={home:"Vue d’ensemble",alert:"Alertes",flow:"Transactions",model:"Évaluation du modèle",data:"Sources de données"};
const state={page:"home",rows:[],mode:"demo",gold:null,period:"all",type:"all",status:"all",search:"",pageNo:0,review:{},store:null,sourceKey:"demo"};
const canFollowCluster = /^https?:$/.test(location.protocol);
let sourceRevision = 0;
const statuses=["À examiner","En analyse","Classée légitime","Fraude confirmée"];
function toast(msg){$("notice").textContent=msg;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$("notice").textContent="",6500)}
function setPage(){const key=location.hash.slice(1);state.page=Object.hasOwn(pages,key)?key:"home";state.pageNo=0;state.search="";$("sidebar").classList.remove("open");$("menu").setAttribute("aria-expanded","false");render()}
function options(items,current){return items.map(([v,k])=>'<option value="'+escapeHTML(v)+'" '+(String(v)===current?'selected':'')+'>'+escapeHTML(k)+'</option>').join("")}
function card(title,value,note,k,warm=false){return '<article class="card"><div class="cardtop"><span class="iconbox '+(warm?'warm':'')+'">'+icon(k)+'</span>'+title+'</div><div class="value">'+value+'</div><small>'+note+'</small></article>'}
function heading(title,description,action=""){return '<div class="title"><div><p class="eyebrow">FRAUDSHIELD ANALYTICS</p><h1>'+title+'</h1><p class="desc">'+description+'</p></div>'+action+'</div>'}
function exportButton(){return '<button id="download">'+icon("export")+' Exporter en CSV</button>'}
function activeRows(){const max=state.maxStep;return state.rows.filter(r=>(state.type==="all"||r.type===state.type)&&(state.period==="all"||r.step>max-Number(state.period)))}
function filters(){return '<div class="filters"><label>Période <select id="period">'+options([["all","Toutes les heures"],["24","24 dernières heures"],["72","72 dernières heures"],["168","7 derniers jours"]],state.period)+'</select></label><label>Opération <select id="type">'+options([["all","Tous les types"],...types.map(t=>[t,typeName(t)])],state.type)+'</select></label></div>'}
function summarize(rows){const byStep=new Map(),byType=new Map();let alerts=0,amount=0;for(const r of rows){for(const [map,key,field] of [[byStep,r.step,"step"],[byType,r.type,"type"]]){if(!map.has(key))map.set(key,{[field]:key,alerts:0,transactions:0});let a=map.get(key);a.transactions++;a.alerts+=Number(r.alert)}if(r.alert){alerts++;amount+=r.amount}}return {kpis:{transactions:rows.length,alerts,suspicion_rate:rows.length?alerts/rows.length:0,suspicious_amount:amount},by_step:[...byStep.values()].sort((a,b)=>a.step-b.step),by_type:[...byType.values()]}}
function plot(points){if(!points.length)return '<p class="empty">Aucune heure dans cette sélection.</p>';const a=points[0].step,b=points.at(-1).step,span=b-a+1,w=Math.max(1,Math.ceil(span/32)),bins=Array.from({length:Math.ceil(span/w)},(_,i)=>({step:a+i*w,alerts:0}));for(const p of points)bins[Math.floor((p.step-a)/w)].alerts+=p.alerts;const h=128,top=12,left=36,right=585,max=Math.max(2,Math.ceil(Math.max(...bins.map(x=>x.alerts))/2)*2);const xy=bins.map((d,i)=>[bins.length===1?(left+right)/2:left+(right-left)*i/(bins.length-1),top+h*(1-d.alerts/max)]);const line=xy.map(pt=>pt.join(",")).join(" ");const ticks=[0,.5,1].map(v=>'<line x1="36" x2="585" y1="'+(top+h*v)+'" y2="'+(top+h*v)+'" stroke="#dce7e6" stroke-dasharray="3 4"/><text x="28" text-anchor="end" y="'+(top+h*v+4)+'">'+fmt(max*(1-v))+'</text>').join("");return '<svg class="plot" role="img" aria-label="Évolution de '+fmt(points.reduce((s,p)=>s+p.alerts,0))+' alertes par intervalles de '+w+' heures" viewBox="0 0 600 172" preserveAspectRatio="none"><defs><linearGradient id="area" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#50b89e" stop-opacity=".46"/><stop offset="1" stop-color="#50b89e" stop-opacity=".04"/></linearGradient></defs>'+ticks+'<polygon points="'+xy[0][0]+',140 '+line+' '+xy.at(-1)[0]+',140" fill="url(#area)"/><polyline points="'+line+'" stroke="#07806c" stroke-width="3" stroke-linejoin="round" fill="none"/>'+xy.map(([x,y],i)=>'<circle cx="'+x+'" cy="'+y+'" r="3" fill="#07806c"><title>H '+bins[i].step+' à '+Math.min(b,bins[i].step+w-1)+' · '+bins[i].alerts+' alertes</title></circle>').join("")+'<text x="36" y="165">H '+a+'</text><text x="585" text-anchor="end" y="165">H '+b+'</text></svg><small>Intervalles de '+w+' h · horloge de simulation PaySim</small>'}
function bars(data){const sorted=[...types].map(t=>data.find(x=>x.type===t)||{type:t,alerts:0}).sort((a,b)=>b.alerts-a.alerts),max=Math.max(1,sorted[0].alerts);return '<div class="bars">'+sorted.map(d=>'<div class="barrow"><span>'+escapeHTML(typeName(d.type))+'</span><div class="track"><div class="fill" style="width:'+d.alerts*100/max+'%"></div></div><b>'+fmt(d.alerts)+'</b></div>').join("")+'</div>'}
function reviewKey(r){return JSON.stringify([state.sourceKey,r.txId,r.step,r.type,r.amount])}
function statusOf(r){return state.review[reviewKey(r)]||statuses[0]}
function recent(rows){return rows.filter(r=>r.alert).sort((a,b)=>b.step-a.step||b.score-a.score)}
function distribution(kpis) {
 const normal=kpis.transactions-kpis.alerts, angle=kpis.suspicion_rate*360;
 return '<div class="distribution"><div class="ring" aria-hidden="true" style="--angle:'+angle+'deg"></div>'+
 '<div class="distribution-legend"><span><i class="dot neutral"></i> Non signalées</span><b>'+fmt(normal)+
 '</b><span><i class="dot warning"></i> Signalées</span><b>'+fmt(kpis.alerts)+'</b></div></div>';
}
function table(rows,withStatus=true){if(!rows.length)return '<p class="empty">Aucune transaction ne correspond à cette sélection.</p>';return '<div class="scroll"><table><thead><tr><th>Transaction</th><th>Heure</th><th>Opération</th><th>Montant (UM)</th><th>Score</th>'+(withStatus?'<th>Suivi</th>':'')+'</tr></thead><tbody>'+rows.map(r=>'<tr><td><button class="linkbtn" data-id="'+escapeHTML(r.txId)+'">'+escapeHTML(r.txId.length>22?r.txId.slice(0,19)+'…':r.txId)+'</button></td><td>H '+fmt(r.step)+'</td><td>'+escapeHTML(typeName(r.type))+'</td><td>'+fmt(r.amount,2)+'</td><td><span class="score '+(r.alert?'high':'')+'">'+pct(r.score)+'</span></td>'+(withStatus?'<td>'+escapeHTML(statusOf(r))+'</td>':'')+'</tr>').join("")+'</tbody></table></div>'}
function overview(){const gold=state.mode==="gold",rows=gold?[]:activeRows(),s=gold?state.gold:summarize(rows),k=s.kpis,alerts=gold?state.rows:recent(rows);return heading("Vue d’ensemble",gold&&s.dataset?escapeHTML(s.dataset.name)+" · "+fmt(s.dataset.input_rows)+" transactions sélectionnées sur "+fmt(s.dataset.source_rows)+" dans le fichier d’origine.":"Surveillez l’activité transactionnelle et les alertes de fraude.",exportButton())+(gold?"":filters())+'<div class="cards">'+card("Transactions",fmt(k.transactions),"Opérations analysées","flow")+card("Alertes générées",fmt(k.alerts),gold?"Sur tout le périmètre Gold":"Au seuil du modèle","alert",true)+card("Taux de suspicion",pct(k.suspicion_rate),"Alertes / transactions","rate")+card("Montant suspect",fmt(k.suspicious_amount,0)+' <span class="unit">UM</span>',"Somme des montants alertés","coin",true)+'</div><div class="grid"><section class="panel"><div class="sectionhead"><div><h2>Évolution des alertes</h2><p class="sub">Volume par période de simulation</p></div><span class="legend"><i class="dot"></i> Alertes</span></div>'+plot(s.by_step)+'</section><section class="panel"><div class="sectionhead"><div><h2>Alertes par opération</h2><p class="sub">Répartition par type de transaction</p></div></div>'+bars(s.by_type)+'<hr class="rule"><h2>Répartition des transactions</h2>'+distribution(k)+'</section></div><section class="panel"><div class="sectionhead"><div><h2>Dernières alertes</h2><p class="sub">Transactions signalées les plus récentes</p></div><button data-page="alert">Voir les alertes</button></div>'+table(alerts.slice(0,5))+'</section>'}
function listingRows(){let rows=state.mode==="gold"?state.rows:activeRows();rows=state.page==="alert"?recent(rows):[...rows].sort((a,b)=>b.step-a.step);return rows.filter(r=>(state.page!=="alert"||state.status==="all"||statusOf(r)===state.status)&&(!state.search||r.txId.toLowerCase().includes(state.search.toLowerCase())))}
function listing(){const alert=state.page==="alert",gold=state.mode==="gold";return heading(alert?"File des alertes":"Transactions",gold?"L’export Gold contient uniquement le détail des alertes récentes.":alert?"Examinez les opérations signalées et consignez votre décision.":"Consultez le registre des opérations et leur score de risque.",exportButton())+(gold?"":filters())+'<section class="panel"><div class="sectionhead"><div class="toolbar"><input class="search" id="search" type="search" aria-label="Rechercher un identifiant" placeholder="Rechercher un identifiant" value="'+escapeHTML(state.search)+'">'+(alert?'<select id="status" aria-label="État de suivi">'+options([["all","Tous les états"],...statuses.map(s=>[s,s])],state.status)+'</select>':'')+'</div><span class="sub" id="count"></span></div><div id="results"></div></section>'}
function paintList(){const rows=listingRows(),size=15,last=Math.max(0,Math.ceil(rows.length/size)-1);state.pageNo=Math.min(state.pageNo,last);$("count").textContent=fmt(rows.length)+" résultat(s)";$("results").innerHTML=table(rows.slice(state.pageNo*size,(state.pageNo+1)*size),state.page==="alert")+'<div class="pager"><small>Page '+(state.pageNo+1)+' sur '+(last+1)+'</small><div class="actions"><button id="prev" '+(state.pageNo===0?'disabled':'')+'>Précédente</button><button id="next" '+(state.pageNo===last?'disabled':'')+'>Suivante</button></div></div>';$("prev").onclick=()=>{state.pageNo--;paintList()};$("next").onclick=()=>{state.pageNo++;paintList()}}


function goldEvaluation(g){
 const algorithms={logistic:"Régression logistique",random_forest:"Forêt aléatoire"};
 const validation= g.candidates?.length ? '<section class="panel"><h2>Comparaison sur la validation chronologique</h2><div class="scroll"><table><thead><tr><th>Modèle</th><th>Seuil</th><th>Précision</th><th>Rappel</th><th>F1</th><th>PR-AUC</th></tr></thead><tbody>'+g.candidates.map(e=>'<tr><td>'+escapeHTML(algorithms[e.algorithm]||e.algorithm)+(e.algorithm===g.algorithm?' · retenu':'')+'</td>'+[e.threshold,e.validation.precision,e.validation.recall,e.validation.f1,e.validation.pr_auc].map(v=>'<td>'+fmt(v,4)+'</td>').join("")+'</tr>').join("")+'</tbody></table></div><p class="method">Validation à partir de H '+fmt(g.validation_from)+' et test à partir de H '+fmt(g.test_from)+'. La PR-AUC de validation détermine le modèle retenu et le F1 de validation détermine son seuil.</p></section>':'';
 const labels={train:"Apprentissage",validation:"Validation",test:"Test",unlabeled:"Sans étiquette"};
 const cohorts=g.cohorts?'<section class="panel"><h2>Alertes Gold par segment</h2><div class="scroll"><table><thead><tr><th>Segment</th><th>Transactions</th><th>Alertes</th><th>Fraudes étiquetées</th></tr></thead><tbody>'+Object.keys(labels).filter(k=>Object.hasOwn(g.cohorts,k)).map(k=>{const c=g.cohorts[k];return '<tr><th>'+labels[k]+'</th><td>'+fmt(c.transactions)+'</td><td>'+fmt(c.alerts)+'</td><td>'+(c.labeled_frauds===null?'—':fmt(c.labeled_frauds))+'</td></tr>'}).join("")+'</tbody></table></div></section>':'';
 return validation+cohorts;
}

function metricPage(){
 const gold=state.mode==="gold",a=FraudArtifacts,m=gold?state.gold.metrics:a.metrics;
 const detail=(label,value)=>'<div><small>'+label+'</small><b>'+value+'</b></div>';
 const matrix=[[m.tn,m.fp],[m.fn,m.tp]];
 const comparison=gold?goldEvaluation(state.gold):'<section class="panel"><h2>Comparaison sur le même test chronologique</h2><div class="scroll"><table><thead><tr><th>Modèle</th><th>Seuil</th><th>Précision</th><th>Rappel</th><th>F1</th><th>ROC-AUC</th><th>PR-AUC</th></tr></thead><tbody>'+Object.entries(a.evaluation).map(([key,e])=>'<tr><td>'+({forest:"Forêt aléatoire",logistic:"Régression logistique"}[key])+(key===a.selected?' · retenu':'')+'</td>'+[e.threshold,e.test.precision,e.test.recall,e.test.f1,e.test.rocAuc,e.test.prAuc].map(v=>'<td>'+fmt(v,4)+'</td>').join("")+'</tr>').join("")+'</tbody></table></div><p class="method">Apprentissage sur les heures 1 à 432, validation sur 433 à 576 et test sur 577 à 720. Le choix du modèle et du seuil utilise la validation. La démonstration utilise une graine distincte.</p></section>';
 return heading("Évaluation du modèle",gold?"Résultats de l’entraînement Spark associé à cet instantané.":"Résultats mesurés sur le jeu synthétique de test, après sélection du seuil.")+'<div class="cards">'+card("Précision",pct(m.precision),"Fraudes parmi les alertes","alert")+card("Rappel",pct(m.recall),"Fraudes retrouvées","rate")+card("Score F1",fmt(m.f1,4),"Moyenne harmonique","model")+card("PR-AUC",fmt(gold?m.pr_auc:m.prAuc,4),"Aire sous la courbe PR","model")+'</div><div class="grid"><section class="panel"><h2>Matrice de confusion</h2><p class="sub">Effectifs au seuil retenu</p><div class="scroll"><table><thead><tr><th>Classe observée</th><th>Non signalée</th><th>Signalée</th></tr></thead><tbody>'+matrix.map((row,i)=>'<tr><th>'+(i?"Fraude":"Légitime")+'</th>'+row.map(v=>'<td>'+fmt(v)+'</td>').join("")+'</tr>').join("")+'</tbody></table></div></section><section class="panel"><h2>Paramètres de décision</h2><div class="details">'+detail("Seuil",fmt(gold?state.gold.threshold:a.threshold,4))+detail("Exactitude",pct(m.accuracy))+detail("ROC-AUC",fmt(gold?m.roc_auc:m.rocAuc,4))+detail("Version",escapeHTML(gold?state.gold.model_version:a.version))+'</div></section></div>'+comparison+'<p class="method">Le score classe les opérations par risque. Une alerte déclenche un examen humain. Les performances mesurées dépendent de la population évaluée.</p>'
}
function sources(){const g=state.mode==="gold";return heading("Sources de données","Choisissez les données utilisées par la console.")+'<section class="panel"><div class="sectionhead"><div><h2>Source active</h2><p class="sub">'+escapeHTML(sourceLabel())+'</p></div><span class="tag">'+fmt(g?state.gold.kpis.transactions:state.rows.length)+' opérations</span></div>'+(g?'<p>Export produit le '+escapeHTML(state.gold.generated_at)+'. La console affiche les agrégats de la couche Gold et le détail des dernières alertes.</p>':'<p>Les scores sont calculés localement avec le modèle '+escapeHTML(FraudArtifacts.version)+'. Les décisions de revue sont conservées dans ce navigateur.</p>')+'</section><div class="grid"><section class="panel"><h2>Transactions au format PaySim</h2><p class="method">Chargez un extrait CSV de 50 000 lignes maximum. Les fichiers plus volumineux sont traités par le pipeline Spark. Les doublons exacts du fichier sont écartés.</p><div class="actions" style="margin-top:18px"><label class="file">Importer un CSV<input id="csvFile" type="file" accept=".csv,text/csv"></label><button id="sample">Télécharger un exemple</button></div></section><section class="panel"><h2>Instantané Gold</h2><p class="method">Ouvrez le fichier dashboard.json produit par le cluster. En mode serveur local, vous pouvez aussi suivre sa mise à jour.</p><div class="actions" style="margin-top:18px"><label class="file">Ouvrir un JSON<input id="jsonFile" type="file" accept=".json,application/json"></label><button id="connectGold">Suivre le cluster</button></div></section></div><section class="panel"><div class="sectionhead"><div><h2>Jeu de démonstration</h2><p class="sub">Transactions synthétiques reproductibles, indépendantes du test du modèle.</p></div><button id="demo">Charger la démonstration</button></div></section><p id="importstatus" role="status" aria-live="polite"></p>'}
function sourceLabel() {
 if (state.mode === "gold") {
  const name = state.gold.dataset?.name || "Gold";
  if (state.live) return name + " · actualisation automatique";
  return name + (state.followCluster ? " · dernier instantané reçu" : " · instantané");
 }
 if (state.mode === "csv") return "Extrait CSV · " + (state.filename || "PaySim");
 return state.followCluster ? "Démonstration · en attente de Gold" : "Données de démonstration";
}
function render(){const p=state.page;$("crumb").textContent=pages[p];$("source").textContent=sourceLabel();$("nav").innerHTML=Object.entries(pages).map(([k,v])=>'<a href="#'+k+'" '+(p===k?'class="active" aria-current="page"':'')+'>'+icon(k)+v+'</a>').join("");$("view").innerHTML=p==="home"?overview():p==="flow"||p==="alert"?listing():p==="model"?metricPage():sources();if(p==="alert"||p==="flow"){paintList();$("search").oninput=e=>{state.search=e.target.value;state.pageNo=0;paintList()};if($("status"))$("status").onchange=e=>{state.status=e.target.value;state.pageNo=0;paintList()}}for(const key of ["period","type"])if($(key))$(key).onchange=e=>{state[key]=e.target.value;state.pageNo=0;render()};if($("download"))$("download").onclick=downloadView;if(p==="data"){for(const [id,kind] of [["csvFile","csv"],["jsonFile","gold"]])$(id).onchange=e=>importFile(e.target.files[0],kind);$("demo").onclick=()=>changeSource("demo",null);$("connectGold").onclick=followGold;$("sample").onclick=()=>csvDownload("exemple-paysim.csv",fields,FraudDemo.slice(0,25))}}
function modal(id){const r=state.rows.find(v=>v.txId===id);if(!r)return;const dd=(k,v)=>'<div><small>'+k+'</small><b>'+escapeHTML(v)+'</b></div>';$("dialogbody").innerHTML='<p class="eyebrow">FICHE TRANSACTION</p><h2>'+escapeHTML(id)+'</h2><div class="details">'+dd("Opération",typeName(r.type))+dd("Heure de simulation","H "+r.step)+dd("Montant",fmt(r.amount,2)+" UM")+dd("Score du modèle",pct(r.score))+dd("Décision automatique",r.alert?"Signalée":"Non signalée")+dd("Seuil",pct(state.mode==="gold"?state.gold.threshold:FraudArtifacts.threshold))+'</div>'+(r.reasons?.length?'<h3>Indicateurs observés</h3><ul class="list">'+r.reasons.map(v=>'<li>'+escapeHTML(v)+'</li>').join("")+'</ul>':'')+(r.alert?'<label>Décision de revue <select id="review">'+options(statuses.map(s=>[s,s]),statusOf(r))+'</select></label><p class="method">Suivi local à ce navigateur et à cette source.</p>':'');if($("review"))$("review").onchange=async e=>{let k=reviewKey(r),old=state.review[k];state.review[k]=e.target.value;try{await persist("reviews",state.review);render();toast("Décision enregistrée.")}catch{if(old)state.review[k]=old;else delete state.review[k];e.target.value=statusOf(r);toast("Stockage indisponible. La décision n’a pas pu être enregistrée.")}};$("detail").showModal()}
function saveFile(name,text,mime){const url=URL.createObjectURL(new Blob([text],{type:mime})),a=document.createElement("a");a.download=name;a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function csvDownload(name,keys,rows){const quote=v=>{let s=String(v??"");if(/^[=+@\-\t\r]/.test(s)&&typeof v!=="number")s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};saveFile(name,"\ufeff"+[keys,...rows.map(r=>keys.map(k=>r[k]))].map(row=>row.map(quote).join(",")).join("\r\n"),"text/csv;charset=utf-8")}
function downloadView(){if(state.page==="home"){const k=state.mode==="gold"?state.gold.kpis:summarize(activeRows()).kpis;csvDownload("synthese-fraudshield.csv",Object.keys(k),[k]);return}csvDownload("transactions-fraudshield.csv",["txId","step","type","amount","score","alert","review"],listingRows().map(r=>({...r,review:r.alert?statusOf(r):""})))}
const fields=["step","type","amount","nameOrig","oldbalanceOrg","newbalanceOrig","nameDest","oldbalanceDest","newbalanceDest","isFraud","isFlaggedFraud"];
function parseCSV(text){
 const src=text.replace(/^\uFEFF/,""),sep=src.split(/\r?\n/,1)[0].includes(";")?";":",";
 const records=[];let row=[],field="",quoted=false,closed=false;
 for(let i=0;i<=src.length;i++){const c=src[i];if(quoted){if(c===undefined)throw Error("Guillemet non fermé.");if(c==='"'){if(src[i+1]==='"'){field+='"';i++}else{quoted=false;closed=true}}else field+=c;continue}
 if(c===sep||c==="\n"||c==="\r"||c===undefined){row.push(field.trim());field="";closed=false;if(c!==sep){if(row.some(Boolean))records.push(row);row=[];if(c==="\r"&&src[i+1]==="\n")i++}continue}if(c==='"'&&!field&&!closed){quoted=true;continue}if(closed||c==='"')throw Error("Syntaxe CSV invalide.");field+=c}
 const header=records.shift()||[],required=fields.slice(0,9);if(new Set(header).size!==header.length||!required.every(k=>header.includes(k)))throw Error("Colonnes manquantes ou répétées. Utilisez l’exemple PaySim.");
 if(!records.length||records.length>50000)throw Error("Le fichier doit contenir entre 1 et 50 000 transactions.");
 const seen=new Set(),rows=[];for(const [i,values] of records.entries()){const err=()=>Error("Enregistrement "+(i+2)+" invalide. Vérifiez le type, les identifiants et les valeurs numériques.");if(header.length!==values.length)throw err();const r=Object.fromEntries(header.map((k,j)=>[k,values[j]]));if(!types.includes(r.type)||!r.nameOrig||!r.nameDest)throw err();for(const k of ["step","amount","oldbalanceOrg","newbalanceOrig","oldbalanceDest","newbalanceDest"]){const v=r[k];r[k]=Number(v);if(!v||!Number.isFinite(r[k])||r[k]<0)throw err()}if(!Number.isSafeInteger(r.step)||r.step<1)throw err();for(const k of fields.slice(9))if(r[k]!==undefined&&r[k]!==""&&!(r[k]==="0"||r[k]==="1"))throw err();const key=JSON.stringify(fields.map(k=>r[k]));if(!seen.has(key)){seen.add(key);r.txId="CSV-"+String(i+1).padStart(6,"0");rows.push(r)}}return {rows,duplicates:records.length-rows.length}
}
function validateGold(g){
 const num=v=>typeof v==="number"&&Number.isFinite(v)&&v>=0,int=v=>num(v)&&Number.isSafeInteger(v),frac=v=>num(v)&&v<=1;
 if(!g||typeof g.generated_at!=="string"||!Number.isFinite(Date.parse(g.generated_at))||typeof g.model_version!=="string"||!frac(g.threshold)||!g.kpis||!int(g.kpis.transactions)||!int(g.kpis.alerts)||g.kpis.alerts>g.kpis.transactions||!frac(g.kpis.suspicion_rate)||!num(g.kpis.suspicious_amount))throw Error("En-tête Gold ou indicateurs invalides.");
 if(g.dataset!==undefined && (!g.dataset||typeof g.dataset.name!=="string"||!g.dataset.name.trim()||!int(g.dataset.source_rows)||!int(g.dataset.input_rows)||g.dataset.input_rows>g.dataset.source_rows))throw Error("Provenance du jeu Gold invalide.");
 if(g.cohorts!==undefined){
  const allowed=["train","validation","test","unlabeled"];
  if(!g.cohorts||typeof g.cohorts!=="object"||Array.isArray(g.cohorts))throw Error("Segments Gold invalides.");
  const entries=Object.entries(g.cohorts);
  if(!entries.every(([k,c])=>allowed.includes(k)&&c&&int(c.transactions)&&int(c.alerts)&&c.alerts<=c.transactions&&(k==="unlabeled"?c.labeled_frauds===null:int(c.labeled_frauds)&&c.labeled_frauds<=c.transactions))||entries.reduce((n,[,c])=>n+c.transactions,0)!==g.kpis.transactions||entries.reduce((n,[,c])=>n+c.alerts,0)!==g.kpis.alerts)throw Error("Segments incompatibles avec les totaux Gold.");
 }
 if(g.candidates!==undefined&&(!int(g.validation_from)||!int(g.test_from)||g.validation_from>=g.test_from||!Array.isArray(g.candidates)||!g.candidates.every(e=>e&&typeof e.algorithm==="string"&&frac(e.threshold)&&["precision","recall","f1","pr_auc"].every(k=>frac(e.validation?.[k])))))throw Error("Comparaison des modèles Gold invalide.");
 for(const k of ["by_step","by_type","recent_alerts"])if(!Array.isArray(g[k]))throw Error("Section Gold absente : "+k);
 for(const [list,test] of [[g.by_step,r=>int(r.step)],[g.by_type,r=>types.includes(r.type)]]){if(!list.every(r=>r&&test(r)&&int(r.alerts)&&int(r.transactions)&&r.alerts<=r.transactions)||list.reduce((s,v)=>s+v.transactions,0)!==g.kpis.transactions||list.reduce((s,v)=>s+v.alerts,0)!==g.kpis.alerts)throw Error("Ventilation incompatible avec les totaux Gold.")}
 const rate=g.kpis.transactions?g.kpis.alerts/g.kpis.transactions:0;
 if(Math.abs(g.kpis.suspicion_rate-rate)>1e-8)throw Error("Le taux de suspicion ne correspond pas aux totaux Gold.");
 const validAlerts=g.recent_alerts.every(r=>r&&typeof r.id==="string"&&r.id&&int(r.step)&&types.includes(r.type)&&num(r.amount)&&frac(r.score)&&r.score>=g.threshold);
 if(!validAlerts||g.recent_alerts.length>g.kpis.alerts||new Set(g.recent_alerts.map(r=>r.id)).size!==g.recent_alerts.length)throw Error("Détail des alertes Gold invalide.");
 for(const k of ["accuracy","precision","recall","f1","roc_auc","pr_auc"])if(!frac(g.metrics?.[k]))throw Error("Métrique absente ou invalide : "+k);for(const k of ["tp","tn","fp","fn"])if(!int(g.metrics?.[k]))throw Error("Matrice de confusion invalide.");g.by_step.sort((a,b)=>a.step-b.step);return g
}
function openStorage(){return new Promise((resolve,reject)=>{const req=indexedDB.open("FraudShieldConsoleV1",1);req.onupgradeneeded=()=>req.result.createObjectStore("console");req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
function persist(k,v){if(!state.store)return Promise.reject(Error("Stockage indisponible"));return new Promise((res,rej)=>{const tx=state.store.transaction("console","readwrite");tx.objectStore("console").put(v,k);tx.oncomplete=res;tx.onerror=()=>rej(tx.error);tx.onabort=()=>rej(tx.error)})}
function readKey(k){return new Promise((res,rej)=>{const q=state.store.transaction("console").objectStore("console").get(k);q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error)})}
function prepare(mode,data){if(mode==="gold"){const g=validateGold(data.payload);return {rows:g.recent_alerts.map(r=>({...r,txId:r.id,alert:true})),gold:g,sourceKey:"gold:"+g.model_version,maxStep:0}}const rows=FraudModel.scoreRows(mode==="demo"?FraudDemo:data.payload,FraudArtifacts);return {rows,gold:null,maxStep:rows.reduce((m,r)=>Math.max(m,r.step),0),sourceKey:mode==="csv"?"csv:"+data.digest:"demo"}}
async function changeSource(mode,data,restore=false) {
 const next = prepare(mode,data);
 const revision = ++sourceRevision;
 renderedGoldTime = undefined;
 Object.assign(state,next,{mode,filename:data?.name||"",period:"all",type:"all",status:"all",pageNo:0,live:false,followCluster:false});
 render();
 if (restore) return;
 try {
  await persist("source",{mode,data});
  if (revision === sourceRevision) toast("Source chargée · "+fmt(mode==="gold"?next.gold.kpis.transactions:next.rows.length)+" transactions");
 } catch {
  if (revision === sourceRevision) toast("Source chargée pour cette session. Stockage local indisponible.");
 }
}
async function importFile(file,mode){if(!file)return;const status=$("importstatus");try{if(file.size>24*1024*1024)throw Error("Fichier trop volumineux pour la console locale.");status.textContent="Lecture et validation en cours…";const raw=await file.text();let payload,digest="",duplicates=0;if(mode==="csv"){const parsed=parseCSV(raw);payload=parsed.rows;duplicates=parsed.duplicates;const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw));digest=Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,"0")).join("")}else payload=validateGold(JSON.parse(raw));await changeSource(mode,{name:file.name,payload,digest});if($("importstatus"))$("importstatus").textContent="Import terminé."+ (mode==="csv"?" Doublons écartés : "+duplicates+".":"")}catch(e){status.textContent="Import refusé. "+e.message;toast("La source précédente reste active.")}}
async function fetchGold() {
 const response = await fetch("cluster/data/export/dashboard.json", {
  cache:"no-store",
  signal:AbortSignal.timeout(5000)
 });
 if (!response.ok) throw Error("Export Gold indisponible.");
 return response.json();
}

let refreshing = false;
let renderedGoldTime;
async function refreshGold() {
 if (!state.followCluster || refreshing) return;
 const revision = sourceRevision;
 refreshing = true;
 try {
  const payload = await fetchGold();
  if (revision !== sourceRevision) return;
  if (state.mode !== "gold" || state.gold.generated_at !== payload?.generated_at) {
   const next = prepare("gold",{payload});
   const switching = state.mode !== "gold";
   Object.assign(state,next,{mode:"gold",filename:""});
   if (switching) Object.assign(state,{period:"all",type:"all",status:"all",pageNo:0});
  }
  state.live = true;
  $("source").textContent = sourceLabel();
  const editing = $("detail").open || document.activeElement?.matches("#search, #csvFile, #jsonFile, #status");
  if (!editing && renderedGoldTime !== state.gold.generated_at) {
   render();
   renderedGoldTime = state.gold.generated_at;
  }
 } catch {
  if (revision !== sourceRevision || !state.live) return;
  state.live = false;
  $("source").textContent = sourceLabel();
  toast("Export Gold indisponible. L’actualisation reprendra automatiquement.");
 } finally {
  refreshing = false;
  if (revision !== sourceRevision && state.followCluster) void refreshGold();
 }
}

async function followGold() {
 if (!canFollowCluster) {
  toast("Ouvrez la console depuis Docker ou avec Demarrer.cmd pour suivre le cluster.");
  return;
 }
 ++sourceRevision;
 state.followCluster = true;
 $("source").textContent = sourceLabel();
 const saving = persist("source",{mode:"cluster"}).catch(()=>{});
 await refreshGold();
 await saving;
 if (state.followCluster) toast(state.live?"Gold est actualisé toutes les 15 secondes.":"En attente de la prochaine publication Gold.");
}
if (canFollowCluster) setInterval(refreshGold,15000);
$("menu").onclick=()=>{let open=$("sidebar").classList.toggle("open");$("menu").setAttribute("aria-expanded",String(open))};
$("view").onclick=e=>{const b=e.target.closest("[data-page],[data-id]");if(b?.dataset.page)location.hash=b.dataset.page;else if(b?.dataset.id)modal(b.dataset.id)};
$("detail").onclick=e=>{if(e.target===$("detail"))$("detail").close()};
window.addEventListener("hashchange",setPage);
async function boot() {
 $("sidebar").querySelector(".brand-icon").innerHTML = icon("shield");
 let saved;
 try {
  state.store = await openStorage();
  state.review = (await readKey("reviews")) || {};
  saved = await readKey("source");
 } catch {
  toast("Stockage navigateur indisponible. Mode session.");
 }
 const automatic = canFollowCluster && (!saved || saved.mode === "cluster" || (saved.mode === "gold" && !saved.data?.name));
 try {
  const mode = !saved || saved.mode === "cluster" ? "demo" : saved.mode;
  await changeSource(mode,saved?.data,true);
 } catch {
  await changeSource("demo",null,true);
  toast("Source enregistrée illisible. Démonstration chargée.");
 }
 state.followCluster = automatic;
 setPage();
 if (automatic) void refreshGold();
}
boot().catch(e=>{$("view").textContent="Impossible d’initialiser FraudShield. Vérifiez la présence des fichiers du dossier model. "+e.message});

