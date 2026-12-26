// All distances are measured on the 1920 × 1080 master. Keyframes use
// frame numbers, and are independent of display refresh and render speed.
export const W = 1920, H = 1080, TAU = Math.PI * 2;
export const paper = "#fff6e5", ink = "#1e334c", bronze = "#a35b1f", gilt = "#f3c477";
export const clamp = (x, low = 0, high = 1) => Math.min(high, Math.max(low, x));
export const mix = (a, b, n) => a + (b-a)*n;
export const lerp = (a, b, n) => a.map((v, i) => mix(v, b[i], n));
export const unit = (f, a, b) => clamp((f-a)/(b-a));
export const smooth = t => t*t*(3-2*t);
export const ease = (f, a, b) => smooth(unit(f, a, b));
export const silk = (f, a, b) => {
  const t = unit(f, a, b);
  return t*t*t*(10+t*(6*t-15));
};
export const glide = (f, a, b) => 1-(1-unit(f, a, b))**4;
export const show = (f, a, b, c, d) => ease(f,a,b) - ease(f,c,d);
export const between = (f, frames, curve = silk) => {
  if (f <= frames[0][0]) return frames[0].slice(1);
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i-1], b = frames[i];
    if (f <= b[0]) return lerp(a.slice(1), b.slice(1), curve(f, a[0], b[0]));
  }
  return frames.at(-1).slice(1);
};
export function noise(seed) {
  let i = seed;
  return () => ((i = (Math.imul(i, 1664525) + 1013904223) >>> 0) / 4294967296);
}
export function canvas(w, h) {
  const a = document.createElement("canvas");
  a.width = Math.round(w); a.height = Math.round(h);
  return a.getContext("2d", { willReadFrequently: true });
}
export function fade(c, alpha, draw) {
  if (alpha < 0.001) return;
  c.save();
  c.globalAlpha *= clamp(alpha);
  draw();
  c.restore();
}
export function round(c,x,y,w,h,r,color,stroke,width=1) {
  c.beginPath();
  c.roundRect(x,y,w,h,r);
  if (color) { c.fillStyle=color; c.fill(); }
  if (stroke) { c.strokeStyle=stroke; c.lineWidth=width; c.stroke(); }
}
export function circle(c,x,y,r,color,stroke,w=1) {
  if (r <= 0) return;
  c.beginPath();
  c.arc(x,y,r,0,TAU);
  if (color) { c.fillStyle=color; c.fill(); }
  if (stroke) { c.strokeStyle=stroke; c.lineWidth=w; c.stroke(); }
}
export function light(c,x,y,r,color) {
  const gr=c.createRadialGradient(x,y,0,x,y,r);
  gr.addColorStop(0,color);
  gr.addColorStop(1,color.slice(0,7)+"00");
  c.fillStyle=gr;
  c.fillRect(x-r,y-r,r*2,r*2);
}
export function star(c,x,y,r,color,spin=0,aspect=1) {
  if (r <= 0.01) return;
  c.save();
  c.translate(x,y);
  c.rotate(spin);
  c.scale(r,r*aspect);
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(0,-1);
  for (let n=0;n<4;n++) {
    c.quadraticCurveTo(0,0,1,0);
    c.rotate(Math.PI/2);
  }
  c.fill();
  c.restore();
}
export function star5(c,x,y,r,color,stroke,width=1,spin=0) {
  c.save();
  c.translate(x,y);
  c.rotate(spin);
  c.beginPath();
  for(let j=0;j<10;j++){
    const a=j*TAU/10, b=r*(j%2 ? .54:1);
    c.lineTo(b*Math.sin(a),-b*Math.cos(a));
  }
  c.closePath();
  c.lineJoin="round";
  if (color) {c.fillStyle=color;c.fill();}
  if (stroke) {c.lineWidth=width;c.strokeStyle=stroke;c.stroke();}
  c.restore();
}
export function point(box, u = 0.5, v = 0.5) {
  return [box.x + box.w*u, box.y + box.h*v];
}
export function screen([x,y,z], [u,v]) { return [x+z*u,y+z*v]; }
export function take(c, [x,y,z], draw) {
  c.save();
  c.translate(x,y); c.scale(z,z);
  draw();
  c.restore();
}
export function spots(c, seed, count, w, h, alpha=0.09) {
  const rad=noise(seed);
  c.save();
  for (let i=0; i<count; i++){
    const x=rad()*w,y=rad()*h, len=rad()**2*4+0.2;
    c.globalAlpha=alpha*rad();
    c.fillStyle = rad()>.55 ? "#854715" : "#ffffed";
    c.fillRect(x,y,len,len*rad()*.7+.25);
  }
  c.restore();
}
export function text(c,s,x,y,options={}) {
  const {size=80, family='"Noto Serif SC", SimSun', weight=760, color=ink,
    style="normal", align="left", tracking=0, max=1800, stroke=0} = options;
  c.save();
  c.translate(x,y);
  c.font = style+" "+weight+" "+size+"px "+family;
  c.letterSpacing=tracking+"px";
  c.textAlign=align;
  c.textBaseline="alphabetic";
  c.fontKerning="normal";
  c.fillStyle=color;
  const width=c.measureText(s).width;
  if (width > max) c.scale(max/width,max/width);
  if(stroke) { c.strokeStyle=color; c.lineWidth=stroke; c.lineJoin="round"; c.strokeText(s,0,0); }
  c.fillText(s,0,0);
  c.restore();
  return Math.min(max,width);
}
export const serif = 'Georgia, "Palatino Linotype", serif';
export const sans = '"Segoe UI", "Noto Sans SC", "Microsoft YaHei", sans-serif';
export const han = '"Noto Serif SC", "SimSun", serif';
export function rise(c,f,start,s,x,y,o={}) {
  const t=glide(f,start,start+(o.d || 42));
  fade(c,ease(f,start,start+16),()=>{
    const rise=(1-t)*(o.lift||58);
    c.save();
    c.beginPath();
    c.rect(x-1550,y-(o.size||80)*1.35,3100,(o.size||80)*1.7);
    c.clip();
    text(c,s,x,y+rise,o);
    c.restore();
  });
}
export function line(c,points,color,width=1) {
  c.beginPath();
  for(const [x,y] of points)c.lineTo(x,y);
  c.strokeStyle=color;c.lineWidth=width;c.stroke();
}
export function jewel(c,x,y,size=12,lightMode=true) {
  const color=lightMode?"#b8752a":gilt;
  c.save(); c.translate(x,y);
  c.rotate(Math.PI/4);
  round(c,-size,-size,2*size,2*size,1,null,color,1.6);
  round(c,-size*.56,-size*.56,size*1.12,size*1.12,.6,color);
  c.restore();
}
