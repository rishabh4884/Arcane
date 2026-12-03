import * as THREE from 'three';

/** Pigment laid into the soil beneath each actual stand of grass. The map covers
 * the same world span as the worn tread, independently of the camera and route. */
export class SwardBed {
  static readonly span=160;
  private readonly size=640;
  private readonly data=new Uint8Array(this.size*this.size);
  readonly texture=new THREE.DataTexture(this.data,this.size,this.size,THREE.RedFormat);

  constructor(){
    this.texture.magFilter=THREE.LinearFilter;
    this.texture.minFilter=THREE.LinearFilter;
    this.texture.needsUpdate=true;
  }

  plant(x:number,z:number,angle:number,length:number,width:number):void{
    const unit=SwardBed.span/this.size,reach=Math.max(length,width);
    const pixel=(w:number)=>Math.max(0,Math.min(this.size-1,Math.floor(w/unit+this.size*.5)));
    const cs=Math.cos(angle),sn=Math.sin(angle);
    for(let j=pixel(z-reach);j<=pixel(z+reach);j++)for(let i=pixel(x-reach);i<=pixel(x+reach);i++){
      const dx=(i+.5-this.size*.5)*unit-x,dz=(j+.5-this.size*.5)*unit-z;
      const u=(dx*cs+dz*sn)/length,v=(dz*cs-dx*sn)/width;
      const depth=Math.max(0,1-u*u-v*v),k=j*this.size+i;
      this.data[k]=Math.max(this.data[k],Math.round(255*depth*depth*(3-2*depth)));
    }
  }
}
