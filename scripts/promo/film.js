import { W,H,ink,paper,bronze,gilt,canvas,take,screen,sans,serif,han,point,between,mix,lerp,
  fade,clamp,glide,ease,show,silk,light,line,circle,star,text,rise,jewel,round,TAU,star5 } from "./paint";
import { sky,drift } from "./sky";
import { pointer,fly,burst,accent,hearts,turn,gleam } from "./effects";
import { Performer,inFrame } from "./performance";
import { Plates } from "./plates";
import C from "./timing.json";

let c, master, view, images, d, ui, actor, cn, movie, log;
const local=(zh,en)=>cn?zh:en;
export async function init(args) {
  movie=args.movie;
  cn=args.lang==="zh-CN";
  images=Object.fromEntries(await Promise.all(Object.entries(args.assets).map(async ([name,url])=>{
    const img=new Image();img.src=url;await img.decode();
    return [name,img];
  })));
  master=document.createElement("canvas");
  master.width=W;master.height=H;
  c=master.getContext("2d",{alpha:false,willReadFrequently:true});
  view=Number(args.width)===W?c:canvas(args.width,args.width*H/W);
  d=args.layout;
  ui=new Plates(d,images);
  actor=new Performer(images,1.25);
  await document.fonts.ready;
  return [han,serif,sans].map(f=>{
    c.font="760 80px "+f;return c.measureText("小千寻 RateBucket").width;
  });
}

