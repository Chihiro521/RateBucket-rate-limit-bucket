import { W,H,ink,paper,bronze,gilt,canvas,take,screen,sans,serif,han,point,between,mix,lerp,
  fade,clamp,glide,ease,show,silk,light,line,circle,star,text,rise,jewel,round,TAU,star5,noise,spots } from "./paint";
import { sky, drift } from "./sky";
import { pointer,fly,burst,accent,hearts,turn,gleam } from "./effects";
import { cardScene } from "./panel";
import { inFrame } from "./performance";
import C from "./timing.json";

const colors=[["#ebba83","#fff0cb","#b26932"],["#689eaa","#d2e9df","#225970"],["#d98f7e","#ffe2cc","#a54840"]];
const texture=[];
function paperSky(n) {
  if(texture[n])return texture[n];
  const c=canvas(W,H);
  const gradient=c.createLinearGradient(0,120,380,1110);
  gradient.addColorStop(0,colors[n][0]);
  gradient.addColorStop(.8,colors[n][1]);
  c.fillStyle=gradient;c.fillRect(0,0,W,H);
  const rnd=noise(544+n);
  for(let j=0;j<26;j++)light(c,rnd()*W,rnd()*H,50+190*rnd(),"#fffcf343");
  for(let x=-8;x<W;x+=29)for(let y=0;y<H;y+=29) {
    circle(c,x+(y%58?14:0),y,1.65,"#fffdf275");
  }
  spots(c,5897,88000,W,H,.135);
  texture[n]=c.canvas;
  return texture[n];
}
function partition(c,x1,x2) {
  c.beginPath();
  c.moveTo(x1+62,0);c.lineTo(x2+62,0);
  c.lineTo(x2-48,H);c.lineTo(x1-48,H);
  c.closePath();c.clip();
}
function portraits(v,f) {
  const {c,cn,actor,local}=v;
  const stage=C.portraits, a=silk(f,stage[0]-10,stage[0]+13);
  const b=silk(f,stage[1]-13,stage[1]+16);
  const d=silk(f,stage[2]-14,stage[2]+15);
  if(a<1)cardScene(v,f);
  const positions=[0,mix(2110,960,b)-320*d,mix(2110,1280,d),2020];
  c.save();
  if(a<1) partition(c,-160,mix(-190,2040,a));
  for(let i=0;i<3;i++){
    if(i===1&&b===0||i===2&&d===0)continue;
    const left=positions[i], right=Math.min(1920,positions[i+1]);
    let cx=(left+right)/2+12;
    if(i===0)cx+=18;
    if(i===1)cx-=8;
    if(i===2)cx-=6;
    c.save();
    partition(c,i===0?-140:left, i===2?2120:right+(right===1920?130:0));
    c.drawImage(paperSky(i),0,0);
    const age=f-stage[i];
    light(c,cx,490,502,"#fffff28e");
    const r=[408,393,412][i]+17*Math.sin(age*.039);
    circle(c,cx,635,r,"#fff7df4a","#fff7dad4",4);
    circle(c,cx,635,r-12,null,"#fff8e882",1.6);
    for(let j=0;j<16;j++){
      const a=TAU*j/16+age*.002;
      const x=cx+Math.cos(a)*r,y=635+Math.sin(a)*r;
      star(c,x,y,9+8*Math.sin(j*2+age*.08)**2,"#fffdf0",a,1.31);
    }
    const actions=["peek","kitty","raspberry"];
    const elapsed=[760+age*16.66,272+age*15.8,334+age*14.6][i];
    const scale=[1.95,2.104,2.016][i]+.042*Math.sin(age/25);
    const top=[174,156,169][i]+42*(1-glide(age,-6,17));
    actor.portrait(c,actions[i],Math.max(0,elapsed),cx,top,scale);
    if(i===0) {
      accent(c,cx-241,369,age-36,colors[0][2],true,.93);
      gleam(c,cx+199,841,42,age-24,"#ffd978");
    }
    if(i===1) {
      gleam(c,cx-202,644,54,age-14);
      hearts(c,cx+155,394,age-27);
    }
    if(i===2) {
      accent(c,cx+194,309,age-10,colors[i][2]);
      gleam(c,cx-200,446,69,age-20);
    }
    c.restore();
  }
  for(let i=1;i<=2;i++){
    const x=positions[i];
    if(x<2020) {
      line(c,[[x+62,0],[x-48,H]],"#fff6e2",13);
      line(c,[[x+62,0],[x-48,H]],"#c99147",2);
    }
  }
  const start=stage[0];
  const y=176;
  const g=c.createLinearGradient(0,0,0,y);
  g.addColorStop(0,"#1b2d48");g.addColorStop(1,"#243e59");
  c.fillStyle=g;
  c.fillRect(0,0,W,y);
  line(c,[[0,y-8],[W,y-8]],"#face7d",2);
  line(c,[[0,y],[W,y]],"#fff5d8",4);
  const title=local("小千寻，动起来了！","Chihiro comes to life!");
  const dx=cn?437:499;
  for(const side of [-1,1]){
    const x=960+side*dx;
    star(c,x,86,24+3*Math.sin(f*.15),gilt,.025,1.34);
    star(c,x+43*side,86,9,paper,0);
    line(c,[[x+61*side,86],[x+260*side,86]],"#e6bb78a8",1.8);
  }
  rise(c,f,start-6,title,cn?977:960,115,{align:"center",color:"#fff6e2",weight:cn?780:700,
    size:cn?82:78,family:cn?han:serif,tracking:cn?4:-1,d:27,lift:32,max:dx*2-59});
  c.restore();
  if(a>0&&a<1) {
    const edge=mix(-190,2040,a);
    line(c,[[edge+62,0],[edge-48,H]],"#f5ce83",13);
  }
}

