// Les filetages, les tolérances et les piges sont dans filetages.js

// --- Outils ---
const el = id => document.getElementById(id);
const nombre = id => parseFloat(el(id).value);
const mm = n => Number(n.toFixed(3));
// '1 1/4' -> 1.25
const pouces = t => t.split(' ').reduce((s,x)=>{ const [a,b]=x.split('/'); return s+a/(b||1); },0);
const lireHistorique = () => JSON.parse(localStorage.getItem('historique')) || [];
const ecrireHistorique = data => localStorage.setItem('historique',JSON.stringify(data));

// --- Géométrie du filet ---
// kw et kp : mesure sur 3 piges M = E + kw × w - kp × P
// ideal : pige idéale / P ; wmin et wmax : limites / P (appui sur les flancs, pige qui dépasse du filet)
const PROFILS = {
  60:{kw:3, kp:0.8660254, ideal:0.57735, wmin:0.53, wmax:1},
  55:{kw:3.16568, kp:0.960491, ideal:0.56369, wmin:0.55, wmax:0.85},
};

// --- Cotes selon la norme ---
// Métrique, axe 6g (ISO 965-1). Sans tolérance connue pour ce diamètre et ce pas : null
function cotesMetrique(d,p){
  const t=TOLERANCES_METRIQUES[p];
  const plage=TOLERANCES_FLANCS.find(([a,b])=>d>a && d<=b);
  const td2=plage && plage[2][p];
  if(!t || !td2) return null;
  const dmajmax=d-t[0]/1000, Emax=dmajmax-0.649519*p;
  return {dmajmax, dmajmin:dmajmax-t[1]/1000, Emax, Emin:Emax-td2/1000};
}
// Whitworth, vis classe moyenne (BS 84, formules en pouces)
function cotesWhitworth(d,filets){
  const D=d/25.4, p=1/filets;
  const T=0.002*Math.cbrt(D)+0.003*Math.sqrt(D)+0.005*Math.sqrt(p);
  const dmajmax=d-(D<=0.75+1e-9 ? 0.3*T*25.4 : 0), Emax=dmajmax-0.640327*p*25.4;
  return {dmajmax, dmajmin:dmajmax-(T+0.01*Math.sqrt(p))*25.4, Emax, Emin:Emax-T*25.4};
}
// Gaz G (ISO 228-1) : la tolérance sur flancs est moitié plus petite en classe A
function cotesGaz(d,filets,tol,classe){
  const Emax=d-0.640327*25.4/filets;
  return {dmajmax:d, dmajmin:d-tol, Emax, Emin:Emax-(classe==='A' ? tol/2 : tol)};
}

// --- Choix de la pige ---
const pigeValable = (w,p,profil) => w>=PROFILS[profil].wmin*p && w<=PROFILS[profil].wmax*p;
const pigesValables = (p,profil) => PIGES.filter(([,w])=>pigeValable(w,p,profil));
// Votre tableau d'abord ; sinon la pige valable la plus proche de l'idéale
function pigeConseillee(p,profil){
  const duTableau=profil==60 && PIGES.find(x=>x[2].includes(p));
  if(duTableau) return duTableau;
  const ecart=x=>Math.abs(x[1]-PROFILS[profil].ideal*p);
  return pigesValables(p,profil).sort((a,b)=>ecart(a)-ecart(b))[0];
}

// --- Les séries de filetages ---
const metrique = (d,p,fin) => ({nom:`M${d}${fin ? ' x '+p : ''}`, detail:fin ? '' : ` - pas ${p}`, profil:60, d, p, cotes:cotesMetrique(d,p)});
const anglais = (nom,d,filets,cotes) => ({nom, detail:` - ${filets} filets/pouce`, profil:55, d, p:25.4/filets, filets, cotes});
const whitworth = suffixe => ([t,filets]) => anglais(`${t}" ${suffixe}`,pouces(t)*25.4,filets,cotesWhitworth(pouces(t)*25.4,filets));
const gaz = classe => ([t,filets,d,tol]) => anglais(`G ${t}" ${classe}`,d,filets,cotesGaz(d,filets,tol,classe));
const series = {
  M:   ['Métrique pas normal (M)', METRIQUE_NORMAL.map(([d,p])=>metrique(d,p))],
  MF:  ['Métrique pas fin (MF)', METRIQUE_FIN.flatMap(([d,tous])=>tous.map(p=>metrique(d,p,true)))],
  BSW: ['Whitworth normal (BSW)', WHITWORTH_NORMAL.map(whitworth('BSW'))],
  BSF: ['Whitworth fin (BSF)', WHITWORTH_FIN.map(whitworth('BSF'))],
  GA:  ['Gaz G / BSP - classe A', GAZ.map(gaz('A'))],
  GB:  ['Gaz G / BSP - classe B', GAZ.map(gaz('B'))],
};
// Sans pige assez petite ou assez grosse, le filetage n'est pas proposé
Object.values(series).forEach(s=>{ s[1]=s[1].filter(f=>f.cotes && pigeConseillee(f.p,f.profil)); });

