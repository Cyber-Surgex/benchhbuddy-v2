import test from "node:test";
import assert from "node:assert/strict";

const canvases: FakeCanvas[] = [];
class FakeCanvas {
  width=0; height=0; lastPixels?:Uint8ClampedArray; qualities:number[]=[];
  constructor(){canvases.push(this);}
  getContext(){return failContext?null:new FakeContext(this);}
  toDataURL(_type:string,quality:number){this.qualities.push(quality);if(failJpeg)throw new Error("JPEG encoder unavailable");return badJpeg?"data:,":"data:image/jpeg;base64,YWJj";}
}
class FakeContext {
  private canvas:FakeCanvas;
  constructor(canvas:FakeCanvas){this.canvas=canvas;}
  drawImage(){}
  getImageData(_x:number,_y:number,w:number,h:number){
    const data=new Uint8ClampedArray(w*h*4);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4,v=(x*13+y*17)%256;data[i]=v;data[i+1]=(v+24)%256;data[i+2]=(v+48)%256;data[i+3]=255;}
    return {data,width:w,height:h};
  }
  putImageData(image:{data:Uint8ClampedArray}){this.canvas.lastPixels=image.data;}
}
class FakeVideo {videoWidth=0;videoHeight=0;}
class FakeImage {naturalWidth=0;naturalHeight=0;}
let failContext=false,failJpeg=false,badJpeg=false;
Object.defineProperty(globalThis,"HTMLCanvasElement",{value:FakeCanvas,configurable:true});
Object.defineProperty(globalThis,"HTMLVideoElement",{value:FakeVideo,configurable:true});
Object.defineProperty(globalThis,"HTMLImageElement",{value:FakeImage,configurable:true});
Object.defineProperty(globalThis,"document",{value:{createElement:(tag:string)=>tag==="canvas"?new FakeCanvas():null},configurable:true});
const {processForV1,processForV2}=await import("../lib/imageProcessor.ts");
const source=(width:number,height:number)=>Object.assign(new FakeCanvas(),{width,height});

test("V1 downsizes wide frames to 640px and uses JPEG quality 0.65",()=>{
  canvases.length=0;const result=processForV1(source(1280,720));
  assert.equal(result.metrics.resolution,"640 × 360");assert.equal(canvases.at(-1)?.qualities[0],0.65);
  assert.ok(result.metrics.processingLatencyMs>=0);assert.ok(result.metrics.bytesSent>0);
});
test("V2 preserves detail up to 1280px and reports measured contrast and edge metrics",()=>{
  canvases.length=0;const result=processForV2(source(1600,900));
  assert.equal(result.metrics.resolution,"1280 × 720");assert.match(result.metrics.contrastRangeBefore,/\d+–\d+/);
  assert.match(result.metrics.contrastRangeAfter,/\d+–\d+/);assert.ok(result.metrics.sharpnessScore>0);
  assert.match(result.focusDataUrl,/^data:image\/jpeg;base64,/);assert.ok(result.metrics.bytesSent>0);
});
test("portrait inputs are bounded on both axes",()=>{
  const result=processForV2(source(600,9000));assert.equal(result.metrics.resolution,"85 × 1280");
});
test("V2 performs grayscale pixel output and emits enhanced and detail JPEGs",()=>{
  canvases.length=0;const result=processForV2(source(32,24));
  const processed=canvases.find(canvas=>canvas.lastPixels)?.lastPixels;assert.ok(processed);
  for(let i=0;i<processed!.length;i+=4){assert.equal(processed![i],processed![i+1]);assert.equal(processed![i+1],processed![i+2]);}
  assert.ok(result.enhancedDataUrl.startsWith("data:image/jpeg"));assert.ok(result.focusDataUrl.startsWith("data:image/jpeg"));
});
test("zero-sized sources and unavailable Canvas contexts fail clearly",()=>{
  assert.throws(()=>processForV1(source(0,100)),/Frame is not ready yet/);
  failContext=true;try{assert.throws(()=>processForV1(source(10,10)),/Canvas unavailable/);}finally{failContext=false;}
});
test("JPEG encoder failures surface instead of returning fabricated metrics",()=>{
  failJpeg=true;try{assert.throws(()=>processForV2(source(12,12)),/JPEG encoder unavailable/);}finally{failJpeg=false;}
  badJpeg=true;try{assert.throws(()=>processForV1(source(12,12)),/JPEG encoding failed/);}finally{badJpeg=false;}
});
