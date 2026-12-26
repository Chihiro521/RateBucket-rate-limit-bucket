import { TAU, clamp, unit, mix, lerp, silk, ease, glide, fade, star, circle, line, noise, light, ink } from "./paint.js";

export function fly(a,b,t,bend=0) {
  const u=Math.sin(t*Math.PI);
  const dx=b[0]-a[0],dy=b[1]-a[1],d=Math.hypot(dx,dy)||1;
  return [mix(a[0],b[0],t)-dy/d*u*bend,mix(a[1],b[1],t)+dx/d*u*bend];
}

// Stable vector cursor. The tip is (0,0) in all states, even during press.
const cursorPath=new Path2D("M0 0 Q-2 -2 -2 2 L 1 54 Q 1 59 5 56 L16 45 L26 65 Q28 69 32 67 L40 63 Q43 61 41 57 L31 38 L47 38 Q53 38 49 34 Z");
export function pointer(c,pt,{alpha=1,press=-100,tilt=0,size=1,glow=0}={}) {
  const [x,y]=pt;
  const near = Math.exp(-((press/4)**2));
  fade(c,alpha,()=>{
    if(press>=0&&press<27){
      const r=glide(press,0,29);
      fade(c,(1-r)**.48,()=>{
        circle(c,x,y,16+52*r,null,"#e8a743",5*(1-r)+1);
        circle(c,x,y,9+34*r,"#f8bf5427");
      });
    }
    if(glow>0)light(c,x,y,glow*70,"#fabb5359");
    c.translate(x,y);
    const s=size*(1-.19*near+.048*Math.exp(-(((press-7)/3.6)**2)));
    c.rotate(tilt);
    c.scale(s,s);
    c.shadowColor="#07193485";c.shadowOffsetY=5;c.shadowBlur=11;
    c.lineJoin="round";c.fillStyle=ink;c.lineWidth=6.8;c.strokeStyle="#fffefa";
    c.stroke(cursorPath);
    c.shadowColor="transparent";
    c.fill(cursorPath);
    line(c,[[4,12],[5,42]],"#63809a",1.7);
  });
}

export function accent(c,x,y,f,color,flip=false,s=1) {
  fade(c,ease(f,0,5)-ease(f,28,42),()=>{
    c.translate(x,y);c.scale(flip?-s:s,s);
    for(let i=0;i<3;i++) {
      const h = glide(f,i*2,19+i*2),a=-1.03+i*.48;
      const length = [46,64,40][i];
      c.lineCap="round";c.lineWidth=10;
      const u=24+ease(f,19,44)*30,v=u+length*h;
      line(c,[[Math.cos(a)*u,Math.sin(a)*u],[Math.cos(a)*v,Math.sin(a)*v]],color,9-i);
    }
  });
}

export function burst(c,center,f,scale=1,amount=42,big=false,keepClear) {
  if(f<0||f>122)return;
  const [cx,cy]=center, rnd=noise(big?378:124);
  const z=scale;
  const a=glide(f,0,39);
  fade(c,(1-ease(f,0,28))*(keepClear ? .33 : .90),()=>{
    light(c,cx,cy,Math.max(2,z*(92+a*296)),"#ffd166fa");
    if(!keepClear)light(c,cx,cy,Math.max(2,z*(40+80*a)),"#fffefeff");
  });
  for(let i=0;i<(big?3:1);i++){
    const n=glide(f,0,25+i*10);
    fade(c,(1-n)**.52,()=>{
      circle(c,cx,cy,12+z*(125+i*52)*n,null,i===1?"#fffcf1":"#f3b340",z*(5-3*n));
    });
  }
  for(let i=0;i<amount;i++) {
    const angle=TAU*(i/amount+(rnd()-.5)*.1), reach=rnd()**.8;
    const r=2+rnd()**2*16, life=34+rnd()*53, delay=rnd()*7;
    const t=unit(f,delay,life+delay);
    const drop=38+145*rnd(), spin=(rnd()-.5)*9;
    if(!t || t>=1)continue;
    const k=1-(1-t)**3;
    const v=z*(64+reach*(big?460:210))*k;
    const x=cx+v*Math.cos(angle), y=cy+v*Math.sin(angle)+z*drop*t*t;
    const color=["#ed9e2b","#fff5d2","#fde0a3","#d98637","#fffaf2","#f4b749"][i%6];
    // Leave a clear ellipse around the eyes even at the widest burst.
    const opacity = keepClear ? ease(Math.hypot((x-keepClear.x)/keepClear.rx,(y-keepClear.y)/keepClear.ry),.96,1.43) : 1;
    fade(c,opacity*Math.min(1,t*17)*(1-ease(t,.28,1)),()=>{
      if (i%5===0) {
        c.save();c.translate(x,y);c.rotate(angle+spin*k);
        c.fillStyle=color;c.fillRect(-r*.36*z,-r*.73*z,r*.72*z,r*1.46*z);c.restore();
      } else if(i%4===1)circle(c,x,y,r*.34*z,color);
      else star(c,x,y,r*z*(1-.33*t),color,t*spin*.54,1.23);
    });
  }
}
export function gleam(c,x,y,r,f,color="#ffdc7c") {
  const k=ease(f,0,10)-ease(f,10,31);
  if(k<=0)return;
  light(c,x,y,r*k*1.87,"#ffb73a86");
  star(c,x,y,r*k,color,f*.015,1.38);
  star(c,x,y,r*k*.57,"white",f*.015,1.38);
}
export function hearts(c,x,y,f) {
  for(let i=0;i<5;i++) {
    const t=unit(f-i*8,0,65);
    fade(c,(1-ease(t,.42,1))*ease(t,0,.15),()=>{
      c.translate(x-50+i*35+Math.sin(5*t+i)*33,y-158*t+i*10);
      c.rotate(.5*Math.sin(i+.5+t));
      const z=1.4-.8*t-.27*(i%3);
      c.scale(z,z);
      c.fillStyle=["#e48768","#eeae53","#d66e64"][i%3];
      c.fill(new Path2D("M0 15 C-30 -4 -8 -22 0 -9 C11 -22 26 -4 0 15"));
    });
  }
}
// A double curve of gilt-edged paper hides a change of framing, so the
// outgoing and incoming scene are never seen as a transparent double image.
export function turn(c,f,cut,reverse=false) {
  const t=unit(f,cut-16,cut+17);
  if(t<=0||t>=1)return;
  const p=(t-.49)*2;
  c.save();
  if(reverse){c.translate(1920,0);c.scale(-1,1);}
  c.translate(960+p*2680,540);
  c.rotate(-.34);
  const draw=(dx,w,color) => {
    c.beginPath();
    c.moveTo(dx-w,-1300);
    c.bezierCurveTo(dx-w-300,-340,dx-w+270,400,dx-w,1300);
    c.lineTo(dx+w,1300);
    c.bezierCurveTo(dx+w+300,580,dx+w-350,-300,dx+w,-1300);
    c.closePath();c.fillStyle=color;c.fill();
  };
  const band=1260*(1-.77*Math.abs(p));
  draw(0,band+26,"#d9a863");
  draw(0,band,"#fff2da");
  draw(-30,band*.9,"#f0ce8e");
  draw(0,band*.768,"#223b57");
  for(let i=-5;i<=5;i++){
    star(c,64*Math.sin(i*.65),i*160, i===0 ? 69:10+(i%3)**2*7, i===0?"#fff5d8":"#f7c879",.1+f*.003,1.18);
  }
  c.restore();
}
