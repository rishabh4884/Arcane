import * as THREE from 'three';

export interface EnemyReadout { id:number; crown:THREE.Vector3; face?:THREE.Vector3; name:string; health:number; maximum:number; state:string; progress:number; elder:boolean; radius:number; covered:boolean }
interface Anchor {
  x:number; y:number; depth:number; halfBody:number;
  faceX?:number; faceY?:number;
  placedX?:number; placedY?:number;
}
interface Bar extends Anchor { root:HTMLDivElement; fill:HTMLSpanElement; lag:HTMLSpanElement; label:HTMLSpanElement; health:number; displayed:number; seen:boolean; deadAge:number; age:number }
interface FloatingDamage { element:HTMLSpanElement; point:THREE.Vector3; age:number }

/** Place the nearest names first. Reserve space for faces and for the wave
 * display before placing a name, so a final clamp can't stack the whole row. */
export function placeEnemyNames(anchors: Anchor[], width: number, height: number, boss: boolean): void {
  const pitch = width <= 700 ? 88 : 104, row = 24;
  const margin = pitch / 2 + 3;
  const bottom = Math.max(110, height - 80);
  const placed: Anchor[] = [];
  // Keep spawn order within a distance band. Breathing and bobbing should
  // never swap the names of two adjacent casters on alternating frames.
  anchors.sort((a,b) => Math.floor(a.depth/3) - Math.floor(b.depth/3));
  for (const a of anchors) {
    let best = Infinity, bx = a.x, by = a.y;
    const origin = Math.min(bottom, Math.max(48, a.y));
    const consider = (x: number, y: number) => {
      x = Math.round(Math.max(margin, Math.min(width-margin,x)));
      const middle = Math.abs(x-width/2);
      const underControls = middle < 68+margin || x < 205+margin || x > width-74-margin;
      const top = boss && middle < 310+margin ? 128 : underControls ? 83 : 32;
      y = Math.round(Math.max(top, Math.min(bottom,y)));
      let cost = Math.abs(x-a.x)*.86 + Math.abs(y-a.y) + Math.max(0,y-a.y)*.7;
      if (a.placedX !== undefined && a.placedY !== undefined) {
        cost += .52*Math.min(108,Math.abs(x-a.placedX)+Math.abs(y-a.placedY));
      }
      if (cost >= best) return;
      for (const other of placed) {
        if (Math.abs(x-other.placedX!)<pitch && Math.abs(y-other.placedY!)<row) return;
      }
      for (const body of anchors) {
        // A back-row name must leave the nearer skull uncovered even
        // while the antlers and their usual label point are offscreen.
        // Also spare the face behind a short creature leaning forward.
        const half = Math.max(6, body.halfBody * .52);
        if (body.faceX !== undefined && body.faceY !== undefined) {
          if (Math.abs(x-body.faceX)<margin+half && y>body.faceY-half && y<body.faceY+half+row) cost += 480;
        }
        if (body.depth > a.depth + 1 || Math.abs(x-body.x)>margin+body.halfBody) continue;
        // Use the opening between antlers when there's headroom,
        // but keep the raised hoods of the smaller Wraiths clear.
        const shoulder = Math.max(body.y+2, (body.faceY ?? body.y)-body.halfBody*1.3);
        if (y>shoulder && y<body.y+row+body.halfBody*4.2) cost += 240;
      }
      if (cost < best) { best=cost; bx=x; by=y; }
    };
    consider(a.x,origin);
    if (best > 1) {
      // Prefer a small rise over crossing to another creature. When a
      // foreground head fills that gap, try the two shoulders as well.
      for (let col=0;col<=4;col++) {
        if (col*pitch*.43 > best + pitch*.5) break;
        for (let side=col===0 ? 1 : -1;side<=1;side+=2) {
          const x = a.x + side*col*pitch*.5;
          for (let i=0;i<=anchors.length;i++) {
            consider(x,origin-i*row);
            if (origin-i*row<31 || i*row>best) break;
          }
          for (let i=1;i<=4;i++) consider(x,origin+i*row);
        }
      }
    }
    if (!Number.isFinite(best)) {
      for(let y=83;y<=bottom;y+=row) for(let x=margin;x<width;x+=pitch) consider(x,y);
    }
    a.placedX=bx; a.placedY=by; placed.push(a);
  }
}