// A continuous camera move from the settings gear through the journal, then
// into the little stage, keeping the screen-space position of every button.
function journalCamera(f) {
  return between(f,[
    [2106,911,94,2.235],[2113,911,94,2.235],[2158,888,55,2.28],
    [2184,888,55,2.28],[2260,907,-289,2.124],[2312,907,-289,2.124]
  ]);
}
function settingsCamera(f) {
  return between(f,[[2007,868,115,2.331],[2049,865,117,2.512],[2112,865,117,2.512]]);
}
function gearCamera(f) {
  return between(f,[[1960,899,167,2.34],[2012,902,139,2.39]]);
}
function press(c,position,age) {
  fade(c,show(age,-34,-7,1,14)*.82,()=>circle(c,...position,41+2*Math.sin(age*.23),null,"#d89741",2.6));
}
function menu(v,f) {
  const {c,d,ui,actor,cn,local,headline,label,report}=v;
  const room=journalCamera(f), gear=gearCamera(f), settings=settingsCamera(f);
  const n=ease(f,C.gear+1,C.gear+20), opened=ease(f,C.play+1,C.play+18);
  const scroll=silk(f,2184,2260);
  sky(c,f,{night:true,focus:1321,shift:-30-89*scroll,horizon:81*scroll,dawn:.72-.41*scroll});
  fade(c,1-ease(f,2185,2224),()=>{
    label(f,1960,130,381,"陪伴手账","COMPANION JOURNAL",true);
    headline(f,1966,local("和她玩一会儿。","Time to play."),121,541,cn?94:103,
      {color:paper,max:637});
    const words=cn?["设置","和她玩"]:["Settings","Play"];
    const opts={family:sans,weight:650,size:cn?46:49,tracking:cn?2:0};
    const left=135,sep=cn?299:368;
    rise(c,f,1979,words[0],left,642,{...opts,color:n>.5?paper:gilt,lift:17,d:25});
    fade(c,ease(f,1980,2001),()=>{
      c.lineCap="round";
      line(c,[[sep-15,626],[sep+25,626]],gilt,3.7);
      line(c,[[sep+12,613],[sep+25,626],[sep+12,639]],gilt,3.7);
    });
    rise(c,f,1989,words[1],sep+58,642,{...opts,color:n>.5?gilt:paper,lift:17,d:25});
    if(n>.2)gleam(c,sep+58+(cn?172:130),604,26,f-2043);
  });
  if(n<1)take(c,gear,()=>{
    fade(c,1-n,()=>{ui.shell(c,"folded");actor.peek(c,d.folded,1797+(f-1963)*.5);});
  });
  if(n>0&&opened<1)take(c,settings,()=>{
    c.translate(19*(1-n)-24*opened,14*(1-n));
    fade(c,n*(1-opened),()=>ui.shell(c,"settings"));
  });
  if(opened>0)take(c,room,()=>{
    c.translate(21*(1-opened),0);
    fade(c,opened,()=>{ui.shell(c,"journal");actor.journal(c,d.journal,f);});
  });
  if(f>=2185) {
    fade(c,ease(f,2195,2235),()=>{
      label(f,2198,127,372,"亲密互动","SPECIAL MOMENTS",true);
      headline(f,2204,local("来，击个掌！","High five?"),118,551,cn?109:125,{color:paper,max:636});
      gleam(c,688,380,37,f-2244);
    });
  }
  const g=screen(gear,point(d.folded.buttons.settings));
  const play=screen(settings,point(d.settings.buttons["friend-journal"]));
  const tile=screen(room,point(d.journal.buttons["friend-play-five"],.61,.54));
  const p=fly([1729,578],g,silk(f,1964,2005),31);
  const m=fly(p,play,silk(f,2023,2103),-43);
  const k=fly(m,[1638,751],silk(f,2120,2203),-54);
  // Don't follow the moving button from below the screen. Wait until the
  // scroll settles, then approach from the blank edge of the stage.
  const cursor=fly(k,tile,silk(f,2227,2302),75);
  const age=f<C.gear+65?f-C.gear:f<C.play+66?f-C.play:f-C.invite;
  const target=f<C.gear+65?g:f<C.play+66?play:tile;
  press(c,target,age);
  pointer(c,cursor,{press:age,tilt:.035,size:.94});
  if([C.gear,C.play,C.invite].includes(f))report({mouse:cursor,target});
}

