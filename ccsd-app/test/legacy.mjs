/* Excerpt of the v1 app, kept as the reference the new engine is tested against. */
let LANG='en';const L=(a,e)=>e;const S={products:[],user:{username:'t'}};
const N=v=>v==null||v===''||isNaN(v)?0:Number(v);
const blank=v=>v==null||v==='';
function sha256(ascii){
  const rr=(v,a)=>(v>>>a)|(v<<(32-a));const mp=Math.pow,ml=mp(2,32);let res='';const words=[];
  ascii=unescape(encodeURIComponent(ascii));const bl=ascii.length*8;
  let hash=sha256.h=sha256.h||[],k=sha256.k=sha256.k||[],pl=k.length;const isC={};
  for(let c=2;pl<64;c++){if(!isC[c]){for(let i=0;i<313;i+=c)isC[i]=c;hash[pl]=(mp(c,.5)*ml)|0;k[pl++]=(mp(c,1/3)*ml)|0}}
  hash=hash.slice(0,8);ascii+='\x80';while(ascii.length%64-56)ascii+='\x00';
  for(let i=0;i<ascii.length;i++){const j=ascii.charCodeAt(i);words[i>>2]|=j<<((3-i)%4)*8}
  words[words.length]=((bl/ml)|0);words[words.length]=bl;
  for(let j=0;j<words.length;){const w=words.slice(j,j+=16),oh=hash;hash=hash.slice(0,8);
    for(let i=0;i<64;i++){const w15=w[i-15],w2=w[i-2],a=hash[0],e=hash[4];
      const t1=hash[7]+(rr(e,6)^rr(e,11)^rr(e,25))+((e&hash[5])^((~e)&hash[6]))+k[i]+(w[i]=(i<16)?w[i]:(w[i-16]+(rr(w15,7)^rr(w15,18)^(w15>>>3))+w[i-7]+(rr(w2,17)^rr(w2,19)^(w2>>>10)))|0);
      const t2=(rr(a,2)^rr(a,13)^rr(a,22))+((a&hash[1])^(a&hash[2])^(hash[1]&hash[2]));
      hash=[(t1+t2)|0].concat(hash);hash[4]=(hash[4]+t1)|0}
    for(let i=0;i<8;i++)hash[i]=(hash[i]+oh[i])|0}
  for(let i=0;i<8;i++)for(let j=3;j+1;j--){const b=(hash[i]>>(j*8))&255;res+=((b<16)?0:'')+b.toString(16)}
  return res;
}
function hashPw(pw,salt){let h=sha256(salt+':'+pw);for(let i=0;i<3000;i++)h=sha256(h+salt);return h}
const activeProducts=()=>S.products.filter(p=>p.active).sort((a,b)=>a.order-b.order);
const ALL_FIELDS=['bo','po','ndH','ndS','ndC','iH','iS','iC','lkd','kd','dpt','ilo','rg','rd','rp','rf','rm','rn','grn','dep','nb','np'];
const DEF_CFG={crit:25,rop:250,kpi:10,auditHigh:1000,auditMed:100};
let CFG={...DEF_CFG};
const sumArr=a=>(a||[]).reduce((s,v)=>s+N(v),0);
const RET_F=['rg','rd','rp','rf','rm','rn'];
function calcSku(r){r=r||{};
  const ndH=N(r.ndH),ndS=N(r.ndS),ndC=N(r.ndC),D=ndH+ndS+ndC;                    // Next-Day Wave = Horeca + Safia + CSD
  const iH=N(r.iH),iS=N(r.iS),iC=N(r.iC),lkdT=sumArr(r.lkd),kdT=sumArr(r.kd),dpT=sumArr(r.dpt);
  const E=iH+iS+iC+lkdT+kdT+dpT;                                                  // Intra-Day GI
  const F=N(r.bo),G=N(r.po);
  const H=blank(r.po)?0:G-F;                                                      // Cycle count variance
  const R2=iH+iS+iC,ilo=N(r.ilo),I=ilo+R2;                                        // Intra-day total load = LoadOut + 2nd load
  const J=N(r.rg)+N(r.rd),K=N(r.rd);                                              // Sales return (GatePass total), damage
  const Lp=I===0?0:(I-J)/I;                                                       // Sales %
  const M=N(r.grn),Nd=N(r.dep);
  const O=F-D-E+M+J-Nd;                                                           // Closing Book SOH (ERP)
  const P=G-D+M-E+J-Nd;                                                           // Closing Physical SOH
  // Return variance report (Return_Variance workbook)
  const retHas=RET_F.some(f=>!blank(r[f]));
  const vPhys=blank(r.rp)?null:N(r.rp)-J,vFs=blank(r.rf)?null:N(r.rg)-N(r.rf),vMorn=blank(r.rm)?null:N(r.rm)-N(r.rg),vNight=blank(r.rn)?null:N(r.rn)-N(r.rg),vMN=blank(r.rm)||blank(r.rn)?null:N(r.rm)-N(r.rn);
  const retAbs=[vPhys,vFs,vMorn,vNight,vMN].reduce((s,v)=>s+Math.abs(N(v)),0);   // a blank side shows as pending, not as a variance
  const bookVar=blank(r.nb)?null:N(r.nb)-O,physVar=blank(r.np)?null:N(r.np)-P;
  const st=v=>v==null?'pending':v===0?'matched':v>0?'surplus':'shortage';
  const rep=P<=0?'stockout':P<=CFG.crit?'critical':P<=CFG.rop?'reorder':'healthy';
  const aH=Math.abs(H),audit=aH>=CFG.auditHigh?'high':aH>=CFG.auditMed?'medium':'ok';
  return {D,E,F,G,H,I,J,K,L:Lp,M,N:Nd,O,P,ndH,ndS,ndC,iH,iS,iC,lkdT,kdT,dpT,R2,ilo,retHas,vPhys,vFs,vMorn,vNight,vMN,retAbs,
    bookVar,physVar,bookSt:st(bookVar),physSt:st(physVar),counted:!blank(r.po),rep,audit,gi:D+E};
}
const rowHas=r=>!!r&&Object.keys(r).some(k=>{const v=r[k];return Array.isArray(v)?v.some(z=>!blank(z)):!blank(v)});
const dayHas=d=>!!d&&!!d.data&&Object.values(d.data).some(rowHas);
function calcDay(day){
  const rows=activeProducts().map(p=>{const r=(day&&day.data&&day.data[p.code])||{};return {p,r,c:calcSku(r)}});
  const t={};['D','E','I','J','K','M','N','O','P','H','ndH','ndS','ndC','iH','iS','iC','lkdT','kdT','dpT','ilo','R2'].forEach(k=>t[k]=rows.reduce((s,x)=>s+x.c[k],0));
  t.L=t.I===0?0:(t.I-t.J)/t.I;
  t.neg=rows.filter(x=>x.c.P<0);t.oos=rows.filter(x=>x.c.P<=CFG.kpi);
  const counted=rows.filter(x=>x.c.counted);t.cntMatched=counted.filter(x=>x.c.H===0).length;t.cntVar=counted.length-t.cntMatched;t.cntNot=rows.length-counted.length;
  t.ira=counted.length?t.cntMatched/counted.length:null;
  const cnt=(k,v)=>rows.filter(x=>x.c[k]===v).length;
  t.book={m:cnt('bookSt','matched'),v:cnt('bookSt','surplus')+cnt('bookSt','shortage'),p:cnt('bookSt','pending')};
  t.phys={m:cnt('physSt','matched'),v:cnt('physSt','surplus')+cnt('physSt','shortage'),p:cnt('physSt','pending')};
  t.rep={healthy:cnt('rep','healthy'),reorder:cnt('rep','reorder'),critical:cnt('rep','critical'),stockout:cnt('rep','stockout')};
  t.ret=rows.filter(x=>x.c.retHas);t.retM=t.ret.filter(x=>x.c.retAbs===0).length;t.retV=t.ret.length-t.retM;
  ['vPhys','vFs','vMorn','vNight','vMN'].forEach(k=>t[k]=t.ret.reduce((s,x)=>s+x.c[k],0));
  RET_F.forEach(f=>t[f]=rows.reduce((s,x)=>s+N(x.r[f]),0));
  t.groups={};rows.forEach(x=>{const g=t.groups[x.p.cat]||(t.groups[x.p.cat]={n:0,P:0,O:0,gi:0,ret:0});g.n++;g.P+=x.c.P;g.O+=x.c.O;g.gi+=x.c.gi;g.ret+=x.c.J});
  t.active=rows.length;t.filled=rows.filter(x=>rowHas(x.r)).length;
  return {rows,t};
}
/* 5 Gallon full & empty (stored as the special row "__g5" so it syncs, merges and undoes like any SKU) */
const G5='__g5';
function calcG5(day){const g=(day&&day.data&&day.data[G5])||{};const sku=activeProducts().find(p=>/5\s*gallon/i.test(p.name));const r=sku?((day.data||{})[sku.code]||{}):{};
  const full=[[L('جرد المخزون','Stock count'),g.fcp,g.fcg,g.fcs],[L('المرتجع','Return'),r.rp,blank(r.rg)&&blank(r.rd)?null:N(r.rg)+N(r.rd),r.rf],[L('الإنتاج','Production'),g.fpp,g.fpg,g.fps]].map(([l,p,gp,s])=>({l,p,gp,s,v:blank(p)&&blank(s)?null:N(p)-N(s)}));
  const empty=[[L('جرد المخزون','Stock count'),g.ecp,g.ecg,g.ecs,'ps'],[L('المرتجع','Return'),g.erp,g.erg,g.ers,'gs'],[L('الإنتاج','Production'),g.epp,g.epg,g.eps,'ps']].map(([l,p,gp,s,k])=>({l,p,gp,s,v:k==='gs'?(blank(gp)&&blank(s)?null:N(gp)-N(s)):(blank(p)&&blank(s)?null:N(p)-N(s))}));
  return {full,empty,has:rowHas(g)}}
