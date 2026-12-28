'use strict';
// Sprites pixel art definidos como texto. 'p' = color del jugador, 'P' = color del jugador oscurecido.
const SPR = (function(){
  const PAL = {
    k:'#1a1a2e', w:'#f5f5f5', l:'#c3c9d1', d:'#6b7280', y:'#f7d84a', o:'#d98e1f', g:'#4cc35b', G:'#237a3b',
    b:'#8b5a2b', n:'#5e3a1a', B:'#4aa3e0', N:'#1f5f99', s:'#f1c27d', r:'#e74c3c', R:'#9b1c1c', c:'#9fe3ff', e:'#ffffff', a:'#ffef9a'
  };
  const DATA = {
    food:[
      "..y..y..",
      ".yoy.oy.",
      "..oy.yo.",
      ".y.oyo..",
      "..y.oy..",
      "...goy..",
      "...g....",
      "..gg....",
    ],
    wood:[
      "...gg...",
      "..gggg..",
      ".ggGggg.",
      "gggggGgg",
      ".gGgggg.",
      "..gggg..",
      "...bb...",
      "..nbbn..",
    ],
    metal:[
      "........",
      "...ww...",
      "..wlllw.",
      ".wlllllw",
      "wllllldd",
      "dlllldd.",
      ".dddd...",
      "........",
    ],
    energy:[
      "....yy..",
      "...yyo..",
      "..yyo...",
      ".yyyyyy.",
      "..oyyo..",
      "...yo...",
      "..yo....",
      ".y......",
    ],
    gold:[
      "..oooo..",
      ".oyyyyo.",
      "oyywyyyo",
      "oywyyoyo",
      "oyyyyoyo",
      "oyyyyyyo",
      ".oyyyyo.",
      "..oooo..",
    ],
    soldier:[
      "..PPP...",
      ".PPPPP..",
      "..sss...",
      "..sss..l",
      ".ppppp.l",
      "p.ppp.ll",
      "..p.p..l",
      ".kk.kk..",
    ],
    city:[
      "....ww..",
      "....wl..",
      ".ww.wl..",
      ".wl.wlww",
      "wwlwwlwl",
      "wylwylwl",
      "wwlwwlwl",
      "dddddddd",
    ],
    fort:[
      "l.l..l.l",
      "llll.lll",
      "llllllll",
      ".lldlll.",
      ".llllll.",
      ".ll..ll.",
      ".lkkkkl.",
      "dddddddd",
    ],
    port:[
      "...BB...",
      "..B..B..",
      "...BB...",
      ".BBBBBB.",
      "...BB...",
      "B..BB..B",
      "BB.BB.BB",
      ".BBBBBB.",
    ],
    monu:[
      "...yy...",
      "...yo...",
      "..yyoo..",
      "..yyoo..",
      "..yyoo..",
      ".yyyooo.",
      "llllllll",
      "dddddddd",
    ],
    lock:[
      "..llll..",
      ".l....l.",
      ".l....l.",
      "yyyyyyyy",
      "yyykkyyy",
      "yyykkyyy",
      "yyyyyyyy",
      "oooooooo",
    ],
    star:[
      "...yy...",
      "...yy...",
      "yyyyyyyy",
      ".yyyyyy.",
      "..yyyy..",
      ".yyooyy.",
      "yy....yy",
      "........",
    ],
    flag:[
      "kpppp...",
      "kpppPp..",
      "kppppp..",
      "kpPpp...",
      "k.......",
      "k.......",
      "k.......",
      "kk......",
    ],
    shield:[
      "BBBBBBBB",
      "BcccccNB",
      "BcwwccNB",
      "BcwcccNB",
      ".BccccB.",
      ".BccNNB.",
      "..BcNB..",
      "...BB...",
    ],
    hammer:[
      ".dddd...",
      "dllldd..",
      "dllldd..",
      ".dddd...",
      "...bb...",
      "....bb..",
      ".....bb.",
      "......bb",
    ],
    boat:[
      "...w....",
      "...ww...",
      "...www..",
      "...wwww.",
      "...b....",
      "nbbbbbbn",
      ".nbbbbn.",
      "..nnnn..",
    ],
    arrow:[
      "...gg...",
      "..gggg..",
      ".gggggg.",
      "gggggggg",
      "..gggg..",
      "..gggg..",
      "..gggg..",
      "..GGGG..",
    ],
    bank:[
      "...yy...",
      "..yyyy..",
      ".yyyyyy.",
      "oooooooo",
      ".w.w.w.w",
      ".w.w.w.w",
      ".w.w.w.w",
      "dddddddd",
    ],
    plane:[
      "........",
      "...ll...",
      "....ll..",
      "lwwwwwwc",
      "lllllllw",
      "....ll..",
      "...ll...",
      "........",
    ],
    truck:[
      "........",
      "........",
      "pppp....",
      "ppppllc.",
      "pppplllc",
      "ppppllll",
      ".kk...kk",
      "........",
    ],
    bandit:[
      "..kkkk..",
      ".kkkkkk.",
      "kkkkkkkk",
      "kwwkkwwk",
      "kkkkkkkk",
      ".ksssk..",
      ".kkkkkk.",
      "kkkkkkkk",
    ],
    boom:[
      "r..y..r.",
      ".r.yy.r.",
      "..yaay..",
      "yyaeeayy",
      "..yaay..",
      ".r.yy.r.",
      "r..y..r.",
      "........",
    ],
  };
  const cache = new Map();
  function get(name, color){
    const key=name+'|'+(color||'');
    let cv=cache.get(key); if(cv) return cv;
    const rows=DATA[name]||DATA.star; const h=rows.length, w=rows[0].length;
    cv=document.createElement('canvas'); cv.width=w; cv.height=h;
    const ctx=cv.getContext('2d');
    const pc=color||'#e74c3c';
    for(let y=0;y<h;y++) for(let x=0;x<w;x++){
      const ch=rows[y][x]; if(ch==='.') continue;
      ctx.fillStyle = ch==='p'? pc : ch==='P'? Util.shade(pc,-0.45) : (PAL[ch]||'#f0f');
      ctx.fillRect(x,y,1,1);
    }
    cache.set(key,cv); return cv;
  }
  // dibuja centrado en (x,y) con escala entera
  function draw(ctx, name, x, y, scale, color){
    const c=get(name,color); const w=c.width*scale, h=c.height*scale;
    ctx.drawImage(c, Math.round(x-w/2), Math.round(y-h/2), w, h);
  }
  const urlCache=new Map();
  function url(name, color, scale){
    scale=scale||3; const key=name+'|'+(color||'')+'|'+scale;
    if(urlCache.has(key)) return urlCache.get(key);
    const c=get(name,color); const cv=document.createElement('canvas'); cv.width=c.width*scale; cv.height=c.height*scale;
    const x=cv.getContext('2d'); x.imageSmoothingEnabled=false; x.drawImage(c,0,0,cv.width,cv.height);
    const u=cv.toDataURL(); urlCache.set(key,u); return u;
  }
  function img(name, size, color){
    return `<img class="px" src="${url(name,color,3)}" width="${size||18}" height="${size||18}" alt="">`;
  }
  // caras de dado pixeladas (para el panel)
  const dieCache={};
  function dieUrl(v, red){
    const key=v+(red?'r':'');
    if(dieCache[key]) return dieCache[key];
    const cv=document.createElement('canvas'); cv.width=11; cv.height=11; const x=cv.getContext('2d');
    x.fillStyle=red?'#7a1010':'#555'; x.fillRect(1,0,9,11); x.fillRect(0,1,11,9);
    x.fillStyle=red?'#e74c3c':'#f4f4f4'; x.fillRect(1,1,9,9);
    x.fillStyle=red?'#fff':'#1a1a2e';
    const P={1:[[5,5]],2:[[2,2],[8,8]],3:[[2,2],[5,5],[8,8]],4:[[2,2],[8,2],[2,8],[8,8]],5:[[2,2],[8,2],[5,5],[2,8],[8,8]],6:[[2,2],[8,2],[2,5],[8,5],[2,8],[8,8]]};
    (P[v]||[]).forEach(([a,b])=>x.fillRect(a,b,1,1));
    const big=document.createElement('canvas'); big.width=33; big.height=33; const bx=big.getContext('2d'); bx.imageSmoothingEnabled=false; bx.drawImage(cv,0,0,33,33);
    return dieCache[key]=big.toDataURL();
  }
  return { get, draw, url, img, dieUrl, DATA };
})();