// Type follows the camera rather than the changing width of translated UI.
function label(f,start,x,y,zh,en,dark=false) {
  const color=dark?gilt:bronze;
  const a=glide(f,start,start+32);
  fade(c,ease(f,start,start+12),()=>{
    jewel(c,x+9,y-9,7.5,!dark);
    line(c,[[x+31,y-9],[x+31+53*a,y-9]],color,1.7);
    text(c,local(zh,en),x+104-13*(1-a),y,{family:sans, size:cn?30:27,weight:650,color,tracking:cn?5:3.2});
  });
}
function headline(f,start,str,x,y,size,options={}) {
  rise(c,f,start,str,x,y,{family:cn?han:serif,size,weight:cn?780:700,tracking:cn?2:-2.2,...options});
}
function swoop(c,x,y,w,f,night=false) {
  const u=glide(f,0,38);
  if(u<=0)return;
  c.save();
  c.beginPath();c.rect(x-8,y-49,(w+58)*u,120);c.clip();
  c.fillStyle=night?gilt:"#c17b30";
  c.beginPath();c.moveTo(x,y+5);c.quadraticCurveTo(x+w*.5,y-24,x+w,y-4);
  c.quadraticCurveTo(x+.7*w,y-26,x,y+14);c.closePath();c.fill();
  star(c,x+w+21,y-6,15,night?"#ffdc9a":"#bc7c39",.21,1.28);
  c.restore();
}
function heroType(f,night,ending) {
  const v=ending?f-C.return:f-C.reveal;
  if(!ending&&f<300){
    fade(c,1-ease(f,131,153),()=>{
      label(f,0,162,383,"RateBucket","RateBucket");
      headline(f,5,local("还记得她吗？","Remember"),151,554,cn?112:121,{max:774});
      if(!cn)headline(f,12,"her?",152,678,123,{style:"italic",color:bronze});
      swoop(c,163,cn?592:716,cn?514:218,f-28);
    });
    fade(c,1-ease(f,263,290),()=>{
      headline(f,143,local("她眨眼了！","She blinked!"),144,545,cn?127:112,{max:754});
      swoop(c,154,588,cn?510:607,f-162);
      gleam(c,cn?716:887,405,33,f-165);
    });
  }else{
    const intro=ending?C.return-6:C.reveal-4;
    fade(c,ending?1:1-ease(f,407,438),()=>{
      const color=night?paper:ink;
      const x=130;
      const u=glide(v,-8,28);
      fade(c,u,()=>{
        c.translate(x+61,359+40*(1-u));
        c.rotate(-.21*(1-u));
        round(c,-56,-56,112,112,25,"#fffaee");
        c.clip();
        c.drawImage(images.brand,-64,-64,128,128);
      });
      headline(f,intro+3,"RateBucket",x-4,564,141,{family:serif,color,tracking:-5,max:761,weight:700});
      rise(c,f,intro+12,ending?local("新界面，老朋友。","A new look. A familiar friend."):local("界面焕新，操作更顺手。","A smoother, simpler UI."),x+3,665,
        {family:cn?han:serif,weight:cn?730:400,size:cn?54:52,style:cn?"normal":"italic",color:night?"#ffdb98":bronze,max:818});
      swoop(c,x+2,714,ending?288:392,f-intro-23,night);
      if(ending)gleam(c,x+313,705,29,f-C.lastNote+9);
    });
  }
}
function hero(f,ending=false) {
  const reveal=ending?0:silk(f,266,324);
  const quick=ending?0:silk(f,402,475);
  const zoom=ending?0:show(f,142,224,264,329);
  const skyFocus=1272+quick*102;
  sky(c,f,{focus:skyFocus,shift:-65*quick-18*zoom});
  if(reveal>.001)fade(c,reveal,()=>sky(c,f,{night:true,focus:skyFocus,shift:-65*quick-18*zoom}));
  if(!ending) {
    fade(c,show(f,277,299,304,367),()=>{
      light(c,1284,374,770,"#fbd37668");
      burst(c,[1260,410],f-284,1.85,38,true);
    });
  }
  const target=[947,661,4.47];
  const camera=ending?target:between(f,[[0,...target],[139,...target],[241,894,698,5.02],
    [275,894,698,5.02],[332,941,652,4.59],[399,941,652,4.59],[477,1089,656,3.82],[606,1087,665,3.91],[633,1093,662,3.83]]);
  c.save();
  if(!ending) c.globalAlpha*=1-ease(f,C.open+1,C.open+17);
  heroType(f,!ending&&f>=300,ending);
  if(!ending&&f>410){
    label(f,423,151,224,"额度速览  ·  示例数据","QUICK VIEW  ·  SAMPLE DATA",true);
    headline(f,429,local("多久后重置？","Next reset?"),141,349,cn?99:102,{color:paper,max:827});
    rise(c,f,439,local("悬停就知道。","Just hover."),151,437,{family:cn?han:serif,
      weight:cn?730:400,size:cn?64:66,style:cn?"normal":"italic",color:"#ffdb9c",max:741});
  }
  take(c,camera,()=>{
    ui.capsule(c,f,ending);
    actor.seat(c,d.chip,f,ending);
    if(!ending)ui.quick(c,f);
  });
  c.restore();
  if(!ending&&f>C.open)return;
  if(!ending) {
    const face=screen(camera,[55,-70]);
    const aim=screen(camera,[164,37.7]);
    const hover=screen(camera,[158,37.5]);
    const init=fly([194,1140],[face[0]-65,face[1]+36],silk(f,37,134),122);
    const eye=fly(init,[face[0]-72,face[1]+65],ease(f,132,173),3);
    const k=silk(f,187,316), one=1-k;
    const away=screen(camera,[129,-8]).map((val,i)=>one**3*eye[i]
      +3*k*one*one*[957,-80][i]+3*k*k*one*[1654,-90][i]+k**3*val);
    const drift=fly(away,screen(camera,[154,-8]),ease(f,303,392),-7);
    const dest=fly(hover,aim,ease(f,532,598),2);
    const arrow=fly(drift,dest,silk(f,393,477),-76);
    accent(c,...screen(camera,[102,-79]),f-141,"#c67925");
    pointer(c,arrow,{alpha:ease(f,39,73),size:.92,press:f-C.open,tilt:.05*Math.sin(f/39),glow:show(f,103,126,167,203)});
    if(f===C.open)log={action:"open",arrow};
  }else{
    const arrow=fly(screen(camera,[145,37]),[1949,1106],silk(f,C.return-2,C.return+86),-96);
    pointer(c,arrow,{alpha:1-ease(f,C.return+41,C.return+87)});
  }
}
export function frame(f) {
  log=null;
  c.save();
  c.imageSmoothingEnabled=true;
  c.imageSmoothingQuality="high";
  c.lineJoin="round";
  if(f<=C.open)hero(f);
  else middle(f);
  c.restore();
  if(view!==c) {
    view.imageSmoothingQuality="high";
    view.drawImage(master,0,0,view.canvas.width,view.canvas.height);
  }
  return {im:view.canvas.toDataURL(movie?"image/jpeg":"image/png",.982).split(",")[1],event:log};
}

import { finish } from "./moments";
import { unfold, cardScene } from "./panel";
function middle(f) {
  const v={c, actor, ui, d, images, cn, local, hero, headline, label, swoop, report:x=>{ log=x; }};
  if(f<C.drop)unfold(v,f);
  else if(f<C.portraits[0]-10)cardScene(v,f);
  else finish(v,f);
  if(Math.abs(f-C.drop)<=17)turn(c,f,C.drop,true);
}
