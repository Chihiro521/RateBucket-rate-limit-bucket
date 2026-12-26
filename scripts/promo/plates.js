import { clamp, point, mix, ease, silk, fade, round, circle, star5, line, TAU } from "./paint";
import C from "./timing.json";

// All compositing operates on the high-density captures. UI strings, glyphs,
// corners, bars, controls and all before/after states come from UsageWidget.
export class Plates {
  constructor(layout,images) {
    this.d=layout;
    this.images=images;
  }
  paint(c,key,x=0,y=0,alpha=1) {
    const {clip,x:ox,y:oy}=this.d[key];
    fade(c,alpha,()=>c.drawImage(this.images[key],x+clip.x-ox,y+clip.y-oy,clip.width,clip.height));
  }
  region(c,key,x,y,w,h,dx=x,dy=y,dw=w,dh=h) {
    const {dpr,clip,x:ox,y:oy}=this.d[key];
    c.drawImage(this.images[key], (ox-clip.x+x)*dpr,(oy-clip.y+y)*dpr,w*dpr,h*dpr,dx,dy,dw,dh);
  }
  shade(c,w,h,r,x=0,y=0,power=1) {
    const scale=c.getTransform().a;
    c.save();
    c.shadowColor="#0c192945";
    c.shadowBlur=Math.min(scale*20,53)*power;
    c.shadowOffsetY=Math.min(10*scale,30)*power;
    round(c,x+1,y+1,w-2,h-2,Math.max(r-1,1),"#233049eb");
    c.restore();
  }
  capsule(c,f,ending) {
    const {old,chip}=this.d;
    // Only the English historical build has a shorter blank rail. Lengthen
    // this blank section at the reveal, keeping both the art and type intact.
    // Keep a few pixels clear of the skirt on the legacy English capture.
    const p=ending ? 1:mix(.61,1,silk(f,278,333)), diff=chip.w-old.w;
    const w=mix(old.w,chip.w,p);
    this.shade(c,w,chip.h,chip.h/2);
    if (p>=1) this.paint(c,"chip");
    else if (diff<.1||p<.001)this.paint(c,"old");
    else {
      const cut=51;
      this.region(c,"old",0,0,cut+1,44);
      this.region(c,"old",cut-1,0,2,44,cut,0,2+p*diff,44);
      this.region(c,"old",cut+1,0,old.w-cut,44,cut+1+p*diff,0);
    }
  }
  quick(c,f) {
    const u=ease(f,C.hover,C.hover+13)-ease(f,C.open-1,C.open+10);
    if(u<=0)return;
    const {note,chip}=this.d;
    c.save();c.translate(note.x-chip.x,note.y-chip.y);
    const s=.946+.054*u;
    c.translate((1-s)*note.w+7*(1-u), (1-s)*note.h*.53);
    c.scale(s,s);
    fade(c,u,()=>{
      this.shade(c,note.w,note.h,13,0,0,.72);
      this.paint(c,"note");
      const read=ease(f,490,517)-ease(f,578,603);
      fade(c,read*.8,()=>{
        // A fine editorial underline, below the actual reset time.
        c.lineCap="round";
        for(const [y,delay] of [[63,0],[94,16]]) {
          line(c,[[111,y],[111+106*ease(f,485+delay,521+delay),y]],"#dc9a46",1.25);
        }
      });
    });
    c.restore();
  }
  shell(c,key) {
    const d=this.d[key];
    this.shade(c,d.w,d.h,17);
    this.paint(c,key);
  }
  panel(c,f) {
    const {panel,pinned,folded,pinnedIndex}=this.d;
    const a=clamp((f-C.pin)/29), b=clamp((f-C.fold)/22);
    if(a<=0)return this.shell(c,"panel");
    if(b>=1)return this.shell(c,"folded");
    if(a>=1&&b<=0)return this.shell(c,"pinned");
    const pin=a<1;
    const src=pin?panel:pinned,dst=pin?pinned:folded;
    const u=pin?silk(a,0,1):ease(b,0,1), h=mix(src.h,dst.h,u);
    const w=src.w;
    this.shade(c,w,h,17);
    // Stretch only the unprinted parchment between the header and footer.
    this.region(c,"paper",0,0,w,102);
    this.region(c,"paper",0,101,w,panel.h-139,0,101,w,h-138);
    this.region(c,"paper",0,panel.h-38,w,39,0,h-38,w,39);
    const card=(key,box,y,limit=box.h,pad=3.5) => {
      this.region(c,key,box.x-pad,box.y-pad,box.w+2*pad,limit+2*pad,box.x-pad,y-pad);
    };
    if(pin) {
      for(const box of panel.cards) {
        if(box===panel.cards[pinnedIndex])continue;
        const end=pinned.cards.find(other=>other.id===box.id);
        const y=mix(box.y,end.y,u);
        card("pinned",end,y);
      }
      const item=panel.cards[pinnedIndex], top=pinned.cards[0];
      const y=mix(item.y,top.y,u);
      c.save();
      const lift=Math.sin(a*Math.PI);
      c.translate(-7*lift,0);
      this.shade(c,top.w,top.h,12,top.x,y,lift*1.3);
      card("pinned",top,y);
      c.restore();
    } else {
      for (const box of pinned.cards) {
        const end=folded.cards.find(other=>other.id===box.id);
        const y=mix(box.y,end.y,u);
        if(box.id!=="section:plan") {card("folded",end,y);continue;}
        const height=mix(box.h,end.h,u);
        c.save();
        round(c,box.x,box.y,box.w,height,12);c.clip();
        card("pinned",box,y,height,0);
        if (height>12)this.region(c,"pinned",box.x,box.y+box.h-10,box.w,10,box.x,y+height-10);
        const v=ease(b,.46,.93);
        fade(c,v,()=>card("folded",end,y));
        const [x0,y0]=point(box.arrow);
        const [,y1]=point(end.arrow);
        const cy=mix(y0,y1,v);
        round(c,x0-9,cy-11,18,22,1,"#fcf9f1");
        c.translate(x0,cy); c.rotate(u*Math.PI);
        c.lineCap="round";c.lineJoin="round";
        line(c,[[-4,2],[0,-2],[4,2]],"#685745",1.1);
        c.restore();
        round(c,box.x,box.y,box.w,height,12,null,"#cbbfae",.9);
      }
    }
  }
}
