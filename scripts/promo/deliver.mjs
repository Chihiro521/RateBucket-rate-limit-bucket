// Lossless joins between independently rendered chapters. Audio is encoded
// just once per release copy. No browser extension output is modified.
import { copyFileSync, mkdirSync, writeFileSync, readFileSync, existsSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { root, output, work } from "./studio.mjs";

const release=resolve(output,"RateBucket-PV");
const C = JSON.parse(readFileSync(resolve(root,"scripts/promo/timing.json"),"utf8"));
const cuts = [0, C.drop, C.portraits[0]-10, C.frames];
const seconds=C.frames/C.fps;
const spawnOpts = { windowsHide:true, maxBuffer:8*1024*1024, encoding:"utf8" };
const ffmpeg = args => execFileSync("ffmpeg",["-hide_banner","-nostdin","-loglevel","error","-y",...args],spawnOpts);
const probe = path => JSON.parse(execFileSync("ffprobe",["-v","error","-show_streams","-show_format","-of","json",path],spawnOpts));
mkdirSync(release,{recursive:true});

function check(video,frames) {
  assert.equal(video.codec_name,"h264");
  assert.equal(video.width,1920); assert.equal(video.height,1080);
  assert.equal(video.avg_frame_rate,C.fps+"/1");
  assert.equal(video.r_frame_rate,C.fps+"/1");
  assert.equal(Number(video.nb_frames),frames);
  assert.equal(video.pix_fmt,"yuv420p");
  assert.equal(video.color_space,"bt709");
  assert(Math.abs(Number(video.duration)-frames/C.fps)<1e-5);
}

function deliver(lang) {
  const base="RateBucket-"+lang;
  const file=resolve(release,base+".mp4");
  const filelist=resolve(work,lang+"-cuts.ffconcat");
  const clips=cuts.slice(1).map((end,i)=>{
    const name=lang+"-1920-"+cuts[i]+"-"+end+".mp4";
    const s=probe(resolve(work,name)).streams[0];
    check(s,end-cuts[i]);
    return "file '"+name+"'";
  });
  writeFileSync(filelist,["ffconcat version 1.0",...clips,""].join("\n"));
  const title = lang==="zh-CN"?"RateBucket · 新界面，老朋友。":"RateBucket · A new look. A familiar friend.";
  ffmpeg(["-f","concat","-safe","1","-i",filelist,"-i",resolve(work,"audio/mix.wav"),
    "-map","0:v:0","-map","1:a:0","-map_metadata","-1","-c:v","copy",
    "-c:a","aac","-b:a","256k","-ar","48000","-ac","2","-metadata","title="+title,
    "-metadata:s:v:0","language="+(lang==="zh-CN"?"zho":"eng"),"-metadata:s:a:0","language=und",
    "-video_track_timescale","15360","-movflags","+faststart",file]);
  const info=probe(file);
  const [video,audio]=info.streams;
  check(video,C.frames);
  assert.equal(audio.codec_name,"aac");assert.equal(audio.sample_rate,"48000");assert.equal(audio.channels,2);
  assert.equal(Number(info.format.duration),seconds);
  assert(Math.abs(Number(audio.duration)-seconds)<1/48000);
  const pts=execFileSync("ffprobe",["-v","error","-select_streams","v:0","-show_entries","packet=pts","-of","csv=p=0",file],spawnOpts)
    .trim().split(/\s+/).map(Number).sort((a,b)=>a-b);
  const [n,d]=video.time_base.split("/").map(Number);
  assert.equal(pts.length,C.frames);
  pts.forEach((t,i)=>assert.equal(t*n*C.fps,i*d));
  // Decode the entire film, verifying the two streams and every frame time.
  ffmpeg(["-xerror","-threads","3","-i",file,"-map","0:v","-map","0:a","-f","null","-"]);
  ffmpeg(["-threads","2","-ss","46.62","-i",file,"-frames:v","1","-pix_fmt","yuvj420p","-q:v","2",
    "-update","1",resolve(release,base+".jpg")]);
  const report={lang,file:base+".mp4",bytes:statSync(file).size,seconds,frames:pts.length,
    size:[video.width,video.height],fps:video.avg_frame_rate,interval:d/(n*C.fps),timebase:video.time_base,
    format:[video.codec_name,video.pix_fmt,video.color_space,audio.codec_name,audio.sample_rate,audio.channels],
    fullDecode:true,uniformPts:true};
  writeFileSync(resolve(work,lang+"-inspection.json"),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report));
}
const selected=process.argv.slice(2);
for(const lang of (selected.length?selected:["zh-CN","en"])) {
  assert(["zh-CN","en"].includes(lang));
  deliver(lang);
}
const html=resolve(root,"scripts/promo/index.html");
if (existsSync(html))copyFileSync(html,resolve(release,"index.html"));