let choisi=null; // filetage pris dans la liste, null en saisie à la main

// --- Onglets ---
function ouvrirOnglet(evt, nomOnglet){
  document.querySelectorAll('.tabcontent').forEach(t=>t.style.display='none');
  document.querySelectorAll('.tablink').forEach(b=>b.classList.remove('active'));
  el(nomOnglet).style.display='block';
  evt.currentTarget.classList.add('active');
}

// --- Saisie ---
// Pas exact : 25,4 / filets par pouce est plus précis que la case arrondie
const pasSaisi = () => el('profil').value==='55' && nombre('filets')>0 ? 25.4/nombre('filets') : nombre('P');

function remplirTailles(){
  el('taille').innerHTML='<option value="">-- Sélectionner --</option>';
  series[el('serie').value][1].forEach(f=>el('taille').add(new Option(f.nom+f.detail,f.nom)));
}

function adapterProfil(){
  const p=el('profil').value;
  el('zoneFilets').style.display=p==='55' ? 'block' : 'none';
  el('btnPige').textContent=`Calculer la pige (W = ${PROFILS[p].ideal.toFixed(5).replace('.',',')} × P)`;
}

function mettreCotes(cotes){
  ['dmajmax','dmajmin','Emax','Emin'].forEach(id=>el(id).value=cotes ? mm(cotes[id]) : '');
}

// Liste des piges utilisables pour ce pas, avec la conseillée déjà choisie
function mettrePige(){
  const p=pasSaisi(), conseil=p>0 && pigeConseillee(p,el('profil').value);
  remplirSelectPige();
  el('w').value=conseil ? conseil[1] : '';
  synchroniserListePige();
}
function remplirSelectPige(){
  const p=pasSaisi(), profil=el('profil').value, conseil=p>0 && pigeConseillee(p,profil);
  const liste=p>0 ? PIGES.filter(x=>x===conseil || pigeValable(x[1],p,profil)) : PIGES;
  el('selectPige').innerHTML=`<option value="">${liste.length ? '-- Choisir dans la liste --' : '-- Aucune pige pour ce pas --'}</option>`;
  liste.forEach(x=>el('selectPige').add(new Option(`Pige ${x[0]} - ${x[1]} mm${x===conseil ? ' (conseillée)' : ''}`,x[1])));
}
function synchroniserListePige(){
  const w=nombre('w');
  el('selectPige').selectedIndex=Math.max(0,[...el('selectPige').options].findIndex(o=>o.value && Number(o.value)===w));
}
function choisirPige(){
  if(el('selectPige').value) el('w').value=el('selectPige').value;
  effacerResultat();
}

function appliquerTaille(){
  choisi=series[el('serie').value][1].find(f=>f.nom===el('taille').value) || null;
  if(!choisi) return;
  el('profil').value=choisi.profil;
  adapterProfil();
  el('M').value=mm(choisi.d);
  el('filets').value=choisi.filets || '';
  el('P').value=mm(choisi.p);
  mettreCotes(choisi.cotes);
  mettrePige();
  el('aideNorme').textContent='Cotes de la norme, modifiables.';
  effacerResultat();
}

// Diamètre, pas ou forme changés à la main : tout est recalculé, rien ne reste de l'ancien filetage
function saisieManuelle(){
  choisi=null;
  el('taille').value='';
  const d=nombre('M'), p=pasSaisi(), w=el('profil').value==='55';
  const complet=d>0 && p>0;
  const cotes=complet && p<d/2 ? (w ? cotesWhitworth(d,25.4/p) : cotesMetrique(d,p)) : null;
  mettreCotes(cotes);
  mettrePige();
  el('aideNorme').textContent=!complet ? '' : cotes
    ? `Cotes calculées selon la norme (${w ? 'BS 84, classe moyenne' : 'ISO, 6g'}), modifiables.`
    : 'Pas de tolérance en base pour ce diamètre et ce pas : entrez Emax et Emin.';
  effacerResultat();
}