/** Persistent individual health, delayed damage trails, hit feedback and readable attack intent. */
export class EnemyIndicators {
  private readonly root=document.createElement('div');
  private readonly bars=new Map<number,Bar>();
  private readonly numbers:FloatingDamage[]=[];
  private readonly projected=new THREE.Vector3();
  private disposed=false;
  constructor(){this.root.className='enemy-indicators';this.root.setAttribute('aria-label','Enemy vitality and attack warnings');document.querySelector('#hud')?.append(this.root);}
  reset():void{for(const bar of this.bars.values())bar.root.remove();this.bars.clear();for(const number of this.numbers)number.element.remove();this.numbers.length=0;}
  hit(id:number,point:THREE.Vector3,damage:number,effect:string):void {
    const element=document.createElement('span');element.className='enemy-damage';element.textContent=`−${damage}`;element.dataset.effect=effect;this.root.append(element);
    this.numbers.push({element,point:point.clone(),age:0});const bar=this.bars.get(id);if(bar){bar.root.dataset.hit='true';bar.deadAge=0;}
  }
  update(dt:number,camera:THREE.Camera,enemies:readonly EnemyReadout[],paused:boolean,reducedMotion:boolean):void {
    const width=window.innerWidth,height=window.innerHeight;
    for(const bar of this.bars.values())bar.seen=false;
    for(const enemy of enemies){
      let bar=this.bars.get(enemy.id);
      if(!bar){
        const root=document.createElement('div');root.className='enemy-vital';root.setAttribute('role','meter');root.setAttribute('aria-valuemin','0');root.setAttribute('aria-valuemax',String(enemy.maximum));
        const label=document.createElement('span');label.className='enemy-vital-name';label.textContent=enemy.name;
        const track=document.createElement('div');track.className='enemy-vital-track';const lag=document.createElement('span');lag.className='enemy-vital-lag';const fill=document.createElement('span');fill.className='enemy-vital-fill';track.append(lag,fill);root.append(label,track);this.root.append(root);
        bar={root,fill,lag,label,health:enemy.maximum,displayed:enemy.maximum,x:0,y:0,depth:0,halfBody:0,seen:true,deadAge:0,age:0};this.bars.set(enemy.id,bar);
      }
      bar.seen=true;
      this.projected.copy(enemy.crown).project(camera);
      let visible=this.projected.z>=-1&&this.projected.z<=1&&Math.abs(this.projected.x)<1.1&&Math.abs(this.projected.y)<1.12;
      if(!paused){bar.age+=dt;bar.displayed=THREE.MathUtils.lerp(bar.displayed,enemy.health,1-Math.exp(-dt*3));if(enemy.health<=0)bar.deadAge+=dt;}
      bar.x=(this.projected.x*.5+.5)*width;bar.y=(-this.projected.y*.5+.5)*height-5;
      bar.depth=enemy.crown.distanceTo(camera.position);
      bar.halfBody=Math.max(7,enemy.radius*camera.projectionMatrix.elements[5]*height*.42/Math.max(1,bar.depth));
      bar.faceX=bar.faceY=undefined;
      if (enemy.face) {
        this.projected.copy(enemy.face).project(camera);
        if (this.projected.z>=-1 && this.projected.z<=1) {
          bar.faceX=(this.projected.x*.5+.5)*width;
          bar.faceY=(-this.projected.y*.5+.5)*height;
          if (bar.y<0 && bar.faceY>=-bar.halfBody*.52 && bar.faceY<height && Math.abs(this.projected.x)<1.1) {
            bar.x=bar.faceX; bar.y=0; visible=true;
          }
        }
      }
      bar.root.hidden=!visible||bar.deadAge>1.3;
      bar.root.style.opacity=enemy.covered ? '.45' : enemy.state==='windup' || enemy.state==='strike' ? '1'
        : enemy.health<=0 ? '.55' : bar.depth>8 ? '.79' : '1';
      bar.fill.style.transform=`scaleX(${Math.max(0,enemy.health/enemy.maximum)})`;bar.lag.style.transform=`scaleX(${Math.max(0,bar.displayed/enemy.maximum)})`;
      bar.root.dataset.state=enemy.state;bar.root.setAttribute('aria-valuenow',String(enemy.health));bar.root.setAttribute('aria-label',enemy.name);bar.root.setAttribute('aria-valuetext',`${enemy.health} of ${enemy.maximum} vitality${enemy.health <= 0 ? ', defeated' : enemy.state === 'windup' ? ', preparing attack' : enemy.state === 'frozen' ? ', frozen' : ''}`);bar.health=enemy.health;
      if(bar.root.dataset.hit&&Math.abs(bar.displayed-enemy.health)<1)delete bar.root.dataset.hit;
    }
    for(const [id,bar] of this.bars) if(!bar.seen){bar.root.remove();this.bars.delete(id);}
    const visibleBars=[...this.bars.values()].filter(bar=>!bar.root.hidden);
    const boss = !!document.querySelector('.game-hud:not([hidden]) .hud-boss:not([hidden])');
    placeEnemyNames(visibleBars,width,height,boss);
    for(const bar of visibleBars){
      const behind = visibleBars.some(near => near.depth+2 < bar.depth && Math.abs(near.x-bar.x) < near.halfBody
        && bar.y > near.y && bar.y < near.y + near.halfBody * 5);
      if (behind) bar.root.style.opacity = bar.root.dataset.state === 'windup' ? '.78' : '.55';
      bar.root.style.transform=`translate(${bar.placedX}px,${bar.placedY}px) translate(-50%,-100%)`;
    }
    for(let i=this.numbers.length-1;i>=0;i--){const number=this.numbers[i];if(!paused)number.age+=dt;
      this.projected.copy(number.point);this.projected.y+=0.3+(reducedMotion?0:number.age*0.65);this.projected.project(camera);
      number.element.style.transform=`translate(${Math.round((this.projected.x*.5+.5)*width)}px,${Math.round((-this.projected.y*.5+.5)*height)}px)`;number.element.style.opacity=String(Math.max(0,1-Math.max(0,number.age-.55)*1.5));
      if(number.age>1.25){number.element.remove();this.numbers.splice(i,1);}
    }
  }
  dispose():void{if(this.disposed)return;this.disposed=true;this.reset();this.root.remove();}
}
