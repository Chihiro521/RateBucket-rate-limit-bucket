import { W,H,ink,paper,bronze,gilt,canvas,take,screen,sans,serif,han,point,between,mix,lerp,
  fade,clamp,glide,ease,show,silk,light,line,circle,star,text,rise,jewel,round,TAU,star5 } from "./paint";
import { sky } from "./sky";
import { pointer,fly,burst,accent,hearts,turn,gleam } from "./effects";
import { inFrame } from "./performance";
import C from "./timing.json";

const tilt = (f,base) => .04*Math.sin(f/34)+base;
const beat = (f,a,i=.08) => 1+i*Math.sin((f-a)*.22)*Math.exp(-Math.max(0,f-a)/14)*Number(f>a);
function introCamera(f) {
  return between(f,[
    [C.open,1089,518,1.82],[C.open+34,1060,95,1.762],[711,1060,95,1.762],
    [786,563,73,3.225],[831,563,73,3.225],[900,237,-92,2.047]
  ]);
}
export function unfold(v,f) {
  const {c,d,actor,ui,hero,cn,local,headline,label,report}=v;
  const passed=f-C.open;
  const a=silk(f,C.open+1,C.open+32);
  const cam=introCamera(f);
  if(passed<24)hero(f);
  else sky(c,f,{night:true,focus:1374-840*ease(f,674,819),horizon:76*ease(f,720,851),
    shift:-65+180*ease(f,706,894),dawn:1-ease(f,680,782)});
  fade(c,show(f,642,662,707,732),()=>{
    label(f,640,150,373,"用量面板  ·  示例数据","USAGE PANEL  ·  SAMPLE DATA",true);
    headline(f,644,local("轻点展开，","One click."),139,519,cn?111:117,{color:paper,max:767});
    headline(f,651,local("用量一目了然。","See your usage."),141,656,cn?98:106,
      {max:717,color:gilt,style:cn?"normal":"italic"});
  });
  take(c,cam,()=>{
    if(a<1){
      const h=mix(90,d.panel.h,a);
      const yy=(1-a)*78;
      round(c,0,yy,d.panel.w,h,mix(45,18,a));
      c.clip();
    }
    fade(c,ease(f,C.open+3,C.open+14),()=>ui.shell(c,"panel"));
    if(passed>10)actor.peek(c,d.panel,f,ease(f,C.open+10,C.open+20));
  });
  const start=[1722.25,807.35], end=screen(cam,[185,157]);
  const p=fly(start,end,silk(f,631,687),73);
  const q=fly(p,screen(cam,[202,203]),silk(f,715,812),33);
  const aim=fly(q,screen(cam,[313,312]),silk(f,812,899),-116);
  pointer(c,aim,{alpha:1-show(f,671,725,846,894),size:.92,press:passed,tilt:tilt(f,0)});
  if(passed===82)report({form:"side",frame:cam});
  if(f>722&&f<815){
    const pos=screen(cam,[-31,124]);
    const ttl=f-735;
    gleam(c,pos[0]-21,pos[1]+15,30,ttl);
    gleam(c,pos[0]-52,pos[1]-15,14,ttl-11);
  }
}

function cardCamera(f) {
  return between(f,[
    [900,237,-92,2.047],[953,204,-144,2.25],[1004,177,-133,2.313],
    [1095,177,-133,2.313],[1174,225,-238,3.765],[1205,225,-238,3.765],
    [1304,851,-153,2.34],[1397,851,-153,2.34],[1456,885,153,2.407],
    [1519,885,153,2.407],[1606,1215,19,6.25],[1656,1215,19,6.25],
    [1686,1257,-12,6.65],[1769,1232,7,6.32],[1810,1220,54,6.11]
  ]);
}

let bokeh;
function shallowFocus(c,ui,d,f,cam) {
  if(!bokeh) {
    const x=canvas(780,770);
    x.filter="blur(7px)";
    x.drawImage(ui.images.folded,0,0,780,d.folded.h*2);
    bokeh=x.canvas;
  }
  const strength=ease(f,1549,1596);
  fade(c,strength,()=>{
    c.save();round(c,1,1,d.folded.w-2,d.folded.h-2,16);c.clip();
    c.drawImage(bokeh,0,0,390,385);
    const grad=c.createLinearGradient(0,0,100,0);
    grad.addColorStop(0,"#fff8e700");grad.addColorStop(1,"#fff8e74a");
    c.fillStyle=grad;c.fillRect(0,0,390,d.folded.h);
    c.restore();
  });
}

