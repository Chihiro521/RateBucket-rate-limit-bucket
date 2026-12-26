import { MascotRenderer, FRAME_SIZE, PADDING } from "../../src/content/mascot/renderer";
import { samplePose, atRest, blendPose, restPose } from "../../src/content/mascot/motion";
import { perform } from "../../src/content/mascot/panelMotion";
import { startStory, storyPose } from "../../src/content/mascot/stories";
import { canvas, clamp, ease, show, fade, point, round } from "./paint";
import C from "./timing.json";

const ms = frames => 1000*frames/C.fps;
const gaze = (x, y, close=0) => ({ ...atRest, eyes:{x,y}, face:{x: .67*x, y:.82*y}, presence:1, close, visit:1900 });
const cue = (pose, id, elapsed, extra={}) => ({pose, id, elapsed, extra});
export function inFrame(box, x, y) {
  return point(box,(PADDING+x)/FRAME_SIZE,(PADDING+y)/FRAME_SIZE);
}
export class Performer {
  constructor(art, scale=1.25) {
    this.source=art.base;
    this.sprite=canvas(FRAME_SIZE*scale, FRAME_SIZE*scale).canvas;
    this.puppet=new MascotRenderer(this.sprite,art.base,{hat:art.hat,wave:art.wave,read:art.read});
  }

  // Render in the widget's own coordinate space before the camera transform.
  put(c,box,frame,{shadow=1,mask,alpha=1}={}) {
    if(alpha<.001)return;
    const {pose,id,elapsed,extra}=frame;
    this.puppet.draw(pose,id,elapsed,true,extra);
    fade(c,alpha,()=>{
      if(mask){round(c,mask.x,mask.y,mask.w,mask.h,mask.r||0);c.clip();}
      if(shadow>0) {
        const z=Math.abs(c.getTransform().a);
        c.shadowColor="#19192634";
        c.shadowBlur=shadow*Math.min(54,z*7);
        c.shadowOffsetY=shadow*Math.min(25,z*4);
      }
      c.drawImage(this.sprite, box.x,box.y,box.w,box.h);
    });
  }

  seat(c,chip,f,ending=false) {
    const box=chip.bits["friend-canvas"],still=chip.bits["capsule-mascot"];
    if(!ending&&f<C.blink+1) {
      c.save(); c.shadowColor="#19192634"; c.shadowBlur=31;c.shadowOffsetY=18;
      c.drawImage(this.source,still.x,still.y,still.w,still.h);c.restore();
      return;
    }
    const v=ending?f-C.return:f-C.blink;
    let pose,id=null,elapsed=0;
    if(ending){
      const interest=1-ease(v,14,72);
      if(v<76) {id="blink";elapsed=ms(v+26);}
      if(v>=76) {id="swing";elapsed=ms(v-76);}
      const track=gaze(.63*interest,.53*interest,.4*interest);
      pose=samplePose(ms(v)+1575,id,elapsed,track,"lively");
      pose.smile=clamp(pose.smile+.31);
    }else{
      const follow=show(f,141,170,224,266), down=show(f,245,275,417,455);
      const trace=gaze(-.61*follow+.61*down,-.14*follow+.58*down,.45*follow+.29*down);
      const a=ms(v);
      if(v<103){id="blink";elapsed=a*.94;}
      if(f>=390&&f<528){id="watch";elapsed=ms(f-390);}
      pose=samplePose(a+625,id,elapsed,trace,"lively");
      if(f<155) {
        pose=blendPose(restPose(),pose,ease(f,C.blink,C.blink+13));
        const blink=show(f,C.blink+2,C.blink+8,C.blink+10,C.blink+19);
        pose.lidL=pose.lidR=blink;
      }
      if(f>521) {
        const z=ease(f,521,550)-ease(f,603,642);
        pose.gazeX-=z*.84;
        pose.tilt-=5*z;
        pose.gazeY+=z*.5;
        pose.smile=clamp(pose.smile+.65*z);
      }
    }
    this.put(c,box,cue(pose,id,elapsed));
  }

  peek(c,plate,f,alpha=1) {
    // She ducks behind the paper while the cards are the subject and
    // comes back from the very same seam when the summary settles.
    const t=ms(f<900?f-C.open-10:f-1395), react=ms(f-C.touch);
    let id=null,elapsed=0;
    if(react>=0&&react<3090){id="giggle";elapsed=react;}
    const look=show(f,940,998,1508,1555);
    const attention=gaze(.83*look,.8*look,show(f,1580,1630,1650,1668)*.45);
    const pose=samplePose(t+912,id,elapsed,attention,"lively");
    const offset=perform(pose,"side",t,"lively",true,!!id);
    const box=plate.bits["friend-canvas"],mask=plate.bits["friend-stage"];
    this.put(c,box,cue(pose,id,elapsed,{offset}),{mask,alpha,shadow:.64});
    const g=offset.rim.grips[0];
    return inFrame(box,g.x+8,g.y);
  }

  portrait(c,id,elapsed,cx,top,scale,shadow=0.65) {
    const pose=samplePose(elapsed+510,id,elapsed,undefined,"lively");
    const w=scale*FRAME_SIZE;
    this.put(c,{x:cx-w/2,y:top-PADDING*scale,w,h:w},cue(pose,id,elapsed),{shadow});
  }

  five(f) {
    const time=ms(f-C.invite);
    const story={...startStory("five",1),time,response:f<C.hit?null:ms(f-C.hit)};
    const pose=samplePose(time,null,0,undefined,"lively");
    const prop=storyPose(pose,story);
    return cue(pose,null,0,{prop,story});
  }

  journal(c,plate,f) {
    const box=plate.bits["friend-canvas"];
    const mask={...plate.bits["friend-stage-slot"],r:12};
    const elapsed=ms(f-C.play);
    if(f<C.invite) {
      const greeting=samplePose(elapsed+410,"greet",elapsed,undefined,"lively");
      const pose=blendPose(greeting,samplePose(0,null,0,undefined,"lively"),ease(f,C.invite-18,C.invite));
      this.put(c,box,cue(pose,"greet",elapsed),{mask,shadow:.69});
      return null;
    }
    const frame=this.five(f);
    this.put(c,box,frame,{mask,shadow:.68});
    const {x,y}=frame.extra.prop.target;
    return inFrame(box,x,y);
  }
}