function closeCamera(f) {
  const z=mix(3.49,3.67,ease(f,2353,2498))
    -.32*show(f,2499,2508,2508,2543) -.15*ease(f,2546,2632);
  const wide=[960-177*z,540-285.1*z,z];
  const punch=silk(f,C.hit-59,C.hit-3)-silk(f,C.hit+18,C.hit+55);
  const strength=6.56+.43*show(f,C.hit-3,C.hit+5,C.hit+5,C.hit+19);
  const portrait=[960-169*strength,54-161*strength,strength];
  return lerp(wide,portrait,punch);
}
function aperture(c,frame,age) {
  if(age<0||age>165)return;
  const r=unit(age,0,163);
  const rnd=noise(234);
  fade(c,(1-r)**1.25,()=>{
    for(let j=0;j<74;j++) {
      const angle=TAU*(j+rnd())/74;
      const distance=280+200*rnd()+780*(1-(1-r)**2.5);
      const x=frame[0]+Math.cos(angle)*distance,y=frame[1]+Math.sin(angle)*distance;
      const z=4+24*rnd();
      const col=["#ffd798","#f5b350","#fff7e6","#ffefc3"][j%4];
      if(j%2)star(c,x,y,z,col,angle+r,1.4);
      else line(c,[[x,y],[x+Math.cos(angle)*z*5,y+Math.sin(angle)*z*5]],col,z*.16);
    }
  });
}
const unit=(x,a,b)=>clamp((x-a)/(b-a));

