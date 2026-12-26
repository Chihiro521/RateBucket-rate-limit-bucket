import { canvas, TAU, H, W, mix, noise, circle, light, star, fade, spots, line } from "./paint.js";

// Gouache skies, stitched orbital arcs and a row of small lamps. The layers
// travel at different speeds as the camera moves from the chip to the panel.
const cache = new Map();
const pad = 170, wide = W+pad*2, high = H+pad*2;
function grain(c,seed) {
  const g = canvas(360,360), image = g.createImageData(360,360);
  const rand = noise(seed);
  for(let j=0;j<image.data.length;j+=4) {
    const v = (rand()+rand()+rand())/3;
    image.data[j]=image.data[j+1]=image.data[j+2]=v>.5?255:20;
    image.data[j+3]=Math.abs(v-.5)*39;
  }
  g.putImageData(image,0,0);
  c.fillStyle=c.createPattern(g.canvas,"repeat");
  c.fillRect(0,0,wide,high);
}
function wash(night) {
  const c=canvas(wide,high), rand=noise(night?234:518);
  const grad=c.createLinearGradient(450,0,1140,high);
  const stops=night?["#101e3a","#1e3552","#2c4b68","#637c8e"]:["#f2dec1","#fff9ee","#fff8e7","#f2cd93"];
  for(let i=0;i<4;i++)grad.addColorStop([0,.36,.69,1][i],stops[i]);
  c.fillStyle=grad;c.fillRect(0,0,wide,high);
  light(c,wide*.63,high*.36,800,night?"#648aa341":"#fffefaee");
  light(c,wide*.12,high*.44,930,night?"#09183250":"#fffbf4d6");
  for(let i=0;i<380;i++) {
    const x=rand()*wide,y=rand()*high,r=18+rand()**2*200;
    light(c,x,y,r,night?(i%3?"#b9e4ff05":"#1620391b"):(i%3?"#fffdf30d":"#c4814706"));
  }
  if (night) {
    for(let i=0;i<1900;i++) {
      const x=rand()*wide, y=rand()*high, z=rand();
      fade(c,z*.68,()=>circle(c,x,y,.16+rand()**5*1.9,i%4?"#f8e4bd":"#f7ffff"));
    }
  } else {
    for(let i=0;i<630;i++) {
      const x=rand()*wide,y=rand()*high;
      circle(c,x,y,rand()**3*2.55+.3,"#ac652423");
    }
  }
  grain(c,124);spots(c,663,46000,wide,high,night?.08:.063);
  return c.canvas;
}
function cloudBank(night) {
  const c=canvas(wide,high);
  c.translate(pad,pad);
  const rand=noise(256);
  const cloud=(x,y,w,alpha)=>{
    c.save();c.translate(x,y);c.scale(w/900,w/900);
    c.globalAlpha=alpha;
    const gradient=c.createLinearGradient(0,20,0,250);
    gradient.addColorStop(0,night?"#95b5c6":"#fffdf7");
    gradient.addColorStop(1,night?"#b3c2d000":"#fffdf700");
    c.beginPath();c.moveTo(0,98);
    let px=0,py=98;
    for(let j=0;j<17;j++) {
      const dx=20+rand()*93,dy=rand()*65+8;
      c.bezierCurveTo(px+dx*.1,py-dy,px+dx*.6,py-dy*.8,px+dx,py);
      px+=dx;py+=rand()*16-7;
    }
    c.lineTo(px+60,260);c.lineTo(-50,260);
    c.closePath();c.fillStyle=gradient;c.fill();c.restore();
  };
  for(let i=0;i<13;i++)cloud(rand()*2750-820,700+rand()*163,450+rand()*730,night?.095:.58);
  cloud(-452,52,586,night?.073:.42);cloud(1566,160,791,night?.082:.49);
  for(let i=0;i<7;i++) {
    const x=rand()*W,y=rand()*410+46;
    c.beginPath();c.ellipse(x,y,35+rand()*151,rand()*2.1+0.6,-.02,0,TAU);
    c.fillStyle=night?"#c0d4e112":"#fff9ec9c";c.fill();
  }
  return c.canvas;
}
function ridge(x,i) {
  return [904,975,1026,1082][i] - 0.000112*(x-954)**2
    + [29,36,42,37][i]*Math.sin(x/[155,219,212,313][i]+[.12,2,3.1,.8][i])
    + 11*Math.cos(x/79+i*1.7);
}
function fir(c,x,y,h,tint) {
  c.save(); c.translate(x,y); c.scale(h,h);
  c.beginPath(); c.moveTo(-.03,.02);
  for (let i=0;i<2;i++){
    const d=i ? -1:1;
    if (i) { c.moveTo(.03,.02); c.lineTo(-.02,0); }
    c.lineTo(.01*d,-.13);c.lineTo(-.24*d,-.08);c.lineTo(-.106*d,-.37);
    c.lineTo(-.19*d,-.32);c.lineTo(-.09*d,-.59);c.lineTo(-.136*d,-.548);
    c.lineTo(0,-1);c.lineTo(.017*d,.08);
  }
  c.fillStyle=tint;c.fill(); c.restore();
}
function village(c,x,y,size,night,rand) {
  c.save();c.translate(x,y);c.scale(size,size);
  for(let j=0;j<7;j++) {
    const xx=j*27-95;
    const h=j===3 ? 54:rand()*23+12;
    const w=16+rand()*16;
    c.save();c.translate(xx, -h+ridge(x+xx*size,1)-ridge(x,1)+3);
    c.fillStyle=night?"#35536a":["#9c8870","#b8a78d","#cbad83"][j%3];
    c.fillRect(-w/2,0,w,h+13);
    c.fillStyle=night?"#1c3450":"#786a60";
    c.beginPath(); c.moveTo(-w*.63,1); c.lineTo(-w*.05,j===3?-37:-w*.52);
    c.lineTo(w*.63,1); c.closePath(); c.fill();
    if(j===3) {
      c.fillRect(-1,-47,2,11);circle(c,0,-47,2.4,"#d59f48");
      circle(c,0,11,5.5,night?"#ffdf8d":"#f9e3a2");
    }
    for(let row=0;row<Math.floor(h/12);row++)for(let k=0;k<3;k++) {
      if (rand()<.32 || (j===3 && row===0))continue;
      c.fillStyle=night?"#f8cd80":"#ffefbf";
      c.fillRect((k-1)*w*.26-1.6,4+row*12,3.4,5);
    }
    c.restore();
  }
  c.restore();
}
function ground(night,front) {
  const c=canvas(wide,high);
  c.save();c.translate(pad,pad);
  const rand=noise(front?2704:817);
  const shades=night?["#526b80","#365169","#213c55","#142b45"]:["#ede0c5","#ddc49b","#91a7af","#354f68"];
  for(const n of (front?[2,3]:[0,1])) {
    const tint=shades[n];
    if (n===1) {
      village(c,222,ridge(222,1),1.02,night,rand);
      village(c,1621,ridge(1621,1),.81,night,rand);
    }
    if(n>0) {
      for(let x=-pad;x<W+pad;x+=rand()*21+4){
        if (n===1 && (Math.abs(x-211)<97 || Math.abs(x-1621)<84))continue;
        const h=(rand()**2*(n===1?43:74)+12)*(.57+.48*Math.sin(x*.022+n)**2);
        fir(c,x,ridge(x,n)+6,h,tint);
        if(n===2&&rand()>.89)fir(c,x+10,ridge(x+10,n)+7,h*1.42,tint);
      }
    }
    c.beginPath();
    for(let x=-pad;x<=W+pad+5;x+=3) c.lineTo(x,ridge(x,n)+rand()*(n===0?5:2.7));
    c.lineTo(W+pad,H+pad);c.lineTo(-pad,H+pad);
    c.closePath();c.fillStyle=tint;c.fill();
    if(n===3){
      for(const [dy,alpha] of [[34,.86],[42,.43]]) {
        c.beginPath();
        for(let x=-pad;x<W+pad;x+=3)c.lineTo(x,dy+1069-0.000132*(x-952)**2+32*Math.sin(x/303+.45));
        c.lineWidth=1.7;c.strokeStyle="#f5cf85";c.globalAlpha=alpha;c.stroke();c.globalAlpha=1;
      }
    }
  }
  c.restore();
  c.globalCompositeOperation="source-atop";grain(c,front?29:881);
  spots(c,1981,15000,wide,high,.16);
  return c.canvas;
}
function cacheArt(night){
  if(!cache.has(night)) cache.set(night,{wash:wash(night), clouds:cloudBank(night), back:ground(night,false), front:ground(night,true)});
  return cache.get(night);
}
function orbit(c,x,y,r,angle,stretch,color,alpha,drift) {
  c.save(); c.translate(x,y); c.rotate(angle); c.globalAlpha*=alpha;
  for(const extra of [0,11]) {
    c.beginPath(); c.ellipse(0,0,r+extra,r*stretch+extra,0,0,TAU);
    c.lineWidth=extra?.78:1.55; c.strokeStyle=color; c.stroke();
  }
  for(let i=0;i<9;i++){
    const a=i*TAU/9+drift;
    const u=r*Math.cos(a),v=r*stretch*Math.sin(a);
    if(i%3===0) star(c,u,v,13,color,-angle,1.15);
    else circle(c,u,v,i%2===0?6:3,color);
  }
  c.restore();
}
export function sky(c,f,{night=false, focus=1296,level=1, shift=0, horizon=0, trail=1, dawn=1}={}) {
  const im=cacheArt(night);
  const time=f/60;
  c.save();
  c.drawImage(im.wash,-pad+shift*.08,-pad);
  const tint=night?"#ffcf78":"#bb8037";
  if(dawn>0)fade(c,dawn,()=>{
    const x=focus+12*Math.sin(time*.34), y=479+12*Math.sin(time*.7);
    light(c,x,y,678,night?"#91d0ef36":"#ffcd7591");
    const orb=c.createLinearGradient(x,y-358,x+75,y+385);
    orb.addColorStop(0,night?"#f5dfb226":"#ffdfa6d3");
    orb.addColorStop(1,night?"#e8c78102":"#fff3d924");
    circle(c,x,y,354,orb);
    circle(c,x,y,366,null,night?"#ead1995a":"#d4933f50",1.6);
    orbit(c,x,y,416,-.5,1,tint,.64,time*.038);
    orbit(c,x,y,521,-.54,.595,tint,night?.4:.49,-time*.13);
  });
  c.drawImage(im.clouds,-pad+shift*.17+47*Math.sin(.085*time),-pad+horizon*.32);
  fade(c,trail,()=>{
    c.save();
    const sx=shift*.8,sy=800+horizon*.3;
    c.translate(sx,sy);
    c.rotate(-.19);
    for(const delta of [0,8]){
      c.beginPath();c.ellipse(800,-508+delta,1700,772,0,0,TAU);
      c.lineWidth=delta?.84:1.56;c.strokeStyle=night?"#ffdd8f58":"#bd843950"; c.stroke();
    }
    c.restore();
  });
  c.drawImage(im.back,-pad+shift*.41+19*Math.sin(time*.29),-pad+horizon*.8);
  c.drawImage(im.front,-pad+shift*.87+28*Math.sin(time*.36),-pad+horizon);
  drift(c,f,night,level,shift);
  c.restore();
}
export function drift(c,f,night,level=1,shift=0) {
  const rand=noise(night?892:331),time=f/60;
  for(let i=0;i<119;i++){
    const z=rand(),a=rand()*TAU;
    const x=rand()*2100-90+24*Math.cos(time*.46+a)+shift*(.3+z*.4);
    const y=(rand()*1350+13500-time*(5+z*13))%1350-160;
    const bright=(.5+.5*Math.sin(time*(1.5+z)+a))**2;
    const r=(i<19?5+10*z:1+4*z)*(.58+.54*bright);
    const color=night?(i%3?"#ffda91":"#fffcdf"):(i%3?"#c57c29":"#e9ad51");
    fade(c,level*(.20+.78*bright)*(i<19?.97:.57),()=>{
      if(i<19) {
        if (night)light(c,x,y,r*3,"#ffc15b3d");
        star(c,x,y,r,color,.14*Math.sin(a+time),1.22);
      } else circle(c,x,y,r/2,color);
    });
  }
}