function cardType(v,f) {
  const {c,cn,label,local,headline,swoop}=v;
  fade(c,show(f,896,925,1109,1144),()=>{
    const x=1161;
    label(f,895,x,374,"星标置顶  ·  示例数据","PIN TO TOP  ·  SAMPLE DATA");
    headline(f,902,local("常用的，","Keep favorites"),x-9,534,cn?115:94,{max:667});
    headline(f,911,local("放在最上面。","on top."),x-8,680,cn?99:125,
      {color:bronze,style:cn?"normal":"italic",max:660});
    const a=glide(f,C.pin,C.pin+32);
    const z=beat(f,C.pin,.18);
    star5(c,x+52,238-22*a,43*z,a>.1?"#efb74866":null,"#ad742a",4,(-.18+.29*a));
    if(a>0)star5(c,x+52,238-22*a,39*z*a,"#efb748",null,1,.11);
    gleam(c,x+91,176,29,f-C.pin-6);
    if(a>.1)swoop(c,x,737,371,f-C.pin-9);
  });
  fade(c,show(f,1216,1262,1518,1560),()=>{
    const x=120;
    label(f,1236,x,365,"折叠收纳  ·  示例数据","COLLAPSE  ·  SAMPLE DATA");
    headline(f,1242,local("收起详情，","Less detail."),x-5,520,cn?112:112,{max:619});
    headline(f,1250,local("读数还在。","Same numbers."),x-4,661,cn?109:99,
      {color:bronze,max:626,style:cn?"normal":"italic"});
    const fold=ease(f,C.fold,C.fold+17);
    c.save(); c.translate(x+43,220);c.rotate(Math.PI*fold);c.lineJoin="round";c.lineCap="round";
    for (const h of [0,23])line(c,[[-27,12-h],[0,-11-h],[27,12-h]],h?"#e7c791":"#ad7024",7);
    c.restore();
    if(fold>0)swoop(c,x,712,388,f-C.fold-9);
  });
}
export function cardScene(v,f) {
  const {c,ui,d,actor,report}=v;
  const cam=cardCamera(f);
  const change=silk(f,1174,1304), focus=silk(f,1530,1608);
  const skyProps={focus:585+change*674-focus*485,horizon:56+68*focus,shift:93-185*change+87*focus,
    dawn:.31+.69*focus,trail:1-.6*focus,level:.84};
  sky(c,f,skyProps);
  fade(c,ease(f,1530,1606),()=>sky(c,f,{...skyProps,night:true}));
  cardType(v,f);
  let fingers;
  take(c,cam,()=>{
    ui.panel(c,f);
    if(f>1549)shallowFocus(c,ui,d,f,cam);
    fingers=f>1395?actor.peek(c,d.panel,f):[2,101];
  });
  const pin=screen(cam,point(d.panel.cards[d.pinnedIndex].pin));
  const set=screen(cam,point(d.pinned.cards[0].pin));
  const fold=screen(cam,point(d.pinned.cards[1].arrow));
  const hand=screen(cam,fingers);
  // Start still, then follow the pointer to the same star in each language.
  const p0=fly(screen(cam,[313,312]),pin,silk(f,939,1035),88);
  // Glide through the gap below Library, clear of its storage numbers.
  const seam=d.pinned.cards[1].y-4;
  const p1=fly(p0,screen(cam,[35,seam]),silk(f,1072,1147),-41);
  const far=fly(p1,screen(cam,[350,seam]),silk(f,1142,1230),-15);
  const toFold=fly(far,fold,silk(f,1236,1363),-22);
  const away=fly(toFold,screen(cam,[344,241]),silk(f,1386,1443),-51);
  const toHand=fly(away,hand,silk(f,1483,1643),-124);
  const mouse=fly(toHand,screen(cam,[41,117]),silk(f,1660,1746),34);
  const attention=show(f,1010,1033,1050,1056);
  fade(c,attention*.76,()=>circle(c,...pin,32+4*Math.sin(f*.14),null,"#c18837",2.5));
  const n=f-C.pin;
  const q=f-C.fold;
  const s=f-C.touch;
  burst(c,pin,n,.55,17);
  if(n>=24)gleam(c,...set,51,n-25);
  if(q>0&&q<126) {
    const b=d.folded.cards[1];
    const [x,y]=screen(cam,[b.x+(v.cn?220:44),b.y+b.h-(v.cn?9:6)]);
    fade(c,show(q,22,35,85,119),()=>{
      const len=cam[2]*(v.cn?104:115)*glide(q,21,52);
      line(c,[[x,y],[x+len,y]],"#d59c42",4.2);
      star(c,x+len+10,y,9,"#d59c42",0,1.15);
    });
  }
  if(f>1530) {
    const [x,y]=screen(cam,[-69,42]);
    accent(c,x-27,y-3,f-1586,"#f3be69",true,.98);
    burst(c,hand,s,.87,19);
    hearts(c,x-65,y+20,s+2);
    hearts(c,x+290,y-68,s-36);
  }
  const since=f>=C.touch?s:f>=C.fold-20?q:n;
  pointer(c,mouse,{press:since,glow:show(f,1601,1647,1658,1671),tilt:tilt(f,0),
    size:.9+focus*.25,alpha:1-ease(f,1699,1771)});
  if([C.pin,C.fold,C.touch].includes(f))report({mouse,target:f===C.pin?pin:f===C.fold?fold:hand});
}