function five(v,f) {
  const {c,d,ui,actor,local,headline,label,cn,report}=v;
  const n=f-C.invite, age=f-C.hit;
  const towards=silk(n,0,47);
  const camera=lerp(journalCamera(C.invite),closeCamera(f),towards);
  const active=f<C.hit?"ask":"reply";
  const slot=d[active].bits["friend-stage-slot"];
  const cue=d[active].bits["friend-cue"];
  const pop=ease(age,-1,7)-ease(age,7,64);
  const L=mix(0,slot.x,towards),T=mix(0,slot.y,towards);
  const width=mix(d[active].w,slot.w,towards),height=mix(d[active].h,slot.h+cue.h,towards);
  const hit=actor.five(C.hit).extra.prop.target;
  const canvas=d.ask.bits["friend-canvas"];
  const center=screen(closeCamera(C.hit),inFrame(canvas,hit.x,hit.y));
  sky(c,f,{night:true,focus:1321-361*towards,shift:-119+110*towards,horizon:81+34*towards,dawn:.31+.51*towards});
  if(n<42) {
    fade(c,1-ease(n,1,29),()=>{
      label(f,2198,127,372,"亲密互动","SPECIAL MOMENTS",true);
      headline(f,2204,local("来，击个掌！","High five?"),118,551,cn?109:125,{color:paper,max:636});
    });
  }
  fade(c,pop,()=>light(c,center[0],center[1],1486,"#ffba4bc8"));
  aperture(c,center,age);
  let palm;
  take(c,camera,()=>{
    ui.shade(c,width,height,14,L,T,.85);
    c.save();
    round(c,L,T,width,height,mix(16,13,towards));c.clip();
    ui.paint(c,active);
    if(n<6)fade(c,1-ease(n,0,6),()=>ui.paint(c,"journal"));
    if(pop>0)fade(c,pop*.39,()=>light(c,146,224,205,"#ffcd63b6"));
    if(towards>.98) {
      // Two slim glints on the seat, away from the eyes and invitations.
      const p=show(n,48,94,163,182);
      fade(c,p,()=>{
        star(c,111,278,3+2*Math.sin(f*.062),gilt,0,1.13);
        star(c,224,197,4+1.5*Math.cos(f*.078),"#d69741",.08,1.27);
      });
    }
    palm=actor.journal(c,d[active],f);
    c.restore();
    if(towards>.82)fade(c,ease(towards,.82,1),()=>{
      round(c,L-1.5,T-1.5,width+3,height+3,14,null,"#f7ddaa",.92);
      round(c,L-3.2,T-3.2,width+6.4,height+6.4,16,null,"#b8945d",.31);
    });
  });
  const palmNow=screen(camera,palm);
  const p0=screen(journalCamera(C.invite),point(d.journal.buttons["friend-play-five"],.61,.54));
  const p1=fly(p0,[559,699],silk(n,1,55),-107);
  const p2=fly(p1,[587,550],ease(n,66,138),-53);
  const contact=fly(p2,palmNow,silk(f,C.hit-45,C.hit),-55);
  const rebound=fly(contact,[480,659],silk(age,1,37),26);
  const p3=fly(rebound,[392,790],ease(age,43,101),14);
  if(n>28&&age<0) {
    fade(c,show(n,48,74,134,175),()=>{
      const x=screen(camera,[106,210]);
      accent(c,x[0]-41,x[1]-17,n-72,bronze,true,.85);
    });
  }
  if(age>=0) {
    const [eyeX,eyeY]=screen(camera,inFrame(canvas,373,205));
    burst(c,palmNow,age,1.54,74,true,{x:eyeX,y:eyeY,rx:35*camera[2],ry:24*camera[2]});
    if(age>9) {
      const pos=screen(camera,[183,203]);
      gleam(c,pos[0]+224,pos[1]-20,58,age-12);
      gleam(c,pos[0]+193,pos[1]+66,23,age-16);
      hearts(c,pos[0]+189,pos[1]+45,age-13);
      hearts(c,pos[0]-322,pos[1]+25,age-38);
    }
    if(pop>0) {
      fade(c,.12*show(age,-.5,2,2,10),()=>{
        c.fillStyle="#fff4c9";c.fillRect(0,0,W,H);
      });
    }
  }
  pointer(c,p3,{press:age>=-13?age:n,glow:show(age,-18,-1,1,8),size:1.1,alpha:1-ease(age,33,76)});
  if(f===C.invite)report({mouse:p3,target:p0});
  if(f===C.hit)report({mouse:p3,palm:palmNow});
}
function reprise(c,f) {
  const k=f-C.return;
  if(k<-39||k>38)return;
  const a=k<=0?silk(k,-39,0):1-silk(k,0,38);
  // The last spark expands to cream paper, then opens onto the first shot.
  const x=mix(962,1265,silk(k,-25,26)),y=mix(404,439,silk(k,-26,26));
  fade(c,show(k,-39,-25,24,38),()=>{
    const r=23+1560*a;
    light(c,x,y,r*1.63,"#ffcf70cb");
    circle(c,x,y,r+15,null,"#ffd276",6);
    circle(c,x,y,r,"#fff5df");
    const rr=mix(58,93,a);
    star(c,x,y,rr,ink,.08*k,1.23);
    star(c,x,y,rr*.57,"#e0ac56",.08*k,1.23);
    for(let j=0;j<8;j++) {
      const ang=k*.046+TAU*j/8;
      star(c,x+Math.cos(ang)*rr*1.7,y+Math.sin(ang)*rr*1.7,rr*.14,"#d79a3c",ang,1.22);
    }
  });
}
export function finish(v,f) {
  if(f<1963)portraits(v,f);
  else if(f<C.invite)menu(v,f);
  else if(f<C.return)five(v,f);
  else v.hero(f,true);
  if(Math.abs(f-1963)<18)turn(v.c,f,1963);
  if(Math.abs(f-C.return)<42)reprise(v.c,f);
}
