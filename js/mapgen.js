'use strict';
/*
  Generación del mapa
  1) Decodifica el TopoJSON de world-atlas (Natural Earth 1:110m) y rasteriza los países (Miller).
  2) Agrupa los países en ~45 territorios (zonas con muchos países pequeños = un solo territorio).
  3) Calcula para cada territorio: punto de etiqueta, vecinos y posibles conexiones
     (carretera, puente, barco o avión).
  Nota: en el resto del código MAP.countries son los TERRITORIOS.
*/
const MapGen = (function(){
  const LABEL_AR = 2.4;   // proporción ancho/alto de la caja de la ficha
  const W = 900, LAT_N = 84, LAT_S = -57;
  const D2R = Math.PI/180;
  const CPD = W/360;
  const EXCLUDE = new Set(['Antarctica','Fr. S. Antarctic Lands']);
  const BRIDGE_DEG = 2.2, BOAT_DEG = 12, PLANE_DEG = 400;   // en avión se llega a cualquier territorio del mundo
  const GREYS = ['#5c6068','#6d7179','#7d818a','#8e929a','#9fa3aa','#b0b3b9'];

  const TERRITORIES = [
    ['Canadá',['Canada']],
    ['Estados Unidos',['United States of America']],
    ['Groenlandia',['Greenland']],
    ['México',['Mexico']],
    ['Centroamérica',['Guatemala','Belize','Honduras','El Salvador','Nicaragua','Costa Rica','Panama']],
    ['Caribe',['Cuba','Bahamas','Haiti','Dominican Rep.','Jamaica','Puerto Rico','Trinidad and Tobago']],
    ['Gran Colombia',['Colombia','Venezuela','Ecuador','Guyana','Suriname']],
    ['Brasil',['Brazil']],
    ['Andes',['Peru','Bolivia','Chile']],
    ['Río de la Plata',['Argentina','Uruguay','Paraguay','Falkland Is.']],
    ['Islas Británicas',['United Kingdom','Ireland','Iceland']],
    ['Escandinavia',['Norway','Sweden','Finland','Denmark']],
    ['Iberia',['Spain','Portugal']],
    ['Francia y Benelux',['France','Belgium','Netherlands','Luxembourg','Switzerland']],
    ['Europa Central',['Germany','Poland','Czechia','Austria','Slovakia','Hungary']],
    ['Italia',['Italy']],
    ['Balcanes',['Slovenia','Croatia','Bosnia and Herz.','Serbia','Montenegro','Kosovo','Albania','Macedonia','Greece','Bulgaria']],
    ['Europa del Este',['Ukraine','Belarus','Moldova','Romania','Lithuania','Latvia','Estonia']],
    ['Rusia',['Russia']],
    ['Turquía y Cáucaso',['Turkey','Cyprus','N. Cyprus','Georgia','Armenia','Azerbaijan']],
    ['Oriente Próximo',['Syria','Iraq','Lebanon','Israel','Palestine','Jordan']],
    ['Arabia',['Saudi Arabia','Yemen','Oman','United Arab Emirates','Qatar','Kuwait']],
    ['Irán',['Iran']],
    ['Asia Central',['Kazakhstan','Uzbekistan','Turkmenistan','Kyrgyzstan','Tajikistan']],
    ['Afganistán y Pakistán',['Afghanistan','Pakistan']],
    ['India',['India','Nepal','Bhutan','Bangladesh','Sri Lanka']],
    ['China',['China','Taiwan']],
    ['Mongolia',['Mongolia']],
    ['Japón y Corea',['Japan','North Korea','South Korea']],
    ['Indochina',['Myanmar','Thailand','Laos','Cambodia','Vietnam']],
    ['Insulindia',['Indonesia','Malaysia','Brunei','Philippines','Timor-Leste','Papua New Guinea']],
    ['Australia',['Australia']],
    ['Oceanía',['New Zealand','Fiji','New Caledonia','Vanuatu','Solomon Is.']],
    ['Magreb',['Morocco','W. Sahara','Algeria','Tunisia']],
    ['Egipto y Libia',['Egypt','Libya']],
    ['Sahel',['Mauritania','Mali','Niger','Chad','Burkina Faso','Senegal','Gambia']],
    ['África Occidental',['Guinea','Guinea-Bissau','Sierra Leone','Liberia',"Côte d'Ivoire",'Ghana','Togo','Benin','Nigeria']],
    ['Sudán',['Sudan','S. Sudan']],
    ['Cuerno de África',['Ethiopia','Somalia','Somaliland','Djibouti','Eritrea']],
    ['África Oriental',['Kenya','Uganda','Tanzania','Rwanda','Burundi']],
    ['Congo',['Dem. Rep. Congo']],
    ['África Central',['Cameroon','Central African Rep.','Congo','Gabon','Eq. Guinea']],
    ['Angola y Mozambique',['Angola','Zambia','Malawi','Mozambique']],
    ['África Austral',['South Africa','Lesotho','eSwatini','Namibia','Botswana','Zimbabwe']],
    ['Madagascar',['Madagascar']],
  ];
  // celdas de un país que se reasignan a otro territorio (p. ej. la Guayana Francesa)
  const OVERRIDES=[{nation:'France', lonMax:-30, to:'Gran Colombia'}];

  function millerY(lat){ return 1.25*Math.log(Math.tan(Math.PI/4 + 0.4*lat*D2R)); }
  const YN = millerY(LAT_N), YS = millerY(LAT_S), SC = W/(2*Math.PI);
  const H = Math.round((YN-YS)*SC);
  function proj(lon, lat){ if(lat>89) lat=89; if(lat<-89) lat=-89; return [(lon+180)/360*W, (YN-millerY(lat))*SC]; }
  function latOf(y){ const Y=YN-y/SC; return (Math.atan(Math.exp(0.8*Y))-Math.PI/4)/0.4/D2R; }
  function lonOf(x){ return x/W*360-180; }
  function wdx(dx){ if(dx>W/2) dx-=W; else if(dx<-W/2) dx+=W; return dx; }
  function dist(ax,ay,bx,by){ const dx=wdx(bx-ax), dy=by-ay; return Math.sqrt(dx*dx+dy*dy); }

  function decode(topo){
    const tf = topo.transform;
    const arcs = topo.arcs.map(a=>{
      if(!tf) return a.map(p=>[p[0],p[1]]);
      let x=0,y=0; return a.map(p=>{ x+=p[0]; y+=p[1]; return [x*tf.scale[0]+tf.translate[0], y*tf.scale[1]+tf.translate[1]]; });
    });
    function ring(ids){ const out=[]; ids.forEach((id,k)=>{ const a=id<0? arcs[~id].slice().reverse() : arcs[id]; for(let i=(k?1:0);i<a.length;i++) out.push(a[i]); }); return out; }
    return topo.objects.countries.geometries.map(g=>{
      let polys=[];
      if(g.type==='Polygon') polys=[g.arcs.map(ring)];
      else if(g.type==='MultiPolygon') polys=g.arcs.map(p=>p.map(ring));
      return {name:(g.properties&&g.properties.name)||('País '+g.id), polys};
    });
  }
  function rasterPoly(cells, rings, ci){
    let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
    const pr = rings.map(r=>{
      const out=[]; let prev=null, off=0;
      for(const pt of r){
        const p=proj(pt[0],pt[1]); let x=p[0]+off;
        if(prev!==null){ if(x-prev>W/2){ off-=W; x-=W; } else if(x-prev<-W/2){ off+=W; x+=W; } }
        out.push([x,p[1]]); prev=x;
        if(x<minX)minX=x; if(x>maxX)maxX=x; if(p[1]<minY)minY=p[1]; if(p[1]>maxY)maxY=p[1];
      }
      return out;
    });
    const offs=[0]; if(minX<0) offs.push(W); if(maxX>W) offs.push(-W);
    const y0=Math.max(0,Math.floor(minY)), y1=Math.min(H-1,Math.ceil(maxY)); const xs=[];
    for(let y=y0;y<=y1;y++){
      const yc=y+0.5; xs.length=0;
      for(const r of pr) for(let i=0,n=r.length;i<n;i++){ const a=r[i], b=r[(i+1)%n];
        if((a[1]<=yc&&b[1]>yc)||(b[1]<=yc&&a[1]>yc)) xs.push(a[0]+(yc-a[1])/(b[1]-a[1])*(b[0]-a[0])); }
      xs.sort((a,b)=>a-b);
      for(let k=0;k+1<xs.length;k+=2) for(const off of offs){
        const xa=xs[k]+off, xb=xs[k+1]+off;
        const c0=Math.max(0,Math.ceil(xa-0.5)), c1=Math.min(W-1,Math.floor(xb-0.5));
        for(let x=c0;x<=c1;x++) cells[y*W+x]=ci;
      }
    }
  }

  function build(){
    const t0=performance.now();
    const feats = decode(window.WORLD_TOPO).filter(f=>!EXCLUDE.has(f.name));
    const NN=feats.length;
    const nat = new Int16Array(W*H).fill(-1);
    feats.forEach((f,ci)=>{ for(const poly of f.polys) rasterPoly(nat, poly, ci); });
    // países diminutos sin celdas
    const cnt=new Int32Array(NN); for(let i=0;i<W*H;i++) if(nat[i]>=0) cnt[nat[i]]++;
    feats.forEach((f,ci)=>{
      if(cnt[ci]) return;
      const ring=f.polys[0][0]; let sx=0,sy=0; ring.forEach(p=>{ const q=proj(p[0],p[1]); sx+=q[0]; sy+=q[1]; });
      const x0=((Math.floor(sx/ring.length)%W)+W)%W, y0=Util.clamp(Math.floor(sy/ring.length),0,H-1);
      for(let rad=0;rad<=4&&!cnt[ci];rad++) for(let dy=-rad;dy<=rad&&!cnt[ci];dy++) for(let dx=-rad;dx<=rad&&!cnt[ci];dx++){
        const x=((x0+dx)%W+W)%W, y=y0+dy; if(y<0||y>=H) continue;
        if(nat[y*W+x]===-1){ nat[y*W+x]=ci; cnt[ci]=1; }
      }
    });

    // ---------- países → territorios ----------
    const NT=TERRITORIES.length;
    const tOf=new Int16Array(NN).fill(-1);
    const byName=new Map(); TERRITORIES.forEach(([n,m],ti)=>m.forEach(x=>byName.set(x,ti)));
    feats.forEach((f,ci)=>{ if(byName.has(f.name)) tOf[ci]=byName.get(f.name); });
    // los que no estén en la lista: al territorio vecino con más frontera (o al más cercano)
    for(let guard=0;guard<10;guard++){
      const todo=feats.map((f,ci)=>ci).filter(ci=>tOf[ci]<0 && cnt[ci]);
      if(!todo.length) break;
      const votes=new Map();
      for(let y=0;y<H;y++) for(let x=0;x<W;x++){
        const a=nat[y*W+x]; if(a<0||tOf[a]>=0) continue;
        for(const [nx,ny] of [[(x+1)%W,y],[(x-1+W)%W,y],[x,y-1],[x,y+1]]){
          if(ny<0||ny>=H) continue; const b=nat[ny*W+nx]; if(b<0||tOf[b]<0) continue;
          const k=a*1000+tOf[b]; votes.set(k,(votes.get(k)||0)+1);
        }
      }
      let changed=false;
      todo.forEach(ci=>{ let best=-1,bv=0; for(let t=0;t<NT;t++){ const v=votes.get(ci*1000+t)||0; if(v>bv){ bv=v; best=t; } } if(best>=0){ tOf[ci]=best; changed=true; } });
      if(!changed){
        // por cercanía
        const cen=feats.map(()=>[0,0,0]);
        for(let i=0;i<W*H;i++){ const a=nat[i]; if(a<0) continue; cen[a][0]+=i%W; cen[a][1]+=(i/W)|0; cen[a][2]++; }
        todo.forEach(ci=>{ if(!cen[ci][2]) return; const ax=cen[ci][0]/cen[ci][2], ay=cen[ci][1]/cen[ci][2]; let best=0,bd=Infinity;
          feats.forEach((f,cj)=>{ if(tOf[cj]<0||!cen[cj][2]) return; const d=dist(ax,ay,cen[cj][0]/cen[cj][2],cen[cj][1]/cen[cj][2]); if(d<bd){ bd=d; best=tOf[cj]; } });
          tOf[ci]=best; });
      }
    }
    const cells=new Int16Array(W*H).fill(-1);
    for(let i=0;i<W*H;i++){ const a=nat[i]; if(a>=0) cells[i]=tOf[a]; }
    OVERRIDES.forEach(o=>{
      const ni=feats.findIndex(f=>f.name===o.nation), to=TERRITORIES.findIndex(t=>t[0]===o.to);
      if(ni<0||to<0) return;
      for(let i=0;i<W*H;i++) if(nat[i]===ni && lonOf(i%W+0.5)<=o.lonMax) cells[i]=to;
    });

    const countries=TERRITORIES.map(([n,m],ti)=>({i:ti, name:n, nameEs:n,
      members:feats.map((f,ci)=>tOf[ci]===ti? ((window.NAMES_ES&&window.NAMES_ES[f.name])||f.name) : null).filter(Boolean),
      idx:[], area:0, size:1}));
    const rowArea=new Float64Array(H);
    for(let y=0;y<H;y++){ const lat=latOf(y+0.5); rowArea[y]=Math.cos(lat*D2R)*Math.cos(0.8*lat*D2R); }
    for(let i=0;i<W*H;i++){ const c=cells[i]; if(c>=0){ countries[c].idx.push(i); countries[c].area+=rowArea[(i/W)|0]; } }

    // bordes: 1 = entre territorios / costa, 2 = frontera interna entre países del mismo territorio
    const border=new Uint8Array(W*H);
    const nb=countries.map(()=>new Map());
    for(let y=0;y<H;y++) for(let x=0;x<W;x++){
      const i=y*W+x, c=cells[i]; if(c<0) continue;
      for(const [nx,ny] of [[(x+1)%W,y],[(x-1+W)%W,y],[x,y-1],[x,y+1]]){
        if(ny<0||ny>=H) continue;
        const j=ny*W+nx, d=cells[j];
        if(d!==c){ border[i]=1; if(d>=0 && !nb[c].has(d)) nb[c].set(d,[(x+nx)/2+0.5,(y+ny)/2+0.5]); }
        else if(nat[j]!==nat[i] && border[i]!==1) border[i]=2;
      }
    }
    // distancia al borde del territorio (para la etiqueta)
    const dt=new Float32Array(W*H);
    for(let i=0;i<W*H;i++) dt[i]= cells[i]<0? 0 : (border[i]===1?1:1e9);
    for(let y=0;y<H;y++) for(let x=0;x<W;x++){
      const i=y*W+x, c=cells[i]; if(c<0) continue;
      if(x>0&&cells[i-1]===c) dt[i]=Math.min(dt[i],dt[i-1]+1);
      if(y>0&&cells[i-W]===c) dt[i]=Math.min(dt[i],dt[i-W]+1);
      if(x>0&&y>0&&cells[i-W-1]===c) dt[i]=Math.min(dt[i],dt[i-W-1]+1.414);
      if(x<W-1&&y>0&&cells[i-W+1]===c) dt[i]=Math.min(dt[i],dt[i-W+1]+1.414);
    }
    for(let y=H-1;y>=0;y--) for(let x=W-1;x>=0;x--){
      const i=y*W+x, c=cells[i]; if(c<0) continue;
      if(x<W-1&&cells[i+1]===c) dt[i]=Math.min(dt[i],dt[i+1]+1);
      if(y<H-1&&cells[i+W]===c) dt[i]=Math.min(dt[i],dt[i+W]+1);
      if(x<W-1&&y<H-1&&cells[i+W+1]===c) dt[i]=Math.min(dt[i],dt[i+W+1]+1.414);
      if(x>0&&y<H-1&&cells[i+W-1]===c) dt[i]=Math.min(dt[i],dt[i+W-1]+1.414);
    }
    // mayor rectángulo (proporción LABEL_AR:1) totalmente dentro del territorio, para la ficha y el nombre
    function labelBox(c, maxDt, sea, cap){
      const x0=c.bx0, y0=c.by0, w=c.bx1-x0+1, h=c.by1-y0+1, ww=w+1;
      const ps=new Int32Array(ww*(h+1));
      for(let y=0;y<h;y++){ let row=0; for(let x=0;x<w;x++){ { const v=cells[(y+y0)*W+x+x0]; if(v===c.i||(sea&&v<0)) row++; } ps[(y+1)*ww+x+1]=ps[y*ww+x+1]+row; } }
      const full=(xa,ya,xb,yb)=>{ if(xa<x0||ya<y0||xb>c.bx1||yb>c.by1) return false;
        const A=xa-x0, B=ya-y0, C2=xb-x0+1, D=yb-y0+1;
        return ps[D*ww+C2]-ps[B*ww+C2]-ps[D*ww+A]+ps[B*ww+A]===(C2-A)*(D-B); };
      const fits=(cx,cy,k)=>{ const hw=Math.round(k*LABEL_AR); return full(cx-hw,cy-k,cx+hw,cy+k); };
      let gx=0, gy=0; for(const i of c.idx){ gx+=i%W; gy+=(i/W)|0; } gx/=c.idx.length; gy/=c.idx.length;
      const cand= sea? c.idx.slice() : c.idx.filter(i=>dt[i]>=maxDt*0.45); const stride=Math.max(1,Math.ceil(cand.length/500));
      let bk=0, bx=Math.floor(c.lx), by=Math.floor(c.ly), bs=-1e9;
      for(let n=0;n<cand.length;n+=stride){
        const i=cand[n], cx=i%W, cy=(i/W)|0;
        let lo=0, hi=cap||Math.ceil(maxDt)+2; if(!fits(cx,cy,0)) continue;
        while(lo<hi){ const m=(lo+hi+1)>>1; if(fits(cx,cy,m)) lo=m; else hi=m-1; }
        const sc=lo*10-Math.hypot(cx-gx,cy-gy)*0.15;
        if(sc>bs){ bs=sc; bk=lo; bx=cx; by=cy; }
      }
      c.lx=bx+0.5; c.ly=by+0.5; c.tk=bk+0.5;
    }
    countries.forEach(c=>{
      let best=c.idx[0], bv=-1, bx0=W, bx1=0, by0=H, by1=0; const samp=[];
      for(const i of c.idx){
        const x=i%W, y=(i/W)|0;
        if(dt[i]>bv){ bv=dt[i]; best=i; }
        if(x<bx0)bx0=x; if(x>bx1)bx1=x; if(y<by0)by0=y; if(y>by1)by1=y;
        if(border[i]===1) samp.push(i);
      }
      c.lx=best%W+0.5; c.ly=((best/W)|0)+0.5;
      c.bx0=bx0; c.bx1=bx1; c.by0=by0; c.by1=by1;
      labelBox(c, bv);
      // archipiélagos y territorios muy finos: se permite que la ficha se apoye en el mar (nunca en otro país)
      if(c.tk<3) labelBox(c, bv, true, 4);
      const stride=Math.max(1,Math.ceil(samp.length/110));
      c.samp=[]; for(let k=0;k<samp.length;k+=stride){ const i=samp[k]; c.samp.push([i%W+0.5,((i/W)|0)+0.5]); }
      if(!c.samp.length) c.samp.push([c.lx,c.ly]);
      c.lat=latOf(c.ly); c.lon=lonOf(c.lx);
      c.land=[...nb[c.i].keys()];
    });

    function anchor(c, px, py){
      const C=countries[c]; let best=null, bs=-Infinity; const R=10;
      for(let dy=-R;dy<=R;dy++) for(let dx=-R;dx<=R;dx++){
        const y=Math.floor(py)+dy; if(y<0||y>=H) continue;
        const x=((Math.floor(px)+dx)%W+W)%W; const i=y*W+x;
        if(cells[i]!==c) continue;
        const s=Math.min(dt[i],4)*2 - Math.sqrt(dx*dx+dy*dy)*0.6;
        if(s>bs){ bs=s; best=[x+0.5,y+0.5]; }
      }
      return best || [C.lx,C.ly];
    }

    // ---------- conexiones posibles ----------
    const links=[]; const linkKey=new Map();
    const key=(a,b)=>a<b? a*1000+b : b*1000+a;
    function addLink(a,b,type,d,pa,pb){
      const k=key(a,b); if(linkKey.has(k)) return;
      const A=anchor(a,pa[0],pa[1]), B=anchor(b,pb[0],pb[1]);
      links.push({id:links.length,a,b,type,d,ax:A[0],ay:A[1],bx:B[0],by:B[1]}); linkKey.set(k,links.length-1);
    }
    countries.forEach(c=>{ nb[c.i].forEach((pt,d)=>{ if(c.i<d) addLink(c.i,d,'road',0,pt,pt); }); });
    for(let a=0;a<NT;a++) for(let b=a+1;b<NT;b++){
      if(linkKey.has(key(a,b))) continue;
      const A=countries[a], B=countries[b];
      let bd=Infinity, pa=null, pb=null;
      for(const p of A.samp) for(const q of B.samp){ const dx=wdx(q[0]-p[0]), dy=q[1]-p[1]; const d=dx*dx+dy*dy; if(d<bd){ bd=d; pa=p; pb=q; } }
      const deg=Math.sqrt(bd)/CPD;
      if(deg>PLANE_DEG) continue;
      let overland=false;
      for(let s=1;s<12;s++){ const t=s/12; const x=((Math.floor(pa[0]+wdx(pb[0]-pa[0])*t)%W)+W)%W, y=Math.floor(pa[1]+(pb[1]-pa[1])*t);
        const cc=cells[y*W+x]; if(cc>=0&&cc!==a&&cc!==b){ overland=true; break; } }
      const type = overland? 'plane' : deg<=BRIDGE_DEG? 'bridge' : deg<=BOAT_DEG? 'boat' : 'plane';
      // entre vecinos muy cercanos por tierra no tiene sentido el avión (hay carretera)
      if(type==='plane' && overland && deg<4) continue;
      addLink(a,b,type,deg,pa,pb);
    }
    for(let guard=0;guard<60;guard++){
      const comp=new Int32Array(NT).fill(-1); const comps=[];
      const adj=countries.map(()=>[]); links.forEach(L=>{ adj[L.a].push(L.b); adj[L.b].push(L.a); });
      for(let s=0;s<NT;s++){ if(comp[s]>=0) continue; const id=comps.length, list=[s]; comp[s]=id;
        for(let k=0;k<list.length;k++) for(const n of adj[list[k]]) if(comp[n]<0){ comp[n]=id; list.push(n); } comps.push(list); }
      if(comps.length<=1) break;
      comps.sort((x,y)=>x.length-y.length);
      const small=comps[0], cid=comp[small[0]]; let best=null, bd=Infinity;
      for(const a of small) for(let b=0;b<NT;b++){ if(comp[b]===cid) continue;
        for(const p of countries[a].samp) for(const q of countries[b].samp){ const d=dist(p[0],p[1],q[0],q[1]); if(d<bd){ bd=d; best=[a,b,p,q]; } } }
      if(!best) break;
      addLink(best[0],best[1],'plane',bd/CPD,best[2],best[3]);
    }
    countries.forEach(c=>c.links=[]);
    links.forEach(L=>{ countries[L.a].links.push(L.id); countries[L.b].links.push(L.id); });

    const order=countries.map(c=>c.i).sort((a,b)=>countries[b].land.length-countries[a].land.length);
    const gi=new Array(NT).fill(-1);
    order.forEach(ci=>{
      const used=new Set(countries[ci].land.map(j=>gi[j])); let pick=(ci*5)%GREYS.length;
      for(let t=0;t<GREYS.length;t++){ const cand=(pick+t)%GREYS.length; if(!used.has(cand)){ pick=cand; break; } }
      gi[ci]=pick; countries[ci].grey=GREYS[pick];
    });

    const ocean=new Uint8Array(W*H);
    for(let y=0;y<H;y++) for(let x=0;x<W;x++){
      const i=y*W+x; if(cells[i]>=0) continue; let shore=false;
      for(let dy=-1;dy<=1&&!shore;dy++) for(let dx=-1;dx<=1;dx++){ const yy=y+dy; if(yy<0||yy>=H) continue; if(cells[yy*W+(x+dx+W)%W]>=0){ shore=true; break; } }
      ocean[i]= shore? 2 : (((y%6===0)&&((x+y*2)%14<3))||((y%6===3)&&((x+y*2+7)%14<3)))? 1 : 0;
    }

    let sig=NT*7919+links.length; countries.forEach(c=>{ sig=(sig*31+c.idx.length)%2147483647; });
    const M={ W, H, cells, border, ocean, countries, links, linkKey, key, latOf, lonOf, proj, dist, wdx,
      sig:'v4-'+NT+'-'+sig, buildMs:Math.round(performance.now()-t0) };
    const types={road:0,bridge:0,boat:0,plane:0}; links.forEach(L=>types[L.type]++);
    console.log(`[mapa] ${NT} territorios · conexiones posibles: ${JSON.stringify(types)} · ${M.buildMs} ms`);
    return M;
  }
  return { build };
})();
