// Usage: node scripts/promo/render.mjs zh-CN 0,160,410,2500 [preview-width]
// Or: node scripts/promo/render.mjs en movie [width] [start] [exclusive-end]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
import { launch, bundle, work, root, graphics } from "./studio.mjs";

const [lang="zh-CN", target="0,140,300,2500", width="1920", lo="0", hi="3000"] = process.argv.slice(2);
const movie=target==="movie";
const frames=movie ? Array.from({length:Number(hi)-Number(lo)},(_,i)=>Number(lo)+i) : target.split(",").map(Number);
const layout=JSON.parse(readFileSync(resolve(work,lang,"layout.json"),"utf8"));
const url = p => pathToFileURL(p).href;
const assets = Object.fromEntries(Object.keys(layout).filter(k=>layout[k]?.clip).map(k=>[k,url(resolve(work,lang,k+".png"))]));
for(const [k,v] of Object.entries({base:"capsule-mascot",hat:"motion/hat",read:"motion/read",wave:"motion/wave",crest:"crest-wide"})){
  assets[k]=url(resolve(graphics,v+".png"));
}
assets.brand=url(resolve(root,"icon/128x128.png"));
const stage=resolve(work,lang,"stage.html");
writeFileSync(stage,'<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
const out=resolve(work,"review");
mkdirSync(out,{recursive:true});
const js=await bundle('export * from "./scripts/promo/film.js";',"film");
const browser=await launch();
let encoder;
try {
  const page=await browser.newPage({viewport:{width:1920,height:1080},offline:true,locale:lang});
  page.on("pageerror",e=>console.error(e.message.slice(0,300)));
  page.on("console",msg=>{if(msg.type()==="error")console.error(msg.text().slice(0,170));});
  await page.goto(url(stage));
  await page.addScriptTag({content:js});
  const fonts=await page.evaluate(args=>film.init(args),{assets,layout,lang,width:Number(width),movie});
  console.log("Fonts",lang,fonts);
  let finished;
  if(movie) {
    const name = lang+"-"+width+"-"+lo+"-"+hi+".mp4";
    encoder = spawn("ffmpeg",["-nostdin","-loglevel","error","-y","-f","image2pipe","-framerate","60",
      "-vcodec","mjpeg","-i","pipe:0","-an","-filter_threads","2","-vf",
      "scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709:flags=accurate_rnd+full_chroma_int,format=yuv420p",
      "-color_primaries","bt709","-colorspace","bt709","-color_trc","bt709","-c:v","libx264","-preset","fast",
      "-threads","4","-crf",Number(width)<1920?"18":"14","-g","120","-movflags","+faststart",resolve(work,name)],
      {windowsHide:true,stdio:["pipe","inherit","inherit"]});
    finished=once(encoder,"close");
  }
  const start=performance.now();
  let n=0;
  for (const f of frames) {
    const {im,event}=await page.evaluate(f=>film.frame(f),f);
    const buf=Buffer.from(im,"base64");
    if(movie) {
      if(!encoder.stdin.write(buf))await once(encoder.stdin,"drain");
    } else {
      writeFileSync(resolve(out,lang+"-"+f+".png"),buf);
    }
    if(event)console.log(f, JSON.stringify(event));
    n++;
    if(n%120===0||n===frames.length)console.log(lang,n+"/"+frames.length,
      Math.round((performance.now()-start)/1000)+"s", (1000*n/(performance.now()-start)).toFixed(1)+" fps");
  }
  if(movie) {
    encoder.stdin.end();
    const [code] = await finished;
    if(code) throw new Error("ffmpeg exited with code " + code);
  }
} finally {
  if(encoder&&!encoder.stdin.writableEnded)encoder.stdin.end();
  await browser.close();
}