// --- Calcul pige ---
function calculerPige(){
  const p=pasSaisi();
  if(!(p>0)){
    alert('Veuillez renseigner le pas P avant de calculer la pige.');
    return;
  }
  el('w').value=(PROFILS[el('profil').value].ideal*p).toFixed(3);
  synchroniserListePige();
  effacerResultat();
}

// --- Calcul principal ---
function calculer(){
  const M=nombre('M'), P=pasSaisi(), Emax=nombre('Emax'), Emin=nombre('Emin');
  const profil=el('profil').value;
  if(!(M>0)||!(P>0)||isNaN(Emax)||isNaN(Emin)){
    alert('Veuillez remplir tous les champs obligatoires !');
    return;
  }
  if(Emin>Emax){
    alert('Emin est plus grand que Emax.');
    return;
  }
  const wAuto=!(nombre('w')>0);
  if(wAuto) calculerPige();
  const w=nombre('w'), k=PROFILS[profil];
  const constante=k.kw*w-k.kp*P;
  const Mmax=(Emax+constante).toFixed(3), Mmin=(Emin+constante).toFixed(3);
  const dmajmax=nombre('dmajmax'), dmajmin=nombre('dmajmin');
  const filets=profil==='55' ? Number((25.4/P).toFixed(2)) : undefined;
  const nom=choisi ? choisi.nom : profil==='55' ? `Ø${M} W ${filets} f/p` : `M${M} P: ${P}`;

  const cote=n=>isNaN(n) ? 'non renseigné' : n.toFixed(3)+' mm';
  const details=`<strong>${nom}</strong><br>
    <strong>Diamètre de fil de pige ≈</strong> ${w} mm ${wAuto?'(calculé automatiquement)':''}<br>
    <strong>Diamètre majeur max ≈</strong> ${cote(dmajmax)}<br>
    <strong>Diamètre majeur min ≈</strong> ${cote(dmajmin)}`;
  const alerte=pigeValable(w,P,profil) ? '' : `<div class="alerte">Cette pige est trop ${w<k.ideal*P ? 'petite' : 'grosse'} pour ce pas : la mesure risque d'être fausse.</div>`;
  el('result').innerHTML=`<div class="big">Mmax: ${Mmax} mm</div><div class="big">Mmin: ${Mmin} mm</div>${details}${alerte}`;
  el('MmaxDisplay').innerText='Mmax : '+Mmax+' mm';
  el('MminDisplay').innerText='Mmin : '+Mmin+' mm';
  el('overlayInfo').innerHTML=details+alerte;

  const vide=n=>isNaN(n) ? '' : n;
  const item={nom,profil,filets,M,P:mm(P),w,Emax,Emin,dmajmax:vide(dmajmax),dmajmin:vide(dmajmin),Mmax,Mmin,wAuto,
              serie:choisi ? el('serie').value : undefined};
  const texte=texteHistorique(item);
  const data=lireHistorique();
  if(!data.some(h=>texteHistorique(h)===texte && h.dmajmax==item.dmajmax && h.dmajmin==item.dmajmin)){
    data.unshift(item); // le plus récent en haut
    ecrireHistorique(data);
    afficherHistorique();
  }
}

// Évite de laisser à l'écran le résultat d'anciennes valeurs
function effacerResultat(){
  el('result').innerHTML='Entrez les valeurs pour calculer.';
  el('MmaxDisplay').innerText='';
  el('MminDisplay').innerText='';
}

// --- Historique ---
const texteHistorique = h => `${h.nom || `M${h.M} P: ${h.P}`} → w≈ ${h.w} ${h.wAuto?'(auto)':''} | Mmax: ${h.Mmax} / Mmin: ${h.Mmin}`;