function mergeDay(a,b){if(!a)return b;if(!b)return a;
  const out={date:a.date,data:{},ts:{},updatedAt:Math.max(a.updatedAt||0,b.updatedAt||0)};
  out.updatedBy=(a.updatedAt||0)>=(b.updatedAt||0)?a.updatedBy:b.updatedBy;
  const ad=a.data||{},bd=b.data||{},at=a.ts||{},bt=b.ts||{};
  for(const c of new Set([...Object.keys(ad),...Object.keys(bd)])){const ra=ad[c]||{},rb=bd[c]||{},ta=at[c]||{},tb=bt[c]||{};const r={},t={};
    for(const f of new Set([...Object.keys(ra),...Object.keys(rb)])){
      const x=f in ra?(ta[f]??(a.updatedAt||0)):-1,y=f in rb?(tb[f]??(b.updatedAt||0)):-1;
      if(y>x){r[f]=rb[f];t[f]=y}else{r[f]=ra[f];t[f]=x}}
    out.data[c]=r;out.ts[c]=t}
  return out}


function daySummary(day){const {rows,t}=calcDay(day);
  return {gi:t.D+t.E,wave:t.D,load:t.I,ret:t.J,dmg:t.K,grn:t.M,dep:t.N,P:t.P,O:t.O,neg:t.neg.length,
    sku:Object.fromEntries(rows.map(x=>[x.p.code,{gi:x.c.D+x.c.E,ret:x.c.J,dmg:x.c.K,grn:x.c.M,P:x.c.P}]))}}
export {S,sha256,hashPw,calcSku,calcDay,calcG5,mergeDay,daySummary};