function rappeler(h){
  choisi=null;
  if(h.serie && series[h.serie]){
    el('serie').value=h.serie;
    remplirTailles();
    el('taille').value=h.nom;
    choisi=series[h.serie][1].find(f=>f.nom===h.nom) || null;
  }else el('taille').value='';
  el('profil').value=h.profil || '60'; // les anciennes lignes sont toutes en 60°
  adapterProfil();
  el('filets').value=h.filets || '';
  ['M','P','Emax','Emin','dmajmax','dmajmin'].forEach(id=>el(id).value=h[id]);
  remplirSelectPige();
  el('w').value=h.w;
  synchroniserListePige();
  el('aideNorme').textContent="Cotes reprises de l'historique.";
  calculer();
}

function afficherHistorique(){
  const zone=el('history');
  zone.innerHTML='';
  lireHistorique().forEach((item,i)=>{
    const ligne=document.createElement('div');
    const texte=document.createElement('span');
    texte.className='entry-text';
    texte.textContent=texteHistorique(item);
    texte.onclick=()=>rappeler(item);
    const suppr=document.createElement('span');
    suppr.className='delete-btn';
    suppr.textContent='❌';
    suppr.onclick=()=>{ const d=lireHistorique(); d.splice(i,1); ecrireHistorique(d); afficherHistorique(); };
    ligne.append(texte,suppr);
    zone.appendChild(ligne);
  });
}

function supprimerHistorique(){
  localStorage.removeItem('historique');
  afficherHistorique();
}

// --- Reset ---
function resetForm(){
  ['taille','M','filets','P','w'].forEach(id=>el(id).value='');
  saisieManuelle();
}

// --- Liste des piges ---
function afficherListePiges(){
  const filets=[...new Set([...WHITWORTH_NORMAL,...WHITWORTH_FIN,...GAZ].map(x=>x[1]))].sort((a,b)=>b-a);
  PIGES.forEach(x=>{
    const f=filets.filter(n=>pigeConseillee(25.4/n,55)===x);
    const li=document.createElement('li');
    li.innerHTML=`<div class="pige-nom">Pige ${x[0]} - Diamètre: ${x[1]} mm</div>
      <div class="pige-pas"><span class="label">Pas de:</span><span class="values">${x[2].join(' / ') || 'N/A'}</span></div>
      ${f.length ? `<div class="pige-pas"><span class="label">Whitworth:</span><span class="values">${f.join(' / ')} filets/pouce</span></div>` : ''}`;
    el('listePiges').appendChild(li);
  });
}

// --- Plein écran ---
function ajusterTailleTexte(e){
  const largeur=e.parentElement.offsetWidth-40;
  let taille=10;
  e.style.fontSize=taille+'px';
  while(e.scrollWidth<largeur && taille<500){ taille+=2; e.style.fontSize=taille+'px'; }
  if(e.scrollWidth>largeur) e.style.fontSize=(taille-2)+'px';
}
function ajusterResultat(){
  ajusterTailleTexte(el('MmaxDisplay'));
  ajusterTailleTexte(el('MminDisplay'));
}
el('result').onclick=function(){
  if(!el('MmaxDisplay').innerText) return;
  el('fullscreenResult').style.display='flex';
  ajusterResultat();
};
function fermerResult(){
  el('fullscreenResult').style.display='none';
}
window.addEventListener('resize',()=>{
  if(el('fullscreenResult').style.display==='flex') ajusterResultat();
});

// --- Démarrage ---
Object.entries(series).forEach(([cle,s])=>el('serie').add(new Option(s[0],cle)));
el('serie').onchange=()=>{ remplirTailles(); resetForm(); };
el('taille').onchange=appliquerTaille;
el('profil').onchange=()=>{ adapterProfil(); el('filets').value=''; saisieManuelle(); };
el('M').oninput=saisieManuelle;
el('P').oninput=()=>{ el('filets').value=''; saisieManuelle(); };
el('filets').oninput=()=>{ el('P').value=nombre('filets')>0 ? mm(25.4/nombre('filets')) : ''; saisieManuelle(); };
['dmajmax','dmajmin','Emax','Emin'].forEach(id=>el(id).oninput=effacerResultat);
el('w').oninput=()=>{ synchroniserListePige(); effacerResultat(); };
remplirTailles();
adapterProfil();
remplirSelectPige();
effacerResultat();
afficherListePiges();
afficherHistorique();

// --- Mode hors ligne ---
if('serviceWorker' in navigator){
  navigator.serviceWorker.register('service-worker.js').catch(err=>console.error('Erreur SW:',err));
}
